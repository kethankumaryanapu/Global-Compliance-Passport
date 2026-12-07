import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  recalculatePassportStatus,
  recomputeCompanyVerificationStatus,
} from '@/lib/passportStatus';
import { removeDocumentDiskFile } from '@/lib/documentStorage';

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const cookieStore = await cookies();
    const token = cookieStore.get('session')?.value;

    if (!token) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyToken(token);
    if (!payload || payload.role !== 'STARTUP' || !payload.companyId) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const doc = await db.document.findUnique({
      where: { id },
    });

    if (!doc || doc.companyId !== payload.companyId) {
      return NextResponse.json({ message: 'Document not found or unauthorized' }, { status: 404 });
    }

    const company = await db.company.findUnique({
      where: { id: payload.companyId },
      select: { verificationStatus: true, adminReviewAttempts: true, cooldownUntil: true },
    });

    if (
      company &&
      (company.verificationStatus === 'PERMANENTLY_REJECTED' ||
        (company.adminReviewAttempts || 0) >= 3)
    ) {
      return NextResponse.json(
        {
          message:
            'Maximum 3 verification attempts exhausted. Entity is permanently disqualified.',
          code: 'PERMANENTLY_REJECTED',
        },
        { status: 403 }
      );
    }

    if (
      company &&
      company.verificationStatus === 'REJECTED_COOLDOWN' &&
      company.cooldownUntil &&
      new Date() < new Date(company.cooldownUntil)
    ) {
      return NextResponse.json(
        {
          message: `Document changes are locked during the 7-day cooldown period until ${new Date(
            company.cooldownUntil
          ).toLocaleString()}.`,
          code: 'REJECTED_COOLDOWN',
        },
        { status: 403 }
      );
    }

    await removeDocumentDiskFile(doc);

    await db.document.delete({
      where: { id },
    });

    await db.auditLog.create({
      data: {
        userId: payload.userId,
        companyId: payload.companyId,
        action: 'REVOKE',
        details: `Deleted document ${doc.name} of type ${doc.type}.`,
      },
    });

    await recalculatePassportStatus(payload.companyId);
    await recomputeCompanyVerificationStatus(payload.companyId);

    return NextResponse.json({ message: 'Document deleted successfully!' });
  } catch (error: any) {
    console.error('Delete document error:', error);
    return NextResponse.json(
      { message: error.message || 'Internal server error occurred.' },
      { status: 500 }
    );
  }
}
