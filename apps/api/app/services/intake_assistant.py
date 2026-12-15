"""Conversational medical intake assistant powered by Sarvam AI.

Conducts multilingual patient intake across Indian and global languages using
sarvam-105b-conversations, extracts canonical structured answers aligned with
the MediGraph questionnaire schema, and localizes the active question + options
into the patient's active/detected language.
"""
from __future__ import annotations

import json
import logging
from typing import Any, Optional

from app.core.languages import (
    get_language_spec,
    is_auto,
    is_tts_supported,
    normalize_lang,
)
from app.data.questionnaire_gm import REGISTRY
from app.services.intake_localization import (
    TEMPLATES_EN,
    localize_template,
    localize_text,
)
from app.services.sarvam_client import get_chat_model, sarvam_chat

log = logging.getLogger("medigraph.intake_assistant")

_DURATION_UNITS = {"hours", "days", "weeks", "months", "years"}

_DURATION_PRESETS = [
    {"value": {"value": "1", "unit": "days"}, "label_en": "Since today (1 day)", "label_hi": "आज से (1 दिन)"},
    {"value": {"value": "2", "unit": "days"}, "label_en": "2 days", "label_hi": "2 दिन"},
    {"value": {"value": "3", "unit": "days"}, "label_en": "3 days", "label_hi": "3 दिन"},
    {"value": {"value": "1", "unit": "weeks"}, "label_en": "1 week", "label_hi": "1 सप्ताह"},
    {"value": {"value": "1", "unit": "months"}, "label_en": "1 month+", "label_hi": "1 महीना+"},
]


def _get_questionnaire_questions(questionnaire_id: str, mode: str) -> list[dict]:
    if questionnaire_id == "gm_v1":
        key = {
            "full": "gm_v1",
            "brief": "gm_v1_brief",
            "returning": "gm_v1_returning",
        }.get(mode, "gm_v1_brief")
    else:
        key = questionnaire_id
    q = REGISTRY.get(key) or REGISTRY["gm_v1_brief"]
    questions: list[dict] = []
    for sec in q.get("sections", []):
        for item in sec.get("questions", []):
            questions.append(item)
    return questions


def _is_visible(question: dict, answers: dict[str, Any]) -> bool:
    cond = question.get("visible_if")
    if not cond:
        return True
    return str(answers.get(cond["question_id"])) == str(cond["equals"])


def _is_answered(val: Any) -> bool:
    if val is None:
        return False
    if isinstance(val, str):
        return bool(val.strip())
    if isinstance(val, list):
        return len(val) > 0
    if isinstance(val, dict):
        return bool(str(val.get("value", "")).strip())
    return True


def _compute_progress(questions: list[dict], answers: dict[str, Any]) -> tuple[list[dict], list[str], int, int]:
    visible = [q for q in questions if _is_visible(q, answers)]
    missing = [q["id"] for q in visible if not _is_answered(answers.get(q["id"]))]
    total = len(visible)
    completed = total - len(missing)
    return visible, missing, completed, total


def _build_active_question(question: Optional[dict], language: str) -> Optional[dict]:
    if not question:
        return None
    target_lang = "en-IN" if is_auto(language) else normalize_lang(language)
    qtype = question["type"]
    options: list[dict] = []
    if qtype in ("single_choice", "multi_choice"):
        for opt in question.get("options", []):
            options.append({
                "value": opt["value"],
                "label": localize_text(opt["label_en"], target_lang, opt.get("label_hi")),
                "label_en": opt["label_en"],
                "label_hi": opt["label_hi"],
            })
    elif qtype == "yes_no":
        options = [
            {
                "value": "yes",
                "label": localize_template("yes", target_lang),
                "label_en": "Yes",
                "label_hi": "हाँ",
            },
            {
                "value": "no",
                "label": localize_template("no", target_lang),
                "label_en": "No",
                "label_hi": "नहीं",
            },
        ]
    elif qtype == "duration":
        for p in _DURATION_PRESETS:
            options.append({
                "value": p["value"],
                "label": localize_text(p["label_en"], target_lang, p.get("label_hi")),
                "label_en": p["label_en"],
                "label_hi": p["label_hi"],
            })

    return {
        "id": question["id"],
        "type": qtype,
        "text": localize_text(question["text_en"], target_lang, question.get("text_hi")),
        "text_en": question["text_en"],
        "text_hi": question["text_hi"],
        "options": options,
    }


