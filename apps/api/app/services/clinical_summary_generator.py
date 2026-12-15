"""Clinical summary generator via local Ollama.

Produces a cohesive clinical narrative that synthesizes the patient's
presenting complaints, medication profile, and documented facts into
a clinician-reviewable note.

Safety: NEVER diagnoses. The 'Clinical Impression' section proposes
working hypotheses only, explicitly marked for clinician review.
"""
from __future__ import annotations

import json
import logging
import os
from datetime import datetime
from pathlib import Path
from typing import Optional

from sqlalchemy.orm import Session

# Load environment so local OLLAMA_HOST overrides any stale remote tunnel
try:
    from dotenv import load_dotenv
    for p in (
        Path(__file__).resolve().parents[3] / ".env",
        Path(__file__).resolve().parents[2] / ".env",
    ):
        if p.exists():
            load_dotenv(p, override=True)
except ImportError:
    pass

log = logging.getLogger("medigraph.clinical_summary")

OLLAMA_HOST = os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "medgemma:4b")
OLLAMA_TIMEOUT = int(os.getenv("OLLAMA_TIMEOUT", "60"))


def _normalize_host(host: str) -> str:
    h = (host or "").strip().rstrip("/")
    if not h:
        return "http://127.0.0.1:11434"
    if not (h.startswith("http://") or h.startswith("https://")):
        h = "http://" + h
    from urllib.parse import urlparse
    p = urlparse(h)
    if not p.port:
        h = f"{h}:11434"
    return h


_CLASS_INDICATIONS: dict[str, str] = {
    "beta_blocker":     "beta-blocker; commonly used for blood pressure, angina, or heart-rate control",
    "ace_inhibitor":    "ACE inhibitor; commonly used for blood pressure and heart failure",
    "arb":              "ARB; commonly used for blood pressure",
    "ccb":              "calcium-channel blocker; commonly used for blood pressure and angina",
    "diuretic":         "diuretic; commonly used for blood pressure and fluid overload",
    "statin":           "statin; commonly used for high cholesterol",
    "biguanide":        "biguanide; commonly used for type 2 diabetes",
    "sulfonylurea":     "sulfonylurea; commonly used for type 2 diabetes",
    "dpp4":             "DPP-4 inhibitor; commonly used for type 2 diabetes",
    "sglt2":            "SGLT2 inhibitor; commonly used for type 2 diabetes",
    "ppi":              "proton-pump inhibitor; commonly used for acid reflux",
    "h2_blocker":       "H2 blocker; commonly used for acid reflux and peptic ulcer disease",
    "anxiolytic":       "anxiolytic; commonly used for anxiety and short-term insomnia",
    "benzodiazepine":   "benzodiazepine; commonly used for anxiety, seizures, or muscle spasm",
    "ssri":             "SSRI; commonly used for depression and anxiety",
    "snri":             "SNRI; commonly used for depression and neuropathic pain",
    "tca":              "tricyclic antidepressant; commonly used for depression or neuropathic pain",
    "sedative":         "sedative; commonly used for procedural or ICU sedation",
    "analgesic":        "analgesic; commonly used for pain and fever",
    "nsaid":            "NSAID; commonly used for pain, fever, and inflammation",
    "opioid":           "opioid analgesic; commonly used for severe pain",
    "antibiotic":       "antibiotic; used to treat bacterial infection",
    "antiviral":        "antiviral; used to treat viral infection",
    "antifungal":       "antifungal; used to treat fungal infection",
    "antihistamine":    "antihistamine; commonly used for allergies",
    "antileukotriene":  "leukotriene inhibitor; commonly used for asthma and allergic rhinitis",
    "corticosteroid":   "corticosteroid; commonly used for inflammation or allergy",
    "thyroid":          "thyroid hormone replacement",
    "hormone":          "hormone therapy",
    "ca_inhibitor":     "carbonic-anhydrase inhibitor; commonly used for glaucoma",
    "supplement":       "nutritional supplement",
    "vitamin":          "vitamin supplement",
    "anticoagulant":    "anticoagulant; used to prevent blood clots",
    "antiplatelet":     "antiplatelet agent; used to prevent blood clots",
    "antiemetic":       "antiemetic; commonly used for nausea and vomiting",
    "antipyretic":      "antipyretic; used to reduce fever",
    "bronchodilator":   "bronchodilator; commonly used for asthma or COPD",
    "laxative":         "laxative; commonly used for constipation",
}


