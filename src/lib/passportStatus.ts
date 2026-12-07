import { db } from './db';
import { getRequiredDocumentsForCIN } from './cinParser';

export function normalizeDocTypeCode(type: string): string {
  const t = (type || '').trim().toUpperCase();
  if (t === 'INCORPORATION' || t.includes('INCORPORATION') || t === 'COI') return 'INCORPORATION';
  if (t === 'MOA_AOA' || t.includes('MOA') || t.includes('AOA')) return 'MOA_AOA';
  if (t === 'PAN' || t.includes('PAN CARD') || t.includes('COMPANY PAN')) return 'PAN';
  if (t === 'GST' || t.includes('GST')) return 'GST';
  if (t === 'BOARD_RESOLUTION' || t.includes('BOARD RESOLUTION') || t.includes('SHARE CERTIFICATE')) {
    return 'BOARD_RESOLUTION';
  }
  if (t === 'INC_20A' || t.includes('INC-20A') || t.includes('COMMENCEMENT')) return 'INC_20A';
  if (t === 'SEBI_LISTING' || t.includes('SEBI')) return 'SEBI_LISTING';
  if (t === 'INC_3' || t.includes('INC-3') || t.includes('NOMINEE')) return 'INC_3';
  if (t === 'SECTION_8_LICENSE' || t.includes('SECTION 8') || t.includes('INC-16') || t.includes('12A')) {
    return 'SECTION_8_LICENSE';
  }
  if (t === 'GOVT_SANCTION' || t.includes('GAZETTE') || t.includes('SANCTION')) return 'GOVT_SANCTION';
  if (t === 'LLP_AGREEMENT' || t.includes('LLP')) return 'LLP_AGREEMENT';
  if (t === 'FSSAI' || t.includes('FSSAI')) return 'FSSAI';
  if (t === 'STPI_SHOPS' || t.includes('STPI')) return 'STPI_SHOPS';
  if (t === 'DRUG_LICENSE' || t.includes('DRUG') || t.includes('CLINICAL')) return 'DRUG_LICENSE';
  if (t === 'RBI_NBFC' || t.includes('NBFC') || t.includes('PAYMENT AGGREGATOR') || t.includes('RBI')) {
    return 'RBI_NBFC';
  }
  if (t === 'FACTORY_POLLUTION' || t.includes('FACTORY') || t.includes('POLLUTION')) {
    return 'FACTORY_POLLUTION';
  }
  if (t === 'LEGAL_METROLOGY_IEC' || t.includes('METROLOGY') || t.includes('IEC')) {
    return 'LEGAL_METROLOGY_IEC';
  }
  if (t === 'TRADE_LICENSE' || t.includes('TRADE LICENSE') || t.includes('SHOPS & ESTABLISHMENT')) {
    return 'TRADE_LICENSE';
  }
  if (t === 'KYC' || t.includes('DIR-3') || t.includes('DIRECTOR')) return 'KYC';
  if (t === 'BANK_PROOF' || t.includes('BANK')) return 'BANK_PROOF';
  if (t === 'PASSPORT' || t.includes('PASSPORT')) return 'PASSPORT';
  if (t === 'TAX_CERTIFICATE' || t.includes('TAX')) return 'TAX_CERTIFICATE';
  if (t === 'BUSINESS_LICENSE' || t.includes('BUSINESS LICENSE')) return 'BUSINESS_LICENSE';
  if (t === 'FINANCIALS' || t.includes('FINANCIAL')) return 'FINANCIALS';
  return t;
}

export type CompanyVerificationState =
  | 'INCOMPLETE'
  | 'PENDING_ADMIN_REVIEW'
  | 'VERIFIED'
  | 'REJECTED_COOLDOWN'
  | 'PERMANENTLY_REJECTED';

export interface CompanyVerificationProgress {
  verificationStatus: CompanyVerificationState;
  adminReviewAttempts: number;
  cooldownUntil: string | null;
  lastRejectionReason: string | null;
  step1PassedCount: number;
  totalRequiredCount: number;
}

