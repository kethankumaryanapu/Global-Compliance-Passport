'use client';

import { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Calendar,
  QrCode,
  Download,
  Share2,
  Clipboard,
  Lock,
  Clock,
  Cpu,
  RefreshCw,
  Code2,
  Zap,
  AlertTriangle,
  X,
  KeyRound,
  ChevronDown,
  ChevronUp,
  Check,
  CheckCircle2,
} from 'lucide-react';
import { toast } from 'sonner';
import { verifyW3CCredential, VerifyCredentialResponse } from '@/lib/gcpBackend';
import VerifiedPassportBadge from '@/components/VerifiedPassportBadge';
import { GlassSelect, StatutoryIdPill } from '@/components/ui/PortalPrimitives';

const SELECTABLE_DISCLOSURE_FIELDS = [
  { key: 'companyName', label: 'Company Name' },
  { key: 'registrationNumber', label: 'Registration Number (CIN)' },
  { key: 'passportStatus', label: 'Passport Verification Status' },
  { key: 'entityType', label: 'Corporate Entity Type' },
  { key: 'gstin', label: 'GSTIN' },
  { key: 'pan', label: 'Company PAN' },
  { key: 'cin', label: 'MCA CIN' },
  { key: 'rbi_fema_compliant', label: 'RBI / FEMA Status' },
  { key: 'dins_verified', label: 'Director DINs Verified' },
  { key: 'acra_uen', label: 'ACRA UEN (SG)' },
  { key: 'irs_ein', label: 'IRS EIN (US)' },
  { key: 'country', label: 'Jurisdiction' },
  { key: 'industry', label: 'Industry Sector' },
];

const EXPIRY_OPTIONS = [
  { label: '15 mins', minutes: 15 },
  { label: '30 mins', minutes: 30 },
  { label: '60 mins (1 hr)', minutes: 60 },
  { label: '24 hours', minutes: 1440 },
  { label: '7 days', minutes: 10080 },
];

export interface PassportData {
  passportId: string;
  companyName: string;
  regNumber: string;
  entityType?: string;
  industrySector?: string;
  status: string;
  verifiedCount?: number;
  requiredCount?: number;
  digitalSignature: string;
  vcId?: string | null;
  w3cVc?: Record<string, any> | null;
  signatureAlgorithm?: string | null;
  verificationLatencyMs?: number | null;
  backendSynced?: boolean;
  generatedAt: string;
  expiresAt: string;
  verifiedDocs: string[];
}

interface PassportQRProps {
  passport: PassportData;
}