def _validate_single_value(q: dict, val: Any) -> Any:
    """Validate and coerce a single answer value against a questionnaire item."""
    if val is None:
        return None
    qtype = q["type"]

    if qtype == "text":
        txt = str(val).strip()
        if not txt:
            return None
        if txt.lower() in (q["text_en"].strip().lower(), q["text_hi"].strip().lower()):
            return None
        return txt

    if qtype == "yes_no":
        s = str(val).strip().lower()
        if s in ("yes", "true", "haan", "ha", "ji", "ji haan", "हाँ", "हां", "ہاں", "جی ہاں"):
            return "yes"
        if s in ("no", "false", "nahi", "nahin", "na", "नहीं", "नही", "نہیں"):
            return "no"
        return None

    if qtype == "single_choice":
        valid_vals = {o["value"] for o in q.get("options", [])}
        s = str(val).strip()
        return s if s in valid_vals else None

    if qtype == "multi_choice":
        valid_vals = {o["value"] for o in q.get("options", [])}
        items = val if isinstance(val, list) else [val]
        picked = []
        for item in items:
            s = str(item).strip()
            if s in valid_vals and s not in picked:
                picked.append(s)
        return picked if picked else None

    if qtype == "duration":
        if isinstance(val, dict):
            num = str(val.get("value", "")).strip()
            unit = str(val.get("unit", "days")).strip().lower()
            if unit not in _DURATION_UNITS:
                unit = "days"
            if num:
                return {"value": num, "unit": unit}
    return None


def _validate_extracted(raw_answers: dict[str, Any], q_by_id: dict[str, dict]) -> dict[str, Any]:
    cleaned: dict[str, Any] = {}
    if not isinstance(raw_answers, dict):
        return cleaned
    for qid, val in raw_answers.items():
        q = q_by_id.get(qid)
        if not q:
            continue
        coerced = _validate_single_value(q, val)
        if coerced is not None:
            cleaned[qid] = coerced
    return cleaned


def _format_schema_for_prompt(questions: list[dict], current_answers: dict[str, Any]) -> str:
    lines: list[str] = []
    for q in questions:
        qid = q["id"]
        if not _is_visible(q, current_answers):
            continue
        cur = current_answers.get(qid)
        answered = _is_answered(cur)
        opts_desc = ""
        if q.get("options"):
            opts_desc = " | options: " + ", ".join(
                f"{o['value']} ({o['label_en']})" for o in q["options"]
            )
        elif q["type"] == "duration":
            opts_desc = ' | format: {"value": "<number>", "unit": "hours|days|weeks|months|years"}'
        elif q["type"] == "yes_no":
            opts_desc = ' | options: "yes", "no"'
        status = f"ANSWERED={json.dumps(cur, ensure_ascii=False)}" if answered else "UNANSWERED"
        lines.append(f"- {qid} [{q['type']}]: {q['text_en']}{opts_desc} -> {status}")
    return "\n".join(lines)


def build_initial_greeting(
    *,
    current_answers: dict[str, Any],
    questionnaire_id: str = "gm_v1",
    mode: str = "brief",
    language: str = "auto",
) -> dict[str, Any]:
    """Return the initial assistant greeting and the first unanswered question."""
    questions = _get_questionnaire_questions(questionnaire_id, mode)
    q_by_id = {q["id"]: q for q in questions}
    _, missing, completed, total = _compute_progress(questions, current_answers)

    auto_mode = is_auto(language)
    effective_lang = "en-IN" if auto_mode else normalize_lang(language)

    if not missing:
        reply = localize_template("greeting_done", effective_lang)
        return {
            "reply": reply,
            "extracted_answers": {},
            "active_question": None,
            "missing_questions": [],
            "completed_count": completed,
            "total_count": total,
            "ready_to_complete": True,
            "model": "sarvam:intake-init",
            "language": effective_lang,
            "detected_language": None if auto_mode else effective_lang,
            "tts_supported": is_tts_supported(effective_lang),
        }

    first_q = q_by_id[missing[0]]
    q_txt = localize_text(first_q["text_en"], effective_lang, first_q.get("text_hi"))

    if mode == "returning":
        intro = localize_template("greeting_returning", effective_lang)
    elif auto_mode:
        intro = TEMPLATES_EN["greeting_auto"]
    else:
        intro = localize_template("greeting_new", effective_lang)

    return {
        "reply": f"{intro}{q_txt}",
        "extracted_answers": {},
        "active_question": _build_active_question(first_q, effective_lang),
        "missing_questions": missing,
        "completed_count": completed,
        "total_count": total,
        "ready_to_complete": False,
        "model": "sarvam:intake-init",
        "language": effective_lang,
        "detected_language": None if auto_mode else effective_lang,
        "tts_supported": is_tts_supported(effective_lang),
    }


