'use client';

import {
  CheckCircle2,
  FileCheck2,
  Building2,
  MapPin,
  Calendar,
  Factory,
  AlertCircle,
  Loader2,
  XCircle,
} from 'lucide-react';
import { getRequiredDocumentsForCIN, RequiredDocumentSpec } from '@/lib/cinParser';

export interface AuthoritativeCrnCheck {
  valid: boolean;
  code?: string;
  message: string;
  source?: string;
  normalizedCrn?: string;
  suggestedLegalName?: string;
  record?: {
    crn: string;
    legalName: string;
    companyStatus: string;
    corporateType: string;
    rocState: string;
    incorporationYear: number;
    industrySector: string;
    registeredAddress?: string | null;
  };
  requiredDocuments?: RequiredDocumentSpec[];
}

interface CINDecoderPreviewProps {
  cin: string;
  compact?: boolean;
  checking?: boolean;
  authoritativeResult?: AuthoritativeCrnCheck | null;
}

export default function CINDecoderPreview({
  cin,
  compact = false,
  checking = false,
  authoritativeResult = null,
}: CINDecoderPreviewProps) {
  const { parsed, requirements } = getRequiredDocumentsForCIN(cin);

  if (!cin.trim()) {
    return null;
  }

  const isDuplicate = authoritativeResult?.code === 'CRN_ALREADY_REGISTERED';
  const isInvalidStructure =
    authoritativeResult !== null && !authoritativeResult.valid && !isDuplicate;
  const isVerified = authoritativeResult ? authoritativeResult.valid : parsed.isValid;
  const docs = authoritativeResult?.requiredDocuments || requirements;

  const corporateType = authoritativeResult?.record?.corporateType || parsed.corporateType;
  const rocState = authoritativeResult?.record?.rocState || parsed.stateCode;
  const incorporationYear =
    authoritativeResult?.record?.incorporationYear ?? parsed.incorporationYear;
  const industrySector = authoritativeResult?.record?.industrySector || parsed.industrySector;

  return (
    <div
      className={`glass rounded-2xl p-4 border space-y-3 animate-in fade-in duration-200 ${
        isDuplicate || isInvalidStructure
          ? 'border-rose-500/40 bg-rose-950/15'
          : 'border-primary/25'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/30">
        <div className="flex items-center gap-2">
          {checking ? (
            <Loader2 className="h-4 w-4 text-indigo-400 animate-spin shrink-0" />
          ) : isDuplicate || isInvalidStructure ? (
            <XCircle className="h-4 w-4 text-rose-400 shrink-0" />
          ) : isVerified ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
          )}
          <span className="text-sm font-bold text-foreground">
            Live CIN Regulatory Decoder
          </span>
        </div>

        {checking ? (
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full border bg-indigo-500/10 border-indigo-400/30 text-indigo-300">
            Checking availability...
          </span>
        ) : isDuplicate ? (
          <span className="text-xs font-bold px-2 py-0.5 rounded-full border bg-rose-500/15 border-rose-400/35 text-rose-300">
            Already Registered
          </span>
        ) : isInvalidStructure ? (
          <span className="text-xs font-bold px-2 py-0.5 rounded-full border bg-rose-500/15 border-rose-400/35 text-rose-300">
            Invalid CRN Format
          </span>
        ) : (
          <span
            className={`text-xs font-bold px-2 py-0.5 rounded-full border ${
              isVerified
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
            }`}
          >
            {isVerified ? `${parsed.format} Verified` : 'Incomplete / Non-MCA'}
          </span>
        )}
      </div>

      {(isDuplicate || isInvalidStructure) && authoritativeResult?.message && (
        <p className="text-[13px] text-rose-200/90 leading-relaxed">
          {authoritativeResult.message}
        </p>
      )}

      {/* Decoded Metadata Grid */}
      <div className={`grid ${compact ? 'grid-cols-2 gap-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3'} text-[13px]`}>
        <div className="p-2.5 rounded-xl bg-zinc-950/40 border border-border/20">
          <span className="text-xs uppercase font-semibold text-zinc-500 flex items-center gap-1">
            <Building2 className="h-3 w-3" /> Corporate Type
          </span>
          <p className="font-bold text-foreground mt-0.5 truncate" title={corporateType}>
            {corporateType}
          </p>
        </div>

        <div className="p-2.5 rounded-xl bg-zinc-950/40 border border-border/20">
          <span className="text-xs uppercase font-semibold text-zinc-500 flex items-center gap-1">
            <MapPin className="h-3 w-3" /> State / ROC
          </span>
          <p className="font-bold text-foreground mt-0.5 truncate">
            {parsed.stateName} {rocState ? `(${rocState})` : ''}
          </p>
        </div>

        <div className="p-2.5 rounded-xl bg-zinc-950/40 border border-border/20">
          <span className="text-xs uppercase font-semibold text-zinc-500 flex items-center gap-1">
            <Calendar className="h-3 w-3" /> Incorporation Year
          </span>
          <p className="font-bold text-foreground mt-0.5 font-mono">
            {incorporationYear ?? 'N/A'}
          </p>
        </div>

        <div className="p-2.5 rounded-xl bg-zinc-950/40 border border-border/20">
          <span className="text-xs uppercase font-semibold text-zinc-500 flex items-center gap-1">
            <Factory className="h-3 w-3" /> Industry Sector
          </span>
          <p className="font-bold text-indigo-300 mt-0.5 truncate" title={industrySector}>
            {industrySector}
          </p>
        </div>
      </div>

      {/* Dynamic Checklist Preview */}
      <div className="space-y-1.5 pt-1">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Required Compliance Documents ({docs.length} Mandatory)
        </p>
        <div className={`grid ${compact ? 'grid-cols-1 sm:grid-cols-2 gap-1.5' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5'}`}>
          {docs.map((req) => (
            <div
              key={req.type}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-950/30 border border-border/20 text-[13px]"
            >
              <span className="flex items-center gap-1.5 font-semibold text-foreground truncate">
                <FileCheck2 className="h-3 w-3 text-primary shrink-0" />
                <span className="truncate">{req.label}</span>
              </span>
              <span className="text-xs font-mono text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 px-1.5 py-0.5 rounded shrink-0">
                L{req.layer}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
