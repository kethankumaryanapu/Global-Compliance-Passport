'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { toast } from 'sonner';
import BrandLogo from '@/components/BrandLogo';

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!token) {
      toast.error('Missing reset token. Please request a new reset link.');
      return;
    }

    if (newPassword.length < 6) {
      toast.error('Password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Password reset failed.');
      }

      setDone(true);
      toast.success('Password updated successfully! Redirecting to login...');
      setTimeout(() => {
        router.push('/login');
      }, 1500);
    } catch (error: any) {
      toast.error(error?.message || 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#070913] radial-glow px-4 pt-20 pb-12 sm:px-6 lg:px-8 relative overflow-hidden">
      <header className="absolute top-0 left-0 right-0 h-16 px-6 flex items-center z-20 pointer-events-none">
        <div className="pointer-events-auto">
          <BrandLogo href="/" size="md" />
        </div>
      </header>
      <div className="max-w-md w-full space-y-8 glass-card p-8 rounded-3xl shadow-2xl relative">
        <div className="absolute top-0 right-0 -mt-8 -mr-8 h-32 w-32 rounded-full bg-indigo-500/15 blur-2xl pointer-events-none" />

        {/* Branding Logo */}
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <BrandLogo href="/" size="md" />
          </div>
          <h2 className="text-2xl font-extrabold text-foreground">Set new password</h2>
          <p className="text-xs text-muted-foreground">
            Enter a new password to complete your cryptographic account recovery
          </p>
        </div>

        {!token ? (
          <div className="text-center space-y-4 py-4">
            <div className="flex justify-center text-rose-400">
              <AlertTriangle className="h-10 w-10" />
            </div>
            <p className="text-xs text-muted-foreground">
              No recovery token was found in this URL. Please request a fresh password reset link.
            </p>
            <Link
              href="/forgot-password"
              className="inline-flex items-center justify-center w-full px-4 h-11 text-sm font-bold text-primary-foreground bg-primary hover:bg-primary/95 rounded-xl transition-all"
            >
              Request Reset Link
            </Link>
          </div>
        ) : done ? (
          <div className="text-center space-y-4 py-6 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-center text-emerald-400">
              <CheckCircle2 className="h-12 w-12" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold">Password Updated</p>
              <p className="text-xs text-muted-foreground">
                Your password has been updated. Redirecting to login...
              </p>
            </div>
          </div>
        ) : (
          <form className="mt-8 space-y-4" onSubmit={handleSubmit}>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-muted-foreground uppercase">
                New Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground/60" />
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full text-sm rounded-xl border border-border bg-card/50 p-3 pl-10 pr-10 outline-none focus:border-primary transition-all text-foreground"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                  title={showNewPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-3.5 text-muted-foreground/60 hover:text-foreground transition-colors"
                >
                  {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-muted-foreground uppercase">
                Confirm New Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground/60" />
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full text-sm rounded-xl border border-border bg-card/50 p-3 pl-10 pr-10 outline-none focus:border-primary transition-all text-foreground"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  title={showConfirmPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-3.5 text-muted-foreground/60 hover:text-foreground transition-colors"
                >
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center px-4 h-11 text-sm font-bold text-primary-foreground bg-primary hover:bg-primary/95 rounded-xl transition-all shadow-md shadow-primary/10 disabled:opacity-50 mt-2"
            >
              {loading ? (
                <>
                  <Loader2 className="animate-spin mr-2 h-4 w-4" />
                  Updating password...
                </>
              ) : (
                <>
                  Update Password
                  <ArrowRight className="ml-2 h-4 w-4" />
                </>
              )}
            </button>
          </form>
        )}

        <div className="text-center pt-2 text-xs text-muted-foreground border-t border-border/40 mt-6">
          Remember your password?{' '}
          <Link href="/login" className="text-primary hover:underline font-semibold">
            Back to Login
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function ResetPassword() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#070913] radial-glow relative">
          <header className="absolute top-0 left-0 right-0 h-16 px-6 flex items-center z-20">
            <BrandLogo href="/" size="md" />
          </header>
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
