'use client';

import { useState, useRef, useEffect, useMemo } from 'react';
import { UploadCloud, FileText, Loader2, CheckCircle2, ShieldAlert, X } from 'lucide-react';
import { toast } from 'sonner';
import type { RequiredDocumentSpec } from '@/lib/cinParser';
import { normalizeDocTypeCode } from '@/lib/passportStatus';
import { generateImagePreviewDataUrl } from '@/lib/clientImagePreview';
import { extractBrowserDocumentText } from '@/lib/clientOcr';
import { GlassSelect, type GlassSelectOption } from '@/components/ui/PortalPrimitives';

interface Step1VerdictResult {
  ok: boolean;
  verdict: 'ACCEPTED' | 'REJECTED' | 'ERROR';
  slotLabel?: string;
  fileName?: string;
  message: string;
  detectedId?: string | null;
  checks?: Array<{ label: string; passed: boolean; detail?: string }>;
}

interface DocumentUploadZoneProps {
  onUploadSuccess: () => void | Promise<void>;
  requiredDocuments?: RequiredDocumentSpec[];
  selectedSlotType?: string;
  uploadedDocuments?: any[];
  disabled?: boolean;
  disabledMessage?: string;
}

const FALLBACK_DOCUMENT_TYPES = [
  { value: 'INCORPORATION', label: 'Certificate of Incorporation (COI)', badge: 'Layer 1' },
  { value: 'MOA_AOA', label: 'Memorandum & Articles of Association (MOA/AOA)', badge: 'Layer 1' },
  { value: 'PAN', label: 'Company PAN', badge: 'Layer 2' },
  { value: 'GST', label: 'GST Certificate', badge: 'Layer 2' },
  { value: 'BOARD_RESOLUTION', label: 'Share Certificates / Board Resolution', badge: 'Layer 1' },
  { value: 'FSSAI', label: 'FSSAI License', badge: 'Layer 3' },
  { value: 'STPI_SHOPS', label: 'Shops & Establishment / STPI Registration', badge: 'Layer 3' },
  { value: 'KYC', label: 'Director KYC (DIN)', badge: 'KYC' },
  { value: 'OTHER', label: 'Other Supporting Document', badge: 'Other' },
];