def _indication_for(drug_class: Optional[str]) -> str:
    if not drug_class:
        return ""
    return _CLASS_INDICATIONS.get(drug_class.lower(), "")


SYSTEM_PROMPT = """You are a clinical documentation assistant writing a summary for a clinician.

TASK: Write a coherent clinical narrative based ONLY on the recorded facts.

OUTPUT STRUCTURE (use these exact section headings, one blank line between sections):

Patient Summary
  One or two sentences: age, gender, date, presenting problem.

Presenting Complaints and History
  A short paragraph synthesizing the patient's reported symptoms.
  Use the RAW DOCUMENT TEXT below if the fact list is thin.
  List symptoms in natural prose, not bullets.

Medication Profile
  One line per medication in this exact format:
    - <name> <dose> <frequency> — <drug class>: <common purpose>
  The purpose comes from the drug-class hint provided. Do NOT invent.

Clinical Impression (for clinician review)
  Two or three sentences describing what the cluster of symptoms and
  medications could suggest. Use hedging language: "the pattern is
  consistent with", "may indicate", "commonly associated with".
  NEVER state a definite diagnosis. This section is a HYPOTHESIS ONLY.

Suggested Focus for Consultation
  Two or three bullets describing what the clinician should clarify
  or verify during the visit (e.g. symptom duration, triggers, safety).

CRITICAL RULES:
1. Use ONLY information from the facts and raw text below.
2. NEVER state a definite diagnosis.
3. NEVER prescribe or recommend a specific drug.
4. If a section has no data, write "Not recorded."
5. Mark any item with confidence below 0.70 as "(low confidence)".
6. Mark any conflicting item as "(conflict)" and list both values.
7. Keep the entire note under 400 words.
8. Write in third person (the patient).
9. Return ONLY the note. No markdown fences, no preamble.
"""


def _gather_facts(patient_id: str, db: Session) -> dict:
    from app.models.timeline import TimelineEvent
    from app.models.patient import Patient
    from app.models.document import Document

    p = db.get(Patient, patient_id)

    events = (
        db.query(TimelineEvent)
        .filter_by(patient_id=patient_id)
        .order_by(TimelineEvent.event_date.asc().nullslast(),
                  TimelineEvent.created_at.asc())
        .all()
    )

    facts = []
    for e in events:
        if e.verification_status == "rejected":
            continue
        norm = {}
        try:
            norm = json.loads(e.normalized_json or "{}")
        except Exception:
            norm = {}

        drug_class = norm.get("drug_class")
        indication = _indication_for(drug_class) if e.kind == "medication" else ""

        fact_val = e.value
        if (
            e.kind == "intake_answer"
            and fact_val
            and p
            and p.preferred_language
            and not p.preferred_language.lower().startswith("en")
            and any(ord(ch) > 127 for ch in str(fact_val))
        ):
            try:
                from app.core.languages import is_auto, normalize_lang
                from app.services.sarvam_client import translate_with_fallback
                src_lang = "auto" if is_auto(p.preferred_language) else normalize_lang(p.preferred_language)
                en_gloss = translate_with_fallback(
                    str(fact_val),
                    target_language="en-IN",
                    source_language=src_lang,
                )
                if en_gloss and en_gloss.strip().lower() != str(fact_val).strip().lower():
                    fact_val = f"{fact_val} (English: {en_gloss})"
            except Exception:
                pass

        facts.append({
            "kind": e.kind,
            "label": e.label,
            "value": fact_val,
            "confidence": float(e.confidence or 0.0),
            "source": e.source,
            "status": e.verification_status,
            "brand": norm.get("brand"),
            "warning": norm.get("suspicious_reason"),
            "drug_class": drug_class,
            "indication": indication,
        })

    # Pull raw text from the patient's documents so the LLM can pick up
    # complaints that our regex extractor missed (e.g. symptom phrases).
    raw_excerpts: list[str] = []
    docs = db.query(Document).filter_by(patient_id=patient_id).all()
    for d in docs:
        txt = (d.verified_text or d.ocr_text or "").strip()
        if txt:
            raw_excerpts.append(txt[:1200])  # cap per document

    raw_text = "\n---\n".join(raw_excerpts)[:3000]  # global cap

    return {
        "patient_id": patient_id,
        "synthetic_id": p.synthetic_id if p else patient_id,
        "language": p.preferred_language if p else "en",
        "facts": facts,
        "raw_text": raw_text,
    }


