"""Cryptographic service for W3C Verifiable Credentials v1.1 and selective-disclosure tokens."""

import base64
import hashlib
import hmac
import json
import secrets
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa

KEYS_DIR = Path(__file__).resolve().parent / "keys"
RSA_PRIVATE_KEY_PATH = KEYS_DIR / "rsa_private.pem"
RSA_PUBLIC_KEY_PATH = KEYS_DIR / "rsa_public.pem"
HMAC_KEY_PATH = KEYS_DIR / "hmac_secret.key"

_KEY_CACHE: Dict[str, Any] = {}


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding_len = (-len(data)) % 4
    return base64.urlsafe_b64decode(data + ("=" * padding_len))


def canonical_json_bytes(payload: Dict[str, Any]) -> bytes:
    """Serialize JSON deterministically for hashing and digital signing."""
    return json.dumps(
        payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False
    ).encode("utf-8")


def compute_payload_hash(payload: Dict[str, Any]) -> str:
    """Compute SHA-256 hex digest of a canonical JSON payload."""
    return hashlib.sha256(canonical_json_bytes(payload)).hexdigest()


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _parse_iso_datetime(value: str) -> datetime:
    normalized = value.replace("Z", "+00:00")
    return _ensure_utc(datetime.fromisoformat(normalized))


def ensure_keys_exist() -> None:
    """Generate and cache RSA-2048 keypair and HMAC-SHA256 secret in backend/keys/."""
    KEYS_DIR.mkdir(parents=True, exist_ok=True)

    if "private_key" not in _KEY_CACHE or "public_key" not in _KEY_CACHE:
        if RSA_PRIVATE_KEY_PATH.exists() and RSA_PUBLIC_KEY_PATH.exists():
            private_key = serialization.load_pem_private_key(
                RSA_PRIVATE_KEY_PATH.read_bytes(), password=None
            )
            public_key = serialization.load_pem_public_key(
                RSA_PUBLIC_KEY_PATH.read_bytes()
            )
        else:
            private_key = rsa.generate_private_key(
                public_exponent=65537, key_size=2048
            )
            public_key = private_key.public_key()

            RSA_PRIVATE_KEY_PATH.write_bytes(
                private_key.private_bytes(
                    encoding=serialization.Encoding.PEM,
                    format=serialization.PrivateFormat.PKCS8,
                    encryption_algorithm=serialization.NoEncryption(),
                )
            )
            RSA_PUBLIC_KEY_PATH.write_bytes(
                public_key.public_bytes(
                    encoding=serialization.Encoding.PEM,
                    format=serialization.PublicFormat.SubjectPublicKeyInfo,
                )
            )

        _KEY_CACHE["private_key"] = private_key
        _KEY_CACHE["public_key"] = public_key

    if "hmac_secret" not in _KEY_CACHE:
        if HMAC_KEY_PATH.exists():
            secret_bytes = bytes.fromhex(HMAC_KEY_PATH.read_text(encoding="utf-8").strip())
        else:
            secret_bytes = secrets.token_bytes(32)
            HMAC_KEY_PATH.write_text(secret_bytes.hex(), encoding="utf-8")
        _KEY_CACHE["hmac_secret"] = secret_bytes


def _sign_bytes(message: bytes, algorithm: str) -> Tuple[str, str]:
    """Sign raw bytes with RSA-PSS (default) or HMAC-SHA256 fallback."""
    ensure_keys_exist()
    normalized_alg = (algorithm or "RSA-PSS").upper()

    if normalized_alg == "RSA-PSS":
        private_key = _KEY_CACHE["private_key"]
        signature = private_key.sign(
            message,
            padding.PSS(
                mgf=padding.MGF1(hashes.SHA256()),
                salt_length=padding.PSS.MAX_LENGTH,
            ),
            hashes.SHA256(),
        )
        return _b64url_encode(signature), "RSA-PSS"

    if normalized_alg == "HMAC-SHA256":
        secret_bytes = _KEY_CACHE["hmac_secret"]
        digest = hmac.new(secret_bytes, message, hashlib.sha256).digest()
        return _b64url_encode(digest), "HMAC-SHA256"

    raise ValueError(f"Unsupported signature algorithm: {algorithm}")


