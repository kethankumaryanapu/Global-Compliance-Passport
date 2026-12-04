'use client';

import { useEffect, useState, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AppContext';
import Sidebar from '@/components/Sidebar';
import { Loader2, ShieldCheck } from 'lucide-react';

interface AdminShellProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  wide?: boolean;
  children: React.ReactNode;
}

export default function AdminShell({
  title,
  subtitle,
  actions,
  wide = false,
  children,
}: AdminShellProps) {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    if (!loading) {
      if (!user || user.role !== 'ADMIN') {
        router.push('/admin/login');
      } else {
        setAuthorized(true);
      }
    }
  }, [user, loading, router]);

  if (loading || !authorized) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#070913] radial-glow">
        <Loader2 className="h-8 w-8 text-indigo-400 animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#070913]">
      <Suspense
        fallback={
          <div className="w-[272px] bg-[#070913]/95 border-r border-indigo-400/15 h-screen shrink-0" />
        }
      >
        <Sidebar />
      </Suspense>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-14 border-b border-indigo-400/15 flex items-center justify-between px-6 bg-[#0a0f1f]/75 backdrop-blur-xl z-20 shrink-0 gap-4">
          <div className="flex items-center space-x-2 text-sm font-semibold text-slate-400 min-w-0">
            <Link href="/admin/dashboard" className="hover:text-slate-100 transition-colors">
              Trusted Compliance Authority
            </Link>
            <span className="text-indigo-400/50">/</span>
            <span className="text-slate-100 font-bold truncate">{title}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {actions}
            <div className="flex items-center space-x-2 border-l border-indigo-400/15 pl-3.5">
              <div className="h-7 w-7 rounded-lg bg-indigo-500/20 border border-indigo-400/35 flex items-center justify-center text-indigo-300 font-bold text-sm uppercase">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="hidden lg:block text-left text-xs">
                <span className="font-bold text-slate-100 block leading-tight">
                  {user?.name || 'Compliance Authority'}
                </span>
                <span className="text-slate-400 font-semibold uppercase leading-none">
                  {user?.email || 'admin@gmail.com'}
                </span>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6 md:p-8 relative radial-glow">
          <div className={`${wide ? 'max-w-[1600px]' : 'max-w-7xl'} mx-auto space-y-6 pb-12`}>
            {(title || subtitle) && (
              <div className="space-y-1">
                <h1 className="text-2xl font-extrabold tracking-tight text-foreground">{title}</h1>
                {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
              </div>
            )}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
