'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AppContext';
import { useSearchParams } from 'next/navigation';
import {
  Search,
  Loader2,
  ShieldCheck,
  Building,
  History,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { toast } from 'sonner';
import { StatutoryIdPill } from '@/components/ui/PortalPrimitives';

// Admin Sub-Views
import AdminOverview from '@/components/admin/AdminOverview';
import AdminQueue from '@/components/admin/AdminQueue';
import AdminReviewModal from '@/components/admin/AdminReviewModal';
import AdminCompanies from '@/components/admin/AdminCompanies';
import AdminInstitutions from '@/components/admin/AdminInstitutions';
import AdminPassports from '@/components/admin/AdminPassports';
import AdminAuditLogs from '@/components/admin/AdminAuditLogs';
import AdminRules from '@/components/admin/AdminRules';
import AdminSettings from '@/components/admin/AdminSettings';
import AdminAIProcessing from '@/components/admin/AdminAIProcessing';

function AdminDashboardContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const activeTab = searchParams.get('tab') || 'overview';

  // Page States
  const [loading, setLoading] = useState(true);
  const [statsData, setStatsData] = useState<any>(null);
  const [documents, setDocuments] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [institutions, setInstitutions] = useState<any[]>([]);
  const [passports, setPassports] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [rules, setRules] = useState<any[]>([]);

  // Selection states
  const [selectedDoc, setSelectedDoc] = useState<any | null>(null);

  // Global search states
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any | null>(null);

  const fetchAdminData = async () => {
    try {
      setLoading(true);
      // Fetch stats
      const statsRes = await fetch('/api/admin/stats');
      if (statsRes.ok) {
        const d = await statsRes.json();
        setStatsData(d);
      }

      // Fetch documents (queue)
      const docsRes = await fetch('/api/documents');
      if (docsRes.ok) {
        const d = await docsRes.json();
        setDocuments(d.documents || []);
      }

      // Fetch companies
      const compsRes = await fetch('/api/admin/companies');
      if (compsRes.ok) {
        const d = await compsRes.json();
        setCompanies(d.companies || []);
      }

      // Fetch institutions
      const instRes = await fetch('/api/admin/institutions');
      if (instRes.ok) {
        const d = await instRes.json();
        setInstitutions(d.institutions || []);
      }

      // Fetch passports
      const passRes = await fetch('/api/admin/passports');
      if (passRes.ok) {
        const d = await passRes.json();
        setPassports(d.passports || []);
      }

      // Fetch audit logs
      const logsRes = await fetch('/api/logs');
      if (logsRes.ok) {
        const d = await logsRes.json();
        setLogs(d.logs || []);
      }

      // Fetch rules
      const rulesRes = await fetch('/api/admin/rules');
      if (rulesRes.ok) {
        const d = await rulesRes.json();
        setRules(d.rules || []);
      }
    } catch (error) {
      console.error(error);
      toast.error('Failed to load administrative console datasets');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user && user.role === 'ADMIN') {
      fetchAdminData();
    }
  }, [user]);

  // Handle global search queries
  const handleGlobalSearch = (val: string) => {
    setGlobalQuery(val);
    if (!val.trim()) {
      setSearchResults(null);
      return;
    }

    const q = val.toLowerCase();
    const matchedComps = companies.filter((c) => c.name.toLowerCase().includes(q));
    const matchedPassports = passports.filter((p) => p.passportId.toLowerCase().includes(q));
    const matchedDocs = documents.filter((d) => d.name.toLowerCase().includes(q));

    setSearchResults({
      companies: matchedComps.slice(0, 3),
      passports: matchedPassports.slice(0, 3),
      documents: matchedDocs.slice(0, 3),
    });
  };

  const getBreadcrumbTitle = () => {
    return 'System Overview';
  };

  const renderActiveView = () => {
    if (!statsData) return null;
    switch (activeTab) {
      case 'overview':
        return <AdminOverview stats={statsData.stats} charts={statsData.charts} />;
      case 'queue':
        return (
          <AdminQueue
            documents={documents}
            onActionComplete={fetchAdminData}
            onSelectDoc={setSelectedDoc}
            selectedDocId={selectedDoc?.id}
          />
        );
      case 'companies':
        return <AdminCompanies companies={companies} onActionComplete={fetchAdminData} />;
      case 'institutions':
        return <AdminInstitutions institutions={institutions} onActionComplete={fetchAdminData} />;
      case 'ai':
        return (
          <AdminAIProcessing
            documents={documents}
            onActionComplete={fetchAdminData}
            onSelectDoc={setSelectedDoc}
          />
        );
      case 'passports':
        return <AdminPassports passports={passports} onActionComplete={fetchAdminData} />;
      case 'logs':
        return <AdminAuditLogs logs={logs} />;
      case 'rules':
        return <AdminRules rules={rules} onActionComplete={fetchAdminData} />;
      case 'settings':
        return <AdminSettings />;
      default:
        return <AdminOverview stats={statsData.stats} charts={statsData.charts} />;
    }
  };

  if (loading && !statsData) {
    return (
      <main className="flex-1 p-8 space-y-6 animate-pulse radial-glow">
        <div className="h-9 bg-border/40 w-1/4 rounded-xl" />
        <div className="h-40 bg-border/40 rounded-3xl" />
        <div className="h-64 bg-border/40 rounded-3xl" />
      </main>
    );
  }

  const unreadAlertsCount = documents.filter((d) => d.status === 'PENDING_ADMIN_REVIEW').length;

  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
      {/* Top Navigation */}
      <header className="h-14 border-b border-indigo-400/15 flex items-center justify-between px-6 bg-[#0a0f1f]/75 backdrop-blur-xl z-20 shrink-0">
        {/* Breadcrumbs */}
        <div className="flex items-center space-x-2 text-sm font-semibold text-slate-400">
          <span>Administration</span>
          <span className="text-indigo-400/50">/</span>
          <span className="text-slate-100 font-bold">{getBreadcrumbTitle()}</span>
        </div>

        {/* Global Search Bar */}
        <div className="flex items-center space-x-4 relative">
          <div className="hidden md:flex bg-[#070b18]/80 border border-indigo-400/20 focus-within:border-indigo-400/50 rounded-xl px-3 py-1.5 items-center gap-2 w-64 transition-colors">
            <Search className="h-3.5 w-3.5 text-indigo-300/60" />
            <input
              type="text"
              value={globalQuery}
              onChange={(e) => handleGlobalSearch(e.target.value)}
              placeholder="Search startups, passports..."
              className="bg-transparent text-sm outline-none text-slate-100 w-full"
            />
          </div>

          {/* Search Result Overlay */}
          {searchResults && (
            <div className="absolute top-12 right-12 w-80 bg-[#090e1f]/95 backdrop-blur-xl border border-indigo-400/25 shadow-2xl rounded-2xl p-4 z-45 space-y-3">
              <div className="flex justify-between items-center pb-2 border-b border-border/30">
                <span className="text-xs text-zinc-500 uppercase font-bold">Search results</span>
                <button onClick={() => setSearchResults(null)} className="text-xs text-muted-foreground">Clear</button>
              </div>

              {/* Companies */}
              {searchResults.companies.length > 0 && (
                <div className="space-y-1">
                  <span className="text-xs text-primary uppercase font-bold">Startups</span>
                  {searchResults.companies.map((c: any) => (
                    <div
                      key={c.id}
                      onClick={() => {
                        setSearchResults(null);
                        setGlobalQuery('');
                        window.location.href = `/admin/verify?companyId=${c.id}`;
                      }}
                      className="text-xs text-foreground p-1 hover:bg-neutral-800/50 rounded cursor-pointer truncate"
                    >
                      {c.name}
                    </div>
                  ))}
                </div>
              )}

              {/* Passports */}
              {searchResults.passports.length > 0 && (
                <div className="space-y-1 pt-1.5 border-t border-border/10">
                  <span className="text-xs text-primary uppercase font-bold">Compliance Passports</span>
                  {searchResults.passports.map((p: any) => (
                    <div
                      key={p.id}
                      onClick={() => {
                        setSearchResults(null);
                        setGlobalQuery('');
                        window.location.href = `/admin/passports`;
                      }}
                      className="text-xs font-mono text-foreground p-1 hover:bg-neutral-800/50 rounded cursor-pointer truncate"
                    >
                      {p.passportId}
                    </div>
                  ))}
                </div>
              )}

              {/* Documents */}
              {searchResults.documents.length > 0 && (
                <div className="space-y-1 pt-1.5 border-t border-border/10">
                  <span className="text-xs text-primary uppercase font-bold">Uploaded Documents</span>
                  {searchResults.documents.map((d: any) => (
                    <div
                      key={d.id}
                      onClick={() => {
                        setSearchResults(null);
                        setGlobalQuery('');
                        setSelectedDoc(d);
                      }}
                      className="text-xs text-foreground p-1 hover:bg-neutral-800/50 rounded cursor-pointer truncate"
                    >
                      {d.name}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Profile Details */}
          <div className="flex items-center space-x-2 border-l border-indigo-400/15 pl-3.5">
            <div className="h-7 w-7 rounded-lg bg-indigo-500/20 border border-indigo-400/35 flex items-center justify-center text-indigo-300 font-bold text-sm uppercase">
              {user?.name?.slice(0, 2) || 'AD'}
            </div>
            <div className="hidden lg:block text-left text-xs">
              <span className="font-bold text-slate-100 block leading-tight">{user?.name}</span>
              <span className="text-slate-400 font-semibold uppercase leading-none">{user?.role}</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-6 md:p-8 relative radial-glow">
        <div className="max-w-7xl mx-auto space-y-6 pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-2 space-y-6">
              {renderActiveView()}
            </div>

            {/* Right Panel: Selected Document Modal OR Live Step 2 Queue & Recent Activity */}
            <div className="lg:col-span-1 space-y-5">
              {selectedDoc ? (
                <AdminReviewModal
                  document={selectedDoc}
                  onClose={() => setSelectedDoc(null)}
                  onActionComplete={fetchAdminData}
                />
              ) : (() => {
                const pendingByCompany = companies
                  .map((c) => {
                    const pendingCount = (c.documents || []).filter(
                      (d: any) =>
                        d.status === 'PENDING_ADMIN_REVIEW' ||
                        d.status === 'UPLOADED' ||
                        d.status === 'PROCESSING'
                    ).length;
                    return { company: c, pendingCount };
                  })
                  .filter((item) => item.pendingCount > 0)
                  .slice(0, 5);

                return (
                  <div className="glass-card rounded-3xl p-5 space-y-5">
                    <div className="flex items-center justify-between pb-3 border-b border-indigo-400/15">
                      <div className="space-y-0.5">
                        <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                          <Clock className="h-4 w-4 text-amber-300" />
                          <span>Recent Step 2 Queue &amp; Activity</span>
                        </h3>
                        <p className="text-[13px] text-slate-400">
                          Startups awaiting visual inspection ({unreadAlertsCount} pending)
                        </p>
                      </div>
                      <Link
                        href="/admin/verify"
                        className="text-[13px] font-bold text-indigo-300 hover:underline inline-flex items-center shrink-0"
                      >
                        Queue <ArrowRight className="h-3 w-3 ml-0.5" />
                      </Link>
                    </div>

                    {pendingByCompany.length === 0 ? (
                      <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/8 p-4 text-center space-y-1.5">
                        <ShieldCheck className="h-6 w-6 text-emerald-300 mx-auto" />
                        <p className="text-sm font-bold text-emerald-200">Step 2 Queue Clear</p>
                        <p className="text-[13px] text-slate-400">
                          All authentic filings have been inspected.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {pendingByCompany.map(({ company, pendingCount }) => (
                          <div
                            key={company.id}
                            className="rounded-2xl bg-[#070b18]/75 border border-amber-400/25 hover:border-amber-400/50 p-3.5 transition-colors space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 space-y-1">
                                <p className="text-sm font-bold text-slate-100 flex items-center gap-1.5 truncate">
                                  <Building className="h-3.5 w-3.5 text-indigo-300 shrink-0" />
                                  <span className="truncate">{company.name}</span>
                                </p>
                                <StatutoryIdPill value={company.regNumber || 'N/A'} />
                              </div>
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 text-xs font-extrabold shrink-0">
                                {pendingCount} Pending
                              </span>
                            </div>

                            <div className="flex items-center justify-between pt-1">
                              <span className="text-xs text-slate-400 truncate">
                                {company.industry || 'Corporate'}
                              </span>
                              <Link
                                href={`/admin/verify?companyId=${company.id}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/35 text-indigo-200 text-[13px] font-bold transition-colors"
                              >
                                <span>Inspect</span>
                                <ArrowRight className="h-3 w-3" />
                              </Link>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="space-y-2.5 pt-2 border-t border-indigo-400/15">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                          <History className="h-3.5 w-3.5 text-indigo-300" />
                          Recent Platform Activity
                        </span>
                        <Link href="/admin/logs" className="text-xs font-bold text-indigo-300 hover:underline">
                          All Logs
                        </Link>
                      </div>

                      {logs.length === 0 ? (
                        <p className="text-[13px] text-slate-400">No recent platform events logged.</p>
                      ) : (
                        <div className="space-y-2">
                          {logs.slice(0, 4).map((log) => (
                            <div
                              key={log.id}
                              className="rounded-xl bg-[#070b18]/65 border border-indigo-400/10 p-2.5 space-y-0.5"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-indigo-300 uppercase">
                                  {log.action}
                                </span>
                                <span className="text-slate-400 font-mono">
                                  {new Date(log.createdAt).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              </div>
                              <p className="text-[13px] text-slate-300 truncate" title={log.details}>
                                {log.details}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-background">
          <Loader2 className="h-8 w-8 text-primary animate-spin" />
        </div>
      }
    >
      <AdminDashboardContent />
    </Suspense>
  );
}
