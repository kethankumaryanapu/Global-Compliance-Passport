'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AppContext';
import DashboardCards from '@/components/DashboardCards';
import CINDecoderPreview from '@/components/CINDecoderPreview';
import VerifiedPassportBadge from '@/components/VerifiedPassportBadge';
import { StatutoryIdPill } from '@/components/ui/PortalPrimitives';
import {
  FileText,
  ArrowRight,
  ExternalLink,
  Shield,
  CheckCircle,
  History,
  XCircle,
  Building2,
  Upload,
  ShieldCheck,
  Award,
} from 'lucide-react';
import Link from 'next/link';
import {
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';

interface StartupDashboardData {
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
  regNumber: string;
  recentRequests: any[];
  recentLogs: any[];
}

export default function StartupDashboard() {
  const { user } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<StartupDashboardData>({
    stats: {
      passportStatus: 'PENDING_VERIFICATION',
      verifiedRequiredCount: 0,
      totalRequiredCount: 0,
      uploadedDocs: 0,
      verifiedDocs: 0,
      pendingAdminReview: 0,
      autoRejectedDocs: 0,
      expiringDocs: 0,
      pendingReqs: 0,
    },
    regNumber: '',
    recentRequests: [],
    recentLogs: [],
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  const loadDashboardData = async () => {
    try {
      setLoading(true);
      const [docsRes, reqsRes, logsRes, passportRes] = await Promise.all([
        fetch('/api/documents'),
        fetch('/api/requests'),
        fetch('/api/logs'),
        fetch('/api/passport'),
      ]);

      const [docsData, reqsData, logsData, passportData] = await Promise.all([
        docsRes.json(),
        reqsRes.json(),
        logsRes.json(),
        passportRes.json(),
      ]);

      const documents = docsData.documents || [];
      const requests = reqsData.requests || [];
      const logs = logsData.logs || [];
      const passport = passportData.passport;
      const passportStatus = passport?.status || 'PENDING_VERIFICATION';
      const verifiedRequiredCount =
        passport?.verifiedCount ?? docsData.passportSummary?.verifiedCount ?? 0;
      const totalRequiredCount =
        passport?.requiredCount ?? docsData.passportSummary?.requiredCount ?? docsData.requiredDocuments?.length ?? 0;

      const uploadedDocs = documents.length;
      const verifiedDocs = documents.filter(
        (d: any) => d.status === 'VERIFIED' || d.status === 'Verified'
      ).length;
      const pendingAdminReview = documents.filter(
        (d: any) => d.status === 'PENDING_ADMIN_REVIEW' || d.status === 'PROCESSING' || d.status === 'UPLOADED'
      ).length;
      const autoRejectedDocs = documents.filter(
        (d: any) => d.status === 'AUTO_REJECTED' || d.status === 'REJECTED' || d.status === 'Verification Failed' || d.status === 'FAILED'
      ).length;
      const pendingReqs = requests.filter((r: any) => r.status === 'PENDING' || r.status === 'SUBMITTED').length;

      const now = new Date();
      const ninetyDaysFromNow = new Date();
      ninetyDaysFromNow.setDate(now.getDate() + 90);

      const expiringDocs = documents.filter((d: any) => {
        if (!d.expiryDate) return false;
        const exp = new Date(d.expiryDate);
        return exp > now && exp <= ninetyDaysFromNow;
      });

      setData({
        stats: {
          passportStatus,
          verifiedRequiredCount,
          totalRequiredCount,
          uploadedDocs,
          verifiedDocs,
          pendingAdminReview,
          autoRejectedDocs,
          expiringDocs: expiringDocs.length,
          pendingReqs,
        },
        regNumber: passport?.regNumber || user?.regNumber || '',
        recentRequests: requests.slice(0, 3),
        recentLogs: logs.slice(0, 4),
      });
    } catch (error) {
      console.error('Failed to load dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.companyId) {
      loadDashboardData();
    }
  }, [user]);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-10 bg-border/40 w-1/4 rounded-xl" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="h-28 bg-border/40 rounded-3xl" />
          <div className="h-28 bg-border/40 rounded-3xl" />
          <div className="h-28 bg-border/40 rounded-3xl" />
          <div className="h-28 bg-border/40 rounded-3xl" />
        </div>
      </div>
    );
  }

  const isPassportVerified = data.stats.passportStatus === 'VERIFIED';

  const documentBreakdown = [
    { name: 'Step 2 Verified', count: data.stats.verifiedDocs, color: '#10b981' },
    { name: 'Awaiting Admin', count: data.stats.pendingAdminReview, color: '#f59e0b' },
    { name: 'Rejected', count: data.stats.autoRejectedDocs, color: '#ef4444' },
  ];

  return (
    <div className="space-y-8">
      {/* Upper header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-50">
              Welcome back, <span className="text-indigo-300">{user?.companyName}</span>
            </h1>
            {isPassportVerified ? (
              <VerifiedPassportBadge status="VERIFIED" variant="banner" />
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/12 border border-amber-400/35 text-amber-300 text-sm font-bold">
                <Shield className="h-4 w-4" />
                {data.stats.verifiedRequiredCount} of {data.stats.totalRequiredCount} Required Documents Verified
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatutoryIdPill
              label="CIN"
              value={data.regNumber || user?.companyId?.slice(0, 8) || 'N/A'}
            />
          </div>
        </div>

        <Link
          href="/startup/passport"
          className="inline-flex items-center px-4 py-2.5 text-sm font-bold text-indigo-200 border border-indigo-400/30 bg-indigo-500/10 hover:bg-indigo-500/20 rounded-xl transition-all"
        >
          View Compliance Passport
          <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
        </Link>
      </div>

      {/* 4-Step Onboarding Progress Strip */}
      {(() => {
        const hasCin = Boolean(data.regNumber);
        const step1Passed = data.stats.uploadedDocs > 0 && (data.stats.verifiedDocs > 0 || data.stats.pendingAdminReview > 0);
        const step2Passed = data.stats.verifiedRequiredCount > 0 && data.stats.verifiedRequiredCount >= data.stats.totalRequiredCount;
        const steps = [
          {
            num: '01',
            title: 'CIN Profile',
            desc: hasCin ? 'Entity & sector mapped' : 'Register 21-char CIN',
            done: hasCin,
            active: !hasCin,
            href: '/startup/profile',
            cta: 'Profile',
            icon: Building2,
          },
          {
            num: '02',
            title: 'Step 1 Machine Check',
            desc:
              data.stats.uploadedDocs > 0
                ? `${data.stats.uploadedDocs} filing(s) screened`
                : 'Upload COI, PAN, GST',
            done: step1Passed,
            active: hasCin && !step1Passed,
            href: '/startup/documents',
            cta: 'Upload Docs',
            icon: Upload,
          },
          {
            num: '03',
            title: 'Step 2 Admin Review',
            desc:
              data.stats.pendingAdminReview > 0
                ? `${data.stats.pendingAdminReview} awaiting TCA`
                : `${data.stats.verifiedDocs} verified`,
            done: step2Passed,
            active: step1Passed && !step2Passed,
            href: '/startup/verification',
            cta: 'Track Queue',
            icon: ShieldCheck,
          },
          {
            num: '04',
            title: 'Verified Compliance Passport',
            desc: isPassportVerified ? 'Active W3C Credential' : 'Unlocks at 100% verified',
            done: isPassportVerified,
            active: step2Passed && !isPassportVerified,
            href: '/startup/passport',
            cta: isPassportVerified ? 'Open Passport' : 'Preview',
            icon: Award,
          },
        ];
        return (
          <div className="glass-card rounded-3xl p-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {steps.map((st) => {
                const Icon = st.icon;
                return (
                  <Link
                    key={st.num}
                    href={st.href}
                    className={`group rounded-2xl p-3.5 border transition-all flex flex-col justify-between gap-2.5 ${
                      st.done
                        ? 'bg-emerald-500/8 border-emerald-400/35 hover:border-emerald-400/60'
                        : st.active
                        ? 'bg-indigo-500/12 border-indigo-400/40 hover:border-indigo-400/65'
                        : 'bg-[#070b18]/65 border-indigo-400/15 hover:border-indigo-400/35'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`h-6 w-6 rounded-lg flex items-center justify-center text-xs font-mono font-bold border shrink-0 ${
                            st.done
                              ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                              : st.active
                              ? 'bg-indigo-500/20 border-indigo-400/40 text-indigo-300'
                              : 'bg-slate-800/70 border-indigo-400/15 text-slate-400'
                          }`}
                        >
                          {st.num}
                        </span>
                        <span className="text-sm font-bold text-slate-100 truncate">
                          {st.title}
                        </span>
                      </div>
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          st.done ? 'text-emerald-300' : st.active ? 'text-indigo-300' : 'text-slate-500'
                        }`}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] text-slate-400 truncate">{st.desc}</span>
                      <span className="text-xs font-bold text-indigo-300 group-hover:translate-x-0.5 transition-transform shrink-0 inline-flex items-center">
                        {st.cta}
                        <ArrowRight className="h-3 w-3 ml-0.5" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Summary metric cards grid */}
      <DashboardCards stats={data.stats} />

      {/* Live CIN Decoder Preview + Document Verification Pipeline Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2">
          {data.regNumber ? (
            <CINDecoderPreview cin={data.regNumber} compact />
          ) : (
            <div className="glass-card rounded-3xl p-6 text-sm text-slate-400">
              CIN decoder awaits company registration identifier.
            </div>
          )}
        </div>

        {/* Document Status BarChart */}
        {mounted && (
          <div className="glass-card rounded-3xl p-6 space-y-4">
            <h3 className="text-base font-bold text-foreground">Two-Step Pipeline Status</h3>
            <p className="text-[13px] text-muted-foreground">
              Step 1 Machine Check &rarr; Step 2 Admin Review
            </p>
            <div className="h-56 flex flex-col justify-between">
              {data.stats.uploadedDocs > 0 ? (
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={documentBreakdown} barSize={28}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                      <XAxis dataKey="name" stroke="#71717a" fontSize={10} tickLine={false} />
                      <YAxis stroke="#71717a" fontSize={10} tickLine={false} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'rgba(24, 24, 27, 0.95)',
                          border: '1px solid rgba(255,255,255,0.1)',
                          borderRadius: '8px',
                          fontSize: '11px',
                        }}
                      />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                        {documentBreakdown.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center text-sm text-muted-foreground">
                  No documents uploaded yet.
                </div>
              )}

              <div className="border-t border-border/40 pt-3 flex justify-between items-center text-[13px]">
                <span className="text-emerald-400 font-semibold">
                  Verified: {data.stats.verifiedDocs}
                </span>
                <span className="text-amber-400 font-semibold">
                  Admin Queue: {data.stats.pendingAdminReview}
                </span>
                <span className="text-rose-400 font-semibold">
                  Rejected: {data.stats.autoRejectedDocs}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Split Panels: Sharing Requests vs Recent Activities */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="glass-card rounded-3xl p-6 space-y-4">
          <div className="flex justify-between items-center pb-2 border-b border-indigo-400/15">
            <h3 className="text-base font-bold text-slate-100">Recent Applications</h3>
            <Link href="/startup/requests" className="text-sm text-indigo-300 hover:underline flex items-center">
              Track All
              <ArrowRight className="ml-1 h-3 w-3" />
            </Link>
          </div>

          {data.recentRequests.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground space-y-2">
              <Shield className="h-8 w-8 mx-auto text-muted-foreground/40" />
              <p>No applications submitted yet.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {data.recentRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between p-3 rounded-2xl bg-zinc-900/20 border border-border/20"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-bold text-foreground truncate">{req.institution.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Purpose: {req.purpose || 'Compliance Review'}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                      req.status === 'APPROVED' || req.status === 'COMPLETED'
                        ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
                        : req.status === 'REJECTED'
                        ? 'bg-rose-500/10 border border-rose-500/25 text-rose-400'
                        : 'bg-amber-500/10 border border-amber-500/20 text-amber-400 animate-pulse'
                    }`}
                  >
                    {req.status.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card rounded-3xl p-6 space-y-4">
          <div className="flex justify-between items-center pb-2 border-b border-indigo-400/15">
            <h3 className="text-base font-bold text-slate-100">Recent Activities</h3>
            <Link href="/startup/logs" className="text-sm text-indigo-300 hover:underline flex items-center">
              View Audit Trail
              <ArrowRight className="ml-1 h-3 w-3" />
            </Link>
          </div>

          {data.recentLogs.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground space-y-2">
              <History className="h-8 w-8 mx-auto text-muted-foreground/40" />
              <p>No recent actions recorded.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {data.recentLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-start space-x-3 p-3 rounded-2xl bg-zinc-900/10 border border-border/10"
                >
                  <div className="mt-0.5">
                    {log.action === 'UPLOAD' && <FileText className="h-3.5 w-3.5 text-indigo-400" />}
                    {(log.action === 'SHARE' || log.action === 'APPROVE' || log.action === 'VERIFY') && (
                      <CheckCircle className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                    {(log.action === 'REVOKE' || log.action === 'REJECT') && (
                      <XCircle className="h-3.5 w-3.5 text-destructive" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-foreground font-semibold leading-normal truncate">{log.details}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {new Date(log.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
