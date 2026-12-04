"""SQLAlchemy ORM models for the Global Compliance Passport (GCP) framework."""

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
)
from sqlalchemy.orm import relationship

from database import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _new_uuid() -> str:
    return str(uuid.uuid4())


class StartupProfile(Base):
    """Registered startup entity with cross-jurisdictional targets and metrics."""

    __tablename__ = "startup_profiles"

    id = Column(String, primary_key=True, index=True, default=_new_uuid)
    company_name = Column(String, nullable=False, index=True)
    registration_number = Column(String, unique=True, nullable=False, index=True)
    primary_jurisdiction = Column(String, nullable=False)
    target_jurisdictions = Column(JSON, nullable=False, default=list)
    entity_type = Column(String, nullable=False)
    corporate_metrics = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)
    updated_at = Column(
        DateTime(timezone=True), default=_utc_now, onupdate=_utc_now, nullable=False
    )

    credentials = relationship(
        "VerifiableCredential", back_populates="startup", cascade="all, delete-orphan"
    )
    verification_records = relationship(
        "VerificationRecord", back_populates="startup", cascade="all, delete-orphan"
    )
    compliance_reports = relationship(
        "ComplianceReport", back_populates="startup", cascade="all, delete-orphan"
    )
    share_tokens = relationship(
        "ConsentShareToken", back_populates="startup", cascade="all, delete-orphan"
    )
    auditor_logs = relationship(
        "AuditorAccessLog", back_populates="startup", cascade="all, delete-orphan"
    )


class VerifiableCredential(Base):
    """W3C Verifiable Credential v1.1 JSON-LD record signed by GCP authority."""

    __tablename__ = "verifiable_credentials"

    vc_id = Column(String, primary_key=True, index=True, default=_new_uuid)
    startup_id = Column(
        String,
        ForeignKey("startup_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    credential_type = Column(String, nullable=False)
    issuer = Column(String, nullable=False)
    vc_document = Column(JSON, nullable=False)
    signature_algorithm = Column(String, nullable=False)
    payload_hash = Column(String, nullable=False)
    issued_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    is_revoked = Column(Boolean, default=False, nullable=False)

    startup = relationship("StartupProfile", back_populates="credentials")
    verification_records = relationship(
        "VerificationRecord", back_populates="credential", cascade="all, delete-orphan"
    )
    share_tokens = relationship(
        "ConsentShareToken", back_populates="credential", cascade="all, delete-orphan"
    )


class VerificationRecord(Base):
    """Cryptographic verification audit record with sub-15ms latency telemetry."""

    __tablename__ = "verification_records"

    id = Column(String, primary_key=True, default=_new_uuid)
    vc_id = Column(
        String,
        ForeignKey("verifiable_credentials.vc_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    startup_id = Column(
        String,
        ForeignKey("startup_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    verifier_id = Column(String, nullable=False)
    status = Column(String, nullable=False)  # VALID, TAMPERED, EXPIRED, REVOKED
    algorithm_used = Column(String, nullable=False)
    latency_ms = Column(Float, nullable=False)
    tamper_detected = Column(Boolean, default=False, nullable=False)
    checked_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)

    credential = relationship("VerifiableCredential", back_populates="verification_records")
    startup = relationship("StartupProfile", back_populates="verification_records")


class ComplianceReport(Base):
    """Cross-jurisdictional regulatory compliance evaluation report."""

    __tablename__ = "compliance_reports"

    id = Column(String, primary_key=True, default=_new_uuid)
    startup_id = Column(
        String,
        ForeignKey("startup_profiles.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    situation_mode = Column(Integer, nullable=False)  # 1, 2, or 3
    jurisdictions_evaluated = Column(JSON, nullable=False, default=list)
    overall_status = Column(String, nullable=False)
    compliance_score = Column(Float, nullable=False)
    jurisdiction_breakdown = Column(JSON, nullable=False, default=dict)
    identified_risks = Column(JSON, nullable=False, default=list)
    missing_requirements = Column(JSON, nullable=False, default=list)
    recommended_actions = Column(JSON, nullable=False, default=list)
    future_obligations = Column(JSON, nullable=False, default=list)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)

    startup = relationship("StartupProfile", back_populates="compliance_reports")


class ConsentShareToken(Base):
    """Time-bound selective-disclosure token (T_share) granted to an external auditor."""

    __tablename__ = "consent_share_tokens"

    token_id = Column(String, primary_key=True, index=True, default=_new_uuid)
    startup_id = Column(
        String,
        ForeignKey("startup_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    vc_id = Column(
        String,
        ForeignKey("verifiable_credentials.vc_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    auditor_name = Column(String, nullable=False)
    auditor_org = Column(String, nullable=False)
    disclosed_fields = Column(JSON, nullable=False, default=list)
    token_string = Column(String, unique=True, nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    is_revoked = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)

    startup = relationship("StartupProfile", back_populates="share_tokens")
    credential = relationship("VerifiableCredential", back_populates="share_tokens")
    access_logs = relationship(
        "AuditorAccessLog", back_populates="share_token", cascade="all, delete-orphan"
    )


class AuditorAccessLog(Base):
    """Immutable audit log of selective-disclosure token creation and auditor inspections."""

    __tablename__ = "auditor_access_logs"

    id = Column(String, primary_key=True, default=_new_uuid)
    token_id = Column(
        String,
        ForeignKey("consent_share_tokens.token_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    startup_id = Column(
        String,
        ForeignKey("startup_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    auditor_identifier = Column(String, nullable=False)
    action = Column(String, nullable=False)
    disclosed_snapshot = Column(JSON, nullable=False, default=dict)
    verification_latency_ms = Column(Float, nullable=False)
    accessed_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)

    share_token = relationship("ConsentShareToken", back_populates="access_logs")
    startup = relationship("StartupProfile", back_populates="auditor_logs")
