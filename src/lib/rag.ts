import { db } from './db';
import { runMultiBorderAudit } from './gcpBackend';
import { normalizeDocTypeCode } from './passportStatus';

interface RAGResponse {
  answer: string;
  country: string;
  jurisdictionCode: string;
  availableDocs: string[];
  missingDocs: string[];
  readinessStatus: 'VERIFIED' | 'ACTION_REQUIRED';
  verifiedDocumentsSummary: string;
  nextSteps: string[];
  deterministicAudit?: {
    overallStatus: string;
    identifiedRisks: string[];
    futureObligations: string[];
  };
}

function resolveTargetCountry(lowerQuery: string): string {
  if (lowerQuery.includes('india') || lowerQuery.includes('mca') || lowerQuery.includes('fema') || lowerQuery.includes('rbi')) {
    return 'India';
  }
  if (
    lowerQuery.includes('singapore') ||
    lowerQuery.includes('acra') ||
    lowerQuery.includes('mas') ||
    /\bsg\b/.test(lowerQuery)
  ) {
    return 'Singapore';
  }
  if (
    lowerQuery.includes('usa') ||
    lowerQuery.includes('united states') ||
    lowerQuery.includes('america') ||
    lowerQuery.includes('sec') ||
    lowerQuery.includes('delaware') ||
    /\bus\b/.test(lowerQuery)
  ) {
    return 'USA';
  }
  if (
    lowerQuery.includes('european union') ||
    lowerQuery.includes('europe') ||
    lowerQuery.includes('germany') ||
    lowerQuery.includes('german') ||
    lowerQuery.includes('gdpr') ||
    lowerQuery.includes('mica') ||
    /\beu\b/.test(lowerQuery)
  ) {
    return 'European Union';
  }
  return '';
}

