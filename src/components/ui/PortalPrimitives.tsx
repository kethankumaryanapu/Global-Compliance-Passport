'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, ChevronDown, Clock, Copy, MinusCircle, XCircle } from 'lucide-react';
import { toast } from 'sonner';

export interface StatutoryIdPillProps {
  label?: string;
  value: string;
  truncateMiddle?: boolean;
  className?: string;
}

/** Monospace pill for CIN, GSTIN, PAN, FSSAI, STPI, and SHA-256 values with one-click copy. */
export function StatutoryIdPill({
  label,
  value,
  truncateMiddle = false,
  className = '',
}: StatutoryIdPillProps) {
  const [copied, setCopied] = useState(false);

  const displayValue =
    truncateMiddle && value.length > 20
      ? `${value.slice(0, 10)}…${value.slice(-8)}`
      : value;

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopied(true);
    toast.success(`${label ? `${label} ` : ''}copied to clipboard`);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Copy ${label ? `${label}: ` : ''}${value}`}
      className={`group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#070b18]/85 border border-indigo-400/20 hover:border-indigo-400/45 text-[13px] font-mono tracking-wide text-slate-200 transition-colors max-w-full ${className}`}
    >
      {label && (
        <span className="text-xs font-sans font-bold uppercase tracking-wider text-indigo-300/90 shrink-0">
          {label}
        </span>
      )}
      <span className="truncate">{displayValue}</span>
      {copied ? (
        <Check className="h-3 w-3 text-emerald-400 shrink-0" />
      ) : (
        <Copy className="h-3 w-3 text-slate-400 group-hover:text-indigo-300 shrink-0 transition-colors" />
      )}
    </button>
  );
}

export type CanonicalStatus =
  | 'VERIFIED'
  | 'STEP_1_PASSED'
  | 'AUTHENTIC'
  | 'PENDING_ADMIN_REVIEW'
  | 'PROCESSING'
  | 'AUTO_REJECTED'
  | 'REJECTED'
  | 'REVOKED'
  | 'MISSING';

export interface StatusBadgeProps {
  status: string;
  label?: string;
  size?: 'xs' | 'sm';
  className?: string;
}

/** Standardized obsidian-dark semantic status badge. */
export function StatusBadge({ status, label, size = 'xs', className = '' }: StatusBadgeProps) {
  const norm = (status || '').trim().toUpperCase();
  const sizeCls = size === 'sm' ? 'px-3 py-1 text-[13px]' : 'px-2.5 py-0.5 text-xs';

  if (norm === 'VERIFIED' || norm === 'APPROVED') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full font-bold bg-emerald-500/12 border border-emerald-400/35 text-emerald-300 shrink-0 ${sizeCls} ${className}`}
      >
        <CheckCircle2 className="h-3 w-3 shrink-0" />
        <span>{label || 'VERIFIED'}</span>
      </span>
    );
  }

  if (norm === 'STEP_1_PASSED' || norm === 'AUTHENTIC' || norm === 'PENDING_ADMIN_REVIEW') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full font-bold bg-indigo-500/15 border border-emerald-400/40 text-emerald-300 shrink-0 ${sizeCls} ${className}`}
      >
        <CheckCircle2 className="h-3 w-3 text-emerald-300 shrink-0" />
        <span>{label || 'STEP 1 PASSED'}</span>
      </span>
    );
  }

  if (norm === 'PENDING' || norm === 'PROCESSING' || norm === 'UPLOADED') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full font-bold bg-amber-500/12 border border-amber-400/35 text-amber-300 shrink-0 ${sizeCls} ${className}`}
      >
        <Clock className="h-3 w-3 shrink-0" />
        <span>{label || norm}</span>
      </span>
    );
  }

  if (norm === 'AUTO_REJECTED' || norm === 'REJECTED' || norm === 'REVOKED' || norm === 'FAILED') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full font-bold bg-rose-500/14 border border-rose-400/40 text-rose-300 shrink-0 ${sizeCls} ${className}`}
      >
        <XCircle className="h-3 w-3 shrink-0" />
        <span>{label || norm}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-bold bg-slate-500/12 border border-slate-400/30 text-slate-300 shrink-0 ${sizeCls} ${className}`}
    >
      <MinusCircle className="h-3 w-3 shrink-0" />
      <span>{label || 'MISSING'}</span>
    </span>
  );
}

export interface GlassSelectOption {
  value: string;
  label: string;
  badge?: string;
  sublabel?: string;
  status?: 'verified' | 'step1_passed' | 'pending' | 'rejected' | 'required';
}

interface GlassSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: GlassSelectOption[];
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

const OPTION_STATUS_STYLE: Record<
  NonNullable<GlassSelectOption['status']>,
  { text: string; badgeClass: string }
> = {
  verified: {
    text: '✓ Verified',
    badgeClass: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300',
  },
  step1_passed: {
    text: '✓ Step 1 Passed',
    badgeClass: 'bg-indigo-500/15 border-emerald-400/40 text-emerald-300',
  },
  pending: {
    text: 'Processing',
    badgeClass: 'bg-amber-500/15 border-amber-400/35 text-amber-300',
  },
  rejected: {
    text: 'Rejected',
    badgeClass: 'bg-rose-500/15 border-rose-400/40 text-rose-300',
  },
  required: {
    text: 'Required',
    badgeClass: 'bg-slate-500/15 border-slate-400/30 text-slate-300',
  },
};

/** Custom dark glassmorphism select replacing OS native select dropdowns. */
export function GlassSelect({
  value,
  onChange,
  options,
  disabled = false,
  placeholder = 'Select an option',
  className = '',
}: GlassSelectProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-sm sm:text-base bg-[#080d1d]/85 backdrop-blur-md transition-all outline-none ${
          open
            ? 'border-indigo-400/60 ring-2 ring-indigo-500/20 shadow-[0_0_20px_rgba(99,102,241,0.15)]'
            : 'border-indigo-400/20 hover:border-indigo-400/40'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {selected?.badge && (
            <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 text-xs font-bold uppercase tracking-wider shrink-0">
              {selected.badge}
            </span>
          )}
          <span className="font-semibold text-slate-100 truncate">
            {selected?.label || placeholder}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {selected?.status && (
            <span
              className={`px-2 py-0.5 rounded-full border text-xs font-bold ${
                OPTION_STATUS_STYLE[selected.status].badgeClass
              }`}
            >
              {OPTION_STATUS_STYLE[selected.status].text}
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 text-indigo-300 transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </div>
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute z-50 mt-2 w-full rounded-2xl border border-indigo-400/25 bg-[#090e1f]/95 backdrop-blur-xl shadow-[0_18px_45px_rgba(2,5,18,0.85)] py-1.5 max-h-72 overflow-y-auto"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left text-sm transition-colors ${
                  isSelected
                    ? 'bg-indigo-500/20 text-white'
                    : 'text-slate-200 hover:bg-indigo-500/10'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {opt.badge && (
                    <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 text-xs font-bold uppercase tracking-wider shrink-0">
                      {opt.badge}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{opt.label}</p>
                    {opt.sublabel && (
                      <p className="text-xs text-slate-400 truncate">{opt.sublabel}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {opt.status && (
                    <span
                      className={`px-2 py-0.5 rounded-full border text-xs font-bold ${
                        OPTION_STATUS_STYLE[opt.status].badgeClass
                      }`}
                    >
                      {OPTION_STATUS_STYLE[opt.status].text}
                    </span>
                  )}
                  {isSelected && <Check className="h-3.5 w-3.5 text-indigo-300" />}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
