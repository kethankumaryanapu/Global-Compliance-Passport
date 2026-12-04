import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  fetchGcpAuditLogs,
  fetchGcpVerificationRecords,
} from '@/lib/gcpBackend';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('session')?.value;

    if (!token) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyToken(token);
    if (!payload) {
      return NextResponse.json({ message: 'Unauthorized: Session invalid' }, { status: 401 });
    }

    let logs: any[] = [];
    let targetGcpStartupId: string | undefined;
    const companyByGcpId = new Map<string, { id: string; name: string }>();

    if (payload.role === 'STARTUP' && payload.companyId) {
      const company = await db.company.findUnique({
        where: { id: payload.companyId },
        select: { id: true, name: true, gcpStartupId: true },
      });
      if (company?.gcpStartupId) {
        targetGcpStartupId = company.gcpStartupId;
        companyByGcpId.set(company.gcpStartupId, { id: company.id, name: company.name });
      }

      logs = await db.auditLog.findMany({
        where: { companyId: payload.companyId },
        include: {
          user: {
            select: { name: true, email: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
    } else if (payload.role === 'ADMIN') {
      const companies = await db.company.findMany({
        where: { gcpStartupId: { not: null } },
        select: { id: true, name: true, gcpStartupId: true },
      });
      for (const c of companies) {
        if (c.gcpStartupId) {
          companyByGcpId.set(c.gcpStartupId, { id: c.id, name: c.name });
        }
      }

      logs = await db.auditLog.findMany({
        include: {
          user: {
            select: { name: true, email: true },
          },
          company: true,
        },
        orderBy: { createdAt: 'desc' },
      });
    } else {
      return NextResponse.json({ logs: [] });
    }

    // Merge FastAPI cryptographic VerificationRecord + T_share AuditorAccessLog entries
    try {
      const [verRes, accessRes] = await Promise.all([
        fetchGcpVerificationRecords({ startup_id: targetGcpStartupId, limit: 50 }),
        fetchGcpAuditLogs({ startup_id: targetGcpStartupId, limit: 50 }),
      ]);

      const cryptoLogs = (verRes.records || []).map((rec) => ({
        id: `gcp-ver-${rec.id}`,
        userId: null,
        companyId: companyByGcpId.get(rec.startup_id)?.id || null,
        action: rec.tamper_detected || rec.status !== 'VALID' ? 'REJECT' : 'VERIFY',
        details: `[FastAPI Crypto Core] W3C VC ${rec.vc_id} verified as ${rec.status} using ${
          rec.algorithm_used
        } in ${rec.latency_ms.toFixed(2)} ms${
          rec.latency_ms < 15 ? ' (< 15 ms)' : ''
        }. Verifier: ${rec.verifier_id}.`,
        createdAt: rec.checked_at,
        source: 'FASTAPI_CRYPTO',
        latencyMs: rec.latency_ms,
        algorithm: rec.algorithm_used,
        user: {
          name: 'FastAPI Crypto Verifier',
          email: rec.verifier_id,
        },
        company: companyByGcpId.get(rec.startup_id) || undefined,
      }));

      const tshareLogs = (accessRes.logs || []).map((alog) => ({
        id: `gcp-tshare-${alog.id}`,
        userId: null,
        companyId: companyByGcpId.get(alog.startup_id)?.id || null,
        action: alog.action.includes('DENIED') ? 'REJECT' : 'SHARE',
        details: `[T_share Selective Disclosure] ${alog.action} by ${
          alog.auditor_identifier
        } (token: ${alog.token_id}) • Latency: ${alog.verification_latency_ms.toFixed(
          2
        )} ms • Snapshot keys: ${
          Object.keys(alog.disclosed_snapshot || {}).join(', ') || 'none'
        }.`,
        createdAt: alog.accessed_at,
        source: 'FASTAPI_TSHARE',
        latencyMs: alog.verification_latency_ms,
        user: {
          name: alog.auditor_identifier,
          email: 'T_share Auditor',
        },
        company: companyByGcpId.get(alog.startup_id) || undefined,
      }));

      logs = [...logs, ...cryptoLogs, ...tshareLogs].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    } catch (syncErr: any) {
      console.warn('FastAPI logs merge skipped (backend offline):', syncErr?.message);
    }

    return NextResponse.json({ logs });
  } catch (error) {
    console.error('Fetch logs error:', error);
    return NextResponse.json({ message: 'Internal server error occurred.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('session')?.value;

    if (!token) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyToken(token);
    if (!payload) {
      return NextResponse.json({ message: 'Unauthorized: Session invalid' }, { status: 401 });
    }

    const body = await request.json();
    const { companyId, action, details } = body;

    if (!action || !details) {
      return NextResponse.json({ message: 'Action and details are required' }, { status: 400 });
    }

    const log = await db.auditLog.create({
      data: {
        userId: payload.userId,
        companyId: companyId || null,
        action,
        details,
        ipAddress: request.headers.get('x-forwarded-for') || '127.0.0.1',
      },
    });

    return NextResponse.json({ log });
  } catch (error) {
    console.error('Create log error:', error);
    return NextResponse.json({ message: 'Internal server error occurred.' }, { status: 500 });
  }
}
