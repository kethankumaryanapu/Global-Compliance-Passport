"""Deterministic cross-jurisdictional regulatory rules engine for GCP (IN, SG, US, EU)."""

import re
from typing import Any, Dict, List, Optional, Tuple

JURISDICTION_ALIASES: Dict[str, str] = {
    "IN": "IN",
    "INDIA": "IN",
    "SG": "SG",
    "SINGAPORE": "SG",
    "US": "US",
    "USA": "US",
    "UNITED STATES": "US",
    "EU": "EU",
    "EUROPE": "EU",
    "EUROPEAN UNION": "EU",
    "DE": "EU",
    "GERMANY": "EU",
}

JURISDICTION_LABELS: Dict[str, str] = {
    "IN": "India (MCA / RBI / FEMA)",
    "SG": "Singapore (ACRA / MAS)",
    "US": "United States (IRS / SEC)",
    "EU": "European Union (GDPR / MiCA)",
}

CIN_REGEX = re.compile(r"^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$")
LLPIN_REGEX = re.compile(r"^[A-Z]{3}-?\d{4}$")
DIN_REGEX = re.compile(r"^\d{8}$")
EIN_REGEX = re.compile(r"^\d{2}-\d{7}$")


def normalize_jurisdictions(jurisdictions: List[str]) -> List[str]:
    """Normalize input jurisdiction codes/names to canonical paper codes (IN, SG, US, EU)."""
    normalized: List[str] = []
    for item in jurisdictions:
        code = JURISDICTION_ALIASES.get(str(item).strip().upper())
        if code and code not in normalized:
            normalized.append(code)
    return normalized


def _is_truthy(val: Any) -> bool:
    if isinstance(val, bool):
        return val
    if isinstance(val, str):
        return val.strip().lower() in {"true", "yes", "1", "active", "verified", "filed", "compliant"}
    if isinstance(val, (int, float)):
        return val > 0
    return bool(val)


