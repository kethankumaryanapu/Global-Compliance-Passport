'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AppContext';
import Sidebar from '@/components/Sidebar';
import { Loader2 } from 'lucide-react';

export default function StartupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    if (!loading) {
      if (!user || user.role !== 'STARTUP') {
        router.replace('/');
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
      {/* Shared Dashboard Sidebar */}
      <Suspense fallback={<div className="w-[272px] bg-[#070913]/95 border-r border-indigo-400/15 h-screen shrink-0" />}>
        <Sidebar />
      </Suspense>
      
      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto p-6 md:p-8 relative radial-glow">
        <div className="max-w-6xl mx-auto space-y-8 pb-12">
          {children}
        </div>
      </main>
    </div>
  );
}
