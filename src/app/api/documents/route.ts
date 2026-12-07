import { NextResponse } from 'next/server';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { db } from '@/lib/db';
import { processDocumentOCR } from '@/lib/ocr';
import { runStep1MachineVerification } from '@/lib/validationEngine';
import { processDocumentAI } from '@/lib/aiService';
import {
  recalculatePassportStatus,
  recomputeCompanyVerificationStatus,
} from '@/lib/passportStatus';
import { getRequiredDocumentsForCIN } from '@/lib/cinParser';
import {
  analyzeDocumentWithFastAPI,
  DocumentForensicReport,
  ForensicCheckItem,
} from '@/lib/gcpBackend';
import crypto from 'crypto';
import {
  DOCUMENT_SAFE_SELECT,
  encodeDocumentBase64Fallback,
  inferMimeType,
  removeDocumentDiskFile,
  saveOriginalDocumentFile,
  stripDataUrlPrefix,
} from '@/lib/documentStorage';
import {
  ensureCompanySyncedWithFastAPI,
  isFastApiStartupNotFoundError,
} from '@/lib/gcpPassportSync';

function safeParseJson(raw: string | null | undefined): Record<string, any> {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('session')?.value;

    if (!token) {
      return NextResponse.json({ message: 'Unauthorized: Session missing' }, { status: 401 });
    }

    const payload = await verifyToken(token);
    if (!payload || payload.role !== 'STARTUP' || !payload.companyId) {
      return NextResponse.json({ message: 'Unauthorized: Invalid permissions' }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get('file') as File;
    const type = String(formData.get('type') || '').trim();
    const name = String(formData.get('name') || file?.name || 'credential').trim();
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
        { message: 'File object and document type are required.' },
        { status: 400 }
      );
    }

    const company = await db.company.findUnique({
      where: { id: payload.companyId },
    });
    if (!company) {
      return NextResponse.json({ message: 'Startup company profile not found.' }, { status: 404 });
    }

    // Enforce 3-strike permanent disqualification & 7-day resubmission cooldown
    if (company.verificationStatus === 'PERMANENTLY_REJECTED' || (company.adminReviewAttempts || 0) >= 3) {
      return NextResponse.json(
        {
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
            message: `Resubmission locked during 7-day cooldown period until ${unlockDate.toLocaleString()}.`,
            code: 'REJECTED_COOLDOWN',
            cooldownUntil: unlockDate.toISOString(),
          },
          { status: 403 }
        );
      }

      // Cooldown expired: unlock company for fresh Step 1 submissions
      await db.company.update({
        where: { id: company.id },
        data: {
          verificationStatus: 'INCOMPLETE',
          cooldownUntil: null,
        },
      });
    } else if (company.verificationStatus === 'REJECTED_COOLDOWN') {
      await db.company.update({
        where: { id: company.id },
        data: { verificationStatus: 'INCOMPLETE', cooldownUntil: null },
      });
    }

    const originalName = name || file.name || 'credential';
    const rawFileMime = (file.type || '').trim().toLowerCase();
    const detectedMime =
      rawFileMime && rawFileMime !== 'application/octet-stream'
        ? rawFileMime
        : inferMimeType(originalName, file.type);
    const fileBuffer = Buffer.from(await file.arrayBuffer());

    // Always persist base64 fallback on create (prefer client canvas JPEG preview, else raw file up to 10 MB)
    const initialFileData = clientPreviewBase64 || encodeDocumentBase64Fallback(fileBuffer);
    const initialStoredMime = clientPreviewBase64
      ? clientPreviewMime
      : rawFileMime || detectedMime || 'application/octet-stream';

    // Create initial document record to allocate canonical UUID
    const doc = await db.document.create({
      data: {
        name: originalName,
        type,
        url: '',
        fileData: initialFileData,
        mimeType: initialStoredMime,
        status: 'PROCESSING',
        ocrData: '{}',
        companyId: payload.companyId,
      },
      select: {
        id: true,
        name: true,
      },
    });

    // Save raw original bytes to storage/uploads/<docId>_<safeFileName> (try/catch safe)
    const { relativePath: relativeFilePath, absolutePath: absoluteFilePath } =
      await saveOriginalDocumentFile(payload.companyId, doc.id, originalName, fileBuffer);
    const protectedStreamUrl = `/api/documents/${doc.id}/file`;

    await db.document.update({
      where: { id: doc.id },
      data: {
        url: protectedStreamUrl,
        filePath: relativeFilePath,
        fileData: initialFileData,
        mimeType: initialStoredMime,
      },
      select: { id: true },
    });

    await db.auditLog.create({
      data: {
        userId: payload.userId,
        companyId: payload.companyId,
        action: 'UPLOAD',
        details: `Uploaded ${doc.name} (${type}). Starting 6-stage Step 1 Machine Forensics.`,
      },
    });

    // Fetch existing PAN and GSTIN for this startup to enforce intra-company cross-checks
    const existingCompanyDocs = await db.document.findMany({
      where: {
        companyId: payload.companyId,
        id: { not: doc.id },
        status: { in: ['VERIFIED', 'PENDING_ADMIN_REVIEW', 'AI_VALIDATED', 'Verified'] },
      },
      select: {
        id: true,
        ocrData: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    let existingPan: string | null = null;
    let existingGstin: string | null = null;
    for (const d of existingCompanyDocs) {
      const parsed = safeParseJson(d.ocrData);
      if (!existingPan && (parsed.pan || parsed.panNumber)) {
        existingPan = String(parsed.pan || parsed.panNumber).trim().toUpperCase();
      }
      if (!existingGstin && (parsed.gstin || parsed.gstNumber)) {
        existingGstin = String(parsed.gstin || parsed.gstNumber).trim().toUpperCase();
      }
    }

    // Step 1A: Run FastAPI 6-Stage Document Forensics & Authenticity Engine
    let forensicReport: DocumentForensicReport;
    let engineUsed = 'FastAPIForensicVerifier';

    try {
      const forensicPayload = {
        fileBuffer,
        filename: name || file.name,
        contentType: file.type,
        targetSlot: type,
        companyName: company.name,
        registeredCin: company.regNumber,
        existingPan,
        existingGstin,
      };
      try {
        forensicReport = await analyzeDocumentWithFastAPI(forensicPayload);
      } catch (innerErr: any) {
        if (isFastApiStartupNotFoundError(innerErr) || innerErr?.status === 404) {
          await ensureCompanySyncedWithFastAPI(company.id);
          forensicReport = await analyzeDocumentWithFastAPI(forensicPayload);
        } else {
          throw innerErr;
        }
      }
    } catch (fastApiErr: any) {
      const isWarmupOrTimeout =
        Boolean(fastApiErr?.isWarmup) ||
        fastApiErr?.status === 503 ||
        fastApiErr?.name === 'TimeoutError' ||
        fastApiErr?.name === 'AbortError';

      if (isWarmupOrTimeout) {
        await db.document.delete({ where: { id: doc.id } }).catch(() => {});
        await removeDocumentDiskFile({ filePath: relativeFilePath, url: protectedStreamUrl });
        return NextResponse.json(
          {
            error: 'Verification engine is warming up. Please retry in 5 seconds.',
            message: 'Verification engine is warming up. Please retry in 5 seconds.',
          },
          { status: 503 }
        );
      }

      console.warn(
        'FastAPI forensic analyzer unavailable, falling back to local Step 1 validator:',
        fastApiErr?.message
      );
      engineUsed = 'LocalStep1Fallback';
      const ocrResult = await processDocumentOCR(absoluteFilePath, type, payload.companyId, doc.id);
      const legacyReport = await runStep1MachineVerification({
        docId: doc.id,
        expectedSlotType: type,
        detectedFriendlyType: ocrResult.documentType,
        detectedCode: ocrResult.normalizedCode,
        ocrFields: ocrResult.extractedFields,
        ocrText: ocrResult.ocrText,
        expiryDate: ocrResult.expiryDate,
        companyId: payload.companyId,
        filename: name || file.name,
      });
      const fallbackHash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
      const checksList: ForensicCheckItem[] = [
        {
          id: 'magic_bytes',
          category: 'FORENSIC',
          label: 'File Integrity & Magic Bytes',
          status: legacyReport.checks.ocrReadable ? 'PASS' : 'FAIL',
          detail: legacyReport.checks.ocrReadable
            ? 'File text readable.'
            : 'Document text or metadata unreadable.',
        },
        {
          id: 'metadata_ela',
          category: 'FORENSIC',
          label: 'PDF/Image Tamper & Metadata Scan',
          status: 'WARN',
          detail: 'FastAPI forensic engine offline; binary metadata/ELA scan bypassed.',
        },
        {
          id: 'slot_match',
          category: 'CLASSIFICATION',
          label: 'Document Type & Slot Match',
          status: legacyReport.checks.typeAlignment ? 'PASS' : 'FAIL',
          detail: legacyReport.checks.typeAlignment
            ? `Aligned with ${type}.`
            : `Detected ${ocrResult.documentType} instead of ${type}.`,
        },
        {
          id: 'id_checksum',
          category: 'STATUTORY',
          label: 'Statutory Pattern & Mathematical Checksum',
          status: legacyReport.checks.patternValid ? 'PASS' : 'FAIL',
          detail: legacyReport.checks.patternValid
            ? 'Statutory pattern matched.'
            : 'Pattern validation failed.',
        },
        {
          id: 'identity_binding',
          category: 'CROSS_CHECK',
          label: 'CIN, State & Company Identity Match',
          status: legacyReport.checks.companyIdentityMatch ? 'PASS' : 'FAIL',
          detail: legacyReport.checks.companyIdentityMatch
            ? 'Company identity matched.'
            : 'Company name or CIN mismatch.',
        },
        {
          id: 'validity_dates',
          category: 'VALIDITY',
          label: 'Expiry & Issue Date Verification',
          status: legacyReport.checks.notExpired ? 'PASS' : 'FAIL',
          detail: legacyReport.checks.notExpired ? 'Not expired.' : 'Document expired.',
        },
      ];
      forensicReport = {
        verdict: legacyReport.step1Status === 'PENDING_ADMIN_REVIEW' ? 'AUTHENTIC' : 'FAKE_OR_TAMPERED',
        recommendedStatus: legacyReport.step1Status,
        detectedDocType: ocrResult.documentType,
        sha256Hash: fallbackHash,
        analysisLatencyMs: 0,
        extractedFields: ocrResult.extractedFields,
        forensicChecks: checksList,
        failureReasons: legacyReport.reasons,
      };
    }

    // Optional LLM post-OCR enrichment when GEMINI_API_KEY is configured
    try {
      await processDocumentAI(doc.id, JSON.stringify(forensicReport.extractedFields));
    } catch {
      // Optional AI enrichment; deterministic forensic verification proceeds regardless
    }

    // Strip internal preview payload from forensicReport before saving comments/returning JSON
    const {
      compactPreviewBase64,
      compactPreviewMime: _compactPreviewMime,
      ...sanitizedReport
    } = forensicReport;

    // Step 1B: Global Database Anti-Duplicate Fraud Checks against PostgreSQL
    const failureReasons = [...(sanitizedReport.failureReasons || [])];
    const forensicChecks = [...(sanitizedReport.forensicChecks || [])];
    const extracted = { ...(sanitizedReport.extractedFields || {}) };
    forensicReport = sanitizedReport;

    // 1. Check SHA-256 duplicate across other companies
    const duplicateHashDoc = await db.document.findFirst({
      where: {
        id: { not: doc.id },
        companyId: { not: payload.companyId },
        status: { in: ['VERIFIED', 'PENDING_ADMIN_REVIEW', 'AI_VALIDATED', 'Verified'] },
        OR: [
          { ocrData: { contains: forensicReport.sha256Hash } },
          { comments: { contains: forensicReport.sha256Hash } },
        ],
      },
    });
    if (duplicateHashDoc) {
      const msg = `DUPLICATE_FILE_HASH: Identical file SHA-256 (${forensicReport.sha256Hash.slice(
        0,
        12
      )}...) was already uploaded under another startup.`;
      forensicChecks.push({
        id: 'duplicate_hash',
        category: 'CROSS_CHECK',
        label: 'Global File SHA-256 Anti-Duplicate Check',
        status: 'FAIL',
        detail: msg,
      });
      failureReasons.push(msg);
    } else {
      forensicChecks.push({
        id: 'duplicate_hash',
        category: 'CROSS_CHECK',
        label: 'Global File SHA-256 Anti-Duplicate Check',
        status: 'PASS',
        detail: 'Unique file SHA-256 fingerprint — no cross-company duplicate file detected.',
      });
    }

    // 2. Check extracted statutory documentNumber / GSTIN / PAN / FSSAI / CIN across other companies
    const candidateIds = Array.from(
      new Set(
        [
          extracted.gstin,
          extracted.pan,
          extracted.fssai,
          extracted.documentNumber,
          type === 'INCORPORATION' ? extracted.cin : null,
        ]
          .filter((v) => v !== null && v !== undefined)
          .map((v) => String(v).trim().toUpperCase())
          .filter((v) => v.length >= 6)
      )
    );

    let duplicateIdFound: string | null = null;
    for (const idVal of candidateIds) {
      const dupDoc = await db.document.findFirst({
        where: {
          id: { not: doc.id },
          companyId: { not: payload.companyId },
          status: { in: ['VERIFIED', 'PENDING_ADMIN_REVIEW', 'AI_VALIDATED', 'Verified'] },
          ocrData: { contains: idVal },
        },
      });
      if (dupDoc) {
        duplicateIdFound = idVal;
        break;
      }
    }

    if (duplicateIdFound) {
      const msg = `DUPLICATE_STATUTORY_ID: Identifier '${duplicateIdFound}' is already registered under another company.`;
      forensicChecks.push({
        id: 'duplicate_id',
        category: 'CROSS_CHECK',
        label: 'Global Statutory ID Anti-Duplicate Check',
        status: 'FAIL',
        detail: msg,
      });
      failureReasons.push(msg);
    } else {
      forensicChecks.push({
        id: 'duplicate_id',
        category: 'CROSS_CHECK',
        label: 'Global Statutory ID Anti-Duplicate Check',
        status: 'PASS',
        detail:
          candidateIds.length > 0
            ? `Verified unique statutory ID(s): ${candidateIds.join(', ')}.`
            : 'No conflicting duplicate identifiers found across startups.',
      });
    }

    // 3. Enforce PAN <-> GSTIN consistency against startup's already-uploaded PAN/GST
    const normType = type.trim().toUpperCase();
    const extractedGstin = extracted.gstin ? String(extracted.gstin).trim().toUpperCase() : '';
    const extractedPan = extracted.pan ? String(extracted.pan).trim().toUpperCase() : '';
    if (normType === 'GST' && extractedGstin.length === 15 && existingPan) {
      const embPan = extractedGstin.slice(2, 12);
      if (embPan !== existingPan) {
        const msg = `PAN_GSTIN_MISMATCH: GSTIN embedded PAN '${embPan}' does not match startup's uploaded Company PAN '${existingPan}'.`;
        if (!failureReasons.includes(msg)) {
          failureReasons.push(msg);
        }
        forensicChecks.push({
          id: 'pan_gstin_binding',
          category: 'CROSS_CHECK',
          label: 'Startup PAN ↔ GSTIN Binding',
          status: 'FAIL',
          detail: msg,
        });
      }
    } else if (normType === 'PAN' && extractedPan.length === 10 && existingGstin && existingGstin.length === 15) {
      const embPan = existingGstin.slice(2, 12);
      if (extractedPan !== embPan) {
        const msg = `PAN_GSTIN_MISMATCH: Uploaded Company PAN '${extractedPan}' does not match embedded PAN '${embPan}' in existing GSTIN '${existingGstin}'.`;
        if (!failureReasons.includes(msg)) {
          failureReasons.push(msg);
        }
        forensicChecks.push({
          id: 'pan_gstin_binding',
          category: 'CROSS_CHECK',
          label: 'Startup PAN ↔ GSTIN Binding',
          status: 'FAIL',
          detail: msg,
        });
      }
    }

    // Final Verdict Determination
    const anyFail = forensicChecks.some((c) => c.status === 'FAIL');
    const finalVerdict: 'AUTHENTIC' | 'FAKE_OR_TAMPERED' = anyFail
      ? 'FAKE_OR_TAMPERED'
      : 'AUTHENTIC';
    const finalStatus: 'PENDING_ADMIN_REVIEW' | 'AUTO_REJECTED' = anyFail
      ? 'AUTO_REJECTED'
      : 'PENDING_ADMIN_REVIEW';

    const uniqueReasons = Array.from(new Set(failureReasons));

    const finalForensicReport: DocumentForensicReport = {
      ...forensicReport,
      verdict: finalVerdict,
      recommendedStatus: finalStatus,
      forensicChecks,
      failureReasons: uniqueReasons,
    };

    // Map check results for legacy components (AdminQueue / AdminReviewModal compatibility)
    const statusById = Object.fromEntries(forensicChecks.map((c) => [c.id, c.status !== 'FAIL']));
    const legacyChecks = {
      ocrReadable: statusById.magic_bytes !== false,
      typeAlignment: statusById.slot_match !== false,
      patternValid: statusById.id_checksum !== false,
      companyIdentityMatch:
        statusById.identity_binding !== false && statusById.pan_gstin_binding !== false,
      notExpired: statusById.validity_dates !== false,
      notDuplicate: statusById.duplicate_hash !== false && statusById.duplicate_id !== false,
    };

    const parsedExpiry =
      extracted.expiryDate && !Number.isNaN(new Date(String(extracted.expiryDate)).getTime())
        ? new Date(String(extracted.expiryDate))
        : null;

    const storedCommentsPayload = JSON.stringify({
      ...finalForensicReport,
      step1Status: finalStatus,
      label:
        finalStatus === 'PENDING_ADMIN_REVIEW'
          ? 'Step 1 Passed: Machine Authentic — Awaiting Admin Verification'
          : 'Machine Rejected — Fake / Tampered / Mismatch',
      detectedType: finalForensicReport.detectedDocType,
      expectedType: type,
      reasons: uniqueReasons,
      checks: legacyChecks,
      engineUsed,
    });

    const storedOcrPayload = JSON.stringify({
      ...extracted,
      sha256Hash: finalForensicReport.sha256Hash,
      storagePath: relativeFilePath,
      mimeType: detectedMime,
    });

    // Always preserve non-null fileData + matching mimeType in PostgreSQL
    const finalFileData =
      clientPreviewBase64 || compactPreviewBase64 || encodeDocumentBase64Fallback(fileBuffer);
    const finalMimeType = clientPreviewBase64
      ? clientPreviewMime
      : compactPreviewBase64
      ? 'image/jpeg'
      : initialStoredMime;

    const updatedDoc = await db.document.update({
      where: { id: doc.id },
      data: {
        status: finalStatus,
        type,
        fileData: finalFileData,
        mimeType: finalMimeType,
        ocrData: storedOcrPayload,
        expiryDate: parsedExpiry,
        comments: storedCommentsPayload,
      },
      select: DOCUMENT_SAFE_SELECT,
    });

    // Record Step 1 verification outcome; AUTO_REJECTED stays out of Admin pending queue
    await db.verification.create({
      data: {
        documentId: doc.id,
        status: finalStatus === 'PENDING_ADMIN_REVIEW' ? 'PENDING' : 'REJECTED',
        adminId: 'SYSTEM_MACHINE_STEP1',
        comments: storedCommentsPayload,
        reviewedAt: new Date(),
      },
    });

    const passportSummary = await recalculatePassportStatus(payload.companyId);
    const companyVerification = await recomputeCompanyVerificationStatus(payload.companyId);

    const passedStep1 = finalStatus === 'PENDING_ADMIN_REVIEW';
    await db.notification.create({
      data: {
        userId: payload.userId,
        title: passedStep1
          ? 'Step 1 Passed: Machine Authentic — Awaiting Admin Review'
          : 'Step 1 Rejected: Fake / Tampered / Mismatch',
        message: passedStep1
          ? `${updatedDoc.name} passed all 6 forensic & statutory checks (${finalForensicReport.analysisLatencyMs} ms) and entered Step 2 Admin Review.`
          : `${updatedDoc.name} was auto-rejected at Step 1: ${uniqueReasons.join(' ')}`,
        type: passedStep1 ? 'VERIFIED' : 'COMMENT',
      },
    });

    await db.auditLog.create({
      data: {
        userId: payload.userId,
        companyId: payload.companyId,
        action: passedStep1 ? 'VERIFY' : 'REJECT',
        details: `Step 1 Forensic Verdict for ${updatedDoc.name} (${type}): ${finalVerdict} -> ${finalStatus}. SHA256=${finalForensicReport.sha256Hash.slice(
          0,
          16
        )} (${finalForensicReport.analysisLatencyMs} ms). ${
          passedStep1 ? 'Queued for Step 2 Admin Verification.' : uniqueReasons.join(' ')
        }`,
      },
    });

    return NextResponse.json({
      status: finalStatus,
      forensicReport: finalForensicReport,
      step1Report: {
        ...finalForensicReport,
        reasons: uniqueReasons,
      },
      document: updatedDoc,
      passportSummary,
      companyVerification,
    });
  } catch (error: any) {
    console.error('File upload error:', error);
    const errMsg = error?.message || 'Internal server error occurred.';
    return NextResponse.json(
      { error: errMsg, message: errMsg },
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
