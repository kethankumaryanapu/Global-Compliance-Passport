/**
 * Typed TypeScript client for the Global Compliance Passport (GCP) FastAPI microservice.
 * Browser calls route through Next.js rewrites (/api/gcp/* -> FastAPI :8000) to avoid CORS/port issues;
 * server-side calls target GCP_BACKEND_URL / NEXT_PUBLIC_GCP_BACKEND_URL directly.
 */

function getGcpBaseUrl(): string {
  if (typeof window !== 'undefined') {
    return '';
  }
  return (
    process.env.GCP_BACKEND_URL ||
    process.env.NEXT_PUBLIC_GCP_BACKEND_URL ||
    'http://127.0.0.1:8000'
  ).replace(/\/+$/, '');
}

export interface GcpStartupCreatePayload {
  company_name: string;
  registration_number: string;
  primary_jurisdiction: string;
  target_jurisdictions?: string[];
  entity_type: string;
  corporate_metrics?: Record<string, unknown>;
}

export interface GcpStartupProfile {
  id: string;
  company_name: string;
  registration_number: string;
  primary_jurisdiction: string;
  target_jurisdictions: string[];
  entity_type: string;
  corporate_metrics: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface W3CProof {
  type: string;
  created: string;
  verificationMethod: string;
  proofPurpose: string;
  algorithm: string;
  payloadHash: string;
  proofValue: string;
}

export interface W3CVerifiableCredentialDoc {
  '@context': string[];
  id: string;
  type: string[];
  issuer: string;
  issuanceDate: string;
  expirationDate: string;
  credentialSubject: Record<string, unknown>;
  proof: W3CProof;
}

export interface IssueCredentialPayload {
  startup_id: string;
  credential_type?: string;
  issuer?: string;
  claims?: Record<string, unknown>;
  algorithm?: 'RSA-PSS' | 'HMAC-SHA256';
  validity_days?: number;
}

export interface IssuedCredentialResponse {
  vc_id: string;
  startup_id: string;
  credential_type: string;
  issuer: string;
  signature_algorithm: string;
  payload_hash: string;
  issued_at: string;
  expires_at: string;
  is_revoked: boolean;
  vc_document: W3CVerifiableCredentialDoc;
}

export interface VerifyCredentialPayload {
  vc_id?: string;
  vc_document?: W3CVerifiableCredentialDoc | Record<string, unknown>;
  verifier_id?: string;
}

export interface VerifyCredentialResponse {
  verification_record_id: string | null;
  vc_id: string | null;
  startup_id: string | null;
  valid: boolean;
  status: 'VALID' | 'TAMPERED' | 'EXPIRED' | 'REVOKED';
  tamper_detected: boolean;
  algorithm_used: string;
  latency_ms: number;
  computed_hash?: string;
  reason: string;
}

export interface MultiBorderAuditPayload {
  situation_mode: 1 | 2 | 3;
  startup_id?: string;
  jurisdictions?: string[];
  corporate_metrics?: Record<string, unknown>;
  raw_payload?: Record<string, unknown>;
  vc_id?: string;
  vc_document?: Record<string, unknown>;
  cross_border_metrics?: Record<string, unknown>;
}

export interface JurisdictionAuditCheck {
  rule: string;
  label: string;
  passed: boolean;
}

export interface JurisdictionAuditBreakdown {
  jurisdiction: string;
  name: string;
  score: number;
  status: string;
  checks: JurisdictionAuditCheck[];
  risks: string[];
  missing: string[];
  actions: string[];
  future: string[];
}

export interface MultiBorderAuditResponse {
  report_id: string;
  startup_id: string | null;
  created_at: string;
  situation_mode: number;
  jurisdictions_evaluated: string[];
  overall_status: string;
  compliance_score: number;
  jurisdiction_breakdown: Record<string, JurisdictionAuditBreakdown>;
  identified_risks: string[];
  missing_requirements: string[];
  recommended_actions: string[];
  future_obligations: string[];
  vc_verification?: VerifyCredentialResponse | null;
}

export interface CreateShareTokenPayload {
  startup_id: string;
  vc_id: string;
  auditor_name: string;
  auditor_org: string;
  disclosed_fields: string[];
  ttl_hours?: number;
  ttl_minutes?: number;
  algorithm?: 'RSA-PSS' | 'HMAC-SHA256';
}

export interface CreateShareTokenResponse {
  token_id: string;
  startup_id: string;
  vc_id: string;
  auditor_name: string;
  auditor_org: string;
  disclosed_fields: string[];
  token_string: string;
  expires_at: string;
  is_revoked: boolean;
}

export interface InspectShareTokenPayload {
  token_string: string;
  auditor_identifier?: string;
}

export interface InspectShareTokenResponse {
  valid: boolean;
  status: string;
  reason: string;
  token_id?: string;
  startup_id?: string;
  vc_id?: string;
  auditor_name?: string;
  auditor_org?: string;
  disclosed_fields?: string[];
  disclosed_data: Record<string, unknown>;
  withheld_field_count: number;
  credential_issuer?: string;
  credential_type?: string[];
  verification_latency_ms: number;
}

export interface GcpAuditLogEntry {
  id: string;
  token_id: string;
  startup_id: string;
  auditor_identifier: string;
  action: string;
  disclosed_snapshot: Record<string, unknown>;
  verification_latency_ms: number;
  accessed_at: string;
}

export interface FetchGcpAuditLogsResponse {
  count: number;
  logs: GcpAuditLogEntry[];
}

export interface GcpVerificationRecord {
  id: string;
  vc_id: string;
  startup_id: string;
  verifier_id: string;
  status: string;
  algorithm_used: string;
  latency_ms: number;
  tamper_detected: boolean;
  checked_at: string;
}

export interface FetchGcpVerificationRecordsResponse {
  count: number;
  records: GcpVerificationRecord[];
}

export interface GcpStartupUpdatePayload {
  company_name?: string;
  primary_jurisdiction?: string;
  target_jurisdictions?: string[];
  entity_type?: string;
  corporate_metrics?: Record<string, unknown>;
}

async function gcpFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${getGcpBaseUrl()}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    cache: 'no-store',
  });

  const text = await response.text();
  let parsed: any = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { detail: text };
  }

  if (!response.ok) {
    const err = new Error(parsed?.detail || parsed?.message || `GCP backend error (${response.status})`);
    (err as any).status = response.status;
    throw err;
  }

  return parsed as T;
}

