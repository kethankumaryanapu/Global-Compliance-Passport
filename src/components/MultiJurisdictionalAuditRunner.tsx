'use client';

import { useEffect, useState } from 'react';
import {
  Globe2,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Play,
  Loader2,
  FileJson,
  Upload,
  Cpu,
  ArrowRight,
  Clock,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  runMultiBorderAudit,
  MultiBorderAuditResponse,
} from '@/lib/gcpBackend';

const JURISDICTIONS = [
  { code: 'IN', label: 'India (IN)', sub: 'MCA CIN • DINs • RBI/FEMA' },
  { code: 'SG', label: 'Singapore (SG)', sub: 'ACRA UEN • MAS PSA / AML' },
  { code: 'US', label: 'United States (US)', sub: 'IRS EIN • SEC Form D / Reg D' },
  { code: 'EU', label: 'European Union (EU)', sub: 'GDPR + DPO • MiCA Art. 6' },
];

const DEFAULT_RAW_JSON = JSON.stringify(
  {
    cin: 'U72900KA2025PTC998877',
    foreign_investment: true,
    gdpr: true,
    crypto: true,
  },
  null,
  2
);

export default function MultiJurisdictionalAuditRunner() {
  const [situationMode, setSituationMode] = useState<1 | 2 | 3>(1);
  const [selectedJurisdictions, setSelectedJurisdictions] = useState<string[]>([
    'IN',
    'SG',
    'US',
    'EU',
  ]);
  const [running, setRunning] = useState(false);
  const [auditReport, setAuditReport] = useState<MultiBorderAuditResponse | null>(null);

  // Startup passport context for Situation 3
  const [startupGcpId, setStartupGcpId] = useState<string | undefined>(undefined);
  const [vcId, setVcId] = useState<string | undefined>(undefined);
  const [vcJsonText, setVcJsonText] = useState<string>('');

  // Situation 1 metrics
  const [metrics, setMetrics] = useState({
    cin: 'U72900MH2024PTC111111',
    cin_status: 'ACTIVE',
    dins_verified: true,
    has_foreign_investment: true,
    fema_fc_gpr_filed: true,
    acra_uen: '202415130G',
    uen_status: 'ACTIVE',
    mas_psa_compliant: true,
    aml_cft_compliant: true,
    irs_ein: '98-7654321',
    us_investors: true,
    sec_form_d_filed: true,
    gdpr_compliant: true,
    dpo_appointed: true,
    eu_data_residency: true,
    is_crypto_business: false,
    mica_article_6_disclosed: false,
  });

  // Situation 2 raw JSON
  const [rawJsonText, setRawJsonText] = useState<string>(DEFAULT_RAW_JSON);

  // Situation 3 cross-border capital metrics
  const [capitalMetrics, setCapitalMetrics] = useState({
    foreign_capital_usd: 2500000,
    cross_border_payment_volume_usd: 500000,
    us_investors: true,
    is_crypto_business: false,
  });

  useEffect(() => {
    const loadPassportContext = async () => {
      try {
        const res = await fetch('/api/passport');
        if (res.ok) {
          const data = await res.json();
          const p = data.passport;
          if (p) {
            if (p.gcpStartupId) setStartupGcpId(p.gcpStartupId);
            if (p.vcId) setVcId(p.vcId);
            if (p.w3cVc) setVcJsonText(JSON.stringify(p.w3cVc, null, 2));
          }
        }
      } catch {
        // Optional context preload
      }
    };
    loadPassportContext();
  }, []);

  const toggleJurisdiction = (code: string) => {
    setSelectedJurisdictions((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((c) => c !== code)
          : prev
        : [...prev, code]
    );
  };

  const handleRawFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      JSON.parse(content);
      setRawJsonText(content);
      toast.success(`Loaded ${file.name} into Situation 2 triage editor.`);
    } catch {
      toast.error('Uploaded file must contain valid JSON.');
    }
  };

  const applySituation1Preset = (preset: 'COMPLIANT' | 'GAPS') => {
    if (preset === 'COMPLIANT') {
      setMetrics({
        cin: 'U72900MH2024PTC111111',
        cin_status: 'ACTIVE',
        dins_verified: true,
        has_foreign_investment: true,
        fema_fc_gpr_filed: true,
        acra_uen: '202415130G',
        uen_status: 'ACTIVE',
        mas_psa_compliant: true,
        aml_cft_compliant: true,
        irs_ein: '98-7654321',
        us_investors: true,
        sec_form_d_filed: true,
        gdpr_compliant: true,
        dpo_appointed: true,
        eu_data_residency: true,
        is_crypto_business: false,
        mica_article_6_disclosed: false,
      });
    } else {
      setMetrics({
        cin: 'U72900MH2024PTC111111',
        cin_status: 'ACTIVE',
        dins_verified: true,
        has_foreign_investment: true,
        fema_fc_gpr_filed: false,
        acra_uen: '',
        uen_status: 'ACTIVE',
        mas_psa_compliant: false,
        aml_cft_compliant: false,
        irs_ein: '98-7654321',
        us_investors: true,
        sec_form_d_filed: false,
        gdpr_compliant: true,
        dpo_appointed: false,
        eu_data_residency: false,
        is_crypto_business: true,
        mica_article_6_disclosed: false,
      });
    }
  };

  const handleRunAudit = async () => {
    try {
      setRunning(true);
      let result: MultiBorderAuditResponse;

      if (situationMode === 1) {
        result = await runMultiBorderAudit({
          situation_mode: 1,
          startup_id: startupGcpId,
          jurisdictions: selectedJurisdictions,
          corporate_metrics: metrics,
        });
      } else if (situationMode === 2) {
        let parsedRaw: Record<string, unknown>;
        try {
          parsedRaw = JSON.parse(rawJsonText);
        } catch {
          throw new Error('Raw JSON payload in Situation 2 is not valid JSON.');
        }
        result = await runMultiBorderAudit({
          situation_mode: 2,
          startup_id: startupGcpId,
          jurisdictions: selectedJurisdictions,
          raw_payload: parsedRaw,
        });
      } else {
        let parsedVc: Record<string, unknown> | undefined;
        if (vcJsonText.trim()) {
          try {
            parsedVc = JSON.parse(vcJsonText);
          } catch {
            throw new Error('W3C VC JSON in Situation 3 is not valid JSON.');
          }
        }
        result = await runMultiBorderAudit({
          situation_mode: 3,
          startup_id: startupGcpId,
          jurisdictions: selectedJurisdictions,
          vc_id: vcId,
          vc_document: parsedVc,
          cross_border_metrics: capitalMetrics,
        });
      }

      setAuditReport(result);
      toast.success(
        `Situation ${situationMode} audit finished: ${result.overall_status}`
      );
    } catch (error: any) {
      toast.error(error.message || 'Multi-jurisdictional audit failed');
    } finally {
      setRunning(false);
    }
  };

  const statusBadgeStyle = (status: string) => {
    switch (status) {
      case 'COMPLIANT':
        return 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400';
      case 'PARTIALLY_COMPLIANT':
        return 'bg-amber-500/15 border-amber-500/30 text-amber-400';
      case 'HIGH_RISK':
      case 'NON_COMPLIANT':
        return 'bg-rose-500/15 border-rose-500/30 text-rose-400';
      default:
        return 'bg-zinc-500/15 border-zinc-500/30 text-zinc-300';
    }
  };

  return (
    <div className="space-y-6">
      {/* Situation Mode Tabs */}
      <div className="glass rounded-3xl p-6 border border-border/50 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            {
              mode: 1 as const,
              title: 'Situation 1: Structured Metrics',
              desc: 'Jurisdiction IDs + deterministic corporate metrics (IN, SG, US, EU).',
            },
            {
              mode: 2 as const,
              title: 'Situation 2: Raw JSON AI Triage',
              desc: 'Unverified raw JSON payload upload & automated gap extraction.',
            },
            {
              mode: 3 as const,
              title: 'Situation 3: W3C VC + Capital',
              desc: 'Cryptographically verified W3C VC + cross-border capital metrics.',
            },
          ].map((tab) => {
            const active = situationMode === tab.mode;
            return (
              <button
                key={tab.mode}
                type="button"
                onClick={() => setSituationMode(tab.mode)}
                className={`text-left p-4 rounded-2xl border transition-all ${
                  active
                    ? 'bg-primary/15 border-primary/60 shadow-sm shadow-primary/10'
                    : 'bg-zinc-950/30 border-border/40 hover:border-border'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-foreground">{tab.title}</span>
                  {active && <Sparkles className="h-3.5 w-3.5 text-primary" />}
                </div>
                <p className="text-[13px] text-muted-foreground mt-1 leading-relaxed">
                  {tab.desc}
                </p>
              </button>
            );
          })}
        </div>

        {/* Target Jurisdictions Multi-Select */}
        <div className="space-y-2">
          <label className="block text-sm font-semibold text-muted-foreground uppercase">
            Target Regulatory Jurisdictions
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {JURISDICTIONS.map((j) => {
              const selected = selectedJurisdictions.includes(j.code);
              return (
                <button
                  key={j.code}
                  type="button"
                  onClick={() => toggleJurisdiction(j.code)}
                  className={`text-left p-3 rounded-2xl border transition-all ${
                    selected
                      ? 'bg-indigo-500/15 border-indigo-400/50 text-foreground'
                      : 'bg-zinc-950/30 border-border/40 text-muted-foreground'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold">{j.label}</span>
                    <Globe2 className={`h-3.5 w-3.5 ${selected ? 'text-indigo-400' : 'opacity-40'}`} />
                  </div>
                  <p className="text-xs opacity-80 mt-0.5">{j.sub}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Situation 1 Panel */}
        {situationMode === 1 && (
          <div className="space-y-4 pt-2 border-t border-border/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-foreground">
                Corporate Regulatory Metrics (Deterministic Rules Input)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => applySituation1Preset('COMPLIANT')}
                  className="text-[13px] px-3 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-semibold"
                >
                  Preset: Full Compliant
                </button>
                <button
                  type="button"
                  onClick={() => applySituation1Preset('GAPS')}
                  className="text-[13px] px-3 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 font-semibold"
                >
                  Preset: Expansion Gaps
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
              <div className="p-3 rounded-2xl bg-zinc-950/40 border border-border/40 space-y-2">
                <p className="font-bold text-indigo-300 text-[13px] uppercase">India (IN)</p>
                <input
                  type="text"
                  value={metrics.cin}
                  onChange={(e) => setMetrics({ ...metrics, cin: e.target.value })}
                  placeholder="MCA CIN"
                  className="w-full rounded-lg border border-border bg-black/30 px-2.5 py-1.5 text-sm font-mono"
                />
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={metrics.dins_verified}
                    onChange={(e) => setMetrics({ ...metrics, dins_verified: e.target.checked })}
                    className="accent-primary"
                  />
                  <span>Director DINs Verified</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={metrics.fema_fc_gpr_filed}
                    onChange={(e) =>
                      setMetrics({ ...metrics, fema_fc_gpr_filed: e.target.checked })
                    }
                    className="accent-primary"
                  />
                  <span>RBI/FEMA Form FC-GPR Filed</span>
                </label>
              </div>

              <div className="p-3 rounded-2xl bg-zinc-950/40 border border-border/40 space-y-2">
                <p className="font-bold text-indigo-300 text-[13px] uppercase">Singapore & US</p>
                <input
                  type="text"
                  value={metrics.acra_uen}
                  onChange={(e) => setMetrics({ ...metrics, acra_uen: e.target.value })}
                  placeholder="ACRA UEN"
                  className="w-full rounded-lg border border-border bg-black/30 px-2.5 py-1.5 text-sm font-mono"
                />
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={metrics.mas_psa_compliant && metrics.aml_cft_compliant}
                    onChange={(e) =>
                      setMetrics({
                        ...metrics,
                        mas_psa_compliant: e.target.checked,
                        aml_cft_compliant: e.target.checked,
                      })
                    }
                    className="accent-primary"
                  />
                  <span>MAS PSA & AML-CFT Compliant</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={metrics.sec_form_d_filed}
                    onChange={(e) =>
                      setMetrics({ ...metrics, sec_form_d_filed: e.target.checked })
                    }
                    className="accent-primary"
                  />
                  <span>US SEC Form D / Reg D Filed</span>
                </label>
              </div>

              <div className="p-3 rounded-2xl bg-zinc-950/40 border border-border/40 space-y-2">
                <p className="font-bold text-indigo-300 text-[13px] uppercase">European Union (EU)</p>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={metrics.gdpr_compliant && metrics.eu_data_residency}
                    onChange={(e) =>
                      setMetrics({
                        ...metrics,
                        gdpr_compliant: e.target.checked,
                        eu_data_residency: e.target.checked,
                      })
                    }
                    className="accent-primary"
                  />
                  <span>GDPR Data Sovereignty</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={metrics.dpo_appointed}
                    onChange={(e) => setMetrics({ ...metrics, dpo_appointed: e.target.checked })}
                    className="accent-primary"
                  />
                  <span>DPO Appointed</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={metrics.is_crypto_business}
                    onChange={(e) =>
                      setMetrics({ ...metrics, is_crypto_business: e.target.checked })
                    }
                    className="accent-primary"
                  />
                  <span>Crypto / Digital Asset Exposure (MiCA)</span>
                </label>
                {metrics.is_crypto_business && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={metrics.mica_article_6_disclosed}
                      onChange={(e) =>
                        setMetrics({ ...metrics, mica_article_6_disclosed: e.target.checked })
                      }
                      className="accent-primary"
                    />
                    <span>MiCA Article 6 White Paper Disclosed</span>
                  </label>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Situation 2 Panel */}
        {situationMode === 2 && (
          <div className="space-y-3 pt-2 border-t border-border/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileJson className="h-4 w-4 text-primary" />
                <span className="text-sm font-bold text-foreground">
                  Unverified Raw JSON Payload (AI Triage & Gap Extraction)
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[13px] px-3 py-1.5 rounded-xl bg-secondary hover:bg-secondary/80 cursor-pointer font-semibold">
                <Upload className="h-3.5 w-3.5" />
                <span>Upload .json File</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleRawFileUpload}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              rows={7}
              value={rawJsonText}
              onChange={(e) => setRawJsonText(e.target.value)}
              className="w-full rounded-2xl border border-border bg-zinc-950/70 p-4 text-sm font-mono text-indigo-200 outline-none focus:border-primary"
            />
          </div>
        )}

        {/* Situation 3 Panel */}
        {situationMode === 3 && (
          <div className="space-y-4 pt-2 border-t border-border/30">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-muted-foreground uppercase">
                  Foreign Capital Raised (USD)
                </label>
                <input
                  type="number"
                  value={capitalMetrics.foreign_capital_usd}
                  onChange={(e) =>
                    setCapitalMetrics({
                      ...capitalMetrics,
                      foreign_capital_usd: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full rounded-xl border border-border bg-zinc-950/50 px-3 py-2 font-mono text-foreground"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-muted-foreground uppercase">
                  Cross-Border Payment Volume (USD)
                </label>
                <input
                  type="number"
                  value={capitalMetrics.cross_border_payment_volume_usd}
                  onChange={(e) =>
                    setCapitalMetrics({
                      ...capitalMetrics,
                      cross_border_payment_volume_usd: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full rounded-xl border border-border bg-zinc-950/50 px-3 py-2 font-mono text-foreground"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[13px] font-semibold text-muted-foreground uppercase">
                  Signed W3C Verifiable Credential JSON-LD (Editable for Tamper Test)
                </label>
                {vcId && <span className="text-xs font-mono text-emerald-400">{vcId}</span>}
              </div>
              <textarea
                rows={6}
                value={vcJsonText}
                onChange={(e) => setVcJsonText(e.target.value)}
                placeholder="No pre-loaded W3C VC found. Open Compliance Passport page or leave blank to test missing VC triage."
                className="w-full rounded-2xl border border-border bg-zinc-950/70 p-3 text-[13px] font-mono text-indigo-200 outline-none focus:border-primary"
              />
            </div>
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={handleRunAudit}
            disabled={running}
            className="inline-flex items-center px-6 h-11 text-sm font-bold text-primary-foreground bg-primary hover:bg-primary/95 rounded-2xl transition-all shadow-md shadow-primary/20 disabled:opacity-50"
          >
            {running ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Running Situation {situationMode} Audit...
              </>
            ) : (
              <>
                <Play className="mr-2 h-4 w-4" />
                Execute Situation {situationMode} Audit
              </>
            )}
          </button>
        </div>
      </div>

      {/* Audit Results Panel */}
      {auditReport && (
        <div className="space-y-5 animate-in fade-in duration-300">
          {/* Score & Summary Banner */}
          <div className="glass rounded-3xl p-6 border border-border/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                  Situation {auditReport.situation_mode} Audit Report
                </span>
                <span
                  className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${statusBadgeStyle(
                    auditReport.overall_status
                  )}`}
                >
                  {auditReport.overall_status}
                </span>
              </div>
              <p className="text-sm text-muted-foreground font-mono">
                Report ID: {auditReport.report_id} • Jurisdictions:{' '}
                {auditReport.jurisdictions_evaluated.join(', ')}
              </p>
              {auditReport.vc_verification && (
                <p className="text-sm text-indigo-300 flex items-center gap-1.5 pt-1">
                  <Cpu className="h-3.5 w-3.5" />
                  <span>
                    VC Integrity: <strong>{auditReport.vc_verification.status}</strong> (
                    {auditReport.vc_verification.latency_ms.toFixed(2)} ms •{' '}
                    {auditReport.vc_verification.algorithm_used})
                  </span>
                </p>
              )}
            </div>

            <div className="flex items-center gap-3">
              <div className="text-right">
                <span className="text-xs uppercase font-semibold text-muted-foreground block">
                  Verification Verdict
                </span>
                <span
                  className={`text-base font-extrabold ${
                    auditReport.overall_status === 'COMPLIANT' ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {auditReport.overall_status === 'COMPLIANT'
                    ? '✓ VERIFIED COMPLIANT'
                    : `${
                        Object.values(auditReport.jurisdiction_breakdown).filter(
                          (j) => j.status === 'COMPLIANT'
                        ).length
                      } of ${Object.values(auditReport.jurisdiction_breakdown).length} Jurisdictions Compliant`}
                </span>
              </div>
            </div>
          </div>

          {/* Jurisdiction-by-Jurisdiction Status Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Object.values(auditReport.jurisdiction_breakdown).map((j) => (
              <div
                key={j.jurisdiction}
                className="glass rounded-3xl p-5 border border-border/50 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-base font-bold text-foreground">{j.name}</h4>
                    <p className="text-xs font-mono text-muted-foreground">
                      Checks Passed: {j.checks.filter((c) => c.passed).length} of {j.checks.length}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${statusBadgeStyle(
                      j.status
                    )}`}
                  >
                    {j.status}
                  </span>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-border/30">
                  {j.checks.map((chk) => (
                    <div
                      key={chk.rule}
                      className="flex items-center justify-between text-sm py-1"
                    >
                      <span className="text-muted-foreground">{chk.label}</span>
                      {chk.passed ? (
                        <span className="text-emerald-400 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5" /> PASS
                        </span>
                      ) : (
                        <span className="text-rose-400 font-semibold flex items-center gap-1">
                          <XCircle className="h-3.5 w-3.5" /> FAIL
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Risks, Missing Filings, Recommended Actions & Future Obligations */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="glass rounded-3xl p-5 border border-rose-500/20 space-y-2.5">
              <h4 className="text-sm font-bold uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4" />
                Risk Triage Alerts ({auditReport.identified_risks.length})
              </h4>
              {auditReport.identified_risks.length === 0 ? (
                <p className="text-sm text-muted-foreground">No regulatory risks flagged.</p>
              ) : (
                <ul className="space-y-1.5 text-sm text-zinc-300">
                  {auditReport.identified_risks.map((r, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-rose-400">•</span>
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="glass rounded-3xl p-5 border border-amber-500/20 space-y-2.5">
              <h4 className="text-sm font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" />
                Missing Filings & Requirements ({auditReport.missing_requirements.length})
              </h4>
              {auditReport.missing_requirements.length === 0 ? (
                <p className="text-sm text-muted-foreground">All required filings present.</p>
              ) : (
                <ul className="space-y-1.5 text-sm text-zinc-300">
                  {auditReport.missing_requirements.map((m, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-amber-400">•</span>
                      <span>{m}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="glass rounded-3xl p-5 border border-indigo-500/20 space-y-2.5">
              <h4 className="text-sm font-bold uppercase tracking-wider text-indigo-400 flex items-center gap-1.5">
                <ArrowRight className="h-4 w-4" />
                Recommended Remediation Actions
              </h4>
              {auditReport.recommended_actions.length === 0 ? (
                <p className="text-sm text-muted-foreground">No pending actions.</p>
              ) : (
                <ul className="space-y-1.5 text-sm text-zinc-300">
                  {auditReport.recommended_actions.map((a, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-indigo-400">•</span>
                      <span>{a}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="glass rounded-3xl p-5 border border-border/40 space-y-2.5">
              <h4 className="text-sm font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Clock className="h-4 w-4" />
                Future Cross-Border Obligations
              </h4>
              {auditReport.future_obligations.length === 0 ? (
                <p className="text-sm text-muted-foreground">No conditional future obligations.</p>
              ) : (
                <ul className="space-y-1.5 text-sm text-zinc-300">
                  {auditReport.future_obligations.map((f, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-zinc-400">•</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
