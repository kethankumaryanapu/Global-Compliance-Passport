import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';

export const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || 'global-compliance-passport-super-secret-key-321'
);

export const SESSION_COOKIE_NAME = 'session';
export const SESSION_COOKIE_MAX_AGE = 60 * 60 * 24 * 7; // 7 days
export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  maxAge: SESSION_COOKIE_MAX_AGE,
  path: '/',
};

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export interface JWTPayload {
  userId: string;
  email: string;
  role: string;
  name: string;
  companyId?: string | null;
  companyName?: string | null;
  regNumber?: string | null;
  passportStatus?: string | null;
  institutionId?: string | null;
}

export interface PasswordResetPayload {
  userId: string;
  email: string;
  purpose: 'password-reset';
}

export async function signToken(payload: JWTPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(JWT_SECRET);
}

export async function verifyToken(token: string): Promise<JWTPayload | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    return payload as unknown as JWTPayload;
  } catch (error) {
    return null;
  }
}

export async function signPasswordResetToken(
  userId: string,
  email: string
): Promise<string> {
  return new SignJWT({
    userId,
    email,
    purpose: 'password-reset',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(JWT_SECRET);
}

export async function verifyPasswordResetToken(
  token: string
): Promise<PasswordResetPayload | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    if (
      payload.purpose !== 'password-reset' ||
      typeof payload.userId !== 'string' ||
      typeof payload.email !== 'string'
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      email: payload.email,
      purpose: 'password-reset',
    };
  } catch {
    return null;
  }
}
