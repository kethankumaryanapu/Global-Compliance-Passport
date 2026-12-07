import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  verifyPassword,
  signToken,
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from '@/lib/auth';
import { ensureCompanySyncedWithFastAPI } from '@/lib/gcpPassportSync';

export async function POST(request: Request) {
  try {
    const { email, password } = await request.json();

    const normalizedEmail = String(email || '').trim().toLowerCase();
    const rawPassword = String(password || '');

    if (!normalizedEmail || !rawPassword) {
      return NextResponse.json({ message: 'Email and password are required.' }, { status: 400 });
    }

    // Query user (exact normalized match first, then case-insensitive fallback for PostgreSQL safety)
    let user = await db.user.findUnique({
      where: { email: normalizedEmail },
      include: {
        company: {
          include: { passport: true },
        },
        institution: true,
      },
    });

    if (!user) {
      user = await db.user.findFirst({
        where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
        include: {
          company: {
            include: { passport: true },
          },
          institution: true,
        },
      });
    }

    if (!user) {
      return NextResponse.json(
        { message: 'No account found with that email address.' },
        { status: 401 }
      );
    }

    const passwordValid = await verifyPassword(rawPassword, user.passwordHash);
    if (!passwordValid) {
      return NextResponse.json(
        { message: 'Incorrect password. Please check your password and try again.' },
        { status: 401 }
      );
    }

    // Auto-heal Prisma <-> FastAPI sync for Startup accounts
    let syncedGcpStartupId = user.company?.gcpStartupId || null;
    if (user.role === 'STARTUP' && user.company) {
      syncedGcpStartupId = await ensureCompanySyncedWithFastAPI(user.company.id);
    }

    // Build JWT payload
    const payload = {
      userId: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      companyId: user.company?.id || null,
      companyName: user.company?.name || null,
      regNumber: user.company?.regNumber || null,
      passportStatus: user.company?.passport?.status || 'PENDING_VERIFICATION',
      institutionId: user.institution?.id || null,
    };

    const token = await signToken(payload);

    const response = NextResponse.json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        name: user.name,
        companyId: user.company?.id || null,
        companyName: user.company?.name || null,
        regNumber: user.company?.regNumber || null,
        passportStatus: user.company?.passport?.status || 'PENDING_VERIFICATION',
        gcpStartupId: syncedGcpStartupId,
        institutionId: user.institution?.id || null,
      },
    });

    // Save token as a persistent 7-day HTTP-only cookie
    response.cookies.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);

    return response;
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json({ message: 'Internal server error occurred.' }, { status: 500 });
  }
}