def _normalize_raw_payload(raw_payload: Dict[str, Any]) -> Tuple[Dict[str, Any], List[str]]:
    """
    Rule-based AI triage normalizer for Situation 2 (unverified raw JSON payloads).

    Maps heterogeneous keys from raw self-declared JSON into canonical metrics and
    returns (normalized_metrics, inferred_jurisdictions).
    """
    lowered = {str(k).strip().lower(): v for k, v in raw_payload.items()}
    metrics: Dict[str, Any] = dict(raw_payload)
    inferred_jurisdictions: List[str] = []

    # Explicit jurisdictions if supplied inside raw JSON
    raw_jurs = lowered.get("jurisdictions") or lowered.get("target_jurisdictions") or []
    if isinstance(raw_jurs, list):
        inferred_jurisdictions.extend(normalize_jurisdictions([str(x) for x in raw_jurs]))

    # India signals
    cin = lowered.get("cin") or lowered.get("mca_cin") or lowered.get("corporate_id")
    if cin:
        metrics["cin"] = str(cin).strip().upper()
        metrics.setdefault("cin_status", lowered.get("cin_status", "ACTIVE"))
        if "IN" not in inferred_jurisdictions:
            inferred_jurisdictions.append("IN")

    dins = lowered.get("dins") or lowered.get("director_dins") or lowered.get("din")
    if dins is not None:
        metrics["director_dins"] = dins if isinstance(dins, list) else [dins]
        metrics.setdefault("dins_verified", True)
        if "IN" not in inferred_jurisdictions:
            inferred_jurisdictions.append("IN")

    if any(k in lowered for k in ("fc_gpr", "fema_fc_gpr_filed", "rbi_reporting", "foreign_investment")):
        metrics["fema_fc_gpr_filed"] = _is_truthy(
            lowered.get("fema_fc_gpr_filed") or lowered.get("fc_gpr") or lowered.get("rbi_reporting")
        )
        metrics["has_foreign_investment"] = _is_truthy(
            lowered.get("has_foreign_investment") or lowered.get("foreign_investment") or lowered.get("foreign_capital_usd")
        )

    # Singapore signals
    uen = lowered.get("uen") or lowered.get("acra_uen")
    if uen:
        metrics["acra_uen"] = str(uen).strip().upper()
        metrics.setdefault("uen_status", lowered.get("uen_status", "ACTIVE"))
        if "SG" not in inferred_jurisdictions:
            inferred_jurisdictions.append("SG")

    if any(k in lowered for k in ("mas_psa", "psa_license", "aml_cft", "mas_aml_cft_compliant")):
        metrics["mas_psa_compliant"] = _is_truthy(
            lowered.get("mas_psa_compliant") or lowered.get("mas_psa") or lowered.get("psa_license")
        )
        metrics["aml_cft_compliant"] = _is_truthy(
            lowered.get("aml_cft_compliant") or lowered.get("aml_cft") or lowered.get("mas_aml_cft_compliant")
        )

    # US signals
    ein = lowered.get("ein") or lowered.get("irs_ein") or lowered.get("tax_id")
    if ein:
        metrics["irs_ein"] = str(ein).strip()
        metrics.setdefault("ein_verified", True)
        if "US" not in inferred_jurisdictions:
            inferred_jurisdictions.append("US")

    if any(k in lowered for k in ("sec_form_d", "sec_form_d_filed", "reg_d", "reg_d_exemption")):
        metrics["sec_form_d_filed"] = _is_truthy(
            lowered.get("sec_form_d_filed") or lowered.get("sec_form_d") or lowered.get("reg_d") or lowered.get("reg_d_exemption")
        )

    # EU signals
    if any(k in lowered for k in ("gdpr", "gdpr_compliant", "dpo", "dpo_appointed", "eu_data_residency")):
        metrics["gdpr_compliant"] = _is_truthy(lowered.get("gdpr_compliant") or lowered.get("gdpr"))
        metrics["dpo_appointed"] = _is_truthy(lowered.get("dpo_appointed") or lowered.get("dpo"))
        metrics["eu_data_residency"] = _is_truthy(
            lowered.get("eu_data_residency") or lowered.get("data_sovereignty_verified") or lowered.get("gdpr_compliant")
        )
        if "EU" not in inferred_jurisdictions:
            inferred_jurisdictions.append("EU")

    if any(k in lowered for k in ("mica", "mica_article_6", "mica_article_6_disclosed", "crypto", "is_crypto_business")):
        metrics["is_crypto_business"] = _is_truthy(
            lowered.get("is_crypto_business") or lowered.get("crypto") or lowered.get("crypto_exposure")
        )
        metrics["mica_article_6_disclosed"] = _is_truthy(
            lowered.get("mica_article_6_disclosed") or lowered.get("mica_article_6") or lowered.get("mica")
        )

    return metrics, inferred_jurisdictions


