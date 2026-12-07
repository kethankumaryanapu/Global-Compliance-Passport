'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AppContext';
import { Mail, Lock, Eye, EyeOff, ArrowRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import BrandLogo from '@/components/BrandLogo';

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error('Please fill in all credentials.');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (response.ok) {
        // Trigger context login update which handles toasts and redirects
        login(data.token, data.user);
      } else {
        toast.error(data.message || 'Login failed.');
      }
    } catch (error) {
      console.error(error);
      toast.error('An unexpected connection error occurred.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#070913] radial-glow px-4 py-12 sm:px-6 lg:px-8 relative overflow-hidden">
      <div className="w-full max-w-md space-y-7 glass-card p-8 rounded-3xl shadow-2xl relative">
        <div className="absolute top-0 right-0 -mt-8 -mr-8 h-32 w-32 rounded-full bg-indigo-500/15 blur-2xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 -mb-8 -ml-8 h-28 w-28 rounded-full bg-emerald-500/10 blur-2xl pointer-events-none" />

        {/* Branding Logo */}
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <BrandLogo href="/" size="md" />
          </div>
          <h2 className="text-2xl font-extrabold text-foreground">Welcome back</h2>
          <p className="text-xs text-muted-foreground">
            Sign in to manage your reusable business credentials
          </p>
        </div>

        {/* Login Form */}
        <form className="mt-8 space-y-4" onSubmit={handleSubmit}>
          {/* Email input */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-muted-foreground uppercase">
              Corporate Email
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground/60" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email Address"
                className="w-full text-sm rounded-xl border border-indigo-400/20 bg-[#070a17]/80 p-3 pl-10 outline-none focus:border-indigo-400 transition-all text-slate-100 placeholder:text-slate-500"
              />
            </div>
          </div>

          {/* Password input */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <label className="block text-xs font-semibold text-muted-foreground uppercase">
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-xs text-primary hover:underline font-semibold"
              >
                Forgot?
              </Link>
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground/60" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full text-sm rounded-xl border border-indigo-400/20 bg-[#070a17]/80 p-3 pl-10 pr-10 outline-none focus:border-indigo-400 transition-all text-slate-100 placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-3.5 text-muted-foreground/60 hover:text-slate-100 transition-colors"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center px-4 h-11 text-sm font-bold text-primary-foreground bg-primary hover:bg-primary/95 rounded-xl transition-all shadow-md shadow-primary/10 disabled:opacity-50 mt-2"
          >
            {loading ? (
              <>
                <Loader2 className="animate-spin mr-2 h-4 w-4" />
                Signing in...
              </>
            ) : (
              <>
                Continue
                <ArrowRight className="ml-2 h-4 w-4" />
              </>
            )}
          </button>
        </form>

        {/* Demo Credentials Quick-Fill */}
        <div className="bg-indigo-500/10 border border-indigo-400/25 p-3.5 rounded-2xl text-[11px] space-y-2">
          <p className="font-bold text-primary text-center uppercase tracking-wider text-[10px]">
            Quick-Fill Demo Accounts
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {[
              { label: 'Startup (IT)', email: 'acme@startup.com', pass: 'startup123' },
              { label: 'Startup (Food)', email: 'greenfood@startup.com', pass: 'startup123' },
              { label: 'Institution', email: 'icici@bank.com', pass: 'institution123' },
              { label: 'Admin', email: 'admin@gmail.com', pass: 'admin@45' },
            ].map((demo) => (
              <button
                key={demo.email}
                type="button"
                onClick={() => {
                  setEmail(demo.email);
                  setPassword(demo.pass);
                }}
                className="text-left px-2.5 py-1.5 rounded-xl bg-[#070a17]/75 border border-indigo-400/20 hover:border-indigo-400/45 transition-colors"
              >
                <span className="font-bold text-foreground block text-[10px]">{demo.label}</span>
                <span className="font-mono text-[10px] text-muted-foreground truncate block">
                  {demo.email}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Footer Signup Prompt */}
        <div className="text-center pt-2 text-xs text-muted-foreground border-t border-border/40 mt-6 space-y-2">
          <div>
            New to GCP?{' '}
            <Link href="/signup" className="text-primary hover:underline font-semibold">
              Create an account
            </Link>
          </div>
          <div className="text-[10px] text-zinc-500 font-semibold pt-1 border-t border-border/10">
            System Administrator?{' '}
            <Link href="/admin/login" className="text-primary hover:underline font-bold">
              Access Admin Console
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
