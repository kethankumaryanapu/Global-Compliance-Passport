"""Multi-layer Document Forensics & Authenticity Verification Engine for GCP."""

from __future__ import annotations

import base64
import difflib
import gc
import hashlib
import io
import re
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

try:
    from pypdf import PdfReader
except Exception:  # pragma: no cover - optional fallback guard
    PdfReader = None  # type: ignore

try:
    import numpy as np
    from PIL import Image, ImageChops, ExifTags
except Exception:  # pragma: no cover - optional fallback guard
    np = None  # type: ignore
    Image = None  # type: ignore
    ImageChops = None  # type: ignore
    ExifTags = None  # type: ignore

_RAPIDOCR_ENGINE: Any = None
_RAPIDOCR_STYLE: Optional[str] = None
_RAPIDOCR_INIT_ERROR: Optional[str] = None

try:
    from rapidocr import RapidOCR as _RapidOCR_V3  # type: ignore

    _RAPIDOCR_CLASS = _RapidOCR_V3
    _RAPIDOCR_STYLE = "v3"
except Exception as exc_v3:  # pragma: no cover
    try:
        from rapidocr_onnxruntime import RapidOCR as _RapidOCR_Legacy  # type: ignore

        _RAPIDOCR_CLASS = _RapidOCR_Legacy
        _RAPIDOCR_STYLE = "legacy"
    except Exception as exc_legacy:
        _RAPIDOCR_CLASS = None
        _RAPIDOCR_INIT_ERROR = f"{exc_v3}; {exc_legacy}"


def _get_ocr_engine() -> Tuple[Any, Optional[str]]:
    global _RAPIDOCR_ENGINE
    if _RAPIDOCR_CLASS is None:
        return None, None
    if _RAPIDOCR_ENGINE is None:
        _RAPIDOCR_ENGINE = _RAPIDOCR_CLASS()
    return _RAPIDOCR_ENGINE, _RAPIDOCR_STYLE


# ---------------------------------------------------------------------------
# Statutory Constants & Lookup Tables
# ---------------------------------------------------------------------------

GSTIN_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"

CIN_STATE_TO_TIN: Dict[str, str] = {
    "JK": "01",
    "HP": "02",
    "PB": "03",
    "CH": "04",
    "UK": "05",
    "UR": "05",
    "HR": "06",
    "DL": "07",
    "RJ": "08",
    "UP": "09",
    "BR": "10",
    "SK": "11",
    "AR": "12",
    "NL": "13",
    "MN": "14",
    "MZ": "15",
    "TR": "16",
    "ML": "17",
    "AS": "18",
    "WB": "19",
    "JH": "20",
    "OR": "21",
    "OD": "21",
    "CT": "22",
    "CG": "22",
    "MP": "23",
    "GJ": "24",
    "DD": "25",
    "DN": "26",
    "MH": "27",
    "KA": "29",
    "GA": "30",
    "LD": "31",
    "KL": "32",
    "TN": "33",
    "PY": "34",
    "AN": "35",
    "TS": "36",
    "TG": "36",
    "AP": "37",
    "LA": "38",
}

VALID_TIN_CODES = set(CIN_STATE_TO_TIN.values())

STATE_JURISDICTION_HINTS: Dict[str, Tuple[str, ...]] = {
    "TS": ("TS", "TG", "HYD", "HYDERABAD", "TELANGANA"),
    "TG": ("TS", "TG", "HYD", "HYDERABAD", "TELANGANA"),
    "KA": ("KA", "BLR", "BENGALURU", "BANGALORE", "KARNATAKA"),
    "MH": ("MH", "MUM", "MUMBAI", "PUNE", "MAHARASHTRA"),
    "DL": ("DL", "DEL", "DELHI", "NEW DELHI"),
    "TN": ("TN", "CHN", "CHENNAI", "TAMIL NADU", "TAMILNADU"),
    "GJ": ("GJ", "AHM", "AHMEDABAD", "SURAT", "GUJARAT"),
    "AP": ("AP", "VJA", "VIZAG", "VISAKHAPATNAM", "ANDHRA PRADESH"),
    "HR": ("HR", "GGN", "GURUGRAM", "GURGAON", "HARYANA"),
    "UP": ("UP", "NOIDA", "LUCKNOW", "UTTAR PRADESH"),
    "WB": ("WB", "KOL", "KOLKATA", "WEST BENGAL"),
}

VALID_CIN_ENTITY_CODES = {"PTC", "PLC", "OPC", "NPL", "GOI", "SGC", "FTC", "GAP", "ULT"}

CIN_REGEX = re.compile(r"\b([UL]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6})\b")
FLEXIBLE_CIN_REGEX = re.compile(r"\b([UL]\s*\d{5}\s*[A-Z]{2}\s*\d{4}\s*[A-Z]{3}\s*\d{6})\b")
LLPIN_REGEX = re.compile(r"\b([A-Z]{3}-?\d{4})\b")
PAN_REGEX = re.compile(r"\b([A-Z]{5}\d{4}[A-Z])\b")
GSTIN_REGEX = re.compile(r"\b(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b")
FSSAI_REGEX = re.compile(r"\b([12]\d{13})\b")
DIN_REGEX = re.compile(r"\b(\d{8})\b")
AADHAAR_REGEX = re.compile(r"\b([2-9]\d{3}\s?\d{4}\s?\d{4})\b")
STPI_REG_REGEX = re.compile(
    r"\b((?:STPI|SEA|SHOPS|SE|LABOUR|REG)[/-][A-Z0-9/-]{4,24}|[A-Z]{2}-SE-[A-Z0-9/-]{3,18})\b"
)

TAMPER_TOOL_KEYWORDS = (
    "adobe photoshop",
    "photoshop",
    "canva",
    "gimp",
    "figma",
    "picsart",
    "ms paint",
    "mspaint",
    "sejda",
    "ilovepdf",
    "pdfescape",
    "foxit phantompdf editor",
    "photopea",
    "snapseed",
)

JUNK_NEGATIVE_KEYWORDS = (
    "BUS PASS",
    "TSRTC",
    "TICKET",
    "STUDENT ID",
    "HALL TICKET",
    "MARKSHEET",
    "GROCERY",
    "INVOICE",
)

# Minimum statutory header keywords required per slot (tested on collapsed punctuation-normalized uppercase text)
SLOT_HEADER_REQUIREMENTS: Dict[str, Tuple[int, Tuple[str, ...]]] = {
    "INCORPORATION": (
        2,
        (
            "CERTIFICATE OF INCORPORATION",
            "MINISTRY OF CORPORATE AFFAIRS",
            "COMPANIES ACT",
            "REGISTRAR OF COMPANIES",
            "CENTRAL REGISTRATION CENTRE",
            "FORM INC-11",
        ),
    ),
    "MOA_AOA": (
        2,
        (
            "MEMORANDUM OF ASSOCIATION",
            "ARTICLES OF ASSOCIATION",
            "INC-33",
            "INC-34",
            "E-MOA",
            "E-AOA",
            "MAIN OBJECTS",
            "AUTHORIZED SHARE CAPITAL",
            "LIABILITY OF MEMBERS",
        ),
    ),
    "PAN": (
        2,
        (
            "INCOME TAX DEPARTMENT",
            "PERMANENT ACCOUNT NUMBER",
            "GOVT OF INDIA",
            "GOVERNMENT OF INDIA",
            "DATE OF INCORPORATION",
        ),
    ),
    "GST": (
        2,
        (
            "GST",
            "REG-06",
            "GSTIN",
            "REGISTRATION CERTIFICATE",
            "LEGAL NAME",
            "TRADE NAME",
            "CONSTITUTION OF BUSINESS",
            "GSTN",
            "GOODS AND SERVICES TAX",
        ),
    ),
    "BOARD_RESOLUTION": (
        2,
        (
            "SHARE CERTIFICATE",
            "SH-1",
            "EQUITY SHARES",
            "DISTINCTIVE NUMBERS",
            "FOLIO NO",
            "FOLIO NUMBER",
            "BOARD RESOLUTION",
            "CERTIFIED TRUE COPY",
            "AUTHORIZED SIGNATORY",
        ),
    ),
    "FSSAI": (
        2,
        (
            "FSSAI",
            "FOOD SAFETY",
            "STANDARDS AUTHORITY OF INDIA",
            "FORM C",
            "STATE LICENSE",
            "CENTRAL LICENSE",
            "KIND OF BUSINESS",
            "DESIGNATED OFFICER",
        ),
    ),
    "INC_3": (
        1,
        ("FORM INC-3", "NOMINEE CONSENT", "CONSENT OF NOMINEE", "ONE PERSON COMPANY"),
    ),
    "INC_20A": (
        1,
        ("FORM INC-20A", "COMMENCEMENT OF BUSINESS"),
    ),
    "SEBI_LISTING": (
        1,
        ("LISTING AGREEMENT", "SEBI", "LODR"),
    ),
    "SECTION_8_LICENSE": (
        1,
        ("FORM INC-16", "SECTION 8", "12A", "80G"),
    ),
    "STPI_SHOPS": (
        1,
        (
            "SOFTWARE TECHNOLOGY PARKS OF INDIA",
            "STPI",
            "SHOPS AND ESTABLISHMENTS",
            "SHOPS & ESTABLISHMENT",
            "DEPARTMENT OF LABOUR",
        ),
    ),
    "DPIIT": (
        1,
        ("DPIIT", "STARTUP INDIA", "DEPARTMENT FOR PROMOTION OF INDUSTRY"),
    ),
    "KYC": (
        1,
        (
            "DIRECTOR IDENTIFICATION NUMBER",
            "DIR-3 KYC",
            "DIRECTOR KYC",
            "DIN",
            "PERMANENT ACCOUNT NUMBER",
            "AADHAAR",
            "PASSPORT",
        ),
    ),
}

