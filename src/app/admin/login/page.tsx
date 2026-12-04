'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, markTabSessionActive } from '@/context/AppContext';
import { Lock, Mail, Eye, EyeOff, Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import BrandLogo from '@/components/BrandLogo';

export default function AdminLoginPage() {
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // If already logged in as ADMIN, redirect to dashboard
  useEffect(() => {
    if (user && user.role === 'ADMIN') {
      router.push('/admin/dashboard');
    }
  }, [user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      toast.error('Email and password fields are required.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      if (res.ok) {
        markTabSessionActive();
        toast.success('Admin authorization granted! Redirecting...');
        await refreshUser();
        router.push('/admin/dashboard');
      } else {
        const err = await res.json();
        throw new Error(err.message || 'Authentication failed.');
      }
    } catch (error: any) {
      toast.error(error.message || 'Login failed. Please check credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#070913] radial-glow px-4 py-10 md:px-6 relative overflow-hidden">
      {/* Background decorations */}
      <div className="absolute top-10 left-10 h-40 w-40 bg-indigo-500/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-10 right-10 h-40 w-40 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Main card */}
      <div className="w-full max-w-md glass-card rounded-3xl p-6 md:p-8 space-y-6 shadow-2xl animate-in fade-in zoom-in-95 duration-300 relative">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <BrandLogo href="/" size="md" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-foreground">Global Compliance Passport</h1>
            <span className="text-xs text-primary uppercase font-bold tracking-wider flex items-center justify-center">
              <Sparkles className="h-3 w-3 mr-1" />
              Trusted Authority Console
            </span>
          </div>
        </div>

        {/* Title */}
        <div className="space-y-1 text-center">
          <h2 className="text-base font-semibold text-muted-foreground">Welcome Back</h2>
          <p className="text-[13px] text-zinc-500">Sign in to review credentials and manage platform trust</p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          {/* Email */}
          <div className="space-y-1">
            <label className="block text-xs text-zinc-500 uppercase font-semibold">Email address</label>
            <div className="flex bg-[#070a17]/80 border border-indigo-400/20 rounded-xl px-3 py-2.5 items-center gap-2.5 focus-within:border-indigo-400 transition-all">
              <Mail className="h-4 w-4 text-zinc-500 shrink-0" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email Address"
                className="bg-transparent outline-none text-foreground w-full text-sm placeholder:text-slate-500"
              />
            </div>
          </div>

          {/* Password */}
          <div className="space-y-1">
            <label className="block text-xs text-zinc-500 uppercase font-semibold">Security Password</label>
            <div className="flex bg-[#070a17]/80 border border-indigo-400/20 rounded-xl px-3 py-2.5 items-center gap-2.5 focus-within:border-indigo-400 transition-all">
              <Lock className="h-4 w-4 text-zinc-500 shrink-0" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="bg-transparent outline-none text-foreground w-full text-sm placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="text-zinc-500 hover:text-foreground transition-colors shrink-0"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Controls */}
          <div className="flex items-center justify-between text-[13px]">
            <label className="flex items-center space-x-2 text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-border text-primary focus:ring-primary bg-zinc-950/40"
              />
              <span>Remember Me</span>
            </label>
            <button
              type="button"
              onClick={() => toast.info('Administrative credential reset requires authority verification key.')}
              className="text-primary hover:underline font-semibold"
            >
              Forgot Password?
            </button>
          </div>

          {/* Login Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center px-4 h-11 text-sm font-bold text-primary-foreground bg-primary hover:bg-primary/95 rounded-xl transition-all shadow-md shadow-primary/10 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              'Access Administration Console'
            )}
          </button>
        </form>

        {/* Demo Notice */}
        <div className="bg-primary/5 border border-primary/20 p-3 rounded-2xl text-xs text-center text-zinc-400 space-y-1">
          <p className="font-bold text-primary">Demo Admin Credentials</p>
          <p>
            Email: <span className="text-foreground font-mono">admin@gmail.com</span>
          </p>
          <p>Password: <span className="text-foreground font-mono">admin@45</span></p>
        </div>

        {/* Footer Startup / Institution Login Prompt */}
        <div className="text-center pt-3 text-xs text-muted-foreground border-t border-indigo-400/15 space-y-2">
          <div>
            Startup or Institution?{' '}
            <Link href="/login" className="text-primary hover:underline font-bold">
              Go to User Login
            </Link>
          </div>
          <div className="text-xs text-zinc-400 font-medium pt-1 border-t border-indigo-400/10">
            New to GCP?{' '}
            <Link href="/signup" className="text-primary hover:underline font-semibold">
              Create an account
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
