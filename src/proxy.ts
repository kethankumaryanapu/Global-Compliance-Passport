import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifyToken } from './lib/auth';

export async function proxy(request: NextRequest) {
  const token = request.cookies.get('session')?.value;
  const { pathname } = request.nextUrl;

  // Let the Landing page, auth pages, logo, static paths and favicon bypass auth
  const isAdminLoginPage = pathname === '/admin/login';
  const isAuthPage =
    pathname === '/login' ||
    pathname === '/signup' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    pathname === '/verify' ||
    isAdminLoginPage;

  const isPublicResetApi =
    pathname === '/api/auth/forgot-password' ||
    pathname === '/api/auth/reset-password';

  const isLandingPage = pathname === '/';

  // Do not intercept static assets, images or standard api endpoints
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api/') ||
    isPublicResetApi ||
    pathname.includes('.') ||
    isLandingPage
  ) {
    return NextResponse.next();
  }

  const payload = token ? await verifyToken(token) : null;

  // Redirect to landing page if token is missing or invalid on protected portals
  if (!payload) {
    if (!isAuthPage) {
      return NextResponse.redirect(new URL('/', request.url));
    }
    return NextResponse.next();
  }

  // Always allow login/auth pages to render so closed-tab sessions start fresh rather than bouncing straight into a dashboard
  if (isAuthPage) {
    return NextResponse.next();
  }

  // Dashboard route restrictions — all /admin/* routes (except /admin/login) require ADMIN role
  if (pathname.startsWith('/startup') && payload.role !== 'STARTUP') {
    return NextResponse.redirect(new URL('/', request.url));
  }
  if (pathname.startsWith('/admin') && !isAdminLoginPage && payload.role !== 'ADMIN') {
    return NextResponse.redirect(new URL('/', request.url));
  }
  if (pathname.startsWith('/institution') && payload.role !== 'INSTITUTION') {
    return NextResponse.redirect(new URL('/', request.url));
  }

  return NextResponse.next();
}

export default proxy;

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
