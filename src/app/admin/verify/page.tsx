'use client';

import { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import AdminShell from '@/components/admin/AdminShell';
import DocumentVisualViewer from '@/components/DocumentVisualViewer';
import ForensicInspectorPanel from '@/components/ForensicInspectorPanel';
import { StatusBadge, StatutoryIdPill } from '@/components/ui/PortalPrimitives';
import {
  AlertTriangle,
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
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
  verificationStatus: string;
  adminReviewAttempts: number;
  cooldownUntil: string | null;
  lastRejectionReason: string | null;
  checklist: ChecklistSlot[];
  additionalDocuments: any[];
}

function getAttemptLabel(priorAttempts: number): { label: string; isFinal: boolean } {
  const currentAttempt = Math.min(3, (priorAttempts || 0) + 1);
  if (currentAttempt >= 3) {
    return { label: 'Final Attempt 3 of 3', isFinal: true };
  }
  return { label: `Attempt ${currentAttempt} of 3`, isFinal: false };
}

function getSubmittedDocItems(startup: StartupQueueEntry): Array<{ label: string; doc: any }> {
  const items: Array<{ label: string; doc: any }> = [];
  const seenIds = new Set<string>();

  for (const slot of startup.checklist || []) {
    if (slot.document && !seenIds.has(slot.document.id)) {
      seenIds.add(slot.document.id);
      items.push({ label: slot.label || slot.document.name, doc: slot.document });
    }
  }

  for (const extra of startup.additionalDocuments || []) {
    if (extra && !seenIds.has(extra.id)) {
      seenIds.add(extra.id);
      items.push({ label: extra.name || extra.type, doc: extra });
    }
  }

  return items;
}

function VerifyStartupsContent() {
  const searchParams = useSearchParams();
  const initialCompanyId = searchParams.get('companyId');

  const [startups, setStartups] = useState<StartupQueueEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Inspection Modal state
  const [inspectingStartup, setInspectingStartup] = useState<StartupQueueEntry | null>(null);
  const [activeDocIndex, setActiveDocIndex] = useState<number>(0);
  const [rejectionReason, setRejectionReason] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState<'ACCEPT' | 'REJECT' | null>(null);

  const loadQueue = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/startups-verification', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Failed to load startup verification queue');
      }
      const data = await res.json();
      const list: StartupQueueEntry[] = (data.startups || []).filter(
        (s: StartupQueueEntry) => s.verificationStatus === 'PENDING_ADMIN_REVIEW'
      );
      setStartups(list);

      if (initialCompanyId && !inspectingStartup) {
        const matched = list.find((s) => s.id === initialCompanyId);
        if (matched) {
          openInspectionModal(matched);
        }
      }
    } catch (error: any) {
      toast.error(error?.message || 'Unable to load verification queue');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQueue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCompanyId]);

  const openInspectionModal = (startup: StartupQueueEntry) => {
    setInspectingStartup(startup);
    setActiveDocIndex(0);
    setRejectionReason('');
  };

  const closeInspectionModal = () => {
    if (submittingDecision) return;
    setInspectingStartup(null);
    setActiveDocIndex(0);
    setRejectionReason('');
  };

  const filteredStartups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return startups;
    return startups.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.regNumber.toLowerCase().includes(q) ||
        (s.founderEmail || '').toLowerCase().includes(q)
    );
  }, [startups, search]);

  const handleDecision = async (decision: 'ACCEPT' | 'REJECT') => {
    if (!inspectingStartup) return;

    setSubmittingDecision(decision);
    try {
      const res = await fetch('/api/admin/verify-startup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId: inspectingStartup.id,
          decision,
          reason: rejectionReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message || 'Verification decision failed');
      }

      if (decision === 'ACCEPT') {
        toast.success(`${inspectingStartup.name} verified and Compliance Passport issued!`);
      } else {
        toast.warning(data?.message || `${inspectingStartup.name} submission rejected.`);
      }

      const removedId = inspectingStartup.id;
      setStartups((prev) => prev.filter((s) => s.id !== removedId));
      setInspectingStartup(null);
      setRejectionReason('');
      window.dispatchEvent(new Event('gcp-admin-data-updated'));
      await loadQueue();
    } catch (error: any) {
      toast.error(error?.message || 'Unable to save decision');
    } finally {
      setSubmittingDecision(null);
    }
  };

  const modalDocs = inspectingStartup ? getSubmittedDocItems(inspectingStartup) : [];
  const activeModalDoc = modalDocs[activeDocIndex] || modalDocs[0] || null;
  const activeAttemptInfo = inspectingStartup
    ? getAttemptLabel(inspectingStartup.adminReviewAttempts)
    : null;

  return (
    <AdminShell
      title="Verify Startups"
      subtitle="Inspect complete Step 1 machine-authenticated startup submissions and issue or reject Compliance Passports."
      actions={
        <button
          type="button"
          onClick={loadQueue}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-400/25 bg-[#070b18]/80 hover:bg-indigo-500/10 text-sm font-bold text-slate-100 transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Queue</span>
        </button>
      }
    >
      {/* Prominent Full-Width Top Search Bar */}
      <div className="glass-card rounded-2xl px-4 py-3 flex items-center gap-3 w-full border border-indigo-400/20">
        <Search className="h-4.5 w-4.5 text-indigo-300/70 shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search pending startups by Startup Name, CIN Number, or Corporate Email..."
          className="bg-transparent text-sm outline-none text-slate-100 placeholder:text-slate-500 w-full"
        />
        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 shrink-0">
          {filteredStartups.length} Queued
        </span>
      </div>

      {/* Stacked Vertical Pending Startup Cards */}
      {loading && startups.length === 0 ? (
        <div className="flex flex-col gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 glass-card rounded-3xl animate-pulse" />
          ))}
        </div>
      ) : filteredStartups.length === 0 ? (
        <div className="glass-card rounded-3xl p-12 text-center space-y-3">
          <ShieldCheck className="h-10 w-10 text-emerald-400 mx-auto" />
          <h3 className="text-lg font-bold text-slate-100">No Startups Awaiting Admin Review</h3>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Only startups that have passed 100% of mandatory Step 1 machine authenticity checks appear here.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {filteredStartups.map((startup) => {
            const attempt = getAttemptLabel(startup.adminReviewAttempts);
            const docs = getSubmittedDocItems(startup);

            return (
              <div
                key={startup.id}
                className="glass-card glass-card-interactive rounded-3xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
              >
                <div className="space-y-3 min-w-0 flex-1">
                  {/* Top row: Name + CIN + Attempt Pill */}
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-9 w-9 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shrink-0">
                        <Building2 className="h-4.5 w-4.5" />
                      </div>
                      <h2 className="text-lg font-extrabold text-slate-50 truncate">
                        {startup.name}
                      </h2>
                    </div>

                    <StatutoryIdPill label="CIN" value={startup.regNumber} />

                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${
                        attempt.isFinal
                          ? 'bg-rose-500/15 border-rose-400/40 text-rose-300'
                          : 'bg-indigo-500/15 border-indigo-400/35 text-indigo-200'
                      }`}
                    >
                      {attempt.label}
                    </span>
                  </div>

                  {/* Email */}
                  <div className="flex flex-wrap items-center gap-4 text-sm text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 text-indigo-300/70" />
                      <span>{startup.founderEmail}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-emerald-300 text-xs font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Step 1 Machine Check Passed ({docs.length} documents)
                    </span>
                  </div>

                  {/* Submitted Documents List Chips */}
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {docs.map(({ label, doc }) => (
                      <span
                        key={doc.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#070b18]/80 border border-indigo-400/20 text-xs font-medium text-slate-200"
                      >
                        <FileText className="h-3 w-3 text-indigo-300" />
                        <span>{label}</span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Right Primary CTA */}
                <div className="shrink-0 flex items-center lg:justify-end">
                  <button
                    type="button"
                    onClick={() => openInspectionModal(startup)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-bold shadow-lg shadow-indigo-500/20 transition-all cursor-pointer"
                  >
                    <FileText className="h-4 w-4" />
                    <span>View Documents</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Document Inspection & Decision Modal */}
      {inspectingStartup && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 md:p-6">
          <div className="w-full max-w-6xl max-h-[92vh] flex flex-col glass-card rounded-3xl border border-indigo-400/30 shadow-2xl overflow-hidden bg-[#070a17]">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-indigo-400/15 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-[#0a0f1f]/90">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-lg font-extrabold text-slate-50 truncate">
                    {inspectingStartup.name}
                  </h3>
                  <StatutoryIdPill label="CIN" value={inspectingStartup.regNumber} />
                  {activeAttemptInfo && (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${
                        activeAttemptInfo.isFinal
                          ? 'bg-rose-500/15 border-rose-400/40 text-rose-300'
                          : 'bg-indigo-500/15 border-indigo-400/35 text-indigo-200'
                      }`}
                    >
                      {activeAttemptInfo.label}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">{inspectingStartup.founderEmail}</p>
              </div>

              <button
                type="button"
                onClick={closeInspectionModal}
                disabled={Boolean(submittingDecision)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-indigo-500/10 transition-colors"
                aria-label="Close inspection modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body: Document List + Visual Viewer & Step 1 Checks */}
            <div className="flex-1 min-h-0 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-4 gap-6">
              {/* Left Sidebar: Submitted Documents */}
              <div className="lg:col-span-1 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400 px-1">
                  Submitted Documents ({modalDocs.length})
                </p>
                <div className="space-y-2">
                  {modalDocs.map(({ label, doc }, idx) => {
                    const selected = idx === activeDocIndex;
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => setActiveDocIndex(idx)}
                        className={`w-full text-left p-3 rounded-2xl border transition-all space-y-1 ${
                          selected
                            ? 'bg-indigo-500/20 border-indigo-400/50 text-white shadow-sm'
                            : 'bg-[#0b1022]/80 border-indigo-400/15 text-slate-300 hover:border-indigo-400/35'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold truncate">{label}</span>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        </div>
                        <p className="text-[11px] text-slate-400 truncate">{doc.name}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right Main Area: Document Preview + Step 1 Machine Check Summary */}
              <div className="lg:col-span-3 space-y-5">
                {activeModalDoc ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-base font-bold text-slate-100">
                          {activeModalDoc.label}
                        </h4>
                        <p className="text-xs text-slate-400">{activeModalDoc.doc.name}</p>
                      </div>
                      <StatusBadge
                        status={activeModalDoc.doc.status}
                        label="Step 1 Machine Authentic"
                      />
                    </div>

                    <DocumentVisualViewer doc={activeModalDoc.doc} heightClass="h-[420px]" />

                    <div className="rounded-2xl border border-indigo-400/15 bg-[#0a0f1f]/75 p-4">
                      <ForensicInspectorPanel doc={activeModalDoc.doc} />
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-slate-400">No submitted documents available.</p>
                )}
              </div>
            </div>

            {/* Modal Footer: Rejection Reason + Accept / Reject Decision Bar */}
            <div className="px-6 py-4 border-t border-indigo-400/15 bg-[#0a0f1f]/95 space-y-3 shrink-0">
              {/* Attempt / Consequence Warning + Reason Input */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-center">
                <div
                  className={`rounded-xl px-3.5 py-2.5 border text-xs flex items-start gap-2 ${
                    activeAttemptInfo?.isFinal
                      ? 'bg-rose-500/12 border-rose-500/35 text-rose-200'
                      : 'bg-amber-500/10 border-amber-400/30 text-amber-200'
                  }`}
                >
                  {activeAttemptInfo?.isFinal ? (
                    <Ban className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                  )}
                  <span>
                    {activeAttemptInfo?.isFinal
                      ? 'Final Attempt (3/3): Rejecting this submission will permanently disqualify this startup from receiving a Compliance Passport.'
                      : `Rejecting triggers Attempt ${(inspectingStartup.adminReviewAttempts || 0) + 1} of 3 and locks resubmission under a 7-day cooldown.`}
                  </span>
                </div>

                <input
                  type="text"
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  disabled={Boolean(submittingDecision)}
                  placeholder="Optional rejection reason / audit remarks..."
                  className="w-full rounded-xl border border-indigo-400/20 bg-[#070b18]/90 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 outline-none focus:border-indigo-400"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => handleDecision('REJECT')}
                  disabled={Boolean(submittingDecision)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold shadow-lg shadow-rose-600/20 disabled:opacity-50 transition-all cursor-pointer"
                >
                  {submittingDecision === 'REJECT' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <XCircle className="h-4 w-4" />
                  )}
                  <span>Reject Submission</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDecision('ACCEPT')}
                  disabled={Boolean(submittingDecision)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold shadow-lg shadow-emerald-600/20 disabled:opacity-50 transition-all cursor-pointer"
                >
                  {submittingDecision === 'ACCEPT' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  <span>Accept &amp; Issue Compliance Passport</span>
                </button>
              </div>
            </div>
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
        <div className="flex h-screen items-center justify-center bg-[#070913]">
          <Clock className="h-8 w-8 text-indigo-400 animate-spin" />
        </div>
      }
    >
      <VerifyStartupsContent />
    </Suspense>
  );
}
