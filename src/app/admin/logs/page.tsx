'use client';

import { useEffect, useState } from 'react';
import AdminShell from '@/components/admin/AdminShell';
import AdminAuditLogs from '@/components/admin/AdminAuditLogs';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

export default function AdminLogsPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadLogs = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/logs', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load unified audit & crypto logs');
      const data = await res.json();
      setLogs(data.logs || []);
    } catch (error: any) {
      toast.error(error?.message || 'Unable to load audit logs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  return (
    <AdminShell
      title="Audit & Crypto Logs"
      subtitle="Unified ledger merging Prisma statutory workflow decisions with FastAPI RSA-PSS/HMAC verification & T_share auditor trails."
      actions={
        <button
          type="button"
          onClick={loadLogs}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card/60 hover:bg-card text-sm font-bold text-foreground transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Logs</span>
        </button>
      }
    >
      {loading && logs.length === 0 ? (
        <div className="h-72 bg-card/40 border border-border/40 rounded-3xl animate-pulse" />
      ) : (
        <AdminAuditLogs logs={logs} />
      )}
    </AdminShell>
  );
}
