import zlib from 'zlib';
import crypto from 'crypto';
import { normalizeDocTypeCode } from './passportStatus';
import type { ForensicCheckItem } from './gcpBackend';

export interface Step1CheckSummary {
  label: string;
  passed: boolean;
  detail?: string;
}

export interface Step1VerificationOutput {
  verdict: 'ACCEPTED' | 'REJECTED';
  status: 'STEP_1_PASSED' | 'AUTO_REJECTED';
  slot: string;
  slotLabel: string;
  detectedSlot: string;
  detectedSlotLabel: string;
  detectedId: string | null;
  message: string;
  sha256Hash: string;
  extractedText: string;
  extractedFields: Record<string, string | null>;
  checks: Step1CheckSummary[];
  forensicChecks: ForensicCheckItem[];
  reasons: string[];
  softNotes: string[];
}

const SLOT_DISPLAY_NAMES: Record<string, string> = {
  INCORPORATION: 'Certificate of Incorporation',
  MOA_AOA: 'Memorandum & Articles of Association',
  PAN: 'Company PAN',
  GST: 'GST Certificate',
  BOARD_RESOLUTION: 'Share Certificates / Board Resolution',
  FSSAI: 'FSSAI License',
  STPI_SHOPS: 'Shops & Establishment / STPI Registration',
  DPIIT: 'DPIIT Startup Recognition',
  KYC: 'Director KYC (DIN / Personal PAN)',
  INC_3: 'Nominee Consent Form (Form INC-3)',
  INC_20A: 'Certificate of Commencement of Business (INC-20A)',
  SEBI_LISTING: 'SEBI Listing Agreement',
  SECTION_8_LICENSE: 'Section 8 License (Form INC-16)',
  OTHER: 'Supporting Compliance Document',
};

const CIN_STRICT_RE = /^[UL]\d{5}[A-Z]{2}\d{4}(?:PTC|PLC|OPC|NPL|GOI|SGC|FTC|FLC|ULL|ULT)\d{6}$/;
const CIN_FLEX_RE = /\b([UL]\s*\d{5}\s*[A-Z]{2}\s*\d{4}\s*(?:PTC|PLC|OPC|NPL|GOI|SGC|FTC|FLC|ULL|ULT)\s*\d{6})\b/g;
const LLPIN_FLEX_RE = /\b([A-Z]{3}\s*-?\s*\d{4})\b/g;
const PAN_FLEX_RE = /\b([A-Z]{5}\s*\d{4}\s*[A-Z])\b/g;
const PAN_STRICT_RE = /^[A-Z]{5}\d{4}[A-Z]$/;
const GSTIN_STRICT_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_FLEX_RE = /\b(\d{2}\s*[A-Z]{5}\s*\d{4}\s*[A-Z]\s*[1-9A-Z]\s*Z\s*[0-9A-Z])\b/g;
const FSSAI_RE = /\b([12]\d{13})\b/g;
const DIN_RE = /\b(\d{8})\b/g;
const STPI_RE = /\b((?:STPI|SEA|SHOPS|SE|LABOUR|REG|DPIIT)[/-][A-Z0-9/-]{3,24})\b/g;

const EDITOR_SIGNATURES = [
  'adobe photoshop',
  'photoshop',
  'canva',
  'gimp',
  'figma',
  'picsart',
  'photopea',
  'snapseed',
];

const JUNK_NON_COMPLIANCE_KEYWORDS = [
  'BUS PASS',
  'TSRTC',
  'RTC',
  'TICKET',
  'STUDENT ID',
  'COLLEGE ID',
  'HALL TICKET',
  'MARKSHEET',
  'RESUME',
  'CURRICULUM VITAE',
  'GROCERY',
];

const CIN_STATE_TO_TIN: Record<string, string> = {
  JK: '01',
  HP: '02',
  PB: '03',
  CH: '04',
  UK: '05',
  UR: '05',
  HR: '06',
  DL: '07',
  RJ: '08',
  UP: '09',
  BR: '10',
  SK: '11',
  AR: '12',
  NL: '13',
  MN: '14',
  MZ: '15',
  TR: '16',
  ML: '17',
  AS: '18',
  WB: '19',
  JH: '20',
  OR: '21',
  OD: '21',
  CT: '22',
  CG: '22',
  MP: '23',
  GJ: '24',
  DD: '25',
  DN: '26',
  MH: '27',
  KA: '29',
  GA: '30',
  LD: '31',
  KL: '32',
  TN: '33',
  PY: '34',
  AN: '35',
  TS: '36',
  TG: '36',
  AP: '37',
  LA: '38',
};