def run_intake_turn(
    *,
    message: str,
    history: list[dict[str, str]],
    current_answers: dict[str, Any],
    questionnaire_id: str = "gm_v1",
    mode: str = "brief",
    language: str = "auto",
    stt_language: Optional[str] = None,
    question_id: Optional[str] = None,
    selected_value: Any = None,
) -> dict[str, Any]:
    """Process one patient turn, detect language, extract answers, and localize next prompt."""
    questions = _get_questionnaire_questions(questionnaire_id, mode)
    q_by_id = {q["id"]: q for q in questions}

    direct_extracted: dict[str, Any] = {}
    if question_id and question_id in q_by_id and selected_value is not None:
        coerced = _validate_single_value(q_by_id[question_id], selected_value)
        if coerced is not None:
            direct_extracted[question_id] = coerced

    pre_merged = {**current_answers, **direct_extracted}
    _, missing_pre, _, _ = _compute_progress(questions, pre_merged)
    schema_text = _format_schema_for_prompt(questions, pre_merged)

    next_hint = ""
    if missing_pre:
        cur_q = q_by_id[missing_pre[0]]
        following_q = q_by_id[missing_pre[1]] if len(missing_pre) > 1 else None
        if following_q:
            next_hint = (
                f"The patient is replying to {cur_q['id']}. Extract their answer from the USER message "
                f"(plus any other fields they mentioned like duration/symptoms/conditions), "
                f"and then ask the NEXT question: {following_q['id']} ({following_q['text_en']})."
            )
        else:
            next_hint = (
                f"The patient is replying to the final question {cur_q['id']}. "
                f"Extract their answer from the USER message, then thank them and invite them "
                f"to attach a prescription or lab report (📎) or click Complete Intake."
            )
    else:
        next_hint = (
            "All questions are now answered! Thank the patient warmly and ask them to "
            "upload any prescription or lab report using the attach button if they have one, "
            "or tap 'Complete Intake' to finish."
        )

    fallback_lang = (
        normalize_lang(stt_language)
        if stt_language and not is_auto(stt_language)
        else ("en-IN" if is_auto(language) else normalize_lang(language))
    )
    spec = get_language_spec(fallback_lang)
    fallback_label = f"{spec.name} ({spec.code})" if spec else fallback_lang
    stt_hint = (
        f"Voice STT detected language hint: {normalize_lang(stt_language)}. "
        if stt_language and not is_auto(stt_language)
        else ""
    )

    lang_instruction = (
        f"{stt_hint}Detect the exact language, script, and style of the patient's latest USER message "
        "(e.g., English, Hindi Devanagari, Hinglish in Roman script, Urdu Nastaliq or Roman Urdu, "
        "Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Odia, Assamese, or any other language). "
        "Write 'reply' in the EXACT same language and script the patient used in their latest USER message "
        "(if they wrote/spoke in Tamil, reply in Tamil; if in Bengali, reply in Bengali; if in Romanized Hinglish/Urdu, "
        "reply naturally in that same Romanized style). "
        f"Only if the patient's latest message has no clear language (e.g., a bare number or button tap), respond in {fallback_label}. "
        "Always set 'detected_language' to the BCP-47 language code of the patient's message "
        "(e.g., 'en-IN', 'hi-IN', 'bn-IN', 'ta-IN', 'te-IN', 'mr-IN', 'gu-IN', 'kn-IN', 'ml-IN', 'pa-IN', 'od-IN', 'ur-IN', 'as-IN')."
    )

    system_prompt = (
        "You are MediGraph's conversational pre-consultation intake assistant powered by Sarvam AI.\n"
        "YOUR JOB:\n"
        "1. Extract ONLY what the PATIENT reported in their latest USER message into extracted_answers,\n"
        "   always mapping choice/yes_no/duration values to the canonical English schema values/format below.\n"
        "   NEVER copy the assistant's question text into extracted_answers.\n"
        "2. Reply empathetically in 1-2 short sentences, acknowledging what they shared and asking the NEXT unanswered question.\n"
        "3. NEVER diagnose, NEVER prescribe medication, and NEVER give medical advice.\n"
        f"4. {lang_instruction}\n"
        f"5. {next_hint}\n\n"
        "QUESTIONNAIRE SCHEMA & CURRENT STATUS:\n"
        f"{schema_text}\n\n"
        "OUTPUT FORMAT (valid JSON only, no markdown fences):\n"
        "{\n"
        '  "detected_language": "<BCP-47 code e.g. hi-IN, ta-IN, bn-IN, en-IN, ur-IN>",\n'
        '  "reply": "<short empathetic response + next question or upload/complete prompt in patient language>",\n'
        '  "extracted_answers": { "<question_id>": <value matching schema type/option values> }\n'
        "}\n"
        "Only include keys in extracted_answers that the patient actually provided or clarified in this message."
    )

    messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for turn in history[-8:]:
        role = turn.get("role")
        content = (turn.get("content") or "").strip()
        if role in ("user", "assistant") and content:
            messages.append({"role": role, "content": content})
    messages.append({"role": "user", "content": message.strip()})

    model_name = get_chat_model()
    raw = sarvam_chat(
        messages=messages,
        model=model_name,
        temperature=0.2,
        max_tokens=700,
        json_mode=True,
    )

    llm_extracted: dict[str, Any] = {}
    llm_detected_lang = ""
    reply = ""
    used_model = f"sarvam:{model_name}"

    if raw:
        try:
            parsed = json.loads(raw)
            reply = str(parsed.get("reply") or "").strip()
            llm_detected_lang = str(parsed.get("detected_language") or "").strip()
            llm_extracted = _validate_extracted(parsed.get("extracted_answers") or {}, q_by_id)
        except Exception as exc:
            log.warning("Failed to parse Sarvam intake JSON: %s", exc)

    if llm_detected_lang and not is_auto(llm_detected_lang):
        effective_lang = normalize_lang(llm_detected_lang)
    elif stt_language and not is_auto(stt_language):
        effective_lang = normalize_lang(stt_language)
    elif not is_auto(language):
        effective_lang = normalize_lang(language)
    else:
        effective_lang = "en-IN"

    extracted = {**llm_extracted, **direct_extracted}
    if missing_pre and missing_pre[0] not in extracted:
        expected_q = q_by_id[missing_pre[0]]
        if expected_q["type"] == "text" and message.strip():
            extracted[expected_q["id"]] = message.strip()
    merged_after = {**current_answers, **extracted}
    _, missing_after, completed_after, total_after = _compute_progress(questions, merged_after)
    next_q = q_by_id[missing_after[0]] if missing_after else None

    if not reply:
        used_model = "fallback:rule"

        if next_q:
            q_txt = localize_text(next_q["text_en"], effective_lang, next_q.get("text_hi"))
            noted = localize_template("fallback_noted", effective_lang)
            reply = f"{noted} {q_txt}"
        else:
            reply = localize_template("fallback_done", effective_lang)

    return {
        "reply": reply,
        "extracted_answers": extracted,
        "active_question": _build_active_question(next_q, effective_lang),
        "missing_questions": missing_after,
        "completed_count": completed_after,
        "total_count": total_after,
        "ready_to_complete": len(missing_after) == 0,
        "model": used_model,
        "language": effective_lang,
        "detected_language": effective_lang,
        "tts_supported": is_tts_supported(effective_lang),
    }
