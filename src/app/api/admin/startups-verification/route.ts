import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { db } from '@/lib/db';
import { getRequiredDocumentsForCIN } from '@/lib/cinParser';
import { DOCUMENT_SAFE_SELECT } from '@/lib/documentStorage';
import { normalizeDocTypeCode } from '@/lib/passportStatus';

function safeParseJson(raw: string | null | undefined): Record<string, any> | null {
  if (!raw || !raw.trim().startsWith('{')) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function docPriority(status: string): number {
  const s = (status || '').toUpperCase();
  if (s === 'VERIFIED') return 4;
  if (s === 'PENDING_ADMIN_REVIEW' || s === 'UPLOADED' || s === 'PROCESSING') return 3;
  if (s === 'AUTO_REJECTED' || s === 'REJECTED') return 2;
  return 1;
}

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('session')?.value;
    if (!token) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }
    const payload = await verifyToken(token);
    if (!payload || payload.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const companies = await db.company.findMany({
      where: {
        verificationStatus: 'PENDING_ADMIN_REVIEW',
      },
      include: {
        user: { select: { id: true, email: true, name: true } },
        documents: {
          orderBy: { createdAt: 'desc' },
          select: {
            ...DOCUMENT_SAFE_SELECT,
            verifications: {
              orderBy: { reviewedAt: 'desc' },
              take: 1,
            },
          },
        },
        passport: true,
      },
      orderBy: { updatedAt: 'desc' },
    });

    const formattedStartups = companies.map((company) => {
      const { parsed: parsedCin, requirements } = getRequiredDocumentsForCIN(company.regNumber);

      // Group all uploads per normalized document type
      const docsByNormType = new Map<string, any[]>();
      const normalizedDocs = company.documents.map((d) => {
        const ocr = safeParseJson(d.ocrData) || {};
        const forensicReport = safeParseJson(d.comments);
        const normType = normalizeDocTypeCode(d.type);
        const enriched = {
          id: d.id,
          name: d.name,
          type: d.type,
          normalizedType: normType,
          url: `/api/documents/${d.id}/file`,
          filePath: d.filePath,
          mimeType: d.mimeType,
          status: d.status,
          version: d.version,
          ocrData: d.ocrData,
          parsedOcr: ocr,
          comments: d.comments,
          forensicReport,
          expiryDate: d.expiryDate,
          createdAt: d.createdAt,
          updatedAt: d.updatedAt,
          latestVerification: d.verifications?.[0] || null,
        };
        const arr = docsByNormType.get(normType) || [];
        arr.push(enriched);
        docsByNormType.set(normType, arr);
        return enriched;
      });

      const requiredNormTypes = new Set<string>();
      const checklist = requirements.map((req) => {
        const normReq = normalizeDocTypeCode(req.type);
        requiredNormTypes.add(normReq);
        const candidates = (docsByNormType.get(normReq) || []).sort((a, b) => {
          const prioDiff = docPriority(b.status) - docPriority(a.status);
          if (prioDiff !== 0) return prioDiff;
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });
        const primaryDoc = candidates[0] || null;
        return {
          slotType: req.type,
          label: req.label,
          layer: req.layerName || `Layer ${req.layer}`,
          reason: req.description,
          mandatory: true,
          slotStatus: primaryDoc ? primaryDoc.status : 'MISSING',
          document: primaryDoc,
          uploadHistory: candidates,
        };
      });

      const additionalDocuments = normalizedDocs.filter(
        (d) => !requiredNormTypes.has(d.normalizedType)
      );

      const requiredCount = checklist.length;
      const verifiedRequiredCount = checklist.filter(
        (c) => c.slotStatus === 'VERIFIED'
      ).length;
      const pendingReviewCount = normalizedDocs.filter(
        (d) =>
          d.status === 'PENDING_ADMIN_REVIEW' ||
          d.status === 'UPLOADED' ||
          d.status === 'PROCESSING'
      ).length;
      const autoRejectedCount = normalizedDocs.filter(
        (d) => d.status === 'AUTO_REJECTED' || d.status === 'REJECTED'
      ).length;
      const missingRequiredCount = checklist.filter((c) => c.slotStatus === 'MISSING').length;

      const passportStatus = company.passport?.status || 'PENDING_VERIFICATION';
      const isPassportVerified = passportStatus === 'VERIFIED';

      return {
        id: company.id,
        name: company.name,
        regNumber: company.regNumber,
        gcpStartupId: company.gcpStartupId,
        industry: company.industry || parsedCin.industrySector,
        corporateType: parsedCin.corporateType,
        sectorCategory: parsedCin.industrySector,
        country: company.country || 'India',
        address: company.address,
        founderName: company.user?.name || 'Founder',
        founderEmail: company.user?.email || 'N/A',
        verificationStatus: company.verificationStatus,
        adminReviewAttempts: company.adminReviewAttempts || 0,
        cooldownUntil: company.cooldownUntil,
        lastRejectionReason: company.lastRejectionReason,
        createdAt: company.createdAt,
        passport: company.passport
          ? {
              ...company.passport,
              w3cVc: safeParseJson(company.passport.w3cVcJson),
            }
          : null,
        passportStatus,
        isPassportVerified,
        requiredCount,
        verifiedRequiredCount,
        pendingReviewCount,
        autoRejectedCount,
        missingRequiredCount,
        allRequiredVerified: requiredCount > 0 && verifiedRequiredCount === requiredCount,
        checklist,
        additionalDocuments,
      };
    });

    // Prioritize startups with pending Step 2 admin reviews at the top
    formattedStartups.sort((a, b) => {
      if (a.pendingReviewCount !== b.pendingReviewCount) {
        return b.pendingReviewCount - a.pendingReviewCount;
      }
      if (a.isPassportVerified !== b.isPassportVerified) {
        return a.isPassportVerified ? 1 : -1;
      }
      return a.name.localeCompare(b.name);
    });

    const totals = {
      totalStartups: formattedStartups.length,
      pendingStartups: formattedStartups.filter((s) => s.pendingReviewCount > 0).length,
      pendingDocuments: formattedStartups.reduce((acc, s) => acc + s.pendingReviewCount, 0),
      verifiedStartups: formattedStartups.filter((s) => s.isPassportVerified).length,
    };

    return NextResponse.json({
      startups: formattedStartups,
      totals,
    });
  } catch (error: any) {
    console.error('Admin startups verification queue error:', error);
    return NextResponse.json(
      { message: error?.message || 'Failed to load startups verification queue' },
      { status: 500 }
    );
  }
}
