'use client';

import { useState } from 'react';
import Link from 'next/link';
import VerifiedPassportBadge from '@/components/VerifiedPassportBadge';
import { GlassSelect, StatutoryIdPill } from '@/components/ui/PortalPrimitives';
import {
  Calendar,
  Check,
  Code2,
  Copy,
  FileDown,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';

interface AdminPassportsProps {
  passports: any[];
  onActionComplete: () => void;
}

export default function AdminPassports({ passports, onActionComplete }: AdminPassportsProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [inspectingVcPassport, setInspectingVcPassport] = useState<any | null>(null);
  const [copiedVc, setCopiedVc] = useState(false);

  const filteredPassports = passports.filter((pass) => {
    const q = search.toLowerCase();
    const matchesSearch =
      pass.passportId.toLowerCase().includes(q) ||
      (pass.company?.name || '').toLowerCase().includes(q) ||
      (pass.company?.regNumber || '').toLowerCase().includes(q);

    if (!matchesSearch) return false;
    if (statusFilter !== 'ALL' && pass.status !== statusFilter) return false;

    return true;
  });

  const handlePassportAction = async (
    passport: any,
    action: 'REVOKE' | 'RENEW' | 'REFRESH_VC'
  ) => {
    if (action === 'REVOKE') {
      const confirmed = window.confirm(
        `Revoke Verified Compliance Passport (${passport.passportId}) for ${passport.company?.name}? Verifying institutions will immediately see it as REVOKED.`
      );
      if (!confirmed) return;
    }

    try {
      const res = await fetch('/api/admin/passports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passportId: passport.id, action }),
      });

      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || `Passport ${action.toLowerCase()} completed!`);
        window.dispatchEvent(new Event('gcp-admin-data-updated'));
        if (inspectingVcPassport?.id === passport.id && data.passport) {
          setInspectingVcPassport(data.passport);
        }
        onActionComplete();
      } else {
        throw new Error(data.message || 'Action failed');
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to update passport authorization.');
    }
  };

  const handleExportCSV = () => {
    if (filteredPassports.length === 0) return;

    const headers = [
      'Passport ID',
      'Company',
      'CIN',
      'Algorithm',
      'Verified Docs',
      'Status',
      'Issue Date',
      'Expiry Date',
    ];
    const rows = filteredPassports.map((p) => [
      p.passportId,
      p.company?.name || 'Unknown',
      p.company?.regNumber || '',
      p.signatureAlgorithm || 'RSA-PSS',
      `${p.verifiedCount ?? 0} / ${p.requiredCount ?? 0}`,
      p.status,
      new Date(p.generatedAt).toLocaleDateString(),
      new Date(p.expiresAt).toLocaleDateString(),
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.map((cell) => `"${cell}"`).join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = window.document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Compliance_Passports_Report_${Date.now()}.csv`);
    window.document.body.appendChild(link);
    link.click();
    window.document.body.removeChild(link);
    toast.success('Passports CSV downloaded successfully');
  };

  const getParsedVc = (p: any) => {
    if (p?.w3cVc) return p.w3cVc;
    if (p?.w3cVcJson) {
      try {
        return JSON.parse(p.w3cVcJson);
      } catch {
        return null;
      }
    }
    return null;
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="glass-card rounded-3xl p-6 space-y-6">
        {/* Search and Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex bg-[#070b18]/85 border border-indigo-400/20 focus-within:border-indigo-400/50 rounded-2xl px-3 py-2 items-center gap-2 w-72 transition-colors">
              <Search className="h-4 w-4 text-indigo-300/70" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Passport ID, company, or CIN..."
                className="bg-transparent text-sm outline-none text-slate-100 w-full"
              />
            </div>

            <GlassSelect
              value={statusFilter}
              onChange={setStatusFilter}
              className="w-60"
              options={[
                { value: 'ALL', label: 'Filter: All Passports' },
                { value: 'VERIFIED', label: 'Filter: Verified Passports', status: 'verified' },
                { value: 'PENDING_VERIFICATION', label: 'Filter: Pending Verification', status: 'pending' },
                { value: 'REVOKED', label: 'Filter: Revoked Only', status: 'rejected' },
              ]}
            />
          </div>

          <div className="flex gap-2">
            <button
              onClick={handleExportCSV}
              className="inline-flex items-center px-3.5 h-9 text-sm font-bold text-slate-200 bg-[#0d142a] hover:bg-indigo-500/15 rounded-xl transition-colors border border-indigo-400/20"
            >
              <FileDown className="h-3.5 w-3.5 mr-1.5 text-indigo-300" />
              Export CSV
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center px-3.5 h-9 text-sm font-bold text-slate-200 bg-[#0d142a] hover:bg-indigo-500/15 rounded-xl transition-colors border border-indigo-400/20"
            >
              Print Registry
            </button>
          </div>
        </div>

        {/* Registry Cards */}
        {filteredPassports.length === 0 ? (
          <div className="text-center py-12 text-sm text-slate-400">
            No compliance passports match the current search/filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredPassports.map((p) => {
              const isVerified = p.status === 'VERIFIED';
              const isRevoked = p.status === 'REVOKED';
              const vcObj = getParsedVc(p);
              const algLabel =
                p.signatureAlgorithm === 'HMAC-SHA256' ? 'HMAC-SHA256' : 'RSA-PSS-2048';

              return (
                <div
                  key={p.id}
                  className={`glass-card glass-card-interactive rounded-3xl p-5 space-y-4 ${
                    isVerified
                      ? 'bg-emerald-500/6 border-emerald-400/35 hover:border-emerald-400/60'
                      : isRevoked
                      ? 'bg-rose-500/6 border-rose-400/35'
                      : ''
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-base font-extrabold text-slate-100 truncate">
                          {p.company?.name || 'Unknown Startup'}
                        </h4>
                        <VerifiedPassportBadge
                          status={p.status}
                          variant="pill"
                          showNonVerified
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatutoryIdPill label="CIN" value={p.company?.regNumber || 'N/A'} />
                        <span className="text-[13px] text-slate-400">
                          {p.industrySector || 'Corporate'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#070b18]/75 border border-indigo-400/15 rounded-2xl p-3 text-sm">
                    <div className="min-w-0">
                      <span className="text-xs uppercase font-semibold text-slate-400 block mb-1">
                        Passport ID
                      </span>
                      <StatutoryIdPill value={p.passportId} className="px-2 py-0.5 text-xs" />
                    </div>
                    <div>
                      <span className="text-xs uppercase font-semibold text-zinc-500 block">
                        W3C Signing
                      </span>
                      <span className="inline-flex items-center gap-1 font-bold text-foreground">
                        <KeyRound className="h-3 w-3 text-primary" />
                        {algLabel}
                      </span>
                    </div>
                    <div>
                      <span className="text-xs uppercase font-semibold text-zinc-500 block">
                        Verified Docs
                      </span>
                      <span className="font-extrabold text-emerald-400">
                        {p.verifiedCount ?? 0} of {p.requiredCount ?? 0}
                      </span>
                    </div>
                    <div>
                      <span className="text-xs uppercase font-semibold text-zinc-500 block">
                        Crypto Latency
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono font-bold text-emerald-300">
                        <Zap className="h-3 w-3" />
                        {p.verificationLatencyMs != null
                          ? `${Number(p.verificationLatencyMs).toFixed(2)} ms`
                          : 'Synced'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-zinc-500" />
                      Issued: {new Date(p.generatedAt).toLocaleDateString()} • Expires:{' '}
                      {new Date(p.expiresAt).toLocaleDateString()}
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInspectingVcPassport(p)}
                        className="inline-flex items-center gap-1 px-2.5 h-9 rounded-xl border border-indigo-500/35 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-200 text-[13px] font-bold transition-colors"
                      >
                        <Code2 className="h-3.5 w-3.5" />
                        <span>{vcObj ? 'Inspect W3C JSON-LD' : 'Sync / Inspect VC'}</span>
                      </button>

                      <Link
                        href={`/admin/verify?companyId=${p.companyId}`}
                        className="inline-flex items-center px-2.5 h-9 rounded-xl border border-border bg-zinc-950/60 hover:bg-zinc-900 text-foreground text-[13px] font-bold transition-colors"
                      >
                        Docs
                      </Link>

                      {isVerified ? (
                        <button
                          type="button"
                          onClick={() => handlePassportAction(p, 'REVOKE')}
                          className="inline-flex items-center gap-1 px-2.5 h-9 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-[13px] font-bold transition-colors"
                          title="Revoke Verified Compliance Passport"
                        >
                          <Lock className="h-3 w-3" />
                          <span>Revoke</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handlePassportAction(p, 'RENEW')}
                          className="inline-flex items-center gap-1 px-2.5 h-9 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-[13px] font-bold transition-colors"
                          title="Renew or reactivate passport"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Renew</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* W3C Verifiable Credential JSON-LD Modal */}
      {inspectingVcPassport && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl bg-zinc-950 border border-border rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4 border-b border-border/40 flex items-center justify-between">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4.5 w-4.5 text-emerald-400" />
                  <h3 className="text-base font-extrabold text-foreground">
                    W3C Verifiable Credential JSON-LD — {inspectingVcPassport.company?.name}
                  </h3>
                </div>
                <p className="text-[13px] font-mono text-zinc-400">
                  Passport: {inspectingVcPassport.passportId} • VC:{' '}
                  {inspectingVcPassport.vcId || 'Not yet issued'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingVcPassport(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-foreground hover:bg-zinc-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {(() => {
                const vcObj = getParsedVc(inspectingVcPassport);
                if (!vcObj) {
                  return (
                    <div className="rounded-2xl border border-dashed border-border/50 p-6 text-center space-y-3 text-sm text-muted-foreground">
                      <p>
                        No signed W3C Verifiable Credential JSON-LD has been persisted on this passport yet.
                      </p>
                      <button
                        type="button"
                        onClick={() => handlePassportAction(inspectingVcPassport, 'REFRESH_VC')}
                        className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-primary text-primary-foreground text-sm font-bold"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Issue & Sign W3C Credential Now</span>
                      </button>
                    </div>
                  );
                }

                const formatted = JSON.stringify(vcObj, null, 2);
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <VerifiedPassportBadge
                        status={inspectingVcPassport.status}
                        variant="compact"
                        showNonVerified
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(formatted);
                            setCopiedVc(true);
                            toast.success('W3C JSON-LD copied');
                            setTimeout(() => setCopiedVc(false), 1800);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-border bg-card/50 text-sm font-bold text-foreground hover:bg-card"
                        >
                          {copiedVc ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedVc ? 'Copied' : 'Copy JSON-LD'}</span>
                        </button>
                        {inspectingVcPassport.status === 'VERIFIED' && (
                          <button
                            type="button"
                            onClick={() => handlePassportAction(inspectingVcPassport, 'REFRESH_VC')}
                            className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-200 text-sm font-bold hover:bg-emerald-500/25"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>Re-Sign Credential</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <pre className="max-h-96 overflow-auto rounded-2xl bg-black/70 border border-border/40 p-4 text-[13px] font-mono text-indigo-200 leading-relaxed">
                      {formatted}
                    </pre>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