SLOT_LABELS: Dict[str, str] = {
    "INCORPORATION": "[Layer 1] Certificate of Incorporation (COI)",
    "MOA_AOA": "[Layer 1] Memorandum & Articles of Association (MOA/AOA)",
    "PAN": "[Layer 1] Company PAN",
    "GST": "[Layer 1] GST Certificate",
    "BOARD_RESOLUTION": "[Layer 2] Share Certificates / Board Resolution",
    "INC_3": "[Layer 2] Nominee Consent Form (Form INC-3)",
    "INC_20A": "[Layer 2] Certificate of Commencement of Business (INC-20A)",
    "SEBI_LISTING": "[Layer 2] SEBI Listing Agreement",
    "SECTION_8_LICENSE": "[Layer 2] Section 8 License (Form INC-16)",
    "GOVT_SANCTION": "[Layer 2] Government Sanction / Gazette Notification",
    "LLP_AGREEMENT": "[Layer 2] LLP Agreement (Form 3) & DPINs",
    "FSSAI": "[Layer 3] FSSAI License",
    "STPI_SHOPS": "[Layer 3] Shops & Establishment / STPI Registration",
    "DRUG_LICENSE": "[Layer 3] Drug License / Clinical Establishment Registration",
    "RBI_NBFC": "[Layer 3] RBI NBFC / Payment Aggregator License",
    "FACTORY_POLLUTION": "[Layer 3] Factory License & Pollution Control NOC",
    "LEGAL_METROLOGY_IEC": "[Layer 3] Legal Metrology / Import Export Code (IEC)",
    "TRADE_LICENSE": "[Layer 3] Shops & Establishment Trade License",
    "KYC": "Director KYC (DIN / National ID)",
    "PASSPORT": "Passport",
    "OTHER": "Other Supporting PDF / Image",
}