def _verify_bytes(message: bytes, signature_b64: str, algorithm: str) -> bool:
    """Verify raw bytes signature using RSA-PSS or HMAC-SHA256."""
    ensure_keys_exist()
    normalized_alg = (algorithm or "RSA-PSS").upper()

    try:
        signature_bytes = _b64url_decode(signature_b64)
    except Exception:
        return False

    if normalized_alg == "RSA-PSS":
        public_key = _KEY_CACHE["public_key"]
        try:
            public_key.verify(
                signature_bytes,
                message,
                padding.PSS(
                    mgf=padding.MGF1(hashes.SHA256()),
                    salt_length=padding.PSS.MAX_LENGTH,
                ),
                hashes.SHA256(),
            )
            return True
        except InvalidSignature:
            return False
        except Exception:
            return False

    if normalized_alg == "HMAC-SHA256":
        secret_bytes = _KEY_CACHE["hmac_secret"]
        expected = hmac.new(secret_bytes, message, hashlib.sha256).digest()
        return hmac.compare_digest(expected, signature_bytes)

    return False


def issue_verifiable_credential(
    startup_id: str,
    credential_type: str,
    claims: Dict[str, Any],
    issuer: str = "did:gcp:authority:global",
    algorithm: str = "RSA-PSS",
    validity_days: int = 365,
) -> Dict[str, Any]:
    """Issue a W3C Verifiable Credential v1.1 JSON-LD document signed with RSA-PSS or HMAC-SHA256."""
    vc_id = f"urn:uuid:{uuid.uuid4()}"
    issued_at = datetime.now(timezone.utc)
    expires_at = issued_at + timedelta(days=max(1, validity_days))

    vc_body: Dict[str, Any] = {
        "@context": [
            "https://www.w3.org/2018/credentials/v1",
            "https://globalcompliancepassport.org/contexts/startup-v1",
        ],
        "id": vc_id,
        "type": ["VerifiableCredential", credential_type],
        "issuer": issuer,
        "issuanceDate": issued_at.isoformat().replace("+00:00", "Z"),
        "expirationDate": expires_at.isoformat().replace("+00:00", "Z"),
        "credentialSubject": {
            "id": f"did:gcp:startup:{startup_id}",
            **claims,
        },
    }

    payload_bytes = canonical_json_bytes(vc_body)
    payload_hash = hashlib.sha256(payload_bytes).hexdigest()
    proof_value, used_alg = _sign_bytes(payload_bytes, algorithm)

    proof_type = (
        "RsaSignature2018" if used_alg == "RSA-PSS" else "HmacSha256Signature2024"
    )
    verification_method = (
        f"{issuer}#rsa-key-1" if used_alg == "RSA-PSS" else f"{issuer}#hmac-key-1"
    )

    vc_document = {
        **vc_body,
        "proof": {
            "type": proof_type,
            "created": issued_at.isoformat().replace("+00:00", "Z"),
            "verificationMethod": verification_method,
            "proofPurpose": "assertionMethod",
            "algorithm": used_alg,
            "payloadHash": payload_hash,
            "proofValue": proof_value,
        },
    }

    return {
        "vc_id": vc_id,
        "vc_document": vc_document,
        "signature_algorithm": used_alg,
        "payload_hash": payload_hash,
        "issued_at": issued_at,
        "expires_at": expires_at,
    }


