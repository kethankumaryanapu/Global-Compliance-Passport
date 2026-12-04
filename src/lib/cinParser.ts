/**
 * Indian Corporate Identification Number (CIN) & LLPIN Parser
 * and Dynamic 3-Layer Regulatory Document Checklist Engine.
 */

export interface RequiredDocumentSpec {
  type: string;
  label: string;
  layer: 1 | 2 | 3;
  layerName: string;
  description: string;
  patternHint?: string;
}

export interface ParsedCIN {
  raw: string;
  isValid: boolean;
  format: 'CIN' | 'LLPIN' | 'FOREIGN_OR_OTHER';
  listingStatus: 'Listed' | 'Unlisted' | 'N/A';
  listingCode: string;
  nicCode: string;
  nicPrefix: string;
  stateCode: string;
  stateName: string;
  incorporationYear: number | null;
  entityCode: string;
  corporateType: string;
  rocRegistrationNumber: string;
  industrySector: string;
  validationMessage: string;
}

const CIN_REGEX = /^([LU])(\d{5})([A-Z]{2})(\d{4})([A-Z]{3})(\d{6})$/;
const LLPIN_REGEX = /^([A-Z]{3})-?(\d{4})$/;

const STATE_MAP: Record<string, string> = {
  AN: 'Andaman & Nicobar Islands',
  AP: 'Andhra Pradesh',
  AR: 'Arunachal Pradesh',
  AS: 'Assam',
  BR: 'Bihar',
  CH: 'Chandigarh',
  CT: 'Chhattisgarh',
  CG: 'Chhattisgarh',
  DD: 'Daman & Diu',
  DL: 'Delhi',
  DN: 'Dadra & Nagar Haveli',
  GA: 'Goa',
  GJ: 'Gujarat',
  HP: 'Himachal Pradesh',
  HR: 'Haryana',
  JH: 'Jharkhand',
  JK: 'Jammu & Kashmir',
  KA: 'Karnataka',
  KL: 'Kerala',
  LA: 'Ladakh',
  LD: 'Lakshadweep',
  MH: 'Maharashtra',
  ML: 'Meghalaya',
  MN: 'Manipur',
  MP: 'Madhya Pradesh',
  MZ: 'Mizoram',
  NL: 'Nagaland',
  OR: 'Odisha',
  OD: 'Odisha',
  PB: 'Punjab',
  PY: 'Puducherry',
  RJ: 'Rajasthan',
  SK: 'Sikkim',
  TG: 'Telangana',
  TS: 'Telangana',
  TN: 'Tamil Nadu',
  TR: 'Tripura',
  UK: 'Uttarakhand',
  UR: 'Uttarakhand',
  UT: 'Uttarakhand',
  UP: 'Uttar Pradesh',
  WB: 'West Bengal',
};

const ENTITY_TYPE_MAP: Record<string, string> = {
  PTC: 'Private Limited Company',
  PLC: 'Public Limited Company',
  OPC: 'One Person Company (OPC)',
  NPL: 'Section 8 / Nidhi Non-Profit Company',
  GOI: 'Government of India Company',
  SGC: 'State Government Company',
  FTC: 'Foreign Subsidiary Company',
  GAP: 'Guarantee & Association Company',
  ULT: 'Unlimited Liability Company',
};

function resolveIndustryFromNicPrefix(nicPrefix: string): {
  sector: string;
  requirement: RequiredDocumentSpec;
} {
  const num = parseInt(nicPrefix, 10);

  if (['10', '11', '56'].includes(nicPrefix)) {
    return {
      sector: 'Food & Beverage',
      requirement: {
        type: 'FSSAI',
        label: 'FSSAI License',
        layer: 3,
        layerName: 'Industry / NIC Activity Specific',
        description: '14-digit Food Safety and Standards Authority of India license for food/beverage operations.',
        patternHint: '14-digit FSSAI License Number',
      },
    };
  }

  if (['62', '63', '72'].includes(nicPrefix)) {
    return {
      sector: 'IT / Software Services',
      requirement: {
        type: 'STPI_SHOPS',
        label: 'Shops & Establishment / STPI Registration',
        layer: 3,
        layerName: 'Industry / NIC Activity Specific',
        description: 'Software Technology Parks of India (STPI) or State Shops & Establishment registration.',
        patternHint: 'STPI / Shops & Establishment Registration ID',
      },
    };
  }

  if (['21', '86'].includes(nicPrefix)) {
    return {
      sector: 'Pharma & Healthcare',
      requirement: {
        type: 'DRUG_LICENSE',
        label: 'Drug License / Clinical Establishment Registration',
        layer: 3,
        layerName: 'Industry / NIC Activity Specific',
        description: 'CDSCO / State Drug Control License or Clinical Establishment Registration certificate.',
        patternHint: 'Drug / Clinical License Number',
      },
    };
  }

  if (['64', '65', '66'].includes(nicPrefix)) {
    return {
      sector: 'Fintech / Financial Services',
      requirement: {
        type: 'RBI_NBFC',
        label: 'RBI NBFC / Payment Aggregator License',
        layer: 3,
        layerName: 'Industry / NIC Activity Specific',
        description: 'Reserve Bank of India NBFC Certificate of Registration or Payment Aggregator authorization.',
        patternHint: 'RBI Authorization / CoR Number',
      },
    };
  }

  if (!Number.isNaN(num) && num >= 13 && num <= 33) {
    return {
      sector: 'Manufacturing & Industrial',
      requirement: {
        type: 'FACTORY_POLLUTION',
        label: 'Factory License & Pollution Control NOC (CFE/CFO)',
        layer: 3,
        layerName: 'Industry / NIC Activity Specific',
        description: 'State Factories Act License and State Pollution Control Board Consent (CFE/CFO).',
        patternHint: 'Factory License & PCB NOC Number',
      },
    };
  }

  if (['46', '47'].includes(nicPrefix)) {
    return {
      sector: 'Retail / E-Commerce',
      requirement: {
        type: 'LEGAL_METROLOGY_IEC',
        label: 'Legal Metrology / Import Export Code (IEC)',
        layer: 3,
        layerName: 'Industry / NIC Activity Specific',
        description: 'Legal Metrology Packaged Commodities registration or DGFT Import Export Code (IEC).',
        patternHint: '10-character IEC / LM Registration ID',
      },
    };
  }

  return {
    sector: 'General Commercial Services',
    requirement: {
      type: 'TRADE_LICENSE',
      label: 'Shops & Establishment Trade License',
      layer: 3,
      layerName: 'Industry / NIC Activity Specific',
      description: 'Municipal Trade License or State Shops & Establishment Registration Certificate.',
      patternHint: 'Municipal Trade License Number',
    },
  };
}

