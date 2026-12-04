import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { db } from '@/lib/db';
import { getRequiredDocumentsForCIN } from '@/lib/cinParser';
import { recalculatePassportStatus } from '@/lib/passportStatus';
import { syncAndAuditCompanyWithFastAPI } from '@/lib/gcpPassportSync';

function safeParseJson(raw: string | null | undefined): Record<string, any> | null {
  if (!raw || !raw.trim().startsWith('{')) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('session')?.value;

    if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    const payload = await verifyToken(token);
    if (!payload || payload.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const passports = await db.compliancePassport.findMany({
      include: {
        company: {
          include: {
            user: { select: { email: true, name: true } },
          },
        },
      },
      orderBy: { generatedAt: 'desc' },
    });

    const formatted = passports.map((p) => {
      const { parsed, requirements } = getRequiredDocumentsForCIN(p.company?.regNumber || '');
      return {
        ...p,
        requiredCount: p.requiredCount || requirements.length,
        corporateType: parsed.corporateType,
        industrySector: p.company?.industry || parsed.industrySector,
        w3cVc: safeParseJson(p.w3cVcJson),
      };
    });

    return NextResponse.json({ passports: formatted });
  } catch (error) {
    console.error('Fetch passports admin error:', error);
    return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('session')?.value;

    if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    const payload = await verifyToken(token);
    if (!payload || payload.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { passportId, companyId, action } = body; // action: "REVOKE" | "RENEW" | "ISSUE" | "REFRESH_VC"

    let passport = passportId
      ? await db.compliancePassport.findUnique({
          where: { id: passportId },
          include: { company: true },
        })
      : null;

    if (!passport && companyId) {
      passport = await db.compliancePassport.findUnique({
        where: { companyId },
        include: { company: true },
      });
    }

    if (!passport && companyId && (action === 'ISSUE' || action === 'REFRESH_VC')) {
      await recalculatePassportStatus(companyId);
      passport = await db.compliancePassport.findUnique({
        where: { companyId },
        include: { company: true },
      });
    }

    if (!passport) {
      return NextResponse.json({ message: 'Passport not found' }, { status: 404 });
    }

    if (action === 'REVOKE') {
      await db.compliancePassport.update({
        where: { id: passport.id },
        data: {
          status: 'REVOKED',
          qrCode: `GCP:REVOKED:${passport.company.regNumber}:${passport.passportId}`,
        },
      });
      await syncAndAuditCompanyWithFastAPI(passport.companyId);

      await db.auditLog.create({
        data: {
          userId: payload.userId,
          companyId: passport.companyId,
          action: 'REVOKE',
          details: `Admin revoked Verified Compliance Passport ${passport.passportId} for ${passport.company.name}.`,
        },
      });

      await db.notification.create({
        data: {
          userId: passport.company.userId,
          title: 'Compliance Passport Revoked',
          message: `Your Compliance Passport (${passport.passportId}) has been revoked by the Compliance Authority. Contact support or upload updated credentials.`,
          type: 'EXPIRY',
        },
      });

      return NextResponse.json({ message: 'Passport successfully revoked' });
    }

    if (action === 'ISSUE' || action === 'REFRESH_VC') {
      const summary = await recalculatePassportStatus(passport.companyId);
      if (summary.totalRequired === 0 || summary.verifiedCount < summary.totalRequired) {
        return NextResponse.json(
          {
            message: `Cannot issue Verified Compliance Passport yet. Missing/unverified mandatory slots: ${summary.missingRequiredTypes.join(
              ', '
            )}`,
            passportSummary: summary,
          },
          { status: 400 }
        );
      }

      const nextExpiry = new Date();
      nextExpiry.setFullYear(nextExpiry.getFullYear() + 1);
      await db.compliancePassport.update({
        where: { id: passport.id },
        data: {
          status: 'VERIFIED',
          verifiedCount: summary.verifiedCount,
          requiredCount: summary.totalRequired,
          qrCode: `GCP:VERIFIED:${passport.company.regNumber}:${passport.passportId}`,
          expiresAt: nextExpiry,
        },
      });

      await syncAndAuditCompanyWithFastAPI(passport.companyId);
      const updatedPassport = await db.compliancePassport.findUnique({
        where: { id: passport.id },
        include: { company: true },
      });

      await db.auditLog.create({
        data: {
          userId: payload.userId,
          companyId: passport.companyId,
          action: 'APPROVE',
          details: `Verified Compliance Passport ${passport.passportId} issued & W3C VC (${
            updatedPassport?.signatureAlgorithm || 'RSA-PSS'
          }) signed for ${passport.company.name}.`,
        },
      });

      await db.notification.create({
        data: {
          userId: passport.company.userId,
          title: 'Verified Compliance Passport Issued',
          message: `Verified Compliance Passport (${passport.passportId}) for ${passport.company.name} is signed and active.`,
          type: 'VERIFIED',
        },
      });

      return NextResponse.json({
        message: `Verified Compliance Passport issued for ${passport.company.name}`,
        passport: updatedPassport
          ? { ...updatedPassport, w3cVc: safeParseJson(updatedPassport.w3cVcJson) }
          : null,
      });
    }

    if (action === 'RENEW') {
      const nextExpiry = new Date();
      nextExpiry.setFullYear(nextExpiry.getFullYear() + 1);
      await db.compliancePassport.update({
        where: { id: passport.id },
        data: {
          status: 'VERIFIED',
          qrCode: `GCP:VERIFIED:${passport.company.regNumber}:${passport.passportId}`,
          expiresAt: nextExpiry,
        },
      });
      await syncAndAuditCompanyWithFastAPI(passport.companyId);

      await db.auditLog.create({
        data: {
          userId: payload.userId,
          companyId: passport.companyId,
          action: 'APPROVE',
          details: `Admin renewed Compliance Passport: ${passport.passportId} for ${passport.company.name}`,
        },
      });

      return NextResponse.json({ message: 'Passport successfully renewed' });
    }

    return NextResponse.json({ message: `Unsupported passport action: ${action}` }, { status: 400 });
  } catch (error: any) {
    console.error('Update passport admin error:', error);
    return NextResponse.json({ message: error.message || 'Internal server error' }, { status: 500 });
  }
}
