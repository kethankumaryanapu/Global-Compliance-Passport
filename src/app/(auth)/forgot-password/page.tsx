'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Shield,
  Mail,
  ArrowRight,
  CheckCircle2,
  Loader2,
  KeyRound,
  ExternalLink,
} from 'lucide-react';
import { toast } from 'sonner';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [resetUrl, setResetUrl] = useState<string | null>(null);

  const getRelativeResetHref = (urlStr: string): string => {
    try {
      const parsed = new URL(urlStr);
      return `${parsed.pathname}${parsed.search}`;
    } catch {
      return urlStr;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      toast.error('Please enter your corporate email address.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to generate reset link.');
      }

      setEmailSent(Boolean(data.emailSent));
      setResetUrl(data.resetUrl || null);
      setSubmitted(true);
      toast.success(
        data.emailSent
          ? 'Recovery email dispatched via SMTP!'
          : 'Cryptographic recovery link generated!'
      );
    } catch (error: any) {
      toast.error(error?.message || 'Unable to dispatch recovery link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center radial-glow px-4 py-12 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8 glass p-8 rounded-3xl border border-border shadow-2xl relative">
        <div className="absolute top-0 right-0 -mt-8 -mr-8 h-32 w-32 rounded-full bg-primary/10 blur-2xl pointer-events-none" />

        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <Link href="/" className="inline-flex items-center space-x-2">
              <div className="bg-primary/25 p-2 rounded-xl border border-primary/30">
                <Shield className="h-6 w-6 text-primary" />
              </div>
              <span className="font-bold text-lg text-foreground tracking-tight">GCP Identity</span>
            </Link>
          </div>
          <h2 className="text-2xl font-extrabold text-foreground">Reset password</h2>
          <p className="text-xs text-muted-foreground">
            We will generate a 15-minute cryptographic recovery link for your corporate email
          </p>
        </div>

        {submitted ? (
          <div className="text-center space-y-4 py-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-center text-emerald-400">
              <CheckCircle2 className="h-12 w-12" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold">
                {emailSent ? 'Check your inbox' : 'Recovery link ready'}
              </p>
              <p className="text-xs text-muted-foreground">
                {emailSent ? (
                  <>
                    We&apos;ve sent password reset instructions to <strong>{email}</strong>.
                  </>
                ) : (
                  <>
                    If an account exists for <strong>{email}</strong>, a 15-minute reset token has been signed.
                  </>
                )}
              </p>
            </div>

            {!emailSent && resetUrl && (
              <div className="text-left p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 space-y-3">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Local Demo Mode (SMTP Unconfigured)</span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Use the direct signed recovery link below to reset your password immediately:
                </p>
                <Link
                  href={getRelativeResetHref(resetUrl)}
                  className="inline-flex items-center justify-center w-full px-4 h-10 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl transition-all shadow-sm"
                >
                  <span>Reset Password Now (Local Demo Link)</span>
                  <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                </Link>
              </div>
            )}

            <Link
              href="/login"
              className="inline-flex items-center justify-center w-full px-4 h-11 text-sm font-bold text-primary-foreground bg-primary hover:bg-primary/95 rounded-xl transition-all shadow-md shadow-primary/10"
            >
              Back to Login
            </Link>
          </div>
        ) : (
          <form className="mt-8 space-y-4" onSubmit={handleSubmit}>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-muted-foreground uppercase">
                Corporate Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground/60" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="founder@mystartup.com"
                  className="w-full text-sm rounded-xl border border-border bg-card/50 p-3 pl-10 outline-none focus:border-primary transition-all text-foreground"
                />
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
                  Generating recovery link...
                </>
              ) : (
                <>
                  Send Reset Instructions
                  <ArrowRight className="ml-2 h-4 w-4" />
                </>
              )}
            </button>

            <div className="text-center pt-2 text-xs text-muted-foreground border-t border-border/40 mt-6">
              Remember your password?{' '}
              <Link href="/login" className="text-primary hover:underline font-semibold">
                Back to Login
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