/**
 * Validates and decodes a 21-character Indian CIN or 7-character LLPIN.
 */
export function parseCIN(cin: string): ParsedCIN {
  const cleaned = (cin || '').trim().toUpperCase();

  const cinMatch = CIN_REGEX.exec(cleaned);
  if (cinMatch) {
    const [, listingCode, nicCode, stateCode, yearStr, entityCode, rocNum] = cinMatch;
    const nicPrefix = nicCode.slice(0, 2);
    const incorporationYear = parseInt(yearStr, 10);
    const currentYear = new Date().getFullYear() + 1;
    const validYear = incorporationYear >= 1900 && incorporationYear <= currentYear;
    const stateName = STATE_MAP[stateCode] || `ROC Jurisdiction (${stateCode})`;
    const baseEntity = ENTITY_TYPE_MAP[entityCode] || `Corporate Entity (${entityCode})`;
    const listingStatus = listingCode === 'L' ? 'Listed' : 'Unlisted';
    const corporateType =
      listingCode === 'L' ? `Listed ${baseEntity}` : `${listingStatus} ${baseEntity}`;
    const { sector } = resolveIndustryFromNicPrefix(nicPrefix);

    return {
      raw: cleaned,
      isValid: validYear,
      format: 'CIN',
      listingStatus,
      listingCode,
      nicCode,
      nicPrefix,
      stateCode,
      stateName,
      incorporationYear,
      entityCode,
      corporateType,
      rocRegistrationNumber: rocNum,
      industrySector: sector,
      validationMessage: validYear
        ? 'Valid 21-character MCA Corporate Identification Number (CIN).'
        : `Invalid incorporation year (${yearStr}) inside CIN.`,
    };
  }

  const llpMatch = LLPIN_REGEX.exec(cleaned);
  if (llpMatch) {
    return {
      raw: cleaned,
      isValid: true,
      format: 'LLPIN',
      listingStatus: 'N/A',
      listingCode: '',
      nicCode: '',
      nicPrefix: '',
      stateCode: 'IN',
      stateName: 'India (MCA LLP Registry)',
      incorporationYear: null,
      entityCode: 'LLP',
      corporateType: 'Limited Liability Partnership (LLP)',
      rocRegistrationNumber: llpMatch[2],
      industrySector: 'LLP / Designated Services',
      validationMessage: 'Valid 7-character MCA Limited Liability Partnership Identification Number (LLPIN).',
    };
  }

  return {
    raw: cleaned,
    isValid: false,
    format: 'FOREIGN_OR_OTHER',
    listingStatus: 'N/A',
    listingCode: '',
    nicCode: '',
    nicPrefix: '',
    stateCode: '',
    stateName: 'Unrecognized / Non-MCA',
    incorporationYear: null,
    entityCode: '',
    corporateType: 'Unverified Registration Format',
    rocRegistrationNumber: '',
    industrySector: 'General Commercial Services',
    validationMessage:
      cleaned.length === 0
        ? 'Enter a 21-character Indian CIN (e.g. U72900TS2026PTC198432) or 7-character LLPIN.'
        : 'Format does not match standard 21-char CIN or 7-char LLPIN; showing baseline requirements.',
  };
}

/**
 * Dynamically computes the 3-layer mandatory compliance document checklist for a CIN / LLPIN.
 */
