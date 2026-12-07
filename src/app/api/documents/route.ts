import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  normalizeDocTypeCode,
  recalculatePassportStatus,
  recomputeCompanyVerificationStatus,
} from '@/lib/passportStatus';
import { getRequiredDocumentsForCIN } from '@/lib/cinParser';
import { verifyDocumentStep1 } from '@/lib/step1Verifier';
import {
  DOCUMENT_SAFE_SELECT,
  encodeDocumentBase64Fallback,
  inferMimeType,
  saveOriginalDocumentFile,
  stripDataUrlPrefix,
} from '@/lib/documentStorage';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

function safeParseJson(raw: string | null | undefined): Record<string, any> {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('session')?.value;

    if (!token) {
      return NextResponse.json(
        { ok: false, verdict: 'ERROR', message: 'Unauthorized: Session missing' },
        { status: 401 }
      );
    }

    const payload = await verifyToken(token);
    if (!payload || payload.role !== 'STARTUP' || !payload.companyId) {
      return NextResponse.json(
        { ok: false, verdict: 'ERROR', message: 'Unauthorized: Invalid permissions' },
        { status: 401 }
      );
    }

    const company = await db.company.findUnique({
      where: { id: payload.companyId },
    });
    if (!company) {
      return NextResponse.json(
        { ok: false, verdict: 'ERROR', message: 'Startup company profile not found.' },
        { status: 404 }
      );
    }

    // Enforce 3-strike permanent disqualification & 7-day resubmission cooldown
    if (
      company.verificationStatus === 'PERMANENTLY_REJECTED' ||
      (company.adminReviewAttempts || 0) >= 3
    ) {
      return NextResponse.json(
        {
          ok: false,
          verdict: 'ERROR',
          message:
            'Maximum 3 verification attempts exhausted. This startup is permanently ineligible for a Compliance Passport.',
          code: 'PERMANENTLY_REJECTED',
        },
        { status: 403 }
      );
    }

    if (company.verificationStatus === 'REJECTED_COOLDOWN' && company.cooldownUntil) {
      const unlockDate = new Date(company.cooldownUntil);
      if (new Date() < unlockDate) {
        return NextResponse.json(
          {
            ok: false,
            verdict: 'ERROR',
            message: `Resubmission locked during 7-day cooldown period until ${unlockDate.toLocaleString()}.`,
            code: 'REJECTED_COOLDOWN',
            cooldownUntil: unlockDate.toISOString(),
          },
          { status: 403 }
        );
      }

      await db.company.update({
        where: { id: company.id },
        data: { verificationStatus: 'INCOMPLETE', cooldownUntil: null },
      });
    } else if (company.verificationStatus === 'REJECTED_COOLDOWN') {
      await db.company.update({
        where: { id: company.id },
        data: { verificationStatus: 'INCOMPLETE', cooldownUntil: null },
      });
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const type = String(formData.get('type') || '').trim();
    const name = String(formData.get('name') || file?.name || 'credential').trim();
    const clientOcrText = String(formData.get('ocrText') || '');
    const previewDataUrlRaw = formData.get('previewDataUrl');
    const previewMimeRaw = formData.get('previewMimeType');
    const clientPreviewBase64 =
      typeof previewDataUrlRaw === 'string' ? stripDataUrlPrefix(previewDataUrlRaw) : null;
    const clientPreviewMime =
      typeof previewMimeRaw === 'string' && previewMimeRaw.trim()
        ? previewMimeRaw.trim().toLowerCase()
        : 'image/jpeg';

    if (!file || !type) {
      return NextResponse.json(
        {
          ok: false,
          verdict: 'ERROR',
          message: 'File object and target document slot are required.',
        },
        { status: 400 }
      );
    }

    const originalName = name || file.name || 'credential';
    const rawFileMime = (file.type || '').trim().toLowerCase();
    const detectedMime =
      rawFileMime && rawFileMime !== 'application/octet-stream'
        ? rawFileMime
        : inferMimeType(originalName, file.type);
    const fileBuffer = Buffer.from(await file.arrayBuffer());

    // Fetch existing company PAN to validate PAN <-> GSTIN cross-binding
    const existingCompanyDocs = await db.document.findMany({
      where: {
        companyId: payload.companyId,
        status: { in: ['VERIFIED', 'PENDING_ADMIN_REVIEW', 'AI_VALIDATED', 'Verified'] },
      },
      select: { id: true, type: true, ocrData: true },
      orderBy: { createdAt: 'desc' },
    });

    let existingPan: string | null = null;
    for (const d of existingCompanyDocs) {
      const normalizedExistingType = normalizeDocTypeCode(d.type);
      if (!['INCORPORATION', 'PAN', 'GST'].includes(normalizedExistingType)) continue;
      const parsed = safeParseJson(d.ocrData);
      const candidate = String(parsed.pan || parsed.panNumber || '')
        .trim()
        .toUpperCase();
      if (candidate && /^[A-Z]{5}\d{4}[A-Z]$/.test(candidate) && candidate[3] !== 'P') {
        existingPan = candidate;
        break;
      }
    }

    // Run self-contained pure-TypeScript Step 1 Machine Check (zero FastAPI roundtrips)
    const step1 = verifyDocumentStep1({
      fileBuffer,
      filename: originalName,
      targetSlot: type,
      clientOcrText,
      companyName: company.name,
      registeredCin: company.regNumber,
      existingPan,
    });

    // Global anti-duplicate checks across OTHER startups in PostgreSQL
    const finalReasons = [...step1.reasons];
    const finalChecks = [...step1.checks];
    const finalForensicChecks = [...step1.forensicChecks];

    const duplicateHashDoc = await db.document.findFirst({
      where: {
        companyId: { not: payload.companyId },
        status: { in: ['VERIFIED', 'PENDING_ADMIN_REVIEW', 'AI_VALIDATED', 'Verified'] },
        OR: [
          { ocrData: { contains: step1.sha256Hash } },
          { comments: { contains: step1.sha256Hash } },
        ],
      },
      select: { id: true },
    });

    if (duplicateHashDoc) {
      const msg = `Duplicate File Detected: SHA-256 (${step1.sha256Hash.slice(
        0,
        12
      )}...) is already uploaded under another startup.`;
      finalReasons.push(msg);
      finalForensicChecks.push({
        id: 'duplicate_hash',
        category: 'CROSS_CHECK',
        label: 'Global File SHA-256 Anti-Duplicate Check',
        status: 'FAIL',
        detail: msg,
      });
    }

    const candidateIds = Array.from(
      new Set(
        [
          step1.extractedFields.gstin,
          step1.extractedFields.pan,
          step1.extractedFields.fssai,
          step1.slot === 'INCORPORATION' ? step1.extractedFields.cin : null,
        ]
          .filter((v): v is string => Boolean(v && String(v).trim().length >= 6))
          .map((v) => v.trim().toUpperCase())
      )
    );

    for (const idVal of candidateIds) {
      const dupIdDoc = await db.document.findFirst({
        where: {
          companyId: { not: payload.companyId },
          status: { in: ['VERIFIED', 'PENDING_ADMIN_REVIEW', 'AI_VALIDATED', 'Verified'] },
          ocrData: { contains: idVal },
        },
        select: { id: true },
      });
      if (dupIdDoc) {
        const msg = `Duplicate Statutory ID: Identifier '${idVal}' is already registered under another company.`;
        finalReasons.push(msg);
        finalForensicChecks.push({
          id: 'duplicate_id',
          category: 'CROSS_CHECK',
          label: 'Global Statutory ID Anti-Duplicate Check',
          status: 'FAIL',
          detail: msg,
        });
        break;
      }
    }

    const accepted = finalReasons.length === 0 && step1.verdict === 'ACCEPTED';
    const dbDocStatus = accepted ? 'PENDING_ADMIN_REVIEW' : 'AUTO_REJECTED';
    const apiVerdict: 'ACCEPTED' | 'REJECTED' = accepted ? 'ACCEPTED' : 'REJECTED';
    const apiStatus = accepted ? 'STEP_1_PASSED' : 'AUTO_REJECTED';
    const finalMessage = accepted ? step1.message : finalReasons[0] || step1.message;
    const analysisLatencyMs = Math.max(1, Date.now() - startedAt);

    // Prepare Document ID, disk persistence (best-effort try/catch), and guaranteed non-null fileData
    const docId = crypto.randomUUID();
    const { relativePath: relativeFilePath } = await saveOriginalDocumentFile(
      payload.companyId,
      docId,
      originalName,
      fileBuffer
    );
    const protectedStreamUrl = `/api/documents/${docId}/file`;

    const storedFileData = clientPreviewBase64 || encodeDocumentBase64Fallback(fileBuffer);
    const storedMimeType = clientPreviewBase64
      ? clientPreviewMime
      : rawFileMime || detectedMime || 'application/octet-stream';

    const storedCommentsPayload = JSON.stringify({
      step1Status: dbDocStatus,
      verdict: accepted ? 'AUTHENTIC' : 'FAKE_OR_TAMPERED',
      recommendedStatus: dbDocStatus,
      detectedDocType: step1.detectedSlotLabel,
      detectedSlotCode: step1.detectedSlot,
      sha256Hash: step1.sha256Hash,
      analysisLatencyMs,
      extractedFields: step1.extractedFields,
      forensicChecks: finalForensicChecks,
      failureReasons: finalReasons,
      label: accepted
        ? 'Step 1 Passed: Machine Authentic — Ready for Admin Verification'
        : 'Auto-Rejected by Step 1 Machine Check',
      detectedType: step1.detectedSlotLabel,
      expectedType: type,
      reasons: finalReasons,
      softNotes: step1.softNotes,
      engineUsed: 'TypeScriptStep1Verifier',
    });

    const storedOcrPayload = JSON.stringify({
      ...step1.extractedFields,
      sha256Hash: step1.sha256Hash,
      storagePath: relativeFilePath,
      mimeType: storedMimeType,
    });

    const createdDoc = await db.document.create({
      data: {
        id: docId,
        name: originalName,
        type,
        url: protectedStreamUrl,
        filePath: relativeFilePath,
        fileData: storedFileData,
        mimeType: storedMimeType,
        status: dbDocStatus,
        ocrData: storedOcrPayload,
        comments: storedCommentsPayload,
        companyId: payload.companyId,
      },
      select: DOCUMENT_SAFE_SELECT,
    });

    await db.verification.create({
      data: {
        documentId: createdDoc.id,
        status: accepted ? 'PENDING' : 'REJECTED',
        adminId: 'SYSTEM_MACHINE_STEP1',
        comments: storedCommentsPayload,
        reviewedAt: new Date(),
      },
    });

    const passportSummary = await recalculatePassportStatus(payload.companyId);
    const companyVerification = await recomputeCompanyVerificationStatus(payload.companyId);

    await db.notification.create({
      data: {
        userId: payload.userId,
        title: accepted
          ? 'Step 1 Passed: Machine Authentic'
          : 'Auto-Rejected by Step 1 Machine Check',
        message: accepted
          ? `${createdDoc.name} (${step1.slotLabel}) passed Step 1 Machine Check.`
          : `${createdDoc.name} rejected: ${finalMessage}`,
        type: accepted ? 'VERIFIED' : 'COMMENT',
      },
    });

    await db.auditLog.create({
      data: {
        userId: payload.userId,
        companyId: payload.companyId,
        action: accepted ? 'VERIFY' : 'REJECT',
        details: `Step 1 Machine Check for ${createdDoc.name} (${type}): ${apiVerdict} -> ${dbDocStatus} (${analysisLatencyMs} ms). ${
          accepted ? 'Step 1 passed.' : finalMessage
        }`,
      },
    });

    const responseBody = {
      ok: accepted,
      verdict: apiVerdict,
      status: apiStatus,
      slot: step1.slot,
      slotLabel: step1.slotLabel,
      message: finalMessage,
      detectedId: step1.detectedId,
      checks: finalChecks,
      reasons: finalReasons,
      step1Report: {
        verdict: accepted ? 'AUTHENTIC' : 'FAKE_OR_TAMPERED',
        recommendedStatus: dbDocStatus,
        detectedDocType: step1.detectedSlotLabel,
        detectedSlotCode: step1.detectedSlot,
        sha256Hash: step1.sha256Hash,
        analysisLatencyMs,
        extractedFields: step1.extractedFields,
        forensicChecks: finalForensicChecks,
        failureReasons: finalReasons,
        reasons: finalReasons,
      },
      document: createdDoc,
      passportSummary,
      companyVerification,
    };

    return NextResponse.json(responseBody, { status: accepted ? 200 : 422 });
  } catch (error: any) {
    console.error('File upload error:', error);
    const errMsg = error?.message || 'Internal server error occurred.';
    return NextResponse.json(
      { ok: false, verdict: 'ERROR', message: errMsg, error: errMsg },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('session')?.value;

    if (!token) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyToken(token);
    if (!payload) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const companyId = searchParams.get('companyId');

    let documents: any[] = [];
    let requiredDocuments: any[] = [];
    let parsedCin: any = null;
    let passportSummary: any = null;
    let companyVerification: any = null;

    if (payload.role === 'STARTUP' && payload.companyId) {
      companyVerification = await recomputeCompanyVerificationStatus(payload.companyId);

      const [company, docs] = await Promise.all([
        db.company.findUnique({
          where: { id: payload.companyId },
          include: { passport: true },
        }),
        db.document.findMany({
          where: { companyId: payload.companyId },
          select: {
            ...DOCUMENT_SAFE_SELECT,
            aiExtraction: true,
          },
          orderBy: { createdAt: 'desc' },
        }),
      ]);

      documents = docs;
      if (company) {
        const cinInfo = getRequiredDocumentsForCIN(company.regNumber);
        parsedCin = cinInfo.parsed;
        requiredDocuments = cinInfo.requirements;
        passportSummary = {
          passportStatus: company.passport?.status || 'PENDING_VERIFICATION',
          verifiedCount: company.passport?.verifiedCount || 0,
          requiredCount: company.passport?.requiredCount || cinInfo.requirements.length,
        };
      }
    } else if (payload.role === 'ADMIN') {
      documents = await db.document.findMany({
        select: {
          ...DOCUMENT_SAFE_SELECT,
          company: true,
          verifications: {
            orderBy: { reviewedAt: 'desc' },
            take: 1,
          },
          aiExtraction: true,
        },
        orderBy: { createdAt: 'desc' },
      });
    } else if (payload.role === 'INSTITUTION' && payload.institutionId) {
      if (companyId) {
        const consentRequest = await db.request.findFirst({
          where: {
            companyId,
            institutionId: payload.institutionId,
            status: { in: ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'COMPLETED', 'PARTIAL'] },
          },
        });

        if (consentRequest) {
          documents = await db.document.findMany({
            where: { companyId },
            select: {
              ...DOCUMENT_SAFE_SELECT,
              aiExtraction: true,
            },
            orderBy: { createdAt: 'desc' },
          });
        }
      }
    }

    return NextResponse.json({
      documents,
      requiredDocuments,
      parsedCin,
      passportSummary,
      companyVerification,
    });
  } catch (error) {
    console.error('Fetch documents error:', error);
    return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
  }
}
