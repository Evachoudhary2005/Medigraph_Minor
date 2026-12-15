"""Centralized multilingual language registry and normalization helpers.

Aligns MediGraph's intake pipeline with Sarvam AI (Saaras v4 STT, Bulbul v3 TTS,
Sarvam-Translate v1, and Sarvam-105B) plus local Whisper fallback.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional


@dataclass(frozen=True)
class LanguageSpec:
    code: str                # Canonical BCP-47 tag (e.g. "hi-IN", "en-IN", "ta-IN")
    short: str               # Short ISO code used in UI/legacy fields (e.g. "hi", "en", "ta")
    name: str                # English display name
    native_name: str         # Native script display name
    stt_code: str            # Sarvam Saaras v4 language_code
    whisper_code: Optional[str]  # faster-whisper ISO-639-1 code (or None for auto)
    tts_code: Optional[str]  # Sarvam Bulbul v3 language_code (None if unsupported by Bulbul v3)
    default_speaker: str     # Default Bulbul v3 speaker when tts_code is set
    translate_code: Optional[str]  # Sarvam-Translate v1 target code (None if non-Indic)


SUPPORTED_LANGUAGES: tuple[LanguageSpec, ...] = (
    LanguageSpec("en-IN", "en", "English", "English", "en-IN", "en", "en-IN", "ishita", "en-IN"),
    LanguageSpec("hi-IN", "hi", "Hindi", "हिन्दी", "hi-IN", "hi", "hi-IN", "ritu", "hi-IN"),
    LanguageSpec("bn-IN", "bn", "Bengali", "বাংলা", "bn-IN", "bn", "bn-IN", "roopa", "bn-IN"),
    LanguageSpec("ta-IN", "ta", "Tamil", "தமிழ்", "ta-IN", "ta", "ta-IN", "kavitha", "ta-IN"),
    LanguageSpec("te-IN", "te", "Telugu", "తెలుగు", "te-IN", "te", "te-IN", "kavitha", "te-IN"),
    LanguageSpec("mr-IN", "mr", "Marathi", "मराठी", "mr-IN", "mr", "mr-IN", "ritu", "mr-IN"),
    LanguageSpec("gu-IN", "gu", "Gujarati", "ગુજરાતી", "gu-IN", "gu", "gu-IN", "pooja", "gu-IN"),
    LanguageSpec("kn-IN", "kn", "Kannada", "ಕನ್ನಡ", "kn-IN", "kn", "kn-IN", "kavya", "kn-IN"),
    LanguageSpec("ml-IN", "ml", "Malayalam", "മലയാളം", "ml-IN", "ml", "ml-IN", "priya", "ml-IN"),
    LanguageSpec("pa-IN", "pa", "Punjabi", "ਪੰਜਾਬੀ", "pa-IN", "pa", "pa-IN", "simran", "pa-IN"),
    LanguageSpec("od-IN", "od", "Odia", "ଓଡ଼ିଆ", "od-IN", "or", "od-IN", "ishita", "od-IN"),
    # Supported by Saaras v4 STT + Sarvam-Translate v1 + Sarvam-105B (TTS uses browser fallback)
    LanguageSpec("ur-IN", "ur", "Urdu", "اردو", "ur-IN", "ur", None, "ritu", "ur-IN"),
    LanguageSpec("as-IN", "as", "Assamese", "অসমীয়া", "as-IN", "as", None, "ishita", "as-IN"),
    LanguageSpec("ne-IN", "ne", "Nepali", "नेपाली", "ne-IN", "ne", None, "ritu", "ne-IN"),
    LanguageSpec("kok-IN", "kok", "Konkani", "कोंकणी", "kok-IN", None, None, "ritu", "kok-IN"),
    LanguageSpec("ks-IN", "ks", "Kashmiri", "کٲشُر", "ks-IN", None, None, "ritu", "ks-IN"),
    LanguageSpec("sd-IN", "sd", "Sindhi", "سنڌي", "sd-IN", "sd", None, "ritu", "sd-IN"),
    LanguageSpec("sa-IN", "sa", "Sanskrit", "संस्कृतम्", "sa-IN", "sa", None, "ritu", "sa-IN"),
    LanguageSpec("mai-IN", "mai", "Maithili", "मैथिली", "mai-IN", None, None, "ritu", "mai-IN"),
    LanguageSpec("doi-IN", "doi", "Dogri", "डोगरी", "doi-IN", None, None, "ritu", "doi-IN"),
    LanguageSpec("mni-IN", "mni", "Manipuri", "মৈতৈলোন্", "mni-IN", None, None, "ishita", "mni-IN"),
    LanguageSpec("brx-IN", "brx", "Bodo", "बड़ो", "brx-IN", None, None, "ritu", "brx-IN"),
    LanguageSpec("sat-IN", "sat", "Santali", "ᱥᱟᱱᱛᱟᱲᱤ", "sat-IN", None, None, "ishita", "sat-IN"),
)

_BY_CODE: dict[str, LanguageSpec] = {}
for _spec in SUPPORTED_LANGUAGES:
    _BY_CODE[_spec.code.lower()] = _spec
    _BY_CODE[_spec.short.lower()] = _spec

# Common aliases (ISO 639-1/2/3 & regional tags)
_ALIASES: dict[str, str] = {
    "en-us": "en-IN",
    "en-gb": "en-IN",
    "or": "od-IN",
    "or-in": "od-IN",
    "hi-latn": "hi-IN",
    "hinglish": "hi-IN",
    "ur-pk": "ur-IN",
    "bn-bd": "bn-IN",
    "pa-guru": "pa-IN",
}


def is_auto(language: Optional[str]) -> bool:
    if not language:
        return True
    return language.strip().lower() in ("auto", "unknown", "detect")


def normalize_lang(language: Optional[str], default: str = "en-IN") -> str:
    """Return canonical BCP-47 code when known, or normalized tag / 'auto'."""
    if is_auto(language):
        return "auto" if language and language.strip().lower() == "auto" else default
    raw = (language or "").strip()
    low = raw.lower()
    if low in _ALIASES:
        return _ALIASES[low]
    if low in _BY_CODE:
        return _BY_CODE[low].code
    base = low.split("-")[0]
    if base in _ALIASES:
        return _ALIASES[base]
    if base in _BY_CODE:
        return _BY_CODE[base].code
    # Preserve non-Indic BCP-47 or ISO tags (e.g. "es", "fr-FR", "ar")
    return raw


def get_language_spec(language: Optional[str]) -> Optional[LanguageSpec]:
    if not language or is_auto(language):
        return None
    norm = normalize_lang(language)
    return _BY_CODE.get(norm.lower())


def to_short_lang(language: Optional[str], default: str = "en") -> str:
    if not language or is_auto(language):
        return default
    spec = get_language_spec(language)
    if spec:
        return spec.short
    return language.strip().split("-")[0].lower() or default


def to_sarvam_stt_lang(language: Optional[str]) -> str:
    """Return Sarvam Saaras v4 language_code ('unknown' for auto-detect)."""
    if is_auto(language):
        return "unknown"
    spec = get_language_spec(language)
    return spec.stt_code if spec else "unknown"


def to_sarvam_locale(language: Optional[str], default: str = "en-IN") -> str:
    """Return a Sarvam BCP-47 locale (e.g., hi-IN, ta-IN, bn-IN, en-IN)."""
    if not language or is_auto(language):
        return default
    spec = get_language_spec(language)
    if spec:
        return spec.code
    raw = language.strip()
    return raw if "-" in raw else default


def to_whisper_lang(language: Optional[str]) -> Optional[str]:
    """Return faster-whisper ISO-639-1 code, or None for auto-detection."""
    if is_auto(language):
        return None
    spec = get_language_spec(language)
    if spec:
        return spec.whisper_code
    base = (language or "").strip().split("-")[0].lower()
    return base if base and base not in ("auto", "unknown") else None


def is_tts_supported(language: Optional[str]) -> bool:
    spec = get_language_spec(language)
    return bool(spec and spec.tts_code)


def get_tts_speaker(language: Optional[str], override: Optional[str] = None) -> str:
    if override and override.strip():
        return override.strip()
    spec = get_language_spec(language)
    return spec.default_speaker if spec else "ishita"


def is_sarvam_translate_supported(language: Optional[str]) -> bool:
    spec = get_language_spec(language)
    return bool(spec and spec.translate_code)


def is_english(language: Optional[str]) -> bool:
    if not language or is_auto(language):
        return False
    return to_short_lang(language) == "en"
