'use client';

import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/context/AppContext';
import DocumentUploadZone from '@/components/DocumentUploadZone';
import TwoStepProgressStepper from '@/components/TwoStepProgressStepper';
import ForensicInspectorPanel from '@/components/ForensicInspectorPanel';
import DocumentVisualViewer from '@/components/DocumentVisualViewer';
import StartupVerificationBanner from '@/components/StartupVerificationBanner';
import { StatusBadge } from '@/components/ui/PortalPrimitives';
import type { RequiredDocumentSpec } from '@/lib/cinParser';
import type { CompanyVerificationProgress } from '@/lib/passportStatus';
import { generateImagePreviewDataUrl } from '@/lib/clientImagePreview';
import { extractBrowserDocumentText } from '@/lib/clientOcr';
import {
  FileText,
  Calendar,
  Trash2,
  Eye,
  CheckCircle,
  Clock,
  XCircle,
  Cpu,
  Download,
  Upload,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';

export default function StartupDocuments() {
  const { user } = useAuth();
  const [documents, setDocuments] = useState<any[]>([]);
  const [requiredDocs, setRequiredDocs] = useState<RequiredDocumentSpec[]>([]);
  const [passportSummary, setPassportSummary] = useState<any>(null);
  const [companyVerification, setCompanyVerification] =
    useState<CompanyVerificationProgress | null>(null);
  const [selectedSlotType, setSelectedSlotType] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [selectedDoc, setSelectedDoc] = useState<any | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const [replacingDocId, setReplacingDocId] = useState<string | null>(null);
  const [replacingType, setReplacingType] = useState<string | null>(null);

  const fetchDocuments = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/documents');
      if (res.ok) {
        const data = await res.json();
        setDocuments(data.documents || []);
        setRequiredDocs(data.requiredDocuments || []);
        setPassportSummary(data.passportSummary || null);
        setCompanyVerification(data.companyVerification || null);
      }
    } catch (error) {
      console.error('Failed to load documents:', error);
      toast.error('Could not load documents list');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      fetchDocuments();
    }
  }, [user]);

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this document?')) return;

    try {
      const res = await fetch(`/api/documents/${id}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success('Document deleted successfully');
        if (selectedDoc?.id === id) setSelectedDoc(null);
        fetchDocuments();
      } else {
        const err = await res.json();
        throw new Error(err.message || 'Deletion failed');
      }
    } catch (error: any) {
      toast.error(error.message || 'Could not delete document');
    }
  };

  const triggerReplace = (id: string, type: string) => {
    setReplacingDocId(id);
    setReplacingType(type);
    setTimeout(() => {
      replaceFileInputRef.current?.click();
    }, 100);
  };

  const handleReplaceFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !replacingDocId || !replacingType) return;

    const isSupported =
      file.type === 'application/pdf' ||
      file.type.startsWith('image/') ||
      file.type === 'text/plain' ||
      /\.(pdf|png|jpe?g|webp|txt)$/i.test(file.name);

    if (!isSupported) {
      toast.error('Unsupported file format. Please upload PDF, image, or .txt files.');
      return;
    }

    setLoading(true);
    toast.info(`Re-uploading ${file.name} for Step 1 Machine Check...`);

    try {
      const deleteRes = await fetch(`/api/documents/${replacingDocId}`, { method: 'DELETE' });
      if (!deleteRes.ok) throw new Error('Failed to clear previous document.');

      const ocrText = await extractBrowserDocumentText(file);
      const preview = await generateImagePreviewDataUrl(file);
      const formData = new FormData();
      formData.append('file', file);
      formData.append('type', replacingType);
      formData.append('name', file.name);
      if (ocrText.trim()) {
        formData.append('ocrText', ocrText);
      }
      if (preview) {
        formData.append('previewDataUrl', preview.previewDataUrl);
        formData.append('previewMimeType', preview.previewMimeType);
      }

      const uploadRes = await fetch('/api/documents/upload', { method: 'POST', body: formData });
      const raw = await uploadRes.text();
      let data: any = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        data = { error: 'Server returned an incomplete response. Refreshing status...' };
      }

      const isRejected =
        uploadRes.status === 422 ||
        data.verdict === 'REJECTED' ||
        data.status === 'AUTO_REJECTED';

      if (uploadRes.ok && (data.verdict === 'ACCEPTED' || data.ok)) {
        toast.success('Step 1 Passed — Replacement document added successfully');
      } else if (isRejected) {
        const rejectMsg =
          data.message ||
          (data.reasons || data.step1Report?.reasons || []).join(' ') ||
          'Document failed Step 1 verification checks.';
        toast.error(`Auto-Rejected: ${rejectMsg}`);
      } else {
        throw new Error(data.error || data.message || 'Re-upload failed');
      }
      setSelectedDoc(null);
    } catch (error: any) {
      toast.error(error.message || 'Replacement failed');
    } finally {
      await fetchDocuments();
      setLoading(false);
      setReplacingDocId(null);
      setReplacingType(null);
      if (replaceFileInputRef.current) replaceFileInputRef.current.value = '';
    }
  };

  const getParsedReport = (doc: any) => {
    if (!doc?.comments) return null;
    if (doc.comments.trim().startsWith('{')) {
      try {
        return JSON.parse(doc.comments);
      } catch {
        return null;
      }
    }
    return null;
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'VERIFIED':
      case 'Verified':
        return <StatusBadge status="VERIFIED" label="VERIFIED" />;
      case 'PENDING_ADMIN_REVIEW':
      case 'AUTHENTIC':
        return <StatusBadge status="STEP_1_PASSED" label="STEP 1 PASSED" />;
      case 'PROCESSING':
      case 'UPLOADED':
        return <StatusBadge status="PROCESSING" label="PROCESSING" />;
      case 'AUTO_REJECTED':
        return <StatusBadge status="AUTO_REJECTED" label="AUTO_REJECTED" />;
      case 'REJECTED':
        return <StatusBadge status="REJECTED" label="REJECTED" />;
      default:
        return <StatusBadge status={status} label={status} />;
    }
  };

  const isCooldownLocked = Boolean(
    companyVerification?.verificationStatus === 'REJECTED_COOLDOWN' &&
      companyVerification?.cooldownUntil &&
      new Date() < new Date(companyVerification.cooldownUntil)
  );
  const isPermanentlyRejected =
    companyVerification?.verificationStatus === 'PERMANENTLY_REJECTED' ||
    (companyVerification?.adminReviewAttempts || 0) >= 3;
  const isUploadLocked = isCooldownLocked || isPermanentlyRejected;
  const lockMessage = isPermanentlyRejected
    ? '3 of 3 Admin review attempts rejected. This entity cannot obtain a Compliance Passport.'
    : isCooldownLocked
    ? `Resubmission locked during 7-day cooldown until ${new Date(
        companyVerification!.cooldownUntil!
      ).toLocaleString()}.`
    : undefined;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-extrabold tracking-tight">CIN Compliance Locker</h1>
          <p className="text-sm text-muted-foreground">
            Upload your CIN-required documents through our strict Two-Step Authenticity Pipeline
          </p>
        </div>

        {passportSummary && (
          <div
            className={`px-4 py-2 rounded-2xl border text-sm font-bold flex items-center gap-2 ${
              passportSummary.passportStatus === 'VERIFIED'
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
            }`}
          >
            {passportSummary.passportStatus === 'VERIFIED' ? (
              <>
                <ShieldCheck className="h-4 w-4" />
                <span>Verified Compliance Passport Unlocked</span>
              </>
            ) : (
              <>
                <ShieldAlert className="h-4 w-4" />
                <span>
                  {passportSummary.verifiedCount} of {passportSummary.requiredCount} Required Documents Verified
                </span>
              </>
            )}
          </div>
        )}
      </div>

      <StartupVerificationBanner verification={companyVerification} />

      <input
        ref={replaceFileInputRef}
        type="file"
        accept=".pdf,image/*,.txt,text/plain"
        onChange={handleReplaceFileChange}
        className="hidden"
      />

      {/* Dynamic CIN Required Documents Checklist */}
      {requiredDocs.length > 0 && (
        <div className="glass-card rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-100">
                Mandatory CIN-Driven Document Checklist ({requiredDocs.length} Required)
              </h3>
              <p className="text-[13px] text-slate-400">
                Click any slot below to target it in the upload center.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {requiredDocs.map((req) => {
              const matchingDoc = documents.find((d) => d.type === req.type);
              return (
                <div
                  key={req.type}
                  onClick={() => setSelectedSlotType(req.type)}
                  className={`p-4 rounded-2xl border cursor-pointer transition-all space-y-2.5 ${
                    selectedSlotType === req.type
                      ? 'border-indigo-400/60 bg-indigo-500/10 shadow-[0_0_18px_rgba(99,102,241,0.16)]'
                      : 'border-indigo-400/15 bg-[#070b18]/65 hover:border-indigo-400/35'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-mono uppercase text-indigo-300">
                        Layer {req.layer} • {req.type}
                      </span>
                      <h4 className="text-sm font-bold text-foreground truncate" title={req.label}>
                        {req.label}
                      </h4>
                    </div>
                  </div>

                  {matchingDoc ? (
                    <div className="space-y-2">
                      <TwoStepProgressStepper status={matchingDoc.status} compact />
                      <p className="text-xs text-muted-foreground truncate">{matchingDoc.name}</p>
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-400 bg-zinc-900/60 border border-border/30 px-2.5 py-0.5 rounded-full">
                      Missing — Click to Upload
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Full-Width Step 1 Machine Authenticity Upload Center */}
      <DocumentUploadZone
        onUploadSuccess={fetchDocuments}
        requiredDocuments={requiredDocs}
        selectedSlotType={selectedSlotType}
        uploadedDocuments={documents}
        disabled={isUploadLocked}
        disabledMessage={lockMessage}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className={selectedDoc ? 'lg:col-span-2' : 'lg:col-span-3'}>
          <div className="glass-card rounded-3xl p-6">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-semibold text-foreground">Uploaded Credentials</h3>
              <span className="text-sm text-muted-foreground font-semibold">{documents.length} Files</span>
            </div>

            {loading && documents.length === 0 ? (
              <div className="space-y-4 py-8">
                <div className="h-16 bg-border/20 rounded-2xl animate-pulse" />
                <div className="h-16 bg-border/20 rounded-2xl animate-pulse" />
              </div>
            ) : documents.length === 0 ? (
              <div className="text-center py-16 text-muted-foreground space-y-3 border border-dashed border-border/40 rounded-2xl">
                <FileText className="h-12 w-12 mx-auto text-muted-foreground/30" />
                <div>
                  <p className="text-base font-semibold">No Documents Uploaded</p>
                  <p className="text-sm mt-1">Select a CIN-required document slot above to start Step 1 verification</p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {documents.map((doc) => {
                  const report = getParsedReport(doc);
                  const isRejected =
                    doc.status === 'AUTO_REJECTED' ||
                    doc.status === 'REJECTED' ||
                    doc.status === 'Verification Failed';

                  return (
                    <div
                      key={doc.id}
                      onClick={() => setSelectedDoc(doc)}
                      className={`flex flex-col justify-between p-5 rounded-2xl bg-[#070b18]/70 border transition-all cursor-pointer hover:border-indigo-400/50 space-y-3 ${
                        selectedDoc?.id === doc.id
                          ? 'border-indigo-400 shadow-[0_0_20px_rgba(99,102,241,0.16)]'
                          : 'border-indigo-400/15'
                      }`}
                    >
                      <div className="flex flex-wrap justify-between items-start gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <span className="text-xs uppercase font-bold text-primary tracking-wider">{doc.type}</span>
                          <h4 className="text-sm font-bold text-foreground truncate" title={doc.name}>
                            {doc.name}
                          </h4>
                        </div>
                        {getStatusLabel(doc.status)}
                      </div>

                      <TwoStepProgressStepper status={doc.status} />

                      {isRejected && report?.reasons?.length > 0 && (
                        <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-[13px] text-rose-300">
                          {report.reasons.join(' ')}
                        </div>
                      )}

                      {isRejected && report?.adminRemarks && (
                        <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-[13px] text-rose-300">
                          Admin Remarks: {report.adminRemarks}
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-2 border-t border-border/10 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {new Date(doc.createdAt).toLocaleDateString()}
                        </span>

                        <div className="flex gap-1.5">
                          <a
                            href={`/api/documents/${doc.id}/file`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="p-1.5 hover:text-primary hover:bg-neutral-800/40 rounded-lg transition-colors"
                            title="View original document"
                          >
                            <Eye className="h-4 w-4" />
                          </a>
                          <a
                            href={`/api/documents/${doc.id}/file`}
                            download={doc.name}
                            onClick={(e) => e.stopPropagation()}
                            className="p-1.5 hover:text-primary hover:bg-neutral-800/40 rounded-lg transition-colors"
                            title="Download original document"
                          >
                            <Download className="h-4 w-4" />
                          </a>
                          <button
                            disabled={isUploadLocked}
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerReplace(doc.id, doc.type);
                            }}
                            className="px-2.5 py-1 hover:text-primary hover:bg-neutral-800/40 rounded-lg transition-colors inline-flex items-center gap-1 border border-border/40 font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                            title={isUploadLocked ? lockMessage : 'Re-upload file'}
                          >
                            <Upload className="h-3.5 w-3.5" />
                            <span>{isRejected ? 'Re-upload' : 'Replace'}</span>
                          </button>
                          <button
                            disabled={isUploadLocked}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDelete(doc.id);
                            }}
                            className="p-1.5 hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            title={isUploadLocked ? lockMessage : 'Delete file'}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Original Visual Preview + Step 1 Machine Forensics (shown when a credential is selected) */}
        {selectedDoc && (
          <div className="lg:col-span-1 space-y-5">
            <div className="glass-card rounded-3xl p-5 space-y-5 animate-in fade-in duration-200">
              <div className="flex justify-between items-center pb-3 border-b border-indigo-400/15">
                <h3 className="text-base font-bold text-slate-100 flex items-center">
                  <Cpu className="h-4.5 w-4.5 text-indigo-400 mr-2" />
                  Visual Preview &amp; Forensic Inspector
                </h3>
                <button
                  onClick={() => setSelectedDoc(null)}
                  className="text-sm text-slate-400 hover:text-slate-100"
                >
                  Close
                </button>
              </div>

              <DocumentVisualViewer doc={selectedDoc} heightClass="h-64" />

              <div className="pt-2 border-t border-indigo-400/15">
                <ForensicInspectorPanel
                  doc={selectedDoc}
                  onReupload={() => triggerReplace(selectedDoc.id, selectedDoc.type)}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
