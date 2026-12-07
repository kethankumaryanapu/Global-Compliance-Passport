"""FastAPI microservice for Global Compliance Passport (GCP)."""

import gc
import json
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

import crypto_service
import document_verifier
import models
import rules_engine
from database import Base, engine, get_db


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize SQLite schema, cryptographic keys, and singleton RapidOCR engine on startup."""
    Base.metadata.create_all(bind=engine)
    crypto_service.ensure_keys_exist()
    try:
        document_verifier._get_ocr_engine()
    except Exception as exc:
        print(f"[Startup] RapidOCR singleton warmup deferred: {exc}")
    yield


app = FastAPI(
    title="Global Compliance Passport (GCP) API",
    description=(
        "Cross-jurisdictional regulatory verification, W3C Verifiable Credential "
        "issuance/verification, and selective-disclosure T_share token microservice."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Pydantic Request Schemas
# ---------------------------------------------------------------------------


class StartupCreateRequest(BaseModel):
    company_name: str = Field(..., min_length=1)
    registration_number: str = Field(..., min_length=1)
    primary_jurisdiction: str = Field(..., min_length=2)
    target_jurisdictions: List[str] = Field(default_factory=list)
    entity_type: str = Field(..., min_length=1)
    corporate_metrics: Dict[str, Any] = Field(default_factory=dict)


class StartupUpdateRequest(BaseModel):
    company_name: Optional[str] = None
    primary_jurisdiction: Optional[str] = None
    target_jurisdictions: Optional[List[str]] = None
    entity_type: Optional[str] = None
    corporate_metrics: Optional[Dict[str, Any]] = None


class CredentialIssueRequest(BaseModel):
    startup_id: str
    credential_type: str = "CrossBorderComplianceCredential"
    issuer: str = "did:gcp:authority:global"
    claims: Optional[Dict[str, Any]] = None
    algorithm: str = "RSA-PSS"
    validity_days: int = Field(default=365, ge=1, le=3650)


class CredentialVerifyRequest(BaseModel):
    vc_id: Optional[str] = None
    vc_document: Optional[Dict[str, Any]] = None
    verifier_id: str = "did:gcp:verifier:default"


class AuditRunRequest(BaseModel):
    situation_mode: int = Field(..., ge=1, le=3)
    startup_id: Optional[str] = None
    jurisdictions: List[str] = Field(default_factory=list)
    corporate_metrics: Dict[str, Any] = Field(default_factory=dict)
    raw_payload: Optional[Dict[str, Any]] = None
    vc_id: Optional[str] = None
    vc_document: Optional[Dict[str, Any]] = None
    cross_border_metrics: Dict[str, Any] = Field(default_factory=dict)


class ShareTokenCreateRequest(BaseModel):
    startup_id: str
    vc_id: str
    auditor_name: str = Field(..., min_length=1)
    auditor_org: str = Field(..., min_length=1)
    disclosed_fields: List[str] = Field(..., min_length=1)
    ttl_hours: int = Field(default=24, ge=1, le=8760)
    ttl_minutes: Optional[int] = Field(default=None, ge=1, le=525600)
    algorithm: str = "RSA-PSS"


class ShareTokenInspectRequest(BaseModel):
    token_string: str = Field(..., min_length=3)
    auditor_identifier: Optional[str] = None


# ---------------------------------------------------------------------------
# Helper Serializers
# ---------------------------------------------------------------------------


def _serialize_startup(s: models.StartupProfile) -> Dict[str, Any]:
    return {
        "id": s.id,
        "company_name": s.company_name,
        "registration_number": s.registration_number,
        "primary_jurisdiction": s.primary_jurisdiction,
        "target_jurisdictions": s.target_jurisdictions,
        "entity_type": s.entity_type,
        "corporate_metrics": s.corporate_metrics,
        "created_at": s.created_at,
        "updated_at": s.updated_at,
    }


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@app.get("/health")
@app.get("/api/gcp/health")
def health_check() -> Dict[str, str]:
    """Liveness probe for the GCP FastAPI microservice."""
    return {
        "status": "ok",
        "service": "global-compliance-passport",
        "crypto": "RSA-PSS-2048/HMAC-SHA256",
    }


@app.post("/api/gcp/documents/analyze")
async def analyze_compliance_document(
    file: UploadFile = File(...),
    target_slot: str = Form(...),
    company_name: str = Form(...),
    registered_cin: str = Form(...),
    existing_pan: Optional[str] = Form(default=None),
    existing_gstin: Optional[str] = Form(default=None),
) -> Any:
    """Run the 6-stage forensic & statutory authenticity pipeline on an uploaded credential."""
    try:
        file_bytes = await file.read()
        result = document_verifier.analyze_document(
            file_bytes=file_bytes,
            filename=file.filename or "credential",
            target_slot=target_slot,
            company_name=company_name,
            registered_cin=registered_cin,
            existing_pan=existing_pan,
            existing_gstin=existing_gstin,
        )
        return JSONResponse(status_code=200, content=result)
    except Exception as exc:
        return JSONResponse(
            status_code=500,
            content={
                "verdict": "FAKE_OR_TAMPERED",
                "recommendedStatus": "AUTO_REJECTED",
                "detectedDocType": "Unprocessed Document",
                "sha256Hash": "",
                "analysisLatencyMs": 0.0,
                "extractedFields": {},
                "forensicChecks": [],
                "failureReasons": [f"Verification engine error: {exc}"],
                "error": f"Verification engine encountered an internal error: {exc}",
            },
        )
    finally:
        gc.collect()


@app.post("/api/gcp/startups", status_code=status.HTTP_201_CREATED)
def create_startup(
    payload: StartupCreateRequest, db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Register a startup profile with primary/target jurisdictions and metrics."""
    existing = (
        db.query(models.StartupProfile)
        .filter(models.StartupProfile.registration_number == payload.registration_number)
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Startup with registration_number '{payload.registration_number}' already exists.",
        )

    startup = models.StartupProfile(
        company_name=payload.company_name,
        registration_number=payload.registration_number,
        primary_jurisdiction=payload.primary_jurisdiction.upper(),
        target_jurisdictions=[j.upper() for j in payload.target_jurisdictions],
        entity_type=payload.entity_type,
        corporate_metrics=payload.corporate_metrics,
    )
    db.add(startup)
    db.commit()
    db.refresh(startup)
    return _serialize_startup(startup)


