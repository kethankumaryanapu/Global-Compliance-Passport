'use client';

import { CheckCircle2, Clock, ShieldCheck, XCircle } from 'lucide-react';

interface TwoStepProgressStepperProps {
  status: string;
  compact?: boolean;
}

export default function TwoStepProgressStepper({
  status,
  compact = false,
}: TwoStepProgressStepperProps) {
  const isVerified = status === 'VERIFIED' || status === 'Verified';
  const isAutoRejected = status === 'AUTO_REJECTED';
  const isAdminRejected = status === 'REJECTED' || status === 'Verification Failed' || status === 'FAILED';
  const isPendingAdmin = status === 'PENDING_ADMIN_REVIEW' || status === 'UPLOADED' || status === 'PROCESSING';

  return (
    <div className={`flex items-center ${compact ? 'gap-1.5 text-xs' : 'gap-2 text-[13px]'} flex-wrap`}>
      {/* Step 1: Machine Authenticity Check */}
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-semibold ${
          isAutoRejected
            ? 'bg-rose-500/15 border-rose-500/30 text-rose-400'
            : isPendingAdmin || isVerified || isAdminRejected
            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
            : 'bg-zinc-500/10 border-border/40 text-muted-foreground'
        }`}
      >
        {isAutoRejected ? (
          <XCircle className="h-3 w-3 shrink-0" />
        ) : (
          <CheckCircle2 className="h-3 w-3 shrink-0" />
        )}
        <span>1. Machine Check</span>
      </span>

      <span className="text-muted-foreground/50">&rarr;</span>

      {/* Step 2: Admin Manual Review */}
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-semibold ${
          isAdminRejected
            ? 'bg-rose-500/15 border-rose-500/30 text-rose-400'
            : isVerified
            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
            : isPendingAdmin
            ? 'bg-amber-500/15 border-amber-500/30 text-amber-400 animate-pulse'
            : 'bg-zinc-500/10 border-border/30 text-muted-foreground/60'
        }`}
      >
        {isAdminRejected ? (
          <XCircle className="h-3 w-3 shrink-0" />
        ) : isVerified ? (
          <CheckCircle2 className="h-3 w-3 shrink-0" />
        ) : (
          <Clock className="h-3 w-3 shrink-0" />
        )}
        <span>2. Admin Review</span>
      </span>

      <span className="text-muted-foreground/50">&rarr;</span>

      {/* Final Verified State */}
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-bold ${
          isVerified
            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 shadow-sm shadow-emerald-500/10'
            : 'bg-zinc-500/10 border-border/30 text-muted-foreground/60'
        }`}
      >
        <ShieldCheck className="h-3 w-3 shrink-0" />
        <span>Verified</span>
      </span>
    </div>
  );
}