def _evaluate_india(metrics: Dict[str, Any]) -> Dict[str, Any]:
    checks: List[Dict[str, Any]] = []
    risks: List[str] = []
    missing: List[str] = []
    actions: List[str] = []
    future: List[str] = []

    # 1. MCA CIN active
    cin = str(metrics.get("cin", "")).strip().upper()
    cin_status = str(metrics.get("cin_status", "")).strip().upper()
    cin_active = _is_truthy(metrics.get("mca_cin_active")) or (
        bool(cin)
        and (CIN_REGEX.match(cin) is not None or LLPIN_REGEX.match(cin) is not None)
        and cin_status in {"", "ACTIVE", "VERIFIED"}
    )
    if cin_status in {"INACTIVE", "STRUCK_OFF", "DORMANT"}:
        cin_active = False

    checks.append({"rule": "IN_MCA_CIN", "label": "MCA CIN Active", "passed": cin_active})
    if not cin_active:
        missing.append("IN: Active MCA Corporate Identification Number (CIN)")
        risks.append("IN: Entity lacks verified active status in Ministry of Corporate Affairs (MCA) registry.")
        actions.append("Register or reactivate MCA CIN and attach Certificate of Incorporation to GCP.")

    # 2. Director Identification Numbers (DINs) verified
    dins = metrics.get("director_dins") or []
    dins_valid_fmt = isinstance(dins, list) and len(dins) > 0 and all(
        DIN_REGEX.match(str(d).strip()) is not None for d in dins
    )
    dins_verified = _is_truthy(metrics.get("dins_verified")) or dins_valid_fmt
    checks.append({"rule": "IN_DIN_VERIFIED", "label": "Director DINs Verified", "passed": dins_verified})
    if not dins_verified:
        missing.append("IN: Verified 8-digit Director Identification Numbers (DINs)")
        risks.append("IN: Unverified directors expose company to MCA DIR-3 KYC non-compliance penalties.")
        actions.append("Complete DIR-3 KYC verification for all active directors and update DIN records.")

    # 3. RBI/FEMA foreign investment reporting (Form FC-GPR)
    has_foreign_cap = (
        _is_truthy(metrics.get("has_foreign_investment"))
        or float(metrics.get("foreign_capital_usd", 0) or 0) > 0
        or float(metrics.get("cross_border_capital_usd", 0) or 0) > 0
    )
    fc_gpr_filed = _is_truthy(metrics.get("fema_fc_gpr_filed")) or _is_truthy(
        metrics.get("rbi_fema_compliant")
    )

    if has_foreign_cap:
        checks.append(
            {
                "rule": "IN_RBI_FEMA_FC_GPR",
                "label": "RBI/FEMA Form FC-GPR Reporting",
                "passed": fc_gpr_filed,
            }
        )
        if not fc_gpr_filed:
            missing.append("IN: RBI/FEMA Form FC-GPR foreign investment filing")
            risks.append("IN: Foreign capital inflow detected without Form FC-GPR reporting within 30 days (FEMA violation).")
            actions.append("File Form FC-GPR on the RBI FIRMS portal via Authorised Dealer Category-I Bank.")
    else:
        checks.append(
            {
                "rule": "IN_RBI_FEMA_FC_GPR",
                "label": "RBI/FEMA Form FC-GPR (Conditional)",
                "passed": True,
            }
        )
        if not fc_gpr_filed:
            future.append("IN: File RBI Form FC-GPR within 30 days of any future foreign equity allotment.")

    passed_count = sum(1 for c in checks if c["passed"])
    score = round((passed_count / len(checks)) * 100.0, 2)
    status = "COMPLIANT" if passed_count == len(checks) else ("PARTIALLY_COMPLIANT" if passed_count > 0 else "NON_COMPLIANT")

    return {
        "jurisdiction": "IN",
        "name": JURISDICTION_LABELS["IN"],
        "score": score,
        "status": status,
        "checks": checks,
        "risks": risks,
        "missing": missing,
        "actions": actions,
        "future": future,
    }


def _evaluate_singapore(metrics: Dict[str, Any]) -> Dict[str, Any]:
    checks: List[Dict[str, Any]] = []
    risks: List[str] = []
    missing: List[str] = []
    actions: List[str] = []
    future: List[str] = []

    # 1. ACRA UEN active
    uen = str(metrics.get("acra_uen", "") or metrics.get("uen", "")).strip().upper()
    uen_status = str(metrics.get("uen_status", "")).strip().upper()
    uen_active = _is_truthy(metrics.get("acra_uen_active")) or (
        len(uen) >= 8 and uen_status in {"", "ACTIVE", "VERIFIED"}
    )
    if uen_status in {"INACTIVE", "STRUCK_OFF", "CANCELLED"}:
        uen_active = False

    checks.append({"rule": "SG_ACRA_UEN", "label": "ACRA UEN Active", "passed": uen_active})
    if not uen_active:
        missing.append("SG: Active ACRA Unique Entity Number (UEN) & BizFile")
        risks.append("SG: Cannot legally operate or open institutional accounts without an active ACRA UEN.")
        actions.append("Register entity with ACRA BizFile+ and verify active UEN status.")

    # 2. MAS Payment Services Act (PSA) / AML-CFT compliance
    is_fintech_or_payments = (
        str(metrics.get("sector", "")).lower() in {"fintech", "payments", "crypto", "web3"}
        or _is_truthy(metrics.get("handles_payments"))
        or _is_truthy(metrics.get("is_crypto_business"))
        or float(metrics.get("cross_border_payment_volume_usd", 0) or 0) > 0
    )
    psa_ok = _is_truthy(metrics.get("mas_psa_compliant"))
    aml_ok = _is_truthy(metrics.get("aml_cft_compliant")) or _is_truthy(
        metrics.get("mas_aml_cft_compliant")
    )

    mas_passed = (psa_ok and aml_ok) if is_fintech_or_payments else (aml_ok or psa_ok)
    checks.append(
        {
            "rule": "SG_MAS_PSA_AML",
            "label": "MAS Payment Services Act (PSA) & AML-CFT",
            "passed": mas_passed,
        }
    )
    if not mas_passed:
        if is_fintech_or_payments and not psa_ok:
            missing.append("SG: MAS Payment Services Act (PSA) license / exemption")
            risks.append("SG: Conducting regulated payment/digital token services without MAS PSA authorization.")
            actions.append("Apply for Standard or Major Payment Institution license under MAS PSA.")
        if not aml_ok:
            missing.append("SG: MAS Notice PSN02 / AML-CFT compliance framework")
            risks.append("SG: Insufficient KYC/AML-CFT controls for cross-border financial onboarding.")
            actions.append("Adopt documented AML-CFT policy, customer due diligence (CDD), and STR procedures.")
    elif not is_fintech_or_payments and not psa_ok:
        future.append("SG: Obtain MAS Payment Services Act (PSA) license before launching payment or DPT services.")

    passed_count = sum(1 for c in checks if c["passed"])
    score = round((passed_count / len(checks)) * 100.0, 2)
    status = "COMPLIANT" if passed_count == len(checks) else ("PARTIALLY_COMPLIANT" if passed_count > 0 else "NON_COMPLIANT")

    return {
        "jurisdiction": "SG",
        "name": JURISDICTION_LABELS["SG"],
        "score": score,
        "status": status,
        "checks": checks,
        "risks": risks,
        "missing": missing,
        "actions": actions,
        "future": future,
    }