@app.get("/api/gcp/startups/by-registration/{registration_number}")
def get_startup_by_registration(
    registration_number: str, db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Look up a registered startup profile by its registration number."""
    startup = (
        db.query(models.StartupProfile)
        .filter(models.StartupProfile.registration_number == registration_number)
        .first()
    )
    if not startup:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Startup with registration_number '{registration_number}' not found.",
        )
    return _serialize_startup(startup)


@app.get("/api/gcp/startups/{startup_id}")
def get_startup_by_id(
    startup_id: str, db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Look up a registered startup profile by its UUID."""
    startup = (
        db.query(models.StartupProfile)
        .filter(models.StartupProfile.id == startup_id)
        .first()
    )
    if not startup:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"StartupProfile '{startup_id}' not found.",
        )
    return _serialize_startup(startup)


@app.patch("/api/gcp/startups/{startup_id}")
def update_startup(
    startup_id: str, payload: StartupUpdateRequest, db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Update an existing startup profile and merge corporate metrics."""
    startup = (
        db.query(models.StartupProfile)
        .filter(models.StartupProfile.id == startup_id)
        .first()
    )
    if not startup:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"StartupProfile '{startup_id}' not found.",
        )

    if payload.company_name:
        startup.company_name = payload.company_name
    if payload.primary_jurisdiction:
        startup.primary_jurisdiction = payload.primary_jurisdiction.upper()
    if payload.target_jurisdictions is not None:
        startup.target_jurisdictions = [j.upper() for j in payload.target_jurisdictions]
    if payload.entity_type:
        startup.entity_type = payload.entity_type
    if payload.corporate_metrics is not None:
        merged_metrics = dict(startup.corporate_metrics or {})
        merged_metrics.update(payload.corporate_metrics)
        startup.corporate_metrics = merged_metrics

    db.commit()
    db.refresh(startup)
    return _serialize_startup(startup)


@app.post("/api/gcp/credentials/issue", status_code=status.HTTP_201_CREATED)
def issue_credential(
    payload: CredentialIssueRequest, db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Issue and persist a signed W3C Verifiable Credential v1.1 JSON-LD document."""
    startup = (
        db.query(models.StartupProfile)
        .filter(models.StartupProfile.id == payload.startup_id)
        .first()
    )
    if not startup:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"StartupProfile '{payload.startup_id}' not found.",
        )

    claims = dict(payload.claims or {})
    if not claims:
        claims = {
            "company_name": startup.company_name,
            "registration_number": startup.registration_number,
            "primary_jurisdiction": startup.primary_jurisdiction,
            "target_jurisdictions": startup.target_jurisdictions,
            "entity_type": startup.entity_type,
            **(startup.corporate_metrics or {}),
        }

    try:
        issued = crypto_service.issue_verifiable_credential(
            startup_id=startup.id,
            credential_type=payload.credential_type,
            claims=claims,
            issuer=payload.issuer,
            algorithm=payload.algorithm,
            validity_days=payload.validity_days,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    vc_record = models.VerifiableCredential(
        vc_id=issued["vc_id"],
        startup_id=startup.id,
        credential_type=payload.credential_type,
        issuer=payload.issuer,
        vc_document=issued["vc_document"],
        signature_algorithm=issued["signature_algorithm"],
        payload_hash=issued["payload_hash"],
        issued_at=issued["issued_at"],
        expires_at=issued["expires_at"],
        is_revoked=False,
    )
    db.add(vc_record)
    db.commit()
    db.refresh(vc_record)

    return {
        "vc_id": vc_record.vc_id,
        "startup_id": vc_record.startup_id,
        "credential_type": vc_record.credential_type,
        "issuer": vc_record.issuer,
        "signature_algorithm": vc_record.signature_algorithm,
        "payload_hash": vc_record.payload_hash,
        "issued_at": vc_record.issued_at,
        "expires_at": vc_record.expires_at,
        "is_revoked": vc_record.is_revoked,
        "vc_document": vc_record.vc_document,
    }


@app.post("/api/gcp/credentials/verify")
def verify_credential(
    payload: CredentialVerifyRequest, db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Cryptographically verify a W3C VC, detect tampering, and log sub-15ms latency."""
    if not payload.vc_id and not payload.vc_document:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide either 'vc_id' or 'vc_document' to verify.",
        )

    lookup_vc_id = payload.vc_id or (payload.vc_document or {}).get("id")
    stored_vc: Optional[models.VerifiableCredential] = None
    if lookup_vc_id:
        stored_vc = (
            db.query(models.VerifiableCredential)
            .filter(models.VerifiableCredential.vc_id == lookup_vc_id)
            .first()
        )

    vc_doc = payload.vc_document if payload.vc_document is not None else (
        stored_vc.vc_document if stored_vc else None
    )
    if vc_doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"VerifiableCredential '{lookup_vc_id}' not found.",
        )

    result = crypto_service.verify_verifiable_credential(
        vc_document=vc_doc,
        is_revoked=stored_vc.is_revoked if stored_vc else False,
        expected_payload_hash=stored_vc.payload_hash if stored_vc else None,
    )

    verification_record_id: Optional[str] = None
    if stored_vc:
        record = models.VerificationRecord(
            vc_id=stored_vc.vc_id,
            startup_id=stored_vc.startup_id,
            verifier_id=payload.verifier_id,
            status=result["status"],
            algorithm_used=result["algorithm_used"],
            latency_ms=result["latency_ms"],
            tamper_detected=result["tamper_detected"],
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        verification_record_id = record.id

    return {
        "verification_record_id": verification_record_id,
        "vc_id": lookup_vc_id,
        "startup_id": stored_vc.startup_id if stored_vc else None,
        **result,
    }


@app.post("/api/gcp/audit/run", status_code=status.HTTP_201_CREATED)
def run_audit(
    payload: AuditRunRequest, db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Execute Situation 1, 2, or 3 regulatory audit and store a ComplianceReport."""
    startup: Optional[models.StartupProfile] = None
    if payload.startup_id:
        startup = (
            db.query(models.StartupProfile)
            .filter(models.StartupProfile.id == payload.startup_id)
            .first()
        )
        if not startup:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"StartupProfile '{payload.startup_id}' not found.",
            )

    jurisdictions = list(payload.jurisdictions)
    if not jurisdictions and startup:
        jurisdictions = [startup.primary_jurisdiction, *(startup.target_jurisdictions or [])]

    merged_metrics: Dict[str, Any] = {}
    if startup and startup.corporate_metrics:
        merged_metrics.update(startup.corporate_metrics)
    merged_metrics.update(payload.corporate_metrics)

    vc_doc = payload.vc_document
    vc_verification_result: Optional[Dict[str, Any]] = None

    if payload.situation_mode == 3:
        stored_vc: Optional[models.VerifiableCredential] = None
        if payload.vc_id:
            stored_vc = (
                db.query(models.VerifiableCredential)
                .filter(models.VerifiableCredential.vc_id == payload.vc_id)
                .first()
            )
            if not stored_vc:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"VerifiableCredential '{payload.vc_id}' not found.",
                )
        elif startup and vc_doc is None:
            stored_vc = (
                db.query(models.VerifiableCredential)
                .filter(models.VerifiableCredential.startup_id == startup.id)
                .order_by(models.VerifiableCredential.issued_at.desc())
                .first()
            )

        if vc_doc is None and stored_vc is not None:
            vc_doc = stored_vc.vc_document

        if vc_doc is not None:
            vc_verification_result = crypto_service.verify_verifiable_credential(
                vc_document=vc_doc,
                is_revoked=stored_vc.is_revoked if stored_vc else False,
                expected_payload_hash=stored_vc.payload_hash if stored_vc else None,
            )
            if stored_vc:
                db.add(
                    models.VerificationRecord(
                        vc_id=stored_vc.vc_id,
                        startup_id=stored_vc.startup_id,
                        verifier_id="did:gcp:rules-engine:situation-3",
                        status=vc_verification_result["status"],
                        algorithm_used=vc_verification_result["algorithm_used"],
                        latency_ms=vc_verification_result["latency_ms"],
                        tamper_detected=vc_verification_result["tamper_detected"],
                    )
                )

    report_data = rules_engine.run_compliance_audit(
        situation_mode=payload.situation_mode,
        jurisdictions=jurisdictions,
        corporate_metrics=merged_metrics,
        raw_payload=payload.raw_payload,
        vc_verification_result=vc_verification_result,
        vc_document=vc_doc,
        cross_border_metrics=payload.cross_border_metrics,
    )

    report = models.ComplianceReport(
        startup_id=startup.id if startup else None,
        situation_mode=report_data["situation_mode"],
        jurisdictions_evaluated=report_data["jurisdictions_evaluated"],
        overall_status=report_data["overall_status"],
        compliance_score=report_data["compliance_score"],
        jurisdiction_breakdown=report_data["jurisdiction_breakdown"],
        identified_risks=report_data["identified_risks"],
        missing_requirements=report_data["missing_requirements"],
        recommended_actions=report_data["recommended_actions"],
        future_obligations=report_data["future_obligations"],
    )
    db.add(report)
    db.commit()
    db.refresh(report)

    return {
        "report_id": report.id,
        "startup_id": report.startup_id,
        "created_at": report.created_at,
        "vc_verification": vc_verification_result,
        **report_data,
    }


