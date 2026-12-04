import { db } from '@/lib/db';
import { getRequiredDocumentsForCIN, ParsedCIN, RequiredDocumentSpec } from '@/lib/cinParser';

const CIN_STRICT_REGEX =
  /^[UL](\d{5})([A-Z]{2})(\d{4})(PTC|PLC|OPC|NPL|GOI|SGC|FTC|FLC|ULL|ULT)(\d{6})$/;
const LLPIN_STRICT_REGEX = /^([A-Z]{3})-?(\d{4})$/;

const OFFICIAL_MCA_ROC_STATES = new Set([
  'AN', 'AP', 'AR', 'AS', 'BR', 'CG', 'CH', 'CT', 'DD', 'DL', 'DN',
  'GA', 'GJ', 'HP', 'HR', 'JH', 'JK', 'KA', 'KL', 'LA', 'LD',
  'MH', 'ML', 'MN', 'MP', 'MZ', 'NL', 'OD', 'OR', 'PB', 'PY', 'RJ',
  'SK', 'TG', 'TN', 'TR', 'TS', 'UK', 'UP', 'UR', 'UT', 'WB',
]);

export type CrnVerificationErrorCode =
  | 'INVALID_CRN_FORMAT'
  | 'INVALID_ROC_CODE'
  | 'INVALID_NIC_DIVISION'
  | 'INVALID_INCORPORATION_YEAR'
  | 'CRN_ALREADY_REGISTERED';

export interface VerifiedMcaRecord {
  crn: string;
  legalName: string;
  companyStatus: string;
  corporateType: string;
  rocState: string;
  incorporationYear: number;
  industrySector: string;
  registeredAddress: string | null;
}

export interface CrnVerificationResult {
  valid: boolean;
  code?: CrnVerificationErrorCode;
  message: string;
  source?: 'MCA_REGISTRY' | 'FORMAT_VERIFIED';
  normalizedCrn: string;
  suggestedLegalName?: string;
  record?: VerifiedMcaRecord;
  parsed?: ParsedCIN;
  requiredDocuments?: RequiredDocumentSpec[];
}

