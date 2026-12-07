import { db } from './db';
import { getRequiredDocumentsForCIN } from './cinParser';
import { DOCUMENT_SAFE_SELECT } from './documentStorage';
import {
  issueW3CCredential,
  registerGcpStartup,
  runMultiBorderAudit,
  verifyW3CCredential,
  W3CVerifiableCredentialDoc,
} from './gcpBackend';

const COUNTRY_TO_CODE: Record<string, string> = {
  INDIA: 'IN',
  IN: 'IN',
  SINGAPORE: 'SG',
  SG: 'SG',
  USA: 'US',
  US: 'US',
  'UNITED STATES': 'US',
  'EUROPEAN UNION': 'EU',
  EUROPE: 'EU',
  EU: 'EU',
  GERMANY: 'EU',
};

export function mapCountryToJurisdictionCode(country?: string | null): string {
  if (!country) return 'IN';
  return COUNTRY_TO_CODE[country.trim().toUpperCase()] || 'IN';
}

function parseOcrJson(raw: string): Record<string, any> {
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
}

export interface SyncedPassportResult {
  passport: any;
  gcpStartupId: string | null;
  w3cVc: W3CVerifiableCredentialDoc | null;
  backendSynced: boolean;
  backendWarning?: string;
}

/**
 * Auto-heals Prisma <-> FastAPI startup synchronization.
 * Ensures the company exists in backend/compliance_passport.db and saves its
 * canonical gcpStartupId back to prisma/dev.db if missing or out-of-sync.
 */
export async function ensureCompanySyncedWithFastAPI(
  companyId: string,
  extraCorporateMetrics?: Record<string, unknown>
): Promise<string | null> {
  const company = await db.company.findUnique({
    where: { id: companyId },
    include: { passport: true },
  });

  if (!company) {
    return null;
  }

  const { parsed: parsedCin } = getRequiredDocumentsForCIN(company.regNumber);
  const primaryJurisdiction = mapCountryToJurisdictionCode(company.country);

  try {
    const gcpStartup = await registerGcpStartup({
      company_name: company.name,
      registration_number: company.regNumber,
      primary_jurisdiction: primaryJurisdiction,
      target_jurisdictions: ['IN', 'SG', 'US', 'EU'].filter((j) => j !== primaryJurisdiction),
      entity_type: parsedCin.corporateType || 'Private Limited',
      corporate_metrics: {
        cin: primaryJurisdiction === 'IN' ? company.regNumber : undefined,
        cin_status: parsedCin.isValid ? 'ACTIVE' : undefined,
        acra_uen: primaryJurisdiction === 'SG' ? company.regNumber : undefined,
        irs_ein: primaryJurisdiction === 'US' ? company.regNumber : undefined,
        passportStatus: company.passport?.status || 'PENDING_VERIFICATION',
        ...(extraCorporateMetrics || {}),
      },
    });

    if (company.gcpStartupId !== gcpStartup.id) {
      await db.company.update({
        where: { id: company.id },
        data: { gcpStartupId: gcpStartup.id },
      });
    }

    return gcpStartup.id;
  } catch (error: any) {
    console.warn('FastAPI startup auto-sync deferred (backend offline):', error?.message);
    return company.gcpStartupId || null;
  }
}

export function isFastApiStartupNotFoundError(error: unknown): boolean {
  const err = error as { status?: number; message?: string } | null | undefined;
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  if (msg.includes('startup not found')) return true;
  return err.status === 404 && (msg.includes('startup') || msg.includes('not found'));
}

/**
 * Lazy FastAPI re-sync helper for ephemeral FastAPI SQLite cold starts on Render.
 * If FastAPI responds with 404 "Startup not found", re-registers the company from
 * PostgreSQL via POST /api/gcp/startups, updates gcpStartupId, and retries once.
 */
export async function withFastApiStartupRetry<T>(
  companyId: string,
  operation: (gcpStartupId: string) => Promise<T>,
  initialGcpStartupId?: string | null
): Promise<T> {
  let startupId = initialGcpStartupId || (await ensureCompanySyncedWithFastAPI(companyId));
  if (!startupId) {
    throw new Error('Unable to register company with FastAPI microservice.');
  }

  try {
    return await operation(startupId);
  } catch (error: any) {
    if (!isFastApiStartupNotFoundError(error) && error?.status !== 404) {
      throw error;
    }

    const rehydratedId = await ensureCompanySyncedWithFastAPI(companyId);
    if (!rehydratedId) {
      throw error;
    }
    return await operation(rehydratedId);
  }
}

