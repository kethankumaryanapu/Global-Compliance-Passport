const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

function computeSha256(contentOrBuffer) {
  return crypto
    .createHash('sha256')
    .update(Buffer.isBuffer(contentOrBuffer) ? contentOrBuffer : String(contentOrBuffer || ''), 'utf8')
    .digest('hex');
}

function loadSeedVisualBuffer(visualFilename, fallbackText) {
  if (visualFilename) {
    const candidate = path.resolve(__dirname, '..', 'demo_test_documents', 'seed_visuals', visualFilename);
    if (fs.existsSync(candidate)) {
      return {
        buffer: fs.readFileSync(candidate),
        ext: path.extname(visualFilename).toLowerCase(),
      };
    }
  }
  return {
    buffer: Buffer.from(String(fallbackText || ''), 'utf8'),
    ext: '.txt',
  };
}

function writeStorageUploadFile(companyId, documentId, filename, buffer) {
  const safeName = String(filename || 'credential').replace(/[^a-zA-Z0-9._-]/g, '_');
  const dir = path.resolve(__dirname, '..', 'storage', 'uploads', companyId);
  fs.mkdirSync(dir, { recursive: true });
  const diskName = `${documentId}_${safeName}`;
  const absPath = path.join(dir, diskName);
  fs.writeFileSync(absPath, buffer);
  return `storage/uploads/${companyId}/${diskName}`;
}

function inferMimeFromFilename(filename) {
  const ext = path.extname(filename || '').toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.pdf') return 'application/pdf';
  return 'text/plain; charset=utf-8';
}

function buildDefaultForensicChecks({ passed, expectedType, detectedType, sha256Hash, reasons, mimeType }) {
  const isImage = (mimeType || '').startsWith('image/');
  if (passed) {
    return [
      {
        id: 'magic_bytes',
        category: 'FORENSIC',
        status: 'PASS',
        label: 'File Integrity & Magic Bytes',
        detail: isImage
          ? `Valid image file signature verified; SHA-256 fingerprint (${sha256Hash.slice(0, 12)}...).`
          : `SHA-256 fingerprint verified (${sha256Hash.slice(0, 12)}...).`,
      },
      {
        id: 'metadata_ela',
        category: 'FORENSIC',
        status: isImage ? 'PASS' : 'WARN',
        label: 'PDF/Image Tamper & Metadata Scan',
        detail: isImage
          ? 'Image resolution 1320x920 verified; ELA pixel variance normal — no Photoshop/Canva EXIF/tEXt markers.'
          : 'Plain-text credential — binary PDF/Image metadata forensics bypassed.',
      },
      {
        id: 'slot_match',
        category: 'CLASSIFICATION',
        status: 'PASS',
        label: 'Document Type & Slot Match',
        detail: `Classified as ${detectedType} matching target slot ${expectedType}.`,
      },
      {
        id: 'id_checksum',
        category: 'STATUTORY',
        status: 'PASS',
        label: 'Statutory Pattern & Mathematical Checksum',
        detail: 'Official statutory identifier format and mathematical checksums verified.',
      },
      {
        id: 'identity_binding',
        category: 'CROSS_CHECK',
        status: 'PASS',
        label: 'CIN, State & Company Identity Match',
        detail: 'Legal entity name and registered CIN match active corporate profile.',
      },
      {
        id: 'validity_dates',
        category: 'VALIDITY',
        status: 'PASS',
        label: 'Expiry & Issue Date Verification',
        detail: 'Credential dates verified within valid active window.',
      },
      {
        id: 'duplicate_hash',
        category: 'CROSS_CHECK',
        status: 'PASS',
        label: 'Global File SHA-256 Anti-Duplicate Check',
        detail: 'Unique file SHA-256 fingerprint — no cross-company duplicate file detected.',
      },
      {
        id: 'duplicate_id',
        category: 'CROSS_CHECK',
        status: 'PASS',
        label: 'Global Statutory ID Anti-Duplicate Check',
        detail: 'Statutory identifier(s) verified unique across startups.',
      },
    ];
  }
  return [
    {
      id: 'magic_bytes',
      category: 'FORENSIC',
      status: 'PASS',
      label: 'File Integrity & Magic Bytes',
      detail: `SHA-256 fingerprint captured (${sha256Hash.slice(0, 12)}...).`,
    },
    {
      id: 'metadata_ela',
      category: 'FORENSIC',
      status: isImage ? 'FAIL' : 'WARN',
      label: 'PDF/Image Tamper & Metadata Scan',
      detail: isImage
        ? "TAMPERED_METADATA: Image metadata/XMP contains editing software marker 'adobe photoshop' & localized ELA splice."
        : 'Plain-text credential — binary PDF/Image metadata forensics bypassed.',
    },
    {
      id: 'slot_match',
      category: 'CLASSIFICATION',
      status: 'WARN',
      label: 'Document Type & Slot Match',
      detail: `Matched ${detectedType} header keywords, but statutory clauses missing.`,
    },
    {
      id: 'id_checksum',
      category: 'STATUTORY',
      status: 'FAIL',
      label: 'Statutory Pattern & Mathematical Checksum',
      detail: (reasons && reasons[1]) || 'Failed statutory identifier pattern validation.',
    },
    {
      id: 'identity_binding',
      category: 'CROSS_CHECK',
      status: 'FAIL',
      label: 'CIN, State & Company Identity Match',
      detail: (reasons && reasons[0]) || 'Missing or mismatched registered CIN and entity identity.',
    },
    {
      id: 'duplicate_hash',
      category: 'CROSS_CHECK',
      status: 'PASS',
      label: 'Global File SHA-256 Anti-Duplicate Check',
      detail: 'No duplicate file hash detected across registered startups.',
    },
  ];
}