export async function registerGcpStartup(
  payload: GcpStartupCreatePayload
): Promise<GcpStartupProfile> {
  try {
    return await gcpFetch<GcpStartupProfile>('/api/gcp/startups', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch (error: any) {
    if (error?.status === 409) {
      return await gcpFetch<GcpStartupProfile>(
        `/api/gcp/startups/by-registration/${encodeURIComponent(payload.registration_number)}`,
        { method: 'GET' }
      );
    }
    throw error;
  }
}

export async function issueW3CCredential(
  payload: IssueCredentialPayload
): Promise<IssuedCredentialResponse> {
  try {
    return await gcpFetch<IssuedCredentialResponse>('/api/gcp/credentials/issue', {
      method: 'POST',
      body: JSON.stringify({ algorithm: 'RSA-PSS', ...payload }),
    });
  } catch (error: any) {
    // Symmetric HMAC-SHA256 fallback if RSA-PSS fails and caller did not pin HMAC already
    if (payload.algorithm !== 'HMAC-SHA256' && error?.status !== 404) {
      return await gcpFetch<IssuedCredentialResponse>('/api/gcp/credentials/issue', {
        method: 'POST',
        body: JSON.stringify({ ...payload, algorithm: 'HMAC-SHA256' }),
      });
    }
    throw error;
  }
}

export async function verifyW3CCredential(
  payload: VerifyCredentialPayload
): Promise<VerifyCredentialResponse> {
  return await gcpFetch<VerifyCredentialResponse>('/api/gcp/credentials/verify', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function runMultiBorderAudit(
  payload: MultiBorderAuditPayload
): Promise<MultiBorderAuditResponse> {
  return await gcpFetch<MultiBorderAuditResponse>('/api/gcp/audit/run', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createShareToken(
  payload: CreateShareTokenPayload
): Promise<CreateShareTokenResponse> {
  return await gcpFetch<CreateShareTokenResponse>('/api/gcp/share-tokens/create', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function inspectShareToken(
  payload: InspectShareTokenPayload
): Promise<InspectShareTokenResponse> {
  return await gcpFetch<InspectShareTokenResponse>('/api/gcp/share-tokens/inspect', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchGcpAuditLogs(params?: {
  startup_id?: string;
  token_id?: string;
  limit?: number;
}): Promise<FetchGcpAuditLogsResponse> {
  const qs = new URLSearchParams();
  if (params?.startup_id) qs.set('startup_id', params.startup_id);
  if (params?.token_id) qs.set('token_id', params.token_id);
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return await gcpFetch<FetchGcpAuditLogsResponse>(`/api/gcp/audit-logs${suffix}`, {
    method: 'GET',
  });
}

export async function fetchGcpVerificationRecords(params?: {
  startup_id?: string;
  vc_id?: string;
  limit?: number;
}): Promise<FetchGcpVerificationRecordsResponse> {
  const qs = new URLSearchParams();
  if (params?.startup_id) qs.set('startup_id', params.startup_id);
  if (params?.vc_id) qs.set('vc_id', params.vc_id);
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return await gcpFetch<FetchGcpVerificationRecordsResponse>(
    `/api/gcp/verification-records${suffix}`,
    { method: 'GET' }
  );
}

export async function updateGcpStartup(
  startupId: string,
  payload: GcpStartupUpdatePayload
): Promise<GcpStartupProfile> {
  return await gcpFetch<GcpStartupProfile>(
    `/api/gcp/startups/${encodeURIComponent(startupId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export interface ForensicCheckItem {
  id: string;
  category: string;
  label: string;
  status: 'PASS' | 'WARN' | 'FAIL';
  detail: string;
}

export interface DocumentForensicReport {
  verdict: 'AUTHENTIC' | 'FAKE_OR_TAMPERED';
  recommendedStatus: 'PENDING_ADMIN_REVIEW' | 'AUTO_REJECTED';
  detectedDocType: string;
  detectedSlotCode?: string;
  sha256Hash: string;
  analysisLatencyMs: number;
  extractedFields: Record<string, unknown>;
  forensicChecks: ForensicCheckItem[];
  failureReasons: string[];
  compactPreviewBase64?: string;
  compactPreviewMime?: string;
}

export async function analyzeDocumentWithFastAPI(params: {
  fileBuffer: Buffer;
  filename: string;
  contentType?: string;
  targetSlot: string;
  companyName: string;
  registeredCin: string;
  existingPan?: string | null;
  existingGstin?: string | null;
}): Promise<DocumentForensicReport> {
  const formData = new FormData();
  const blob = new Blob([new Uint8Array(params.fileBuffer)], {
    type: params.contentType || 'application/octet-stream',
  });
  formData.append('file', blob, params.filename);
  formData.append('target_slot', params.targetSlot);
  formData.append('company_name', params.companyName);
  formData.append('registered_cin', params.registeredCin);
  if (params.existingPan) {
    formData.append('existing_pan', params.existingPan);
  }
  if (params.existingGstin) {
    formData.append('existing_gstin', params.existingGstin);
  }

  const response = await fetch(`${getGcpBaseUrl()}/api/gcp/documents/analyze`, {
    method: 'POST',
    body: formData,
    cache: 'no-store',
    signal: AbortSignal.timeout(45000),
  });

  const rawText = await response.text();
  let parsed: any = null;
  let invalidJson = false;
  try {
    parsed = rawText && rawText.trim() ? JSON.parse(rawText) : null;
  } catch {
    invalidJson = true;
  }

  if (invalidJson || !parsed || typeof parsed !== 'object') {
    const err = new Error('Verification engine is warming up. Please retry in 5 seconds.');
    (err as any).status = 503;
    (err as any).isWarmup = true;
    throw err;
  }

  if (!response.ok) {
    const err = new Error(
      parsed?.error || parsed?.detail || parsed?.message || `Forensic analyzer error (${response.status})`
    );
    (err as any).status = response.status;
    if (response.status >= 502) {
      (err as any).isWarmup = true;
    }
    throw err;
  }

  return parsed as DocumentForensicReport;
}

export async function checkGcpBackendHealth(): Promise<{
  connected: boolean;
  crypto?: string;
}> {
  try {
    const res = await gcpFetch<{ status: string; crypto?: string }>('/api/gcp/health', {
      method: 'GET',
    });
    return { connected: res?.status === 'ok', crypto: res?.crypto };
  } catch {
    return { connected: false };
  }
}
