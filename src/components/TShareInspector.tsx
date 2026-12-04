'use client';

import { useEffect, useState } from 'react';
import {
  KeyRound,
  ShieldCheck,
  ShieldAlert,
  Lock,
  Eye,
  Zap,
  History,
  RefreshCw,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { toast } from 'sonner';
import VerifiedPassportBadge from '@/components/VerifiedPassportBadge';
import {
  inspectShareToken,
  fetchGcpAuditLogs,
  InspectShareTokenResponse,
  GcpAuditLogEntry,
} from '@/lib/gcpBackend';

const CANONICAL_PASSPORT_FIELDS = [
  { key: 'companyName', label: 'Company Name' },
  { key: 'registrationNumber', label: 'Registration Number (CIN)' },
  { key: 'passportStatus', label: 'Passport Verification Status' },
  { key: 'entityType', label: 'Corporate Entity Type' },
  { key: 'gstin', label: 'GSTIN' },
  { key: 'pan', label: 'Company PAN' },
  { key: 'cin', label: 'MCA CIN' },
  { key: 'rbi_fema_compliant', label: 'RBI / FEMA Compliance' },
  { key: 'dins_verified', label: 'Director DINs Verified' },
  { key: 'acra_uen', label: 'ACRA UEN (SG)' },
  { key: 'irs_ein', label: 'IRS EIN (US)' },
  { key: 'country', label: 'Jurisdiction' },
  { key: 'industry', label: 'Industry Sector' },
];

interface TShareInspectorProps {
  defaultAuditorIdentifier?: string;
  initialToken?: string;
}

export default function TShareInspector({
  defaultAuditorIdentifier = 'auditor@regulator.gov',
  initialToken = '',
}: TShareInspectorProps) {
  const [tokenInput, setTokenInput] = useState(initialToken);
  const [auditorId, setAuditorId] = useState(defaultAuditorIdentifier);
  const [inspecting, setInspecting] = useState(false);
  const [result, setResult] = useState<InspectShareTokenResponse | null>(null);
  const [logs, setLogs] = useState<GcpAuditLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    if (initialToken) {
      setTokenInput(initialToken);
    }
  }, [initialToken]);

  useEffect(() => {
    if (defaultAuditorIdentifier) {
      setAuditorId(defaultAuditorIdentifier);
    }
  }, [defaultAuditorIdentifier]);

  const loadAuditLogs = async (tokenId?: string) => {
    try {
      setLoadingLogs(true);
      const data = await fetchGcpAuditLogs({
        token_id: tokenId,
        limit: 20,
      });
      setLogs(data.logs || []);
    } catch {
      // Backend might be offline initially
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    loadAuditLogs();
  }, []);

  const handleInspect = async (e?: React.FormEvent, overrideToken?: string) => {
    if (e) e.preventDefault();
    const tokenToInspect = (overrideToken ?? tokenInput).trim();
    if (!tokenToInspect) {
      toast.error('Paste a T_share token to inspect.');
      return;
    }

    try {
      setInspecting(true);
      const res = await inspectShareToken({
        token_string: tokenToInspect,
        auditor_identifier: auditorId.trim() || 'auditor@regulator.gov',
      });
      setResult(res);
      await loadAuditLogs(res.token_id);

      if (res.valid) {
        toast.success(
          `T_share verified in ${res.verification_latency_ms.toFixed(2)} ms (${Object.keys(res.disclosed_data).length} disclosed fields)`
        );
      } else {
        toast.error(`Token rejected (${res.status}): ${res.reason}`);
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to inspect T_share token');
    } finally {
      setInspecting(false);
    }
  };

  const disclosedKeys = new Set(Object.keys(result?.disclosed_data || {}));

  return (
    <div className="space-y-6">
      {/* T_share Token Inspector Card */}
      <div className="glass rounded-3xl p-6 border border-border/50 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/40">
          <div className="space-y-0.5">
            <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
              <KeyRound className="h-4.5 w-4.5 text-primary" />
              <span>Selective-Disclosure T_share Token Inspector</span>
            </h3>
            <p className="text-sm text-muted-foreground">
              Verify an auditor share token in &lt; 15 ms and inspect only the consented attributes.
            </p>
          </div>
          {result && (
            <span
              className={`text-[13px] font-bold px-3 py-1 rounded-full border flex items-center gap-1.5 ${
                result.valid
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                  : 'bg-rose-500/15 border-rose-500/30 text-rose-400'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              <span>
                {result.status} • {result.verification_latency_ms.toFixed(2)} ms
                {result.verification_latency_ms < 15 ? ' (< 15 ms)' : ''}
              </span>
            </span>
          )}
        </div>

        <form onSubmit={(e) => handleInspect(e)} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2 space-y-1">
              <label className="block text-xs font-semibold uppercase text-muted-foreground">
                Paste Signed T_share Token
              </label>
              <textarea
                rows={3}
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="eyJhbGciOiJSU0EtUFNTIiw...<signature>"
                className="w-full rounded-2xl border border-border bg-zinc-950/60 p-3 text-[13px] font-mono text-indigo-200 outline-none focus:border-primary"
              />
            </div>

            <div className="space-y-2 flex flex-col justify-between">
              <div className="space-y-1">
                <label className="block text-xs font-semibold uppercase text-muted-foreground">
                  Auditor Identifier
                </label>
                <input
                  type="text"
                  value={auditorId}
                  onChange={(e) => setAuditorId(e.target.value)}
                  placeholder="auditor@mas.gov.sg"
                  className="w-full rounded-xl border border-border bg-zinc-950/60 px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                />
              </div>

              <button
                type="submit"
                disabled={inspecting}
                className="w-full inline-flex items-center justify-center px-4 h-10 text-sm font-bold text-primary-foreground bg-primary hover:bg-primary/95 rounded-xl transition-all shadow-sm disabled:opacity-50"
              >
                {inspecting ? (
                  <>
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    Verifying Token...
                  </>
                ) : (
                  <>
                    <Eye className="mr-1.5 h-3.5 w-3.5" />
                    Verify & Inspect Token
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Inspection Output */}
        {result && (
          <div className="space-y-4 pt-3 border-t border-border/30 animate-in fade-in duration-200">
            <div
              className={`rounded-2xl p-4 border flex flex-wrap items-center justify-between gap-3 ${
                result.valid
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-bold">
                {result.valid ? (
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-rose-400" />
                )}
                <span>{result.reason}</span>
              </div>
              {result.valid && (
                <div className="flex flex-wrap items-center gap-2">
                  {String(result.disclosed_data?.passportStatus || '').toUpperCase() === 'VERIFIED' && (
                    <VerifiedPassportBadge status="VERIFIED" variant="compact" />
                  )}
                  <span className="text-[13px] font-mono text-emerald-300">
                    Disclosed: {disclosedKeys.size} • Withheld: {result.withheld_field_count}
                  </span>
                </div>
              )}
            </div>

            {result.valid && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {/* Render all disclosed fields + explicit withheld markers for non-disclosed canonical fields */}
                {CANONICAL_PASSPORT_FIELDS.map((f) => {
                  const isDisclosed = disclosedKeys.has(f.key);
                  const val = result.disclosed_data[f.key];
                  return (
                    <div
                      key={f.key}
                      className={`p-3 rounded-2xl border text-sm space-y-1 ${
                        isDisclosed
                          ? 'bg-emerald-500/5 border-emerald-500/30'
                          : 'bg-zinc-950/50 border-border/30 opacity-80'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs uppercase font-semibold text-muted-foreground">
                          {f.label}
                        </span>
                        {isDisclosed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Lock className="h-3 w-3 text-zinc-500" />
                        )}
                      </div>
                      {isDisclosed ? (
                        <p className="font-bold font-mono text-foreground break-all">
                          {typeof val === 'object' ? JSON.stringify(val) : String(val)}
                        </p>
                      ) : (
                        <p className="font-mono text-xs font-bold text-rose-400/90 tracking-wide">
                          [WITHHELD BY CONSENT POLICY]
                        </p>
                      )}
                    </div>
                  );
                })}

                {/* Also render any extra custom disclosed keys not in canonical list */}
                {Array.from(disclosedKeys)
                  .filter((k) => !CANONICAL_PASSPORT_FIELDS.some((c) => c.key === k))
                  .map((extraKey) => (
                    <div
                      key={extraKey}
                      className="p-3 rounded-2xl border bg-emerald-500/5 border-emerald-500/30 text-sm space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs uppercase font-semibold text-muted-foreground">
                          {extraKey}
                        </span>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      </div>
                      <p className="font-bold font-mono text-foreground break-all">
                        {String(result.disclosed_data[extraKey])}
                      </p>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Immutable Auditor Access Trail */}
      <div className="glass rounded-3xl p-6 border border-border/50 space-y-4">
        <div className="flex items-center justify-between border-b border-border/40 pb-3">
          <div>
            <h4 className="text-base font-bold text-foreground flex items-center gap-2">
              <History className="h-4 w-4 text-primary" />
              <span>Immutable Auditor Access Trail</span>
            </h4>
            <p className="text-[13px] text-muted-foreground">
              Cryptographic inspection telemetry recorded in AuditorAccessLog
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadAuditLogs(result?.token_id)}
            disabled={loadingLogs}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border text-sm font-semibold hover:bg-white/5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {logs.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">
            No auditor access events recorded yet. Inspect a T_share token above to log verification telemetry.
          </p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {logs.map((log) => (
              <div
                key={log.id}
                className="p-3 rounded-2xl bg-zinc-950/40 border border-border/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-foreground">{log.auditor_identifier}</span>
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                        log.action === 'INSPECT_CREDENTIAL'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : log.action === 'MINT_SHARE_TOKEN'
                          ? 'bg-indigo-500/15 text-indigo-300'
                          : 'bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {log.action}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-muted-foreground truncate">
                    Token: {log.token_id} • Fields:{' '}
                    {Object.keys(log.disclosed_snapshot || {}).join(', ') || 'none'}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-[13px] font-mono">
                  <span className="text-emerald-400 font-semibold">
                    {log.verification_latency_ms.toFixed(2)} ms
                  </span>
                  <span className="text-muted-foreground">
                    {new Date(log.accessed_at).toLocaleTimeString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