function makeStep1Comments(overrides = {}) {
  const passed = overrides.step1Status !== 'AUTO_REJECTED';
  const expectedType = overrides.expectedType || 'INCORPORATION';
  const detectedType = overrides.detectedType || 'Verified Filing';
  const sha256Hash = overrides.sha256Hash || '';
  const reasons = overrides.reasons || [];
  const forensicChecks =
    overrides.forensicChecks ||
    buildDefaultForensicChecks({
      passed,
      expectedType,
      detectedType,
      sha256Hash,
      reasons,
    });

  return JSON.stringify({
    step1Status: overrides.step1Status || 'PENDING_ADMIN_REVIEW',
    verdict: overrides.verdict || (passed ? 'AUTHENTIC' : 'FAKE_OR_TAMPERED'),
    recommendedStatus: overrides.step1Status || 'PENDING_ADMIN_REVIEW',
    detectedDocType: overrides.detectedDocType || detectedType,
    detectedSlotCode: overrides.detectedSlotCode || expectedType,
    sha256Hash,
    analysisLatencyMs: overrides.analysisLatencyMs ?? 8.4,
    extractedFields: overrides.extractedFields || {},
    forensicChecks,
    failureReasons: reasons,
    label:
      overrides.label ||
      (passed
        ? 'Step 1 Passed: Machine Authentic — Awaiting Admin Verification'
        : 'Machine Rejected — Fake / Duplicate / Pattern Mismatch'),
    detectedType,
    expectedType,
    reasons,
    checks: {
      ocrReadable: true,
      typeAlignment: true,
      patternValid: true,
      companyIdentityMatch: true,
      notExpired: true,
      notDuplicate: true,
      ...(overrides.checks || {}),
    },
    adminDecision: overrides.adminDecision || null,
    adminRemarks: overrides.adminRemarks || null,
  });
}

async function ensureSeedDocument({ companyId, spec, adminId, defaultExpiry }) {
  const { buffer, ext } = loadSeedVisualBuffer(spec.name, spec.content);
  const actualFilename = ext === '.txt' && !spec.name.endsWith('.txt') ? `${path.basename(spec.name, path.extname(spec.name))}.txt` : spec.name;
  const mimeType = inferMimeFromFilename(actualFilename);
  const sha256Hash = computeSha256(buffer);

  const enrichedOcr = {
    ...spec.ocr,
    fssai: spec.ocr.fssai || spec.ocr.fssaiNumber || undefined,
    documentNumber:
      spec.ocr.documentNumber ||
      spec.ocr.gstin ||
      spec.ocr.fssaiNumber ||
      spec.ocr.pan ||
      spec.ocr.cin ||
      spec.ocr.regNumber,
    sha256Hash,
    mimeType,
  };

  let parsedComments = {};
  try {
    parsedComments = JSON.parse(spec.comments || '{}');
  } catch {
    parsedComments = {};
  }
  const passed = parsedComments.step1Status !== 'AUTO_REJECTED';
  const makeCommentsWithPath = () =>
    JSON.stringify({
      ...parsedComments,
      verdict: parsedComments.verdict || (passed ? 'AUTHENTIC' : 'FAKE_OR_TAMPERED'),
      recommendedStatus: parsedComments.recommendedStatus || parsedComments.step1Status || 'PENDING_ADMIN_REVIEW',
      detectedDocType: parsedComments.detectedDocType || parsedComments.detectedType || 'Verified Filing',
      detectedSlotCode: parsedComments.detectedSlotCode || parsedComments.expectedType || spec.type,
      sha256Hash,
      analysisLatencyMs: parsedComments.analysisLatencyMs ?? 11.2,
      extractedFields: enrichedOcr,
      forensicChecks: buildDefaultForensicChecks({
        passed,
        expectedType: parsedComments.expectedType || spec.type,
        detectedType: parsedComments.detectedType || 'Verified Filing',
        sha256Hash,
        reasons: parsedComments.reasons || [],
        mimeType,
      }),
      failureReasons: parsedComments.reasons || [],
    });

  const existing = await prisma.document.findFirst({
    where: {
      companyId,
      name: { in: [actualFilename, ...(spec.legacyNames || [])] },
    },
  });

  if (existing) {
    const fileMissingOnDisk = !existing.filePath || !fs.existsSync(path.resolve(__dirname, '..', existing.filePath));
    const needsSync =
      existing.name !== actualFilename ||
      existing.url !== `/api/documents/${existing.id}/file` ||
      existing.mimeType !== mimeType ||
      fileMissingOnDisk ||
      !(existing.comments || '').includes('magic_bytes') ||
      (existing.ocrData || '').includes('36AABCA9012K1Z5') ||
      (existing.ocrData || '').includes('36AABCG4418M1Z2') ||
      !(existing.ocrData || '').includes(sha256Hash);
    if (needsSync) {
      const relativeFilePath = writeStorageUploadFile(companyId, existing.id, actualFilename, buffer);
      const updatedOcr = { ...enrichedOcr, storagePath: relativeFilePath };
      return prisma.document.update({
        where: { id: existing.id },
        data: {
          name: actualFilename,
          url: `/api/documents/${existing.id}/file`,
          filePath: relativeFilePath,
          mimeType,
          ocrData: JSON.stringify(updatedOcr),
          comments: makeCommentsWithPath(),
        },
      });
    }
    return existing;
  }

  const doc = await prisma.document.create({
    data: {
      name: actualFilename,
      type: spec.type,
      url: '',
      mimeType,
      status: spec.status,
      ocrData: JSON.stringify(enrichedOcr),
      expiryDate: spec.expiryDate || defaultExpiry,
      comments: makeCommentsWithPath(),
      companyId,
    },
  });

  const relativeFilePath = writeStorageUploadFile(companyId, doc.id, actualFilename, buffer);
  const updatedDoc = await prisma.document.update({
    where: { id: doc.id },
    data: {
      url: `/api/documents/${doc.id}/file`,
      filePath: relativeFilePath,
      mimeType,
      ocrData: JSON.stringify({ ...enrichedOcr, storagePath: relativeFilePath }),
    },
  });

  await prisma.verification.create({
    data: {
      documentId: doc.id,
      status: spec.verificationStatus,
      adminId: spec.verificationAdminId || adminId,
      comments: spec.verificationComments,
    },
  });

  return updatedDoc;
}

async function upsertUserAndInstitution({ email, passwordHash, userName, instName, description }) {
  const normalized = email.trim().toLowerCase();
  const user = await prisma.user.upsert({
    where: { email: normalized },
    update: { passwordHash, name: userName, role: 'INSTITUTION' },
    create: {
      email: normalized,
      passwordHash,
      name: userName,
      role: 'INSTITUTION',
    },
  });

  const institution = await prisma.institution.upsert({
    where: { userId: user.id },
    update: { name: instName, description },
    create: {
      name: instName,
      description,
      userId: user.id,
    },
  });

  return { user, institution };
}

