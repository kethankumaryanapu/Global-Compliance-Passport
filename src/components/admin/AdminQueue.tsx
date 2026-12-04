'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Eye,
  Filter,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
  Clock,
  FileText,
} from 'lucide-react';
import TwoStepProgressStepper from '@/components/TwoStepProgressStepper';
import { GlassSelect } from '@/components/ui/PortalPrimitives';

interface AdminQueueProps {
  documents: any[];
  onActionComplete: () => void;
  onSelectDoc: (doc: any) => void;
  selectedDocId?: string;
}

const CHECK_LABELS: Record<string, string> = {
  ocrReadable: 'OCR Text & Metadata Readability',
  typeAlignment: 'Slot Type & Content Alignment',
  patternValid: 'Registry Pattern Validity',
  companyIdentityMatch: 'Company Identity & CIN Match',
  notExpired: 'Document Expiry Validity',
  notDuplicate: 'Cross-Company Duplicate Check',
};

function parseStep1Meta(doc: any): { summary?: string; checksPassed?: number; totalChecks?: number } {
  if (!doc?.comments) return {};
  try {
    const parsed = JSON.parse(doc.comments);
    if (parsed && typeof parsed === 'object') {
      if (Array.isArray(parsed.checks)) {
        return {
          summary: parsed.summary || (Array.isArray(parsed.reasons) ? parsed.reasons[0] : undefined),
          checksPassed: parsed.checks.filter((c: any) => c.passed).length,
          totalChecks: parsed.checks.length,
        };
      }
      if (parsed.checks && typeof parsed.checks === 'object') {
        const entries = Object.entries(parsed.checks).filter(([k]) => k in CHECK_LABELS || typeof parsed.checks[k] === 'boolean');
        return {
          summary:
            (Array.isArray(parsed.reasons) && parsed.reasons.length > 0 ? parsed.reasons[0] : undefined) ||
            parsed.label ||
            parsed.summary,
          checksPassed: entries.filter(([, v]) => Boolean(v)).length,
          totalChecks: entries.length,
        };
      }
    }
  } catch {
    // Plain text admin/system comment
  }
  return {};
}

function parseExtractedId(doc: any): string {
  const raw = doc?.ocrData || doc?.extractedData;
  if (!raw || raw === '{}') return 'Pending Extraction';
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return (
      parsed?.cin ||
      parsed?.pan ||
      parsed?.gstin ||
      parsed?.fssaiNumber ||
      parsed?.regNumber ||
      parsed?.registrationNumber ||
      parsed?.idNumber ||
      parsed?.licenseNumber ||
      'Extracted'
    );
  } catch {
    return 'Extracted';
  }
}