interface SlotClassifierRule {
  minHeaders: number;
  headers: string[];
}

const PRIMARY_SLOTS = [
  'INCORPORATION',
  'MOA_AOA',
  'PAN',
  'GST',
  'BOARD_RESOLUTION',
  'FSSAI',
] as const;

const SLOT_RULES: Record<string, SlotClassifierRule> = {
  INCORPORATION: {
    minHeaders: 2,
    headers: [
      'CERTIFICATE OF INCORPORATION',
      'MINISTRY OF CORPORATE AFFAIRS',
      'COMPANIES ACT',
      'CENTRAL REGISTRATION CENTRE',
      'REGISTRAR OF COMPANIES',
      'INCORPORATED ON',
      'CORPORATE IDENTITY NUMBER',
    ],
  },
  MOA_AOA: {
    minHeaders: 2,
    headers: [
      'MEMORANDUM OF ASSOCIATION',
      'ARTICLES OF ASSOCIATION',
      'INC-33',
      'INC-34',
      'E-MOA',
      'E-AOA',
      'MAIN OBJECTS',
      'AUTHORIZED SHARE CAPITAL',
      'LIABILITY OF MEMBERS',
      'REGISTERED OFFICE STATE',
      'MINISTRY OF CORPORATE AFFAIRS',
    ],
  },
  PAN: {
    minHeaders: 2,
    headers: [
      'INCOME TAX',
      'INCOME TAX DEPARTMENT',
      'PERMANENT ACCOUNT NUMBER',
      'GOVT. OF INDIA',
      'GOVT OF INDIA',
      'DATE OF INCORPORATION',
    ],
  },
  GST: {
    minHeaders: 2,
    headers: [
      'GST',
      'REG-06',
      'GSTIN',
      'REGISTRATION CERTIFICATE',
      'LEGAL NAME',
      'TRADE NAME',
      'CONSTITUTION OF BUSINESS',
      'DATE OF LIABILITY',
      'JURISDICTION',
      'GSTN',
    ],
  },
  BOARD_RESOLUTION: {
    minHeaders: 2,
    headers: [
      'SHARE CERTIFICATE',
      'FORM NO. SH-1',
      'SH-1',
      'EQUITY SHARES',
      'REGISTERED HOLDER',
      'DISTINCTIVE NUMBERS',
      'FOLIO NO',
      'REG. FOLIO',
      'BOARD RESOLUTION',
      'AUTHORIZED SIGNATORY',
      'CERTIFIED TRUE COPY',
    ],
  },
  FSSAI: {
    minHeaders: 2,
    headers: [
      'FSSAI',
      'FOOD SAFETY',
      'STANDARDS AUTHORITY OF INDIA',
      'FORM C',
      'STATE LICENSE',
      'CENTRAL LICENSE',
      'LICENSE NUMBER',
      'KIND OF BUSINESS',
      'PREMISES ADDRESS',
      'DESIGNATED OFFICER',
    ],
  },
  STPI_SHOPS: {
    minHeaders: 1,
    headers: [
      'STPI',
      'SOFTWARE TECHNOLOGY PARKS OF INDIA',
      'SHOPS AND ESTABLISHMENTS',
      'SHOPS & ESTABLISHMENT',
      'DEPARTMENT OF LABOUR',
    ],
  },
  DPIIT: {
    minHeaders: 1,
    headers: ['DPIIT', 'STARTUP INDIA', 'DEPARTMENT FOR PROMOTION OF INDUSTRY'],
  },
  KYC: {
    minHeaders: 1,
    headers: [
      'DIRECTOR KYC',
      'DIR-3 KYC',
      'DIRECTOR IDENTIFICATION NUMBER',
      'DIN',
      'PERMANENT ACCOUNT NUMBER',
      'AADHAAR',
      'PASSPORT',
    ],
  },
  INC_3: {
    minHeaders: 1,
    headers: ['INC-3', 'NOMINEE CONSENT', 'CONSENT OF NOMINEE'],
  },
  INC_20A: {
    minHeaders: 1,
    headers: ['INC-20A', 'COMMENCEMENT OF BUSINESS'],
  },
  SEBI_LISTING: {
    minHeaders: 1,
    headers: ['SEBI', 'LISTING AGREEMENT', 'LODR'],
  },
  SECTION_8_LICENSE: {
    minHeaders: 1,
    headers: ['INC-16', 'SECTION 8', '12A', '80G'],
  },
};