async function main() {
  console.log('Running non-destructive idempotent GCP database seed...');

  const adminPasswordHash = await bcrypt.hash('admin@45', 10);
  const startupPasswordHash = await bcrypt.hash('startup123', 10);
  const institutionPasswordHash = await bcrypt.hash('institution123', 10);

  const oneYearFromNow = new Date();
  oneYearFromNow.setFullYear(oneYearFromNow.getFullYear() + 1);

  const twoYearsFromNow = new Date();
  twoYearsFromNow.setFullYear(twoYearsFromNow.getFullYear() + 2);

  // 1. Ensure Trusted Compliance Authority Admin User (admin@gmail.com / admin@45)
  const existingGmailAdmin = await prisma.user.findUnique({
    where: { email: 'admin@gmail.com' },
  });
  const legacyPrimaryAdmin = await prisma.user.findUnique({
    where: { email: 'admin@123' },
  });

  let primaryAdmin;
  if (existingGmailAdmin) {
    primaryAdmin = await prisma.user.update({
      where: { id: existingGmailAdmin.id },
      data: {
        passwordHash: adminPasswordHash,
        name: 'Trusted Compliance Authority',
        role: 'ADMIN',
      },
    });
  } else if (legacyPrimaryAdmin) {
    primaryAdmin = await prisma.user.update({
      where: { id: legacyPrimaryAdmin.id },
      data: {
        email: 'admin@gmail.com',
        passwordHash: adminPasswordHash,
        name: 'Trusted Compliance Authority',
        role: 'ADMIN',
      },
    });
  } else {
    primaryAdmin = await prisma.user.create({
      data: {
        email: 'admin@gmail.com',
        passwordHash: adminPasswordHash,
        name: 'Trusted Compliance Authority',
        role: 'ADMIN',
      },
    });
  }

  for (const legacyEmail of ['admin@123', 'admin@gcp.com']) {
    const stale = await prisma.user.findUnique({ where: { email: legacyEmail } });
    if (stale && stale.role === 'ADMIN' && stale.id !== primaryAdmin.id) {
      await prisma.user.delete({ where: { id: stale.id } });
    }
  }

  // 2. Ensure Verifying Institutions (icici@bank.com + partner institutions)
  await upsertUserAndInstitution({
    email: 'icici@bank.com',
    passwordHash: institutionPasswordHash,
    userName: 'ICICI Corporate Onboarding Desk',
    instName: 'ICICI Corporate Bank',
    description:
      'Scheduled Commercial Bank verifying startup KYB passports, MCA CINs, GSTINs, and RBI/FEMA compliance.',
  });

  const { institution: hdfcInst } = await upsertUserAndInstitution({
    email: 'hdfc@institution.com',
    passwordHash: institutionPasswordHash,
    userName: 'HDFC Corporate Onboarding Desk',
    instName: 'HDFC Corporate Bank',
    description:
      'Scheduled Commercial Bank requiring verified CIN, GST, PAN & RBI FEMA compliance credentials.',
  });

  const { institution: peakXvInst } = await upsertUserAndInstitution({
    email: 'sequoia@institution.com',
    passwordHash: institutionPasswordHash,
    userName: 'Peak XV Venture Diligence',
    instName: 'Peak XV Partners',
    description:
      'Institutional Venture Capital fund performing cross-border startup KYB and cap-table diligence.',
  });

  await upsertUserAndInstitution({
    email: 'stripe@institution.com',
    passwordHash: institutionPasswordHash,
    userName: 'Stripe Cross-Border Risk Team',
    instName: 'Stripe Global Payments',
    description:
      'Global payment infrastructure verifying merchant incorporation, tax certificates, and sector licenses.',
  });

  // 3. Startup 1 (IT): Acme AI Private Limited (U72900TS2026PTC198432 -> IT / PTC -> 6/6 VERIFIED)
  const acmeUser = await prisma.user.upsert({
    where: { email: 'acme@startup.com' },
    update: {
      passwordHash: startupPasswordHash,
      name: 'Aarav Mehta (Founder, Acme AI)',
      role: 'STARTUP',
    },
    create: {
      email: 'acme@startup.com',
      passwordHash: startupPasswordHash,
      name: 'Aarav Mehta (Founder, Acme AI)',
      role: 'STARTUP',
    },
  });

  const acmeCompany = await prisma.company.upsert({
    where: { regNumber: 'U72900TS2026PTC198432' },
    update: {
      name: 'Acme AI Private Limited',
      industry: 'IT / Software Services',
      country: 'India',
      address: 'Mindspace Cyberabad, Hitech City, Hyderabad, Telangana 500081',
      userId: acmeUser.id,
    },
    create: {
      name: 'Acme AI Private Limited',
      regNumber: 'U72900TS2026PTC198432',
      industry: 'IT / Software Services',
      country: 'India',
      address: 'Mindspace Cyberabad, Hitech City, Hyderabad, Telangana 500081',
      userId: acmeUser.id,
    },
  });

  await prisma.compliancePassport.upsert({
    where: { companyId: acmeCompany.id },
    update: {},
    create: {
      passportId: 'GCP-7290-1984',
      companyId: acmeCompany.id,
      status: 'VERIFIED',
      verifiedCount: 6,
      requiredCount: 6,
      qrCode: 'GCP:VERIFIED:U72900TS2026PTC198432:GCP-7290-1984',
      digitalSignature: 'SHA256:GCP-SIGN-ACME-2026-VERIFIED',
      expiresAt: oneYearFromNow,
    },
  });

  const acmeDocsSpec = [
    {
      name: 'Acme_AI_COI_U72900TS2026PTC198432.png',
      legacyNames: ['Acme_AI_COI_U72900TS2026PTC198432.txt'],
      type: 'INCORPORATION',
      friendly: 'Certificate of Incorporation (COI)',
      status: 'VERIFIED',
      verificationStatus: 'VERIFIED',
      verificationComments: 'Verified both Step 1 machine authenticity and Step 2 manual inspection.',
      ocr: {
        documentType: 'Certificate of Incorporation',
        companyName: 'Acme AI Private Limited',
        cin: 'U72900TS2026PTC198432',
        regNumber: 'U72900TS2026PTC198432',
        incorporationDate: '2026-01-18',
        issuingAuthority: 'Ministry of Corporate Affairs (ROC Hyderabad)',
      },
      content:
        'MINISTRY OF CORPORATE AFFAIRS - CERTIFICATE OF INCORPORATION\nCompany Name: Acme AI Private Limited\nCIN: U72900TS2026PTC198432\nDate of Incorporation: 2026-01-18\nROC: Hyderabad, Telangana',
    },
    {
      name: 'Acme_AI_MOA_AOA_INC33_34.png',
      legacyNames: ['Acme_AI_MOA_AOA_INC33_34.txt'],
      type: 'MOA_AOA',
      friendly: 'Memorandum & Articles of Association (MOA/AOA)',
      status: 'VERIFIED',
      verificationStatus: 'VERIFIED',
      verificationComments: 'Verified both Step 1 machine authenticity and Step 2 manual inspection.',
      ocr: {
        documentType: 'MOA & AOA Charter',
        companyName: 'Acme AI Private Limited',
        cin: 'U72900TS2026PTC198432',
        regNumber: 'U72900TS2026PTC198432',
        srnNumber: 'AA7290198',
        issuingAuthority: 'MCA e-MOA / e-AOA',
      },
      content:
        'MCA E-MOA (INC-33) & E-AOA (INC-34)\nEntity: Acme AI Private Limited\nCIN: U72900TS2026PTC198432\nSRN: AA7290198\nMain Object: Enterprise AI and Cloud Software Engineering.',
    },
    {
      name: 'Acme_AI_Company_PAN_AABCA9012K.png',
      legacyNames: ['Acme_AI_Company_PAN_AABCA9012K.txt'],
      type: 'PAN',
      friendly: 'Company PAN Card',
      status: 'VERIFIED',
      verificationStatus: 'VERIFIED',
      verificationComments: 'Verified both Step 1 machine authenticity and Step 2 manual inspection.',
      ocr: {
        documentType: 'Company PAN Card',
        companyName: 'Acme AI Private Limited',
        pan: 'AABCA9012K',
        regNumber: 'AABCA9012K',
        issuingAuthority: 'Income Tax Department, Govt. of India',
      },
      content:
        'INCOME TAX DEPARTMENT - PERMANENT ACCOUNT NUMBER\nName: Acme AI Private Limited\nPAN: AABCA9012K\nCIN Reference: U72900TS2026PTC198432',
    },
    {
      name: 'Acme_AI_GST_Certificate_36AABCA9012K1ZR.png',
      legacyNames: ['Acme_AI_GST_Certificate_36AABCA9012K1ZR.txt', 'Acme_AI_GST_Certificate_36AABCA9012K1Z5.txt'],
      type: 'GST',
      friendly: 'GST Registration Certificate (REG-06)',
      status: 'VERIFIED',
      verificationStatus: 'VERIFIED',
      verificationComments: 'Verified both Step 1 machine authenticity and Step 2 manual inspection.',
      ocr: {
        documentType: 'GST Certificate',
        companyName: 'Acme AI Private Limited',
        gstin: '36AABCA9012K1ZR',
        regNumber: '36AABCA9012K1ZR',
        state: 'Telangana',
        issuingAuthority: 'GST Council of India',
      },
      content:
        'FORM GST REG-06 - CERTIFICATE OF REGISTRATION\nLegal Name: Acme AI Private Limited\nGSTIN: 36AABCA9012K1ZR\nState: Telangana\nCIN: U72900TS2026PTC198432',
    },
    {
      name: 'Acme_AI_Board_Resolution_ShareCert.png',
      legacyNames: ['Acme_AI_Board_Resolution_ShareCert.txt'],
      type: 'BOARD_RESOLUTION',
      friendly: 'Share Certificates / Board Resolution',
      status: 'VERIFIED',
      verificationStatus: 'VERIFIED',
      verificationComments: 'Verified both Step 1 machine authenticity and Step 2 manual inspection.',
      ocr: {
        documentType: 'Board Resolution & Share Certificates',
        companyName: 'Acme AI Private Limited',
        cin: 'U72900TS2026PTC198432',
        regNumber: 'U72900TS2026PTC198432',
        resolutionDate: '2026-02-01',
        issuingAuthority: 'Board of Directors (Acme AI Private Limited)',
      },
      content:
        'CERTIFIED BOARD RESOLUTION & FORM SH-1\nCompany: Acme AI Private Limited\nCIN: U72900TS2026PTC198432\nResolved to authorize Global Compliance Passport issuance.',
    },
    {
      name: 'Acme_AI_STPI_Registration_HYD.png',
      legacyNames: ['Acme_AI_STPI_Registration_HYD.txt'],
      type: 'STPI_SHOPS',
      friendly: 'Shops & Establishment / STPI Registration',
      status: 'VERIFIED',
      verificationStatus: 'VERIFIED',
      verificationComments: 'Verified both Step 1 machine authenticity and Step 2 manual inspection.',
      ocr: {
        documentType: 'STPI / Shops & Establishment Registration',
        companyName: 'Acme AI Private Limited',
        cin: 'U72900TS2026PTC198432',
        regNumber: 'STPI/HYD/2026/00412',
        expiryDate: twoYearsFromNow.toISOString().split('T')[0],
        issuingAuthority: 'Software Technology Parks of India / Telangana Labour Dept.',
      },
      content:
        'STPI / SHOPS & ESTABLISHMENT REGISTRATION\nEntity: Acme AI Private Limited\nRegistration No: STPI/HYD/2026/00412\nCIN: U72900TS2026PTC198432\nValid Until: 2028-12-31',
    },
  ];

  const acmeDocIds = [];
  for (const spec of acmeDocsSpec) {
    const doc = await ensureSeedDocument({
      companyId: acmeCompany.id,
      adminId: primaryAdmin.id,
      defaultExpiry: twoYearsFromNow,
      spec: {
        ...spec,
        comments: makeStep1Comments({
          step1Status: 'PENDING_ADMIN_REVIEW',
          expectedType: spec.type,
          detectedType: spec.friendly,
          adminDecision: 'VERIFIED',
          adminRemarks: 'Step 2 Admin Manual Review verified registry identifiers and seal.',
        }),
      },
    });
    acmeDocIds.push(doc.id);
  }

  // 4. Startup 2 (Food): GreenFood Biotech Private Limited (U10799TS2025PTC184210)
  const greenUser = await prisma.user.upsert({
    where: { email: 'greenfood@startup.com' },
    update: {
      passwordHash: startupPasswordHash,
      name: 'Priya Nair (Founder, GreenFood)',
      role: 'STARTUP',
    },
    create: {
      email: 'greenfood@startup.com',
      passwordHash: startupPasswordHash,
      name: 'Priya Nair (Founder, GreenFood)',
      role: 'STARTUP',
    },
  });

  const greenCompany = await prisma.company.upsert({
    where: { regNumber: 'U10799TS2025PTC184210' },
    update: {
      name: 'GreenFood Biotech Private Limited',
      industry: 'Food & Beverage',
      country: 'India',
      address: 'Genome Valley, Shamirpet, Hyderabad, Telangana 500101',
      userId: greenUser.id,
    },
    create: {
      name: 'GreenFood Biotech Private Limited',
      regNumber: 'U10799TS2025PTC184210',
      industry: 'Food & Beverage',
      country: 'India',
      address: 'Genome Valley, Shamirpet, Hyderabad, Telangana 500101',
      userId: greenUser.id,
    },
  });

  await prisma.compliancePassport.upsert({
    where: { companyId: greenCompany.id },
    update: {},
    create: {
      passportId: 'GCP-1079-1842',
      companyId: greenCompany.id,
      status: 'PENDING_VERIFICATION',
      verifiedCount: 3,
      requiredCount: 6,
      qrCode: 'GCP:PENDING:U10799TS2025PTC184210:GCP-1079-1842',
      digitalSignature: 'SHA256:PENDING_ADMIN_VERIFICATION',
      expiresAt: oneYearFromNow,
    },
  });

  const greenDocs = [
    {
      name: 'GreenFood_COI_U10799TS2025PTC184210.png',
      legacyNames: ['GreenFood_COI_U10799TS2025PTC184210.txt'],
      type: 'INCORPORATION',
      status: 'VERIFIED',
      verificationStatus: 'VERIFIED',
      verificationComments: 'Verified in Step 2.',
      ocr: {
        documentType: 'Certificate of Incorporation',
        companyName: 'GreenFood Biotech Private Limited',
        cin: 'U10799TS2025PTC184210',
        regNumber: 'U10799TS2025PTC184210',
      },
      content:
        'MINISTRY OF CORPORATE AFFAIRS - COI\nCompany Name: GreenFood Biotech Private Limited\nCIN: U10799TS2025PTC184210',
      comments: makeStep1Comments({
        step1Status: 'PENDING_ADMIN_REVIEW',
        expectedType: 'INCORPORATION',
        detectedType: 'Certificate of Incorporation (COI)',
        adminDecision: 'VERIFIED',
        adminRemarks: 'Step 2 Admin approved core MCA document.',
      }),
    },
    {
      name: 'GreenFood_PAN_AABCG4418M.png',
      legacyNames: ['GreenFood_PAN_AABCG4418M.txt'],
      type: 'PAN',
      status: 'VERIFIED',
      verificationStatus: 'VERIFIED',
      verificationComments: 'Verified in Step 2.',
      ocr: {
        documentType: 'Company PAN Card',
        companyName: 'GreenFood Biotech Private Limited',
        pan: 'AABCG4418M',
        regNumber: 'AABCG4418M',
      },
      content:
        'INCOME TAX PAN\nLegal Name: GreenFood Biotech Private Limited\nPAN: AABCG4418M',
      comments: makeStep1Comments({
        step1Status: 'PENDING_ADMIN_REVIEW',
        expectedType: 'PAN',
        detectedType: 'Company PAN',
        adminDecision: 'VERIFIED',
        adminRemarks: 'Step 2 Admin approved core MCA document.',
      }),
    },
    {
      name: 'GreenFood_GST_36AABCG4418M1ZH.png',
      legacyNames: ['GreenFood_GST_36AABCG4418M1ZH.txt', 'GreenFood_GST_36AABCG4418M1Z2.txt'],
      type: 'GST',
      status: 'VERIFIED',
      verificationStatus: 'VERIFIED',
      verificationComments: 'Verified in Step 2.',
      ocr: {
        documentType: 'GST Certificate',
        companyName: 'GreenFood Biotech Private Limited',
        gstin: '36AABCG4418M1ZH',
        regNumber: '36AABCG4418M1ZH',
      },
      content:
        'FORM GST REG-06\nCompany: GreenFood Biotech Private Limited\nGSTIN: 36AABCG4418M1ZH',
      comments: makeStep1Comments({
        step1Status: 'PENDING_ADMIN_REVIEW',
        expectedType: 'GST',
        detectedType: 'GST Certificate',
        adminDecision: 'VERIFIED',
        adminRemarks: 'Step 2 Admin approved core MCA document.',
      }),
    },
    {
      name: 'GreenFood_FSSAI_13625011004829.png',
      legacyNames: ['GreenFood_FSSAI_13625011004829.txt'],
      type: 'FSSAI',
      status: 'PENDING_ADMIN_REVIEW',
      verificationStatus: 'PENDING',
      verificationAdminId: 'SYSTEM_MACHINE_STEP1',
      verificationComments: 'Passed Step 1 Machine Check; queued for Admin Review.',
      ocr: {
        documentType: 'FSSAI Central Food License',
        companyName: 'GreenFood Biotech Private Limited',
        fssaiNumber: '13625011004829',
        regNumber: '13625011004829',
        issuingAuthority: 'Food Safety and Standards Authority of India',
        expiryDate: twoYearsFromNow.toISOString().split('T')[0],
      },
      content:
        'FOOD SAFETY AND STANDARDS AUTHORITY OF INDIA (FSSAI)\nLicense Number: 13625011004829\nCompany: GreenFood Biotech Private Limited\nCIN: U10799TS2025PTC184210\nValid Until: 2028-06-30',
      comments: makeStep1Comments({
        step1Status: 'PENDING_ADMIN_REVIEW',
        expectedType: 'FSSAI',
        detectedType: 'FSSAI License',
      }),
    },
    {
      name: 'GreenFood_invalid_moa.jpg',
      legacyNames: ['GreenFood_invalid_moa.txt'],
      type: 'MOA_AOA',
      status: 'AUTO_REJECTED',
      verificationStatus: 'REJECTED',
      verificationAdminId: 'SYSTEM_MACHINE_STEP1',
      verificationComments: 'Auto-rejected in Step 1 machine check.',
      ocr: { documentType: 'Draft MOA', regNumber: 'UNREADABLE' },
      content: 'Unreadable scanned draft missing CIN and mismatched entity header.',
      comments: makeStep1Comments({
        step1Status: 'AUTO_REJECTED',
        expectedType: 'MOA_AOA',
        detectedType: 'Memorandum & Articles of Association (MOA/AOA)',
        reasons: [
          'TAMPERED_METADATA: Image metadata/XMP contains Photoshop/Canva editing markers.',
          'Uploaded MOA/AOA charter did not contain matching CIN U10799TS2025PTC184210.',
        ],
        checks: {
          ocrReadable: true,
          typeAlignment: true,
          patternValid: false,
          companyIdentityMatch: false,
          notExpired: true,
          notDuplicate: true,
        },
      }),
    },
  ];

  for (const spec of greenDocs) {
    await ensureSeedDocument({
      companyId: greenCompany.id,
      adminId: primaryAdmin.id,
      defaultExpiry: twoYearsFromNow,
      spec,
    });
  }

  // 5. Startup 3 (OPC): SoloDev Systems (OPC) Private Limited (U62011KA2026OPC091234)
  const soloUser = await prisma.user.upsert({
    where: { email: 'solodev@startup.com' },
    update: {
      passwordHash: startupPasswordHash,
      name: 'Rohan Kulkarni (Sole Member, SoloDev OPC)',
      role: 'STARTUP',
    },
    create: {
      email: 'solodev@startup.com',
      passwordHash: startupPasswordHash,
      name: 'Rohan Kulkarni (Sole Member, SoloDev OPC)',
      role: 'STARTUP',
    },
  });

  const soloCompany = await prisma.company.upsert({
    where: { regNumber: 'U62011KA2026OPC091234' },
    update: {
      name: 'SoloDev Systems (OPC) Private Limited',
      industry: 'IT / Software Services',
      country: 'India',
      address: 'Koramangala 4th Block, Bengaluru, Karnataka 560034',
      userId: soloUser.id,
    },
    create: {
      name: 'SoloDev Systems (OPC) Private Limited',
      regNumber: 'U62011KA2026OPC091234',
      industry: 'IT / Software Services',
      country: 'India',
      address: 'Koramangala 4th Block, Bengaluru, Karnataka 560034',
      userId: soloUser.id,
    },
  });

  await prisma.compliancePassport.upsert({
    where: { companyId: soloCompany.id },
    update: {},
    create: {
      passportId: 'GCP-6201-0912',
      companyId: soloCompany.id,
      status: 'PENDING_VERIFICATION',
      verifiedCount: 1,
      requiredCount: 6,
      qrCode: 'GCP:PENDING:U62011KA2026OPC091234:GCP-6201-0912',
      digitalSignature: 'SHA256:PENDING_ADMIN_VERIFICATION',
      expiresAt: oneYearFromNow,
    },
  });

  const soloDocs = [
    {
      name: 'SoloDev_OPC_COI_U62011KA2026OPC091234.png',
      legacyNames: ['SoloDev_OPC_COI_U62011KA2026OPC091234.txt'],
      type: 'INCORPORATION',
      status: 'VERIFIED',
      verificationStatus: 'VERIFIED',
      verificationComments: 'Verified OPC Certificate of Incorporation.',
      ocr: {
        documentType: 'Certificate of Incorporation',
        companyName: 'SoloDev Systems (OPC) Private Limited',
        cin: 'U62011KA2026OPC091234',
        regNumber: 'U62011KA2026OPC091234',
      },
      content:
        'MCA CERTIFICATE OF INCORPORATION\nCompany: SoloDev Systems (OPC) Private Limited\nCIN: U62011KA2026OPC091234\nROC: Bengaluru, Karnataka',
      comments: makeStep1Comments({
        step1Status: 'PENDING_ADMIN_REVIEW',
        expectedType: 'INCORPORATION',
        detectedType: 'Certificate of Incorporation (COI)',
        adminDecision: 'VERIFIED',
        adminRemarks: 'OPC COI verified cleanly.',
      }),
    },
    {
      name: 'SoloDev_Form_INC3_Nominee_Consent.png',
      legacyNames: ['SoloDev_Form_INC3_Nominee_Consent.txt'],
      type: 'INC_3',
      status: 'PENDING_ADMIN_REVIEW',
      verificationStatus: 'PENDING',
      verificationAdminId: 'SYSTEM_MACHINE_STEP1',
      verificationComments: 'Passed Step 1 Machine Check; queued for Admin Review.',
      ocr: {
        documentType: 'MCA Form INC-3 Nominee Consent',
        companyName: 'SoloDev Systems (OPC) Private Limited',
        cin: 'U62011KA2026OPC091234',
        regNumber: 'INC3-2026-091234',
        nomineePan: 'BCDEK4910R',
      },
      content:
        'MCA FORM INC-3 - NOMINEE CONSENT FORM\nOPC Name: SoloDev Systems (OPC) Private Limited\nCIN: U62011KA2026OPC091234\nNominee: Ananya Kulkarni\nNominee PAN: BCDEK4910R',
      comments: makeStep1Comments({
        step1Status: 'PENDING_ADMIN_REVIEW',
        expectedType: 'INC_3',
        detectedType: 'Nominee Consent Form (Form INC-3)',
      }),
    },
  ];

  for (const spec of soloDocs) {
    await ensureSeedDocument({
      companyId: soloCompany.id,
      adminId: primaryAdmin.id,
      defaultExpiry: twoYearsFromNow,
      spec,
    });
  }

  // 6. Upsert 4 Paper Jurisdictions CountryComplianceRules (India, Singapore, USA, European Union)
  const jurisdictionRules = [
    {
      country: 'India',
      rules: JSON.stringify({
        jurisdictionCode: 'IN',
        regulatoryBody: 'MCA / RBI FEMA / GSTN',
        description:
          'Mandatory corporate identity, tax registration, Director DINs, and RBI FEMA ODI/FDI reporting for entities operating in India.',
        estimatedTimeline: '3-5 business days',
        requiredDocuments: ['INCORPORATION', 'MOA_AOA', 'PAN', 'GST', 'BOARD_RESOLUTION'],
        guidelines: {
          INCORPORATION: 'Valid 21-char MCA CIN Certificate of Incorporation.',
          MOA_AOA: 'Stamped e-MOA (INC-33) and e-AOA (INC-34).',
          PAN: 'Active 10-character Corporate PAN issued by CBDT.',
          GST: '15-character GSTIN registration certificate (GST REG-06).',
          BOARD_RESOLUTION: 'Board resolution authorizing cross-border compliance filings.',
        },
        regulatoryCheckpoints: [
          {
            id: 'IN-MCA-CIN',
            label: 'MCA 21-Char CIN Active Status',
            description: 'Active RoC filing status with valid NIC activity classification.',
          },
          {
            id: 'IN-RBI-FEMA',
            label: 'RBI FEMA FC-GPR / ODI Declarations',
            description:
              'Foreign Exchange Management Act capital inflow & overseas investment compliance.',
          },
          {
            id: 'IN-DIN-KYC',
            label: 'Director Identification Numbers (DIN / DIR-3 KYC)',
            description: 'Verified active DINs for all resident and foreign directors.',
          },
        ],
      }),
    },
    {
      country: 'Singapore',
      rules: JSON.stringify({
        jurisdictionCode: 'SG',
        regulatoryBody: 'ACRA / MAS (Payment Services Act)',
        description:
          'Accounting and Corporate Regulatory Authority (ACRA) UEN BizFile and Monetary Authority of Singapore PSA compliance.',
        estimatedTimeline: '5-10 business days',
        requiredDocuments: ['INCORPORATION', 'MOA_AOA', 'PAN', 'GST'],
        guidelines: {
          INCORPORATION: 'Parent COI apostilled for ACRA Foreign Branch / Subsidiary UEN filing.',
          MOA_AOA: 'Corporate constitution aligned with Singapore Companies Act.',
          PAN: 'Home jurisdiction tax residency identifier.',
          GST: 'Tax registration proof for cross-border IRAS treaty relief.',
        },
        regulatoryCheckpoints: [
          {
            id: 'SG-ACRA-UEN',
            label: 'ACRA BizFile & UEN Readiness',
            description:
              'Verified parent COI & Constitution required for Singapore subsidiary incorporation.',
          },
          {
            id: 'SG-MAS-PSA',
            label: 'MAS Payment Services Act & AML Screening',
            description: 'Mandatory AML/CFT officer and shareholding disclosure under MAS PSA.',
          },
        ],
      }),
    },
    {
      country: 'USA',
      rules: JSON.stringify({
        jurisdictionCode: 'US',
        regulatoryBody: 'SEC (Form D / Reg D) / IRS / FinCEN',
        description:
          'United States federal securities exemption (SEC Reg D 506(b)/(c)), EIN tax identity, and Delaware franchise compliance.',
        estimatedTimeline: '7-14 business days',
        requiredDocuments: ['INCORPORATION', 'MOA_AOA', 'PAN', 'BOARD_RESOLUTION'],
        guidelines: {
          INCORPORATION: 'Verified Incorporation certificate + Certificate of Good Standing.',
          MOA_AOA: 'Corporate Bylaws & Charter equivalent.',
          PAN: 'Tax ID mapped alongside IRS W-8BEN-E / EIN application.',
          BOARD_RESOLUTION: 'Board approval for US capital raise or subsidiary creation.',
        },
        regulatoryCheckpoints: [
          {
            id: 'US-SEC-REGD',
            label: 'SEC Form D / Regulation D',
            description:
              'Accredited investor verification and Form D notice within 15 days of first sale.',
          },
          {
            id: 'US-FINCEN-BOI',
            label: 'FinCEN Beneficial Ownership (CTA)',
            description: 'UBO declaration (>25% equity or substantial control).',
          },
        ],
      }),
    },
    {
      country: 'European Union',
      rules: JSON.stringify({
        jurisdictionCode: 'EU',
        regulatoryBody: 'EDPB (GDPR) / ESMA (MiCA Article 6)',
        description:
          'European Union General Data Protection Regulation (GDPR) Article 27 representative & MiCA Article 6 transparency requirements.',
        estimatedTimeline: '10-15 business days',
        requiredDocuments: ['INCORPORATION', 'MOA_AOA', 'PAN', 'GST'],
        guidelines: {
          INCORPORATION: 'Apostilled COI for EU EORI / commercial registry onboarding.',
          MOA_AOA: 'Signed constitutional bylaws identifying legal representatives.',
          PAN: 'Corporate tax identification for VAT MOSS registration.',
          GST: 'Indirect tax track record prior to EU VAT ID issuance.',
        },
        regulatoryCheckpoints: [
          {
            id: 'EU-GDPR-ART27',
            label: 'GDPR Article 27 & Data Processing Addendum',
            description:
              'Mandatory EU representative & SCCs before processing EU citizen data.',
          },
          {
            id: 'EU-MICA-ART6',
            label: 'MiCA Article 6 Governance & Whitepaper Compliance',
            description:
              'Asset-referenced / digital finance governance disclosures across EU member states.',
          },
        ],
      }),
    },
  ];

  for (const jr of jurisdictionRules) {
    await prisma.countryComplianceRules.upsert({
      where: { country: jr.country },
      update: { rules: jr.rules },
      create: jr,
    });
  }

  // 7. Ensure Seed Institutional Sharing Requests, AuditLogs & Notifications (idempotent)
  const existingHdfcReq = await prisma.request.findFirst({
    where: { institutionId: hdfcInst.id, companyId: acmeCompany.id },
  });
  if (!existingHdfcReq) {
    await prisma.request.create({
      data: {
        institutionId: hdfcInst.id,
        companyId: acmeCompany.id,
        documentTypes: JSON.stringify(['INCORPORATION', 'PAN', 'GST', 'STPI_SHOPS']),
        status: 'APPROVED',
        sharedDocuments: JSON.stringify(acmeDocIds.slice(0, 4)),
        purpose: 'Corporate Current Account & EEFC Forex Onboarding',
        additionalNotes:
          'Full verified Compliance Passport shared via T_share selective disclosure.',
        sharePassport: true,
      },
    });
  }

  const existingPeakReq = await prisma.request.findFirst({
    where: { institutionId: peakXvInst.id, companyId: greenCompany.id },
  });
  if (!existingPeakReq) {
    await prisma.request.create({
      data: {
        institutionId: peakXvInst.id,
        companyId: greenCompany.id,
        documentTypes: JSON.stringify(['INCORPORATION', 'PAN', 'GST', 'FSSAI']),
        status: 'SUBMITTED',
        sharedDocuments: JSON.stringify([]),
        purpose: 'Seed Series Diligence — Food & Biotech Facility',
        additionalNotes:
          'Awaiting Step 2 Admin approval of FSSAI License before full passport release.',
        sharePassport: true,
      },
    });
  }

  const existingAcmeLog = await prisma.auditLog.findFirst({
    where: { companyId: acmeCompany.id, action: 'APPROVE' },
  });
  if (!existingAcmeLog) {
    await prisma.auditLog.create({
      data: {
        userId: primaryAdmin.id,
        companyId: acmeCompany.id,
        action: 'APPROVE',
        details:
          'All 6 CIN-derived required documents passed Step 1 + Step 2 verification. Compliance Passport GCP-7290-1984 signed as VERIFIED.',
      },
    });
  }

  const existingAcmeNotif = await prisma.notification.findFirst({
    where: { userId: acmeUser.id, title: 'Compliance Passport Verified' },
  });
  if (!existingAcmeNotif) {
    await prisma.notification.create({
      data: {
        userId: acmeUser.id,
        title: 'Compliance Passport Verified',
        message:
          'All 6 required documents for CIN U72900TS2026PTC198432 passed Step 2 Admin Review. Your Verified Compliance Passport is active.',
        type: 'VERIFIED',
      },
    });
  }

  const existingGreenNotif = await prisma.notification.findFirst({
    where: { userId: greenUser.id, title: 'FSSAI License Queued for Step 2 Admin Review' },
  });
  if (!existingGreenNotif) {
    await prisma.notification.create({
      data: {
        userId: greenUser.id,
        title: 'FSSAI License Queued for Step 2 Admin Review',
        message:
          'GreenFood_FSSAI_13625011004829.png passed Step 1 Machine Check and is awaiting Admin Review.',
        type: 'VERIFIED',
      },
    });
  }

  // 9. Authoritative MCA Corporate Registry Mirror (Idempotent upserts, never deletes user records)
  const mcaRegistrySeeds = [
    // Existing seeded startups (ACTIVE)
    {
      crn: 'U72900TS2026PTC198432',
      legalName: 'Acme AI Private Limited',
      companyStatus: 'ACTIVE',
      corporateType: 'Private Limited Company',
      rocState: 'TS',
      incorporationYear: 2026,
      industrySector: 'IT / Software Services',
      registeredAddress: 'Mindspace Cyberabad, Hitech City, Hyderabad, Telangana 500081',
    },
    {
      crn: 'U10799TS2025PTC184210',
      legalName: 'GreenFood Biotech Private Limited',
      companyStatus: 'ACTIVE',
      corporateType: 'Private Limited Company',
      rocState: 'TS',
      incorporationYear: 2025,
      industrySector: 'Food & Beverage',
      registeredAddress: 'Genome Valley, Shamirpet, Hyderabad, Telangana 500101',
    },
    {
      crn: 'U62011KA2026OPC091234',
      legalName: 'SoloDev Systems (OPC) Private Limited',
      companyStatus: 'ACTIVE',
      corporateType: 'One Person Company',
      rocState: 'KA',
      incorporationYear: 2026,
      industrySector: 'IT / Software Services',
      registeredAddress: 'HSR Layout Sector 2, Bengaluru, Karnataka 560102',
    },
    // Fresh unregistered ACTIVE CRNs for testing onboarding
    {
      crn: 'U10799TG2024PTC419283',
      legalName: 'HarvestPure Organics Private Limited',
      companyStatus: 'ACTIVE',
      corporateType: 'Private Limited Company',
      rocState: 'TG',
      incorporationYear: 2024,
      industrySector: 'Food & Beverage',
      registeredAddress: 'Road No. 12, Banjara Hills, Hyderabad, Telangana 500034',
    },
    {
      crn: 'U11049MH2023PTC387412',
      legalName: 'Deccan Craft Beverages Private Limited',
      companyStatus: 'ACTIVE',
      corporateType: 'Private Limited Company',
      rocState: 'MH',
      incorporationYear: 2023,
      industrySector: 'Food & Beverage',
      registeredAddress: 'Lower Parel, Mumbai, Maharashtra 400013',
    },
    {
      crn: 'U62099KA2025PTC208741',
      legalName: 'NebulaGrid Cloud Systems Private Limited',
      companyStatus: 'ACTIVE',
      corporateType: 'Private Limited Company',
      rocState: 'KA',
      incorporationYear: 2025,
      industrySector: 'IT / Software Services',
      registeredAddress: '100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038',
    },
    {
      crn: 'U63112DL2024PTC431905',
      legalName: 'BharatVector Labs Private Limited',
      companyStatus: 'ACTIVE',
      corporateType: 'Private Limited Company',
      rocState: 'DL',
      incorporationYear: 2024,
      industrySector: 'IT / Software Services',
      registeredAddress: 'Connaught Place, New Delhi, Delhi 110001',
    },
    {
      crn: 'AAJ-4821',
      legalName: 'AetherVault Advisory Services LLP',
      companyStatus: 'ACTIVE',
      corporateType: 'Limited Liability Partnership',
      rocState: 'MH',
      incorporationYear: 2024,
      industrySector: 'LLP / Designated Services',
      registeredAddress: 'Bandra Kurla Complex, Mumbai, Maharashtra 400051',
    },
    {
      crn: 'U64990MH2025PTC412639',
      legalName: 'RupeeLedger FinTech Private Limited',
      companyStatus: 'ACTIVE',
      corporateType: 'Private Limited Company',
      rocState: 'MH',
      incorporationYear: 2025,
      industrySector: 'FinTech',
      registeredAddress: 'Nariman Point, Mumbai, Maharashtra 400021',
    },
    {
      crn: 'U86100TN2023PTC164827',
      legalName: 'VedaPulse Diagnostics Private Limited',
      companyStatus: 'ACTIVE',
      corporateType: 'Private Limited Company',
      rocState: 'TN',
      incorporationYear: 2023,
      industrySector: 'Healthcare',
      registeredAddress: 'T. Nagar, Chennai, Tamil Nadu 600017',
    },
    // Struck-off / dissolved entry for negative testing
    {
      crn: 'U72900DL2018PTC339418',
      legalName: 'LegacyByte Infotech Private Limited',
      companyStatus: 'STRUCK_OFF',
      corporateType: 'Private Limited Company',
      rocState: 'DL',
      incorporationYear: 2018,
      industrySector: 'IT / Software Services',
      registeredAddress: 'Nehru Place, New Delhi, Delhi 110019',
    },
  ];

  for (const entry of mcaRegistrySeeds) {
    await prisma.mcaRegistryEntry.upsert({
      where: { crn: entry.crn },
      update: {
        legalName: entry.legalName,
        companyStatus: entry.companyStatus,
        corporateType: entry.corporateType,
        rocState: entry.rocState,
        incorporationYear: entry.incorporationYear,
        industrySector: entry.industrySector,
        registeredAddress: entry.registeredAddress,
      },
      create: entry,
    });
  }

  console.log('Idempotent seed complete:');
  console.log(` - Seeded ${mcaRegistrySeeds.length} MCA Registry Entries (ACTIVE & STRUCK_OFF)`);
  console.log(' - Admin: admin@gmail.com / admin@45');
  console.log(' - Institution: icici@bank.com / institution123 (plus hdfc/sequoia/stripe)');
  console.log(' - Startup (IT VERIFIED 6/6): acme@startup.com / startup123 [U72900TS2026PTC198432]');
  console.log(' - Startup (FOOD PENDING 3/6): greenfood@startup.com / startup123 [U10799TS2025PTC184210]');
  console.log(' - Startup (OPC PENDING 1/6): solodev@startup.com / startup123 [U62011KA2026OPC091234]');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
