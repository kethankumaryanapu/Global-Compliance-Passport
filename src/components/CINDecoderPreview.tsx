'use client';

import { CheckCircle2, FileCheck2, Building2, MapPin, Calendar, Factory, AlertCircle } from 'lucide-react';
import { getRequiredDocumentsForCIN } from '@/lib/cinParser';

interface CINDecoderPreviewProps {
  cin: string;
  compact?: boolean;
}

export default function CINDecoderPreview({ cin, compact = false }: CINDecoderPreviewProps) {
  const { parsed, requirements } = getRequiredDocumentsForCIN(cin);

  if (!cin.trim()) {
    return null;
  }

  return (
    <div className="glass rounded-2xl p-4 border border-primary/25 space-y-3 animate-in fade-in duration-200">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/30">
        <div className="flex items-center gap-2">
          {parsed.isValid ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
          )}
          <span className="text-sm font-bold text-foreground">
            Live CIN Regulatory Decoder
          </span>
        </div>
        <span
          className={`text-xs font-bold px-2 py-0.5 rounded-full border ${
            parsed.isValid
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
          }`}
        >
          {parsed.isValid ? `${parsed.format} Verified` : 'Incomplete / Non-MCA'}
        </span>
      </div>

      {/* Decoded Metadata Grid */}
      <div className="grid grid-cols-2 gap-2 text-[13px]">
        <div className="p-2.5 rounded-xl bg-zinc-950/40 border border-border/20">
          <span className="text-xs uppercase font-semibold text-zinc-500 flex items-center gap-1">
            <Building2 className="h-3 w-3" /> Corporate Type
          </span>
          <p className="font-bold text-foreground mt-0.5 truncate" title={parsed.corporateType}>
            {parsed.corporateType}
          </p>
        </div>

        <div className="p-2.5 rounded-xl bg-zinc-950/40 border border-border/20">
          <span className="text-xs uppercase font-semibold text-zinc-500 flex items-center gap-1">
            <MapPin className="h-3 w-3" /> State / ROC
          </span>
          <p className="font-bold text-foreground mt-0.5 truncate">
            {parsed.stateName} {parsed.stateCode ? `(${parsed.stateCode})` : ''}
          </p>
        </div>

        <div className="p-2.5 rounded-xl bg-zinc-950/40 border border-border/20">
          <span className="text-xs uppercase font-semibold text-zinc-500 flex items-center gap-1">
            <Calendar className="h-3 w-3" /> Incorporation Year
          </span>
          <p className="font-bold text-foreground mt-0.5 font-mono">
            {parsed.incorporationYear ?? 'N/A'}
          </p>
        </div>

        <div className="p-2.5 rounded-xl bg-zinc-950/40 border border-border/20">
          <span className="text-xs uppercase font-semibold text-zinc-500 flex items-center gap-1">
            <Factory className="h-3 w-3" /> Industry Sector
          </span>
          <p className="font-bold text-indigo-300 mt-0.5 truncate" title={parsed.industrySector}>
            {parsed.industrySector}
          </p>
        </div>
      </div>

      {/* Dynamic Checklist Preview */}
      <div className="space-y-1.5 pt-1">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Required Compliance Documents ({requirements.length} Mandatory)
        </p>
        <div className={`grid ${compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'} gap-1.5`}>
          {requirements.map((req) => (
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