def _evaluate_us(metrics: Dict[str, Any]) -> Dict[str, Any]:
    checks: List[Dict[str, Any]] = []
    risks: List[str] = []
    missing: List[str] = []
    actions: List[str] = []
    future: List[str] = []

    # 1. IRS EIN verified
    ein = str(metrics.get("irs_ein", "") or metrics.get("ein", "")).strip()
    ein_ok = _is_truthy(metrics.get("ein_verified")) or (EIN_REGEX.match(ein) is not None)
    checks.append({"rule": "US_IRS_EIN", "label": "IRS EIN Verified", "passed": ein_ok})
    if not ein_ok:
        missing.append("US: Verified IRS Employer Identification Number (EIN / Form CP-575)")
        risks.append("US: Missing federal tax identifier blocks US banking, payroll, and tax filings.")
        actions.append("Obtain IRS EIN via Form SS-4 and store Form CP-575 verification in GCP.")

    # 2. SEC Form D & Regulation D exemption notice
    has_us_fundraising = (
        _is_truthy(metrics.get("us_investors"))
        or _is_truthy(metrics.get("raising_us_capital"))
        or float(metrics.get("us_capital_raised_usd", 0) or 0) > 0
        or float(metrics.get("foreign_capital_usd", 0) or 0) > 0
    )
    form_d_ok = _is_truthy(metrics.get("sec_form_d_filed")) or _is_truthy(
        metrics.get("reg_d_exemption_filed")
    )

    if has_us_fundraising:
        checks.append(
            {
                "rule": "US_SEC_FORM_D",
                "label": "SEC Form D & Regulation D Notice",
                "passed": form_d_ok,
            }
        )
        if not form_d_ok:
            missing.append("US: SEC Form D filing under Regulation D (Rule 506(b)/506(c))")
            risks.append("US: Unregistered securities offering risk with US investors without Form D notice.")
            actions.append("File Form D electronically via SEC EDGAR within 15 days of first securities sale.")
    else:
        checks.append(
            {
                "rule": "US_SEC_FORM_D",
                "label": "SEC Form D & Regulation D (Conditional)",
                "passed": True,
            }
        )
        if not form_d_ok:
            future.append("US: File SEC Form D within 15 days of any future US Regulation D private placement.")

    passed_count = sum(1 for c in checks if c["passed"])
    score = round((passed_count / len(checks)) * 100.0, 2)
    status = "COMPLIANT" if passed_count == len(checks) else ("PARTIALLY_COMPLIANT" if passed_count > 0 else "NON_COMPLIANT")

    return {
        "jurisdiction": "US",
        "name": JURISDICTION_LABELS["US"],
        "score": score,
        "status": status,
        "checks": checks,
        "risks": risks,
        "missing": missing,
        "actions": actions,
        "future": future,
    }