# Verhoeff tables for 12-digit Aadhaar validation
_VERHOEFF_D = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
    [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
    [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
    [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
    [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
    [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
    [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
    [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
]
_VERHOEFF_P = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
    [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
    [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
    [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
    [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
    [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
]


def compute_gstin_checksum_char(first14: str) -> str:
    """Compute official Mod-36 GSTIN check character from the first 14 alphanumeric chars."""
    normalized = first14.strip().upper()
    if len(normalized) != 14:
        raise ValueError("GSTIN base must be 14 characters.")
    total = 0
    for idx, ch in enumerate(normalized):
        code_point = GSTIN_ALPHABET.index(ch)
        factor = 1 if idx % 2 == 0 else 2
        product = code_point * factor
        digit_sum = (product // 36) + (product % 36)
        total += digit_sum
    check_cp = (36 - (total % 36)) % 36
    return GSTIN_ALPHABET[check_cp]


def verify_gstin_checksum(gstin: str) -> Tuple[bool, str]:
    """Validate 15-character GSTIN format and Mod-36 check digit."""
    g = gstin.strip().upper()
    if not GSTIN_REGEX.fullmatch(g):
        return False, "GSTIN does not match 15-character statutory structure."
    expected = compute_gstin_checksum_char(g[:14])
    if g[14] != expected:
        return False, f"FAILED: GSTIN Checksum Invalid — Expected '{expected}', Found '{g[14]}'."
    return True, f"Mod-36 GSTIN Checksum Verified ('{g[14]}')."


def verify_verhoeff_aadhaar(aadhaar_digits: str) -> bool:
    """Validate 12-digit Aadhaar number via Verhoeff checksum."""
    digits = re.sub(r"\s+", "", aadhaar_digits)
    if not re.fullmatch(r"[2-9]\d{11}", digits):
        return False
    c = 0
    for i, ch in enumerate(reversed(digits)):
        c = _VERHOEFF_D[c][_VERHOEFF_P[i % 8][int(ch)]]
    return c == 0


def _normalize_slot(slot: str) -> str:
    s = (slot or "").strip().upper()
    if s == "INCORPORATION" or "INCORPORATION" in s or "INC-11" in s or s == "COI":
        return "INCORPORATION"
    if s == "MOA_AOA" or "MOA" in s or "AOA" in s:
        return "MOA_AOA"
    if s == "PAN" or "COMPANY PAN" in s or "PAN CARD" in s:
        return "PAN"
    if s == "GST" or "GST" in s:
        return "GST"
    if (
        s in {"BOARD_RESOLUTION", "SHARE_CERT", "BOARD_RES"}
        or "BOARD RESOLUTION" in s
        or "SHARE CERTIFICATE" in s
    ):
        return "BOARD_RESOLUTION"
    if s == "INC_3" or "INC-3" in s or "NOMINEE" in s:
        return "INC_3"
    if s == "INC_20A" or "INC-20A" in s or "COMMENCEMENT" in s:
        return "INC_20A"
    if s == "SEBI_LISTING" or "SEBI" in s:
        return "SEBI_LISTING"
    if s == "SECTION_8_LICENSE" or "SECTION 8" in s or "INC-16" in s:
        return "SECTION_8_LICENSE"
    if s == "GOVT_SANCTION" or "GAZETTE" in s or "SANCTION" in s:
        return "GOVT_SANCTION"
    if s == "LLP_AGREEMENT" or "LLP" in s:
        return "LLP_AGREEMENT"
    if s == "FSSAI" or "FSSAI" in s:
        return "FSSAI"
    if s in {"STPI_SHOPS", "STPI"} or "STPI" in s or "SHOPS & ESTABLISHMENT" in s:
        return "STPI_SHOPS"
    if s == "DPIIT" or "DPIIT" in s:
        return "DPIIT"
    if s == "DRUG_LICENSE" or "DRUG" in s or "CLINICAL" in s:
        return "DRUG_LICENSE"
    if s == "RBI_NBFC" or "NBFC" in s or "RBI" in s:
        return "RBI_NBFC"
    if s == "FACTORY_POLLUTION" or "FACTORY" in s or "POLLUTION" in s:
        return "FACTORY_POLLUTION"
    if s == "LEGAL_METROLOGY_IEC" or "METROLOGY" in s or "IEC" in s:
        return "LEGAL_METROLOGY_IEC"
    if s == "TRADE_LICENSE" or "TRADE LICENSE" in s:
        return "TRADE_LICENSE"
    if s in {"KYC", "DIRECTOR_KYC"} or "DIR-3" in s or "DIRECTOR" in s:
        return "KYC"
    if s == "PASSPORT" or "PASSPORT" in s:
        return "PASSPORT"
    if s == "OTHER" or not s:
        return "OTHER"
    return s


# ---------------------------------------------------------------------------
# Stage A: Magic Bytes & Multi-Format Ingestion
# ---------------------------------------------------------------------------


def _detect_magic_format(file_bytes: bytes, filename: str) -> Tuple[str, Optional[str]]:
    """
    Detect true binary format from magic bytes and verify consistency with file extension.
    Returns (detected_format, error_message_if_invalid).
    """
    if not file_bytes or len(file_bytes) < 10:
        return "CORRUPT", "Uploaded file is empty or too small to be a valid credential."

    ext = ""
    if "." in (filename or ""):
        ext = "." + filename.rsplit(".", 1)[-1].lower()

    header16 = file_bytes[:16]
    actual: Optional[str] = None
    if header16.startswith(b"%PDF-") or b"%PDF-" in file_bytes[:64]:
        actual = "PDF"
    elif file_bytes[:8] == b"\x89PNG\r\n\x1a\n":
        actual = "PNG"
    elif file_bytes[:3] == b"\xff\xd8\xff":
        actual = "JPEG"
    elif file_bytes[:4] == b"RIFF" and file_bytes[8:12] == b"WEBP":
        actual = "WEBP"
    else:
        if b"\x00" not in file_bytes[:2048]:
            try:
                file_bytes.decode("utf-8")
                actual = "TXT"
            except UnicodeDecodeError:
                actual = None

    if actual is None:
        return "UNKNOWN", "Unrecognized binary signature; unsupported or corrupted file."

    ext_expectations = {
        ".pdf": {"PDF"},
        ".png": {"PNG"},
        ".jpg": {"JPEG"},
        ".jpeg": {"JPEG"},
        ".webp": {"WEBP"},
        ".txt": {"TXT"},
    }
    if ext in ext_expectations and actual not in ext_expectations[ext]:
        return (
            "SPOOFED",
            f"File extension '{ext}' contradicts actual binary signature ({actual}). Possible renamed/spoofed file.",
        )

    return actual, None


MAX_OCR_IMAGE_DIMENSION = 1400
COMPACT_PREVIEW_THRESHOLD_BYTES = 800 * 1024


def _open_normalized_rgb(img_bytes: bytes) -> Tuple[Any, Tuple[int, int]]:
    """Open image bytes, flatten alpha onto white RGB, and return (rgb_img, (orig_w, orig_h))."""
    with Image.open(io.BytesIO(img_bytes)) as im:
        im.load()
        orig_size = im.size
        if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
            rgba = im.convert("RGBA")
            bg = Image.new("RGB", rgba.size, (255, 255, 255))
            bg.paste(rgba, mask=rgba.split()[3])
            rgb = bg
        else:
            rgb = im.convert("RGB")
    return rgb, orig_size


def _resize_proportionally(rgb: Any, max_dim: int = MAX_OCR_IMAGE_DIMENSION, min_upscale_width: int = 0) -> Any:
    """Resize RGB image proportionally so max(width, height) <= max_dim; optionally upscale small scans."""
    w, h = rgb.size
    if w <= 0 or h <= 0:
        return rgb
    # BICUBIC avoids LANCZOS ringing halos around crisp dark text during OCR/downscaling
    resampler = getattr(Image, "Resampling", Image).BICUBIC
    max_side = max(w, h)
    if max_side > max_dim:
        scale = float(max_dim) / float(max_side)
        new_size = (max(1, int(round(w * scale))), max(1, int(round(h * scale))))
        return rgb.resize(new_size, resampler)
    if min_upscale_width > 0 and w < min_upscale_width:
        scale = min(float(max_dim) / float(max_side), float(min_upscale_width) / float(w))
        if scale > 1.05:
            new_size = (max(w, int(round(w * scale))), max(h, int(round(h * scale))))
            return rgb.resize(new_size, resampler)
    return rgb


def _build_compact_preview_b64(img_bytes: bytes) -> Tuple[Optional[str], Optional[str]]:
    """Compress oversized (>800 KB) uploaded images to a compact <=1400px RGB JPEG for fast DB storage."""
    if Image is None or len(img_bytes) <= COMPACT_PREVIEW_THRESHOLD_BYTES:
        return None, None
    try:
        rgb, _ = _open_normalized_rgb(img_bytes)
        rgb = _resize_proportionally(rgb, max_dim=MAX_OCR_IMAGE_DIMENSION)
        out = io.BytesIO()
        rgb.save(out, format="JPEG", quality=82, optimize=True)
        return base64.b64encode(out.getvalue()).decode("ascii"), "image/jpeg"
    except Exception:
        return None, None


def _preprocess_image_for_ocr(img_bytes: bytes) -> bytes:
    """Normalize image to white-composited RGB, cap max side to 1400px, and lightly upscale tiny images."""
    if Image is None:
        return img_bytes
    try:
        rgb, _ = _open_normalized_rgb(img_bytes)
        rgb = _resize_proportionally(rgb, max_dim=MAX_OCR_IMAGE_DIMENSION, min_upscale_width=1000)
        out = io.BytesIO()
        rgb.save(out, format="PNG")
        return out.getvalue()
    except Exception:
        return img_bytes


def _clean_searchable_text(text: str) -> str:
    """Collapse newlines/extra spaces and normalize period-space abbreviations into clean uppercase text."""
    collapsed = re.sub(r"\s+", " ", (text or "")).strip().upper()
    collapsed = collapsed.replace("GOVT.", "GOVT")
    return re.sub(r"\s+", " ", collapsed).strip()


def _extract_cin_candidates(text: str) -> List[str]:
    """Extract normalized 21-char CINs handling occasional OCR whitespace between segments."""
    upper = (text or "").upper()
    hits = list(CIN_REGEX.findall(upper))
    for m in FLEXIBLE_CIN_REGEX.findall(upper):
        compact = re.sub(r"\s+", "", m)
        if CIN_REGEX.fullmatch(compact) and compact not in hits:
            hits.append(compact)
    return hits


def _count_slot_headers(slot_code: str, searchable_upper: str) -> Tuple[int, int, List[str]]:
    req = SLOT_HEADER_REQUIREMENTS.get(slot_code)
    if not req:
        return 0, 0, []
    threshold, keywords = req
    matched = [kw for kw in keywords if kw in searchable_upper]
    return len(matched), threshold, matched


def _run_ocr_on_image_bytes(img_bytes: bytes) -> str:
    engine, style = _get_ocr_engine()
    if engine is None:
        return ""
    prepared_bytes = _preprocess_image_for_ocr(img_bytes)
    try:
        res = engine(prepared_bytes)
        if style == "v3":
            txts = getattr(res, "txts", None)
            if txts:
                return "\n".join(str(t) for t in txts if t)
            return ""
        # Legacy rapidocr_onnxruntime returns (list_of_detections, elapse)
        detections = res[0] if isinstance(res, tuple) else res
        if detections:
            return "\n".join(str(row[1]) for row in detections if len(row) >= 2 and row[1])
    except Exception:
        return ""
    return ""


# ---------------------------------------------------------------------------
# Stage B: Binary Forensics (PDF Metadata + Image EXIF/PNG & ELA)
# ---------------------------------------------------------------------------


def _parse_pdf_date(raw: Optional[str]) -> Optional[datetime]:
    if not raw:
        return None
    s = str(raw).strip()
    if s.startswith("D:"):
        s = s[2:]
    m = re.match(r"^(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?", s)
    if not m:
        return None
    year = int(m.group(1))
    month = int(m.group(2) or 1)
    day = int(m.group(3) or 1)
    hour = int(m.group(4) or 0)
    minute = int(m.group(5) or 0)
    second = int(m.group(6) or 0)
    try:
        return datetime(year, month, day, hour, minute, second, tzinfo=timezone.utc)
    except ValueError:
        return None


def _analyze_image_ela_and_metadata(img_bytes: bytes) -> Tuple[str, str]:
    """Inspect EXIF/PNG metadata, minimum resolution, and Error Level Analysis (ELA)."""
    if Image is None:
        return "WARN", "Pillow unavailable; image pixel forensics skipped."

    try:
        with Image.open(io.BytesIO(img_bytes)) as raw_img:
            raw_img.load()
            width, height = raw_img.size
            if width < 200 or height < 200:
                return (
                    "FAIL",
                    f"Image resolution {width}x{height} is below minimum 200x200 readability threshold.",
                )

            # Inspect EXIF + PNG info + raw XMP bytes for editing software
            meta_blobs: List[str] = []
            try:
                exif = raw_img.getexif()
                if exif:
                    for tag_id, val in exif.items():
                        tag_name = ExifTags.TAGS.get(tag_id, str(tag_id)) if ExifTags else str(tag_id)
                        meta_blobs.append(f"{tag_name}={val}")
            except Exception:
                pass

            for k, v in (raw_img.info or {}).items():
                if isinstance(v, (str, bytes)):
                    val_str = v.decode("utf-8", errors="ignore") if isinstance(v, bytes) else v
                    meta_blobs.append(f"{k}={val_str}")

            raw_text_scan = img_bytes[:131072].decode("latin-1", errors="ignore").lower()
            meta_combined = (" ".join(meta_blobs) + " " + raw_text_scan).lower()
            for tool in TAMPER_TOOL_KEYWORDS:
                if tool in meta_combined:
                    return (
                        "FAIL",
                        f"TAMPERED_METADATA: Image metadata/XMP contains editing software marker '{tool}'.",
                    )

            # Error Level Analysis (downscale >1400px first for Render 512MB RAM safety)
            if ImageChops is not None and np is not None:
                if raw_img.mode in ("RGBA", "LA") or (raw_img.mode == "P" and "transparency" in raw_img.info):
                    rgba = raw_img.convert("RGBA")
                    rgb = Image.new("RGB", rgba.size, (255, 255, 255))
                    rgb.paste(rgba, mask=rgba.split()[3])
                else:
                    rgb = raw_img.convert("RGB")
                rgb = _resize_proportionally(rgb, max_dim=MAX_OCR_IMAGE_DIMENSION)
                recomp_buf = io.BytesIO()
                rgb.save(recomp_buf, format="JPEG", quality=90)
                recomp_buf.seek(0)
                with Image.open(recomp_buf) as recomp_img:
                    diff = ImageChops.difference(rgb, recomp_img.convert("RGB"))
                    arr = np.asarray(diff, dtype=np.float32).mean(axis=2)

                h, w = arr.shape
                grid = 12
                bh = max(8, h // grid)
                bw = max(8, w // grid)
                block_means: List[float] = []
                block_vars: List[float] = []
                for y in range(0, h - bh + 1, bh):
                    for x in range(0, w - bw + 1, bw):
                        patch = arr[y : y + bh, x : x + bw]
                        block_means.append(float(patch.mean()))
                        block_vars.append(float(patch.var()))

                if block_means:
                    global_mean = float(arr.mean())
                    max_block_mean = max(block_means)
                    med_block_mean = float(np.median(block_means))
                    max_block_var = max(block_vars)
                    p75_var = float(np.percentile(block_vars, 75))

                    # Digital e-certificates (PNG/PDF exports) often have clean white margins
                    # (med_block_mean ~ 0) and localized sharp text/seals (~2-8 diff).
                    # Only flag severe localized splice anomalies indicating pasted patches
                    # over a compressed scan rather than normal clean digital exports.
                    is_localized_spike = (
                        max_block_mean > 14.0
                        and max_block_mean > max(med_block_mean * 8.0, global_mean * 4.5, 14.0)
                        and max_block_var > max(p75_var * 12.0, 120.0)
                    )
                    if is_localized_spike:
                        return (
                            "FAIL",
                            f"ELA_PIXEL_TAMPERING_DETECTED: Severe localized ELA variance spike (peak mean {max_block_mean:.1f} vs median {med_block_mean:.1f}).",
                        )

                    return (
                        "PASS",
                        f"Image resolution {width}x{height} verified; ELA score normal (mean={global_mean:.2f}, peak={max_block_mean:.2f}) — no Photoshop/Canva/Figma EXIF/tEXt markers.",
                    )

            return (
                "PASS",
                f"Image resolution {width}x{height} verified; no Photoshop/Canva/Figma EXIF/tEXt markers.",
            )
    except Exception as exc:
        return "FAIL", f"Corrupt or unreadable image stream: {exc}"


def _analyze_pdf_forensics(file_bytes: bytes, reader: Any) -> Tuple[str, str]:
    meta = getattr(reader, "metadata", None) or {}
    meta_fields = {
        str(k).lstrip("/"): str(v)
        for k, v in meta.items()
        if v is not None
    }
    raw_head_tail = (file_bytes[:65536] + file_bytes[-65536:]).decode("latin-1", errors="ignore").lower()
    meta_text = (" ".join(f"{k}:{v}" for k, v in meta_fields.items()) + " " + raw_head_tail).lower()

    for tool in TAMPER_TOOL_KEYWORDS:
        if tool in meta_text:
            return (
                "FAIL",
                f"TAMPERED_METADATA: PDF metadata/XMP indicates modification using '{tool}'.",
            )

    now_utc = datetime.now(timezone.utc) + timedelta(days=1)
    c_dt = _parse_pdf_date(meta_fields.get("CreationDate"))
    m_dt = _parse_pdf_date(meta_fields.get("ModDate"))
    if (c_dt and c_dt > now_utc) or (m_dt and m_dt > now_utc):
        return (
            "FAIL",
            "TAMPERED_METADATA: PDF CreationDate or ModDate is set in the future.",
        )

    eof_count = file_bytes.count(b"%%EOF")
    has_digital_sig = b"/ByteRange" in file_bytes and b"/Sig" in file_bytes
    if eof_count > 1 and c_dt and m_dt and (m_dt - c_dt).total_seconds() > 300 and not has_digital_sig:
        return (
            "FAIL",
            f"TAMPERED_METADATA: PDF shows {eof_count} incremental revisions with altered ModDate and no cryptographic DSC signature.",
        )

    # Check any embedded images inside pages for EXIF/ELA tampering
    try:
        for page in reader.pages[:3]:
            for img_file in getattr(page, "images", []):
                img_status, img_detail = _analyze_image_ela_and_metadata(img_file.data)
                if img_status == "FAIL":
                    return "FAIL", f"Embedded PDF image failed forensics: {img_detail}"
    except Exception:
        pass

    producer = meta_fields.get("Producer") or meta_fields.get("Creator") or "Standard PDF Generator"
    return (
        "PASS",
        f"PDF metadata clean ({producer}, revisions={max(1, eof_count)}) — no tampering tool signatures.",
    )


# ---------------------------------------------------------------------------
# Stage C: Weighted Statutory Classification & Slot-Mismatch Guard
# ---------------------------------------------------------------------------


def _classify_document(text: str) -> Tuple[str, int, Dict[str, int]]:
    searchable = _clean_searchable_text(text)
    lower = searchable.lower()
    scores: Dict[str, int] = {}

    rules: Dict[str, List[Tuple[str, int]]] = {
        "INCORPORATION": [
            ("certificate of incorporation", 10),
            ("registrar of companies", 7),
            ("central registration centre", 7),
            ("form inc-11", 8),
            ("ministry of corporate affairs", 5),
            ("companies act", 4),
            ("date of incorporation", 5),
        ],
        "MOA_AOA": [
            ("memorandum of association", 10),
            ("articles of association", 10),
            ("companies act", 4),
            ("main objects", 6),
            ("authorized share capital", 6),
            ("liability of members", 6),
            ("e-moa", 7),
            ("e-aoa", 7),
            ("inc-33", 6),
            ("inc-34", 6),
        ],
        "PAN": [
            ("permanent account number", 12),
            ("income tax department", 9),
            ("govt of india", 6),
            ("government of india", 6),
            ("e-pan", 8),
            ("pan card", 7),
        ],
        "GST": [
            ("form gst reg-06", 14),
            ("gst reg-06", 12),
            ("reg-06", 10),
            ("goods and services tax", 11),
            ("registration certificate", 6),
            ("gstin", 8),
            ("gstn", 7),
            ("legal name", 5),
            ("trade name", 5),
            ("principal place of business", 7),
            ("date of liability", 6),
            ("constitution of business", 6),
        ],
        "BOARD_RESOLUTION": [
            ("board resolution", 12),
            ("share certificate", 12),
            ("certified true copy", 7),
            ("equity shares", 7),
            ("distinctive numbers", 7),
            ("folio no", 7),
            ("folio number", 7),
            ("authorized signatory", 5),
            ("quorum", 6),
            ("sh-1", 9),
        ],
        "INC_3": [
            ("form inc-3", 14),
            ("nominee consent", 12),
            ("consent of nominee", 10),
            ("one person company", 5),
        ],
        "INC_20A": [
            ("form inc-20a", 14),
            ("commencement of business", 12),
        ],
        "SEBI_LISTING": [
            ("listing agreement", 12),
            ("sebi", 8),
            ("lodr", 8),
        ],
        "SECTION_8_LICENSE": [
            ("form inc-16", 14),
            ("section 8 license", 12),
            ("12a", 6),
            ("80g", 6),
        ],
        "FSSAI": [
            ("food safety and standards authority of india", 14),
            ("standards authority of india", 10),
            ("food safety", 8),
            ("fssai", 11),
            ("form c", 7),
            ("state license", 7),
            ("central license", 7),
            ("designated officer", 7),
            ("kind of business", 7),
            ("valid upto", 4),
        ],
        "STPI_SHOPS": [
            ("software technology parks of india", 14),
            ("stpi", 11),
            ("shops and establishments", 12),
            ("shops & establishment", 12),
            ("department of labour", 8),
        ],
        "DPIIT": [
            ("dpiit", 14),
            ("startup india", 12),
            ("department for promotion of industry", 10),
        ],
        "DRUG_LICENSE": [
            ("drug license", 12),
            ("cdsco", 10),
            ("clinical establishment", 10),
        ],
        "RBI_NBFC": [
            ("reserve bank of india", 9),
            ("non-banking financial", 10),
            ("nbfc", 10),
            ("payment aggregator", 10),
        ],
        "FACTORY_POLLUTION": [
            ("factory license", 12),
            ("pollution control", 12),
            ("consent to establish", 8),
            ("consent to operate", 8),
        ],
        "LEGAL_METROLOGY_IEC": [
            ("import export code", 12),
            ("legal metrology", 12),
            ("dgft", 8),
        ],
        "TRADE_LICENSE": [
            ("trade license", 12),
            ("municipal", 6),
        ],
        "KYC": [
            ("director identification number", 12),
            ("dir-3 kyc", 12),
            ("director kyc", 12),
            ("aadhaar", 8),
            ("personal pan", 7),
        ],
    }

    for slot, keywords in rules.items():
        score = 0
        for kw, weight in keywords:
            if kw in lower:
                score += weight
        if score > 0:
            scores[slot] = score

    # Strong pattern boosts (avoid false positives when GST/FSSAI docs cite CIN/PAN as secondary info)
    if GSTIN_REGEX.search(searchable):
        scores["GST"] = scores.get("GST", 0) + 10
    if FSSAI_REGEX.search(searchable):
        scores["FSSAI"] = scores.get("FSSAI", 0) + 8
    if STPI_REG_REGEX.search(searchable):
        scores["STPI_SHOPS"] = scores.get("STPI_SHOPS", 0) + 6
    if PAN_REGEX.search(searchable) and not GSTIN_REGEX.search(searchable):
        scores["PAN"] = scores.get("PAN", 0) + 5
    if _extract_cin_candidates(searchable) and "certificate of incorporation" in lower:
        scores["INCORPORATION"] = scores.get("INCORPORATION", 0) + 6

    if not scores:
        return "UNKNOWN", 0, {}

    best_slot = max(scores, key=lambda k: scores[k])
    return best_slot, scores[best_slot], scores


# ---------------------------------------------------------------------------
# Stage D & E Helpers: Extraction, Normalization, Fuzzy Match & Dates
# ---------------------------------------------------------------------------

_CORP_SUFFIX_RE = re.compile(
    r"\b(private\s+limited|pvt\.?\s*ltd\.?|limited|ltd\.?|llp|\(opc\)|opc|inc\.?|corp\.?|co\.?)\b",
    re.IGNORECASE,
)


def _normalize_company_name(name: str) -> str:
    cleaned = _CORP_SUFFIX_RE.sub(" ", name or "")
    cleaned = re.sub(r"[^a-zA-Z0-9\s]", " ", cleaned.lower())
    return " ".join(cleaned.split())


def _company_name_similarity(a: str, b: str) -> float:
    na = _normalize_company_name(a)
    nb = _normalize_company_name(b)
    if not na or not nb:
        return 0.0
    seq_ratio = difflib.SequenceMatcher(None, na, nb).ratio()
    ta = set(na.split())
    tb = set(nb.split())
    jaccard = len(ta & tb) / max(1, len(ta | tb))
    containment = (len(ta & tb) / min(len(ta), len(tb))) if (ta and tb) else 0.0
    return max(seq_ratio, 0.5 * seq_ratio + 0.5 * jaccard, containment * 0.9 if len(ta & tb) >= 2 else 0.0)


def _extract_entity_candidates(text: str) -> List[str]:
    candidates: List[str] = []
    label_re = re.compile(
        r"(?:company\s*name|legal\s*name(?:\s*of\s*business)?|name\s*of\s*(?:company|entity|fbo|establishment|director)|fbo\s*name|establishment\s*name|entity\s*name|issued\s*to|certified\s*that|this\s*is\s*to\s*certify\s*that)\s*[:\-]?\s*([^\n\r]{3,90})",
        re.IGNORECASE,
    )
    for m in label_re.finditer(text):
        val = re.split(r"\s{2,}|\s+(?:CIN|PAN|GSTIN|FSSAI|Date|Address|State|Valid)\b", m.group(1), flags=re.I)[0].strip(" .,-:")
        if len(val) >= 3:
            candidates.append(val)

    # Also capture standalone lines ending with corporate suffixes (e.g., "GreenFood Biotech Private Limited")
    corp_line_re = re.compile(
        r"^([A-Za-z0-9 &().,'-]{3,80}\b(?:Private Limited|Pvt\.?\s*Ltd\.?|Limited|LLP))\s*$",
        re.IGNORECASE | re.MULTILINE,
    )
    for m in corp_line_re.finditer(text):
        val = m.group(1).strip()
        if val not in candidates:
            candidates.append(val)

    return candidates


def _parse_flexible_date(raw: str) -> Optional[date]:
    s = raw.strip()
    for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%d-%m-%Y", "%d/%m/%Y", "%d-%b-%Y", "%d %b %Y", "%d %B %Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def _extract_dates(text: str) -> Tuple[Optional[date], Optional[date]]:
    date_token = r"(\d{4}[-/]\d{2}[-/]\d{2}|\d{2}[-/]\d{2}[-/]\d{4}|\d{1,2}[-\s][A-Za-z]{3,9}[-\s]\d{4})"
    exp_re = re.compile(
        rf"(?:valid\s*upto|valid\s*until|valid\s*till|expiry\s*date|exp\.?\s*date|date\s*of\s*expiry|renewal\s*date)\s*[:\-]?\s*{date_token}",
        re.IGNORECASE,
    )
    iss_re = re.compile(
        rf"(?:date\s*of\s*issue|issued\s*on|issue\s*date|date\s*of\s*incorporation|incorporation\s*date|date\s*of\s*liability|resolution\s*date)\s*[:\-]?\s*{date_token}",
        re.IGNORECASE,
    )
    expiry_dt: Optional[date] = None
    issue_dt: Optional[date] = None

    m_exp = exp_re.search(text)
    if m_exp:
        expiry_dt = _parse_flexible_date(m_exp.group(1))
    m_iss = iss_re.search(text)
    if m_iss:
        issue_dt = _parse_flexible_date(m_iss.group(1))

    return issue_dt, expiry_dt


def _first_alpha_char(name: str) -> str:
    for ch in name or "":
        if ch.isalpha():
            return ch.upper()
    return ""


# ---------------------------------------------------------------------------
# Main 6-Stage Pipeline
# ---------------------------------------------------------------------------


def analyze_document(
    file_bytes: bytes,
    filename: str,
    target_slot: str,
    company_name: str,
    registered_cin: str,
    existing_pan: Optional[str] = None,
    existing_gstin: Optional[str] = None,
) -> Dict[str, Any]:
    try:
        return _run_analyze_document_pipeline(
            file_bytes=file_bytes,
            filename=filename,
            target_slot=target_slot,
            company_name=company_name,
            registered_cin=registered_cin,
            existing_pan=existing_pan,
            existing_gstin=existing_gstin,
        )
    finally:
        gc.collect()


def _run_analyze_document_pipeline(
    file_bytes: bytes,
    filename: str,
    target_slot: str,
    company_name: str,
    registered_cin: str,
    existing_pan: Optional[str] = None,
    existing_gstin: Optional[str] = None,
) -> Dict[str, Any]:
    """Execute 6-stage deterministic forensic & statutory authenticity analysis."""
    t0 = time.perf_counter()

    slot_code = _normalize_slot(target_slot)
    expected_label = SLOT_LABELS.get(slot_code, target_slot)
    reg_cin = (registered_cin or "").strip().upper()
    cin_state = reg_cin[6:8] if CIN_REGEX.fullmatch(reg_cin) else ""
    expected_tin = CIN_STATE_TO_TIN.get(cin_state, "")
    current_year = datetime.now(timezone.utc).year
    today = datetime.now(timezone.utc).date()

    sha256_hash = hashlib.sha256(file_bytes or b"").hexdigest()
    forensic_checks: List[Dict[str, str]] = []
    failure_reasons: List[str] = []
    extracted_fields: Dict[str, Any] = {}

    # ------------------------------------------------------------------
    # Stage A: Magic Bytes & Ingestion
    # ------------------------------------------------------------------
    fmt, magic_err = _detect_magic_format(file_bytes, filename)
    extracted_text = ""
    pdf_reader: Any = None

    if magic_err:
        forensic_checks.append(
            {
                "id": "magic_bytes",
                "category": "FORENSIC",
                "label": "File Integrity & Magic Bytes",
                "status": "FAIL",
                "detail": magic_err,
            }
        )
        failure_reasons.append(magic_err)
    else:
        if fmt == "PDF":
            if PdfReader is None:
                forensic_checks.append(
                    {
                        "id": "magic_bytes",
                        "category": "FORENSIC",
                        "label": "File Integrity & Magic Bytes",
                        "status": "FAIL",
                        "detail": "pypdf unavailable to inspect PDF container.",
                    }
                )
                failure_reasons.append("PDF parser unavailable.")
            else:
                try:
                    pdf_reader = PdfReader(io.BytesIO(file_bytes))
                    text_parts = [(p.extract_text() or "") for p in pdf_reader.pages]
                    extracted_text = "\n".join(text_parts).strip()

                    # Fallback to RapidOCR on embedded images for image-only scanned PDFs
                    if len(extracted_text) < 25:
                        ocr_chunks: List[str] = []
                        for page in pdf_reader.pages[:3]:
                            for img_obj in getattr(page, "images", []):
                                chunk = _run_ocr_on_image_bytes(img_obj.data)
                                if chunk:
                                    ocr_chunks.append(chunk)
                        if ocr_chunks:
                            extracted_text = "\n".join(ocr_chunks).strip()

                    forensic_checks.append(
                        {
                            "id": "magic_bytes",
                            "category": "FORENSIC",
                            "label": "File Integrity & Magic Bytes",
                            "status": "PASS",
                            "detail": f"Valid PDF header (%PDF-) with {len(pdf_reader.pages)} page(s); SHA-256 computed.",
                        }
                    )
                except Exception as exc:
                    msg = f"Corrupt or unreadable PDF container: {exc}"
                    forensic_checks.append(
                        {
                            "id": "magic_bytes",
                            "category": "FORENSIC",
                            "label": "File Integrity & Magic Bytes",
                            "status": "FAIL",
                            "detail": msg,
                        }
                    )
                    failure_reasons.append(msg)
        elif fmt in {"PNG", "JPEG", "WEBP"}:
            extracted_text = _run_ocr_on_image_bytes(file_bytes).strip()
            forensic_checks.append(
                {
                    "id": "magic_bytes",
                    "category": "FORENSIC",
                    "label": "File Integrity & Magic Bytes",
                    "status": "PASS",
                    "detail": f"Valid {fmt} binary header verified; local OCR extracted {len(extracted_text)} chars.",
                }
            )
        else:  # TXT
            extracted_text = file_bytes.decode("utf-8", errors="replace").strip()
            forensic_checks.append(
                {
                    "id": "magic_bytes",
                    "category": "FORENSIC",
                    "label": "File Integrity & Magic Bytes",
                    "status": "PASS",
                    "detail": f"Valid UTF-8 plain-text credential ({len(extracted_text)} chars).",
                }
            )

    # ------------------------------------------------------------------
    # Stage B: Binary Forensics (PDF Metadata / Image EXIF & ELA)
    # ------------------------------------------------------------------
    if magic_err:
        forensic_checks.append(
            {
                "id": "metadata_ela",
                "category": "FORENSIC",
                "label": "PDF/Image Tamper & Metadata Scan",
                "status": "FAIL",
                "detail": "Skipped forensic metadata scan due to invalid/spoofed file header.",
            }
        )
    elif fmt == "TXT":
        forensic_checks.append(
            {
                "id": "metadata_ela",
                "category": "FORENSIC",
                "label": "PDF/Image Tamper & Metadata Scan",
                "status": "WARN",
                "detail": "Plain-text credential — binary PDF/Image metadata forensics bypassed.",
            }
        )
    elif fmt == "PDF" and pdf_reader is not None:
        b_status, b_detail = _analyze_pdf_forensics(file_bytes, pdf_reader)
        forensic_checks.append(
            {
                "id": "metadata_ela",
                "category": "FORENSIC",
                "label": "PDF/Image Tamper & Metadata Scan",
                "status": b_status,
                "detail": b_detail,
            }
        )
        if b_status == "FAIL":
            failure_reasons.append(b_detail)
    elif fmt in {"PNG", "JPEG", "WEBP"}:
        b_status, b_detail = _analyze_image_ela_and_metadata(file_bytes)
        forensic_checks.append(
            {
                "id": "metadata_ela",
                "category": "FORENSIC",
                "label": "PDF/Image Tamper & Metadata Scan",
                "status": b_status,
                "detail": b_detail,
            }
        )
        if b_status == "FAIL":
            failure_reasons.append(b_detail)
    else:
        forensic_checks.append(
            {
                "id": "metadata_ela",
                "category": "FORENSIC",
                "label": "PDF/Image Tamper & Metadata Scan",
                "status": "FAIL",
                "detail": "Unable to inspect file metadata.",
            }
        )
        failure_reasons.append("Unable to inspect file metadata.")

    # ------------------------------------------------------------------
    # Stage C: Document Classification, Header Threshold & Mismatch Guard
    # ------------------------------------------------------------------
    searchable_upper = _clean_searchable_text(extracted_text)
    detected_slot, detected_score, _ = _classify_document(searchable_upper)
    detected_label = SLOT_LABELS.get(detected_slot, "Unrecognized Document")
    header_hits, min_headers, matched_headers = _count_slot_headers(slot_code, searchable_upper)
    junk_hits = [jk for jk in JUNK_NEGATIVE_KEYWORDS if jk in searchable_upper]

    if len(searchable_upper) < 20:
        msg = "AUTO_REJECTED: Unreadable or non-document image (< 20 chars extracted)."
        forensic_checks.append(
            {
                "id": "slot_match",
                "category": "CLASSIFICATION",
                "label": "Document Type & Slot Match",
                "status": "FAIL",
                "detail": msg,
            }
        )
        failure_reasons.append(msg)
    elif slot_code == "OTHER":
        forensic_checks.append(
            {
                "id": "slot_match",
                "category": "CLASSIFICATION",
                "label": "Document Type & Slot Match",
                "status": "PASS",
                "detail": f"Supporting document classified as '{detected_label}'.",
            }
        )
    elif junk_hits and (min_headers == 0 or header_hits < min_headers):
        msg = (
            f"Document type mismatch: Uploaded file does not match required {expected_label} format "
            f"(missing statutory headers/IDs; detected non-compliance term '{junk_hits[0]}')."
        )
        forensic_checks.append(
            {
                "id": "slot_match",
                "category": "CLASSIFICATION",
                "label": "Document Type & Slot Match",
                "status": "FAIL",
                "detail": msg,
            }
        )
        failure_reasons.append(msg)
    elif detected_slot == "UNKNOWN" or (min_headers > 0 and header_hits < min_headers and not (slot_code == "KYC" and detected_slot == "PAN")):
        msg = (
            f"Document type mismatch: Uploaded file does not match required {expected_label} format "
            f"(missing statutory headers/IDs — matched {header_hits}/{max(1, min_headers)})."
        )
        forensic_checks.append(
            {
                "id": "slot_match",
                "category": "CLASSIFICATION",
                "label": "Document Type & Slot Match",
                "status": "FAIL",
                "detail": msg,
            }
        )
        failure_reasons.append(msg)
    elif detected_slot != slot_code:
        # For KYC, allow Personal PAN/Passport if director context is evident
        kyc_pan_ok = slot_code == "KYC" and detected_slot == "PAN" and (
            "DIRECTOR" in searchable_upper or "DIN" in searchable_upper
        )
        if kyc_pan_ok:
            forensic_checks.append(
                {
                    "id": "slot_match",
                    "category": "CLASSIFICATION",
                    "label": "Document Type & Slot Match",
                    "status": "PASS",
                    "detail": "Director KYC personal identity credential aligned with KYC slot.",
                }
            )
        else:
            msg = (
                f"Document type mismatch: Uploaded file does not match required {expected_label} format "
                f"(detected '{detected_label}' instead of '{expected_label}'; score={detected_score})."
            )
            forensic_checks.append(
                {
                    "id": "slot_match",
                    "category": "CLASSIFICATION",
                    "label": "Document Type & Slot Match",
                    "status": "FAIL",
                    "detail": msg,
                }
            )
            failure_reasons.append(msg)
    else:
        forensic_checks.append(
            {
                "id": "slot_match",
                "category": "CLASSIFICATION",
                "label": "Document Type & Slot Match",
                "status": "PASS",
                "detail": (
                    f"Matched {header_hits}/{max(1, min_headers)} statutory headers "
                    f"({', '.join(matched_headers[:3])}) for {expected_label}."
                    if matched_headers
                    else f"Document classified as {expected_label} matching target slot."
                ),
            }
        )

    # ------------------------------------------------------------------
    # Stage D: Mathematical Statutory ID & Checksum Verification
    # ------------------------------------------------------------------
    upper_text = searchable_upper
    cin_matches = _extract_cin_candidates(upper_text)
    pan_matches = PAN_REGEX.findall(upper_text)
    gstin_matches = GSTIN_REGEX.findall(upper_text)
    fssai_matches = FSSAI_REGEX.findall(upper_text)
    din_matches = DIN_REGEX.findall(upper_text)
    stpi_matches = STPI_REG_REGEX.findall(upper_text)
    aadhaar_matches = AADHAAR_REGEX.findall(upper_text)

    if cin_matches:
        extracted_fields["cin"] = cin_matches[0]
        extracted_fields["stateCode"] = cin_matches[0][6:8]
    if pan_matches:
        extracted_fields["pan"] = pan_matches[0]
    if gstin_matches:
        extracted_fields["gstin"] = gstin_matches[0]
        extracted_fields["stateCode"] = gstin_matches[0][:2]
        extracted_fields["pan"] = gstin_matches[0][2:12]
    if fssai_matches:
        extracted_fields["fssai"] = fssai_matches[0]
        extracted_fields["stateCode"] = fssai_matches[0][1:3]

    id_status = "PASS"
    id_details: List[str] = []

    def _fail_id(reason: str) -> None:
        nonlocal id_status
        id_status = "FAIL"
        id_details.append(reason)
        failure_reasons.append(reason)

    # Validate CIN wherever required (INCORPORATION/INC_3/INC_20A) or present on MOA_AOA/BOARD_RESOLUTION
    if slot_code in {"INCORPORATION", "MOA_AOA", "BOARD_RESOLUTION", "INC_3", "INC_20A"}:
        if not cin_matches:
            if slot_code == "INCORPORATION" and LLPIN_REGEX.search(upper_text):
                llpin = LLPIN_REGEX.search(upper_text).group(1)  # type: ignore[union-attr]
                extracted_fields["documentNumber"] = llpin
                id_details.append(f"7-character MCA LLPIN '{llpin}' verified.")
            elif slot_code in {"MOA_AOA", "BOARD_RESOLUTION"}:
                ref_m = re.search(r"\b(?:FOLIO\s*(?:NO\.?|NUMBER)?\s*[:#-]?\s*([A-Z0-9/-]{2,20})|SH-?1)\b", upper_text)
                if ref_m and ref_m.group(1):
                    extracted_fields["documentNumber"] = ref_m.group(1)
                id_details.append(f"Statutory {expected_label} headers validated.")
            else:
                _fail_id(f"Missing valid 21-character Indian CIN for {expected_label}.")
        else:
            c_val = cin_matches[0]
            extracted_fields["documentNumber"] = c_val
            c_state = c_val[6:8]
            c_year = int(c_val[8:12])
            c_ent = c_val[12:15]
            if c_state not in CIN_STATE_TO_TIN:
                _fail_id(f"Invalid Indian state code '{c_state}' inside CIN '{c_val}'.")
            elif not (1900 <= c_year <= current_year):
                _fail_id(f"Unrealistic incorporation year {c_year} inside CIN '{c_val}'.")
            elif c_ent not in VALID_CIN_ENTITY_CODES:
                _fail_id(f"Invalid MCA entity code '{c_ent}' inside CIN '{c_val}'.")
            else:
                id_details.append(
                    f"21-char CIN '{c_val}' valid (State={c_state}, Year={c_year}, Entity={c_ent})."
                )
            if slot_code == "INC_3" and "INC-3" not in upper_text and "INC3" not in upper_text:
                _fail_id("Missing Form INC-3 nominee consent reference.")
            if slot_code == "INC_20A" and "INC-20A" not in upper_text and "INC20A" not in upper_text:
                _fail_id("Missing Form INC-20A commencement declaration reference.")

    elif slot_code == "PAN":
        if not pan_matches:
            _fail_id("Missing valid 10-character PAN (format AAAAA9999A).")
        else:
            p_val = pan_matches[0]
            extracted_fields["documentNumber"] = p_val
            extracted_fields["pan"] = p_val
            fourth = p_val[3]
            fifth = p_val[4]
            name_initial = _first_alpha_char(company_name)
            if fourth == "P":
                _fail_id(
                    f"PERSONAL_PAN_NOT_COMPANY_PAN: Uploaded PAN '{p_val}' has 4th char 'P' (Individual), not 'C' (Company) or 'F' (Firm/LLP)."
                )
            elif fourth not in {"C", "F"}:
                _fail_id(
                    f"Invalid Company PAN entity category '{fourth}' in '{p_val}' (expected 'C' or 'F')."
                )
            elif name_initial and fifth != name_initial:
                _fail_id(
                    f"PAN 5th character '{fifth}' in '{p_val}' does not match company initial '{name_initial}'."
                )
            else:
                id_details.append(
                    f"Company PAN '{p_val}' verified (4th char '{fourth}', 5th char '{fifth}' matches '{company_name}')."
                )

    elif slot_code == "GST":
        if not gstin_matches:
            _fail_id("Missing valid 15-character GSTIN pattern (format 36AAAAA0000A1Z5).")
        else:
            g_val = gstin_matches[0]
            extracted_fields["documentNumber"] = g_val
            extracted_fields["gstin"] = g_val
            ok_cs, msg_cs = verify_gstin_checksum(g_val)
            if not ok_cs:
                _fail_id(msg_cs)
            else:
                id_details.append(msg_cs)

            tin = g_val[:2]
            if tin not in VALID_TIN_CODES:
                _fail_id(f"Invalid GSTIN state TIN '{tin}'.")
            elif expected_tin and tin != expected_tin:
                _fail_id(
                    f"GSTIN_STATE_MISMATCH: GSTIN state code '{tin}' does not match CIN state '{cin_state}' (expected '{expected_tin}')."
                )
            elif expected_tin:
                id_details.append(f"State code '{tin}' matches {cin_state}.")

            emb_pan = g_val[2:12]
            if emb_pan[3] not in {"C", "F"}:
                _fail_id(
                    f"Embedded PAN '{emb_pan}' inside GSTIN has 4th char '{emb_pan[3]}' (expected 'C'/'F')."
                )
            name_initial = _first_alpha_char(company_name)
            if name_initial and emb_pan[4] != name_initial:
                _fail_id(
                    f"Embedded PAN 5th char '{emb_pan[4]}' inside GSTIN does not match company initial '{name_initial}'."
                )
            if existing_pan and emb_pan != existing_pan.strip().upper():
                _fail_id(
                    f"PAN_GSTIN_MISMATCH: GSTIN embedded PAN '{emb_pan}' does not match registered Company PAN '{existing_pan.strip().upper()}'."
                )

    elif slot_code == "FSSAI":
        if not fssai_matches:
            _fail_id("Missing valid 14-digit FSSAI License/Registration number.")
        else:
            f_val = fssai_matches[0]
            extracted_fields["documentNumber"] = f_val
            extracted_fields["fssai"] = f_val
            f_tin = f_val[1:3]
            f_year = int(f_val[3:5])
            max_yr_2d = current_year % 100
            if f_tin not in VALID_TIN_CODES:
                _fail_id(f"Invalid state code '{f_tin}' in FSSAI number '{f_val}'.")
            elif expected_tin and f_tin != expected_tin:
                _fail_id(
                    f"FSSAI state code '{f_tin}' in '{f_val}' does not match CIN state '{cin_state}' (expected '{expected_tin}')."
                )
            elif not (11 <= f_year <= max_yr_2d):
                _fail_id(
                    f"Implausible registration year '{f_year:02d}' in FSSAI number '{f_val}' (expected 11–{max_yr_2d:02d})."
                )
            else:
                id_details.append(
                    f"14-digit FSSAI '{f_val}' verified (Type={f_val[0]}, State TIN={f_tin}, Year=20{f_year:02d})."
                )

    elif slot_code == "STPI_SHOPS":
        if not stpi_matches:
            _fail_id(
                "Missing structured STPI or Shops & Establishment registration ID (e.g., STPI/HYD/... or SEA/TS/...)."
            )
        else:
            reg_id = stpi_matches[0]
            extracted_fields["documentNumber"] = reg_id
            id_details.append(f"STPI / Shops & Establishment ID '{reg_id}' verified.")
            if cin_state and cin_state in STATE_JURISDICTION_HINTS:
                expected_hints = STATE_JURISDICTION_HINTS[cin_state]
                conflicting_states = [
                    st for st, hints in STATE_JURISDICTION_HINTS.items()
                    if st != cin_state and st != ("TG" if cin_state == "TS" else "TS" if cin_state == "TG" else "")
                    and any(re.search(rf"\b{re.escape(h)}\b", upper_text) for h in hints)
                ]
                has_expected = any(re.search(rf"\b{re.escape(h)}\b", upper_text) for h in expected_hints)
                if conflicting_states and not has_expected:
                    _fail_id(
                        f"Issuing jurisdiction mismatch: detected {conflicting_states[0]} markers instead of CIN state {cin_state}."
                    )

    elif slot_code == "KYC":
        valid_kyc_items: List[str] = []
        if din_matches:
            extracted_fields["documentNumber"] = din_matches[0]
            extracted_fields["din"] = din_matches[0]
            valid_kyc_items.append(f"8-digit DIN '{din_matches[0]}'")
        if pan_matches:
            p_val = pan_matches[0]
            extracted_fields.setdefault("documentNumber", p_val)
            extracted_fields["pan"] = p_val
            if p_val[3] != "P":
                _fail_id(f"Director KYC personal PAN '{p_val}' must have 4th char 'P' (got '{p_val[3]}').")
            else:
                valid_kyc_items.append(f"Personal PAN '{p_val}'")
        if aadhaar_matches:
            raw_aadhaar = aadhaar_matches[0]
            if not verify_verhoeff_aadhaar(raw_aadhaar):
                _fail_id("Unmasked 12-digit Aadhaar number failed Verhoeff checksum.")
            else:
                if id_status == "PASS":
                    id_status = "WARN"
                id_details.append("WARN: Unmasked 12-digit Aadhaar detected (Verhoeff valid; mask PII recommended).")
        if not valid_kyc_items and not aadhaar_matches:
            _fail_id("Missing valid 8-digit DIN, Personal PAN, or Aadhaar identifier for Director KYC.")
        elif valid_kyc_items and id_status == "PASS":
            id_details.append("Verified " + " & ".join(valid_kyc_items) + ".")

    else:
        # Remaining supporting slots (RBI_NBFC, DRUG_LICENSE, etc.)
        any_ref = stpi_matches or cin_matches or pan_matches or gstin_matches or fssai_matches
        if any_ref:
            extracted_fields["documentNumber"] = any_ref[0]
            id_details.append(f"Reference identifier '{any_ref[0]}' validated.")
        else:
            ref_m = re.search(r"\b([A-Z]{2,8}[/-][A-Z0-9/-]{3,20})\b", upper_text)
            if ref_m:
                extracted_fields["documentNumber"] = ref_m.group(1)
                id_details.append(f"Reference number '{ref_m.group(1)}' validated.")
            elif slot_code != "OTHER":
                _fail_id(f"Missing statutory registration/reference identifier for {expected_label}.")
            else:
                id_details.append("Supporting document structure accepted.")

    forensic_checks.append(
        {
            "id": "id_checksum",
            "category": "STATUTORY",
            "label": "Statutory Pattern & Mathematical Checksum",
            "status": id_status,
            "detail": " ".join(id_details) if id_details else "Statutory patterns verified.",
        }
    )

    # ------------------------------------------------------------------
    # Stage E1: Cross-Document Identity Binding (CIN + Company Name + PAN/GSTIN)
    # ------------------------------------------------------------------
    entity_candidates = _extract_entity_candidates(extracted_text)
    best_name = ""
    best_sim = 0.0
    for cand in entity_candidates:
        sim = _company_name_similarity(cand, company_name)
        if sim > best_sim:
            best_sim = sim
            best_name = cand

    # Resilient normalized token-overlap check across collapsed OCR lines
    # (handles multi-line names like "DECCAN HARVEST FOODS\nPRIVATE LIMITED")
    core_company = _normalize_company_name(company_name)
    core_tokens = [t for t in core_company.split() if len(t) >= 2]
    searchable_norm = _normalize_company_name(searchable_upper)
    searchable_tokens = set(searchable_norm.split())
    token_overlap = (
        sum(1 for t in core_tokens if t in searchable_tokens) / len(core_tokens)
        if core_tokens
        else 0.0
    )

    if token_overlap > best_sim:
        best_sim = token_overlap
        if not best_name:
            best_name = company_name
    elif not best_name and core_company and core_company in searchable_norm:
        best_name = company_name
        best_sim = 1.0

    if best_name:
        extracted_fields["companyName"] = best_name

    identity_issues: List[str] = []
    # CIN exact match if any CIN appeared in the document
    if cin_matches and reg_cin and CIN_REGEX.fullmatch(reg_cin):
        if reg_cin not in cin_matches:
            identity_issues.append(
                f"CIN mismatch: document contains '{cin_matches[0]}', expected '{reg_cin}'."
            )

    # Cross-check PAN against existing GSTIN (when uploading PAN after GST)
    if slot_code == "PAN" and pan_matches and existing_gstin and len(existing_gstin.strip()) == 15:
        gst_emb_pan = existing_gstin.strip().upper()[2:12]
        if pan_matches[0] != gst_emb_pan:
            identity_issues.append(
                f"PAN_GSTIN_MISMATCH: Uploaded PAN '{pan_matches[0]}' differs from embedded PAN '{gst_emb_pan}' in existing GSTIN."
            )

    # Company Name token overlap >= 0.70 (bypassed for personal Director KYC IDs if DIN/Director matches)
    if slot_code != "KYC":
        if best_sim < 0.70:
            identity_issues.append(
                f"Company name mismatch: extracted '{best_name or 'NONE'}' vs registered '{company_name}' (overlap {best_sim:.2f} < 0.70)."
            )

    if identity_issues:
        detail = " ".join(identity_issues)
        forensic_checks.append(
            {
                "id": "identity_binding",
                "category": "CROSS_CHECK",
                "label": "CIN, State & Company Identity Match",
                "status": "FAIL",
                "detail": detail,
            }
        )
        failure_reasons.append(detail)
    else:
        forensic_checks.append(
            {
                "id": "identity_binding",
                "category": "CROSS_CHECK",
                "label": "CIN, State & Company Identity Match",
                "status": "PASS",
                "detail": (
                    f"Entity '{best_name or company_name}' matched '{company_name}' (similarity {best_sim:.2f})"
                    + (f" and CIN '{reg_cin}' verified." if cin_matches else ".")
                ),
            }
        )

    # ------------------------------------------------------------------
    # Stage E2: Expiry & Issue Date Validation
    # ------------------------------------------------------------------
    issue_dt, expiry_dt = _extract_dates(extracted_text)
    if issue_dt:
        extracted_fields["issueDate"] = issue_dt.isoformat()
    if expiry_dt:
        extracted_fields["expiryDate"] = expiry_dt.isoformat()

    if expiry_dt and expiry_dt < today:
        msg = f"DOCUMENT_EXPIRED: Credential expired on {expiry_dt.isoformat()}."
        forensic_checks.append(
            {
                "id": "validity_dates",
                "category": "VALIDITY",
                "label": "Expiry & Issue Date Verification",
                "status": "FAIL",
                "detail": msg,
            }
        )
        failure_reasons.append(msg)
    elif issue_dt and issue_dt > today:
        msg = f"FUTURE_DATED_FORGERY: Issue date {issue_dt.isoformat()} is in the future."
        forensic_checks.append(
            {
                "id": "validity_dates",
                "category": "VALIDITY",
                "label": "Expiry & Issue Date Verification",
                "status": "FAIL",
                "detail": msg,
            }
        )
        failure_reasons.append(msg)
    elif issue_dt and expiry_dt and expiry_dt <= issue_dt:
        msg = f"Invalid validity period: expiry {expiry_dt.isoformat()} precedes issue {issue_dt.isoformat()}."
        forensic_checks.append(
            {
                "id": "validity_dates",
                "category": "VALIDITY",
                "label": "Expiry & Issue Date Verification",
                "status": "FAIL",
                "detail": msg,
            }
        )
        failure_reasons.append(msg)
    else:
        date_summary = []
        if issue_dt:
            date_summary.append(f"Issued {issue_dt.isoformat()}")
        if expiry_dt:
            date_summary.append(f"Valid until {expiry_dt.isoformat()}")
        forensic_checks.append(
            {
                "id": "validity_dates",
                "category": "VALIDITY",
                "label": "Expiry & Issue Date Verification",
                "status": "PASS",
                "detail": ", ".join(date_summary) if date_summary else "No expired or future-dated anomalies detected.",
            }
        )

    # ------------------------------------------------------------------
    # Stage F: Structured Forensic Verdict (No Numeric Compliance Score)
    # ------------------------------------------------------------------
    has_fail = any(chk["status"] == "FAIL" for chk in forensic_checks)
    verdict = "FAKE_OR_TAMPERED" if has_fail else "AUTHENTIC"
    recommended_status = "AUTO_REJECTED" if has_fail else "PENDING_ADMIN_REVIEW"
    latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    compact_b64, compact_mime = (
        _build_compact_preview_b64(file_bytes)
        if fmt in {"PNG", "JPEG", "WEBP"}
        else (None, None)
    )

    result: Dict[str, Any] = {
        "verdict": verdict,
        "recommendedStatus": recommended_status,
        "detectedDocType": detected_label,
        "detectedSlotCode": detected_slot,
        "sha256Hash": sha256_hash,
        "analysisLatencyMs": latency_ms,
        "extractedFields": extracted_fields,
        "forensicChecks": forensic_checks,
        "failureReasons": list(dict.fromkeys(failure_reasons)),
    }
    if compact_b64:
        result["compactPreviewBase64"] = compact_b64
        result["compactPreviewMime"] = compact_mime
    return result