export function normalizeSlotCode(slot: string): string {
  const s = (slot || '').trim().toUpperCase();
  if (s === 'COI' || s === 'INCORPORATION') return 'INCORPORATION';
  if (s === 'MOA' || s === 'AOA' || s === 'MOA_AOA') return 'MOA_AOA';
  if (s === 'SHARE_CERT' || s === 'SHARE_CERTIFICATES' || s === 'BOARD_RES') {
    return 'BOARD_RESOLUTION';
  }
  if (s === 'DIRECTOR_KYC') return 'KYC';
  if (s === 'STPI') return 'STPI_SHOPS';
  return normalizeDocTypeCode(s);
}

export function verifyGstinChecksumMod36(gstin: string): boolean {
  const clean = (gstin || '').trim().toUpperCase();
  if (!GSTIN_STRICT_RE.test(clean)) return false;
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let total = 0;
  for (let i = 0; i < 14; i += 1) {
    const cp = alphabet.indexOf(clean[i]);
    if (cp < 0) return false;
    const factor = i % 2 === 0 ? 1 : 2;
    const prod = cp * factor;
    total += Math.floor(prod / 36) + (prod % 36);
  }
  const expectedChar = alphabet[(36 - (total % 36)) % 36];
  return clean[14] === expectedChar;
}

function collapseToUpperSearchable(raw: string): string {
  return (raw || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
}

function detectMagicFormat(buffer: Buffer, filename: string): { fmt: string; error: string | null } {
  if (!buffer || buffer.length < 10) {
    return { fmt: 'CORRUPT', error: 'Uploaded file is empty or corrupt.' };
  }

  const ext = (filename || '').includes('.') ? '.' + filename.split('.').pop()!.toLowerCase() : '';
  let actual: string | null = null;

  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-' || buffer.subarray(0, 64).includes('%PDF-')) {
    actual = 'PDF';
  } else if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    actual = 'PNG';
  } else if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    actual = 'JPEG';
  } else if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    actual = 'WEBP';
  } else if (!buffer.subarray(0, Math.min(2048, buffer.length)).includes(0)) {
    actual = 'TXT';
  }

  if (!actual) {
    return { fmt: 'UNKNOWN', error: 'Unsupported or corrupted binary file format.' };
  }

  const expectedMap: Record<string, string[]> = {
    '.pdf': ['PDF'],
    '.png': ['PNG'],
    '.jpg': ['JPEG'],
    '.jpeg': ['JPEG'],
    '.webp': ['WEBP'],
    '.txt': ['TXT'],
  };
  if (ext && expectedMap[ext] && !expectedMap[ext].includes(actual)) {
    return {
      fmt: 'SPOOFED',
      error: `File extension '${ext}' contradicts actual binary signature (${actual}).`,
    };
  }

  return { fmt: actual, error: null };
}

function detectEditorMetadataSignature(buffer: Buffer): string | null {
  const head = buffer.subarray(0, Math.min(131072, buffer.length)).toString('latin1');
  const tail =
    buffer.length > 131072
      ? buffer.subarray(Math.max(0, buffer.length - 65536)).toString('latin1')
      : '';
  const combined = `${head} ${tail}`.toLowerCase();
  for (const sig of EDITOR_SIGNATURES) {
    if (combined.includes(sig)) {
      return sig;
    }
  }
  return null;
}