/**
 * Recomputes a company's verificationStatus based on CIN mandatory Step 1 completion,
 * Step 2 Admin verification, 7-day cooldown expiry, and 3-attempt lifetime cap.
 */
export async function recomputeCompanyVerificationStatus(
  companyId: string
): Promise<CompanyVerificationProgress> {
  const company = await db.company.findUnique({
    where: { id: companyId },
    include: {
      documents: {
        select: { id: true, type: true, status: true },
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!company) {
    return {
      verificationStatus: 'INCOMPLETE',
      adminReviewAttempts: 0,
      cooldownUntil: null,
      lastRejectionReason: null,
      step1PassedCount: 0,
      totalRequiredCount: 0,
    };
  }

  const { requirements } = getRequiredDocumentsForCIN(company.regNumber);
  const totalRequiredCount = requirements.length;

  const step1PassedSet = new Set<string>();
  const verifiedSet = new Set<string>();
  for (const doc of company.documents) {
    const code = normalizeDocTypeCode(doc.type);
    if (
      doc.status === 'PENDING_ADMIN_REVIEW' ||
      doc.status === 'VERIFIED' ||
      doc.status === 'Verified'
    ) {
      step1PassedSet.add(code);
    }
    if (doc.status === 'VERIFIED' || doc.status === 'Verified') {
      verifiedSet.add(code);
    }
  }

  let step1PassedCount = 0;
  let verifiedRequiredCount = 0;
  for (const req of requirements) {
    const reqCode = normalizeDocTypeCode(req.type);
    if (step1PassedSet.has(reqCode)) step1PassedCount += 1;
    if (verifiedSet.has(reqCode)) verifiedRequiredCount += 1;
  }

  const attempts = company.adminReviewAttempts || 0;
  const now = new Date();
  let nextStatus: CompanyVerificationState;
  let nextCooldownUntil: Date | null = company.cooldownUntil;

  if (company.verificationStatus === 'PERMANENTLY_REJECTED' || attempts >= 3) {
    nextStatus = 'PERMANENTLY_REJECTED';
    nextCooldownUntil = null;
  } else if (
    company.verificationStatus === 'REJECTED_COOLDOWN' &&
    company.cooldownUntil &&
    now < new Date(company.cooldownUntil)
  ) {
    nextStatus = 'REJECTED_COOLDOWN';
  } else {
    nextCooldownUntil = null;
    if (totalRequiredCount > 0 && verifiedRequiredCount === totalRequiredCount) {
      nextStatus = 'VERIFIED';
    } else if (totalRequiredCount > 0 && step1PassedCount === totalRequiredCount) {
      nextStatus = 'PENDING_ADMIN_REVIEW';
    } else {
      nextStatus = 'INCOMPLETE';
    }
  }

  const cooldownChanged =
    (nextCooldownUntil?.toISOString() || null) !==
    (company.cooldownUntil ? new Date(company.cooldownUntil).toISOString() : null);

  if (nextStatus !== company.verificationStatus || cooldownChanged) {
    await db.company.update({
      where: { id: company.id },
      data: {
        verificationStatus: nextStatus,
        cooldownUntil: nextCooldownUntil,
      },
    });
  }

  return {
    verificationStatus: nextStatus,
    adminReviewAttempts: attempts,
    cooldownUntil: nextCooldownUntil ? nextCooldownUntil.toISOString() : null,
    lastRejectionReason: company.lastRejectionReason || null,
    step1PassedCount,
    totalRequiredCount,
  };
}

export interface PassportStatusSummary {
  passportStatus: 'VERIFIED' | 'PENDING_VERIFICATION' | 'REVOKED';
  verifiedCount: number;
  totalRequired: number;
  verifiedRequiredTypes: string[];
  missingRequiredTypes: string[];
}

/**
 * Single source of truth for recalculating a startup's binary Compliance Passport status
 * from its CIN-driven dynamic required documents. A passport becomes VERIFIED only when
 * every mandatory CIN-specific document has passed both Step 1 (Machine) and Step 2 (Admin).
 */
export async function recalculatePassportStatus(
  companyId: string
): Promise<PassportStatusSummary> {
  const company = await db.company.findUnique({
    where: { id: companyId },
    include: {
      documents: {
        select: {
          id: true,
          type: true,
          status: true,
        },
        orderBy: { createdAt: 'desc' },
      },
      passport: true,
    },
  });

  if (!company) {
    return {
      passportStatus: 'PENDING_VERIFICATION',
      verifiedCount: 0,
      totalRequired: 0,
      verifiedRequiredTypes: [],
      missingRequiredTypes: [],
    };
  }

  const { requirements } = getRequiredDocumentsForCIN(company.regNumber);
  const verifiedTypesSet = new Set<string>();

  for (const doc of company.documents) {
    if (doc.status === 'VERIFIED' || doc.status === 'Verified') {
      verifiedTypesSet.add(normalizeDocTypeCode(doc.type));
    }
  }

  const verifiedRequiredTypes: string[] = [];
  const missingRequiredTypes: string[] = [];

  for (const req of requirements) {
    const normReq = normalizeDocTypeCode(req.type);
    if (verifiedTypesSet.has(normReq)) {
      verifiedRequiredTypes.push(req.type);
    } else {
      missingRequiredTypes.push(req.type);
    }
  }

  const verifiedCount = verifiedRequiredTypes.length;
  const totalRequired = requirements.length;

  const isRevoked = company.passport?.status === 'REVOKED';
  const passportStatus: 'VERIFIED' | 'PENDING_VERIFICATION' | 'REVOKED' = isRevoked
    ? 'REVOKED'
    : totalRequired > 0 && verifiedCount === totalRequired
    ? 'VERIFIED'
    : 'PENDING_VERIFICATION';

  const sig = `SHA256:${passportStatus}_${companyId.slice(0, 8)}_${verifiedCount}OF${totalRequired}_${Date.now()}`;

  if (company.passport) {
    await db.compliancePassport.update({
      where: { id: company.passport.id },
      data: {
        status: passportStatus,
        verifiedCount,
        requiredCount: totalRequired,
        qrCode: `GCP:${passportStatus}:${company.regNumber}:${company.passport.passportId}`,
        digitalSignature: sig,
      },
    });
  } else {
    const expiresAt = new Date();
    expiresAt.setFullYear(expiresAt.getFullYear() + 1);
    const shortReg = company.regNumber.replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase() || '0000';
    const rand4 = Math.floor(1000 + Math.random() * 9000);
    const newPassportId = `GCP-${shortReg}-${rand4}`;
    await db.compliancePassport.create({
      data: {
        passportId: newPassportId,
        companyId,
        status: passportStatus,
        verifiedCount,
        requiredCount: totalRequired,
        qrCode: `GCP:${passportStatus}:${company.regNumber}:${newPassportId}`,
        digitalSignature: sig,
        expiresAt,
      },
    });
  }

  // Notify institutions with active applications
  const activeApplications = await db.request.findMany({
    where: {
      companyId,
      status: { in: ['SUBMITTED', 'UNDER_REVIEW', 'ADDITIONAL_DOCUMENTS_REQUESTED', 'PENDING'] },
    },
    include: {
      institution: {
        include: { user: true },
      },
    },
  });

  for (const app of activeApplications) {
    if (app.institution?.user) {
      await db.notification.create({
        data: {
          userId: app.institution.user.id,
          title: 'Passport Status Updated',
          message: `${company.name} Compliance Passport is now ${passportStatus} (${verifiedCount} of ${totalRequired} Required Documents Verified).`,
          type: 'SHARED',
        },
      });
    }
  }

  return {
    passportStatus,
    verifiedCount,
    totalRequired,
    verifiedRequiredTypes,
    missingRequiredTypes,
  };
}
