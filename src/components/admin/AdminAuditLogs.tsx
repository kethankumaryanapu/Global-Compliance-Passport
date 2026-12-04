'use client';

import { useState } from 'react';
import {
  ShieldCheck,
  User,
  Calendar,
  FileText,
  Share2,
  Search,
  KeyRound,
  Cpu,
} from 'lucide-react';
import { GlassSelect } from '@/components/ui/PortalPrimitives';

interface AdminAuditLogsProps {
  logs: any[];
}

export default function AdminAuditLogs({ logs }: AdminAuditLogsProps) {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');

  const filteredLogs = logs.filter((log) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      (log.details || '').toLowerCase().includes(q) ||
      (log.company?.name && log.company.name.toLowerCase().includes(q)) ||
      (log.user?.name && log.user.name.toLowerCase().includes(q));

    if (!matchesSearch) return false;
    if (actionFilter !== 'ALL' && log.action !== actionFilter) return false;

    const src = log.source || 'PRISMA_REGISTRY';
    if (sourceFilter !== 'ALL' && src !== sourceFilter) return false;

    return true;
  });

  const getLogIcon = (log: any) => {
    if (log.source === 'FASTAPI_CRYPTO') {
      return <Cpu className="h-4 w-4 text-emerald-400" />;
    }
    if (log.source === 'FASTAPI_TSHARE') {
      return <KeyRound className="h-4 w-4 text-purple-400" />;
    }
    switch (log.action) {
      case 'UPLOAD':
        return <FileText className="h-4 w-4 text-sky-400" />;
      case 'SHARE':
        return <Share2 className="h-4 w-4 text-purple-400" />;
      case 'APPROVE':
      case 'VERIFY':
        return <ShieldCheck className="h-4 w-4 text-emerald-400" />;
      case 'REJECT':
      case 'REVOKE':
        return <ShieldCheck className="h-4 w-4 text-rose-500" />;
      default:
        return <User className="h-4 w-4 text-indigo-400" />;
    }
  };

  const getActionBadge = (log: any) => {
    if (log.source === 'FASTAPI_CRYPTO') {
      return (
        <span className="bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 px-2 py-0.5 rounded text-xs font-bold">
          W3C Crypto ({log.algorithm || 'RSA-PSS'})
        </span>
      );
    }
    if (log.source === 'FASTAPI_TSHARE') {
      return (
        <span className="bg-purple-500/10 text-purple-300 border border-purple-500/25 px-2 py-0.5 rounded text-xs font-bold">
          T_share Auditor Access
        </span>
      );
    }
    switch (log.action) {
      case 'UPLOAD':
        return (
          <span className="bg-sky-500/10 text-sky-400 border border-sky-500/20 px-2 py-0.5 rounded text-xs font-bold">
            Filing Upload
          </span>
        );
      case 'SHARE':
        return (
          <span className="bg-purple-500/10 text-purple-400 border border-purple-500/20 px-2 py-0.5 rounded text-xs font-bold">
            Passport Share
          </span>
        );
      case 'APPROVE':
      case 'VERIFY':
        return (
          <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded text-xs font-bold">
            Registry Verified
          </span>
        );
      case 'REJECT':
      case 'REVOKE':
        return (
          <span className="bg-rose-500/10 text-rose-400 border border-rose-500/20 px-2 py-0.5 rounded text-xs font-bold">
            {log.action === 'REVOKE' ? 'Revoked' : 'Rejected'}
          </span>
        );
      default:
        return (
          <span className="bg-zinc-800 text-zinc-400 border border-border px-2 py-0.5 rounded text-xs font-bold">
            {log.action}
          </span>
        );
    }
  };

  return (
    <div className="glass-card rounded-3xl p-6 space-y-6 animate-in fade-in duration-300">
      {/* Filters block */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex bg-[#070b18]/85 border border-indigo-400/20 focus-within:border-indigo-400/50 rounded-2xl px-3 py-2 items-center gap-2 w-72 transition-colors">
            <Search className="h-4 w-4 text-indigo-300/70" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search logs by company, operator, or VC..."
              className="bg-transparent text-sm outline-none text-slate-100 w-full"
            />
          </div>

          <GlassSelect
            value={sourceFilter}
            onChange={setSourceFilter}
            className="w-64"
            options={[
              { value: 'ALL', label: 'Source: Unified (Prisma + FastAPI)' },
              { value: 'PRISMA_REGISTRY', label: 'Source: Prisma Registry Events' },
              { value: 'FASTAPI_CRYPTO', label: 'Source: FastAPI W3C Crypto Core' },
              { value: 'FASTAPI_TSHARE', label: 'Source: FastAPI T_share Access' },
            ]}
          />

          <GlassSelect
            value={actionFilter}
            onChange={setActionFilter}
            className="w-56"
            options={[
              { value: 'ALL', label: 'Event: All Actions' },
              { value: 'UPLOAD', label: 'Event: Filings Uploaded' },
              { value: 'APPROVE', label: 'Event: Admin Approvals' },
              { value: 'VERIFY', label: 'Event: Crypto Verifications' },
              { value: 'SHARE', label: 'Event: Selective Disclosures' },
              { value: 'REJECT', label: 'Event: Rejections' },
              { value: 'REVOKE', label: 'Event: Revokes' },
            ]}
          />
        </div>

        <span className="text-[13px] font-mono text-slate-400">
          Showing {filteredLogs.length} / {logs.length} events
        </span>
      </div>

      {/* Timeline list */}
      <div className="relative border-l border-indigo-400/20 pl-6 space-y-6">
        {filteredLogs.length === 0 ? (
          <p className="text-sm text-slate-400 py-6 pl-2">
            No audit or cryptographic logs matched your query.
          </p>
        ) : (
          filteredLogs.map((log) => (
            <div key={log.id} className="relative group">
              <div className="absolute -left-[35px] top-1 bg-[#070b18] border border-indigo-400/30 p-1.5 rounded-full group-hover:border-indigo-400 transition-all">
                {getLogIcon(log)}
              </div>

              <div className="space-y-1.5 text-sm">
                <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                  <span className="font-semibold text-foreground">
                    {log.user?.name || 'System Operator'}
                  </span>
                  {getActionBadge(log)}
                  {typeof log.latencyMs === 'number' && (
                    <span className="text-xs font-mono font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded">
                      {log.latencyMs.toFixed(2)} ms
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground flex items-center font-mono font-medium">
                    <Calendar className="h-3.5 w-3.5 mr-1" />
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-muted-foreground text-[13px] leading-relaxed">{log.details}</p>
                {log.company && (
                  <span className="inline-block text-xs uppercase font-bold text-zinc-500">
                    Startup Entity: {log.company.name}
                  </span>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
