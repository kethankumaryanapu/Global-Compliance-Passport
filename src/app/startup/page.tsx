'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AppContext';
import DashboardCards from '@/components/DashboardCards';
import CINDecoderPreview from '@/components/CINDecoderPreview';
import VerifiedPassportBadge from '@/components/VerifiedPassportBadge';
import StartupVerificationBanner from '@/components/StartupVerificationBanner';
import type { CompanyVerificationProgress } from '@/lib/passportStatus';
import { StatutoryIdPill } from '@/components/ui/PortalPrimitives';
import {
  ArrowRight,
  ExternalLink,
  Shield,
  Building2,
  Upload,
  ShieldCheck,
  Award,
} from 'lucide-react';
import Link from 'next/link';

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
  companyVerification: CompanyVerificationProgress | null;
}

export default function StartupDashboard() {
  const { user } = useAuth();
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
    companyVerification: null,
  });

  const loadDashboardData = async () => {
    try {
      setLoading(true);
      const [docsRes, reqsRes, passportRes] = await Promise.all([
        fetch('/api/documents'),
        fetch('/api/requests'),
        fetch('/api/passport'),
      ]);

      const [docsData, reqsData, passportData] = await Promise.all([
        docsRes.json(),
        reqsRes.json(),
        passportRes.json(),
      ]);

      const documents = docsData.documents || [];
      const requests = reqsData.requests || [];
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
        companyVerification: docsData.companyVerification || null,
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

      {/* Verification Lifecycle Status Alert */}
      <StartupVerificationBanner verification={data.companyVerification} />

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
            href: '/startup/documents',
            cta: 'View Documents',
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

      {/* Full-Width Live CIN Regulatory Decoder */}
      <div className="w-full">
        {data.regNumber ? (
          <CINDecoderPreview cin={data.regNumber} />
        ) : (
          <div className="glass-card rounded-3xl p-6 text-sm text-slate-400">
            CIN decoder awaits company registration identifier.
          </div>
        )}
      </div>
    </div>
  );
}