export default function AdminQueue({
  documents,
  onActionComplete,
  onSelectDoc,
  selectedDocId,
}: AdminQueueProps) {
  const [statusFilter, setStatusFilter] = useState<string>('PENDING_ADMIN_REVIEW');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [processingId, setProcessingId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c = {
      pendingAdmin: 0,
      verified: 0,
      rejected: 0,
      autoRejected: 0,
    };
    for (const d of documents) {
      if (d.status === 'PENDING_ADMIN_REVIEW' || d.status === 'UPLOADED' || d.status === 'PROCESSING') {
        c.pendingAdmin += 1;
      } else if (d.status === 'VERIFIED') {
        c.verified += 1;
      } else if (d.status === 'REJECTED') {
        c.rejected += 1;
      } else if (d.status === 'AUTO_REJECTED') {
        c.autoRejected += 1;
      }
    }
    return c;
  }, [documents]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents
      .filter((doc) => {
        if (statusFilter === 'PENDING_ADMIN_REVIEW') {
          if (doc.status !== 'PENDING_ADMIN_REVIEW' && doc.status !== 'UPLOADED' && doc.status !== 'PROCESSING') {
            return false;
          }
        } else if (statusFilter === 'ALL_QUEUE') {
          if (doc.status === 'AUTO_REJECTED') return false;
        } else if (doc.status !== statusFilter) {
          return false;
        }

        if (!q) return true;
        const companyName = (doc.company?.name || '').toLowerCase();
        const regNumber = (doc.company?.regNumber || '').toLowerCase();
        const docName = (doc.name || '').toLowerCase();
        const docType = (doc.type || '').toLowerCase();
        return (
          companyName.includes(q) ||
          regNumber.includes(q) ||
          docName.includes(q) ||
          docType.includes(q)
        );
      })
      .sort((a, b) => {
        const da = new Date(a.createdAt || a.uploadedAt || 0).getTime();
        const db = new Date(b.createdAt || b.uploadedAt || 0).getTime();
        return sortOrder === 'newest' ? db - da : da - db;
      });
  }, [documents, statusFilter, searchQuery, sortOrder]);

  const handleQuickApprove = async (doc: any) => {
    if (doc.status === 'AUTO_REJECTED') {
      toast.error('Auto-rejected documents cannot be approved.');
      return;
    }
    setProcessingId(doc.id);
    try {
      const res = await fetch('/api/admin/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId: doc.id,
          status: 'VERIFIED',
          comments: 'Step 2 Admin Manual Review passed and approved.',
        }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(`Approved ${doc.type} for ${doc.company?.name || 'Startup'}`);
        onActionComplete();
      } else {
        toast.error(data.message || data.error || 'Failed to approve document');
      }
    } catch {
      toast.error('Network error while approving document');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Step 1 vs Step 2 Queue Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter('PENDING_ADMIN_REVIEW')}
          className={`text-left p-4 rounded-2xl border transition-all ${
            statusFilter === 'PENDING_ADMIN_REVIEW'
              ? 'bg-amber-500/10 border-amber-500/40'
              : 'bg-card/40 border-border/40 hover:border-border/70'
          }`}
        >
          <div className="flex items-center justify-between text-sm text-amber-400 font-bold">
            <span>Step 2 Pending Review</span>
            <Clock className="h-4 w-4" />
          </div>
          <p className="text-2xl font-extrabold text-foreground mt-1">{counts.pendingAdmin}</p>
          <p className="text-[13px] text-muted-foreground mt-0.5">Passed Step 1 Machine Check</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('VERIFIED')}
          className={`text-left p-4 rounded-2xl border transition-all ${
            statusFilter === 'VERIFIED'
              ? 'bg-emerald-500/10 border-emerald-500/40'
              : 'bg-card/40 border-border/40 hover:border-border/70'
          }`}
        >
          <div className="flex items-center justify-between text-sm text-emerald-400 font-bold">
            <span>Step 2 Verified</span>
            <ShieldCheck className="h-4 w-4" />
          </div>
          <p className="text-2xl font-extrabold text-foreground mt-1">{counts.verified}</p>
          <p className="text-[13px] text-muted-foreground mt-0.5">Signed into Compliance Passport</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('REJECTED')}
          className={`text-left p-4 rounded-2xl border transition-all ${
            statusFilter === 'REJECTED'
              ? 'bg-rose-500/10 border-rose-500/40'
              : 'bg-card/40 border-border/40 hover:border-border/70'
          }`}
        >
          <div className="flex items-center justify-between text-sm text-rose-400 font-bold">
            <span>Admin Rejected</span>
            <XCircle className="h-4 w-4" />
          </div>
          <p className="text-2xl font-extrabold text-foreground mt-1">{counts.rejected}</p>
          <p className="text-[13px] text-muted-foreground mt-0.5">Declined with manual remarks</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('AUTO_REJECTED')}
          className={`text-left p-4 rounded-2xl border transition-all ${
            statusFilter === 'AUTO_REJECTED'
              ? 'bg-zinc-500/15 border-zinc-400/40'
              : 'bg-card/40 border-border/40 hover:border-border/70'
          }`}
        >
          <div className="flex items-center justify-between text-sm text-zinc-400 font-bold">
            <span>Step 1 Blocked</span>
            <ShieldAlert className="h-4 w-4" />
          </div>
          <p className="text-2xl font-extrabold text-foreground mt-1">{counts.autoRejected}</p>
          <p className="text-[13px] text-muted-foreground mt-0.5">Auto-rejected prior to Admin queue</p>
        </button>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between glass-card rounded-2xl p-4">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by startup, CIN, document title, or document code..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-xl bg-[#070a17]/80 border border-indigo-400/20 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[230px]">
            <GlassSelect
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'PENDING_ADMIN_REVIEW', label: 'Step 1 Passed: Pending Admin Review', status: 'pending' },
                { value: 'ALL_QUEUE', label: 'All Queue (Excl. Auto-Rejected)' },
                { value: 'VERIFIED', label: 'Step 2 Verified', status: 'verified' },
                { value: 'REJECTED', label: 'Admin Rejected', status: 'rejected' },
                { value: 'AUTO_REJECTED', label: 'Step 1 Machine Rejected (Blocked)', status: 'rejected' },
              ]}
            />
          </div>

          <div className="min-w-[145px]">
            <GlassSelect
              value={sortOrder}
              onChange={(val) => setSortOrder(val as 'newest' | 'oldest')}
              options={[
                { value: 'newest', label: 'Newest First' },
                { value: 'oldest', label: 'Oldest First' },
              ]}
            />
          </div>
        </div>
      </div>

      {/* Document Review Table */}
      <div className="glass-card rounded-3xl overflow-hidden">
        {filteredDocs.length === 0 ? (
          <div className="py-16 text-center space-y-2 px-4">
            <FileText className="h-8 w-8 text-muted-foreground/50 mx-auto" />
            <p className="text-base font-bold text-foreground">No documents match this queue filter</p>
            <p className="text-sm text-muted-foreground">
              {statusFilter === 'PENDING_ADMIN_REVIEW'
                ? 'All Step-1 verified submissions have already been reviewed by an admin.'
                : 'Try switching the status filter or clearing your search query.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border/40 text-xs font-bold uppercase tracking-wider text-muted-foreground bg-zinc-900/40">
                  <th className="py-3.5 px-4">Startup &amp; CIN</th>
                  <th className="py-3.5 px-4">Document &amp; Registry ID</th>
                  <th className="py-3.5 px-4">Two-Step Verification</th>
                  <th className="py-3.5 px-4">Step 1 Checks</th>
                  <th className="py-3.5 px-4 text-right">Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30 text-sm">
                {filteredDocs.map((doc) => {
                  const meta = parseStep1Meta(doc);
                  const extractedId = parseExtractedId(doc);
                  const isSelected = selectedDocId === doc.id;
                  const canApprove =
                    doc.status === 'PENDING_ADMIN_REVIEW' ||
                    doc.status === 'UPLOADED' ||
                    doc.status === 'PROCESSING';

                  return (
                    <tr
                      key={doc.id}
                      onClick={() => onSelectDoc(doc)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-indigo-500/10' : 'hover:bg-zinc-900/40'
                      }`}
                    >
                      <td className="py-4 px-4 align-top">
                        <p className="font-bold text-foreground">{doc.company?.name || 'Unknown Startup'}</p>
                        <p className="text-[13px] font-mono text-indigo-400 mt-0.5">
                          {doc.company?.regNumber || 'No CIN'}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Uploaded {new Date(doc.createdAt || doc.uploadedAt).toLocaleDateString()}
                        </p>
                      </td>

                      <td className="py-4 px-4 align-top">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md text-xs font-bold uppercase bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                            {doc.type}
                          </span>
                          <span className="font-semibold text-foreground truncate max-w-[180px]" title={doc.name}>
                            {doc.name}
                          </span>
                        </div>
                        <p className="text-[13px] font-mono text-muted-foreground mt-1">
                          ID: <span className="text-foreground/90">{extractedId}</span>
                        </p>
                      </td>

                      <td className="py-4 px-4 align-top">
                        <TwoStepProgressStepper status={doc.status} compact />
                      </td>

                      <td className="py-4 px-4 align-top max-w-[240px]">
                        {meta.totalChecks ? (
                          <div className="space-y-1">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border ${
                                doc.status === 'AUTO_REJECTED'
                                  ? 'bg-rose-500/15 border-rose-500/30 text-rose-400'
                                  : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                              }`}
                            >
                              {meta.checksPassed}/{meta.totalChecks} Machine Checks Passed
                            </span>
                            {meta.summary && (
                              <p className="text-xs text-muted-foreground line-clamp-2">{meta.summary}</p>
                            )}
                          </div>
                        ) : (
                          <span className="text-[13px] text-muted-foreground">
                            {doc.status === 'AUTO_REJECTED' ? 'Blocked by Step 1 validation' : 'Ready for review'}
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-4 align-top text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectDoc(doc)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[13px] font-bold bg-zinc-900 border border-border/60 text-foreground hover:border-indigo-500/50 transition-colors"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Inspect
                          </button>

                          {canApprove && (
                            <button
                              type="button"
                              disabled={processingId === doc.id}
                              onClick={() => handleQuickApprove(doc)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[13px] font-bold bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50 transition-colors"
                            >
                              {processingId === doc.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              )}
                              Approve
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