export default function PassportQR({ passport: initialPassport }: PassportQRProps) {
  const [passport, setPassport] = useState<PassportData>(initialPassport);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareEmail, setShareEmail] = useState('auditor@mas.gov.sg');
  const [expiryMinutes, setExpiryMinutes] = useState<number>(15);
  const [disclosedFields, setDisclosedFields] = useState<string[]>([
    'companyName',
    'registrationNumber',
    'passportStatus',
    'entityType',
    'cin',
  ]);
  const [mintedToken, setMintedToken] = useState<string | null>(null);
  const [mintingToken, setMintingToken] = useState(false);
  const [tokenCopied, setTokenCopied] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
  const [showJsonLd, setShowJsonLd] = useState(true);
  const [jsonCopied, setJsonCopied] = useState(false);
  const [copied, setCopied] = useState(false);

  const [verifyingCrypto, setVerifyingCrypto] = useState(false);
  const [verifyTestResult, setVerifyTestResult] = useState<VerifyCredentialResponse | null>(null);
  const [wasTamperSimulation, setWasTamperSimulation] = useState(false);

  useEffect(() => {
    setPassport(initialPassport);
  }, [initialPassport]);

  const activeAlgorithm =
    passport.signatureAlgorithm === 'HMAC-SHA256' ? 'HMAC-SHA256' : 'RSA-PSS';
  const isPassportVerified = passport.status === 'VERIFIED';
  const verifiedCount = passport.verifiedCount ?? passport.verifiedDocs?.length ?? 0;
  const requiredCount = passport.requiredCount ?? Math.max(verifiedCount, 1);

  const passportUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/verify` : '';

  const handleCopyLink = () => {
    navigator.clipboard.writeText(passportUrl);
    setCopied(true);
    toast.success('Auditor verification portal link copied!');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyJsonLd = () => {
    if (!passport.w3cVc) return;
    navigator.clipboard.writeText(JSON.stringify(passport.w3cVc, null, 2));
    setJsonCopied(true);
    toast.success('W3C Verifiable Credential JSON-LD copied!');
    setTimeout(() => setJsonCopied(false), 2000);
  };

  const handleCopyToken = () => {
    if (!mintedToken) return;
    navigator.clipboard.writeText(mintedToken);
    setTokenCopied(true);
    toast.success('T_share token copied to clipboard!');
    setTimeout(() => setTokenCopied(false), 2000);
  };

  const toggleDisclosedField = (fieldKey: string) => {
    setDisclosedFields((prev) =>
      prev.includes(fieldKey) ? prev.filter((k) => k !== fieldKey) : [...prev, fieldKey]
    );
  };

  const handleSwitchAlgorithm = async (targetAlg: 'RSA-PSS' | 'HMAC-SHA256') => {
    try {
      setRefreshing(true);
      setVerifyTestResult(null);
      const res = await fetch('/api/passport', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ algorithm: targetAlg }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to issue W3C VC');
      }
      if (data.passport) {
        setPassport(data.passport);
      }
      toast.success(
        `Issued W3C VC with ${targetAlg === 'RSA-PSS' ? 'RSA-PSS-2048' : 'HMAC-SHA256'} (${
          data.passport?.verificationLatencyMs?.toFixed(2) ?? '—'
        } ms)`
      );
    } catch (error: any) {
      toast.error(error.message || 'Failed to switch signing algorithm');
    } finally {
      setRefreshing(false);
    }
  };

  const handleRunVerification = async (tamper: boolean) => {
    if (!passport.w3cVc) {
      toast.error('Issue or sync a W3C Verifiable Credential first (ensure FastAPI is running on :8000).');
      return;
    }

    try {
      setVerifyingCrypto(true);
      setWasTamperSimulation(tamper);

      const candidateDoc = JSON.parse(JSON.stringify(passport.w3cVc));
      if (tamper) {
        candidateDoc.credentialSubject = {
          ...(candidateDoc.credentialSubject || {}),
          passportStatus: 'TAMPERED_FORGED_VERIFIED',
          registrationNumber: 'U00000FAKE000000',
        };
      }

      const res = await verifyW3CCredential({
        vc_id: passport.vcId || undefined,
        vc_document: candidateDoc,
        verifier_id: tamper
          ? 'did:gcp:verifier:tamper-simulator'
          : 'did:gcp:verifier:authenticity-check',
      });

      setVerifyTestResult(res);
      if (res.tamper_detected || res.status === 'TAMPERED') {
        toast.error(`TAMPER DETECTED in ${res.latency_ms.toFixed(2)} ms — payload hash/signature rejected!`);
      } else if (res.valid) {
        toast.success(`W3C VC verified VALID in ${res.latency_ms.toFixed(2)} ms!`);
      } else {
        toast.warning(`Credential status: ${res.status}`);
      }
    } catch (error: any) {
      toast.error(error.message || 'Cryptographic verification request failed');
    } finally {
      setVerifyingCrypto(false);
    }
  };

  const handleShareSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = shareEmail.trim() || 'auditor@sandbox.gcp';
    if (disclosedFields.length === 0) {
      toast.error('Select at least one disclosure field to share.');
      return;
    }

    try {
      setMintingToken(true);
      const response = await fetch('/api/passport/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientEmail: targetEmail,
          accessMinutes: expiryMinutes,
          disclosedFields,
          algorithm: activeAlgorithm,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Failed to mint T_share token');
      }

      setMintedToken(data.tokenString || null);
      toast.success(
        `Minted T_share token (${disclosedFields.length} fields, expires in ${expiryMinutes} mins)!`
      );
    } catch (error: any) {
      toast.error(error.message || 'Failed to generate T_share token');
    } finally {
      setMintingToken(false);
    }
  };

  const triggerDownload = () => {
    toast.success('Generating secure PDF export...');
    setTimeout(() => {
      const printWindow = window.open('', '_blank');
      if (printWindow) {
        printWindow.document.write(`
          <html>
            <head>
              <title>Global Compliance Passport - ${passport.companyName}</title>
              <style>
                body { font-family: Arial, sans-serif; padding: 40px; color: #111; }
                .card { border: 2px solid #ccc; border-radius: 12px; padding: 30px; margin-bottom: 20px; max-width: 650px; }
                .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #333; padding-bottom: 15px; }
                .badge { font-size: 16px; font-weight: bold; padding: 8px 14px; border-radius: 999px; background: ${isPassportVerified ? '#d1fae5' : '#fef3c7'}; color: ${isPassportVerified ? '#065f46' : '#92400e'}; }
                .details { margin-top: 20px; line-height: 1.6; }
                .signature { font-family: 'Courier New', Courier, monospace; margin-top: 30px; border-top: 1px dashed #333; padding-top: 10px; }
              </style>
            </head>
            <body>
              <div class="card">
                <div class="header">
                  <div>
                    <h2>GLOBAL COMPLIANCE PASSPORT</h2>
                    <p>Passport ID: ${passport.passportId}</p>
                  </div>
                  <div class="badge">${isPassportVerified ? '✓ VERIFIED' : `${verifiedCount} of ${requiredCount} Docs Verified`}</div>
                </div>
                <div class="details">
                  <p><strong>Company Name:</strong> ${passport.companyName}</p>
                  <p><strong>Registration Number (CIN):</strong> ${passport.regNumber}</p>
                  <p><strong>Entity Type:</strong> ${passport.entityType || 'Corporate Entity'}</p>
                  <p><strong>W3C VC ID:</strong> ${passport.vcId || 'N/A'}</p>
                  <p><strong>Signature Algorithm:</strong> ${activeAlgorithm}</p>
                  <p><strong>Verification Latency:</strong> ${passport.verificationLatencyMs ?? 'N/A'} ms</p>
                  <p><strong>Expires On:</strong> ${new Date(passport.expiresAt).toLocaleDateString()}</p>
                  <p><strong>Verified Credentials:</strong> ${passport.verifiedDocs.join(', ') || 'None'}</p>
                </div>
                <div class="signature">
                  <p>Cryptographic Proof Signature:</p>
                  <p style="font-size: 11px; word-break: break-all;">${passport.digitalSignature}</p>
                </div>
              </div>
              <script>window.print();</script>
            </body>
          </html>
        `);
        printWindow.document.close();
      }
    }, 500);
  };

  return (
    <div className="space-y-6">
      {/* Visual Identity Passport Card */}
      <div
        className={`relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0e1530] via-[#090d1b] to-[#050812] text-white p-8 border shadow-[0_20px_50px_rgba(2,5,18,0.85)] transition-all duration-300 ${
          isPassportVerified
            ? 'border-emerald-400/45 shadow-[0_0_40px_rgba(16,185,129,0.14)]'
            : 'border-indigo-400/25 hover:border-indigo-400/45'
        }`}
      >
        <div
          className={`absolute top-0 right-0 -mt-10 -mr-10 h-48 w-48 rounded-full blur-3xl pointer-events-none ${
            isPassportVerified ? 'bg-emerald-500/20' : 'bg-indigo-500/18'
          }`}
        />

        {/* Card Header */}
        <div className="flex flex-wrap justify-between items-start gap-4">
          <div className="space-y-1.5">
            <span className="text-xs uppercase font-bold tracking-widest text-indigo-300/90">
              W3C Verifiable Credential v1.1 • Digital Identity
            </span>
            <h2 className="text-2xl font-extrabold tracking-tight">Global Compliance Passport</h2>
            {passport.vcId && <StatutoryIdPill label="VC" value={passport.vcId} />}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 text-xs font-bold uppercase px-3 py-1 rounded-full flex items-center space-x-1.5">
              <KeyRound className="h-3 w-3" />
              <span>{activeAlgorithm === 'RSA-PSS' ? 'RSA-PSS-2048' : 'HMAC-SHA256 FALLBACK'}</span>
            </span>

            <span className="bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-bold px-3 py-1 rounded-full flex items-center space-x-1">
              <Zap className="h-3 w-3" />
              <span>
                {passport.verificationLatencyMs != null
                  ? `${passport.verificationLatencyMs.toFixed(2)} ms (< 15 ms)`
                  : 'Syncing...'}
              </span>
            </span>

            <VerifiedPassportBadge
              status={passport.status}
              variant="pill"
              showNonVerified
            />
          </div>
        </div>

        {/* Passport Content / Binary Verified Shield */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-8 border-t border-indigo-400/15 pt-6">
          <div className="space-y-4 md:col-span-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-slate-400 uppercase font-semibold tracking-wider">Registered Entity</p>
                <p className="text-lg font-bold text-white mt-0.5">{passport.companyName}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400 uppercase font-semibold tracking-wider">Registration Number (CIN)</p>
                <div className="mt-1">
                  <StatutoryIdPill value={passport.regNumber} />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-indigo-400/10 pt-3">
              <div>
                <p className="text-xs text-slate-400 uppercase font-semibold tracking-wider">Passport ID</p>
                <div className="mt-1">
                  <StatutoryIdPill value={passport.passportId} />
                </div>
              </div>
              <div>
                <p className="text-xs text-slate-400 uppercase font-semibold tracking-wider">Cryptographic Verification</p>
                <p className="text-sm font-bold text-emerald-400 flex items-center mt-1.5">
                  <Cpu className="h-3.5 w-3.5 text-emerald-400 mr-1.5" />
                  {passport.verificationLatencyMs != null
                    ? `Verified in ${passport.verificationLatencyMs.toFixed(2)} ms`
                    : 'Awaiting Backend Sync'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 border-t border-white/5 pt-3">
              <div>
                <p className="text-xs text-zinc-500 uppercase font-semibold">Issuance Date</p>
                <p className="text-sm font-medium flex items-center mt-0.5">
                  <Calendar className="h-3.5 w-3.5 text-zinc-500 mr-1.5" />
                  {new Date(passport.generatedAt).toLocaleDateString()}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 uppercase font-semibold">Credential Expiry</p>
                <p className="text-sm font-medium flex items-center mt-0.5">
                  <Calendar className="h-3.5 w-3.5 text-zinc-500 mr-1.5" />
                  {new Date(passport.expiresAt).toLocaleDateString()}
                </p>
              </div>
            </div>
          </div>

          {/* Binary Verified Compliance Passport Shield Symbol */}
          <div className="flex flex-col items-center justify-center md:border-l border-white/5 md:pl-6 text-center space-y-3">
            {isPassportVerified ? (
              <>
                <div className="h-24 w-24 rounded-full bg-emerald-500/20 border-2 border-emerald-400/70 shadow-lg shadow-emerald-500/30 flex items-center justify-center animate-in zoom-in-95 duration-300">
                  <ShieldCheck className="h-12 w-12 text-emerald-300" />
                </div>
                <div className="space-y-1 flex flex-col items-center">
                  <VerifiedPassportBadge
                    status="VERIFIED"
                    variant="compact"
                    label="Verified Compliance Passport"
                  />
                  <p className="text-xs text-zinc-300 font-medium">
                    {verifiedCount} of {requiredCount} Mandatory Docs Approved
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="h-24 w-24 rounded-full bg-amber-500/15 border-2 border-amber-400/50 flex items-center justify-center">
                  <ShieldAlert className="h-12 w-12 text-amber-300" />
                </div>
                <div className="space-y-0.5">
                  <p className="text-sm font-extrabold uppercase tracking-wider text-amber-300">
                    {passport.status === 'REVOKED' ? 'Passport Revoked' : 'Pending Verification'}
                  </p>
                  <p className="text-xs text-zinc-300 font-semibold">
                    {verifiedCount} of {requiredCount} Required Documents Verified
                  </p>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Cryptographic Footprint / Signature */}
        <div className="mt-6 border-t border-indigo-400/15 pt-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <p className="text-xs text-slate-400 uppercase font-semibold tracking-wider">
              W3C Proof Hash ({activeAlgorithm})
            </p>
            <StatutoryIdPill value={passport.digitalSignature} truncateMiddle />
          </div>
          <div
            className="bg-white p-1.5 rounded-lg flex items-center justify-center w-12 h-12 shadow-md hover:scale-105 transition-transform duration-200 shrink-0"
            title="Scan to Verify"
          >
            <QrCode className="h-9 w-9 text-black" />
          </div>
        </div>
      </div>

      {/* Primary Action Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => setShareModalOpen(true)}
          className="flex-1 min-w-[200px] inline-flex items-center justify-center px-4 h-11 text-base font-semibold text-primary-foreground bg-primary hover:bg-primary/95 rounded-2xl transition-all shadow-md shadow-primary/20"
        >
          <Share2 className="mr-2 h-4 w-4" />
          Generate T_share Token (Selective Disclosure)
        </button>

        <button
          onClick={() => handleRunVerification(true)}
          disabled={verifyingCrypto}
          className="inline-flex items-center justify-center px-4 h-11 text-base font-semibold border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-2xl transition-all disabled:opacity-50"
        >
          <ShieldAlert className="mr-2 h-4 w-4" />
          Simulate Tamper Test
        </button>

        <button
          onClick={() => handleRunVerification(false)}
          disabled={verifyingCrypto}
          className="inline-flex items-center justify-center px-4 h-11 text-base font-semibold border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 rounded-2xl transition-all disabled:opacity-50"
        >
          <ShieldCheck className="mr-2 h-4 w-4" />
          Verify Authentic VC
        </button>

        <button
          onClick={triggerDownload}
          className="inline-flex items-center justify-center px-4 h-11 text-base font-semibold border border-border bg-card/30 hover:bg-card/75 rounded-2xl transition-all text-foreground"
        >
          <Download className="mr-2 h-4 w-4" />
          Export PDF
        </button>
      </div>

      {/* Cryptographic Controls & Tamper Test Feedback */}
      <div className="glass-card rounded-3xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/40">
          <div>
            <h3 className="text-base font-bold text-foreground flex items-center gap-2">
              <Code2 className="h-4 w-4 text-primary" />
              <span>Cryptography Engine &amp; Live W3C VC JSON-LD</span>
            </h3>
            <p className="text-sm text-muted-foreground mt-0.5">
              Toggle between RSA-PSS-2048 and HMAC-SHA256 fallback or run live tamper-detection tests.
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-zinc-950/50 border border-border/60 shrink-0">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => handleSwitchAlgorithm('RSA-PSS')}
              className={`px-3 py-1.5 rounded-lg text-sm font-bold transition-all flex items-center gap-1.5 ${
                activeAlgorithm === 'RSA-PSS'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {refreshing && activeAlgorithm !== 'RSA-PSS' && (
                <RefreshCw className="h-3 w-3 animate-spin" />
              )}
              <span>RSA-PSS-2048</span>
            </button>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => handleSwitchAlgorithm('HMAC-SHA256')}
              className={`px-3 py-1.5 rounded-lg text-sm font-bold transition-all flex items-center gap-1.5 ${
                activeAlgorithm === 'HMAC-SHA256'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {refreshing && activeAlgorithm !== 'HMAC-SHA256' && (
                <RefreshCw className="h-3 w-3 animate-spin" />
              )}
              <span>HMAC-SHA256 Fallback</span>
            </button>
          </div>
        </div>

        {verifyTestResult && (
          <div
            className={`rounded-2xl p-4 border animate-in fade-in duration-200 ${
              verifyTestResult.tamper_detected || verifyTestResult.status === 'TAMPERED'
                ? 'bg-rose-500/10 border-rose-500/40 text-rose-200'
                : verifyTestResult.valid
                ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                : 'bg-amber-500/10 border-amber-500/40 text-amber-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-sm">
                {verifyTestResult.tamper_detected || verifyTestResult.status === 'TAMPERED' ? (
                  <>
                    <AlertTriangle className="h-4 w-4 text-rose-400" />
                    <span className="text-rose-400 uppercase tracking-wider">
                      TAMPERED — 100% Tamper Detection Triggered
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    <span className="text-emerald-400 uppercase tracking-wider">
                      {verifyTestResult.status} — Signature &amp; Payload Hash Verified
                    </span>
                  </>
                )}
              </div>
              <span className="text-[13px] font-mono px-2.5 py-0.5 rounded-full bg-black/30 border border-white/10">
                Latency: {verifyTestResult.latency_ms.toFixed(4)} ms ({verifyTestResult.algorithm_used})
              </span>
            </div>
            <p className="text-sm mt-2 opacity-90">
              {wasTamperSimulation
                ? 'Simulated in-memory mutation of credentialSubject.passportStatus & registrationNumber: '
                : ''}
              {verifyTestResult.reason}
            </p>
            {verifyTestResult.computed_hash && (
              <p className="text-xs font-mono mt-1.5 opacity-75 break-all">
                Computed SHA-256: {verifyTestResult.computed_hash}
              </p>
            )}
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowJsonLd(!showJsonLd)}
              className="text-sm font-semibold text-muted-foreground hover:text-foreground flex items-center gap-1.5"
            >
              {showJsonLd ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              <span>W3C Verifiable Credential JSON-LD Payload</span>
            </button>
            {passport.w3cVc && (
              <button
                type="button"
                onClick={handleCopyJsonLd}
                className="text-[13px] font-semibold text-primary hover:underline flex items-center gap-1"
              >
                {jsonCopied ? <Check className="h-3 w-3" /> : <Clipboard className="h-3 w-3" />}
                <span>{jsonCopied ? 'Copied' : 'Copy JSON-LD'}</span>
              </button>
            )}
          </div>

          {showJsonLd && (
            <pre className="rounded-2xl bg-zinc-950/80 border border-border/50 p-4 text-[13px] font-mono text-indigo-200 overflow-x-auto max-h-80 leading-relaxed">
              {passport.w3cVc
                ? JSON.stringify(passport.w3cVc, null, 2)
                : '// W3C Verifiable Credential pending backend sync. Start FastAPI on :8000 and click RSA-PSS-2048.'}
            </pre>
          )}
        </div>
      </div>

      {/* Selective Disclosure T_share Token Generator Modal */}
      {shareModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-2xl glass rounded-3xl border border-border shadow-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-border/40">
              <div className="space-y-0.5">
                <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                  <Lock className="h-4 w-4 text-primary" />
                  <span>Selective Disclosure T_share Token Generator</span>
                </h3>
                <p className="text-sm text-muted-foreground">
                  Whitelist only the attributes an external auditor may inspect; all other fields remain withheld.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-white/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleShareSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-sm font-semibold text-muted-foreground uppercase">
                    Auditor / Institution Email
                  </label>
                  <input
                    type="email"
                    required
                    value={shareEmail}
                    onChange={(e) => setShareEmail(e.target.value)}
                    placeholder="auditor@mas.gov.sg"
                    className="w-full text-sm rounded-xl border border-border bg-zinc-950/50 px-3 py-2.5 outline-none focus:border-primary text-foreground"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-slate-400 uppercase">
                    Token Expiry Timer
                  </label>
                  <GlassSelect
                    value={String(expiryMinutes)}
                    onChange={(v) => setExpiryMinutes(Number(v))}
                    options={EXPIRY_OPTIONS.map((opt) => ({
                      value: String(opt.minutes),
                      label: opt.label,
                    }))}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-sm font-semibold text-muted-foreground uppercase">
                    Select Fields to Disclose ({disclosedFields.length} selected)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDisclosedFields(
                        disclosedFields.length === SELECTABLE_DISCLOSURE_FIELDS.length
                          ? ['companyName', 'passportStatus']
                          : SELECTABLE_DISCLOSURE_FIELDS.map((f) => f.key)
                      )
                    }
                    className="text-[13px] text-primary hover:underline font-semibold"
                  >
                    {disclosedFields.length === SELECTABLE_DISCLOSURE_FIELDS.length
                      ? 'Minimal Subset'
                      : 'Select All'}
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {SELECTABLE_DISCLOSURE_FIELDS.map((field) => {
                    const checked = disclosedFields.includes(field.key);
                    return (
                      <label
                        key={field.key}
                        className={`flex items-center space-x-2 text-sm px-3 py-2 rounded-xl border cursor-pointer transition-colors ${
                          checked
                            ? 'border-primary/60 bg-primary/15 text-foreground font-semibold'
                            : 'border-border/50 bg-zinc-950/30 text-muted-foreground'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDisclosedField(field.key)}
                          className="accent-primary"
                        />
                        <span className="truncate">{field.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-zinc-950/40 border border-border/40 text-sm">
                <span className="text-muted-foreground truncate">
                  Public Auditor Portal: <span className="font-mono text-foreground">{passportUrl}</span>
                </span>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="px-2.5 py-1 rounded-lg bg-secondary text-sm font-semibold hover:bg-secondary/80 shrink-0 flex items-center gap-1"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Clipboard className="h-3 w-3" />}
                  <span>{copied ? 'Copied' : 'Copy URL'}</span>
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShareModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold rounded-xl border border-border text-muted-foreground hover:text-foreground"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={mintingToken}
                  className="inline-flex items-center px-5 py-2 text-sm font-bold text-primary-foreground bg-primary hover:bg-primary/95 rounded-xl transition-all shadow-sm disabled:opacity-50"
                >
                  {mintingToken ? (
                    <>
                      <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      Minting T_share...
                    </>
                  ) : (
                    <>
                      <Lock className="mr-1.5 h-3.5 w-3.5" />
                      Mint T_share Token
                    </>
                  )}
                </button>
              </div>
            </form>

            {mintedToken && (
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2.5 animate-in fade-in duration-200">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-bold uppercase text-emerald-400 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4" />
                    Signed T_share Token Ready ({expiryMinutes} min TTL)
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyToken}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-sm font-bold transition-colors"
                  >
                    {tokenCopied ? <Check className="h-3.5 w-3.5" /> : <Clipboard className="h-3.5 w-3.5" />}
                    <span>{tokenCopied ? 'Copied Token' : 'Copy T_share Token'}</span>
                  </button>
                </div>
                <p className="text-xs font-mono text-zinc-200 break-all bg-black/40 p-3 rounded-xl border border-white/10 select-all">
                  {mintedToken}
                </p>
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  Paste this token into the Institution Portal or /verify to demonstrate sub-15 ms selective disclosure.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
