import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  verifyPassword,
  signToken,
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from '@/lib/auth';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, password } = body;

    const normalizedEmail = String(email || '').trim().toLowerCase();
    const rawPassword = String(password || '');

    if (!normalizedEmail || !rawPassword) {
      return NextResponse.json({ message: 'Email and password are required.' }, { status: 400 });
    }

    const user =
      (await db.user.findUnique({
        where: { email: normalizedEmail },
      })) ||
      (await db.user.findFirst({
        where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
      }));

    if (!user) {
      return NextResponse.json(
        { message: 'Administrative account not found for that email.' },
        { status: 401 }
      );
    }

    if (user.role !== 'ADMIN') {
      return NextResponse.json(
        { message: 'Access denied: Account does not hold Administrator privileges.' },
        { status: 401 }
      );
    }

    const passwordValid = await verifyPassword(rawPassword, user.passwordHash);
    if (!passwordValid) {
      return NextResponse.json(
        { message: 'Invalid administrative password.' },
        { status: 401 }
      );
    }

    // Sign Administrative JWT Cookie
    const token = await signToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    });

    const response = NextResponse.json({
      message: 'Administrative authorization success.',
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);

    return response;
  } catch (error: any) {
    console.error('Admin authentication exception:', error);
    return NextResponse.json({ message: error.message || 'Internal server error' }, { status: 500 });
  }
}
