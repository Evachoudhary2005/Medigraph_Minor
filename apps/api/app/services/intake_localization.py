"""Cached multilingual localization for questionnaire prompts, options, and intake templates."""
from __future__ import annotations

import json
import logging
import threading
from pathlib import Path
from typing import Any

from app.core.languages import is_auto, normalize_lang, to_short_lang
from app.services.sarvam_client import translate_with_fallback

log = logging.getLogger("medigraph.intake_localization")

_CACHE_DIR = Path(__file__).resolve().parents[2] / "data" / "i18n_cache"
_LOCK = threading.Lock()
_MEM_CACHE: dict[str, dict[str, str]] = {}

TEMPLATES_EN: dict[str, str] = {
    "greeting_new": (
        "Hello! I am your Sarvam medical intake assistant. "
        "You can speak, type, or tap the options below. "
    ),
    "greeting_auto": (
        "Hello! I am your Sarvam medical intake assistant. "
        "Speak or type in any language you are comfortable with — I will reply and speak back in your language. "
    ),
    "greeting_returning": "Welcome back! We have your prior records on file. ",
    "greeting_done": (
        "Your intake answers are already recorded! You can upload a prescription or lab report "
        "below for review, or complete your intake to generate your summary."
    ),
    "fallback_noted": "Thank you, I have noted that.",
    "fallback_done": (
        "Thank you! All intake questions are complete. You can attach a prescription or lab report "
        "below for review, or click Complete Intake."
    ),
    "yes": "Yes",
    "no": "No",
}

TEMPLATES_HI: dict[str, str] = {
    "greeting_new": (
        "नमस्ते! मैं सर्वम मेडिकल प्रवेश सहायक हूँ। "
        "आप बोलकर, लिखकर, या नीचे दिए गए विकल्प चुनकर उत्तर दे सकते हैं। "
    ),
    "greeting_returning": "वापसी पर स्वागत है! हमारे पास आपका पुराना रिकॉर्ड मौजूद है। ",
    "greeting_done": (
        "आपकी प्रवेश जानकारी पहले से दर्ज है। यदि आपके पास कोई पर्चा या लैब रिपोर्ट है तो "
        "नीचे 📎 से अपलोड करें, या रिपोर्ट तैयार करने के लिए 'प्रवेश पूर्ण करें' चुनें।"
    ),
    "fallback_noted": "धन्यवाद, मैंने यह दर्ज कर लिया है।",
    "fallback_done": (
        "धन्यवाद! सभी आवश्यक प्रश्न पूरे हो गए हैं। यदि आपके पास कोई पर्चा या लैब रिपोर्ट है तो "
        "📎 से अपलोड करें, या 'प्रवेश पूर्ण करें' पर क्लिक करें।"
    ),
    "yes": "हाँ (Yes)",
    "no": "नहीं (No)",
}


def _load_disk_cache(lang_code: str) -> dict[str, str]:
    if lang_code in _MEM_CACHE:
        return _MEM_CACHE[lang_code]
    path = _CACHE_DIR / f"{lang_code}.json"
    data: dict[str, str] = {}
    if path.exists():
        try:
            loaded = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                data = {str(k): str(v) for k, v in loaded.items()}
        except Exception as exc:
            log.warning("Failed to load i18n cache %s: %s", path, exc)
    _MEM_CACHE[lang_code] = data
    return data


def _save_disk_cache(lang_code: str, data: dict[str, str]) -> None:
    try:
        _CACHE_DIR.mkdir(parents=True, exist_ok=True)
        path = _CACHE_DIR / f"{lang_code}.json"
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception as exc:
        log.warning("Failed to persist i18n cache for %s: %s", lang_code, exc)


def localize_text(text_en: str, target_language: str, text_hi: str | None = None) -> str:
    """Translate an English string into target_language, using fast built-in paths and caching."""
    cleaned = (text_en or "").strip()
    if not cleaned:
        return ""
    if not target_language or is_auto(target_language):
        return cleaned

    norm = normalize_lang(target_language)
    short = to_short_lang(norm)
    if short == "en":
        return cleaned
    if short == "hi" and text_hi:
        return text_hi

    with _LOCK:
        cache = _load_disk_cache(norm)
        if cleaned in cache:
            return cache[cleaned]

    translated = translate_with_fallback(
        cleaned,
        target_language=norm,
        source_language="en-IN",
    )
    if translated:
        with _LOCK:
            cache = _load_disk_cache(norm)
            cache[cleaned] = translated
            _save_disk_cache(norm, cache)
        return translated
    return cleaned


def localize_template(key: str, target_language: str) -> str:
    if not target_language or is_auto(target_language):
        return TEMPLATES_EN.get(key, "")
    short = to_short_lang(target_language)
    if short == "en":
        return TEMPLATES_EN.get(key, "")
    if short == "hi" and key in TEMPLATES_HI:
        return TEMPLATES_HI[key]
    en_val = TEMPLATES_EN.get(key, "")
    if not en_val:
        return ""
    return localize_text(en_val, target_language)


def localize_questionnaire_sections(sections: list[dict[str, Any]], target_language: str) -> list[dict[str, Any]]:
    """Return a deep-copied list of questionnaire sections with localized labels."""
    norm = normalize_lang(target_language)
    short = to_short_lang(norm)
    out: list[dict[str, Any]] = []
    for sec in sections:
        sec_copy = dict(sec)
        sec_copy["title"] = (
            sec.get("title_hi") if short == "hi" and sec.get("title_hi")
            else localize_text(sec.get("title_en", ""), norm, sec.get("title_hi"))
        )
        new_qs = []
        for q in sec.get("questions", []):
            q_copy = dict(q)
            q_copy["text"] = localize_text(q.get("text_en", ""), norm, q.get("text_hi"))
            if q.get("options"):
                new_opts = []
                for opt in q["options"]:
                    opt_copy = dict(opt)
                    opt_copy["label"] = localize_text(
                        opt.get("label_en", ""),
                        norm,
                        opt.get("label_hi"),
                    )
                    new_opts.append(opt_copy)
                q_copy["options"] = new_opts
            new_qs.append(q_copy)
        sec_copy["questions"] = new_qs
        out.append(sec_copy)
    return out
