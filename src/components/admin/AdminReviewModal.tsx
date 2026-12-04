'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import TwoStepProgressStepper from '@/components/TwoStepProgressStepper';
import ForensicInspectorPanel, { parseDocumentForensics } from '@/components/ForensicInspectorPanel';
import DocumentVisualViewer from '@/components/DocumentVisualViewer';

interface AdminReviewModalProps {
  doc?: any;
  document?: any;
  onClose: () => void;
  onActionComplete?: () => void;
}

export default function AdminReviewModal({
  doc: docProp,
  document: documentProp,
  onClose,
  onActionComplete,
}: AdminReviewModalProps) {
  const doc = docProp || documentProp;
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState<'VERIFIED' | 'REJECTED' | null>(null);
  const [visualChecks, setVisualChecks] = useState({
    clearImage: false,
    matchesId: false,
    officialLayout: false,
  });

  useEffect(() => {
    const report = parseDocumentForensics(doc);
    setRemarks(report.adminRemarks || '');
    setVisualChecks({
      clearImage: false,
      matchesId: false,
      officialLayout: false,
    });
  }, [doc]);

  if (!doc) return null;

  const isAutoRejected = doc.status === 'AUTO_REJECTED';
  const allVisualConfirmed =
    visualChecks.clearImage && visualChecks.matchesId && visualChecks.officialLayout;

  const handleDecision = async (targetStatus: 'VERIFIED' | 'REJECTED') => {
    if (targetStatus === 'VERIFIED' && isAutoRejected) {
      toast.error('Auto-rejected documents failed Step 1 and cannot be approved.');
      return;
    }

    if (targetStatus === 'VERIFIED' && !allVisualConfirmed) {
      toast.error('Please confirm all 3 visual inspection checks before approving.');
      return;
    }

    if (targetStatus === 'REJECTED' && !remarks.trim()) {
      toast.error('Please enter rejection remarks so the startup knows what to fix.');
      return;
    }

    setSubmitting(targetStatus);
    try {
      const res = await fetch('/api/admin/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId: doc.id,
          status: targetStatus,
          comments:
            remarks.trim() ||
            (targetStatus === 'VERIFIED'
              ? 'Step 2 Admin Manual Review passed and approved.'
              : ''),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        if (data.passportJustVerified) {
          toast.success(
            `Verified Compliance Passport issued for ${doc.company?.name || 'Startup'}`
          );
        } else {
          toast.success(
            targetStatus === 'VERIFIED'
              ? 'Document verified. Compliance Passport updated.'
              : 'Document rejected with admin remarks.'
          );
        }
        window.dispatchEvent(new Event('gcp-admin-data-updated'));
        if (onActionComplete) {
          onActionComplete();
        }
        onClose();
      } else {
        toast.error(data.message || data.error || 'Failed to submit verification decision');
      }
    } catch {
      toast.error('Network error while updating verification status');
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-6xl max-h-[92vh] bg-zinc-950 border border-border/60 rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border/50 flex items-start justify-between gap-4 bg-zinc-900/50">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-md text-xs font-bold uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                {doc.type}
              </span>
              <span className="text-sm font-mono text-muted-foreground">
                CIN: {doc.company?.regNumber || 'N/A'}
              </span>
            </div>
            <h2 className="text-lg font-extrabold text-foreground truncate">{doc.name}</h2>
            <p className="text-sm text-muted-foreground">
              Startup: <span className="text-foreground font-semibold">{doc.company?.name || 'Unknown'}</span>
            </p>
            <div className="pt-1">
              <TwoStepProgressStepper status={doc.status} compact />
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-zinc-900 border border-border/50 text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Close review drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Side-by-Side Split Content */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Primary (~60%): Original Uploaded Document Visual Inspection */}
            <div className="lg:col-span-7 space-y-2">
              <h3 className="text-sm font-bold uppercase tracking-wider text-indigo-300">
                Original Document Visual Inspection
              </h3>
              <DocumentVisualViewer doc={doc} heightClass="h-[520px]" />
            </div>

            {/* Right Panel (~40%): Step 1 Machine Check + Step 2 Checklist & Controls */}
            <div className="lg:col-span-5 space-y-5">
              {isAutoRejected && (
                <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3">
                  <ShieldAlert className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
                  <div className="text-sm space-y-1">
                    <p className="font-bold text-rose-300">Blocked at Step 1 Machine Check</p>
                    <p className="text-rose-200/80">
                      This document failed automated authenticity forensics. Manual approval is disabled until an authentic document is uploaded.
                    </p>
                  </div>
                </div>
              )}

              <section className="space-y-2">
                <h3 className="text-sm font-bold uppercase tracking-wider text-indigo-300">
                  Step 1: Automated Forensic &amp; Statutory Report
                </h3>
                <ForensicInspectorPanel doc={doc} />
              </section>

              {!isAutoRejected && (
                <section className="space-y-3 rounded-2xl border border-amber-500/30 bg-zinc-900/40 p-4">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4" />
                    Step 2 Visual Inspection Checklist
                  </h3>
                  <div className="space-y-2 text-[13px]">
                    <label className="flex items-start gap-2.5 p-2 rounded-xl bg-zinc-950/50 border border-border/40 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={visualChecks.clearImage}
                        onChange={() =>
                          setVisualChecks((v) => ({ ...v, clearImage: !v.clearImage }))
                        }
                        className="mt-0.5 rounded border-border text-emerald-500 bg-zinc-900"
                      />
                      <span>Original image is clear &amp; unaltered</span>
                    </label>
                    <label className="flex items-start gap-2.5 p-2 rounded-xl bg-zinc-950/50 border border-border/40 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={visualChecks.matchesId}
                        onChange={() =>
                          setVisualChecks((v) => ({ ...v, matchesId: !v.matchesId }))
                        }
                        className="mt-0.5 rounded border-border text-emerald-500 bg-zinc-900"
                      />
                      <span>Visual details match Step 1 extracted ID &amp; Company Name</span>
                    </label>
                    <label className="flex items-start gap-2.5 p-2 rounded-xl bg-zinc-950/50 border border-border/40 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={visualChecks.officialLayout}
                        onChange={() =>
                          setVisualChecks((v) => ({ ...v, officialLayout: !v.officialLayout }))
                        }
                        className="mt-0.5 rounded border-border text-emerald-500 bg-zinc-900"
                      />
                      <span>Official authority layout / validity confirmed</span>
                    </label>
                  </div>

                  <textarea
                    rows={2}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Admin compliance remarks (mandatory if rejecting)..."
                    className="w-full rounded-xl bg-zinc-950/70 border border-border/60 p-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                </section>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-border/50 bg-zinc-900/70 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-bold bg-zinc-900 border border-border/60 text-muted-foreground hover:text-foreground transition-colors"
          >
            Close
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={submitting !== null}
              onClick={() => handleDecision('REJECTED')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold bg-rose-500/15 border border-rose-500/40 text-rose-300 hover:bg-rose-500/25 disabled:opacity-50 transition-colors"
            >
              {submitting === 'REJECTED' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <XCircle className="h-3.5 w-3.5" />
              )}
              Reject Document
            </button>

            <button
              type="button"
              disabled={submitting !== null || isAutoRejected || !allVisualConfirmed}
              onClick={() => handleDecision('VERIFIED')}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-sm font-bold bg-emerald-500 text-zinc-950 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {submitting === 'VERIFIED' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              Approve Document (✓)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