export function normalizeCrnInput(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

function getLookupCandidates(normalized: string): {
  canonical: string;
  candidates: string[];
  format: 'CIN' | 'LLPIN' | 'INVALID';
  cinMatch: RegExpExecArray | null;
  llpinMatch: RegExpExecArray | null;
} {
  const cinMatch = CIN_STRICT_REGEX.exec(normalized);
  if (cinMatch) {
    return {
      canonical: normalized,
      candidates: [normalized],
      format: 'CIN',
      cinMatch,
      llpinMatch: null,
    };
  }

  const llpinMatch = LLPIN_STRICT_REGEX.exec(normalized);
  if (llpinMatch) {
    const prefix = llpinMatch[1];
    const num = llpinMatch[2];
    const canonical = `${prefix}-${num}`;
    const compact = `${prefix}${num}`;
    return {
      canonical,
      candidates: [canonical, compact],
      format: 'LLPIN',
      cinMatch: null,
      llpinMatch,
    };
  }

  return {
    canonical: normalized,
    candidates: [normalized],
    format: 'INVALID',
    cinMatch: null,
    llpinMatch: null,
  };
}

export function validateCrnStructure(rawCrn: string): {
  valid: boolean;
  code?: CrnVerificationErrorCode;
  message: string;
  canonicalCrn: string;
  candidates: string[];
  parsed: ParsedCIN;
  requiredDocuments: RequiredDocumentSpec[];
} {
  const normalized = normalizeCrnInput(rawCrn);
  const { canonical, candidates, format, cinMatch } = getLookupCandidates(normalized);
  const { parsed, requirements } = getRequiredDocumentsForCIN(canonical);

  if (format === 'INVALID') {
    return {
      valid: false,
      code: 'INVALID_CRN_FORMAT',
      message:
        'Invalid CRN format. Enter a valid 21-character Indian CIN (e.g. U72900TS2026PTC198432) or 7-character LLPIN (e.g. AAJ-4821).',
      canonicalCrn: canonical,
      candidates,
      parsed,
      requiredDocuments: requirements,
    };
  }

  if (cinMatch) {
    const [, nicCode, stateCode, yearStr] = cinMatch;
    const nicDivision = parseInt(nicCode.slice(0, 2), 10);
    const incorporationYear = parseInt(yearStr, 10);
    const currentYear = new Date().getFullYear();

    if (Number.isNaN(nicDivision) || nicDivision < 1 || nicDivision > 99) {
      return {
        valid: false,
        code: 'INVALID_NIC_DIVISION',
        message: `Invalid NIC 2-digit activity division (${nicCode.slice(0, 2)}). Must be between 01 and 99.`,
        canonicalCrn: canonical,
        candidates,
        parsed,
        requiredDocuments: requirements,
      };
    }

    if (!OFFICIAL_MCA_ROC_STATES.has(stateCode)) {
      return {
        valid: false,
        code: 'INVALID_ROC_CODE',
        message: `Unrecognized MCA RoC state code "${stateCode}".`,
        canonicalCrn: canonical,
        candidates,
        parsed,
        requiredDocuments: requirements,
      };
    }

    if (Number.isNaN(incorporationYear) || incorporationYear < 1850 || incorporationYear > currentYear) {
      return {
        valid: false,
        code: 'INVALID_INCORPORATION_YEAR',
        message: `Invalid incorporation year (${yearStr}). Must be between 1850 and ${currentYear}.`,
        canonicalCrn: canonical,
        candidates,
        parsed,
        requiredDocuments: requirements,
      };
    }
  }

  return {
    valid: true,
    message: 'Valid MCA Corporate Registration Number.',
    canonicalCrn: canonical,
    candidates,
    parsed,
    requiredDocuments: requirements,
  };
}

/**
 * Validates strict CRN format & duplicate registration; optionally enriches with McaRegistryEntry suggestion.
 */
export async function verifyCrnAuthoritative(rawCrn: string): Promise<CrnVerificationResult> {
  // Step 1: Strict Structural Validation
  const structural = validateCrnStructure(rawCrn);
  if (!structural.valid) {
    return {
      valid: false,
      code: structural.code,
      message: structural.message,
      normalizedCrn: structural.canonicalCrn,
      parsed: structural.parsed,
      requiredDocuments: structural.requiredDocuments,
    };
  }

  // Step 2: Duplicate Registration Check against existing Company records
  const existingCompany = await db.company.findFirst({
    where: {
      regNumber: { in: structural.candidates },
    },
    select: { id: true, regNumber: true },
  });

  if (existingCompany) {
    return {
      valid: false,
      code: 'CRN_ALREADY_REGISTERED',
      message: 'This CRN is already registered on Global Compliance Passport.',
      normalizedCrn: structural.canonicalCrn,
      parsed: structural.parsed,
      requiredDocuments: structural.requiredDocuments,
    };
  }

  // Step 3: Optional MCA Registry lookup to suggest legal name when available
  const mcaEntry = await db.mcaRegistryEntry.findFirst({
    where: {
      crn: { in: structural.candidates },
    },
  });

  return {
    valid: true,
    source: mcaEntry ? 'MCA_REGISTRY' : 'FORMAT_VERIFIED',
    message: mcaEntry
      ? `Valid ${structural.parsed.format} (MCA record suggestion available).`
      : `Valid ${structural.parsed.format} format and available for registration.`,
    normalizedCrn: mcaEntry ? mcaEntry.crn : structural.canonicalCrn,
    suggestedLegalName: mcaEntry?.legalName || undefined,
    record: {
      crn: mcaEntry ? mcaEntry.crn : structural.canonicalCrn,
      legalName: mcaEntry?.legalName || '',
      companyStatus: mcaEntry?.companyStatus || 'ACTIVE',
      corporateType: mcaEntry?.corporateType || structural.parsed.corporateType,
      rocState: mcaEntry?.rocState || structural.parsed.stateCode || 'IN',
      incorporationYear:
        mcaEntry?.incorporationYear ||
        structural.parsed.incorporationYear ||
        new Date().getFullYear(),
      industrySector: mcaEntry?.industrySector || structural.parsed.industrySector,
      registeredAddress: mcaEntry?.registeredAddress ?? null,
    },
    parsed: structural.parsed,
    requiredDocuments: structural.requiredDocuments,
  };
}
