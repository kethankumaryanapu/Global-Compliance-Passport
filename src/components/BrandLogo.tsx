'use client';

import Link from 'next/link';

interface BrandLogoProps {
  href?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  sm: {
    img: 'h-7 w-7 rounded-lg',
    text: 'text-lg',
    gap: 'gap-2',
  },
  md: {
    img: 'h-9 w-9 rounded-xl',
    text: 'text-xl',
    gap: 'gap-2.5',
  },
  lg: {
    img: 'h-10 w-10 rounded-xl',
    text: 'text-2xl',
    gap: 'gap-3',
  },
};

export default function BrandLogo({
  href = '/',
  size = 'md',
  className = '',
}: BrandLogoProps) {
  const s = SIZE_MAP[size];

  const inner = (
    <span className={`inline-flex items-center ${s.gap} select-none ${className}`}>
      <img
        src="/logo.png"
        alt="GCP Logo"
        className={`${s.img} object-contain shrink-0 mix-blend-lighten drop-shadow-[0_0_10px_rgba(99,102,241,0.3)]`}
      />
      <span className={`font-extrabold tracking-tight leading-none inline-flex items-baseline ${s.text}`}>
        <span className="gcp-brand-g">G</span>
        <span className="text-slate-100">CP</span>
      </span>
    </span>
  );

  if (!href) return inner;

  return (
    <Link href={href} className="inline-flex items-center hover:opacity-95 transition-opacity">
      {inner}
    </Link>
  );
}
