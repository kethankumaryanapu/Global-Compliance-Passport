'use client';

import { useEffect, useState } from 'react';
import AdminShell from '@/components/admin/AdminShell';
import AdminCompanies from '@/components/admin/AdminCompanies';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

export default function AdminStartupsPage() {
  const [companies, setCompanies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadCompanies = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/companies', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load registered startups');
      const data = await res.json();
      setCompanies(data.companies || []);
    } catch (error: any) {
      toast.error(error?.message || 'Unable to load startups directory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCompanies();
  }, []);

  return (
    <AdminShell
      title="Registered Startups"
      subtitle="Full directory of onboarded corporate entities filtered by verification and Compliance Passport status."
      actions={
        <button
          type="button"
          onClick={loadCompanies}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card/60 hover:bg-card text-sm font-bold text-foreground transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Directory</span>
        </button>
      }
    >
      {loading && companies.length === 0 ? (
        <div className="h-72 bg-card/40 border border-border/40 rounded-3xl animate-pulse" />
      ) : (
        <AdminCompanies companies={companies} onActionComplete={loadCompanies} />
      )}
    </AdminShell>
  );
}
