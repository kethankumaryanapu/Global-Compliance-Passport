'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

export default function StartupRequestsRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/startup/apply');
  }, [router]);

  return (
    <div className="flex items-center justify-center py-24 text-sm text-slate-400 gap-2">
      <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
      <span>Redirecting to Institutions...</span>
    </div>
  );
}
