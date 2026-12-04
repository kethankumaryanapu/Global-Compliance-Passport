'use client';

import { useEffect, useState } from 'react';
import AdminShell from '@/components/admin/AdminShell';
import AdminPassports from '@/components/admin/AdminPassports';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

export default function AdminPassportsPage() {
  const [passports, setPassports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadPassports = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/passports', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load passports registry');
      const data = await res.json();
      setPassports(data.passports || []);
    } catch (error: any) {
      toast.error(error?.message || 'Unable to load compliance passports');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPassports();
  }, []);

  return (
    <AdminShell
      title="Compliance Passports"
      subtitle="Registry of cryptographically signed W3C Verifiable Compliance Passports across all verified startups."
      actions={
        <button
          type="button"
          onClick={loadPassports}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card/60 hover:bg-card text-sm font-bold text-foreground transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Registry</span>
        </button>
      }
    >
      {loading && passports.length === 0 ? (
        <div className="h-72 bg-card/40 border border-border/40 rounded-3xl animate-pulse" />
      ) : (
        <AdminPassports passports={passports} onActionComplete={loadPassports} />
      )}
    </AdminShell>
  );
}