function extractTextFromPdfBuffer(buffer: Buffer): string {
  const raw = buffer.toString('latin1');
  const parts: string[] = [];

  // Attempt inflating FlateDecode streams as well as scanning raw Tj operators
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  let inspected = 0;
  while ((match = streamRegex.exec(raw)) !== null && inspected < 30) {
    inspected += 1;
    const rawStreamBytes = Buffer.from(match[1], 'latin1');
    let textStream = match[1];
    try {
      const inflated = zlib.inflateSync(rawStreamBytes);
      textStream = inflated.toString('latin1');
    } catch {
      // Not flate-compressed or partial stream; fall back to raw stream text
    }
    const tjMatches = textStream.match(/\(([^()\\]{2,200})\)\s*Tj/g) || [];
    for (const tj of tjMatches) {
      parts.push(tj.replace(/\)\s*Tj$/, '').slice(1));
    }
    const tjArrayMatches = textStream.match(/\[([^\]]{2,400})\]\s*TJ/g) || [];
    for (const tja of tjArrayMatches) {
      const inner = tja.match(/\(([^()\\]{1,120})\)/g) || [];
      parts.push(inner.map((s) => s.slice(1, -1)).join(''));
    }
  }

  if (parts.join(' ').trim().length < 20) {
    // Fallback for plain/uncompressed PDF text strings
    const plainParen = raw.match(/\(([A-Za-z0-9 .,:/&-]{4,140})\)/g) || [];
    for (const p of plainParen.slice(0, 120)) {
      parts.push(p.slice(1, -1));
    }
  }

  return parts.join(' ');
}

function extractCins(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(CIN_FLEX_RE)) {
    const clean = m[1].replace(/\s+/g, '');
    if (CIN_STRICT_RE.test(clean) && !out.includes(clean)) {
      out.push(clean);
    }
  }
  return out;
}

function extractPans(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(PAN_FLEX_RE)) {
    const clean = m[1].replace(/\s+/g, '');
    if (PAN_STRICT_RE.test(clean) && !out.includes(clean)) {
      out.push(clean);
    }
  }
  return out;
}

function extractGstins(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(GSTIN_FLEX_RE)) {
    const clean = m[1].replace(/\s+/g, '');
    if (GSTIN_STRICT_RE.test(clean) && !out.includes(clean)) {
      out.push(clean);
    }
  }
  return out;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 1) return 2;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const tmp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = Math.min(prev, dp[j], dp[j - 1]) + 1;
      }
      prev = tmp;
    }
  }
  return dp[b.length];
}