@app.post("/api/gcp/share-tokens/create", status_code=status.HTTP_201_CREATED)
def create_share_token(
    payload: ShareTokenCreateRequest, db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Mint a time-bound selective-disclosure T_share token for an external auditor."""
    vc = (
        db.query(models.VerifiableCredential)
        .filter(
            models.VerifiableCredential.vc_id == payload.vc_id,
            models.VerifiableCredential.startup_id == payload.startup_id,
        )
        .first()
    )
    if not vc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Matching VerifiableCredential for startup_id and vc_id not found.",
        )
    if vc.is_revoked:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot create a share token for a revoked VerifiableCredential.",
        )

    try:
        minted = crypto_service.mint_share_token(
            startup_id=payload.startup_id,
            vc_id=payload.vc_id,
            auditor_name=payload.auditor_name,
            auditor_org=payload.auditor_org,
            disclosed_fields=payload.disclosed_fields,
            ttl_hours=payload.ttl_hours,
            ttl_minutes=payload.ttl_minutes,
            algorithm=payload.algorithm,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    share_token = models.ConsentShareToken(
        token_id=minted["token_id"],
        startup_id=payload.startup_id,
        vc_id=payload.vc_id,
        auditor_name=payload.auditor_name,
        auditor_org=payload.auditor_org,
        disclosed_fields=payload.disclosed_fields,
        token_string=minted["token_string"],
        expires_at=minted["expires_at"],
        is_revoked=False,
    )
    db.add(share_token)
    db.flush()

    db.add(
        models.AuditorAccessLog(
            token_id=share_token.token_id,
            startup_id=payload.startup_id,
            auditor_identifier=f"{payload.auditor_name} ({payload.auditor_org})",
            action="MINT_SHARE_TOKEN",
            disclosed_snapshot={"disclosed_fields": payload.disclosed_fields},
            verification_latency_ms=0.0,
        )
    )
    db.commit()
    db.refresh(share_token)

    return {
        "token_id": share_token.token_id,
        "startup_id": share_token.startup_id,
        "vc_id": share_token.vc_id,
        "auditor_name": share_token.auditor_name,
        "auditor_org": share_token.auditor_org,
        "disclosed_fields": share_token.disclosed_fields,
        "token_string": share_token.token_string,
        "expires_at": share_token.expires_at,
        "is_revoked": share_token.is_revoked,
    }


@app.post("/api/gcp/share-tokens/inspect")
def inspect_share_token(
    payload: ShareTokenInspectRequest, db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Verify a T_share token and return ONLY whitelisted disclosed fields to the auditor."""
    token_record = (
        db.query(models.ConsentShareToken)
        .filter(models.ConsentShareToken.token_string == payload.token_string)
        .first()
    )

    # If the submitted token_string differs from stored tokens (e.g., payload or signature tampered),
    # try resolving token_id from its payload so cryptographic tamper detection & audit logging still run.
    if not token_record:
        parts = (payload.token_string or "").split(".")
        if len(parts) == 2:
            try:
                decoded = json.loads(crypto_service._b64url_decode(parts[0]).decode("utf-8"))
                candidate_id = decoded.get("token_id") if isinstance(decoded, dict) else None
                if candidate_id:
                    token_record = (
                        db.query(models.ConsentShareToken)
                        .filter(models.ConsentShareToken.token_id == str(candidate_id))
                        .first()
                    )
            except Exception:
                token_record = None

    if not token_record:
        inspection = crypto_service.inspect_share_token(
            token_string=payload.token_string,
            vc_document={},
        )
        if not inspection["valid"] and inspection["status"] in {"INVALID_TOKEN", "TAMPERED_TOKEN"}:
            return inspection
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="ConsentShareToken not found.",
        )

    vc_record = (
        db.query(models.VerifiableCredential)
        .filter(models.VerifiableCredential.vc_id == token_record.vc_id)
        .first()
    )
    if not vc_record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Associated VerifiableCredential not found.",
        )

    inspection = crypto_service.inspect_share_token(
        token_string=payload.token_string,
        vc_document=vc_record.vc_document,
        is_token_revoked=token_record.is_revoked,
        is_vc_revoked=vc_record.is_revoked,
        db_expires_at=token_record.expires_at,
    )

    auditor_id = (
        payload.auditor_identifier
        or f"{token_record.auditor_name} ({token_record.auditor_org})"
    )
    action = (
        "INSPECT_CREDENTIAL"
        if inspection["valid"]
        else f"INSPECT_DENIED_{inspection['status']}"
    )

    db.add(
        models.AuditorAccessLog(
            token_id=token_record.token_id,
            startup_id=token_record.startup_id,
            auditor_identifier=auditor_id,
            action=action,
            disclosed_snapshot=inspection.get("disclosed_data", {}),
            verification_latency_ms=inspection.get("verification_latency_ms", 0.0),
        )
    )
    db.commit()

    return inspection


