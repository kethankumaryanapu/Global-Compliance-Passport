'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AppContext';
import { Shield, Mail, Lock, Eye, EyeOff, User, Building, Landmark, ArrowRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import CINDecoderPreview, { AuthoritativeCrnCheck } from '@/components/CINDecoderPreview';
import BrandLogo from '@/components/BrandLogo';

export default function Signup() {
  const router = useRouter();
  const { login } = useAuth();
  const [role, setRole] = useState<'STARTUP' | 'INSTITUTION'>('STARTUP');
  
  // Credentials
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  
  // Startup Specifics
  const [companyName, setCompanyName] = useState('');
  const [regNumber, setRegNumber] = useState('');
  const [checkingCrn, setCheckingCrn] = useState(false);
  const [crnVerification, setCrnVerification] = useState<AuthoritativeCrnCheck | null>(null);

  // Institution Specifics
  const [institutionName, setInstitutionName] = useState('');
  const [description, setDescription] = useState('');

  const [loading, setLoading] = useState(false);

  // Live CRN format + duplicate check (with optional MCA legalName suggestion if user hasn't entered one)
  useEffect(() => {
    if (role !== 'STARTUP') return;

    const cleaned = regNumber.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleaned) {
      setCheckingCrn(false);
      setCrnVerification(null);
      return;
    }

    const isCompleteCandidate =
      cleaned.length === 21 || /^[A-Z]{3}-?\d{4}$/.test(cleaned);

    if (cleaned.length < 7) {
      setCheckingCrn(false);
      setCrnVerification(null);
      return;
    }

    const controller = new AbortController();
    setCheckingCrn(true);

    const debounceMs = isCompleteCandidate ? 120 : 350;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/crn/verify?crn=${encodeURIComponent(cleaned)}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const data: AuthoritativeCrnCheck = await res.json();
        if (controller.signal.aborted) return;

        setCrnVerification(data);
        if (data.valid && data.suggestedLegalName) {
          setCompanyName((prev) => (prev.trim() ? prev : data.suggestedLegalName!));
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setCrnVerification({
          valid: false,
          code: 'INVALID_CRN_FORMAT',
          message: 'Unable to validate CRN right now. Please retry.',
        });
      } finally {
        if (!controller.signal.aborted) {
          setCheckingCrn(false);
        }
      }
    }, debounceMs);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [regNumber, role]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password || !name) {
      toast.error('Please fill in all core credentials.');
      return;
    }

    if (role === 'STARTUP') {
      if (!companyName.trim() || !regNumber.trim()) {
        toast.error('Please fill in all company registration details.');
        return;
      }
      if (checkingCrn || !crnVerification?.valid) {
        toast.error(
          crnVerification?.message ||
            'Please enter a valid, unregistered 21-char CIN or 7-char LLPIN.'
        );
        return;
      }
    }

    if (role === 'INSTITUTION' && !institutionName) {
      toast.error('Please specify your institution name.');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          name,
          role,
          companyName: role === 'STARTUP' ? companyName : undefined,
          regNumber: role === 'STARTUP' ? regNumber : undefined,
          institutionName: role === 'INSTITUTION' ? institutionName : undefined,
          description: role === 'INSTITUTION' ? description : undefined,
        }),
      });

      const data = await response.json();

      if (response.ok) {
        if (data.user) {
          login(data.token || '', data.user);
        } else {
          toast.success('Registration successful! Redirecting to login...');
          router.push('/login');
        }
      } else {
        toast.error(data.message || 'Signup failed.');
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
      <div className="max-w-lg w-full space-y-7 glass-card p-8 rounded-3xl shadow-2xl relative">
        <div className="absolute top-0 left-0 -mt-8 -ml-8 h-32 w-32 rounded-full bg-indigo-500/15 blur-2xl pointer-events-none" />
        <div className="absolute bottom-0 right-0 -mb-8 -mr-8 h-28 w-28 rounded-full bg-emerald-500/10 blur-2xl pointer-events-none" />

        {/* Branding Logo */}
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <BrandLogo href="/" size="md" />
          </div>
          <h2 className="text-2xl font-extrabold text-foreground">Create your account</h2>
          <p className="text-xs text-muted-foreground">
            Get started with your digital reusable compliance identity
          </p>
        </div>

        {/* Role Selection Tabs */}
        <div className="grid grid-cols-2 p-1.5 bg-[#070a17]/80 border border-indigo-400/20 rounded-xl">
          <button
            type="button"
            onClick={() => setRole('STARTUP')}
            className={`py-2 text-xs font-semibold rounded-lg flex items-center justify-center space-x-1.5 transition-all ${
              role === 'STARTUP'
                ? 'bg-card text-foreground shadow'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Building className="h-3.5 w-3.5" />
            <span>Startup</span>
          </button>
          <button
            type="button"
            onClick={() => setRole('INSTITUTION')}
            className={`py-2 text-xs font-semibold rounded-lg flex items-center justify-center space-x-1.5 transition-all ${
              role === 'INSTITUTION'
                ? 'bg-card text-foreground shadow'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Landmark className="h-3.5 w-3.5" />
            <span>Institution</span>
          </button>
        </div>

        {/* Signup Form */}
        <form className="space-y-4" onSubmit={handleSubmit}>
          {/* User Full Name */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-muted-foreground uppercase">
              Full Name
            </label>
            <div className="relative">
              <User className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground/60" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full Name"
                className="w-full text-sm rounded-xl border border-indigo-400/20 bg-[#070a17]/80 p-3 pl-10 outline-none focus:border-indigo-400 transition-all text-slate-100 placeholder:text-slate-500"
              />
            </div>
          </div>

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
            <label className="block text-xs font-semibold text-muted-foreground uppercase">
              Create Password
            </label>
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

          {/* STARTUP FIELDS */}
          {role === 'STARTUP' && (
            <div className="space-y-4 border-t border-border/40 pt-4 animate-in fade-in slide-in-from-top-1 duration-200">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-muted-foreground uppercase">
                  Registered Company Name
                </label>
                <div className="relative">
                  <Building className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground/60" />
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Registered Company Name"
                    className="w-full text-sm rounded-xl border border-indigo-400/20 bg-[#070a17]/80 p-3 pl-10 outline-none focus:border-indigo-400 transition-all text-slate-100 placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-muted-foreground uppercase">
                  Corporate Registration Number (21-char CIN / 7-char LLPIN)
                </label>
                <div className="relative">
                  <Shield className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground/60" />
                  <input
                    type="text"
                    required
                    value={regNumber}
                    onChange={(e) => setRegNumber(e.target.value.toUpperCase())}
                    placeholder="CIN / LLPIN Registration Number"
                    className="w-full text-sm font-mono rounded-xl border border-indigo-400/20 bg-[#070a17]/80 p-3 pl-10 outline-none focus:border-indigo-400 transition-all text-slate-100 placeholder:font-sans placeholder:text-slate-500"
                  />
                </div>
              </div>

              <CINDecoderPreview
                cin={regNumber}
                compact
                checking={checkingCrn}
                authoritativeResult={crnVerification}
              />
            </div>
          )}

          {/* INSTITUTION FIELDS */}
          {role === 'INSTITUTION' && (
            <div className="space-y-4 border-t border-border/40 pt-4 animate-in fade-in slide-in-from-top-1 duration-200">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-muted-foreground uppercase">
                  Institution Name
                </label>
                <div className="relative">
                  <Landmark className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground/60" />
                  <input
                    type="text"
                    required
                    value={institutionName}
                    onChange={(e) => setInstitutionName(e.target.value)}
                    placeholder="Institution Name"
                    className="w-full text-sm rounded-xl border border-indigo-400/20 bg-[#070a17]/80 p-3 pl-10 outline-none focus:border-indigo-400 transition-all text-slate-100 placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-muted-foreground uppercase">
                  Short Description / Scope
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Description / Scope"
                  className="w-full text-sm rounded-xl border border-indigo-400/20 bg-[#070a17]/80 p-3 outline-none focus:border-indigo-400 transition-all text-slate-100 placeholder:text-slate-500"
                />
              </div>
            </div>
          )}

          {/* Submit Onboarding */}
          <button
            type="submit"
            disabled={
              loading ||
              (role === 'STARTUP' && (checkingCrn || !crnVerification?.valid))
            }
            className="w-full inline-flex items-center justify-center px-4 h-11 text-sm font-bold text-primary-foreground bg-primary hover:bg-primary/95 rounded-xl transition-all shadow-md shadow-primary/10 disabled:opacity-50 disabled:cursor-not-allowed mt-2"
          >
            {loading ? (
              <>
                <Loader2 className="animate-spin mr-2 h-4 w-4" />
                Registering Account...
              </>
            ) : (
              <>
                Complete Onboarding
                <ArrowRight className="ml-2 h-4 w-4" />
              </>
            )}
          </button>
        </form>

        {/* Footer Login Prompt */}
        <div className="text-center pt-2 text-xs text-muted-foreground border-t border-border/40 mt-6 space-y-2">
          <div>
            Already have an account?{' '}
            <Link href="/login" className="text-primary hover:underline font-semibold">
              Log in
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
