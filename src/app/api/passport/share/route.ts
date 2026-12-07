import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { db } from '@/lib/db';
import { createShareToken } from '@/lib/gcpBackend';
import {
  syncCompanyW3CPassport,
  withFastApiStartupRetry,
} from '@/lib/gcpPassportSync';

const DEFAULT_DISCLOSED_FIELDS = [
  'companyName',
  'registrationNumber',
  'passportStatus',
];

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

    const body = await request.json();
    const { recipientEmail, accessDays, accessMinutes, disclosedFields, algorithm } = body;
    const normalizedRecipientEmail = String(recipientEmail || '').trim().toLowerCase();

    if (!normalizedRecipientEmail || (!accessDays && !accessMinutes)) {
      return NextResponse.json(
        { message: 'Recipient email and access expiry duration are required.' },
        { status: 400 }
      );
    }

    const selectedDisclosedFields: string[] =
      Array.isArray(disclosedFields) && disclosedFields.length > 0
        ? disclosedFields.map((f: unknown) => String(f).trim()).filter(Boolean)
        : DEFAULT_DISCLOSED_FIELDS;

    // Ensure startup + W3C Verifiable Credential are synced with the FastAPI microservice
    const synced = await syncCompanyW3CPassport(payload.companyId);
    if (!synced) {
      return NextResponse.json(
        { message: 'Compliance Passport not found for this startup.' },
        { status: 404 }
      );
    }

    // Check if recipient institution user exists
    let instUser = await db.user.findFirst({
      where: {
        email: { equals: normalizedRecipientEmail, mode: 'insensitive' },
        role: 'INSTITUTION',
      },
      include: {
        institution: true,
      },
    });

    // For frictionless testing, auto-create a mock institution if it doesn't exist
    if (!instUser) {
      const parts = normalizedRecipientEmail.split('@')[0];
      const instName = parts.charAt(0).toUpperCase() + parts.slice(1) + ' Bank';

      const newUser = await db.user.create({
        data: {
          email: normalizedRecipientEmail,
          name: instName,
          passwordHash: '$2a$10$xyzMockPasswordHashForSeedingFrictionlessSharing12345',
          role: 'INSTITUTION',
        },
      });

      const newInst = await db.institution.create({
        data: {
          name: instName,
          description: 'Automatically provisioned financial partner for credential verification',
          userId: newUser.id,
        },
      });

      instUser = { ...newUser, institution: newInst } as any;
    }

    const parsedMinutes = accessMinutes
      ? Math.max(1, parseInt(String(accessMinutes), 10) || 15)
      : Math.max(1, parseInt(String(accessDays), 10) || 7) * 24 * 60;
    const expiryDate = new Date(Date.now() + parsedMinutes * 60 * 1000);

    // Mint a real field-scoped, time-bound T_share token via FastAPI
    let mintedTokenId: string | null = null;
    let mintedTokenString: string | null = null;

    if (synced.backendSynced && synced.gcpStartupId && synced.passport.vcId) {
      const shareTokenResp = await withFastApiStartupRetry(
        payload.companyId,
        (resolvedStartupId) =>
          createShareToken({
            startup_id: resolvedStartupId,
            vc_id: synced.passport.vcId,
            auditor_name: instUser!.name,
            auditor_org: normalizedRecipientEmail,
            disclosed_fields: selectedDisclosedFields,
            ttl_minutes: parsedMinutes,
            algorithm:
              algorithm === 'HMAC-SHA256' || algorithm === 'RSA-PSS'
                ? algorithm
                : 'RSA-PSS',
          }),
        synced.gcpStartupId
      );
      mintedTokenId = shareTokenResp.token_id;
      mintedTokenString = shareTokenResp.token_string;
    }

    // Get startup's verified documents (filter to disclosed types when applicable)
    const verifiedDocs = await db.document.findMany({
      where: {
        companyId: payload.companyId,
        status: { in: ['VERIFIED', 'AI_VALIDATED', 'Verified'] },
      },
    });

    const filteredDocs = verifiedDocs.filter((doc) => {
      const docTypeUpper = doc.type.toUpperCase();
      if (selectedDisclosedFields.includes('gstin') && docTypeUpper.includes('GST')) return true;
      if (
        selectedDisclosedFields.includes('cin') &&
        (docTypeUpper.includes('INCORPORATION') || docTypeUpper.includes('CIN'))
      ) {
        return true;
      }
      if (selectedDisclosedFields.includes('rbi_fema_compliant') && docTypeUpper.includes('TAX')) {
        return true;
      }
      return false;
    });

    const docsToShare = filteredDocs.length > 0 ? filteredDocs : verifiedDocs;
    const docIds = docsToShare.map((d) => d.id);
    const docTypes = docsToShare.map((d) => d.type);

    // Create approved sharing request representing selective-disclosure consent
    const shareRequest = await db.request.create({
      data: {
        institutionId: instUser!.institution!.id,
        companyId: payload.companyId,
        documentTypes: JSON.stringify(docTypes),
        status: 'APPROVED',
        sharedDocuments: JSON.stringify(docIds),
        accessExpiry: expiryDate,
        shareTokenId: mintedTokenId,
        shareToken: mintedTokenString,
        disclosedFields: JSON.stringify(selectedDisclosedFields),
      },
    });

    // Write audit log trail
    await db.auditLog.create({
      data: {
        userId: payload.userId,
        companyId: payload.companyId,
        action: 'SHARE',
        details: `Minted selective-disclosure T_share token (${mintedTokenId || 'offline-fallback'}) for ${
          instUser!.name
        } (${recipientEmail}) disclosing [${selectedDisclosedFields.join(', ')}]. Expires ${expiryDate.toLocaleDateString()}.`,
      },
    });

    // Notify institution
    await db.notification.create({
      data: {
        userId: instUser!.id,
        title: 'Selective-Disclosure Passport Shared',
        message: `${payload.companyName || 'A Startup'} shared a field-scoped Compliance Passport (${selectedDisclosedFields.length} disclosed fields).`,
        type: 'SHARED',
      },
    });

    return NextResponse.json({
      message: 'Selective-disclosure Compliance Passport shared!',
      requestId: shareRequest.id,
      tokenId: mintedTokenId,
      tokenString: mintedTokenString,
      disclosedFields: selectedDisclosedFields,
      expiresAt: expiryDate.toISOString(),
    });
  } catch (error: any) {
    console.error('Share passport error:', error);
    return NextResponse.json(
      { message: error.message || 'Internal server error occurred.' },
      { status: 500 }
    );
  }
}
