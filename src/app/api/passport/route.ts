import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { db } from '@/lib/db';
import { syncCompanyW3CPassport } from '@/lib/gcpPassportSync';
import { getRequiredDocumentsForCIN } from '@/lib/cinParser';
import { recalculatePassportStatus } from '@/lib/passportStatus';

function formatPassportResponse(
  synced: NonNullable<Awaited<ReturnType<typeof syncCompanyW3CPassport>>>
) {
  const { passport, gcpStartupId, w3cVc, backendSynced, backendWarning } = synced;
  const { parsed, requirements } = getRequiredDocumentsForCIN(passport.company.regNumber);
  return {
    id: passport.id,
    passportId: passport.passportId,
    companyName: passport.company.name,
    regNumber: passport.company.regNumber,
    entityType: parsed.corporateType,
    industrySector: parsed.industrySector,
    status: passport.status,
    verifiedCount: passport.verifiedCount,
    requiredCount: passport.requiredCount || requirements.length,
    qrCode: passport.qrCode,
    digitalSignature: passport.digitalSignature,
    vcId: passport.vcId,
    w3cVc,
    signatureAlgorithm: passport.signatureAlgorithm,
    verificationLatencyMs: passport.verificationLatencyMs,
    gcpStartupId,
    backendSynced,
    backendWarning,
    generatedAt: passport.generatedAt,
    expiresAt: passport.expiresAt,
    verifiedDocs: passport.company.documents.map((d: any) => d.type),
  };
}

export async function GET(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('session')?.value;

    if (!token) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyToken(token);
    if (!payload || !payload.companyId) {
      return NextResponse.json({ message: 'Unauthorized: Invalid session context' }, { status: 401 });
    }

    // Ensure verifiedCount / requiredCount / binary status match current CIN rules
    await recalculatePassportStatus(payload.companyId);

    const { searchParams } = new URL(request.url);
    const forceRefresh = searchParams.get('refresh') === 'true';
    const algParam = searchParams.get('algorithm');
    const algorithm =
      algParam === 'HMAC-SHA256' || algParam === 'RSA-PSS' ? algParam : undefined;

    const synced = await syncCompanyW3CPassport(payload.companyId, {
      forceRefresh,
      algorithm,
    });

    if (!synced) {
      return NextResponse.json({ message: 'Compliance Passport not found.' }, { status: 404 });
    }

    return NextResponse.json({
      passport: formatPassportResponse(synced),
    });
  } catch (error) {
    console.error('Fetch passport error:', error);
    return NextResponse.json({ message: 'Internal server error occurred.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('session')?.value;

    if (!token) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyToken(token);
    if (!payload || payload.role !== 'STARTUP' || !payload.companyId) {
      return NextResponse.json({ message: 'Unauthorized: Startup context required' }, { status: 401 });
    }

    let body: any = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    await recalculatePassportStatus(payload.companyId);

    const algorithm =
      body?.algorithm === 'HMAC-SHA256' || body?.algorithm === 'RSA-PSS'
        ? body.algorithm
        : 'RSA-PSS';

    const synced = await syncCompanyW3CPassport(payload.companyId, {
      forceRefresh: true,
      algorithm,
    });

    if (!synced) {
      return NextResponse.json({ message: 'Compliance Passport not found.' }, { status: 404 });
    }

    if (synced.backendSynced && synced.passport.vcId) {
      await db.auditLog.create({
        data: {
          userId: payload.userId,
          companyId: payload.companyId,
          action: 'VERIFY',
          details: `Issued/refreshed W3C Verifiable Credential (${synced.passport.vcId}) using ${synced.passport.signatureAlgorithm} (latency: ${synced.passport.verificationLatencyMs} ms).`,
        },
      });
    }

    return NextResponse.json({
      message: synced.backendSynced
        ? 'Compliance Passport & W3C Verifiable Credential refreshed!'
        : 'Compliance Passport loaded (FastAPI backend offline).',
      passport: formatPassportResponse(synced),
    });
  } catch (error: any) {
    console.error('Refresh passport error:', error);
    return NextResponse.json(
      { message: error.message || 'Internal server error occurred.' },
      { status: 500 }
    );
  }
}