/**
 * Ensures the startup is registered in the FastAPI GCP microservice, issues/refreshes
 * a signed W3C Verifiable Credential when needed, verifies cryptographic latency,
 * and persists the VC JSON, algorithm, and verification latency in Prisma.
 */
export async function syncCompanyW3CPassport(
  companyId: string,
  options?: {
    forceRefresh?: boolean;
    algorithm?: 'RSA-PSS' | 'HMAC-SHA256';
  }
): Promise<SyncedPassportResult | null> {
  const passport = await db.compliancePassport.findUnique({
    where: { companyId },
    include: {
      company: {
        include: {
          documents: {
            where: { status: { in: ['VERIFIED', 'Verified'] } },
            select: DOCUMENT_SAFE_SELECT,
            orderBy: { createdAt: 'desc' },
          },
        },
      },
    },
  });

  if (!passport) {
    return null;
  }

  const company = passport.company;
  const verifiedDocs = company.documents || [];
  const { parsed: parsedCin, requirements } = getRequiredDocumentsForCIN(company.regNumber);

  // Aggregate key structured fields from verified compliance documents
  let gstin: string | null = null;
  let pan: string | null = null;
  let cin: string | null = null;
  let acraUen: string | null = null;
  let irsEin: string | null = null;
  let hasVerifiedKyc = false;
  let hasTaxCert = false;

  for (const doc of verifiedDocs) {
    const ocr = parseOcrJson(doc.ocrData);
    const t = (doc.type || '').toUpperCase();
    if (!gstin && (ocr.gstin || ocr.gstNumber)) gstin = String(ocr.gstin || ocr.gstNumber);
    if (!pan && (ocr.pan || ocr.panNumber)) pan = String(ocr.pan || ocr.panNumber);
    if (!cin && ocr.cin) cin = String(ocr.cin);
    if (!acraUen && (ocr.acra_uen || ocr.uen)) acraUen = String(ocr.acra_uen || ocr.uen);
    if (!irsEin && (ocr.irs_ein || ocr.ein || ocr.taxpayerId || ocr.taxId)) {
      irsEin = String(ocr.irs_ein || ocr.ein || ocr.taxpayerId || ocr.taxId);
    }
    if (t.includes('KYC') || t.includes('DIR-3') || t.includes('PASSPORT')) {
      hasVerifiedKyc = true;
    }
    if (t.includes('TAX')) {
      hasTaxCert = true;
    }
  }

  const primaryJurisdiction = mapCountryToJurisdictionCode(company.country);
  const claims: Record<string, unknown> = {
    passportId: passport.passportId,
    companyName: company.name,
    registrationNumber: company.regNumber,
    entityType: parsedCin.corporateType,
    passportStatus: passport.status,
    verifiedDocumentsCount: passport.verifiedCount,
    requiredDocumentsCount: passport.requiredCount || requirements.length,
    primaryJurisdiction,
    industry: company.industry || parsedCin.industrySector,
    country: company.country || 'India',
    gstin: gstin || 'N/A',
    pan: pan || 'N/A',
    cin: cin || company.regNumber,
    rbi_fema_compliant: Boolean(cin && (hasTaxCert || passport.status === 'VERIFIED')),
    dins_verified: hasVerifiedKyc || passport.status === 'VERIFIED',
    acra_uen: acraUen || (primaryJurisdiction === 'SG' ? company.regNumber : null),
    irs_ein: irsEin || (primaryJurisdiction === 'US' ? company.regNumber : null),
    verifiedDocumentTypes: verifiedDocs.map((d) => d.type),
  };

  let gcpStartupId = company.gcpStartupId || null;
  let w3cVc: W3CVerifiableCredentialDoc | null = passport.w3cVcJson
    ? (JSON.parse(passport.w3cVcJson) as W3CVerifiableCredentialDoc)
    : null;
  let updatedPassport = passport;

  try {
    const gcpStartup = await registerGcpStartup({
      company_name: company.name,
      registration_number: company.regNumber,
      primary_jurisdiction: primaryJurisdiction,
      target_jurisdictions: ['IN', 'SG', 'US', 'EU'].filter((j) => j !== primaryJurisdiction),
      entity_type: parsedCin.corporateType || 'Private Limited',
      corporate_metrics: {
        cin: cin || company.regNumber,
        cin_status: 'ACTIVE',
        dins_verified: claims.dins_verified,
        fema_fc_gpr_filed: claims.rbi_fema_compliant,
        acra_uen: claims.acra_uen,
        irs_ein: claims.irs_ein,
        passportStatus: passport.status,
      },
    });

    gcpStartupId = gcpStartup.id;
    if (company.gcpStartupId !== gcpStartupId) {
      await db.company.update({
        where: { id: company.id },
        data: { gcpStartupId },
      });
    }

    const vcSubject = (w3cVc as any)?.credentialSubject || {};
    const claimDrift =
      vcSubject.passportStatus !== passport.status ||
      vcSubject.verifiedDocumentsCount !== passport.verifiedCount;

    let shouldIssue =
      Boolean(options?.forceRefresh) || !passport.vcId || !passport.w3cVcJson || claimDrift;

    if (!shouldIssue && passport.vcId) {
      try {
        const verifiedExisting = await verifyW3CCredential({
          vc_id: passport.vcId,
          verifier_id: 'did:gcp:verifier:portal',
        });
        if (!verifiedExisting.valid) {
          shouldIssue = true;
        } else if (passport.verificationLatencyMs !== verifiedExisting.latency_ms) {
          updatedPassport = await db.compliancePassport.update({
            where: { id: passport.id },
            data: { verificationLatencyMs: verifiedExisting.latency_ms },
            include: {
              company: {
                include: {
                  documents: {
                    where: { status: { in: ['VERIFIED', 'Verified'] } },
                    select: DOCUMENT_SAFE_SELECT,
                    orderBy: { createdAt: 'desc' },
                  },
                },
              },
            },
          });
        }
      } catch (err: any) {
        if (err?.status === 404) {
          shouldIssue = true;
        } else {
          throw err;
        }
      }
    }

    if (shouldIssue) {
      const issued = await withFastApiStartupRetry(
        company.id,
        (resolvedStartupId) =>
          issueW3CCredential({
            startup_id: resolvedStartupId,
            credential_type: 'GlobalCompliancePassportCredential',
            claims,
            algorithm: options?.algorithm || 'RSA-PSS',
            validity_days: 365,
          }),
        gcpStartupId
      );

      gcpStartupId = issued.startup_id || gcpStartupId;

      const verified = await verifyW3CCredential({
        vc_id: issued.vc_id,
        verifier_id: 'did:gcp:verifier:issuance-check',
      });

      w3cVc = issued.vc_document;
      updatedPassport = await db.compliancePassport.update({
        where: { id: passport.id },
        data: {
          vcId: issued.vc_id,
          w3cVcJson: JSON.stringify(issued.vc_document),
          signatureAlgorithm: issued.signature_algorithm,
          verificationLatencyMs: verified.latency_ms,
          digitalSignature: `${issued.signature_algorithm}:${issued.payload_hash}`,
          generatedAt: new Date(issued.issued_at),
          expiresAt: new Date(issued.expires_at),
        },
        include: {
          company: {
            include: {
              documents: {
                where: { status: { in: ['VERIFIED', 'Verified'] } },
                select: DOCUMENT_SAFE_SELECT,
                orderBy: { createdAt: 'desc' },
              },
            },
          },
        },
      });
    }

    return {
      passport: updatedPassport,
      gcpStartupId,
      w3cVc,
      backendSynced: true,
    };
  } catch (error: any) {
    console.warn('GCP FastAPI backend sync unavailable, returning Prisma state:', error?.message);
    return {
      passport: updatedPassport,
      gcpStartupId,
      w3cVc,
      backendSynced: false,
      backendWarning: error?.message || 'GCP FastAPI microservice unreachable',
    };
  }
}

/**
 * Issues/refreshes a W3C Verifiable Credential in FastAPI and executes a Situation 3
 * multi-jurisdictional audit so compliance_passport.db stays synchronized after Step 2 approval.
 */
export async function syncAndAuditCompanyWithFastAPI(companyId: string): Promise<void> {
  try {
    const synced = await syncCompanyW3CPassport(companyId, { forceRefresh: true });
    if (!synced || !synced.backendSynced || !synced.gcpStartupId || !synced.passport.vcId) {
      return;
    }

    const primaryCode = mapCountryToJurisdictionCode(synced.passport.company?.country);
    const jurisdictions = Array.from(new Set([primaryCode, 'IN', 'SG', 'US', 'EU']));

    await withFastApiStartupRetry(
      companyId,
      (resolvedStartupId) =>
        runMultiBorderAudit({
          situation_mode: 3,
          startup_id: resolvedStartupId,
          vc_id: synced.passport.vcId,
          jurisdictions,
          cross_border_metrics: {
            passportStatus: synced.passport.status,
          },
        }),
      synced.gcpStartupId
    );
  } catch (error: any) {
    console.warn('Background FastAPI VC/audit sync failed:', error?.message);
  }
}
