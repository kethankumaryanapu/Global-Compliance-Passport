'use client';

import Link from 'next/link';
import { ShieldCheck, Landmark, Clock, AlertTriangle, Sparkles, Activity, ArrowUpRight } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from 'recharts';

interface AdminOverviewProps {
  stats: {
    totalCompanies: number;
    verifiedCompanies: number;
    pendingVerification: number;
    pendingStartupsCount?: number;
    rejectedDocuments: number;
    totalInstitutions: number;
    passportsIssued: number;
    uploadedToday: number;
    expiringSoon: number;
  };
  charts: {
    docTypeDistribution: any[];
    monthlyRegistrations: any[];
    dailyUploads: any[];
  };
}

export default function AdminOverview({ stats, charts }: AdminOverviewProps) {
  const kpis = [
    {
      title: 'Registered Startups',
      value: stats.totalCompanies,
      subtext: 'Total companies onboarding',
      icon: ShieldCheck,
      color: 'text-indigo-300',
      glow: 'via-indigo-400/70',
      href: '/admin/startups',
    },
    {
      title: 'Passports Issued',
      value: stats.passportsIssued,
      subtext: 'Verified active credentials',
      icon: FileCheckIndicator,
      color: 'text-emerald-300',
      glow: 'via-emerald-400/70',
      href: '/admin/passports',
    },
    {
      title: 'Pending Review',
      value: stats.pendingVerification,
      subtext:
        typeof stats.pendingStartupsCount === 'number' && stats.pendingStartupsCount > 0
          ? `${stats.pendingStartupsCount} startup(s) awaiting Step 2`
          : 'Document verifications queue',
      icon: Clock,
      color: 'text-amber-300',
      glow: 'via-amber-400/70',
      href: '/admin/verify',
    },
    {
      title: 'Expiring Soon',
      value: stats.expiringSoon,
      subtext: 'Renewals within 90 days',
      icon: AlertTriangle,
      color: stats.expiringSoon > 0 ? 'text-rose-400 animate-pulse' : 'text-slate-400',
      glow: stats.expiringSoon > 0 ? 'via-rose-400/70' : 'via-indigo-400/40',
      href: '/admin/verify',
    },
    {
      title: 'Partner Institutions',
      value: stats.totalInstitutions,
      subtext: 'Banks, VCs and Gateways',
      icon: Landmark,
      color: 'text-purple-300',
      glow: 'via-purple-400/70',
      href: '/admin/dashboard?tab=institutions',
    },
    {
      title: 'Verification Rate',
      value: `${stats.verifiedCompanies}/${stats.totalCompanies}`,
      subtext: 'Verified Compliance Passports',
      icon: Activity,
      color: 'text-sky-300',
      glow: 'via-sky-400/70',
      href: '/admin/passports',
    },
  ];

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* Upper badge */}
      <div className="bg-indigo-500/10 border border-indigo-400/25 px-4 py-2.5 rounded-2xl flex items-center space-x-3 w-fit text-sm font-semibold text-indigo-200">
        <Sparkles className="h-4 w-4 text-indigo-300" />
        <span>TCA Authority Console Online — Auditing Reusable Corporate Passports</span>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link
              key={kpi.title}
              href={kpi.href}
              className="group glass-card glass-card-interactive rounded-3xl p-6 relative overflow-hidden hover:-translate-y-0.5 block"
            >
              <div
                className={`absolute inset-x-6 top-0 h-[1.5px] bg-gradient-to-r from-transparent ${kpi.glow} to-transparent`}
              />
              <div className="flex justify-between items-start">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    {kpi.title}
                  </span>
                  <p className="text-3xl font-extrabold text-slate-50 tracking-tight">{kpi.value}</p>
                </div>
                <div className={`p-3 rounded-2xl bg-[#070b18]/80 border border-indigo-400/20 ${kpi.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </div>
              <div className="flex items-center justify-between mt-3">
                <p className="text-sm text-slate-400">{kpi.subtext}</p>
                <span className="inline-flex items-center text-xs font-bold text-indigo-300 opacity-75 group-hover:opacity-100 transition-opacity">
                  Open
                  <ArrowUpRight className="h-3 w-3 ml-0.5" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Charts section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Registration Chart */}
        <div className="glass-card rounded-3xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-bold text-foreground">Startup Growth</h3>
            <p className="text-xs text-muted-foreground">Monthly onboarding index</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.monthlyRegistrations} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                <defs>
                  <linearGradient id="regGlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.15} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="month" stroke="#71717a" fontSize={10} tickLine={false} />
                <YAxis stroke="#71717a" fontSize={10} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgba(24, 24, 27, 0.95)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '8px',
                    fontSize: '11px',
                  }}
                />
                <Area type="monotone" dataKey="companies" stroke="#6366f1" strokeWidth={2} fill="url(#regGlow)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Uploads Chart */}
        <div className="glass-card rounded-3xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-bold text-foreground">Document Activity</h3>
            <p className="text-xs text-muted-foreground">Daily upload logs</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.dailyUploads} barSize={20}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="day" stroke="#71717a" fontSize={10} tickLine={false} />
                <YAxis stroke="#71717a" fontSize={10} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgba(24, 24, 27, 0.95)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '8px',
                    fontSize: '11px',
                  }}
                />
                <Bar dataKey="uploads" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

// Temporary icon definition to prevent circular reference or compile error
function FileCheckIndicator(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
      <polyline points="14 2 14 8 20 8" />
      <path d="m9 15 2 2 4-4" />
    </svg>
  );
}