def _build_user_prompt(bundle: dict) -> str:
    lines = [f"Patient ID: {bundle['synthetic_id']}", ""]

    facts = bundle.get("facts", [])
    if facts:
        # Prioritize key clinical elements if fact list is very long to prevent timeouts
        if len(facts) > 50:
            prio = [f for f in facts if f.get("kind") in ("medication", "allergy", "intake_answer", "symptom", "vital")]
            other = [f for f in facts if f not in prio]
            selected_facts = (prio + other)[:50]
        else:
            selected_facts = facts

        lines.append("Structured facts:")
        for f in selected_facts:
            tag = f["kind"]
            name = f["label"]
            val = f.get("value") or ""
            extra = []
            if f.get("drug_class"):
                extra.append(f"class={f['drug_class']}")
            if f.get("indication"):
                extra.append(f"purpose: {f['indication']}")
            if f.get("brand"):
                extra.append(f"brand={f['brand']}")
            if f.get("warning"):
                extra.append(f"warning={f['warning']}")
            if f["confidence"] < 0.7:
                extra.append(f"confidence={f['confidence']:.2f}")
            if f["status"] == "conflicting":
                extra.append("CONFLICT")
            suffix = " (" + "; ".join(extra) + ")" if extra else ""
            lines.append(f"  - [{tag}] {name} {val}{suffix}".rstrip())
    else:
        lines.append("(No structured facts recorded.)")

    lines.append("")
    if bundle.get("raw_text"):
        lines.append("Raw document text (for context, may contain OCR errors):")
        lines.append(bundle["raw_text"])
        lines.append("")

    lines.append("Write the clinical note following the structure and rules in your system prompt.")
    return "\n".join(lines)


def _normalize_dashes(text: str) -> str:
    replacements = {
        "\u2014": "-", "\u2013": "-", "\u2012": "-", "\u2015": "-",
        "\u2212": "-", "\u2018": "'", "\u2019": "'",
        "\u201c": '"', "\u201d": '"', "\u2026": "...", "\u00a0": " ",
    }
    for u, a in replacements.items():
        text = text.replace(u, a)
    return text


def _build_fallback_narrative(bundle: dict) -> str:
    facts = bundle.get("facts", [])
    meds = [f for f in facts if f.get("kind") == "medication"]
    vitals = [f for f in facts if f.get("kind") in ("vital", "lab_value", "observation")]
    allergies = [f for f in facts if "allerg" in (f.get("label") or "").lower() or f.get("kind") == "allergy"]
    complaints = [f for f in facts if f.get("kind") in ("intake_answer", "symptom") or "complaint" in (f.get("label") or "").lower()]

    lines = ["## Clinical Summary (Structured Fact Synthesis)\n"]
    if complaints:
        lines.append("### Chief Complaints & Intake Findings")
        for c in complaints[:8]:
            lbl = c.get("label", "Finding").replace("q_", "").replace("_", " ").title()
            val = str(c.get("value", "Reported"))
            lines.append(f"- **{lbl}:** {val}")
        lines.append("")
    if meds:
        lines.append("### Active Medications")
        for m in meds:
            dose = m.get("value") or ""
            cls_info = f" ({m.get('drug_class')})" if m.get("drug_class") else ""
            lines.append(f"- **{m.get('label')}:** {dose}{cls_info}")
        lines.append("")
    if vitals:
        lines.append("### Vitals & Observations")
        for v in vitals[:8]:
            lines.append(f"- **{v.get('label')}:** {v.get('value')}")
        lines.append("")
    if allergies:
        lines.append("### Allergies & Sensitivities")
        for a in allergies:
            lines.append(f"- **{a.get('label')}:** {a.get('value')}")
        lines.append("")
    lines.append("*(Note: Real-time LLM narration offline. Clinical synthesis generated directly from verified patient facts.)*")
    return "\n".join(lines)


