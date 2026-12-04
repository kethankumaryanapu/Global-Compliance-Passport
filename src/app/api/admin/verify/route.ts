import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { db } from '@/lib/db';
import { syncAndAuditCompanyWithFastAPI } from '@/lib/gcpPassportSync';
import { recalculatePassportStatus } from '@/lib/passportStatus';

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('session')?.value;

    if (!token) {
      return NextResponse.json({ message: 'Unauthorized: Session missing' }, { status: 401 });
    }

    const payload = await verifyToken(token);
    if (!payload || payload.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Unauthorized: Admin access required' }, { status: 401 });
    }

    const body = await request.json();
    const { documentId, status, comments } = body;

    if (!documentId || !status) {
      return NextResponse.json(
        { message: 'Missing documentId or target verification status.' },
        { status: 400 }
      );
    }

    if (status === 'REJECTED' && !String(comments || '').trim()) {
      return NextResponse.json(
        { message: 'Admin rejection requires explicit remarks.' },
        { status: 400 }
      );
    }

    const doc = await db.document.findUnique({
      where: { id: documentId },
      include: {
        company: {
          include: {
            user: true,
            passport: true,
          },
        },
      },
    });

    if (!doc) {
      return NextResponse.json({ message: 'Document not found.' }, { status: 404 });
    }

    const wasVerifiedBefore = doc.company?.passport?.status === 'VERIFIED';

    if (status === 'VERIFIED' && doc.status === 'AUTO_REJECTED') {
      return NextResponse.json(
        {
          message:
            'Cannot approve an AUTO_REJECTED document. Startup must re-upload a machine-authentic file passing Step 1 first.',
        },
        { status: 400 }
      );
    }

    // Preserve Step 1 JSON report inside comments while adding admin remarks if present
    let mergedComments = comments || doc.comments || null;
    if (doc.comments && doc.comments.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(doc.comments);
        mergedComments = JSON.stringify({
          ...parsed,
          adminDecision: status,
          adminRemarks: comments || null,
          adminReviewedAt: new Date().toISOString(),
        });
      } catch {
        mergedComments = comments || doc.comments;
      }
    }

    await db.document.update({
      where: { id: documentId },
      data: {
        status,
        comments: mergedComments,
      },
    });

    const pendingVerification = await db.verification.findFirst({
      where: { documentId, status: 'PENDING' },
    });

    if (pendingVerification) {
      await db.verification.update({
        where: { id: pendingVerification.id },
        data: {
          status,
          adminId: payload.userId,
          comments: comments || null,
          reviewedAt: new Date(),
        },
      });
    } else {
      await db.verification.create({
        data: {
          documentId,
          status,
          adminId: payload.userId,
          comments: comments || null,
          reviewedAt: new Date(),
        },
      });
    }

    await db.auditLog.create({
      data: {
        userId: payload.userId,
        companyId: doc.companyId,
        action: status === 'VERIFIED' ? 'APPROVE' : 'REJECT',
        details: `Step 2 Admin reviewed ${doc.name} (${doc.type}): ${status}. Remarks: ${
          comments || 'Approved after physical/manual verification.'
        }`,
      },
    });

    await db.notification.create({
      data: {
        userId: doc.company.userId,
        title: `Step 2 Verification: ${status === 'VERIFIED' ? 'Approved' : 'Rejected'}`,
        message: `Your document ${doc.name} was marked ${status} by the Compliance Admin. Remarks: ${
          comments || 'Approved.'
        }`,
        type: status === 'VERIFIED' ? 'VERIFIED' : 'COMMENT',
      },
    });

    const passportSummary = await recalculatePassportStatus(doc.companyId);

    if (status === 'VERIFIED' || wasVerifiedBefore) {
      await syncAndAuditCompanyWithFastAPI(doc.companyId);
    }

    const freshPassport = await db.compliancePassport.findUnique({
      where: { companyId: doc.companyId },
    });

    const passportJustVerified =
      !wasVerifiedBefore && passportSummary.passportStatus === 'VERIFIED';

    if (passportJustVerified) {
      await db.auditLog.create({
        data: {
          userId: payload.userId,
          companyId: doc.companyId,
          action: 'APPROVE',
          details: `Verified Compliance Passport ${
            freshPassport?.passportId || ''
          } issued for ${doc.company.name} (${
            freshPassport?.signatureAlgorithm || 'RSA-PSS-2048'
          }, VC: ${freshPassport?.vcId || 'synced'}).`,
        },
      });

      await db.notification.create({
        data: {
          userId: doc.company.userId,
          title: 'Verified Compliance Passport Issued',
          message: `All ${passportSummary.totalRequired} mandatory CIN documents for ${doc.company.name} are now verified. Your Verified Compliance Passport (${freshPassport?.passportId || ''}) is active!`,
          type: 'VERIFIED',
        },
      });
    }

    return NextResponse.json({
      message: `Step 2 verification saved as ${status}`,
      passportSummary,
      passportJustVerified,
      passport: freshPassport,
    });
  } catch (error: any) {
    console.error('Verify error:', error);
    return NextResponse.json(
      { message: error.message || 'Internal server error occurred.' },
      { status: 500 }
    );
  }
}
