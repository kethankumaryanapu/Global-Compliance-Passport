'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import type { ForensicCheckItem } from '@/lib/gcpBackend';
import { StatutoryIdPill } from '@/components/ui/PortalPrimitives';

const LEGACY_CHECK_META: Array<{
  key: string;
  category: string;
  label: string;
  passDetail: string;
  failDetail: string;
}> = [
  {
    key: 'ocrReadable',
    category: 'FORENSIC',
    label: 'File Integrity & Readability',
    passDetail: 'Document content and structured identifiers parsed successfully.',
    failDetail: 'Insufficient readable text or missing structured metadata.',
  },
  {
    key: 'typeAlignment',
    category: 'CLASSIFICATION',
    label: 'Document Type & Slot Match',
    passDetail: 'Uploaded file aligns with the selected compliance requirement slot.',
    failDetail: 'Detected document category conflicts with the target requirement slot.',
  },
  {
    key: 'patternValid',
    category: 'STATUTORY',
    label: 'Statutory Pattern & Mathematical Checksum',
    passDetail: 'Extracted identifiers conform to official statutory rules.',
    failDetail: 'Identifier format or statutory checksum validation failed.',
  },
  {
    key: 'companyIdentityMatch',
    category: 'CROSS_CHECK',
    label: 'CIN, State & Company Identity Match',
    passDetail: 'Extracted entity identity matches startup profile and CIN.',
    failDetail: 'Company legal name or CIN inside file does not match registered startup.',
  },
  {
    key: 'notExpired',
    category: 'VALIDITY',
    label: 'Expiry & Issue Date Verification',
    passDetail: 'No expired validity date detected on the credential.',
    failDetail: 'Document appears expired or flagged with invalid date.',
  },
  {
    key: 'notDuplicate',
    category: 'CROSS_CHECK',
    label: 'Global Anti-Duplicate Check',
    passDetail: 'No conflicting duplicate credential found across registered startups.',
    failDetail: 'Identifier or file hash conflicts with another startup in the registry.',
  },
];

export interface ParsedForensicState {
  verdict: 'AUTHENTIC' | 'FAKE_OR_TAMPERED' | null;
  detectedDocType?: string;
  sha256Hash?: string;
  analysisLatencyMs?: number;
  checks: ForensicCheckItem[];
  reasons: string[];
  adminRemarks?: string;
  extractedFields: Record<string, any>;
}

export function parseDocumentForensics(doc: any): ParsedForensicState {
  let extractedFields: Record<string, any> = {};
  try {
    const raw = doc?.ocrData || doc?.extractedData;
    extractedFields = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw || {};
  } catch {
    extractedFields = {};
  }

  let parsedComments: any = null;
  if (doc?.comments) {
    if (typeof doc.comments === 'string' && doc.comments.trim().startsWith('{')) {
      try {
        parsedComments = JSON.parse(doc.comments);
      } catch {
        parsedComments = null;
      }
    } else if (typeof doc.comments === 'object') {
      parsedComments = doc.comments;
    }
  }

  let checks: ForensicCheckItem[] = [];
  if (Array.isArray(parsedComments?.forensicChecks)) {
    checks = parsedComments.forensicChecks;
  } else if (parsedComments?.checks && typeof parsedComments.checks === 'object') {
    checks = LEGACY_CHECK_META.filter((m) => m.key in parsedComments.checks).map((m) => {
      const passed = Boolean(parsedComments.checks[m.key]);
      return {
        id: m.key,
        category: m.category,
        label: m.label,
        status: passed ? 'PASS' : 'FAIL',
        detail: passed ? m.passDetail : m.failDetail,
      };
    });
  }

  const reasons: string[] = Array.isArray(parsedComments?.failureReasons)
    ? parsedComments.failureReasons
    : Array.isArray(parsedComments?.reasons)
    ? parsedComments.reasons
    : [];

  return {
    verdict: parsedComments?.verdict || null,
    detectedDocType: parsedComments?.detectedDocType || parsedComments?.detectedType,
    sha256Hash: parsedComments?.sha256Hash || extractedFields?.sha256Hash,
    analysisLatencyMs:
      typeof parsedComments?.analysisLatencyMs === 'number'
        ? parsedComments.analysisLatencyMs
        : undefined,
    checks,
    reasons,
    adminRemarks:
      parsedComments?.adminRemarks ||
      (!parsedComments && typeof doc?.comments === 'string' ? doc.comments : undefined),
    extractedFields,
  };
}

interface ForensicInspectorPanelProps {
  doc: any;
  onReupload?: () => void;
  showExtractedFields?: boolean;
}