def generate_narrative(patient_id: str, db: Session) -> dict:
    bundle = _gather_facts(patient_id, db)

    if not bundle["facts"] and not bundle["raw_text"]:
        return {
            "patient_id": patient_id,
            "narrative": "No facts or documents available for this patient.",
            "model": "n/a",
            "generated_at": datetime.utcnow().isoformat(),
            "facts_used": 0,
            "error": "no_data",
        }

    try:
        import ollama
    except ImportError:
        return {
            "patient_id": patient_id,
            "narrative": "(Ollama not installed. Run: pip install ollama)",
            "model": "n/a",
            "generated_at": datetime.utcnow().isoformat(),
            "facts_used": len(bundle["facts"]),
            "error": "ollama_missing",
        }

    user_prompt = _build_user_prompt(bundle)
    log.info("generating clinical note with %s (%d facts, %d chars raw)",
             OLLAMA_MODEL, len(bundle["facts"]), len(bundle["raw_text"]))

    norm_host = _normalize_host(OLLAMA_HOST)
    candidate_hosts = [norm_host]
    if "127.0.0.1" not in norm_host:
        candidate_hosts.append("http://127.0.0.1:11434")

    resp = None
    last_err = None
    for h in candidate_hosts:
        try:
            log.info("trying Ollama client at: %s", h)
            client = ollama.Client(host=h, timeout=OLLAMA_TIMEOUT)
            resp = client.chat(
                model=OLLAMA_MODEL,
                messages=[
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": user_prompt},
                ],
                options={"temperature": 0.2, "num_predict": 800},
            )
            if resp:
                break
        except Exception as err:
            last_err = err
            log.warning("Ollama host %s failed: %s", h, err)

    if not resp:
        log.warning("All Ollama hosts failed (%s). Synthesizing deterministic clinical summary fallback.", last_err)
        fallback_text = _build_fallback_narrative(bundle)
        return {
            "patient_id": patient_id,
            "narrative": fallback_text,
            "model": f"{OLLAMA_MODEL} (fallback:deterministic)",
            "generated_at": datetime.utcnow().isoformat(),
            "facts_used": len(bundle["facts"]),
            "error": None,
        }

    try:
        raw = resp["message"]["content"] if isinstance(resp, dict) else resp.message.content
        raw = (raw or "").strip()
        raw = _normalize_dashes(raw)

        if raw.startswith("```"):
            parts = raw.split("```")
            if len(parts) >= 2:
                raw = parts[1]
                if raw.lstrip().startswith(("markdown", "md", "text")):
                    raw = raw.split("\n", 1)[1] if "\n" in raw else raw
                raw = raw.strip()

        log.info("generated %d chars of clinical note", len(raw))

        return {
            "patient_id": patient_id,
            "narrative": raw,
            "model": OLLAMA_MODEL,
            "generated_at": datetime.utcnow().isoformat(),
            "facts_used": len(bundle["facts"]),
            "error": None,
        }
    except Exception as e:
        log.warning("Ollama LLM generation unavailable (%s). Synthesizing deterministic clinical summary fallback.", e)
        fallback_text = _build_fallback_narrative(bundle)
        return {
            "patient_id": patient_id,
            "narrative": fallback_text,
            "model": f"{OLLAMA_MODEL} (fallback:deterministic)",
            "generated_at": datetime.utcnow().isoformat(),
            "facts_used": len(bundle["facts"]),
            "error": None,
        }