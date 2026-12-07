import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  hashPassword,
  signToken,
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from '@/lib/auth';
import { ensureCompanySyncedWithFastAPI } from '@/lib/gcpPassportSync';
import { getRequiredDocumentsForCIN } from '@/lib/cinParser';
import { verifyCrnAuthoritative } from '@/lib/crnVerifier';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, password, name, role, companyName, regNumber, institutionName, description } =
      body;

    if (!email || !password || !name || !role) {
      return NextResponse.json({ message: 'Missing required credentials' }, { status: 400 });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedName = String(name).trim();
    const normalizedRole = String(role).trim().toUpperCase();
    const rawRegNumber = regNumber ? String(regNumber).trim().toUpperCase() : '';

    if (!['STARTUP', 'INSTITUTION'].includes(normalizedRole)) {
      return NextResponse.json(
        { message: 'Invalid role. Must be STARTUP or INSTITUTION.' },
        { status: 400 }
      );
    }

    if (normalizedRole === 'STARTUP' && !rawRegNumber) {
      return NextResponse.json(
        {
          message: 'Corporate Registration Number (21-char CIN or 7-char LLPIN) is required.',
          code: 'INVALID_CRN_FORMAT',
        },
        { status: 422 }
      );
    }

    // Validate CRN format + duplicate registration BEFORE creating User or Company
    let verifiedCrnCheck: Awaited<ReturnType<typeof verifyCrnAuthoritative>> | null = null;

    if (normalizedRole === 'STARTUP') {
      verifiedCrnCheck = await verifyCrnAuthoritative(rawRegNumber);
      if (!verifiedCrnCheck.valid) {
        const httpStatus = verifiedCrnCheck.code === 'CRN_ALREADY_REGISTERED' ? 409 : 422;
        return NextResponse.json(
          {
            message: verifiedCrnCheck.message,
            code: verifiedCrnCheck.code,
          },
          { status: httpStatus }
        );
      }
    }

    const normalizedRegNumber = verifiedCrnCheck ? verifiedCrnCheck.normalizedCrn : rawRegNumber;
    const userEnteredCompanyName = companyName ? String(companyName).trim() : '';
    const normalizedCompanyName =
      userEnteredCompanyName || verifiedCrnCheck?.suggestedLegalName || '';

    if (normalizedRole === 'STARTUP' && !normalizedCompanyName) {
      return NextResponse.json(
        { message: 'Registered company name is required.' },
        { status: 400 }
      );
    }

    // Verify unique user email (case-insensitive for PostgreSQL consistency)
    const existingUser = await db.user.findFirst({
      where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
    });
    if (existingUser) {
      return NextResponse.json({ message: 'Email address already in use' }, { status: 409 });
    }

    if (normalizedRole === 'STARTUP') {
      const existingCompany = await db.company.findUnique({
        where: { regNumber: normalizedRegNumber },
      });
      if (existingCompany) {
        return NextResponse.json(
          {
            message: 'This CRN is already registered on Global Compliance Passport.',
            code: 'CRN_ALREADY_REGISTERED',
          },
          { status: 409 }
        );
      }
    }

    const passwordHash = await hashPassword(String(password));

    const cinChecklist =
      normalizedRole === 'STARTUP' && normalizedRegNumber
        ? getRequiredDocumentsForCIN(normalizedRegNumber)
        : null;

    // Register User, Company/Institution, and Passport atomically
    const result = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          name: normalizedName,
          role: normalizedRole,
        },
      });

      let company: {
        id: string;
        name: string;
        regNumber: string;
      } | null = null;
      let passportStatus: string | null = null;
      let institution: { id: string } | null = null;

      if (normalizedRole === 'STARTUP') {
        const createdCompany = await tx.company.create({
          data: {
            name: normalizedCompanyName,
            regNumber: normalizedRegNumber,
            industry:
              verifiedCrnCheck?.record?.industrySector ||
              cinChecklist?.parsed.industrySector ||
              undefined,
            country: body.country || 'India',
            address: verifiedCrnCheck?.record?.registeredAddress || undefined,
            userId: user.id,
          },
        });
        company = createdCompany;

        const requiredCount = cinChecklist?.requirements.length || 5;
        passportStatus = 'PENDING_VERIFICATION';

        await tx.compliancePassport.create({
          data: {
            passportId: `GCP-${Math.floor(1000 + Math.random() * 9000)}-${Math.floor(
              1000 + Math.random() * 9000
            )}`,
            companyId: createdCompany.id,
            status: passportStatus,
            verifiedCount: 0,
            requiredCount,
            qrCode: `GCP:PENDING:${normalizedRegNumber}`,
            digitalSignature: 'SHA256:PENDING_ADMIN_VERIFICATION',
            expiresAt: new Date(
              new Date().getFullYear() + 1,
              new Date().getMonth(),
              new Date().getDate()
            ),
          },
        });
      } else if (normalizedRole === 'INSTITUTION') {
        institution = await tx.institution.create({
          data: {
            name: String(institutionName || normalizedName).trim(),
            description: String(description || '').trim(),
            userId: user.id,
          },
        });
      }

      return { user, company, passportStatus, institution };
    });

    // Sync new startup to FastAPI microservice and persist gcpStartupId
    let gcpStartupId: string | null = null;
    if (normalizedRole === 'STARTUP' && result.company) {
      gcpStartupId = await ensureCompanySyncedWithFastAPI(result.company.id);
    }

    const tokenPayload = {
      userId: result.user.id,
      email: result.user.email,
      role: result.user.role,
      name: result.user.name,
      companyId: result.company?.id || null,
      companyName: result.company?.name || null,
      regNumber: result.company?.regNumber || null,
      passportStatus: result.passportStatus || 'PENDING_VERIFICATION',
      institutionId: result.institution?.id || null,
    };

    const token = await signToken(tokenPayload);

    const response = NextResponse.json(
      {
        message: 'User registered successfully!',
        userId: result.user.id,
        gcpStartupId,
        requiredDocuments: cinChecklist?.requirements || [],
        token,
        user: {
          id: result.user.id,
          email: result.user.email,
          role: result.user.role,
          name: result.user.name,
          companyId: result.company?.id || null,
          companyName: result.company?.name || null,
          regNumber: result.company?.regNumber || null,
          passportStatus: result.passportStatus || 'PENDING_VERIFICATION',
          gcpStartupId,
          institutionId: result.institution?.id || null,
        },
      },
      { status: 201 }
    );

    response.cookies.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
    return response;
  } catch (error: any) {
    console.error('Signup error:', error);
    return NextResponse.json(
      { message: error.message || 'An error occurred during signup.' },
      { status: 500 }
    );
  }
}
