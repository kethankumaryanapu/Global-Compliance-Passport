'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AppContext';
import { useRouter } from 'next/navigation';
import {
  Landmark,
  FileCheck,
  CheckCircle2,
  AlertCircle,
  Award,
  Send,
  ArrowRight,
  Share2,
  Calendar,
  CalendarClock,
  CheckCircle,
  XCircle,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import { GlassSelect } from '@/components/ui/PortalPrimitives';

export default function InstitutionsHubPage() {
  const { user } = useAuth();
  const router = useRouter();

  // Application form state
  const [institutions, setInstitutions] = useState<any[]>([]);
  const [verifiedDocs, setVerifiedDocs] = useState<any[]>([]);
  const [passport, setPassport] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  const [selectedInstId, setSelectedInstId] = useState('');
  const [selectedPurpose, setSelectedPurpose] = useState('Business Loan');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [sharePassport, setSharePassport] = useState(true);
  const [additionalNotes, setAdditionalNotes] = useState('');

  // Sent Applications & Consent state (merged from Applications & Sharing)
  const [requests, setRequests] = useState<any[]>([]);
  const [viewReqDetails, setViewReqDetails] = useState<any | null>(null);

  const purposes = [
    'Business Loan',
    'Merchant Onboarding',
    'Investment',
    'Vendor Registration',
    'Government Grant',
    'Compliance Review',
  ];

  const fetchData = async () => {
    try {
      setLoading(true);
      const [instRes, docsRes, passportRes, reqsRes] = await Promise.all([
        fetch('/api/institutions'),
        fetch('/api/documents'),
        fetch('/api/passport'),
        fetch('/api/requests'),
      ]);

      if (instRes.ok && docsRes.ok) {
        const instData = await instRes.json();
        const docsData = await docsRes.json();

        setInstitutions(instData.institutions || []);

        const verified = (docsData.documents || []).filter(
          (d: any) =>
            d.status === 'VERIFIED' ||
            d.status === 'AI_VALIDATED' ||
            d.status === 'Verified'
        );
        setVerifiedDocs(verified);
        setSelectedDocIds(verified.map((d: any) => d.id));
      }

      if (passportRes.ok) {
        const passportData = await passportRes.json();
        setPassport(passportData.passport || null);
      }

      if (reqsRes.ok) {
        const reqsData = await reqsRes.json();
        setRequests(reqsData.requests || []);
      }
    } catch (error) {
      console.error('Failed to load institutions hub data:', error);
      toast.error('Failed to load available institutions or application history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      fetchData();
    }
  }, [user]);

  const handleDocToggle = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedInstId) {
      toast.error('Please select a recipient institution.');
      return;
    }

    if (sharePassport && !passport) {
      toast.error('Compliance Passport is offline. Verify your core documents first.');
      return;
    }

    const selectedTypes = verifiedDocs
      .filter((d) => selectedDocIds.includes(d.id))
      .map((d) => d.type);

    try {
      setSubmitting(true);
      const response = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          institutionId: selectedInstId,
          purpose: selectedPurpose,
          documentTypes: selectedTypes,
          sharedDocumentIds: selectedDocIds,
          sharePassport,
          additionalNotes,
        }),
      });

      if (response.ok) {
        toast.success('Application submitted successfully!');
        setSubmittedSuccess(true);
        setSelectedInstId('');
        setAdditionalNotes('');
        await fetchData();
      } else {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Submission failed.');
      }
    } catch (error: any) {
      toast.error(error.message || 'Could not submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdrawApplication = async (requestId: string) => {
    if (
      !confirm(
        'Are you sure you want to withdraw this application? This will revoke access immediately.'
      )
    ) {
      return;
    }

    try {
      const response = await fetch('/api/requests', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId,
          status: 'REJECTED',
        }),
      });

      if (response.ok) {
        toast.success('Application successfully withdrawn.');
        setViewReqDetails(null);
        await fetchData();
      } else {
        const err = await response.json();
        throw new Error(err.message || 'Action failed');
      }
    } catch (error: any) {
      toast.error(error.message || 'Could not withdraw application');
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'SUBMITTED':
        return (
          <span className="bg-amber-500/10 border border-amber-500/20 text-amber-500 text-xs font-bold px-2.5 py-0.5 rounded-full flex items-center w-fit animate-pulse">
            <Clock className="h-3 w-3 mr-1" />
            Submitted
          </span>
        );
      case 'UNDER_REVIEW':
        return (
          <span className="bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-bold px-2.5 py-0.5 rounded-full flex items-center w-fit">
            <Clock className="h-3 w-3 mr-1" />
            Under Review
          </span>
        );
      case 'APPROVED':
      case 'PARTIAL':
        return (
          <span className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold px-2.5 py-0.5 rounded-full flex items-center w-fit">
            <CheckCircle className="h-3 w-3 mr-1" />
            Approved
          </span>
        );
      case 'REJECTED':
        return (
          <span className="bg-rose-500/10 border border-rose-500/25 text-rose-400 text-xs font-bold px-2.5 py-0.5 rounded-full flex items-center w-fit">
            <XCircle className="h-3 w-3 mr-1" />
            Withdrawn / Rejected
          </span>
        );
      case 'ADDITIONAL_DOCUMENTS_REQUESTED':
        return (
          <span className="bg-orange-500/10 border border-orange-500/20 text-orange-400 text-xs font-bold px-2.5 py-0.5 rounded-full flex items-center w-fit animate-pulse">
            <ShieldAlert className="h-3 w-3 mr-1" />
            Additional Documents Requested
          </span>
        );
      case 'COMPLETED':
        return (
          <span className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold px-2.5 py-0.5 rounded-full flex items-center w-fit">
            <CheckCircle className="h-3 w-3 mr-1" />
            Completed
          </span>
        );
      default:
        return (
          <span className="bg-zinc-500/10 border border-zinc-500/20 text-zinc-400 text-xs font-bold px-2.5 py-0.5 rounded-full flex items-center w-fit">
            <Clock className="h-3 w-3 mr-1" />
            {status}
          </span>
        );
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-10 bg-border/40 w-1/3 rounded-xl" />
        <div className="h-60 bg-border/40 rounded-3xl" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="space-y-1">
        <h1 className="text-3xl font-extrabold tracking-tight">Institutions</h1>
        <p className="text-sm text-muted-foreground">
          Submit your verified Compliance Passport directly to trusted banks, VCs, and gateways, and track or manage shared permissions in real-time.
        </p>
      </div>

      {/* Submission Confirmation Banner */}
      {submittedSuccess && (
        <div className="glass-card border-emerald-500/35 rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-in fade-in duration-300">
          <div className="flex items-center gap-3.5">
            <div className="h-11 w-11 bg-emerald-500/15 border border-emerald-400/30 text-emerald-400 rounded-2xl flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-foreground">
                Application Submitted Successfully
              </h2>
              <p className="text-sm text-muted-foreground">
                The institution has received your Compliance Passport and selected verified credentials. Track its status in the ledger below.
              </p>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSubmittedSuccess(false)}
              className="px-4 h-9 text-xs font-bold text-slate-200 bg-[#070a17]/80 hover:bg-indigo-500/10 border border-indigo-400/20 rounded-xl transition-all"
            >
              Dismiss
            </button>
            <a
              href="#applications-sharing"
              className="px-4 h-9 text-xs font-bold text-primary-foreground bg-primary hover:bg-primary/95 rounded-xl transition-all flex items-center"
            >
              View Ledger
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      )}

      {/* Section 1: Full-Width Apply to Institution Form */}
      <div className="glass-card rounded-3xl p-6 md:p-8 space-y-6">
        <div className="flex items-center space-x-2 border-b border-indigo-400/15 pb-3">
          <Landmark className="h-5 w-5 text-indigo-400" />
          <h2 className="text-lg font-bold text-slate-100">Apply to Institution</h2>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
            {/* Institution Selector */}
            <div className="space-y-2">
              <label className="text-xs text-slate-400 uppercase font-bold tracking-wider block">
                Select Recipient Institution <span className="text-rose-400">*</span>
              </label>
              <GlassSelect
                value={selectedInstId}
                onChange={setSelectedInstId}
                placeholder="-- Select Partner Institution --"
                options={institutions.map((inst) => ({
                  value: inst.id,
                  label: inst.name,
                  sublabel: inst.description || 'Verified Partner',
                }))}
              />
            </div>

            {/* Purpose Selector */}
            <div className="space-y-2">
              <label className="text-xs text-slate-400 uppercase font-bold tracking-wider block">
                Select Purpose <span className="text-rose-400">*</span>
              </label>
              <GlassSelect
                value={selectedPurpose}
                onChange={setSelectedPurpose}
                options={purposes.map((p) => ({
                  value: p,
                  label: p,
                }))}
              />
            </div>

            {/* Reusable Passport Toggle */}
            <div className="bg-[#070a17]/75 border border-indigo-400/15 rounded-2xl p-4 flex items-start justify-between">
              <div className="space-y-1 pr-4">
                <div className="flex items-center space-x-2">
                  <Award className="h-4.5 w-4.5 text-primary" />
                  <span className="text-sm font-bold text-foreground">Share Compliance Passport</span>
                </div>
                <p className="text-xs text-muted-foreground leading-normal">
                  Grant access to your Verified Compliance Passport status, verification stamps, and dynamically sealed W3C VC metadata.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer mt-1">
                <input
                  type="checkbox"
                  checked={sharePassport}
                  onChange={(e) => setSharePassport(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-zinc-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
              </label>
            </div>

            {/* Verified Documents Checklist */}
            <div className="space-y-3">
              <label className="text-xs text-zinc-400 uppercase font-bold tracking-wider block">
                Choose Verified Documents to Share
              </label>

              {verifiedDocs.length === 0 ? (
                <div className="flex items-center space-x-2 bg-amber-500/10 border border-amber-500/20 text-amber-400 p-3.5 rounded-2xl text-sm">
                  <AlertCircle className="h-4.5 w-4.5 shrink-0" />
                  <p>
                    No verified documents found. Please visit the{' '}
                    <span
                      onClick={() => router.push('/startup/documents')}
                      className="underline font-bold cursor-pointer hover:text-amber-300"
                    >
                      Documents page
                    </span>{' '}
                    to upload and complete AI verification.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {verifiedDocs.map((doc) => {
                    const isSelected = selectedDocIds.includes(doc.id);
                    return (
                      <div
                        key={doc.id}
                        onClick={() => handleDocToggle(doc.id)}
                        className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                          isSelected
                            ? 'bg-indigo-500/12 border-indigo-400/45 text-slate-100'
                            : 'bg-[#070a17]/65 border-indigo-400/15 text-slate-400 hover:border-indigo-400/30'
                        }`}
                      >
                        <div className="space-y-0.5 min-w-0 pr-2">
                          <p className="text-xs uppercase tracking-wider font-mono font-bold text-zinc-400">
                            {doc.type}
                          </p>
                          <p className="text-sm font-bold truncate text-foreground">{doc.name}</p>
                        </div>
                        <div
                          className={`h-4.5 w-4.5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            isSelected
                              ? 'bg-primary border-primary text-primary-foreground'
                              : 'border-border'
                          }`}
                        >
                          {isSelected && <FileCheck className="h-3 w-3" />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Additional Notes */}
            <div className="space-y-2">
              <label className="text-xs text-zinc-400 uppercase font-bold tracking-wider block">
                Additional Notes
              </label>
              <textarea
                value={additionalNotes}
                onChange={(e) => setAdditionalNotes(e.target.value)}
                placeholder="Include loan references, investment terms, or specific compliance contexts here..."
                rows={4}
                className="w-full text-sm rounded-xl border border-indigo-400/20 bg-[#070a17]/80 p-3 text-slate-100 font-semibold outline-none focus:border-indigo-400 resize-none placeholder:text-slate-500"
              />
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center px-5 h-12 text-sm font-bold text-primary-foreground bg-primary hover:bg-primary/95 rounded-xl transition-all shadow-lg shadow-primary/20 disabled:opacity-50"
            >
              {submitting ? (
                'Submitting Application...'
              ) : (
                <>
                  <Send className="mr-2 h-4 w-4" />
                  Submit Application
                </>
              )}
            </button>
        </form>
      </div>

      {/* Section 2: Applications & Sharing Content */}
      <div id="applications-sharing" className="space-y-5 pt-2">
        <div className="space-y-1">
          <h2 className="text-2xl font-extrabold tracking-tight text-slate-100">
            Applications &amp; Sharing
          </h2>
          <p className="text-sm text-muted-foreground">
            Track the status of your submitted applications and manage voluntarily shared document permissions in real-time.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Applications Ledger */}
          <div className={`${viewReqDetails ? 'lg:col-span-2' : 'lg:col-span-3'} glass-card rounded-3xl p-6`}>
            <h3 className="text-lg font-semibold mb-4 text-foreground flex items-center justify-between">
              <span className="flex items-center">
                <Share2 className="h-4.5 w-4.5 text-primary mr-2" />
                Sent Application History
              </span>
              <span className="text-xs font-mono text-indigo-300 bg-indigo-500/10 border border-indigo-400/25 px-2.5 py-0.5 rounded-full">
                {requests.length} Total
              </span>
            </h3>

            {requests.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground space-y-3 border border-dashed border-indigo-400/20 rounded-2xl">
                <Landmark className="h-10 w-10 mx-auto text-muted-foreground/30" />
                <div>
                  <p className="text-sm font-semibold">No Applications Submitted</p>
                  <p className="text-xs mt-0.5">
                    Use the form above to submit your compliance portfolio to a partner institution.
                  </p>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-indigo-400/15">
                {requests.map((req) => {
                  const sharedDocIds: string[] = JSON.parse(req.sharedDocuments || '[]');
                  const sharedDocNames = verifiedDocs
                    .filter((d) => sharedDocIds.includes(d.id))
                    .map((d) => d.name);

                  return (
                    <div
                      key={req.id}
                      className="flex flex-col md:flex-row md:items-center justify-between py-5 gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                          <Landmark className="h-4 w-4 text-primary shrink-0" />
                          <span className="text-base font-bold text-foreground truncate">
                            {req.institution.name}
                          </span>
                          <span className="text-xs bg-[#070a17]/80 border border-indigo-400/20 text-foreground px-2 py-0.5 rounded font-bold shrink-0">
                            {req.purpose || 'Business Application'}
                          </span>
                        </div>

                        <p className="text-sm text-muted-foreground leading-normal truncate max-w-lg">
                          Shared Credentials:{' '}
                          <span className="font-semibold text-foreground">
                            {sharedDocNames.join(', ') ||
                              (req.sharePassport ? 'Compliance Passport Summary Only' : 'None')}
                          </span>
                        </p>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400 font-semibold">
                          <span className="flex items-center">
                            <Calendar className="h-3.5 w-3.5 mr-1" />
                            Applied: {new Date(req.requestedAt).toLocaleDateString()}
                          </span>
                          {req.respondedAt && (
                            <span className="flex items-center text-emerald-400">
                              <CalendarClock className="h-3.5 w-3.5 mr-1" />
                              Decided: {new Date(req.respondedAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center space-x-2.5 self-end md:self-auto shrink-0">
                        {getStatusBadge(req.status)}

                        <button
                          type="button"
                          onClick={() => setViewReqDetails(req)}
                          className="inline-flex items-center justify-center px-3 h-9 text-sm font-semibold text-slate-200 hover:text-white bg-[#070a17]/75 hover:bg-indigo-500/10 rounded-xl transition-all border border-indigo-400/20"
                        >
                          Details
                        </button>

                        {req.status !== 'REJECTED' &&
                          req.status !== 'APPROVED' &&
                          req.status !== 'COMPLETED' && (
                            <button
                              type="button"
                              onClick={() => handleWithdrawApplication(req.id)}
                              className="inline-flex items-center justify-center px-3 h-9 text-sm font-bold text-rose-400 hover:bg-rose-500/10 rounded-xl transition-all border border-rose-500/20"
                            >
                              Withdraw
                            </button>
                          )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Application Details (shown when Details clicked) */}
          {viewReqDetails && (
            <div className="lg:col-span-1 space-y-6">
              <div className="glass-card rounded-3xl p-6 space-y-5 animate-in fade-in slide-in-from-bottom-2 duration-300">
                <div className="flex justify-between items-center pb-2 border-b border-indigo-400/15">
                  <h3 className="text-base font-bold text-foreground">Application Details</h3>
                  <button
                    type="button"
                    onClick={() => setViewReqDetails(null)}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    Close
                  </button>
                </div>

                <div className="space-y-4 text-sm">
                  <div>
                    <span className="text-xs text-zinc-400 uppercase font-semibold block">
                      Institution Partner
                    </span>
                    <p className="font-bold text-foreground text-base mt-0.5">
                      {viewReqDetails.institution.name}
                    </p>
                    <p className="text-muted-foreground text-xs leading-relaxed mt-0.5">
                      {viewReqDetails.institution.description || 'No description provided.'}
                    </p>
                  </div>

                  <div>
                    <span className="text-xs text-zinc-400 uppercase font-semibold block">
                      Selected Purpose
                    </span>
                    <p className="font-semibold text-foreground mt-0.5">
                      {viewReqDetails.purpose || 'Compliance Review'}
                    </p>
                  </div>

                  {viewReqDetails.additionalDocsRequest && (
                    <div className="bg-amber-500/10 border border-amber-500/25 p-4 rounded-2xl space-y-2">
                      <span className="text-xs text-amber-500 uppercase font-bold tracking-wider flex items-center">
                        <ShieldAlert className="h-3.5 w-3.5 mr-1" />
                        Additional Documents Requested
                      </span>
                      {(() => {
                        try {
                          const parsed = JSON.parse(viewReqDetails.additionalDocsRequest);
                          return (
                            <div className="space-y-1.5 text-sm text-muted-foreground">
                              <p className="font-semibold text-foreground">
                                Message:{' '}
                                <span className="font-normal text-muted-foreground">
                                  {parsed.message}
                                </span>
                              </p>
                              <p className="font-semibold text-foreground">
                                Priority:{' '}
                                <span className="font-mono text-rose-400 font-bold">
                                  {parsed.priority}
                                </span>
                              </p>
                              <p className="font-semibold text-foreground">
                                Due Date:{' '}
                                <span className="font-mono font-bold text-foreground">
                                  {parsed.dueDate}
                                </span>
                              </p>
                              {parsed.documentTypes && parsed.documentTypes.length > 0 && (
                                <div>
                                  <span className="font-semibold text-foreground block mb-1">
                                    Requested Types:
                                  </span>
                                  <div className="flex flex-wrap gap-1">
                                    {parsed.documentTypes.map((t: string) => (
                                      <span
                                        key={t}
                                        className="bg-zinc-950/40 border border-border/20 text-foreground px-2 py-0.5 rounded text-xs font-mono"
                                      >
                                        {t}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        } catch {
                          return (
                            <p className="text-xs text-muted-foreground">
                              {viewReqDetails.additionalDocsRequest}
                            </p>
                          );
                        }
                      })()}
                    </div>
                  )}

                  {viewReqDetails.additionalNotes && (
                    <div>
                      <span className="text-xs text-zinc-400 uppercase font-semibold block">
                        Startup Notes
                      </span>
                      <p className="text-muted-foreground leading-relaxed bg-[#070a17]/70 p-2.5 rounded-xl border border-indigo-400/15 mt-1 font-mono text-xs">
                        {viewReqDetails.additionalNotes}
                      </p>
                    </div>
                  )}

                  <div>
                    <span className="text-xs text-zinc-400 uppercase font-semibold block">
                      Voluntarily Shared Passport
                    </span>
                    <p className="font-semibold text-foreground mt-0.5">
                      {viewReqDetails.sharePassport ? 'Yes, Shared' : 'No'}
                    </p>
                  </div>

                  <div>
                    <span className="text-xs text-zinc-400 uppercase font-semibold block">
                      Requested Document Types
                    </span>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {JSON.parse(viewReqDetails.documentTypes || '[]').length === 0 ? (
                        <span className="text-zinc-500 italic">None requested</span>
                      ) : (
                        JSON.parse(viewReqDetails.documentTypes || '[]').map((type: string) => (
                          <span
                            key={type}
                            className="bg-primary/10 border border-primary/20 text-foreground px-2 py-0.5 rounded text-xs font-mono font-semibold"
                          >
                            {type}
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-indigo-400/15 space-y-1 text-xs text-zinc-400">
                    <p>Applied on: {new Date(viewReqDetails.requestedAt).toLocaleString()}</p>
                    {viewReqDetails.respondedAt && (
                      <p>
                        Last Decision Action:{' '}
                        {new Date(viewReqDetails.respondedAt).toLocaleString()}
                      </p>
                    )}
                    <p>
                      Application ID: <span className="font-mono">{viewReqDetails.id}</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
