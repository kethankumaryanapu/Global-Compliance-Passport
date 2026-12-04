'use client';

import { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import AdminShell from '@/components/admin/AdminShell';
import VerifiedPassportBadge from '@/components/VerifiedPassportBadge';
import ForensicInspectorPanel from '@/components/ForensicInspectorPanel';
import DocumentVisualViewer from '@/components/DocumentVisualViewer';
import { StatusBadge, StatutoryIdPill } from '@/components/ui/PortalPrimitives';
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileText,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';

interface ChecklistSlot {
  slotType: string;
  label: string;
  layer: string;
  reason: string;
  mandatory: boolean;
  slotStatus: string;
  document: any | null;
  uploadHistory: any[];
}

interface StartupQueueEntry {
  id: string;
  name: string;
  regNumber: string;
  gcpStartupId: string | null;
  industry: string;
  corporateType: string;
  sectorCategory: string;
  country: string;
  founderName: string;
  founderEmail: string;
  passport: any | null;
  passportStatus: string;
  isPassportVerified: boolean;
  requiredCount: number;
  verifiedRequiredCount: number;
  pendingReviewCount: number;
  autoRejectedCount: number;
  missingRequiredCount: number;
  allRequiredVerified: boolean;
  checklist: ChecklistSlot[];
  additionalDocuments: any[];
}

function VerifyStartupsContent() {
  const searchParams = useSearchParams();
  const initialCompanyId = searchParams.get('companyId');

  const [startups, setStartups] = useState<StartupQueueEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<'PENDING' | 'VERIFIED' | 'ALL'>('ALL');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(initialCompanyId);
  const [expandedDocIds, setExpandedDocIds] = useState<Record<string, boolean>>({});
  const [remarksByDocId, setRemarksByDocId] = useState<Record<string, string>>({});
  const [visualChecksByDocId, setVisualChecksByDocId] = useState<
    Record<string, { clearImage: boolean; matchesId: boolean; officialLayout: boolean }>
  >({});
  const [submittingDocId, setSubmittingDocId] = useState<string | null>(null);
  const [issuingPassport, setIssuingPassport] = useState(false);

  const getVisualChecks = (docId: string) =>
    visualChecksByDocId[docId] || {
      clearImage: false,
      matchesId: false,
      officialLayout: false,
    };

  const toggleVisualCheck = (
    docId: string,
    field: 'clearImage' | 'matchesId' | 'officialLayout'
  ) => {
    setVisualChecksByDocId((prev) => {
      const curr = prev[docId] || {
        clearImage: false,
        matchesId: false,
        officialLayout: false,
      };
      return {
        ...prev,
        [docId]: { ...curr, [field]: !curr[field] },
      };
    });
  };

  const loadQueue = async (preferredId?: string | null) => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/startups-verification', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Failed to load startup verification queue');
      }
      const data = await res.json();
      const list: StartupQueueEntry[] = data.startups || [];
      setStartups(list);

      const targetId = preferredId || selectedCompanyId || initialCompanyId;
      const matched = targetId ? list.find((s) => s.id === targetId) : null;
      const chosen = matched || list[0] || null;
      if (chosen) {
        setSelectedCompanyId(chosen.id);
        // Auto-expand pending & auto-rejected slots for immediate audit visibility
        const initialExpanded: Record<string, boolean> = {};
        for (const item of chosen.checklist) {
          if (
            item.document &&
            (item.slotStatus === 'PENDING_ADMIN_REVIEW' ||
              item.slotStatus === 'AUTO_REJECTED' ||
              item.slotStatus === 'REJECTED')
          ) {
            initialExpanded[item.document.id] = true;
          }
        }
        setExpandedDocIds((prev) => ({ ...initialExpanded, ...prev }));
      }
    } catch (error: any) {
      toast.error(error?.message || 'Unable to load verification queue');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQueue(initialCompanyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCompanyId]);

  const filteredStartups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return startups.filter((s) => {
      if (q) {
        const match =
          s.name.toLowerCase().includes(q) ||
          s.regNumber.toLowerCase().includes(q) ||
          s.industry.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (filterTab === 'PENDING') {
        return s.pendingReviewCount > 0 || (!s.isPassportVerified && s.autoRejectedCount > 0);
      }
      if (filterTab === 'VERIFIED') {
        return s.isPassportVerified;
      }
      return true;
    });
  }, [startups, search, filterTab]);

  const selectedStartup = useMemo(
    () =>
      startups.find((s) => s.id === selectedCompanyId) ||
      filteredStartups[0] ||
      null,
    [startups, selectedCompanyId, filteredStartups]
  );

  const selectCompany = (company: StartupQueueEntry) => {
    setSelectedCompanyId(company.id);
    const nextExpanded: Record<string, boolean> = {};
    for (const item of company.checklist) {
      if (
        item.document &&
        (item.slotStatus === 'PENDING_ADMIN_REVIEW' ||
          item.slotStatus === 'AUTO_REJECTED' ||
          item.slotStatus === 'REJECTED')
      ) {
        nextExpanded[item.document.id] = true;
      }
    }
    setExpandedDocIds((prev) => ({ ...prev, ...nextExpanded }));
  };

  const toggleExpandDoc = (docId: string) => {
    setExpandedDocIds((prev) => ({ ...prev, [docId]: !prev[docId] }));
  };

  const handleStep2Decision = async (
    doc: any,
    status: 'VERIFIED' | 'REJECTED',
    companyName: string,
    companyId: string
  ) => {
    const remark = (remarksByDocId[doc.id] || '').trim();
    const vChecks = getVisualChecks(doc.id);
    if (
      status === 'VERIFIED' &&
      (!vChecks.clearImage || !vChecks.matchesId || !vChecks.officialLayout)
    ) {
      toast.error(
        'Please complete all 3 Step 2 visual verification checks before approving.'
      );
      return;
    }
    if (status === 'REJECTED' && !remark) {
      toast.error('Please enter rejection remarks explaining what must be fixed.');
      return;
    }

    try {
      setSubmittingDocId(doc.id);
      const res = await fetch('/api/admin/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId: doc.id,
          status,
          comments:
            remark ||
            'Step 2 Manual Review completed — authentic statutory credential verified.',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Verification action failed');
      }

      if (data.passportJustVerified) {
        toast.success(`Verified Compliance Passport issued for ${companyName}`);
      } else {
        toast.success(
          `${doc.name} ${status === 'VERIFIED' ? 'approved in Step 2' : 'rejected with remarks'}.`
        );
      }

      window.dispatchEvent(new Event('gcp-admin-data-updated'));
      await loadQueue(companyId);
    } catch (error: any) {
      toast.error(error?.message || 'Could not update document decision');
    } finally {
      setSubmittingDocId(null);
    }
  };

  const handleIssueOrRefreshPassport = async (company: StartupQueueEntry) => {
    try {
      setIssuingPassport(true);
      const res = await fetch('/api/admin/passports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId: company.id,
          action: company.isPassportVerified ? 'REFRESH_VC' : 'ISSUE',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Could not issue Verified Compliance Passport');
      }
      toast.success(`Verified Compliance Passport issued for ${company.name}`);
      window.dispatchEvent(new Event('gcp-admin-data-updated'));
      await loadQueue(company.id);
    } catch (error: any) {
      toast.error(error?.message || 'Failed to issue Compliance Passport');
    } finally {
      setIssuingPassport(false);
    }
  };

  const renderSlotBadge = (slotStatus: string) => {
    switch (slotStatus) {
      case 'VERIFIED':
        return <StatusBadge status="VERIFIED" label="Verified by Admin" />;
      case 'PENDING_ADMIN_REVIEW':
      case 'UPLOADED':
      case 'PROCESSING':
        return <StatusBadge status="PENDING_ADMIN_REVIEW" label="Pending Step 2 Review" />;
      case 'AUTO_REJECTED':
        return <StatusBadge status="AUTO_REJECTED" label="Blocked at Step 1 (Fake / Mismatch)" />;
      case 'REJECTED':
        return <StatusBadge status="REJECTED" label="Rejected by Admin" />;
      default:
        return <StatusBadge status="MISSING" label="Not Uploaded Yet" />;
    }
  };

  const renderDocCard = (
    doc: any,
    company: StartupQueueEntry,
    slotMeta?: { layer?: string; label?: string; reason?: string; mandatory?: boolean }
  ) => {
    const isExpanded = Boolean(expandedDocIds[doc.id]);
    const isPending =
      doc.status === 'PENDING_ADMIN_REVIEW' ||
      doc.status === 'UPLOADED' ||
      doc.status === 'PROCESSING';
    const isAutoRejected = doc.status === 'AUTO_REJECTED';
    const isVerified = doc.status === 'VERIFIED';
    const isSubmitting = submittingDocId === doc.id;

    return (
      <div
        key={doc.id}
        className={`glass-card rounded-3xl p-4 transition-all space-y-3 ${
          isPending
            ? 'border-amber-400/35 bg-amber-500/5'
            : isAutoRejected
            ? 'border-rose-400/35 bg-rose-500/5'
            : isVerified
            ? 'border-emerald-400/30 bg-emerald-500/5'
            : ''
        }`}
      >
        <div
          onClick={() => toggleExpandDoc(doc.id)}
          className="flex flex-wrap items-start justify-between gap-3 cursor-pointer"
        >
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {slotMeta?.layer && (
                <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-primary/15 border border-primary/30 text-primary">
                  {slotMeta.layer}
                </span>
              )}
              <span className="text-sm font-extrabold text-foreground">
                {slotMeta?.label || doc.type}
              </span>
              {slotMeta?.mandatory && (
                <span className="text-xs font-bold uppercase text-indigo-300 bg-indigo-500/10 border border-indigo-500/25 px-1.5 py-0.5 rounded">
                  Mandatory
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
              <FileText className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <span className="font-mono text-foreground truncate max-w-xs">{doc.name}</span>
              <span>•</span>
              <span>Uploaded {new Date(doc.createdAt).toLocaleDateString()}</span>
            </div>
            {slotMeta?.reason && (
              <p className="text-[13px] text-muted-foreground">{slotMeta.reason}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {renderSlotBadge(doc.status)}
            {doc.url && (
              <a
                href={doc.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-border bg-zinc-950/50 hover:bg-zinc-900 text-xs font-bold text-foreground transition-colors"
              >
                <span>Open File</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <button
              type="button"
              className="p-1.5 rounded-lg bg-zinc-950/50 border border-border/40 text-muted-foreground hover:text-foreground"
              aria-label="Toggle forensic details"
            >
              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Admin Approved Summary Strip */}
        {isVerified && doc.latestVerification && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] px-3 py-2 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-200">
            <span>
              <strong>Admin Review:</strong>{' '}
              {doc.latestVerification.comments || 'Verified statutory record & seal.'}
            </span>
            <span className="font-mono text-xs text-emerald-300/90">
              {new Date(doc.latestVerification.reviewedAt).toLocaleString()}
            </span>
          </div>
        )}

        {/* Expanded Side-by-Side Split Inspection View: Original Document (60%) + Step 1 Machine Forensics & Step 2 Authorizer (40%) */}
        {isExpanded && (
          <div className="pt-3 border-t border-border/30 grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Left Primary (~60%): Original Uploaded Document Image / PDF Viewer */}
            <div className="xl:col-span-7 space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-300">
                  Original Uploaded Credential Preview
                </span>
                <span className="text-xs text-muted-foreground">
                  Zoom / Rotate / Full-Screen to inspect seals & registration numbers
                </span>
              </div>
              <DocumentVisualViewer doc={doc} heightClass="h-[520px]" />
            </div>

            {/* Right Panel (~40%): Step 1 Machine Check Summary + Step 2 Manual Checklist */}
            <div className="xl:col-span-5 space-y-4">
              <ForensicInspectorPanel doc={doc} showExtractedFields />

              {isPending && (() => {
                const vc = getVisualChecks(doc.id);
                const allVisualConfirmed =
                  vc.clearImage && vc.matchesId && vc.officialLayout;
                return (
                  <div className="rounded-2xl bg-[#070b18]/90 border border-amber-400/35 p-4 space-y-3 shadow-[0_10px_30px_rgba(2,5,18,0.65)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                        <ShieldCheck className="h-4 w-4" />
                        Step 2 Visual &amp; Manual Verification
                      </span>
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                          allVisualConfirmed
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-amber-500/10 text-amber-300 border border-amber-500/25'
                        }`}
                      >
                        {[vc.clearImage, vc.matchesId, vc.officialLayout].filter(Boolean).length}/3 Checked
                      </span>
                    </div>

                    {/* 3 Lightweight Admin Visual-Check Toggles */}
                    <div className="space-y-2 text-[13px]">
                      <label className="flex items-start gap-2.5 p-2 rounded-xl bg-card/40 border border-border/40 cursor-pointer hover:border-primary/40 transition-colors">
                        <input
                          type="checkbox"
                          checked={vc.clearImage}
                          onChange={() => toggleVisualCheck(doc.id, 'clearImage')}
                          className="mt-0.5 rounded border-border text-emerald-500 focus:ring-emerald-500 bg-zinc-900"
                        />
                        <span className="text-foreground font-medium">
                          Original image/file is clear, legible &amp; visually unaltered
                        </span>
                      </label>

                      <label className="flex items-start gap-2.5 p-2 rounded-xl bg-card/40 border border-border/40 cursor-pointer hover:border-primary/40 transition-colors">
                        <input
                          type="checkbox"
                          checked={vc.matchesId}
                          onChange={() => toggleVisualCheck(doc.id, 'matchesId')}
                          className="mt-0.5 rounded border-border text-emerald-500 focus:ring-emerald-500 bg-zinc-900"
                        />
                        <span className="text-foreground font-medium">
                          Visual details match Step 1 extracted ID &amp; Company Name
                        </span>
                      </label>

                      <label className="flex items-start gap-2.5 p-2 rounded-xl bg-card/40 border border-border/40 cursor-pointer hover:border-primary/40 transition-colors">
                        <input
                          type="checkbox"
                          checked={vc.officialLayout}
                          onChange={() => toggleVisualCheck(doc.id, 'officialLayout')}
                          className="mt-0.5 rounded border-border text-emerald-500 focus:ring-emerald-500 bg-zinc-900"
                        />
                        <span className="text-foreground font-medium">
                          Official authority layout, seal &amp; validity confirmed
                        </span>
                      </label>
                    </div>

                    <textarea
                      rows={2}
                      value={remarksByDocId[doc.id] || ''}
                      onChange={(e) =>
                        setRemarksByDocId((prev) => ({ ...prev, [doc.id]: e.target.value }))
                      }
                      placeholder="Optional approval remarks or mandatory rejection reason..."
                      className="w-full text-sm rounded-xl border border-border bg-card/60 p-2.5 outline-none focus:border-primary text-foreground"
                    />

                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        disabled={isSubmitting || !allVisualConfirmed}
                        title={
                          allVisualConfirmed
                            ? 'Approve and sign toward Compliance Passport'
                            : 'Confirm all 3 visual checks above before approving'
                        }
                        onClick={() =>
                          handleStep2Decision(doc, 'VERIFIED', company.name, company.id)
                        }
                        className="flex-1 inline-flex items-center justify-center px-3 h-10 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl transition-all shadow-md shadow-emerald-600/20 disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {isSubmitting ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            <CheckCircle2 className="h-4 w-4 mr-1.5" />
                            Approve (Verify Document ✓)
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() =>
                          handleStep2Decision(doc, 'REJECTED', company.name, company.id)
                        }
                        className="flex-1 inline-flex items-center justify-center px-3 h-10 text-sm font-bold text-white bg-rose-600 hover:bg-rose-500 rounded-xl transition-all shadow-md shadow-rose-600/20 disabled:opacity-50"
                      >
                        {isSubmitting ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            <XCircle className="h-4 w-4 mr-1.5" />
                            Reject (✕)
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })()}

              {isAutoRejected && (
                <div className="rounded-2xl bg-rose-950/40 border border-rose-500/40 p-4 space-y-3">
                  <div className="space-y-1 text-sm text-rose-200">
                    <p className="font-bold flex items-center gap-1.5">
                      <ShieldAlert className="h-4 w-4 text-rose-400" />
                      Blocked at Step 1 — Fake / Tampered / Identity Mismatch
                    </p>
                    <p className="text-[13px] text-rose-200/80">
                      Original scan remains visible on the left for audit transparency. Manual approval is blocked until the startup uploads an authentic file.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled
                    title="Blocked at Step 1 — Cannot approve AUTO_REJECTED document"
                    className="w-full inline-flex items-center justify-center px-3.5 h-9 text-sm font-bold rounded-xl bg-zinc-800/70 border border-border/50 text-zinc-500 cursor-not-allowed"
                  >
                    Approve Disabled (Blocked at Step 1)
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <AdminShell
      wide
      title="Verify Startups"
      subtitle="Inspect original uploaded document scans side-by-side with Step 1 Machine Forensics and issue Verified Compliance Passports."
      actions={
        <button
          type="button"
          onClick={() => loadQueue(selectedStartup?.id)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card/60 hover:bg-card text-sm font-bold text-foreground transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Queue</span>
        </button>
      }
    >
      {loading && startups.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
          <div className="lg:col-span-3 h-96 bg-card/40 rounded-3xl border border-border/40" />
          <div className="lg:col-span-9 h-96 bg-card/40 rounded-3xl border border-border/40" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT PANE: Startups Verification Queue */}
          <div className="lg:col-span-3 glass-card rounded-3xl p-4 space-y-4">
            <div className="flex items-center bg-[#070b18]/85 border border-indigo-400/20 focus-within:border-indigo-400/50 rounded-2xl px-3 py-2 gap-2 transition-colors">
              <Search className="h-4 w-4 text-indigo-300/70 shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company name or 21-char CIN..."
                className="bg-transparent text-sm outline-none text-slate-100 w-full"
              />
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#070b18]/80 border border-indigo-400/15 text-[13px] font-bold">
              {(
                [
                  { id: 'PENDING', label: 'Pending Review' },
                  { id: 'VERIFIED', label: 'Verified' },
                  { id: 'ALL', label: 'All' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilterTab(t.id)}
                  className={`py-1.5 px-2 rounded-xl transition-all ${
                    filterTab === t.id
                      ? 'bg-indigo-500/25 text-white border border-indigo-400/35 shadow-sm'
                      : 'text-slate-400 hover:text-slate-100 border border-transparent'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="space-y-2.5 max-h-[68vh] overflow-y-auto pr-1">
              {filteredStartups.length === 0 ? (
                <div className="text-center py-10 text-sm text-slate-400">
                  No startups match this filter.
                </div>
              ) : (
                filteredStartups.map((s) => {
                  const isSelected = selectedStartup?.id === s.id;
                  const pct =
                    s.requiredCount > 0
                      ? Math.round((s.verifiedRequiredCount / s.requiredCount) * 100)
                      : 0;

                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => selectCompany(s)}
                      className={`w-full text-left rounded-2xl p-4 border transition-all space-y-2.5 ${
                        isSelected
                          ? 'bg-indigo-500/15 border-indigo-400/60 shadow-[0_0_24px_rgba(99,102,241,0.18)]'
                          : s.pendingReviewCount > 0
                          ? 'bg-amber-500/6 border-amber-400/35 hover:border-amber-400/60'
                          : 'bg-[#070b18]/75 border-indigo-400/15 hover:border-indigo-400/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-base font-extrabold text-slate-100 truncate">
                              {s.name}
                            </span>
                            {s.isPassportVerified && (
                              <VerifiedPassportBadge variant="icon" status="VERIFIED" />
                            )}
                          </div>
                          <p className="text-xs font-mono tracking-wide text-indigo-300/80 mt-0.5 truncate">
                            {s.regNumber}
                          </p>
                        </div>

                        {s.pendingReviewCount > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/45 text-amber-300 text-xs font-extrabold shrink-0">
                            {s.pendingReviewCount} Pending
                          </span>
                        ) : s.isPassportVerified ? (
                          <VerifiedPassportBadge variant="compact" status="VERIFIED" />
                        ) : s.autoRejectedCount > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-400/40 text-rose-300 text-xs font-bold shrink-0">
                            Action Req
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-block text-xs px-2 py-0.5 rounded-lg bg-[#0d142a] border border-indigo-400/15 text-slate-300 font-semibold truncate">
                          {s.corporateType} • {s.industry}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-slate-400">
                            {s.verifiedRequiredCount} / {s.requiredCount} Verified
                          </span>
                          {s.pendingReviewCount > 0 && (
                            <span className="text-amber-300">
                              {s.pendingReviewCount} Awaiting Admin
                            </span>
                          )}
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#050812] overflow-hidden border border-indigo-400/10">
                          <div
                            className={`h-full transition-all ${
                              s.isPassportVerified ? 'bg-emerald-400' : 'bg-indigo-400'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* RIGHT PANE: Selected Startup Checklist & Step 2 Authorizer */}
          <div className="lg:col-span-9 space-y-5">
            {!selectedStartup ? (
              <div className="glass-card border-dashed rounded-3xl p-12 text-center text-sm text-slate-400">
                Select a startup from the left queue to inspect documents and perform Step 2 verification.
              </div>
            ) : (
              <>
                {/* Company Header Banner */}
                <div
                  className={`glass-card rounded-3xl p-6 space-y-5 ${
                    selectedStartup.isPassportVerified
                      ? 'bg-gradient-to-br from-emerald-950/35 via-[#0c1122]/85 to-[#070a15] border-emerald-400/40 shadow-[0_0_32px_rgba(16,185,129,0.12)]'
                      : ''
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <Building2 className="h-5 w-5 text-indigo-300 shrink-0" />
                        <h2 className="text-xl font-extrabold text-slate-50">
                          {selectedStartup.name}
                        </h2>
                        <VerifiedPassportBadge
                          status={selectedStartup.passportStatus}
                          variant="pill"
                          showNonVerified
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 text-sm text-slate-400">
                        <StatutoryIdPill label="CIN" value={selectedStartup.regNumber} />
                        <span>
                          {selectedStartup.corporateType} • {selectedStartup.industry}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3.5 w-3.5 text-slate-400" />
                          {selectedStartup.founderEmail}
                        </span>
                      </div>
                    </div>

                    <div className="text-right space-y-1">
                      <span className="text-xs uppercase font-bold text-slate-400 block">
                        CIN Checklist Progress
                      </span>
                      <p className="text-xl font-extrabold text-slate-100">
                        {selectedStartup.verifiedRequiredCount} / {selectedStartup.requiredCount}{' '}
                        <span className="text-sm font-semibold text-slate-400">
                          Required Verified
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Passport Issuance & W3C VC Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-indigo-400/15">
                    <div className="flex flex-wrap items-center gap-2.5 text-sm">
                      {selectedStartup.passport?.passportId && (
                        <StatutoryIdPill label="ID" value={selectedStartup.passport.passportId} />
                      )}
                      {selectedStartup.passport?.signatureAlgorithm && (
                        <span className="inline-flex items-center gap-1 text-[13px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-xl">
                          <KeyRound className="h-3 w-3" />
                          {selectedStartup.passport.signatureAlgorithm === 'HMAC-SHA256'
                            ? 'HMAC-SHA256'
                            : 'RSA-PSS-2048'}
                          {selectedStartup.passport.verificationLatencyMs != null &&
                            ` • ${selectedStartup.passport.verificationLatencyMs.toFixed(2)} ms`}
                        </span>
                      )}
                      {!selectedStartup.allRequiredVerified && (
                        <span className="text-[13px] text-amber-300 font-semibold">
                          Approve all {selectedStartup.requiredCount} mandatory slots to issue the Verified Compliance Passport.
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedStartup.isPassportVerified && (
                        <Link
                          href="/admin/passports"
                          className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20 text-sm font-bold transition-colors"
                        >
                          <span>View in Passports Registry</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      )}

                      {selectedStartup.allRequiredVerified && (
                        <button
                          type="button"
                          disabled={issuingPassport}
                          onClick={() => handleIssueOrRefreshPassport(selectedStartup)}
                          className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold shadow-md shadow-emerald-600/20 disabled:opacity-50 transition-all"
                        >
                          {issuingPassport ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {selectedStartup.isPassportVerified
                              ? 'Refresh W3C Credential'
                              : 'Verify & Issue Compliance Passport'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Mandatory CIN Document Checklist */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-sm font-extrabold uppercase tracking-wider text-muted-foreground">
                      CIN-Driven Statutory Document Checklist ({selectedStartup.checklist.length} Mandatory Slots)
                    </h3>
                    <span className="text-[13px] text-zinc-400">
                      Click any uploaded slot to inspect Step 1 Forensics & perform Step 2 Review
                    </span>
                  </div>

                  {selectedStartup.checklist.map((slot) => {
                    if (slot.document) {
                      return renderDocCard(slot.document, selectedStartup, {
                        layer: slot.layer,
                        label: slot.label,
                        reason: slot.reason,
                        mandatory: slot.mandatory,
                      });
                    }

                    return (
                      <div
                        key={slot.slotType}
                        className="rounded-3xl border border-dashed border-border/50 bg-card/20 p-4 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-zinc-800 border border-border/40 text-zinc-400">
                              {slot.layer}
                            </span>
                            <span className="text-sm font-bold text-foreground">{slot.label}</span>
                          </div>
                          <p className="text-[13px] text-muted-foreground">{slot.reason}</p>
                        </div>
                        {renderSlotBadge('MISSING')}
                      </div>
                    );
                  })}
                </div>

                {/* Additional / Historical Supplementary Uploads */}
                {selectedStartup.additionalDocuments.length > 0 && (
                  <div className="space-y-3 pt-2">
                    <h3 className="text-sm font-extrabold uppercase tracking-wider text-muted-foreground px-1">
                      Additional / Supplementary Filings ({selectedStartup.additionalDocuments.length})
                    </h3>
                    {selectedStartup.additionalDocuments.map((doc) =>
                      renderDocCard(doc, selectedStartup)
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </AdminShell>
  );
}

export default function AdminVerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-background">
          <Loader2 className="h-8 w-8 text-primary animate-spin" />
        </div>
      }
    >
      <VerifyStartupsContent />
    </Suspense>
  );
}
