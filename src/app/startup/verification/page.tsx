'use client';

import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/context/AppContext';
import TwoStepProgressStepper from '@/components/TwoStepProgressStepper';
import {
  FileText,
  CheckCircle,
  XCircle,
  Clock,
  AlertCircle,
  Upload,
  Shield,
} from 'lucide-react';
import { toast } from 'sonner';

export default function VerificationStatus() {
  const { user } = useAuth();
  const [documents, setDocuments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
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
      }
    } catch (error) {
      console.error(error);
      toast.error('Failed to load credentials verification status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      fetchDocuments();
    }
  }, [user]);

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
    toast.info(`Resubmitting credential file ${file.name}...`);

    try {
      const deleteRes = await fetch(`/api/documents/${replacingDocId}`, { method: 'DELETE' });
      if (!deleteRes.ok) throw new Error('Failed to clear old document record.');

      const formData = new FormData();
      formData.append('file', file);
      formData.append('type', replacingType);
      formData.append('name', file.name);

      const uploadRes = await fetch('/api/documents', { method: 'POST', body: formData });
      const data = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(data.message || 'Failed to upload resubmitted document.');

      if (data.status === 'PENDING_ADMIN_REVIEW') {
        toast.success('Step 1 Passed: Machine Authentic — Awaiting Admin Verification');
      } else {
        toast.error(`Machine Rejected: ${(data.step1Report?.reasons || []).join(' ')}`);
      }
      fetchDocuments();
    } catch (error: any) {
      toast.error(error.message || 'Resubmission failed');
    } finally {
      setLoading(false);
      setReplacingDocId(null);
      setReplacingType(null);
      if (replaceFileInputRef.current) replaceFileInputRef.current.value = '';
    }
  };

  const getParsedMeta = (doc: any) => {
    if (!doc.comments) return null;
    if (doc.comments.trim().startsWith('{')) {
      try {
        return JSON.parse(doc.comments);
      } catch {
        return null;
      }
    }
    return { adminRemarks: doc.comments };
  };

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-3xl font-extrabold tracking-tight">Two-Step Verification Tracker</h1>
        <p className="text-sm text-muted-foreground font-medium">
          Track every credential through Step 1 (Machine Authenticity Check) and Step 2 (Trusted Admin Manual Review)
        </p>
      </div>

      <input
        ref={replaceFileInputRef}
        type="file"
        accept=".pdf,image/*,.txt,text/plain"
        onChange={handleReplaceFileChange}
        className="hidden"
      />

      <div className="glass-card rounded-3xl p-6">
        <h3 className="text-lg font-semibold mb-6 text-slate-100 flex items-center">
          <Shield className="h-5 w-5 mr-2 text-indigo-400" />
          Verification Pipeline Ledger
        </h3>

        {loading && documents.length === 0 ? (
          <div className="space-y-3.5 py-8">
            <div className="h-10 bg-border/20 rounded-xl animate-pulse" />
            <div className="h-10 bg-border/20 rounded-xl animate-pulse" />
          </div>
        ) : documents.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground space-y-3">
            <AlertCircle className="h-12 w-12 mx-auto text-muted-foreground/30" />
            <div>
              <p className="text-base font-semibold">No Documents Uploaded</p>
              <p className="text-sm mt-1">Uploaded credentials will display two-step progress here.</p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {documents.map((doc) => {
              const meta = getParsedMeta(doc);
              const needsResubmit =
                doc.status === 'AUTO_REJECTED' ||
                doc.status === 'REJECTED' ||
                doc.status === 'Verification Failed' ||
                doc.status === 'EXPIRED';

              return (
                <div
                  key={doc.id}
                  className="p-5 rounded-2xl bg-[#070b18]/75 border border-indigo-400/15 hover:border-indigo-400/35 transition-colors space-y-3"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex items-center space-x-3">
                      <div className="p-2 rounded-xl bg-primary/10 border border-primary/20 text-primary">
                        <FileText className="h-4.5 w-4.5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-foreground">{doc.name}</p>
                        <span className="text-xs font-mono uppercase font-bold text-zinc-500">
                          {doc.type}
                        </span>
                      </div>
                    </div>

                    <TwoStepProgressStepper status={doc.status} />

                    <button
                      onClick={() => triggerReplace(doc.id, doc.type)}
                      className={`inline-flex items-center justify-center px-3.5 py-1.5 text-[13px] font-bold rounded-xl transition-all ${
                        needsResubmit
                          ? 'text-primary-foreground bg-primary hover:bg-primary/90 shadow-sm'
                          : 'text-muted-foreground hover:text-foreground border border-border/40'
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5 mr-1.5" />
                      {needsResubmit ? 'Re-upload Document' : 'Replace'}
                    </button>
                  </div>

                  {meta?.reasons?.length > 0 && (
                    <div className="text-[13px] text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl p-3 flex items-start gap-2">
                      <XCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>Step 1 Machine Rejection:</strong> {meta.reasons.join(' ')}
                      </span>
                    </div>
                  )}

                  {meta?.adminRemarks && (
                    <div
                      className={`text-[13px] rounded-xl p-3 flex items-start gap-2 border ${
                        doc.status === 'VERIFIED'
                          ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25'
                          : 'text-rose-300 bg-rose-500/10 border-rose-500/25'
                      }`}
                    >
                      {doc.status === 'VERIFIED' ? (
                        <CheckCircle className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <Clock className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <span>
                        <strong>Admin Remarks:</strong> {meta.adminRemarks}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
