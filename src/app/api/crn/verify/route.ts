import { NextResponse } from 'next/server';
import { verifyCrnAuthoritative } from '@/lib/crnVerifier';

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 60;

const globalRateStore = globalThis as unknown as {
  __crnVerifyRateMap?: Map<string, number[]>;
};

const rateMap = globalRateStore.__crnVerifyRateMap || new Map<string, number[]>();
globalRateStore.__crnVerifyRateMap = rateMap;

function isRateLimited(clientKey: string): boolean {
  const now = Date.now();
  const timestamps = (rateMap.get(clientKey) || []).filter((ts) => now - ts < WINDOW_MS);
  if (timestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    rateMap.set(clientKey, timestamps);
    return true;
  }
  timestamps.push(now);
  rateMap.set(clientKey, timestamps);
  return false;
}

export async function GET(request: Request) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const clientIp = forwarded.split(',')[0].trim() || 'local';

  if (isRateLimited(clientIp)) {
    return NextResponse.json(
      {
        valid: false,
        code: 'RATE_LIMITED',
        message: 'Too many CRN verification requests. Please wait a moment and try again.',
      },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawCrn = searchParams.get('crn') || '';

  if (!rawCrn.trim()) {
    return NextResponse.json(
      {
        valid: false,
        code: 'INVALID_CRN_FORMAT',
        message: 'CRN query parameter is required.',
      },
      { status: 400 }
    );
  }

  try {
    const result = await verifyCrnAuthoritative(rawCrn);
    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    console.error('CRN verification error:', error);
    return NextResponse.json(
      {
        valid: false,
        message: 'Unable to verify CRN against the MCA registry right now.',
      },
      { status: 500 }
    );
  }
}