export default function DocumentUploadZone({
  onUploadSuccess,
  requiredDocuments = [],
  selectedSlotType,
  uploadedDocuments = [],
  disabled = false,
  disabledMessage,
}: DocumentUploadZoneProps) {
  const resolveSlotStatus = (slotType: string): GlassSelectOption['status'] => {
    const targetNorm = normalizeDocTypeCode(slotType);
    const matching = uploadedDocuments.filter(
      (d) => normalizeDocTypeCode(d.type) === targetNorm
    );
    if (matching.length === 0) return 'required';
    if (matching.some((d) => d.status === 'VERIFIED' || d.status === 'Verified')) return 'verified';
    if (matching.some((d) => d.status === 'PENDING_ADMIN_REVIEW' || d.status === 'AUTHENTIC')) {
      return 'step1_passed';
    }
    if (matching.some((d) => d.status === 'PROCESSING' || d.status === 'UPLOADED')) {
      return 'pending';
    }
    if (
      matching.some(
        (d) => d.status === 'AUTO_REJECTED' || d.status === 'REJECTED' || d.status === 'FAILED'
      )
    ) {
      return 'rejected';
    }
    return 'required';
  };

  const options: GlassSelectOption[] = useMemo(() => {
    if (requiredDocuments.length > 0) {
      return [
        ...requiredDocuments.map((r) => ({
          value: r.type,
          label: r.label,
          badge: `Layer ${r.layer}`,
          status: resolveSlotStatus(r.type),
        })),
        {
          value: 'KYC',
          label: 'Director KYC (DIN / National ID)',
          badge: 'KYC',
          status: resolveSlotStatus('KYC'),
        },
        {
          value: 'OTHER',
          label: 'Other Supporting PDF / Image',
          badge: 'Other',
          status: resolveSlotStatus('OTHER'),
        },
      ];
    }
    return FALLBACK_DOCUMENT_TYPES.map((item) => ({
      ...item,
      status: resolveSlotStatus(item.value),
    }));
  }, [requiredDocuments, uploadedDocuments]);

  const [docType, setDocType] = useState<string>(selectedSlotType || options[0]?.value || 'GST');
  const [dragActive, setDragActive] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [uploadStep, setUploadStep] = useState<string>('');
  const [verdictResult, setVerdictResult] = useState<Step1VerdictResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (selectedSlotType) {
      setDocType(selectedSlotType);
    } else if (requiredDocuments.length > 0 && !options.some((o) => o.value === docType)) {
      setDocType(requiredDocuments[0].type);
    }
  }, [selectedSlotType, requiredDocuments]);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const uploadFile = async (file: File) => {
    if (!file || disabled) return;

    const isSupported =
      file.type === 'application/pdf' ||
      file.type.startsWith('image/') ||
      file.type === 'text/plain' ||
      /\.(pdf|png|jpe?g|webp|txt)$/i.test(file.name);

    if (!isSupported) {
      toast.error('Unsupported file format. Please upload PDF, PNG/JPG/WEBP image, or .txt files.');
      return;
    }

    setVerdictResult(null);
    setUploading(true);
    setProgress(10);
    setUploadStep('10% Scanning document text...');

    try {
      const ocrText = await extractBrowserDocumentText(file, (pct) => {
        setProgress(pct);
        setUploadStep(`${pct}% Scanning document text...`);
      });

      setProgress(60);
      setUploadStep('60% Preparing secure preview & payload...');
      const preview = await generateImagePreviewDataUrl(file);

      const formData = new FormData();
      formData.append('file', file);
      formData.append('type', docType);
      formData.append('name', file.name);
      if (ocrText.trim()) {
        formData.append('ocrText', ocrText);
      }
      if (preview) {
        formData.append('previewDataUrl', preview.previewDataUrl);
        formData.append('previewMimeType', preview.previewMimeType);
      }

      setProgress(75);
      setUploadStep('75% Running Step 1 forensics & statutory checks...');

      const response = await fetch('/api/documents/upload', {
        method: 'POST',
        body: formData,
      });

      setProgress(92);
      setUploadStep('92% Updating compliance ledger...');

      const raw = await response.text();
      let data: any = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        data = {
          error: 'Server returned an incomplete response. Refreshing document list...',
        };
      }

      const isRejected =
        response.status === 422 ||
        data.verdict === 'REJECTED' ||
        data.status === 'AUTO_REJECTED';

      if (response.ok && (data.verdict === 'ACCEPTED' || data.ok)) {
        setProgress(100);
        setUploadStep('100% Complete — Step 1 Passed');
        setVerdictResult({
          ok: true,
          verdict: 'ACCEPTED',
          slotLabel: data.slotLabel,
          fileName: file.name,
          message:
            data.message || 'Step 1 Machine Check Passed — Document Added Successfully',
          detectedId: data.detectedId,
          checks: Array.isArray(data.checks) ? data.checks : [],
        });
        toast.success('Step 1 Passed — Document added to your verification locker');
      } else if (isRejected) {
        setProgress(100);
        setUploadStep('100% Complete — Step 1 Rejected');
        const reasonText =
          data.message ||
          data.reasons?.join(' ') ||
          data.step1Report?.reasons?.join(' ') ||
          'Document failed Step 1 verification checks.';
        setVerdictResult({
          ok: false,
          verdict: 'REJECTED',
          slotLabel: data.slotLabel,
          fileName: file.name,
          message: reasonText,
          detectedId: data.detectedId,
          checks: Array.isArray(data.checks) ? data.checks : [],
        });
        toast.error(`Auto-Rejected: ${reasonText}`);
      } else {
        throw new Error(data.error || data.message || 'Failed to upload document');
      }
    } catch (error: any) {
      console.error(error);
      const errMsg = error?.message || 'File upload failed';
      setVerdictResult({
        ok: false,
        verdict: 'ERROR',
        fileName: file.name,
        message: errMsg,
      });
      toast.error(errMsg);
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      try {
        await onUploadSuccess();
      } catch {
        // Ignore refresh error
      }
      setUploading(false);
      setProgress(0);
      setUploadStep('');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (disabled) return;
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      uploadFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      uploadFile(e.target.files[0]);
    }
  };

  return (
    <div className="glass-card rounded-3xl p-6 relative">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold text-slate-100">
          Step 1: Machine Authenticity Upload Center
        </h3>
        <span className="text-xs font-bold uppercase px-2.5 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-300">
          CIN-Driven Slots
        </span>
      </div>

      <div className="mb-4">
        <label className="block text-[13px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
          Target Required Document Slot
        </label>
        <GlassSelect
          value={docType}
          onChange={(val) => {
            setDocType(val);
            setVerdictResult(null);
          }}
          options={options}
          disabled={uploading || disabled}
          placeholder="Choose compliance document slot"
        />
      </div>

      {verdictResult && !uploading && (
        <div
          className={`mb-4 rounded-2xl p-4 border transition-all ${
            verdictResult.ok
              ? 'bg-emerald-950/35 border-emerald-400/40 text-emerald-100'
              : 'bg-rose-950/35 border-rose-400/40 text-rose-100'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              {verdictResult.ok ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <p className="text-sm font-bold">
                  {verdictResult.ok
                    ? 'Step 1 Machine Check Passed — Document Added Successfully'
                    : 'Auto-Rejected by Step 1 Machine Check'}
                </p>
                <p className="text-xs text-slate-200/90 leading-relaxed">
                  {verdictResult.message}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                  {verdictResult.slotLabel && (
                    <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 font-medium">
                      Slot: {verdictResult.slotLabel}
                    </span>
                  )}
                  {verdictResult.detectedId && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 font-mono text-emerald-200">
                      ID: {verdictResult.detectedId}
                    </span>
                  )}
                  {verdictResult.fileName && (
                    <span className="text-slate-300/80 truncate max-w-[220px]">
                      {verdictResult.fileName}
                    </span>
                  )}
                </div>
                {verdictResult.checks && verdictResult.checks.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-2">
                    {verdictResult.checks.map((chk, idx) => (
                      <div
                        key={idx}
                        className={`text-[11px] px-2.5 py-1 rounded-lg border flex items-center gap-1.5 ${
                          chk.passed
                            ? 'bg-emerald-500/10 border-emerald-400/25 text-emerald-200'
                            : 'bg-rose-500/10 border-rose-400/25 text-rose-200'
                        }`}
                      >
                        <span className="font-bold">{chk.passed ? '✓' : '✕'}</span>
                        <span className="truncate" title={chk.detail || chk.label}>
                          {chk.label}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setVerdictResult(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/10 transition"
              aria-label="Dismiss Step 1 verdict"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {!verdictResult.ok && !disabled && (
            <div className="mt-3 pt-2.5 border-t border-rose-400/20 flex items-center justify-end">
              <button
                type="button"
                onClick={() => {
                  setVerdictResult(null);
                  fileInputRef.current?.click();
                }}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-100 transition"
              >
                Try Another File
              </button>
            </div>
          )}
        </div>
      )}

      <div
        onDragEnter={disabled ? undefined : handleDrag}
        onDragOver={disabled ? undefined : handleDrag}
        onDragLeave={disabled ? undefined : handleDrag}
        onDrop={disabled ? undefined : handleDrop}
        onClick={uploading || disabled ? undefined : () => fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-2xl p-8 flex flex-col items-center justify-center transition-all duration-200 min-h-52 ${
          disabled
            ? 'border-rose-500/30 bg-rose-950/15 opacity-70 cursor-not-allowed'
            : dragActive
            ? 'border-indigo-400 bg-indigo-500/10 shadow-[0_0_25px_rgba(99,102,241,0.18)] cursor-pointer'
            : 'border-indigo-400/25 bg-[#070b18]/50 hover:border-indigo-400/55 hover:bg-indigo-500/5 cursor-pointer'
        } ${uploading ? 'pointer-events-none' : ''}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept=".pdf,image/*,.txt,text/plain"
          disabled={disabled}
          onChange={handleChange}
        />

        {disabled ? (
          <div className="text-center space-y-2 max-w-md">
            <p className="text-base font-bold text-rose-300">Document Uploads Locked</p>
            <p className="text-sm text-slate-400">
              {disabledMessage || 'Uploads are temporarily locked for this entity.'}
            </p>
          </div>
        ) : uploading ? (
          <div className="w-full text-center space-y-4">
            <div className="flex justify-center text-indigo-400">
              <Loader2 className="h-10 w-10 animate-spin" />
            </div>
            <div className="space-y-1">
              <p className="text-base font-semibold text-slate-100">{uploadStep}</p>
              <p className="text-sm text-slate-400">{progress}% complete</p>
            </div>
            <div className="w-full bg-slate-800 rounded-full h-1.5 max-w-xs mx-auto overflow-hidden">
              <div
                className="bg-gradient-to-r from-indigo-400 to-emerald-400 h-full rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="text-center space-y-3">
            <div className="flex justify-center">
              <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-400/25">
                <UploadCloud className="h-9 w-9 text-indigo-300" />
              </div>
            </div>
            <div>
              <p className="text-base font-semibold text-slate-100">
                Drag &amp; drop document here, or{' '}
                <span className="text-indigo-300 underline decoration-indigo-400/50 underline-offset-4">
                  browse files
                </span>
              </p>
              <p className="text-sm text-slate-400 mt-1 max-w-lg mx-auto">
                Automated Step 1 verifies magic bytes, PDF/ELA tampering, statutory checksums (Mod-36 GSTIN, PAN, CIN, FSSAI), and global duplicates.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {['PNG', 'JPG', 'PDF', 'TXT'].map((fmt) => (
                <span
                  key={fmt}
                  className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-[#0c1122] border border-indigo-400/25 text-indigo-200"
                >
                  {fmt}
                </span>
              ))}
              <span className="inline-flex items-center space-x-1.5 text-[13px] text-emerald-300/90 bg-emerald-500/10 border border-emerald-400/25 px-2.5 py-0.5 rounded-full">
                <FileText className="h-3 w-3" />
                <span>Two-Step Authenticity Gate</span>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