function tokenizeCoreCompany(raw: string): string[] {
  return (raw || '')
    .toUpperCase()
    .replace(/\b(PRIVATE|LIMITED|PVT|LTD|LLP|OPC|INC|CORP)\b/g, ' ')
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function computeFuzzyTokenOverlap(companyName: string, docText: string): number {
  const coreTokens = tokenizeCoreCompany(companyName);
  if (coreTokens.length === 0) return 1;
  const docTokens = (docText || '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  let matched = 0;
  for (const ct of coreTokens) {
    const ok = docTokens.some((dt) => dt === ct || levenshtein(ct, dt) <= 1);
    if (ok) matched += 1;
  }
  return matched / coreTokens.length;
}

function countHeaders(slotCode: string, searchableUpper: string): number {
  const rule = SLOT_RULES[slotCode];
  if (!rule) return 0;
  // Normalize dotted GOVT. OF INDIA vs GOVT OF INDIA cleanly
  const normalized = searchableUpper.replace(/GOVT\.\s+OF\s+INDIA/g, 'GOVT OF INDIA');
  let hits = 0;
  for (const h of rule.headers) {
    const targetH = h.replace(/GOVT\.\s+OF\s+INDIA/g, 'GOVT OF INDIA');
    if (normalized.includes(targetH)) {
      hits += 1;
    }
  }
  return hits;
}

function detectBestMatchingSlot(
  searchableUpper: string,
  extracted: {
    cins: string[];
    gstins: string[];
    pans: string[];
    fssais: string[];
  }
): { slot: string; score: number } {
  const scores: Record<string, number> = {};

  for (const s of Object.keys(SLOT_RULES)) {
    const hits = countHeaders(s, searchableUpper);
    let score = hits * 10;

    if (s === 'GST' && extracted.gstins.length > 0 && hits >= 1) score += 12;
    if (s === 'PAN' && extracted.pans.length > 0 && extracted.gstins.length === 0 && hits >= 1) {
      score += 10;
    }
    if (s === 'FSSAI' && extracted.fssais.length > 0 && hits >= 1) score += 12;
    if (
      s === 'INCORPORATION' &&
      extracted.cins.length > 0 &&
      searchableUpper.includes('CERTIFICATE OF INCORPORATION')
    ) {
      score += 12;
    }

    if (score > 0) scores[s] = score;
  }

  let bestSlot = 'UNKNOWN';
  let bestScore = 0;
  for (const [k, v] of Object.entries(scores)) {
    if (v > bestScore) {
      bestScore = v;
      bestSlot = k;
    }
  }
  return { slot: bestSlot, score: bestScore };
}

export function verifyDocumentStep1(params: {
  fileBuffer: Buffer;
  filename: string;
  targetSlot: string;
  clientOcrText?: string;
  companyName: string;
  registeredCin: string;
  existingPan?: string | null;
}): Step1VerificationOutput {
  const {
    fileBuffer,
    filename,
    targetSlot,
    clientOcrText,
    companyName,
    registeredCin,
    existingPan,
  } = params;

  const slotCode = normalizeSlotCode(targetSlot);
  const expectedSlotLabel = SLOT_DISPLAY_NAMES[slotCode] || targetSlot;
  const sha256Hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');

  // 1. Magic Bytes & Tamper Signature Forensics
  const magic = detectMagicFormat(fileBuffer, filename);
  const editorSig = !magic.error ? detectEditorMetadataSignature(fileBuffer) : null;
  const integrityPassed = !magic.error && !editorSig;
  const integrityReason = magic.error
    ? magic.error
    : editorSig
    ? `Tampered metadata detected: editing tool signature '${editorSig}' found.`
    : null;

  // 2. Gather Document Text (strictly ignore filename)
  let rawText = (clientOcrText || '').trim();
  if (magic.fmt === 'TXT') {
    rawText = fileBuffer.toString('utf8');
  } else if (magic.fmt === 'PDF') {
    const pdfText = extractTextFromPdfBuffer(fileBuffer);
    rawText = `${rawText} ${pdfText}`.trim();
  }

  const searchableUpper = collapseToUpperSearchable(rawText);
  const alnumCount = searchableUpper.replace(/[^A-Z0-9]/g, '').length;

  const cins = extractCins(searchableUpper);
  const llpins = Array.from(searchableUpper.matchAll(LLPIN_FLEX_RE)).map((m) =>
    m[1].replace(/\s+/g, '')
  );
  const gstins = extractGstins(searchableUpper);
  const pans = extractPans(searchableUpper);
  const fssais = Array.from(searchableUpper.matchAll(FSSAI_RE)).map((m) => m[1]);
  const stpis = Array.from(searchableUpper.matchAll(STPI_RE)).map((m) => m[1]);
  const dins = Array.from(searchableUpper.matchAll(DIN_RE)).map((m) => m[1]);

  const extractedFields: Record<string, string | null> = {
    cin: cins[0] || null,
    gstin: gstins[0] || null,
    pan: gstins[0] ? gstins[0].slice(2, 12) : pans[0] || null,
    fssai: fssais[0] || null,
    din: dins[0] || null,
    documentNumber:
      gstins[0] || fssais[0] || pans[0] || cins[0] || llpins[0] || stpis[0] || null,
  };

  // 3. Classify & Validate Target Slot Heading + Cross-Slot Rejection
  const { slot: bestSlot, score: bestScore } = detectBestMatchingSlot(searchableUpper, {
    cins,
    gstins,
    pans,
    fssais,
  });
  const detectedSlotLabel = SLOT_DISPLAY_NAMES[bestSlot] || 'Unrecognized Document';

  let slotPassed = true;
  let slotReason: string | null = null;

  if (alnumCount < 25) {
    slotPassed = false;
    slotReason = 'Unreadable or blank image — no verifiable document text detected';
  } else if (slotCode !== 'OTHER') {
    const targetRule = SLOT_RULES[slotCode] || { minHeaders: 1, headers: [] };
    const targetHits = countHeaders(slotCode, searchableUpper);
    const hasJunk = JUNK_NON_COMPLIANCE_KEYWORDS.some((kw) => searchableUpper.includes(kw));

    // Check if another primary slot clearly dominates (cross-slot mismatch)
    const targetScore = targetHits * 10;
    const isStrongerOtherSlot =
      bestSlot !== 'UNKNOWN' &&
      bestSlot !== slotCode &&
      !(slotCode === 'KYC' && bestSlot === 'PAN') &&
      (bestScore > targetScore ||
        (slotCode === 'MOA_AOA' && ['PAN', 'GST', 'FSSAI', 'BOARD_RESOLUTION'].includes(bestSlot)));

    if (isStrongerOtherSlot && (targetHits < targetRule.minHeaders || bestScore >= 20)) {
      slotPassed = false;
      slotReason = `Wrong Document Slot: Detected ${detectedSlotLabel}, but this slot requires ${expectedSlotLabel}.`;
    } else if (hasJunk && targetHits < targetRule.minHeaders) {
      slotPassed = false;
      slotReason = `Document Type Mismatch: Uploaded file does not match official ${expectedSlotLabel} format.`;
    } else if (targetHits < targetRule.minHeaders) {
      slotPassed = false;
      slotReason = `Document Type Mismatch: Uploaded file does not match official ${expectedSlotLabel} format.`;
    }
  }

  // 4. Statutory Pattern & Checksum Verification
  let formatPassed = true;
  let formatReason: string | null = null;
  let detectedId: string | null = extractedFields.documentNumber;

  if (alnumCount < 25) {
    formatPassed = false;
    formatReason = 'No statutory identifiers could be read.';
  } else if (slotCode === 'INCORPORATION') {
    if (cins.length > 0) {
      detectedId = cins[0];
    } else if (llpins.length > 0) {
      detectedId = llpins[0];
    } else {
      formatPassed = false;
      formatReason = `Missing valid 21-char Indian CIN or 7-char LLPIN for ${expectedSlotLabel}.`;
    }
  } else if (slotCode === 'PAN') {
    if (pans.length === 0) {
      formatPassed = false;
      formatReason = 'Missing valid 10-character Indian PAN.';
    } else {
      detectedId = pans[0];
      if (pans[0][3] === 'P') {
        formatPassed = false;
        formatReason = `Personal PAN '${pans[0]}' cannot be used for Company PAN (4th character must be 'C' or 'F').`;
      }
    }
  } else if (slotCode === 'GST') {
    if (gstins.length === 0) {
      formatPassed = false;
      formatReason = 'Missing valid 15-character GSTIN on GST Certificate.';
    } else {
      detectedId = gstins[0];
      if (!verifyGstinChecksumMod36(gstins[0])) {
        formatPassed = false;
        formatReason = `Invalid GSTIN '${gstins[0]}': failed official Mod-36 checksum verification.`;
      }
    }
  } else if (slotCode === 'FSSAI') {
    if (fssais.length === 0) {
      formatPassed = false;
      formatReason = 'Missing valid 14-digit FSSAI License number.';
    } else {
      detectedId = fssais[0];
    }
  }

  // 5. Statutory & Cross-Document Entity Identity Consistency
  // Hard-reject ONLY on concrete conflicts (CIN, state jurisdiction, or cross-doc PAN).
  // Display/trade vs legal name differences pass Step 1 with a soft note for Step 2 Admin visual review.
  let entityPassed = true;
  let entityReason: string | null = null;
  const softNotes: string[] = [];
  const regCinClean = (registeredCin || '').replace(/\s+/g, '').trim().toUpperCase();
  const existingPanClean = (existingPan || '').replace(/\s+/g, '').trim().toUpperCase();
  const uploadedCompanyPan =
    slotCode === 'GST' && gstins[0]
      ? gstins[0].slice(2, 12)
      : slotCode === 'PAN' && pans[0]
      ? pans[0]
      : null;

  if (alnumCount < 25) {
    entityPassed = false;
    entityReason = 'Unable to verify entity identity on unreadable file.';
  } else if (cins.length > 0 && CIN_STRICT_RE.test(regCinClean) && !cins.includes(regCinClean)) {
    // 1. Conflicting CIN
    entityPassed = false;
    entityReason = 'CIN mismatch: document CIN does not match registered entity CIN.';
  } else if (CIN_STRICT_RE.test(regCinClean)) {
    // 2. Conflicting State / Jurisdiction Code (for GST or FSSAI)
    const cinState = regCinClean.slice(6, 8);
    const expectedTin = CIN_STATE_TO_TIN[cinState];
    if (expectedTin) {
      if (slotCode === 'GST' && gstins[0] && gstins[0].slice(0, 2) !== expectedTin) {
        entityPassed = false;
        entityReason = 'State jurisdiction mismatch with registered CIN.';
      } else if (slotCode === 'FSSAI' && fssais[0] && fssais[0].slice(1, 3) !== expectedTin) {
        entityPassed = false;
        entityReason = 'State jurisdiction mismatch with registered CIN.';
      }
    }
  }

  // 3. Conflicting Cross-Document PAN (for PAN or GST slots)
  if (
    entityPassed &&
    existingPanClean &&
    PAN_STRICT_RE.test(existingPanClean) &&
    uploadedCompanyPan &&
    PAN_STRICT_RE.test(uploadedCompanyPan) &&
    uploadedCompanyPan !== existingPanClean
  ) {
    entityPassed = false;
    entityReason = 'Cross-document PAN mismatch with previously verified filings.';
  }

  // Soft informational note for trade/legal name variance (never auto-rejects)
  if (entityPassed && slotCode !== 'KYC' && companyName.trim()) {
    const overlap = computeFuzzyTokenOverlap(companyName, searchableUpper);
    if (overlap < 0.5) {
      const note = 'Trade/legal name variance flagged for Step 2 Admin visual review';
      softNotes.push(note);
      extractedFields.identityVarianceNote = note;
    }
  }

  const reasons = [integrityReason, slotReason, formatReason, entityReason].filter(
    (r): r is string => Boolean(r)
  );
  const accepted = reasons.length === 0;

  const baseEntityDetail = cins.includes(regCinClean)
    ? `Registered CIN '${regCinClean}' confirmed.`
    : 'Statutory identifiers consistent with registered entity.';
  const entityDetail =
    entityReason ||
    (softNotes.length > 0 ? `${baseEntityDetail} ${softNotes[0]}.` : baseEntityDetail);

  const checks: Step1CheckSummary[] = [
    {
      label: 'File Integrity & Magic Bytes',
      passed: integrityPassed,
      detail: integrityReason || `Valid ${magic.fmt} container; SHA-256 computed.`,
    },
    {
      label: 'Slot Heading & Statutory Match',
      passed: slotPassed,
      detail: slotReason || `Verified official ${expectedSlotLabel} headings.`,
    },
    {
      label: 'Statutory Format & Checksum',
      passed: formatPassed,
      detail:
        formatReason ||
        (detectedId
          ? `Validated identifier: ${detectedId}`
          : `Statutory ${expectedSlotLabel} rules satisfied.`),
    },
    {
      label: 'Entity Identity Consistency',
      passed: entityPassed,
      detail: entityDetail,
    },
  ];

  const forensicChecks: ForensicCheckItem[] = [
    {
      id: 'magic_bytes',
      category: 'FORENSIC',
      label: 'File Integrity & Magic Bytes',
      status: integrityPassed ? 'PASS' : 'FAIL',
      detail: checks[0].detail || '',
    },
    {
      id: 'slot_match',
      category: 'CLASSIFICATION',
      label: 'Slot Heading & Statutory Match',
      status: slotPassed ? 'PASS' : 'FAIL',
      detail: checks[1].detail || '',
    },
    {
      id: 'id_checksum',
      category: 'STATUTORY',
      label: 'Statutory Format & Checksum',
      status: formatPassed ? 'PASS' : 'FAIL',
      detail: checks[2].detail || '',
    },
    {
      id: 'identity_binding',
      category: 'CROSS_CHECK',
      label: 'Entity Identity Consistency',
      status: entityPassed ? 'PASS' : 'FAIL',
      detail: checks[3].detail || '',
    },
  ];

  const primaryMessage = accepted
    ? `${expectedSlotLabel} verified by Step 1 Machine Check and added successfully.`
    : reasons[0];

  return {
    verdict: accepted ? 'ACCEPTED' : 'REJECTED',
    status: accepted ? 'STEP_1_PASSED' : 'AUTO_REJECTED',
    slot: slotCode,
    slotLabel: expectedSlotLabel,
    detectedSlot: bestSlot,
    detectedSlotLabel,
    detectedId,
    message: primaryMessage,
    sha256Hash,
    extractedText: searchableUpper.slice(0, 2000),
    extractedFields,
    checks,
    forensicChecks,
    reasons,
    softNotes,
  };
}
