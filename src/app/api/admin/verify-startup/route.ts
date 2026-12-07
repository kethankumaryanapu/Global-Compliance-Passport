import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { db } from '@/lib/db';
import { recalculatePassportStatus } from '@/lib/passportStatus';
import { syncAndAuditCompanyWithFastAPI } from '@/lib/gcpPassportSync';

const COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('session')?.value;

    if (!token) {
      return NextResponse.json({ message: 'Unauthorized: Session missing' }, { status: 401 });
    }

    const payload = await verifyToken(token);
    if (!payload || payload.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const body = await request.json();
    const companyId = String(body?.companyId || '').trim();
    const decision = String(body?.decision || '').trim().toUpperCase();
    const reason = String(body?.reason || '').trim();

    if (!companyId || !['ACCEPT', 'REJECT'].includes(decision)) {
      return NextResponse.json(
        { message: 'companyId and valid decision (ACCEPT | REJECT) are required.' },
        { status: 400 }
      );
    }

    const company = await db.company.findUnique({
      where: { id: companyId },
      include: {
        user: true,
        passport: true,
        documents: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!company) {
      return NextResponse.json({ message: 'Startup company not found.' }, { status: 404 });
    }

    if (company.verificationStatus === 'PERMANENTLY_REJECTED' || company.adminReviewAttempts >= 3) {
      return NextResponse.json(
        { message: 'This startup has already reached maximum 3 rejected attempts.' },
        { status: 409 }
      );
    }

    const submittedDocs = company.documents.filter((d) =>
      ['PENDING_ADMIN_REVIEW', 'UPLOADED', 'PROCESSING', 'VERIFIED', 'Verified'].includes(
        d.status
      )
    );

    if (decision === 'ACCEPT') {
      // Mark all submitted documents VERIFIED
      for (const doc of submittedDocs) {
        let mergedComments = doc.comments || null;
        if (doc.comments && doc.comments.trim().startsWith('{')) {
          try {
            const parsed = JSON.parse(doc.comments);
            mergedComments = JSON.stringify({
              ...parsed,
              adminDecision: 'VERIFIED',
              adminRemarks: reason || 'Approved during Authority Step 2 visual verification.',
              adminReviewedAt: new Date().toISOString(),
            });
          } catch {
            // Keep existing comments
          }
        }

        await db.document.update({
          where: { id: doc.id },
          data: {
            status: 'VERIFIED',
            comments: mergedComments,
          },
        });

        const existingPending = await db.verification.findFirst({
          where: { documentId: doc.id, status: 'PENDING' },
        });
        if (existingPending) {
          await db.verification.update({
            where: { id: existingPending.id },
            data: {
              status: 'VERIFIED',
              adminId: payload.userId,
              comments: reason || 'Startup submission approved in Step 2 Authority review.',
              reviewedAt: new Date(),
            },
          });
        } else {
          await db.verification.create({
            data: {
              documentId: doc.id,
              status: 'VERIFIED',
              adminId: payload.userId,
              comments: reason || 'Startup submission approved in Step 2 Authority review.',
              reviewedAt: new Date(),
            },
          });
        }
      }

      await db.company.update({
        where: { id: company.id },
        data: {
          verificationStatus: 'VERIFIED',
          cooldownUntil: null,
          lastRejectionReason: null,
        },
      });

      const passportSummary = await recalculatePassportStatus(company.id);
      await syncAndAuditCompanyWithFastAPI(company.id);

      const updatedPassport = await db.compliancePassport.findUnique({
        where: { companyId: company.id },
      });

      await db.auditLog.create({
        data: {
          userId: payload.userId,
          companyId: company.id,
          action: 'APPROVE',
          details: `Admin verified startup ${company.name} (${company.regNumber}) and issued W3C Compliance Passport ${
            updatedPassport?.passportId || ''
          }.`,
        },
      });

      await db.notification.create({
        data: {
          userId: company.userId,
          title: 'Verified Compliance Passport Issued',
          message: `Congratulations! All compliance documents for ${company.name} have been approved by the Admin. Your W3C Compliance Passport (${
            updatedPassport?.passportId || ''
          }) is now VERIFIED.`,
          type: 'VERIFIED',
        },
      });

      return NextResponse.json({
        message: 'Startup approved and W3C Compliance Passport issued.',
        verificationStatus: 'VERIFIED',
        passportSummary,
        passport: updatedPassport,
      });
    }

    // decision === 'REJECT'
    const nextAttempts = (company.adminReviewAttempts || 0) + 1;
    const isPermanent = nextAttempts >= 3;
    const cooldownEnd = isPermanent ? null : new Date(Date.now() + COOLDOWN_MS);
    const rejectionReason =
      reason ||
      (isPermanent
        ? 'Final submission attempt (3/3) rejected during Authority visual inspection.'
        : `Submission attempt ${nextAttempts} of 3 rejected during Authority visual inspection.`);

    // Mark current batch documents REJECTED so startup must upload fresh scans after cooldown
    for (const doc of submittedDocs) {
      let mergedComments = rejectionReason;
      if (doc.comments && doc.comments.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(doc.comments);
          mergedComments = JSON.stringify({
            ...parsed,
            adminDecision: 'REJECTED',
            adminRemarks: rejectionReason,
            adminReviewedAt: new Date().toISOString(),
          });
        } catch {
          mergedComments = rejectionReason;
        }
      }

      await db.document.update({
        where: { id: doc.id },
        data: {
          status: 'REJECTED',
          comments: mergedComments,
        },
      });

      const existingPending = await db.verification.findFirst({
        where: { documentId: doc.id, status: 'PENDING' },
      });
      if (existingPending) {
        await db.verification.update({
          where: { id: existingPending.id },
          data: {
            status: 'REJECTED',
            adminId: payload.userId,
            comments: rejectionReason,
            reviewedAt: new Date(),
          },
        });
      } else {
        await db.verification.create({
          data: {
            documentId: doc.id,
            status: 'REJECTED',
            adminId: payload.userId,
            comments: rejectionReason,
            reviewedAt: new Date(),
          },
        });
      }
    }

    const nextVerificationStatus = isPermanent ? 'PERMANENTLY_REJECTED' : 'REJECTED_COOLDOWN';

    await db.company.update({
      where: { id: company.id },
      data: {
        adminReviewAttempts: isPermanent ? 3 : nextAttempts,
        verificationStatus: nextVerificationStatus,
        cooldownUntil: cooldownEnd,
        lastRejectionReason: rejectionReason,
      },
    });

    if (company.passport) {
      await db.compliancePassport.update({
        where: { id: company.passport.id },
        data: {
          status: isPermanent ? 'REVOKED' : 'PENDING_VERIFICATION',
          verifiedCount: 0,
        },
      });
    }

    await db.auditLog.create({
      data: {
        userId: payload.userId,
        companyId: company.id,
        action: 'REJECT',
        details: isPermanent
          ? `Admin permanently rejected ${company.name} after 3/3 failed attempts. Reason: ${rejectionReason}`
          : `Admin rejected ${company.name} (Attempt ${nextAttempts}/3). 7-day cooldown until ${cooldownEnd?.toISOString()}. Reason: ${rejectionReason}`,
      },
    });

    await db.notification.create({
      data: {
        userId: company.userId,
        title: isPermanent
          ? 'Verification Permanently Rejected (3/3 Attempts)'
          : `Submission Rejected (Attempt ${nextAttempts}/3) — 7-Day Cooldown`,
        message: isPermanent
          ? `Your entity (${company.name}) has exhausted all 3 verification attempts and cannot obtain a Compliance Passport. Reason: ${rejectionReason}`
          : `Your submission was rejected (${rejectionReason}). Resubmission is locked for 7 days until ${cooldownEnd?.toLocaleString()}.`,
        type: 'COMMENT',
      },
    });

    return NextResponse.json({
      message: isPermanent
        ? 'Startup permanently rejected after 3 attempts.'
        : `Startup rejected. 7-day cooldown active until ${cooldownEnd?.toLocaleString()}.`,
      verificationStatus: nextVerificationStatus,
      adminReviewAttempts: isPermanent ? 3 : nextAttempts,
      cooldownUntil: cooldownEnd ? cooldownEnd.toISOString() : null,
      lastRejectionReason: rejectionReason,
    });
  } catch (error: any) {
    console.error('Admin verify-startup error:', error);
    return NextResponse.json(
      { message: error?.message || 'Failed to record startup verification decision.' },
      { status: 500 }
    );
  }
}