export function getRequiredDocumentsForCIN(cin: string): {
  parsed: ParsedCIN;
  requirements: RequiredDocumentSpec[];
} {
  const parsed = parseCIN(cin);

  // Layer 1 — Core MCA Documents (all companies)
  const layer1: RequiredDocumentSpec[] = [
    {
      type: 'INCORPORATION',
      label: 'Certificate of Incorporation (COI)',
      layer: 1,
      layerName: 'Core MCA Documents',
      description: 'Official MCA Certificate of Incorporation displaying matching 21-char CIN or LLPIN.',
      patternHint: '21-char CIN or 7-char LLPIN',
    },
    {
      type: 'MOA_AOA',
      label: 'Memorandum & Articles of Association (MOA/AOA)',
      layer: 1,
      layerName: 'Core MCA Documents',
      description: 'Registered e-MOA (INC-33) and e-AOA (INC-34) charter documents filed with ROC.',
      patternHint: 'MCA SRN / CIN reference',
    },
    {
      type: 'PAN',
      label: 'Company PAN',
      layer: 1,
      layerName: 'Core MCA Documents',
      description: 'Income Tax Department 10-character Corporate Permanent Account Number.',
      patternHint: '10-char PAN (e.g. ABCDE1234F)',
    },
    {
      type: 'GST',
      label: 'GST Certificate',
      layer: 1,
      layerName: 'Core MCA Documents',
      description: 'Goods & Services Tax Registration Certificate (Form GST REG-06).',
      patternHint: '15-char GSTIN (e.g. 36ABCDE1234F1Z5)',
    },
  ];

  // Layer 2 — Corporate Entity-Type Specific
  const layer2: RequiredDocumentSpec[] = [];
  if (parsed.entityCode === 'PTC') {
    layer2.push({
      type: 'BOARD_RESOLUTION',
      label: 'Share Certificates / Board Resolution',
      layer: 2,
      layerName: 'Corporate Entity-Type Specific',
      description: 'Signed Board Resolution authorizing compliance passport & Form SH-1 Share Certificates.',
      patternHint: 'Board Resolution Date & CIN',
    });
  } else if (parsed.entityCode === 'PLC') {
    layer2.push({
      type: 'INC_20A',
      label: 'Certificate of Commencement of Business (INC-20A)',
      layer: 2,
      layerName: 'Corporate Entity-Type Specific',
      description: 'MCA Form INC-20A Declaration for Commencement of Business for Public Limited entities.',
      patternHint: 'INC-20A SRN & CIN',
    });
    if (parsed.listingCode === 'L') {
      layer2.push({
        type: 'SEBI_LISTING',
        label: 'SEBI Listing Agreement',
        layer: 2,
        layerName: 'Corporate Entity-Type Specific',
        description: 'NSE/BSE SEBI (LODR) Listing Agreement required for Listed Public Companies (L).',
        patternHint: 'SEBI / Exchange Scrip Code',
      });
    }
  } else if (parsed.entityCode === 'OPC') {
    layer2.push({
      type: 'INC_3',
      label: 'Nominee Consent Form (Form INC-3)',
      layer: 2,
      layerName: 'Corporate Entity-Type Specific',
      description: 'Mandatory MCA Form INC-3 written consent of the sole member nominee.',
      patternHint: 'Form INC-3 & Nominee PAN',
    });
  } else if (parsed.entityCode === 'NPL') {
    layer2.push({
      type: 'SECTION_8_LICENSE',
      label: 'Section 8 License (Form INC-16) / 12A-80G Certificate',
      layer: 2,
      layerName: 'Corporate Entity-Type Specific',
      description: 'Central Government Section 8 License (INC-16) and Income Tax 12A/80G registration.',
      patternHint: 'INC-16 License Number',
    });
  } else if (parsed.entityCode === 'GOI' || parsed.entityCode === 'SGC') {
    layer2.push({
      type: 'GOVT_SANCTION',
      label: 'Government Sanction / Gazette Notification',
      layer: 2,
      layerName: 'Corporate Entity-Type Specific',
      description: 'Official Central/State Government Sanction Order or Gazette Notification.',
      patternHint: 'Gazette / Sanction Reference No.',
    });
  } else if (parsed.entityCode === 'LLP') {
    layer2.push({
      type: 'LLP_AGREEMENT',
      label: 'LLP Agreement (Form 3) & DPINs',
      layer: 2,
      layerName: 'Corporate Entity-Type Specific',
      description: 'Registered MCA Form 3 LLP Agreement and Designated Partner Identification Numbers.',
      patternHint: 'LLPIN & Form 3 SRN',
    });
  }

  // Layer 3 — Industry / Activity Specific
  const layer3: RequiredDocumentSpec[] = [];
  if (parsed.format === 'CIN' || parsed.format === 'FOREIGN_OR_OTHER') {
    const { requirement } = resolveIndustryFromNicPrefix(parsed.nicPrefix);
    layer3.push(requirement);
  } else if (parsed.format === 'LLPIN') {
    layer3.push(resolveIndustryFromNicPrefix('').requirement);
  }

  return {
    parsed,
    requirements: [...layer1, ...layer2, ...layer3],
  };
}