export async function queryComplianceAdvisor(
  query: string,
  companyId: string
): Promise<RAGResponse | null> {
  const lowerQuery = query.toLowerCase();
  const targetCountry = resolveTargetCountry(lowerQuery);

  if (!targetCountry) {
    return null;
  }

  const rulesRecord = await db.countryComplianceRules.findUnique({
    where: { country: targetCountry },
  });

  if (!rulesRecord) {
    return null;
  }

  const rules = JSON.parse(rulesRecord.rules);
  const requiredDocs: string[] = rules.requiredDocuments || [];
  const jurisdictionCode: string =
    rules.jurisdictionCode ||
    (targetCountry === 'India'
      ? 'IN'
      : targetCountry === 'Singapore'
      ? 'SG'
      : targetCountry === 'USA'
      ? 'US'
      : 'EU');

  const [company, startupDocs] = await Promise.all([
    db.company.findUnique({ where: { id: companyId } }),
    db.document.findMany({
      where: {
        companyId,
        status: { in: ['VERIFIED', 'Verified'] },
      },
    }),
  ]);

  const startupDocCategories = new Set(startupDocs.map((d) => normalizeDocTypeCode(d.type)));

  const aggregatedMetrics: Record<string, any> = {
    companyName: company?.name,
    registrationNumber: company?.regNumber,
  };
  for (const doc of startupDocs) {
    try {
      const parsed = JSON.parse(doc.ocrData || '{}');
      Object.assign(aggregatedMetrics, parsed);
    } catch {
      // Ignore malformed OCR JSON
    }
  }

  const availableDocs: string[] = [];
  const missingDocs: string[] = [];

  for (const req of requiredDocs) {
    if (startupDocCategories.has(normalizeDocTypeCode(req))) {
      availableDocs.push(req);
    } else {
      missingDocs.push(req);
    }
  }

  let deterministicAudit: RAGResponse['deterministicAudit'] | undefined;
  const nextSteps: string[] = [];

  try {
    const audit = await runMultiBorderAudit({
      situation_mode: 1,
      startup_id: company?.gcpStartupId || undefined,
      jurisdictions: [jurisdictionCode],
      corporate_metrics: aggregatedMetrics,
    });
    deterministicAudit = {
      overallStatus: audit.overall_status,
      identifiedRisks: audit.identified_risks || [],
      futureObligations: audit.future_obligations || [],
    };

    for (const action of audit.recommended_actions || []) {
      nextSteps.push(action);
    }
  } catch {
    // FastAPI offline fallback
  }

  if (missingDocs.length > 0) {
    nextSteps.unshift(
      `Upload and verify the missing compliance documents: ${missingDocs.map((d) => `**${d}**`).join(', ')}.`
    );
    for (const missing of missingDocs) {
      if (rules.guidelines && rules.guidelines[missing]) {
        nextSteps.push(`Provide **${missing}**: ${rules.guidelines[missing]}`);
      }
    }
  } else if (nextSteps.length === 0) {
    nextSteps.push(
      `All mandatory documents for **${targetCountry} (${jurisdictionCode})** are verified in your Passport.`
    );
  }

  nextSteps.push(
    `Share your Verified W3C Verifiable Credential via a selective-disclosure \`T_share\` token with the **${rules.regulatoryBody}** partner gateway.`
  );

  const readinessStatus: 'VERIFIED' | 'ACTION_REQUIRED' =
    missingDocs.length === 0 &&
    (!deterministicAudit || deterministicAudit.overallStatus === 'COMPLIANT')
      ? 'VERIFIED'
      : 'ACTION_REQUIRED';

  const verifiedDocumentsSummary = `${availableDocs.length} of ${requiredDocs.length} Required Jurisdiction Documents Verified`;

  const checkpoints: Array<{ id: string; label: string; description: string }> =
    rules.regulatoryCheckpoints || [];
  const checkpointsSection =
    checkpoints.length > 0
      ? `\n\n### ⚖️ Deterministic Regulatory Checkpoints (${jurisdictionCode})\n` +
        checkpoints.map((cp) => `* **${cp.label}:** ${cp.description}`).join('\n')
      : '';

  const risksSection =
    deterministicAudit && deterministicAudit.identifiedRisks.length > 0
      ? `\n\n### ⚠️ Identified Regulatory Risks\n` +
        deterministicAudit.identifiedRisks.map((r) => `* ${r}`).join('\n')
      : '';

  const availableDocsStr =
    availableDocs.length > 0
      ? availableDocs.map((d) => `\`${d}\` (Verified ✅)`).join(', ')
      : '_None_';

  const missingDocsStr =
    missingDocs.length > 0
      ? missingDocs.map((d) => `\`${d}\` (Missing ❌)`).join(', ')
      : '_None_';

  const answer = `Based on your request, I have retrieved the deterministic compliance regulations for **${targetCountry} (${jurisdictionCode})** (regulated by **${rules.regulatoryBody}**) and audited them against your Verified Compliance Passport.

### 🌐 Jurisdiction Verification Analysis
* **Target Jurisdiction:** ${targetCountry} (${jurisdictionCode})
* **Regulatory Authority:** ${rules.regulatoryBody}
* **General Requirement:** ${rules.description}
* **Checklist Status:** **${verifiedDocumentsSummary}** (${readinessStatus === 'VERIFIED' ? 'Ready for Expansion' : 'Action Required'})${
    deterministicAudit ? `\n* **Rules Engine Verdict:** **${deterministicAudit.overallStatus}**` : ''
  }

### 📑 Document Verification Audit
* **Verified Documents:** ${availableDocsStr}
* **Missing Documents Needed:** ${missingDocsStr}${checkpointsSection}${risksSection}

### 🚀 Recommended Next Steps for ${targetCountry} Expansion
${nextSteps.map((step, idx) => `${idx + 1}. ${step}`).join('\n')}

*Estimated compliance clearance timeline for ${targetCountry}: **${rules.estimatedTimeline}** after all required credentials pass Step 2 verification.*`;

  return {
    answer,
    country: targetCountry,
    jurisdictionCode,
    availableDocs,
    missingDocs,
    readinessStatus,
    verifiedDocumentsSummary,
    nextSteps,
    deterministicAudit,
  };
}