def verify_verifiable_credential(
    vc_document: Dict[str, Any],
    is_revoked: bool = False,
    expected_payload_hash: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Verify a W3C VC JSON-LD document and record exact millisecond verification latency.

    Returns status in {"VALID", "TAMPERED", "EXPIRED", "REVOKED"}.
    """
    start = time.perf_counter()

    if not isinstance(vc_document, dict) or "proof" not in vc_document:
        latency_ms = round((time.perf_counter() - start) * 1000.0, 4)
        return {
            "valid": False,
            "status": "TAMPERED",
            "tamper_detected": True,
            "algorithm_used": "UNKNOWN",
            "latency_ms": latency_ms,
            "reason": "Missing cryptographic proof block in Verifiable Credential.",
        }

    proof = vc_document.get("proof") or {}
    algorithm = str(proof.get("algorithm", "RSA-PSS")).upper()
    proof_value = proof.get("proofValue", "")
    claimed_hash = proof.get("payloadHash", "")

    vc_body = {k: v for k, v in vc_document.items() if k != "proof"}
    payload_bytes = canonical_json_bytes(vc_body)
    computed_hash = hashlib.sha256(payload_bytes).hexdigest()

    hash_matches = bool(claimed_hash) and hmac.compare_digest(computed_hash, claimed_hash)
    if expected_payload_hash:
        hash_matches = hash_matches and hmac.compare_digest(
            computed_hash, expected_payload_hash
        )

    signature_valid = bool(proof_value) and _verify_bytes(
        payload_bytes, proof_value, algorithm
    )

    if not hash_matches or not signature_valid:
        latency_ms = round((time.perf_counter() - start) * 1000.0, 4)
        return {
            "valid": False,
            "status": "TAMPERED",
            "tamper_detected": True,
            "algorithm_used": algorithm,
            "latency_ms": latency_ms,
            "computed_hash": computed_hash,
            "reason": "Payload hash mismatch or invalid cryptographic signature.",
        }

    if is_revoked:
        latency_ms = round((time.perf_counter() - start) * 1000.0, 4)
        return {
            "valid": False,
            "status": "REVOKED",
            "tamper_detected": False,
            "algorithm_used": algorithm,
            "latency_ms": latency_ms,
            "computed_hash": computed_hash,
            "reason": "Credential has been revoked by the issuing authority.",
        }

    exp_str = vc_body.get("expirationDate")
    if exp_str:
        try:
            exp_dt = _parse_iso_datetime(str(exp_str))
            if datetime.now(timezone.utc) > exp_dt:
                latency_ms = round((time.perf_counter() - start) * 1000.0, 4)
                return {
                    "valid": False,
                    "status": "EXPIRED",
                    "tamper_detected": False,
                    "algorithm_used": algorithm,
                    "latency_ms": latency_ms,
                    "computed_hash": computed_hash,
                    "reason": f"Credential expired at {exp_dt.isoformat()}.",
                }
        except ValueError:
            latency_ms = round((time.perf_counter() - start) * 1000.0, 4)
            return {
                "valid": False,
                "status": "TAMPERED",
                "tamper_detected": True,
                "algorithm_used": algorithm,
                "latency_ms": latency_ms,
                "computed_hash": computed_hash,
                "reason": "Malformed expirationDate in credential.",
            }

    latency_ms = round((time.perf_counter() - start) * 1000.0, 4)
    return {
        "valid": True,
        "status": "VALID",
        "tamper_detected": False,
        "algorithm_used": algorithm,
        "latency_ms": latency_ms,
        "computed_hash": computed_hash,
        "reason": "Cryptographic signature verified and credential is active.",
    }


def _extract_whitelisted_fields(
    credential_subject: Dict[str, Any], disclosed_fields: List[str]
) -> Dict[str, Any]:
    """Extract only explicitly whitelisted fields from credentialSubject."""
    disclosed: Dict[str, Any] = {}
    for field_path in disclosed_fields:
        if "." in field_path:
            cursor: Any = credential_subject
            found = True
            for part in field_path.split("."):
                if isinstance(cursor, dict) and part in cursor:
                    cursor = cursor[part]
                else:
                    found = False
                    break
            if found:
                disclosed[field_path] = cursor
        elif field_path in credential_subject:
            disclosed[field_path] = credential_subject[field_path]
    return disclosed


def mint_share_token(
    startup_id: str,
    vc_id: str,
    auditor_name: str,
    auditor_org: str,
    disclosed_fields: List[str],
    ttl_hours: int = 24,
    ttl_minutes: Optional[int] = None,
    algorithm: str = "RSA-PSS",
) -> Dict[str, Any]:
    """Mint a time-bound, cryptographically signed selective-disclosure T_share token."""
    token_id = f"tshare_{uuid.uuid4().hex}"
    issued_at = datetime.now(timezone.utc)
    if ttl_minutes is not None:
        expires_at = issued_at + timedelta(minutes=max(1, ttl_minutes))
    else:
        expires_at = issued_at + timedelta(hours=max(1, ttl_hours))

    payload = {
        "typ": "T_share",
        "token_id": token_id,
        "startup_id": startup_id,
        "vc_id": vc_id,
        "auditor_name": auditor_name,
        "auditor_org": auditor_org,
        "disclosed_fields": list(disclosed_fields),
        "alg": algorithm.upper(),
        "iat": int(issued_at.timestamp()),
        "exp": int(expires_at.timestamp()),
    }

    payload_bytes = canonical_json_bytes(payload)
    sig_b64, used_alg = _sign_bytes(payload_bytes, algorithm)
    token_string = f"{_b64url_encode(payload_bytes)}.{sig_b64}"

    return {
        "token_id": token_id,
        "token_string": token_string,
        "expires_at": expires_at,
        "algorithm": used_alg,
    }


def inspect_share_token(
    token_string: str,
    vc_document: Dict[str, Any],
    is_token_revoked: bool = False,
    is_vc_revoked: bool = False,
    db_expires_at: Optional[datetime] = None,
) -> Dict[str, Any]:
    """
    Validate a T_share token and underlying W3C VC, exposing ONLY whitelisted fields.
    """
    start = time.perf_counter()

    parts = (token_string or "").split(".")
    if len(parts) != 2:
        latency_ms = round((time.perf_counter() - start) * 1000.0, 4)
        return {
            "valid": False,
            "status": "INVALID_TOKEN",
            "reason": "Malformed T_share token format.",
            "disclosed_data": {},
            "withheld_field_count": 0,
            "verification_latency_ms": latency_ms,
        }

    payload_b64, sig_b64 = parts
    try:
        payload_bytes = _b64url_decode(payload_b64)
        token_payload = json.loads(payload_bytes.decode("utf-8"))
    except Exception:
        latency_ms = round((time.perf_counter() - start) * 1000.0, 4)
        return {
            "valid": False,
            "status": "INVALID_TOKEN",
            "reason": "Failed to decode T_share token payload.",
            "disclosed_data": {},
            "withheld_field_count": 0,
            "verification_latency_ms": latency_ms,
        }

    alg = str(token_payload.get("alg", "RSA-PSS")).upper()
    if not _verify_bytes(payload_bytes, sig_b64, alg):
        latency_ms = round((time.perf_counter() - start) * 1000.0, 4)
        return {
            "valid": False,
            "status": "TAMPERED_TOKEN",
            "reason": "T_share token signature verification failed.",
            "disclosed_data": {},
            "withheld_field_count": 0,
            "verification_latency_ms": latency_ms,
        }

    if is_token_revoked:
        latency_ms = round((time.perf_counter() - start) * 1000.0, 4)
        return {
            "valid": False,
            "status": "REVOKED",
            "reason": "Share token has been revoked by the startup.",
            "disclosed_data": {},
            "withheld_field_count": 0,
            "verification_latency_ms": latency_ms,
        }

    now_ts = int(datetime.now(timezone.utc).timestamp())
    exp_ts = int(token_payload.get("exp", 0))
    if now_ts > exp_ts or (
        db_expires_at is not None and datetime.now(timezone.utc) > _ensure_utc(db_expires_at)
    ):
        latency_ms = round((time.perf_counter() - start) * 1000.0, 4)
        return {
            "valid": False,
            "status": "EXPIRED",
            "reason": "Share token has expired.",
            "disclosed_data": {},
            "withheld_field_count": 0,
            "verification_latency_ms": latency_ms,
        }

    # Cryptographically verify the underlying W3C Verifiable Credential
    vc_check = verify_verifiable_credential(vc_document, is_revoked=is_vc_revoked)
    if not vc_check["valid"]:
        latency_ms = round((time.perf_counter() - start) * 1000.0, 4)
        return {
            "valid": False,
            "status": f"VC_{vc_check['status']}",
            "reason": f"Underlying credential check failed: {vc_check['reason']}",
            "disclosed_data": {},
            "withheld_field_count": 0,
            "verification_latency_ms": latency_ms,
        }

    subject = vc_document.get("credentialSubject") or {}
    disclosed_fields: List[str] = token_payload.get("disclosed_fields") or []
    disclosed_data = _extract_whitelisted_fields(subject, disclosed_fields)

    total_subject_keys = len([k for k in subject.keys() if k != "id"])
    disclosed_top_keys = len([k for k in disclosed_data.keys() if k != "id"])
    withheld_count = max(0, total_subject_keys - disclosed_top_keys)

    latency_ms = round((time.perf_counter() - start) * 1000.0, 4)
    return {
        "valid": True,
        "status": "VALID",
        "reason": "T_share token and underlying W3C VC verified; selective fields disclosed.",
        "token_id": token_payload.get("token_id"),
        "startup_id": token_payload.get("startup_id"),
        "vc_id": token_payload.get("vc_id"),
        "auditor_name": token_payload.get("auditor_name"),
        "auditor_org": token_payload.get("auditor_org"),
        "disclosed_fields": disclosed_fields,
        "disclosed_data": disclosed_data,
        "withheld_field_count": withheld_count,
        "credential_issuer": vc_document.get("issuer"),
        "credential_type": vc_document.get("type"),
        "verification_latency_ms": latency_ms,
    }
