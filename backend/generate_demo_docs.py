"""Generate realistic authentic and fake/tampered PDF + visual image demo documents.

Writes:
  1. 6 PDFs in <project_root>/demo_test_documents/
  2. 4 high-res visual certificate PNG/JPG images in <project_root>/demo_test_documents/:
     - GreenFood_Authentic_FSSAI_Image.png
     - GreenFood_Authentic_GST_Image.png
     - AcmeAI_Authentic_STPI_Image.png
     - GreenFood_FAKE_Edited_FSSAI_Image.jpg
  3. Complete visual certificate image assets for seeded startups in
     <project_root>/demo_test_documents/seed_visuals/
"""

from __future__ import annotations

import io
from pathlib import Path
from typing import Iterable, List, Tuple

from PIL import Image, ImageDraw, ImageFont


BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
OUT_DIR = PROJECT_ROOT / "demo_test_documents"
SEED_VISUALS_DIR = OUT_DIR / "seed_visuals"


def _pdf_escape(text: str) -> str:
    return (
        text.replace("\\", "\\\\")
        .replace("(", "\\(")
        .replace(")", "\\)")
    )


def build_simple_pdf(
    lines: Iterable[str],
    *,
    title: str,
    author: str,
    creator: str,
    producer: str,
    creation_date: str,
    mod_date: str,
) -> bytes:
    """Build a standards-compliant PDF 1.4 byte buffer with clean xref table."""
    content_ops = ["BT", "/F1 11 Tf", "50 760 Td", "16 TL"]
    for idx, line in enumerate(lines):
        escaped = _pdf_escape(line)
        if idx == 0:
            content_ops.append(f"({escaped}) Tj")
        else:
            content_ops.append(f"T* ({escaped}) Tj")
    content_ops.append("ET")
    stream_bytes = "\n".join(content_ops).encode("latin-1", errors="replace")

    objects: list[bytes] = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n"
        ),
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        (
            f"5 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("ascii")
            + stream_bytes
            + b"\nendstream\nendobj\n"
        ),
        (
            "6 0 obj\n<< "
            f"/Title ({_pdf_escape(title)}) "
            f"/Author ({_pdf_escape(author)}) "
            f"/Creator ({_pdf_escape(creator)}) "
            f"/Producer ({_pdf_escape(producer)}) "
            f"/CreationDate ({_pdf_escape(creation_date)}) "
            f"/ModDate ({_pdf_escape(mod_date)}) "
            ">>\nendobj\n"
        ).encode("latin-1", errors="replace"),
    ]

    chunks = [b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"]
    offsets = [0]
    cursor = len(chunks[0])
    for obj in objects:
        offsets.append(cursor)
        chunks.append(obj)
        cursor += len(obj)

    xref_start = cursor
    xref_lines = [f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n"]
    for off in offsets[1:]:
        xref_lines.append(f"{off:010d} 00000 n \n")
    chunks.append("".join(xref_lines).encode("ascii"))

    trailer = (
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R /Info 6 0 R >>\n"
        f"startxref\n{xref_start}\n%%EOF\n"
    ).encode("ascii")
    chunks.append(trailer)
    return b"".join(chunks)


def _load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        [
            r"C:\Windows\Fonts\arialbd.ttf",
            r"C:\Windows\Fonts\segoeuib.ttf",
            r"C:\Windows\Fonts\calibrib.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        ]
        if bold
        else [
            r"C:\Windows\Fonts\arial.ttf",
            r"C:\Windows\Fonts\segoeui.ttf",
            r"C:\Windows\Fonts\calibri.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ]
    )
    for fp in candidates:
        if Path(fp).exists():
            try:
                return ImageFont.truetype(fp, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def render_certificate_image(
    *,
    authority: str,
    title: str,
    subtitle: str,
    accent_rgb: Tuple[int, int, int],
    fields: List[Tuple[str, str]],
    footer_note: str,
    seal_label: str = "VERIFIED AUTHORITY SEAL",
    tampered_overlay: bool = False,
) -> Image.Image:
    """Render a crisp 1320x920 statutory certificate image designed for RapidOCR + visual audit."""
    w, h = 1320, 920
    img = Image.new("RGB", (w, h), (250, 249, 246))
    draw = ImageDraw.Draw(img)

    font_auth = _load_font(22, bold=True)
    font_title = _load_font(34, bold=True)
    font_sub = _load_font(20, bold=False)
    font_label = _load_font(20, bold=True)
    font_val = _load_font(24, bold=True)
    font_small = _load_font(17, bold=False)
    font_seal = _load_font(15, bold=True)

    # Outer ornamental double borders
    draw.rectangle([24, 24, w - 24, h - 24], outline=accent_rgb, width=5)
    draw.rectangle([38, 38, w - 38, h - 38], outline=(180, 184, 194), width=2)

    # Official header banner
    draw.rectangle([48, 48, w - 48, 215], fill=accent_rgb)
    draw.text((84, 72), authority, fill=(235, 242, 255), font=font_auth)
    draw.text((84, 110), title, fill=(255, 255, 255), font=font_title)
    draw.text((84, 162), subtitle, fill=(224, 232, 245), font=font_sub)

    # Subtle emblem badge inside header right
    draw.ellipse([w - 195, 68, w - 75, 188], outline=(255, 255, 255), width=3)
    draw.ellipse([w - 185, 78, w - 85, 178], outline=(220, 230, 245), width=1)
    draw.text((w - 170, 118), "GOVT IND", fill=(255, 255, 255), font=font_seal)

    # Main content card area
    draw.rectangle([64, 242, w - 64, 735], fill=(255, 255, 255), outline=(218, 222, 230), width=2)

    y = 272
    row_step = 74
    for idx, (lbl, val) in enumerate(fields):
        # Light alternating strip
        if idx % 2 == 0:
            draw.rectangle([76, y - 10, w - 76, y + 52], fill=(246, 248, 252))
        draw.text((98, y + 6), f"{lbl}:", fill=(78, 86, 102), font=font_label)
        draw.text((430, y + 4), val, fill=(17, 24, 39), font=font_val)
        y += row_step
        if y > 690:
            break

    # Footer / signature & circular authority seal
    draw.line([(64, 760), (w - 64, 760)], fill=(205, 210, 220), width=2)
    draw.text((72, 782), footer_note, fill=(65, 72, 86), font=font_small)
    draw.text(
        (72, 816),
        "Electronically generated statutory credential — Verify via Global Compliance Passport Portal",
        fill=(110, 118, 132),
        font=font_small,
    )

    # Circular seal stamp bottom right
    cx, cy, r = w - 180, 818, 54
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=accent_rgb, width=3)
    draw.ellipse([cx - r + 7, cy - r + 7, cx + r - 7, cy + r - 7], outline=accent_rgb, width=1)
    draw.text((cx - 42, cy - 10), seal_label[:12], fill=accent_rgb, font=font_seal)

    if tampered_overlay:
        # Step 1: Compress base scan at lower quality so background has compression quantization
        base_buf = io.BytesIO()
        img.save(base_buf, format="JPEG", quality=55)
        base_buf.seek(0)
        reopened = Image.open(base_buf).convert("RGB")
        odraw = ImageDraw.Draw(reopened)
        # Step 2: Splice visibly altered rectangular patch with high-contrast digital noise edge
        odraw.rectangle([418, 260, 1180, 336], fill=(255, 255, 255), outline=(220, 38, 38), width=3)
        for px in range(424, 1172, 3):
            for py in range(266, 274, 3):
                col = (240, 240, 255) if (px + py) % 2 == 0 else (210, 210, 225)
                odraw.point((px, py), fill=col)
        odraw.text((430, 280), "12718011009999   (ALTERED COPY)", fill=(185, 28, 28), font=font_val)
        odraw.rectangle([418, 560, 1180, 622], fill=(254, 242, 242), outline=(220, 38, 38), width=2)
        odraw.text((430, 574), "Valid Upto: 2021-01-15  [EXPIRED]", fill=(185, 28, 28), font=font_val)
        return reopened

    return img


def save_image_bytes(img: Image.Image, path: Path, fmt: str = "PNG", tampered_meta: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if fmt.upper() == "JPEG":
        exif = img.getexif()
        if tampered_meta:
            exif[0x0131] = "Adobe Photoshop CC 2024 (Windows) / Canva"  # Software tag
            exif[0x013B] = "Edited Copy"
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=98 if tampered_meta else 92, exif=exif.tobytes())
        raw = buf.getvalue()
        if tampered_meta:
            # Append trailing XMP-style Photoshop/Canva marker cleanly after SOI/EOI markers or as JPEG COM
            raw = raw[:-2] + b"\xff\xfe\x00\x24Adobe Photoshop CC 2024 Canva XMP\xff\xd9"
        path.write_bytes(raw)
    else:
        img.save(path, format="PNG")


def generate_all() -> tuple[list[Path], list[Path], list[Path]]:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    SEED_VISUALS_DIR.mkdir(parents=True, exist_ok=True)

    # 1. PDF Demo Assets
    pdf_specs = [
        (
            "GreenFood_Authentic_FSSAI.pdf",
            {
                "title": "FSSAI Central License - GreenFood Biotech Private Limited",
                "author": "Food Safety and Standards Authority of India",
                "creator": "FoSCoS FSSAI Licensing Portal",
                "producer": "FSSAI FoSCoS Official e-License Engine 3.2",
                "creation_date": "D:20250615103000+05'30'",
                "mod_date": "D:20250615103000+05'30'",
                "lines": [
                    "FOOD SAFETY AND STANDARDS AUTHORITY OF INDIA (FSSAI)",
                    "FORM C - CENTRAL FOOD SAFETY LICENSE CERTIFICATE",
                    "================================================================",
                    "FSSAI License Number : 13625011004899",
                    "Food Business Operator: GreenFood Biotech Private Limited",
                    "MCA CIN Reference    : U10799TS2025PTC184210",
                    "State / Licensing    : Telangana (Central Licensing Authority)",
                    "Premises Address     : Genome Valley, Shamirpet, Hyderabad, TS 500101",
                    "Kind of Business     : Nutraceutical and Plant-Based Food Mfg.",
                    "Date of Issue        : 2025-06-15",
                    "Valid Upto           : 2029-12-31",
                    "Digitally signed via FoSCoS Statutory Portal.",
                ],
            },
        ),
        (
            "GreenFood_Authentic_GST.pdf",
            {
                "title": "GST REG-06 Certificate - GreenFood Biotech Private Limited",
                "author": "Goods and Services Tax Network",
                "creator": "GSTN Common Portal",
                "producer": "GST Council REG-06 PDF Signer 2.4",
                "creation_date": "D:20250410142000+05'30'",
                "mod_date": "D:20250410142000+05'30'",
                "lines": [
                    "GOVERNMENT OF INDIA - GOODS AND SERVICES TAX",
                    "FORM GST REG-06 - CERTIFICATE OF REGISTRATION",
                    "================================================================",
                    "GSTIN                : 36AABCG4418M1ZH",
                    "Legal Name           : GreenFood Biotech Private Limited",
                    "Trade Name           : GreenFood Biotech",
                    "MCA CIN Reference    : U10799TS2025PTC184210",
                    "Constitution         : Private Limited Company",
                    "State Jurisdiction   : Telangana (State Code 36)",
                    "Date of Liability    : 2025-04-01",
                    "Period of Validity   : Active / Regular Taxpayer",
                    "Issued Date          : 2025-04-10",
                ],
            },
        ),
        (
            "GreenFood_FAKE_Tampered_FSSAI.pdf",
            {
                "title": "FSSAI License Copy (Edited)",
                "author": "Unknown Editor",
                "creator": "Canva Design Studio v4.1",
                "producer": "Adobe Photoshop CC 2024 (Windows)",
                "creation_date": "D:20210110091500+05'30'",
                "mod_date": "D:20260301184500+05'30'",
                "lines": [
                    "FOOD SAFETY AND STANDARDS AUTHORITY OF INDIA (FSSAI)",
                    "FORM C - FOOD SAFETY LICENSE CERTIFICATE",
                    "================================================================",
                    "FSSAI License Number : 12718011009999",
                    "Food Business Operator: GreenFood Biotech Private Limited",
                    "MCA CIN Reference    : U10799TS2025PTC184210",
                    "Date of Issue        : 2018-01-15",
                    "Valid Upto           : 2021-01-15",
                    "Notice: Wrong State Code (27 vs 36), Expired & Edited in Photoshop.",
                ],
            },
        ),
        (
            "AcmeAI_Authentic_STPI.pdf",
            {
                "title": "STPI Registration - Acme AI Private Limited",
                "author": "Software Technology Parks of India",
                "creator": "STPI Hyderabad e-Compliance Portal",
                "producer": "STPI Official Document Signer 1.9",
                "creation_date": "D:20260212110000+05'30'",
                "mod_date": "D:20260212110000+05'30'",
                "lines": [
                    "SOFTWARE TECHNOLOGY PARKS OF INDIA (STPI)",
                    "MINISTRY OF ELECTRONICS & INFORMATION TECHNOLOGY (MeitY)",
                    "SHOPS & ESTABLISHMENT / STPI UNIT REGISTRATION CERTIFICATE",
                    "================================================================",
                    "Registration Number  : STPI/HYD/2026/00991",
                    "Company Name         : Acme AI Private Limited",
                    "MCA CIN              : U72900TS2026PTC198432",
                    "Registered Premises  : Mindspace Cyberabad, Hitech City, Hyderabad 500081",
                    "Approved Activity    : Enterprise AI & Cloud Software Export",
                    "Date of Registration : 2026-02-12",
                    "Valid Upto           : 2029-12-31",
                ],
            },
        ),
        (
            "AcmeAI_FAKE_Checksum_GST.pdf",
            {
                "title": "GST REG-06 Certificate - Acme AI Private Limited",
                "author": "Goods and Services Tax Network",
                "creator": "GSTN Common Portal",
                "producer": "GST Council REG-06 PDF Signer 2.4",
                "creation_date": "D:20260201120000+05'30'",
                "mod_date": "D:20260201120000+05'30'",
                "lines": [
                    "GOVERNMENT OF INDIA - GOODS AND SERVICES TAX",
                    "FORM GST REG-06 - CERTIFICATE OF REGISTRATION",
                    "================================================================",
                    "GSTIN                : 36AABCP9012K1Z2",
                    "Legal Name           : Acme AI Private Limited",
                    "MCA CIN              : U72900TS2026PTC198432",
                    "State Jurisdiction   : Telangana (State Code 36)",
                    "Issued Date          : 2026-02-01",
                    "Note: Contains invalid Mod-36 check digit '2' and wrong PAN 4th char P.",
                ],
            },
        ),
        (
            "AcmeAI_FAKE_PersonalPAN.pdf",
            {
                "title": "Permanent Account Number - Acme AI Private Limited",
                "author": "Income Tax Department",
                "creator": "NSDL e-PAN Utility",
                "producer": "Income Tax Department e-PAN Signer 2.1",
                "creation_date": "D:20260125101500+05'30'",
                "mod_date": "D:20260125101500+05'30'",
                "lines": [
                    "INCOME TAX DEPARTMENT - GOVT. OF INDIA",
                    "PERMANENT ACCOUNT NUMBER (PAN) CARD",
                    "================================================================",
                    "Permanent Account No : AABPA9012K",
                    "Entity / Holder Name : Acme AI Private Limited",
                    "MCA CIN Reference    : U72900TS2026PTC198432",
                    "Date of Issuance     : 2026-01-25",
                    "Note: 4th character 'P' denotes Individual Personal PAN, not Company 'C'.",
                ],
            },
        ),
    ]

    written_pdfs: list[Path] = []
    for filename, cfg in pdf_specs:
        pdf_bytes = build_simple_pdf(
            cfg["lines"],
            title=cfg["title"],
            author=cfg["author"],
            creator=cfg["creator"],
            producer=cfg["producer"],
            creation_date=cfg["creation_date"],
            mod_date=cfg["mod_date"],
        )
        out_path = OUT_DIR / filename
        out_path.write_bytes(pdf_bytes)
        written_pdfs.append(out_path)

    # 2. Primary Visual Certificate Images for Demo / Live Step 1+Step 2 Tests
    demo_image_specs = [
        (
            "GreenFood_Authentic_FSSAI_Image.png",
            "PNG",
            False,
            {
                "authority": "GOVERNMENT OF INDIA • MINISTRY OF HEALTH & FAMILY WELFARE",
                "title": "FOOD SAFETY AND STANDARDS AUTHORITY OF INDIA (FSSAI)",
                "subtitle": "FORM C — CENTRAL FOOD SAFETY LICENSE CERTIFICATE",
                "accent_rgb": (16, 94, 68),
                "seal_label": "FSSAI AUTH",
                "footer_note": "Central Licensing Authority • Hygiene & Food Safety Compliance Unit",
                "fields": [
                    ("FSSAI License Number", "13625011004899"),
                    ("Food Business Operator", "GreenFood Biotech Private Limited"),
                    ("MCA CIN Reference", "U10799TS2025PTC184210"),
                    ("State / Premises", "Telangana • Genome Valley, Hyderabad 500101"),
                    ("Kind of Business", "Nutraceutical & Plant-Based Food Manufacturing"),
                    ("Issued Date / Valid Upto", "Issued: 2025-06-15   |   Valid Upto: 2029-12-31"),
                ],
            },
        ),
        (
            "GreenFood_Authentic_GST_Image.png",
            "PNG",
            False,
            {
                "authority": "GOVERNMENT OF INDIA • GOODS AND SERVICES TAX NETWORK",
                "title": "FORM GST REG-06 — CERTIFICATE OF REGISTRATION",
                "subtitle": "Statutory Taxpayer Registration under Central Goods and Services Tax Act",
                "accent_rgb": (29, 78, 137),
                "seal_label": "GSTN INDIA",
                "footer_note": "Goods and Services Tax Council • Proper Officer Telangana Circle",
                "fields": [
                    ("GSTIN Number", "36AABCG4418M1ZH"),
                    ("Legal Entity Name", "GreenFood Biotech Private Limited"),
                    ("MCA CIN Reference", "U10799TS2025PTC184210"),
                    ("Constitution", "Private Limited Company"),
                    ("State Jurisdiction", "Telangana (State TIN Code 36)"),
                    ("Issued Date / Status", "2025-04-10   |   ACTIVE REGULAR TAXPAYER"),
                ],
            },
        ),
        (
            "AcmeAI_Authentic_STPI_Image.png",
            "PNG",
            False,
            {
                "authority": "MINISTRY OF ELECTRONICS & IT (MeitY) • GOVT. OF INDIA",
                "title": "SOFTWARE TECHNOLOGY PARKS OF INDIA (STPI)",
                "subtitle": "SHOPS & ESTABLISHMENT / STPI UNIT REGISTRATION CERTIFICATE",
                "accent_rgb": (67, 56, 155),
                "seal_label": "STPI HYD",
                "footer_note": "Director, STPI Hyderabad & Telangana Labour Establishment Authority",
                "fields": [
                    ("Registration Number", "STPI/HYD/2026/00991"),
                    ("Company Name", "Acme AI Private Limited"),
                    ("MCA CIN", "U72900TS2026PTC198432"),
                    ("Registered Premises", "Mindspace Cyberabad, Hitech City, Hyderabad"),
                    ("Approved Sector", "Enterprise AI & Cloud Software Exports"),
                    ("Date / Valid Upto", "Issued: 2026-02-12   |   Valid Upto: 2029-12-31"),
                ],
            },
        ),
        (
            "GreenFood_FAKE_Edited_FSSAI_Image.jpg",
            "JPEG",
            True,
            {
                "authority": "FOOD SAFETY AND STANDARDS AUTHORITY OF INDIA (FSSAI)",
                "title": "FSSAI FOOD SAFETY LICENSE CERTIFICATE",
                "subtitle": "FORM C — STATUTORY LICENSE (MODIFIED SCAN)",
                "accent_rgb": (16, 94, 68),
                "seal_label": "MODIFIED",
                "footer_note": "Tampered JPEG scan containing spliced license number and Photoshop metadata",
                "fields": [
                    ("FSSAI License Number", "12718011009999"),
                    ("Food Business Operator", "GreenFood Biotech Private Limited"),
                    ("MCA CIN Reference", "U10799TS2025PTC184210"),
                    ("State Jurisdiction", "Maharashtra State Code 27 (MISMATCH)"),
                    ("Date of Issue", "2018-01-15"),
                    ("Valid Upto", "2021-01-15"),
                ],
            },
        ),
    ]

    written_demo_imgs: list[Path] = []
    for filename, fmt, tampered, spec in demo_image_specs:
        img = render_certificate_image(
            authority=spec["authority"],
            title=spec["title"],
            subtitle=spec["subtitle"],
            accent_rgb=spec["accent_rgb"],
            fields=spec["fields"],
            footer_note=spec["footer_note"],
            seal_label=spec["seal_label"],
            tampered_overlay=tampered,
        )
        out_p = OUT_DIR / filename
        save_image_bytes(img, out_p, fmt=fmt, tampered_meta=tampered)
        written_demo_imgs.append(out_p)

    # 3. Complete Seed Visual Images so every seeded doc in prisma/seed.js renders cleanly
    seed_specs = [
        # Acme AI (6 docs)
        (
            "Acme_AI_COI_U72900TS2026PTC198432.png",
            "PNG",
            False,
            {
                "authority": "MINISTRY OF CORPORATE AFFAIRS • GOVERNMENT OF INDIA",
                "title": "CERTIFICATE OF INCORPORATION (FORM INC-11)",
                "subtitle": "Registrar of Companies, Hyderabad — Pursuant to Section 7(2) of Companies Act, 2013",
                "accent_rgb": (30, 58, 138),
                "seal_label": "MCA ROC",
                "footer_note": "Registrar of Companies • Central Registration Centre, MCA",
                "fields": [
                    ("Company Name", "Acme AI Private Limited"),
                    ("Corporate Identity No", "U72900TS2026PTC198432"),
                    ("Company Category", "Private Limited Company • Non-Government"),
                    ("Date of Incorporation", "2026-01-18"),
                    ("Registered Office", "Mindspace Cyberabad, Hitech City, Hyderabad"),
                    ("Industry Sector", "IT / Software Services (NIC 72900)"),
                ],
            },
        ),
        (
            "Acme_AI_MOA_AOA_INC33_34.png",
            "PNG",
            False,
            {
                "authority": "MINISTRY OF CORPORATE AFFAIRS • MCA V3 PORTAL",
                "title": "e-MEMORANDUM & ARTICLES OF ASSOCIATION (INC-33 / 34)",
                "subtitle": "Certified Constitutional Charter & Main Objects of the Company",
                "accent_rgb": (49, 46, 129),
                "seal_label": "MCA eMOA",
                "footer_note": "SRN AA7290198 • Electronically Stamped MOA/AOA Charter",
                "fields": [
                    ("Entity Name", "Acme AI Private Limited"),
                    ("MCA CIN", "U72900TS2026PTC198432"),
                    ("MCA SRN Reference", "AA7290198"),
                    ("Main Object", "Enterprise AI & Cloud Software Engineering"),
                    ("Authorized Capital", "INR 10,00,000 Divided into 1,00,000 Equity Shares"),
                    ("Filing Date", "2026-01-18   |   STAMPED & APPROVED"),
                ],
            },
        ),
        (
            "Acme_AI_Company_PAN_AABCA9012K.png",
            "PNG",
            False,
            {
                "authority": "INCOME TAX DEPARTMENT • GOVERNMENT OF INDIA",
                "title": "PERMANENT ACCOUNT NUMBER (CORPORATE e-PAN)",
                "subtitle": "National Securities Depository Limited (NSDL) e-PAN Verification Record",
                "accent_rgb": (15, 118, 110),
                "seal_label": "IT DEPT",
                "footer_note": "Income Tax Department PAN Services Unit • Category: Company (C)",
                "fields": [
                    ("Permanent Account No", "AABCA9012K"),
                    ("Registered Entity Name", "Acme AI Private Limited"),
                    ("Taxpayer Entity Code", "C — Corporate Entity"),
                    ("MCA CIN Reference", "U72900TS2026PTC198432"),
                    ("Jurisdiction", "Hyderabad Circle (Telangana)"),
                    ("Issued Date", "2026-01-19   |   ACTIVE PAN"),
                ],
            },
        ),
        (
            "Acme_AI_GST_Certificate_36AABCA9012K1ZR.png",
            "PNG",
            False,
            {
                "authority": "GOVERNMENT OF INDIA • GOODS AND SERVICES TAX NETWORK",
                "title": "FORM GST REG-06 — CERTIFICATE OF REGISTRATION",
                "subtitle": "Statutory Registration Certificate issued by GST Council",
                "accent_rgb": (29, 78, 137),
                "seal_label": "GSTN INDIA",
                "footer_note": "Goods and Services Tax Network • Telangana State Code 36",
                "fields": [
                    ("GSTIN Number", "36AABCA9012K1ZR"),
                    ("Legal Name", "Acme AI Private Limited"),
                    ("Linked Corporate PAN", "AABCA9012K"),
                    ("MCA CIN Reference", "U72900TS2026PTC198432"),
                    ("State / Circle", "Telangana (State TIN 36)"),
                    ("Issued Date", "2026-01-25   |   ACTIVE REGULAR"),
                ],
            },
        ),
        (
            "Acme_AI_Board_Resolution_ShareCert.png",
            "PNG",
            False,
            {
                "authority": "BOARD OF DIRECTORS • ACME AI PRIVATE LIMITED",
                "title": "CERTIFIED BOARD RESOLUTION & FORM SH-1 SHARE CERTIFICATE",
                "subtitle": "Extract of Resolution Passed at Meeting of Board of Directors",
                "accent_rgb": (71, 85, 105),
                "seal_label": "BOARD SEAL",
                "footer_note": "Certified True Copy • Authorized Signatory & Company Secretary",
                "fields": [
                    ("Company Name", "Acme AI Private Limited"),
                    ("MCA CIN", "U72900TS2026PTC198432"),
                    ("Resolution Purpose", "Authorize Global Compliance Passport Issuance"),
                    ("Share Ledger Ref", "FORM SH-1 Folio #001-#004"),
                    ("Meeting Date", "2026-02-01"),
                    ("Attestation", "Signed by Managing Director & Board"),
                ],
            },
        ),
        (
            "Acme_AI_STPI_Registration_HYD.png",
            "PNG",
            False,
            {
                "authority": "MINISTRY OF ELECTRONICS & IT (MeitY) • GOVT. OF INDIA",
                "title": "STPI & SHOPS AND ESTABLISHMENT REGISTRATION",
                "subtitle": "Software Technology Parks of India — Hyderabad Unit Certification",
                "accent_rgb": (67, 56, 155),
                "seal_label": "STPI HYD",
                "footer_note": "Software Technology Parks of India & Telangana Labour Dept.",
                "fields": [
                    ("Registration Number", "STPI/HYD/2026/00412"),
                    ("Entity Name", "Acme AI Private Limited"),
                    ("MCA CIN", "U72900TS2026PTC198432"),
                    ("Premises Address", "Mindspace Cyberabad, Hitech City, Hyderabad"),
                    ("Activity Approved", "AI Research & Software Export Unit"),
                    ("Valid Until", "2028-12-31"),
                ],
            },
        ),
        # GreenFood (5 docs: 3 Verified, 1 Pending FSSAI, 1 Auto-Rejected MOA)
        (
            "GreenFood_COI_U10799TS2025PTC184210.png",
            "PNG",
            False,
            {
                "authority": "MINISTRY OF CORPORATE AFFAIRS • GOVERNMENT OF INDIA",
                "title": "CERTIFICATE OF INCORPORATION (FORM INC-11)",
                "subtitle": "Registrar of Companies, Hyderabad — Pursuant to Companies Act, 2013",
                "accent_rgb": (30, 58, 138),
                "seal_label": "MCA ROC",
                "footer_note": "Ministry of Corporate Affairs • ROC Hyderabad",
                "fields": [
                    ("Company Name", "GreenFood Biotech Private Limited"),
                    ("Corporate Identity No", "U10799TS2025PTC184210"),
                    ("Entity Classification", "Private Limited Company"),
                    ("Industry Sector", "Food & Beverage Manufacturing (NIC 10799)"),
                    ("Registered Address", "Genome Valley, Shamirpet, Hyderabad 500101"),
                    ("Incorporation Year", "2025   |   ACTIVE"),
                ],
            },
        ),
        (
            "GreenFood_PAN_AABCG4418M.png",
            "PNG",
            False,
            {
                "authority": "INCOME TAX DEPARTMENT • GOVERNMENT OF INDIA",
                "title": "PERMANENT ACCOUNT NUMBER (CORPORATE e-PAN)",
                "subtitle": "Income Tax Department Permanent Account Number Allocation Certificate",
                "accent_rgb": (15, 118, 110),
                "seal_label": "IT DEPT",
                "footer_note": "Income Tax Department • Corporate PAN Services",
                "fields": [
                    ("Permanent Account No", "AABCG4418M"),
                    ("Legal Entity Name", "GreenFood Biotech Private Limited"),
                    ("Taxpayer Category", "C — Private Limited Company"),
                    ("MCA CIN Reference", "U10799TS2025PTC184210"),
                    ("Jurisdiction", "Hyderabad Circle (Telangana)"),
                    ("Status", "ACTIVE CORPORATE PAN"),
                ],
            },
        ),
        (
            "GreenFood_GST_36AABCG4418M1ZH.png",
            "PNG",
            False,
            {
                "authority": "GOVERNMENT OF INDIA • GOODS AND SERVICES TAX NETWORK",
                "title": "FORM GST REG-06 — CERTIFICATE OF REGISTRATION",
                "subtitle": "Statutory Taxpayer Registration under Central Goods and Services Tax Act",
                "accent_rgb": (29, 78, 137),
                "seal_label": "GSTN INDIA",
                "footer_note": "Goods and Services Tax Council • State Code 36",
                "fields": [
                    ("GSTIN Number", "36AABCG4418M1ZH"),
                    ("Company Name", "GreenFood Biotech Private Limited"),
                    ("Linked PAN", "AABCG4418M"),
                    ("MCA CIN Reference", "U10799TS2025PTC184210"),
                    ("State Jurisdiction", "Telangana (State TIN 36)"),
                    ("Registration Status", "ACTIVE REGULAR TAXPAYER"),
                ],
            },
        ),
        (
            "GreenFood_FSSAI_13625011004829.png",
            "PNG",
            False,
            {
                "authority": "GOVERNMENT OF INDIA • MINISTRY OF HEALTH & FAMILY WELFARE",
                "title": "FOOD SAFETY AND STANDARDS AUTHORITY OF INDIA (FSSAI)",
                "subtitle": "FORM C — CENTRAL FOOD LICENSE (QUEUED FOR STEP 2 VISUAL REVIEW)",
                "accent_rgb": (16, 94, 68),
                "seal_label": "FSSAI AUTH",
                "footer_note": "Food Safety and Standards Authority of India • FoSCoS Portal",
                "fields": [
                    ("FSSAI License Number", "13625011004829"),
                    ("Food Business Operator", "GreenFood Biotech Private Limited"),
                    ("MCA CIN Reference", "U10799TS2025PTC184210"),
                    ("Premises", "Genome Valley, Shamirpet, Hyderabad 500101"),
                    ("Category", "Central Food Biotech Manufacturing"),
                    ("Valid Until", "2028-06-30"),
                ],
            },
        ),
        (
            "GreenFood_invalid_moa.jpg",
            "JPEG",
            True,
            {
                "authority": "UNVERIFIED DRAFT CHARTER • MISSING STATUTORY SIGNATURES",
                "title": "MEMORANDUM OF ASSOCIATION (REJECTED DRAFT)",
                "subtitle": "Sample Blocked Credential — Edited Metadata & Missing CIN",
                "accent_rgb": (153, 27, 27),
                "seal_label": "DRAFT ONLY",
                "footer_note": "Blocked at Step 1: Photoshop/Canva markers and missing CIN",
                "fields": [
                    ("Document Status", "UNREADABLE DRAFT COPY"),
                    ("Listed Entity", "Unrelated Draft Entity"),
                    ("MCA CIN Reference", "MISSING / UNREADABLE"),
                    ("Metadata Software", "Adobe Photoshop CC / Canva"),
                    ("Step 1 Verdict", "AUTO_REJECTED AT MACHINE CHECK"),
                    ("Action Required", "Upload Authentic e-MOA (INC-33) PDF/Image"),
                ],
            },
        ),
        # SoloDev OPC (2 docs)
        (
            "SoloDev_OPC_COI_U62011KA2026OPC091234.png",
            "PNG",
            False,
            {
                "authority": "MINISTRY OF CORPORATE AFFAIRS • GOVERNMENT OF INDIA",
                "title": "CERTIFICATE OF INCORPORATION (ONE PERSON COMPANY)",
                "subtitle": "Registrar of Companies, Bengaluru — Form INC-11",
                "accent_rgb": (30, 58, 138),
                "seal_label": "MCA OPC",
                "footer_note": "Registrar of Companies • Bengaluru, Karnataka",
                "fields": [
                    ("Company Name", "SoloDev Systems (OPC) Private Limited"),
                    ("Corporate Identity No", "U62011KA2026OPC091234"),
                    ("Company Category", "One Person Company (OPC)"),
                    ("Sole Member", "Rohan Kulkarni"),
                    ("Registered Office", "Koramangala 4th Block, Bengaluru 560034"),
                    ("Status", "ACTIVE & VERIFIED"),
                ],
            },
        ),
        (
            "SoloDev_Form_INC3_Nominee_Consent.png",
            "PNG",
            False,
            {
                "authority": "MINISTRY OF CORPORATE AFFAIRS • FORM INC-3",
                "title": "NOMINEE CONSENT FORM (ONE PERSON COMPANY)",
                "subtitle": "Pursuant to Section 3(1) of the Companies Act, 2013 & Rule 4(2)",
                "accent_rgb": (91, 33, 182),
                "seal_label": "INC-3 MCA",
                "footer_note": "MCA Form INC-3 • Awaiting Step 2 Admin Visual Review",
                "fields": [
                    ("OPC Entity Name", "SoloDev Systems (OPC) Private Limited"),
                    ("MCA CIN Reference", "U62011KA2026OPC091234"),
                    ("Form Reference", "INC3-2026-091234"),
                    ("Nominee Name", "Ananya Kulkarni"),
                    ("Nominee PAN", "BCDEK4910R"),
                    ("Consent Status", "Signed by Nominee — Pending Step 2 Review"),
                ],
            },
        ),
    ]

    written_seed_imgs: list[Path] = []
    for filename, fmt, tampered, spec in seed_specs:
        img = render_certificate_image(
            authority=spec["authority"],
            title=spec["title"],
            subtitle=spec["subtitle"],
            accent_rgb=spec["accent_rgb"],
            fields=spec["fields"],
            footer_note=spec["footer_note"],
            seal_label=spec["seal_label"],
            tampered_overlay=tampered,
        )
        out_p = SEED_VISUALS_DIR / filename
        save_image_bytes(img, out_p, fmt=fmt, tampered_meta=tampered)
        written_seed_imgs.append(out_p)

    return written_pdfs, written_demo_imgs, written_seed_imgs


if __name__ == "__main__":
    pdfs, demo_imgs, seed_imgs = generate_all()
    print(f"Generated {len(pdfs)} demo PDFs and {len(demo_imgs)} demo images in {OUT_DIR}:")
    for p in pdfs + demo_imgs:
        print(f" - {p.name} ({p.stat().st_size} bytes)")
    print(f"Generated {len(seed_imgs)} seeded visual certificate images in {SEED_VISUALS_DIR}.")
