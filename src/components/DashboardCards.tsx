'use client';

import {
  ShieldCheck,
  FileText,
  CheckCircle2,
  Clock,
  XCircle,
  AlertTriangle,
  Share2,
  ShieldAlert,
} from 'lucide-react';

interface MetricCardProps {
  title: string;
  value: string | number;
  subtext: string;
  icon: React.ComponentType<any>;
  trendColor?: string;
  highlightBorder?: boolean;
}

export function MetricCard({
  title,
  value,
  subtext,
  icon: Icon,
  trendColor = 'text-indigo-400',
  highlightBorder = false,
}: MetricCardProps) {
  return (
    <div
      className={`glass-card glass-card-interactive rounded-3xl p-5 relative overflow-hidden ${
        highlightBorder
          ? 'border-emerald-400/40 bg-emerald-500/8 shadow-[0_0_25px_rgba(16,185,129,0.12)]'
          : ''
      }`}
    >
      <div
        className={`absolute inset-x-6 top-0 h-[1.5px] bg-gradient-to-r from-transparent ${
          highlightBorder ? 'via-emerald-400/60' : 'via-indigo-400/45'
        } to-transparent`}
      />
      <div className="flex justify-between items-start gap-3">
        <div className="space-y-1 min-w-0">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            {title}
          </p>
          <p className="text-2xl font-extrabold tracking-tight text-slate-50 mt-0.5">{value}</p>
        </div>
        <div className={`p-2.5 rounded-2xl bg-[#070b18]/80 border border-indigo-400/20 shrink-0 ${trendColor}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>

      <div className="mt-3.5 flex items-center justify-between">
        <span className="text-[13px] text-slate-400">{subtext}</span>
      </div>
    </div>
  );
}

interface SummaryGridProps {
  stats: {
    passportStatus: string;
    verifiedRequiredCount: number;
    totalRequiredCount: number;
    uploadedDocs: number;
    verifiedDocs: number;
    pendingAdminReview: number;
    autoRejectedDocs: number;
    expiringDocs: number;
    pendingReqs: number;
  };
}

export default function DashboardCards({ stats }: SummaryGridProps) {
  const isVerified = stats.passportStatus === 'VERIFIED';

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      <MetricCard
        title="Compliance Passport"
        value={isVerified ? 'VERIFIED' : 'PENDING'}
        subtext={
          isVerified
            ? 'All mandatory CIN documents approved'
            : `${stats.verifiedRequiredCount} of ${stats.totalRequiredCount} Required Documents Verified`
        }
        icon={isVerified ? ShieldCheck : ShieldAlert}
        trendColor={isVerified ? 'text-emerald-400' : 'text-amber-400'}
        highlightBorder={isVerified}
      />
      <MetricCard
        title="Uploaded Credentials"
        value={stats.uploadedDocs}
        subtext="Total submissions in locker"
        icon={FileText}
        trendColor="text-blue-400"
      />
      <MetricCard
        title="Step 2 Verified"
        value={stats.verifiedDocs}
        subtext="Machine + Admin approved"
        icon={CheckCircle2}
        trendColor="text-emerald-400"
      />
      <MetricCard
        title="Awaiting Admin Review"
        value={stats.pendingAdminReview}
        subtext="Step 1 Machine Authentic"
        icon={Clock}
        trendColor="text-amber-400"
      />
      <MetricCard
        title="Machine / Admin Rejected"
        value={stats.autoRejectedDocs}
        subtext="Requires re-upload action"
        icon={XCircle}
        trendColor={stats.autoRejectedDocs > 0 ? 'text-rose-500' : 'text-zinc-500'}
      />
      <MetricCard
        title="Expiring Within 90 Days"
        value={stats.expiringDocs}
        subtext="Upcoming renewals"
        icon={AlertTriangle}
        trendColor={stats.expiringDocs > 0 ? 'text-amber-500 animate-pulse' : 'text-zinc-500'}
      />
      <MetricCard
        title="Institutional Applications"
        value={stats.pendingReqs}
        subtext="Active reviews & shares"
        icon={Share2}
        trendColor={stats.pendingReqs > 0 ? 'text-violet-400' : 'text-zinc-500'}
      />
    </div>
  );
}