export default function ForensicInspectorPanel({
  doc,
  onReupload,
  showExtractedFields = true,
}: ForensicInspectorPanelProps) {
  const parsed = parseDocumentForensics(doc);

  const isVerified = doc?.status === 'VERIFIED' || doc?.status === 'Verified';
  const isPendingAdmin = doc?.status === 'PENDING_ADMIN_REVIEW';
  const isAutoRejected =
    doc?.status === 'AUTO_REJECTED' || parsed.verdict === 'FAKE_OR_TAMPERED';
  const isAdminRejected = doc?.status === 'REJECTED';

  const fieldEntries = Object.entries(parsed.extractedFields).filter(
    ([key, val]) =>
      key !== 'sha256Hash' &&
      key !== 'confidence' &&
      key !== 'ocrConfidence' &&
      val !== null &&
      val !== undefined &&
      val !== ''
  );

  return (
    <div className="space-y-4">
      {/* Prominent Step 1 Forensic Verdict Banner */}
      <div
        className={`rounded-2xl p-3.5 border flex items-start gap-2.5 ${
          isVerified || isPendingAdmin
            ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
            : isAutoRejected || isAdminRejected
            ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
            : 'bg-zinc-900/50 border-border/40 text-zinc-200'
        }`}
      >
        {isVerified || isPendingAdmin ? (
          <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
        ) : (
          <ShieldAlert className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
        )}
        <div className="min-w-0 space-y-1">
          <p className="text-[13px] font-extrabold uppercase tracking-wider">
            {isVerified
              ? 'VERIFIED — Authentic & Admin Approved'
              : isPendingAdmin
              ? 'STEP 1 PASSED: MACHINE AUTHENTIC (Awaiting Admin Review)'
              : isAutoRejected
              ? 'STEP 1 REJECTED: FAKE / TAMPERED / MISMATCH'
              : isAdminRejected
              ? 'STEP 2 REJECTED BY ADMIN'
              : doc?.status || 'PROCESSING'}
          </p>
          {parsed.detectedDocType && (
            <p className="text-xs opacity-85">
              Classified Type: <span className="font-semibold">{parsed.detectedDocType}</span>
            </p>
          )}
        </div>
      </div>

      {/* Telemetry Row: SHA-256 & Latency */}
      {(parsed.sha256Hash || parsed.analysisLatencyMs !== undefined) && (
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          {parsed.analysisLatencyMs !== undefined && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#070b18]/85 border border-indigo-400/20 text-indigo-300">
              <Clock className="h-3 w-3" />
              {parsed.analysisLatencyMs.toFixed(1)} ms
            </span>
          )}
          {parsed.sha256Hash && (
            <StatutoryIdPill label="SHA-256" value={parsed.sha256Hash} truncateMiddle />
          )}
        </div>
      )}

      {/* Itemized 6-Stage Forensic Checks */}
      <div className="space-y-2">
        <span className="text-xs text-zinc-500 uppercase font-bold block">
          Forensic &amp; Statutory Audit Checks
        </span>

        {parsed.checks.length === 0 ? (
          <div className="p-3 rounded-xl bg-zinc-900/40 border border-border/40 text-sm text-muted-foreground">
            No itemized forensic check records attached.
          </div>
        ) : (
          <div className="space-y-2">
            {parsed.checks.map((chk, idx) => {
              const isPass = chk.status === 'PASS';
              const isWarn = chk.status === 'WARN';
              return (
                <div
                  key={`${chk.id}-${idx}`}
                  className={`p-3 rounded-xl border text-sm space-y-1 ${
                    isPass
                      ? 'bg-emerald-500/5 border-emerald-500/25'
                      : isWarn
                      ? 'bg-amber-500/10 border-amber-500/30'
                      : 'bg-rose-500/10 border-rose-500/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isPass ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      ) : isWarn ? (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                      )}
                      <span className="font-bold text-foreground truncate">{chk.label}</span>
                    </div>
                    <span
                      className={`text-xs font-bold uppercase px-2 py-0.5 rounded-full shrink-0 ${
                        isPass
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : isWarn
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {chk.status}
                    </span>
                  </div>
                  <p className="text-[13px] text-muted-foreground leading-relaxed pl-5">
                    {chk.detail}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Extracted Structured Fields Grid */}
      {showExtractedFields && (
        <div className="space-y-2 border-t border-border/40 pt-3">
          <span className="text-xs text-zinc-500 uppercase font-bold block">
            Extracted Statutory Fields
          </span>
          {fieldEntries.length === 0 ? (
            <p className="text-sm text-slate-400 italic">No fields extracted.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-[#070b18]/80 border border-indigo-400/15 p-3 rounded-2xl text-[13px]">
              {fieldEntries.map(([key, val]) => {
                const strVal = typeof val === 'object' ? JSON.stringify(val) : String(val);
                const isStatutoryId = /^(cin|pan|gstin|fssai|stpi|din|udyam|tan|license)/i.test(key);
                return (
                  <div key={key} className="space-y-1 min-w-0">
                    <span className="text-slate-400 uppercase text-xs font-bold tracking-wider block">
                      {key.replace(/([A-Z])/g, ' $1').trim()}
                    </span>
                    {isStatutoryId ? (
                      <StatutoryIdPill value={strVal} />
                    ) : (
                      <span
                        className="text-slate-100 font-mono font-semibold block truncate"
                        title={strVal}
                      >
                        {strVal}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Re-upload Authentic Document CTA when Auto-Rejected */}
      {isAutoRejected && onReupload && (
        <button
          type="button"
          onClick={onReupload}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm transition-all"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Re-upload Authentic Document</span>
        </button>
      )}
    </div>
  );
}
