import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { hashPassword, verifyPasswordResetToken } from '@/lib/auth';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const token = String(body?.token || '').trim();
    const newPassword = String(body?.newPassword || '');

    if (!token || !newPassword) {
      return NextResponse.json(
        { message: 'Reset token and new password are required.' },
        { status: 400 }
      );
    }

    if (newPassword.length < 6) {
      return NextResponse.json(
        { message: 'Password must be at least 6 characters long.' },
        { status: 400 }
      );
    }

    const decoded = await verifyPasswordResetToken(token);
    if (!decoded) {
      return NextResponse.json(
        { message: 'Invalid or expired password reset token.' },
        { status: 400 }
      );
    }

    const user = await db.user.findUnique({
      where: { id: decoded.userId },
    });
    if (!user || user.email.toLowerCase() !== decoded.email.toLowerCase()) {
      return NextResponse.json(
        { message: 'Account associated with reset token was not found.' },
        { status: 404 }
      );
    }

    const passwordHash = await hashPassword(newPassword);
    await db.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    return NextResponse.json({
      message: 'Password updated successfully',
    });
  } catch (error: any) {
    console.error('Reset password error:', error);
    return NextResponse.json(
      { message: error?.message || 'Unable to reset password.' },
      { status: 500 }
    );
  }
}
