'use client';

import { useState, useMemo } from 'react';
import { StatutoryIdPill } from '@/components/ui/PortalPrimitives';
import {
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  Search,
  XCircle,
} from 'lucide-react';

interface AdminCompaniesProps {
  companies: any[];
  onActionComplete?: () => void;
}

type CompanyTab = 'VERIFIED' | 'PENDING' | 'REJECTED';

function getCompanyTab(company: any): CompanyTab {
  const status = String(company?.verificationStatus || '').toUpperCase();
  if (status === 'VERIFIED') return 'VERIFIED';
  if (status === 'REJECTED_COOLDOWN' || status === 'PERMANENTLY_REJECTED') return 'REJECTED';
  return 'PENDING';
}

function renderStatusBadge(company: any) {
  const status = String(company?.verificationStatus || 'INCOMPLETE').toUpperCase();
  const attempts = Number(company?.adminReviewAttempts || 0);

  if (status === 'VERIFIED') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 shrink-0">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Verified
      </span>
    );
  }

  if (status === 'REJECTED_COOLDOWN') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-rose-500/15 border border-rose-400/40 text-rose-300 shrink-0">
        <XCircle className="h-3.5 w-3.5" />
        {`Rejected (${attempts}/3 • 7d Cooldown)`}
      </span>
    );
  }

  if (status === 'PERMANENTLY_REJECTED') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-rose-500/20 border border-rose-500/50 text-rose-300 shrink-0">
        <XCircle className="h-3.5 w-3.5" />
        Rejected (3/3 • Permanent)
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-500/15 border border-amber-400/40 text-amber-300 shrink-0">
      <Clock className="h-3.5 w-3.5" />
      Pending
    </span>
  );
}

export default function AdminCompanies({ companies }: AdminCompaniesProps) {
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<CompanyTab>('VERIFIED');

  const counts = useMemo(() => {
    const out = { VERIFIED: 0, PENDING: 0, REJECTED: 0 };
    for (const c of companies) {
      out[getCompanyTab(c)] += 1;
    }
    return out;
  }, [companies]);

  const filteredCompanies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companies.filter((c) => {
      if (getCompanyTab(c) !== activeTab) return false;
      if (!q) return true;
      return (
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.regNumber || '').toLowerCase().includes(q)
      );
    });
  }, [companies, activeTab, search]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top 3 Filter Tabs + Search Input */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-1.5 p-1 rounded-2xl glass-card text-sm font-bold">
          {(
            [
              { id: 'VERIFIED', label: `Verified (${counts.VERIFIED})` },
              { id: 'PENDING', label: `Pending (${counts.PENDING})` },
              { id: 'REJECTED', label: `Rejected (${counts.REJECTED})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-xl transition-all cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-indigo-500/25 text-white border border-indigo-400/35 shadow-sm'
                  : 'text-slate-400 hover:text-slate-100 border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex glass-card rounded-2xl px-3.5 py-2.5 items-center gap-2.5 w-full sm:w-80 border border-indigo-400/20">
          <Search className="h-4 w-4 text-indigo-300/70 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Company Name or CIN..."
            className="bg-transparent text-sm outline-none text-slate-100 placeholder:text-slate-500 w-full"
          />
        </div>
      </div>

      {/* Minimal Startup Directory Rows (Company Name, CIN, Submitted Document Names, Status Badge) */}
      {filteredCompanies.length === 0 ? (
        <div className="glass-card rounded-3xl p-10 text-center text-sm text-slate-400">
          No startups found in this category.
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          {filteredCompanies.map((company) => {
            const docNames: string[] = Array.from(
              new Set(
                (company.documents || [])
                  .map((d: any) => String(d.name || d.type || '').trim())
                  .filter(Boolean)
              )
            );

            return (
              <div
                key={company.id}
                className="glass-card rounded-3xl p-5 flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shrink-0">
                      <Building2 className="h-4.5 w-4.5" />
                    </div>
                    <h3 className="text-base font-extrabold text-slate-50 truncate">
                      {company.name}
                    </h3>
                    <StatutoryIdPill label="CIN" value={company.regNumber || 'N/A'} />
                  </div>

                  {renderStatusBadge(company)}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {docNames.length === 0 ? (
                    <span className="text-xs text-slate-500">No documents submitted yet.</span>
                  ) : (
                    docNames.map((docName) => (
                      <span
                        key={docName}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#070b18]/80 border border-indigo-400/15 text-xs text-slate-300"
                      >
                        <FileText className="h-3 w-3 text-indigo-300/80" />
                        <span>{docName}</span>
                      </span>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