@app.post("/api/gcp/share-tokens/{token_id}/revoke")
def revoke_share_token(
    token_id: str, db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Revoke an active T_share token immediately and record the revocation in AuditorAccessLog."""
    token_record = (
        db.query(models.ConsentShareToken)
        .filter(models.ConsentShareToken.token_id == token_id)
        .first()
    )
    if not token_record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"ConsentShareToken '{token_id}' not found.",
        )

    token_record.is_revoked = True
    db.add(
        models.AuditorAccessLog(
            token_id=token_record.token_id,
            startup_id=token_record.startup_id,
            auditor_identifier=f"{token_record.auditor_name} ({token_record.auditor_org})",
            action="REVOKE_SHARE_TOKEN",
            disclosed_snapshot={},
            verification_latency_ms=0.0,
        )
    )
    db.commit()
    db.refresh(token_record)

    return {
        "token_id": token_record.token_id,
        "is_revoked": token_record.is_revoked,
        "status": "REVOKED",
    }


@app.get("/api/gcp/audit-logs")
def get_audit_logs(
    startup_id: Optional[str] = Query(default=None),
    token_id: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Retrieve selective-disclosure auditor access logs."""
    query = db.query(models.AuditorAccessLog)
    if startup_id:
        query = query.filter(models.AuditorAccessLog.startup_id == startup_id)
    if token_id:
        query = query.filter(models.AuditorAccessLog.token_id == token_id)

    logs = (
        query.order_by(models.AuditorAccessLog.accessed_at.desc()).limit(limit).all()
    )

    return {
        "count": len(logs),
        "logs": [
            {
                "id": log.id,
                "token_id": log.token_id,
                "startup_id": log.startup_id,
                "auditor_identifier": log.auditor_identifier,
                "action": log.action,
                "disclosed_snapshot": log.disclosed_snapshot,
                "verification_latency_ms": log.verification_latency_ms,
                "accessed_at": log.accessed_at,
            }
            for log in logs
        ],
    }


@app.get("/api/gcp/verification-records")
def get_verification_records(
    startup_id: Optional[str] = Query(default=None),
    vc_id: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Retrieve W3C VC cryptographic verification records with millisecond latencies."""
    query = db.query(models.VerificationRecord)
    if startup_id:
        query = query.filter(models.VerificationRecord.startup_id == startup_id)
    if vc_id:
        query = query.filter(models.VerificationRecord.vc_id == vc_id)

    records = (
        query.order_by(models.VerificationRecord.checked_at.desc()).limit(limit).all()
    )

    return {
        "count": len(records),
        "records": [
            {
                "id": rec.id,
                "vc_id": rec.vc_id,
                "startup_id": rec.startup_id,
                "verifier_id": rec.verifier_id,
                "status": rec.status,
                "algorithm_used": rec.algorithm_used,
                "latency_ms": rec.latency_ms,
                "tamper_detected": rec.tamper_detected,
                "checked_at": rec.checked_at,
            }
            for rec in records
        ],
    }
