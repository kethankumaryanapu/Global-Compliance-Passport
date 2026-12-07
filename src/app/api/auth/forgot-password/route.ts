import { NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { db } from '@/lib/db';
import { signPasswordResetToken } from '@/lib/auth';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const normalizedEmail = String(body?.email || '').trim().toLowerCase();

    if (!normalizedEmail) {
      return NextResponse.json(
        { message: 'Corporate email address is required.' },
        { status: 400 }
      );
    }

    const user =
      (await db.user.findUnique({
        where: { email: normalizedEmail },
      })) ||
      (await db.user.findFirst({
        where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
      }));

    if (!user) {
      return NextResponse.json({
        message: 'If an account exists for that email, a reset link has been generated.',
        emailSent: false,
      });
    }

    const resetToken = await signPasswordResetToken(user.id, user.email);
    const appBaseUrl = (
      process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    ).replace(/\/+$/, '');
    const resetUrl = `${appBaseUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;

    console.log(`[Password Reset] Recovery URL for ${user.email}: ${resetUrl}`);

    const smtpUser = process.env.SMTP_USER?.trim();
    const smtpPass = process.env.SMTP_PASS?.trim();
    let emailSent = false;

    if (smtpUser && smtpPass) {
      const smtpHost = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
      const smtpPort = Number(process.env.SMTP_PORT || 587);

      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      await transporter.sendMail({
        from: `"GCP Identity" <${smtpUser}>`,
        to: user.email,
        subject: 'Reset your Global Compliance Passport password',
        html: `
          <div style="font-family: Arial, sans-serif; background: #09090b; color: #fafafa; padding: 32px; border-radius: 16px; max-width: 560px; margin: 0 auto; border: 1px solid #27272a;">
            <h2 style="margin: 0 0 12px; color: #ffffff;">Global Compliance Passport</h2>
            <p style="color: #a1a1aa; font-size: 14px; line-height: 1.6;">
              Hello ${user.name}, we received a request to reset the password for <strong>${user.email}</strong>.
              This cryptographic recovery link expires in <strong>15 minutes</strong>.
            </p>
            <div style="margin: 24px 0;">
              <a href="${resetUrl}" style="display: inline-block; background: #6366f1; color: #ffffff; text-decoration: none; font-weight: bold; padding: 12px 24px; border-radius: 10px; font-size: 14px;">
                Reset Password
              </a>
            </div>
            <p style="color: #71717a; font-size: 12px; word-break: break-all;">
              Or copy this link: ${resetUrl}
            </p>
          </div>
        `,
      });
      emailSent = true;
    }

    return NextResponse.json({
      message: 'Reset link generated',
      emailSent,
      resetUrl,
    });
  } catch (error: any) {
    console.error('Forgot password error:', error);
    return NextResponse.json(
      { message: error?.message || 'Unable to process password reset request.' },
      { status: 500 }
    );
  }
}