def _evaluate_eu(metrics: Dict[str, Any]) -> Dict[str, Any]:
    checks: List[Dict[str, Any]] = []
    risks: List[str] = []
    missing: List[str] = []
    actions: List[str] = []
    future: List[str] = []

    # 1. GDPR data sovereignty & DPO appointment
    gdpr_ok = _is_truthy(metrics.get("gdpr_compliant"))
    dpo_ok = _is_truthy(metrics.get("dpo_appointed"))
    sovereignty_ok = _is_truthy(metrics.get("eu_data_residency")) or _is_truthy(
        metrics.get("data_sovereignty_verified")
    )
    gdpr_full = gdpr_ok and dpo_ok and sovereignty_ok

    checks.append(
        {
            "rule": "EU_GDPR_DPO",
            "label": "GDPR Data Sovereignty & DPO Appointment",
            "passed": gdpr_full,
        }
    )
    if not gdpr_full:
        if not gdpr_ok or not sovereignty_ok:
            missing.append("EU: GDPR Article 44-49 data sovereignty & SCC/EU residency controls")
            risks.append("EU: Cross-border personal data transfers risk GDPR administrative fines (up to 4% global turnover).")
            actions.append("Enforce EU data residency or Standard Contractual Clauses (SCCs) with RoPA documentation.")
        if not dpo_ok:
            missing.append("EU: Designated Data Protection Officer (DPO) / Art. 27 EU Representative")
            actions.append("Appoint and publish contact details for a DPO or EU Article 27 representative.")

    # 2. MiCA Article 6 crypto-asset disclosures
    is_crypto = (
        _is_truthy(metrics.get("is_crypto_business"))
        or _is_truthy(metrics.get("crypto_exposure"))
        or _is_truthy(metrics.get("mica_applicable"))
        or str(metrics.get("sector", "")).lower() in {"crypto", "web3", "blockchain", "digital_assets"}
    )
    mica_ok = _is_truthy(metrics.get("mica_article_6_disclosed"))

    if is_crypto:
        checks.append(
            {
                "rule": "EU_MICA_ART6",
                "label": "MiCA Article 6 Crypto-Asset Disclosures",
                "passed": mica_ok,
            }
        )
        if not mica_ok:
            missing.append("EU: MiCA Article 6 Crypto-Asset White Paper & Risk Disclosure")
            risks.append("EU: Offering crypto-assets in the EU without MiCA Article 6 white paper notification.")
            actions.append("Publish and notify national competent authority of MiCA Article 6 compliant white paper.")
    else:
        checks.append(
            {
                "rule": "EU_MICA_ART6",
                "label": "MiCA Article 6 Disclosures (Conditional)",
                "passed": True,
            }
        )
        if not mica_ok:
            future.append("EU: Prepare MiCA Article 6 white paper disclosures prior to issuing any EU crypto-assets.")

    passed_count = sum(1 for c in checks if c["passed"])
    score = round((passed_count / len(checks)) * 100.0, 2)
    status = "COMPLIANT" if passed_count == len(checks) else ("PARTIALLY_COMPLIANT" if passed_count > 0 else "NON_COMPLIANT")

    return {
        "jurisdiction": "EU",
        "name": JURISDICTION_LABELS["EU"],
        "score": score,
        "status": status,
        "checks": checks,
        "risks": risks,
        "missing": missing,
        "actions": actions,
        "future": future,
    }


EVALUATORS = {
    "IN": _evaluate_india,
    "SG": _evaluate_singapore,
    "US": _evaluate_us,
    "EU": _evaluate_eu,
}


