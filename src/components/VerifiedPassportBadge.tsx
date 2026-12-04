'use client';

import { BadgeCheck, Clock, ShieldAlert, ShieldCheck } from 'lucide-react';

export interface VerifiedPassportBadgeProps {
  status?: string | null;
  variant?: 'pill' | 'compact' | 'banner' | 'icon';
  label?: string;
  showNonVerified?: boolean;
  className?: string;
}

export default function VerifiedPassportBadge({
  status = 'VERIFIED',
  variant = 'pill',
  label,
  showNonVerified = false,
  className = '',
}: VerifiedPassportBadgeProps) {
  const normalized = (status || '').trim().toUpperCase();
  const isVerified = normalized === 'VERIFIED';
  const isRevoked = normalized === 'REVOKED';

  if (!isVerified && !showNonVerified) {
    return null;
  }

  if (isVerified) {
    if (variant === 'icon') {
      return (
        <span
          title={label || 'Verified Compliance Passport'}
          className={`inline-flex items-center justify-center h-5 w-5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.28)] shrink-0 ${className}`}
        >
          <BadgeCheck className="h-3.5 w-3.5 text-emerald-300" />
        </span>
      );
    }

    if (variant === 'compact') {
      return (
        <span
          title="Verified Compliance Passport"
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/45 text-emerald-300 text-xs font-bold shadow-[0_0_12px_rgba(16,185,129,0.2)] shrink-0 ${className}`}
        >
          <BadgeCheck className="h-3 w-3 text-emerald-300 shrink-0" />
          <span>{label || 'Verified'}</span>
        </span>
      );
    }

    if (variant === 'banner') {
      return (
        <span
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/55 text-emerald-200 text-sm font-extrabold tracking-wide shadow-[0_0_20px_rgba(16,185,129,0.25)] shrink-0 ${className}`}
        >
          <ShieldCheck className="h-4 w-4 text-emerald-300 shrink-0" />
          <span>{label || 'Verified Compliance Passport'}</span>
          <BadgeCheck className="h-4 w-4 text-emerald-300 shrink-0" />
        </span>
      );
    }

    return (
      <span
        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/50 text-emerald-300 text-[13px] font-bold shadow-[0_0_16px_rgba(16,185,129,0.22)] shrink-0 ${className}`}
      >
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
        <span>{label || 'Verified Compliance Passport'}</span>
        <BadgeCheck className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
      </span>
    );
  }

  if (isRevoked) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-bold shrink-0 ${className}`}
      >
        <ShieldAlert className="h-3 w-3 shrink-0" />
        <span>{label || 'Passport Revoked'}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/35 text-amber-300 text-xs font-bold shrink-0 ${className}`}
    >
      <Clock className="h-3 w-3 shrink-0" />
      <span>{label || 'Pending Verification'}</span>
    </span>
  );
}
