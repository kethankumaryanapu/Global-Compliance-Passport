'use client';

import { Ban, CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import type { CompanyVerificationProgress } from '@/lib/passportStatus';

interface StartupVerificationBannerProps {
  verification?: CompanyVerificationProgress | null;
}

export default function StartupVerificationBanner({
  verification,
}: StartupVerificationBannerProps) {
  if (!verification) return null;

  const {
    verificationStatus,
    adminReviewAttempts,
    cooldownUntil,
    lastRejectionReason,
    step1PassedCount,
    totalRequiredCount,
  } = verification;

  const totalReq = totalRequiredCount || 6;

  if (verificationStatus === 'PERMANENTLY_REJECTED') {
    return (
      <div className="rounded-2xl border border-rose-500/45 bg-rose-500/10 p-4 flex items-start gap-3 text-rose-200">
        <Ban className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="text-sm font-bold text-rose-200">
            3 of 3 Admin review attempts rejected. This entity cannot obtain a Compliance Passport.
          </p>
          {lastRejectionReason && (
            <p className="text-xs text-rose-300/90">Reason: {lastRejectionReason}</p>
          )}
        </div>
      </div>
    );
  }

  if (verificationStatus === 'REJECTED_COOLDOWN') {
    const unlockFormatted = cooldownUntil
      ? new Date(cooldownUntil).toLocaleString()
      : '7 days after rejection';
    return (
      <div className="rounded-2xl border border-rose-500/35 bg-gradient-to-r from-amber-500/12 via-rose-500/10 to-rose-500/5 p-4 flex items-start gap-3 text-amber-100">
        <Clock className="h-5 w-5 text-amber-300 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="text-sm font-bold text-amber-200">
            Attempt {adminReviewAttempts} of 3 used — resubmission opens after 7-day cooldown
          </p>
          <p className="text-xs text-slate-200">
            Document uploads are locked until <strong className="text-amber-300">{unlockFormatted}</strong>.
          </p>
          {lastRejectionReason && (
            <p className="text-xs text-rose-300/90">Admin feedback: {lastRejectionReason}</p>
          )}
        </div>
      </div>
    );
  }

  if (verificationStatus === 'PENDING_ADMIN_REVIEW') {
    return (
      <div className="rounded-2xl border border-indigo-400/35 bg-indigo-500/10 p-4 flex items-start gap-3 text-indigo-100">
        <Clock className="h-5 w-5 text-indigo-300 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="text-sm font-bold text-indigo-200">
            All {totalReq} documents passed Step 1 Machine Check and are currently queued for Admin verification.
          </p>
          {adminReviewAttempts > 0 && (
            <p className="text-xs text-indigo-300/80">
              Review attempt {Math.min(3, adminReviewAttempts + 1)} of 3
            </p>
          )}
        </div>
      </div>
    );
  }

  if (verificationStatus === 'VERIFIED') {
    return (
      <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4 flex items-start gap-3 text-emerald-100">
        <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="text-sm font-bold text-emerald-200">
            All {totalReq} mandatory documents are Verified — your W3C Compliance Passport is active.
          </p>
        </div>
      </div>
    );
  }

  // INCOMPLETE
  return (
    <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 flex items-start gap-3 text-amber-100">
      <ShieldAlert className="h-5 w-5 text-amber-300 shrink-0 mt-0.5" />
      <div className="space-y-0.5">
        <p className="text-sm font-bold text-amber-200">
          {step1PassedCount} of {totalReq} mandatory documents passed Step 1 machine check — complete all {totalReq} to forward to Admin
        </p>
        {adminReviewAttempts > 0 && (
          <p className="text-xs text-amber-300/80">
            Cooldown ended ({adminReviewAttempts} of 3 prior attempts used). Re-upload fresh authentic documents to resubmit.
          </p>
        )}
      </div>
    </div>
  );
}
