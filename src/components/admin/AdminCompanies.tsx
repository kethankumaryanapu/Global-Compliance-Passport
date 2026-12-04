'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import VerifiedPassportBadge from '@/components/VerifiedPassportBadge';
import { StatutoryIdPill } from '@/components/ui/PortalPrimitives';
import {
  Building,
  MapPin,
  Sliders,
  Trash2,
  X,
  Check,
  Lock,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { parseCIN } from '@/lib/cinParser';

interface AdminCompaniesProps {
  companies: any[];
  onActionComplete: () => void;
}

type CompanyFilter = 'ALL' | 'VERIFIED' | 'PENDING_REVIEW' | 'ACTION_REQUIRED';

export default function AdminCompanies({ companies, onActionComplete }: AdminCompaniesProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<CompanyFilter>('ALL');
  const [selectedComp, setSelectedComp] = useState<any | null>(null);

  const classifyCompany = (c: any): Exclude<CompanyFilter, 'ALL'> => {
    const docs = c.documents || [];
    const hasPending = docs.some(
      (d: any) =>
        d.status === 'PENDING_ADMIN_REVIEW' ||
        d.status === 'UPLOADED' ||
        d.status === 'PROCESSING'
    );
    const hasRejected = docs.some(
      (d: any) => d.status === 'AUTO_REJECTED' || d.status === 'REJECTED'
    );
    if (c.passport?.status === 'VERIFIED') return 'VERIFIED';
    if (c.passport?.status === 'REVOKED' || hasRejected) return 'ACTION_REQUIRED';
    if (hasPending) return 'PENDING_REVIEW';
    return 'ACTION_REQUIRED';
  };

  const counts = useMemo(() => {
    const out = { ALL: companies.length, VERIFIED: 0, PENDING_REVIEW: 0, ACTION_REQUIRED: 0 };
    for (const c of companies) {
      out[classifyCompany(c)] += 1;
    }
    return out;
  }, [companies]);

  const filteredCompanies = companies.filter((c) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.regNumber.toLowerCase().includes(q) ||
      (c.industry || '').toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (statusFilter !== 'ALL' && classifyCompany(c) !== statusFilter) return false;
    return true;
  });

  const handleStatusToggle = async (companyId: string, currentStatus: string) => {
    const action = currentStatus === 'VERIFIED' ? 'SUSPEND' : 'ACTIVATE';
    try {
      const res = await fetch('/api/admin/companies', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId, action }),
      });

      if (res.ok) {
        toast.success(`Company status successfully updated to: ${action}ED`);
        window.dispatchEvent(new Event('gcp-admin-data-updated'));
        if (selectedComp?.id === companyId) {
          setSelectedComp((prev: any) => ({
            ...prev,
            passport: {
              ...prev.passport,
              status: action === 'SUSPEND' ? 'REVOKED' : 'VERIFIED',
            },
          }));
        }
        onActionComplete();
      } else {
        const err = await res.json();
        throw new Error(err.message || 'Toggle status failed');
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to update company status');
    }
  };

  const handleDelete = async (id: string) => {
    if (
      !confirm(
        'WARNING: Deleting this company will permanently remove the startup profile, verified credentials, and corporate user logins from the registry. Proceed?'
      )
    ) {
      return;
    }

    try {
      const res = await fetch(`/api/admin/companies?id=${id}`, {
        method: 'DELETE',
      });

      if (res.ok) {
        toast.success('Company deleted successfully');
        window.dispatchEvent(new Event('gcp-admin-data-updated'));
        setSelectedComp(null);
        onActionComplete();
      } else {
        const err = await res.json();
        throw new Error(err.message || 'Deletion failed');
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete company');
    }
  };

  const getIndustryLabel = (company: any) => {
    if (company?.industry) return company.industry;
    return parseCIN(company?.regNumber || '').industrySector;
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Search & Status Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex glass-card rounded-2xl px-3 py-2 items-center gap-2 w-full sm:w-80">
          <Building className="h-4 w-4 text-indigo-300/70 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search startups by name, CIN, or sector..."
            className="bg-transparent text-sm outline-none text-slate-100 w-full"
          />
        </div>

        <div className="flex flex-wrap gap-1.5 p-1 rounded-2xl glass-card text-sm font-bold">
          {(
            [
              { id: 'ALL', label: `All (${counts.ALL})` },
              { id: 'VERIFIED', label: `Verified (${counts.VERIFIED})` },
              { id: 'PENDING_REVIEW', label: `Pending Review (${counts.PENDING_REVIEW})` },
              { id: 'ACTION_REQUIRED', label: `Action Required (${counts.ACTION_REQUIRED})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl transition-all ${
                statusFilter === tab.id
                  ? 'bg-indigo-500/25 text-white border border-indigo-400/35 shadow-sm'
                  : 'text-slate-400 hover:text-slate-100 border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Startups Grid */}
        <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredCompanies.length === 0 ? (
            <p className="col-span-2 text-center text-sm text-slate-400 py-10">
              No startups matched the search or status filters.
            </p>
          ) : (
            filteredCompanies.map((c) => {
              const industry = getIndustryLabel(c);
              const isTrusted = c.passport?.status === 'VERIFIED';
              const pendingDocsCount = (c.documents || []).filter(
                (d: any) => d.status === 'PENDING_ADMIN_REVIEW'
              ).length;

              return (
                <div
                  key={c.id}
                  onClick={() => setSelectedComp(c)}
                  className={`glass-card glass-card-interactive rounded-3xl p-5 space-y-4 cursor-pointer ${
                    selectedComp?.id === c.id
                      ? 'border-indigo-400 shadow-[0_0_24px_rgba(99,102,241,0.18)]'
                      : isTrusted
                      ? 'border-emerald-400/35'
                      : ''
                  }`}
                >
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h4
                          className="text-base font-bold text-slate-100 truncate max-w-[180px]"
                          title={c.name}
                        >
                          {c.name}
                        </h4>
                        {isTrusted && <VerifiedPassportBadge variant="compact" status="VERIFIED" />}
                      </div>
                      <StatutoryIdPill value={c.regNumber} className="px-2 py-0.5 text-xs" />
                      <span className="inline-block text-xs bg-[#070b18]/80 border border-indigo-400/15 px-2 py-0.5 rounded-lg text-slate-300 font-bold uppercase tracking-wider">
                        {industry}
                      </span>
                    </div>

                    {!isTrusted &&
                      (c.passport?.status === 'REVOKED' ? (
                        <span className="bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-bold px-2 py-0.5 rounded-full shrink-0">
                          REVOKED
                        </span>
                      ) : pendingDocsCount > 0 ? (
                        <span className="bg-amber-500/15 border border-amber-400/40 text-amber-300 text-xs font-bold px-2 py-0.5 rounded-full shrink-0">
                          {pendingDocsCount} PENDING
                        </span>
                      ) : (
                        <span className="bg-zinc-800 border border-border text-zinc-400 text-xs font-bold px-2 py-0.5 rounded-full shrink-0">
                          ACTION REQ
                        </span>
                      ))}
                  </div>

                  <div className="flex justify-between items-center text-sm border-t border-border/20 pt-3">
                    <span className="text-zinc-500 font-medium">Passport verification:</span>
                    <span className="font-extrabold text-indigo-400">
                      {c.passport?.verifiedCount ?? 0} / {c.passport?.requiredCount ?? 0} Docs
                    </span>
                  </div>

                  <div className="flex justify-between items-center text-xs text-muted-foreground pt-1 gap-2">
                    <span>Documents: {c.documents?.length || 0} uploaded</span>
                    <Link
                      href={`/admin/verify?companyId=${c.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-primary/15 border border-primary/30 text-primary hover:bg-primary/25 font-bold transition-colors"
                    >
                      <ShieldCheck className="h-3 w-3" />
                      <span>Review Documents</span>
                    </Link>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Company profile overlay */}
        {selectedComp ? (
          <div className="bg-card/40 border border-border/40 rounded-3xl p-6 space-y-5 lg:col-span-1 animate-in fade-in slide-in-from-right-2 duration-300">
            <div className="flex justify-between items-center pb-2 border-b border-border/40 gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3 className="text-base font-bold text-foreground truncate">
                    {selectedComp.name}
                  </h3>
                  <VerifiedPassportBadge
                    status={selectedComp.passport?.status}
                    variant="compact"
                  />
                </div>
                <p className="text-xs text-muted-foreground">Company Verification Profile</p>
              </div>
              <button
                onClick={() => setSelectedComp(null)}
                className="text-sm text-muted-foreground hover:text-foreground shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="space-y-1">
                <span className="text-xs text-zinc-500 uppercase font-semibold">
                  Corporate Email
                </span>
                <p className="font-medium text-foreground">{selectedComp.user?.email || 'N/A'}</p>
              </div>

              <div className="space-y-1">
                <span className="text-xs text-zinc-500 uppercase font-semibold">
                  Registration Number (CIN)
                </span>
                <p className="font-mono font-semibold text-foreground">{selectedComp.regNumber}</p>
              </div>

              {selectedComp.address && (
                <div className="space-y-1">
                  <span className="text-xs text-zinc-500 uppercase font-semibold">
                    Registered Address
                  </span>
                  <p className="text-muted-foreground text-[13px] leading-relaxed flex items-start">
                    <MapPin className="h-3.5 w-3.5 mr-1 text-zinc-500 shrink-0 mt-0.5" />
                    {selectedComp.address}
                  </p>
                </div>
              )}

              <Link
                href={`/admin/verify?companyId=${selectedComp.id}`}
                className="w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-sm font-bold shadow-sm transition-all"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Review Documents in Workspace</span>
                <ExternalLink className="h-3 w-3" />
              </Link>

              {/* Document checklists */}
              <div className="space-y-2 border-t border-border/40 pt-3">
                <span className="text-xs text-zinc-500 uppercase font-semibold">
                  Filing Credentials
                </span>
                {!selectedComp.documents || selectedComp.documents.length === 0 ? (
                  <p className="text-muted-foreground italic text-[13px]">No documents uploaded.</p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {selectedComp.documents.map((doc: any) => (
                      <div
                        key={doc.id}
                        className="flex justify-between items-center bg-zinc-950/40 p-2.5 rounded-xl border border-border/30"
                      >
                        <span
                          className="font-semibold text-xs text-foreground truncate max-w-[130px]"
                          title={doc.name}
                        >
                          {doc.name}
                        </span>
                        <div className="flex items-center space-x-1.5">
                          <span className="text-[8px] font-bold text-primary uppercase">
                            {doc.type}
                          </span>
                          <span
                            className={`text-[8px] font-bold uppercase ${
                              doc.status === 'VERIFIED'
                                ? 'text-emerald-400'
                                : doc.status === 'REJECTED' || doc.status === 'AUTO_REJECTED'
                                ? 'text-rose-400'
                                : 'text-amber-500'
                            }`}
                          >
                            {doc.status.toLowerCase()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Status toggles & Revoke Actions */}
              <div className="space-y-3.5 border-t border-border/40 pt-4">
                <span className="text-xs text-zinc-500 uppercase font-semibold">
                  Administrative Actions
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() =>
                      handleStatusToggle(
                        selectedComp.id,
                        selectedComp.passport?.status || 'PENDING_VERIFICATION'
                      )
                    }
                    className={`flex-1 inline-flex items-center justify-center h-9 text-xs font-bold rounded-xl transition-all border ${
                      selectedComp.passport?.status === 'VERIFIED'
                        ? 'border-rose-500/20 text-rose-400 bg-rose-500/5 hover:bg-rose-500/10'
                        : 'border-emerald-500/20 text-emerald-400 bg-emerald-500/5 hover:bg-emerald-500/10'
                    }`}
                  >
                    {selectedComp.passport?.status === 'VERIFIED' ? (
                      <>
                        <Lock className="h-3 w-3 mr-1" /> Suspend Passport
                      </>
                    ) : (
                      <>
                        <Check className="h-3 w-3 mr-1" /> Activate Passport
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => handleDelete(selectedComp.id)}
                    className="inline-flex items-center justify-center px-3 h-9 text-xs font-bold text-rose-500 bg-rose-500/5 hover:bg-rose-500/10 border border-rose-500/20 rounded-xl transition-all"
                    title="Delete registry"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-card/20 border border-dashed border-border/60 rounded-3xl p-8 text-center space-y-3 text-sm text-muted-foreground">
            <Sliders className="h-8 w-8 mx-auto text-muted-foreground/30" />
            <p>
              Select a startup from the list to inspect filings or jump straight into Step 2 document review
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