def run_compliance_audit(
    situation_mode: int,
    jurisdictions: List[str],
    corporate_metrics: Optional[Dict[str, Any]] = None,
    raw_payload: Optional[Dict[str, Any]] = None,
    vc_verification_result: Optional[Dict[str, Any]] = None,
    vc_document: Optional[Dict[str, Any]] = None,
    cross_border_metrics: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Evaluate startup compliance across IN, SG, US, and EU under Situation 1, 2, or 3.

    - Situation 1: Jurisdiction ID(s) + structured corporate metrics.
    - Situation 2: Unverified raw JSON payload gap extraction & rule-based AI triage.
    - Situation 3: Cryptographically verified W3C VC + cross-border capital metrics.
    """
    if situation_mode not in (1, 2, 3):
        raise ValueError("situation_mode must be 1, 2, or 3.")

    merged_metrics: Dict[str, Any] = dict(corporate_metrics or {})
    target_codes = normalize_jurisdictions(jurisdictions)

    extra_risks: List[str] = []
    extra_missing: List[str] = []
    extra_actions: List[str] = []
    extra_future: List[str] = []
    score_penalty = 0.0
    force_non_compliant = False

    if situation_mode == 2:
        normalized_raw, inferred = _normalize_raw_payload(raw_payload or {})
        merged_metrics.update(normalized_raw)
        for code in inferred:
            if code not in target_codes:
                target_codes.append(code)
        extra_risks.append(
            "UNVERIFIED_DATA: Situation 2 evaluates self-asserted raw JSON without cryptographic W3C VC attestation."
        )
        extra_actions.append(
            "Issue an RSA-PSS signed W3C Verifiable Credential to upgrade from Situation 2 triage to Situation 3 assurance."
        )
        score_penalty += 15.0

    elif situation_mode == 3:
        subject_claims = {}
        if isinstance(vc_document, dict):
            subject_claims = {
                k: v
                for k, v in (vc_document.get("credentialSubject") or {}).items()
                if k != "id" and v is not None
            }
        merged_metrics.update(subject_claims)
        if cross_border_metrics:
            merged_metrics.update(cross_border_metrics)

        if not vc_verification_result or not vc_verification_result.get("valid"):
            vc_status = (vc_verification_result or {}).get("status", "MISSING_VC")
            force_non_compliant = True
            score_penalty += 50.0
            extra_risks.append(
                f"CRITICAL: CRYPTOGRAPHIC_TRUST_FAILURE - Underlying W3C Verifiable Credential status is '{vc_status}'."
            )
            extra_missing.append("Valid, untampered, non-expired W3C Verifiable Credential")
            extra_actions.append(
                "Re-issue a valid W3C Verifiable Credential before cross-border institutional sharing."
            )

        # Cross-border capital threshold checks
        foreign_cap = float(merged_metrics.get("foreign_capital_usd", 0) or 0)
        if foreign_cap > 0 and "IN" in target_codes:
            merged_metrics["has_foreign_investment"] = True
        if foreign_cap >= 1_000_000:
            extra_future.append(
                "High cross-border capital (>= $1M USD): Schedule quarterly AML/FEMA/SEC capital attestation refreshes."
            )

    if not target_codes:
        target_codes = ["IN", "SG", "US", "EU"]

    breakdown: Dict[str, Any] = {}
    all_risks: List[str] = list(extra_risks)
    all_missing: List[str] = list(extra_missing)
    all_actions: List[str] = list(extra_actions)
    all_future: List[str] = list(extra_future)

    scores: List[float] = []
    for code in target_codes:
        evaluator = EVALUATORS[code]
        res = evaluator(merged_metrics)
        breakdown[code] = res
        scores.append(res["score"])
        all_risks.extend(res["risks"])
        all_missing.extend(res["missing"])
        all_actions.extend(res["actions"])
        all_future.extend(res["future"])

    avg_score = (sum(scores) / len(scores)) if scores else 0.0
    final_score = round(max(0.0, min(100.0, avg_score - score_penalty)), 2)

    if force_non_compliant:
        overall_status = "NON_COMPLIANT"
    elif final_score >= 90.0 and not all_missing:
        overall_status = "COMPLIANT"
    elif final_score >= 60.0:
        overall_status = "PARTIALLY_COMPLIANT"
    else:
        overall_status = "NON_COMPLIANT"

    scenario_names = {
        1: "SITUATION_1_METRICS",
        2: "SITUATION_2_RAW_PAYLOAD",
        3: "SITUATION_3_VC_PLUS_METRICS",
    }

    return {
        "situation_mode": situation_mode,
        "scenario": scenario_names[situation_mode],
        "jurisdictions_evaluated": target_codes,
        "overall_status": overall_status,
        "compliance_score": final_score,
        "jurisdiction_breakdown": breakdown,
        "identified_risks": all_risks,
        "missing_requirements": all_missing,
        "recommended_actions": all_actions,
        "future_obligations": all_future,
    }
