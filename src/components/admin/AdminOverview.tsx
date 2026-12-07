'use client';

import Link from 'next/link';
import { ShieldCheck, Landmark, Clock, AlertTriangle, Activity, ArrowUpRight } from 'lucide-react';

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
  charts?: {
    docTypeDistribution: any[];
    monthlyRegistrations: any[];
    dailyUploads: any[];
  };
}

export default function AdminOverview({ stats }: AdminOverviewProps) {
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
      href: '/admin/startups',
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
      href: '/admin/startups',
    },
  ];

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* KPI Cards Grid (full width left-to-right) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link
              key={kpi.title}
              href={kpi.href}
              className="group glass-card glass-card-interactive rounded-3xl p-6 sm:p-7 relative overflow-hidden hover:-translate-y-0.5 flex flex-col justify-between min-h-[168px]"
            >
              <div
                className={`absolute inset-x-6 top-0 h-[1.5px] bg-gradient-to-r from-transparent ${kpi.glow} to-transparent`}
              />
              <div className="flex justify-between items-start gap-4">
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    {kpi.title}
                  </span>
                  <p className="text-4xl font-extrabold text-slate-50 tracking-tight">{kpi.value}</p>
                </div>
                <div className={`p-3.5 rounded-2xl bg-[#070b18]/80 border border-indigo-400/20 shrink-0 ${kpi.color}`}>
                  <Icon className="h-6 w-6" />
                </div>
              </div>
              <div className="flex items-center justify-between mt-4 pt-3 border-t border-indigo-400/10">
                <p className="text-sm text-slate-400">{kpi.subtext}</p>
                <span className="inline-flex items-center text-xs font-bold text-indigo-300 opacity-80 group-hover:opacity-100 transition-opacity shrink-0">
                  Open
                  <ArrowUpRight className="h-3.5 w-3.5 ml-0.5" />
                </span>
              </div>
            </Link>
          );
        })}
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
