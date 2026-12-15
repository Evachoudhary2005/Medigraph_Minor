"""Shared Sarvam AI client and environment loader.

Centralizes SARVAM_API_KEY loading, client initialization, chat completions,
and speech-to-text configuration without ever logging or hardcoding secrets.
"""
from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Any, Optional

log = logging.getLogger("medigraph.sarvam")


def _load_env_files() -> None:
    """Load .env files from repo root and apps/api if SARVAM_API_KEY is unset."""
    try:
        from dotenv import load_dotenv
    except ImportError:
        return

    candidates = (
        Path(__file__).resolve().parents[3] / ".env",
        Path(__file__).resolve().parents[2] / ".env",
    )
    for env_path in candidates:
        if env_path.exists():
            override = not bool(os.getenv("SARVAM_API_KEY", "").strip())
            load_dotenv(env_path, override=override)


_load_env_files()


def get_api_key() -> str:
    """Return the Sarvam API key from environment, loading .env if needed."""
    key = os.getenv("SARVAM_API_KEY", "").strip()
    if not key:
        _load_env_files()
        key = os.getenv("SARVAM_API_KEY", "").strip()
    return key


def get_chat_model() -> str:
    return os.getenv("SARVAM_CHAT_MODEL", "sarvam-105b-conversations").strip() or "sarvam-105b-conversations"


def get_stt_model() -> str:
    return os.getenv("SARVAM_STT_MODEL", "saaras:v4").strip() or "saaras:v4"


def get_tts_model() -> str:
    return os.getenv("SARVAM_TTS_MODEL", "bulbul:v3").strip() or "bulbul:v3"


def get_translate_model() -> str:
    return os.getenv("SARVAM_TRANSLATE_MODEL", "sarvam-translate:v1").strip() or "sarvam-translate:v1"


def get_sarvam_client():
    """Return an initialized SarvamAI client, or None if SARVAM_API_KEY is unset."""
    key = get_api_key()
    if not key:
        return None
    try:
        from sarvamai import SarvamAI
    except ImportError:
        log.warning("sarvamai package is not installed")
        return None
    return SarvamAI(api_subscription_key=key)


def strip_code_fences(raw: str) -> str:
    text = (raw or "").strip()
    if text.startswith("```"):
        parts = text.split("```")
        if len(parts) >= 2:
            text = parts[1]
            if text.lstrip().startswith(("json", "markdown", "md", "text")):
                text = text.split("\n", 1)[1] if "\n" in text else text
            text = text.strip()
    return text


def sarvam_chat(
    messages: list[dict[str, str]],
    *,
    model: Optional[str] = None,
    temperature: float = 0.2,
    max_tokens: int = 1200,
    json_mode: bool = False,
) -> Optional[str]:
    """Call Sarvam chat completions and return the assistant content string."""
    client = get_sarvam_client()
    if client is None:
        return None

    chosen_model = model or get_chat_model()
    kwargs: dict[str, Any] = {
        "model": chosen_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    if json_mode:
        kwargs["response_format"] = {"type": "json_object"}

    try:
        resp = client.chat.completions(**kwargs)
        choices = getattr(resp, "choices", None) or []
        if not choices:
            return None
        content = getattr(choices[0].message, "content", None) or ""
        return strip_code_fences(content) if json_mode else content.strip()
    except Exception as exc:
        log.warning("Sarvam chat completion failed (%s): %s", chosen_model, exc)
        return None


from app.core.languages import (
    get_tts_speaker,
    is_sarvam_translate_supported,
    is_tts_supported,
    to_sarvam_locale,
)


def _to_sarvam_locale(language: Optional[str]) -> str:
    return to_sarvam_locale(language, default="en-IN")


def sarvam_tts(
    text: str,
    *,
    language: str = "en",
    speaker: Optional[str] = None,
    model: Optional[str] = None,
) -> Optional[bytes]:
    """Synthesize speech audio (MP3 bytes) via Sarvam Bulbul TTS."""
    import base64

    client = get_sarvam_client()
    cleaned = (text or "").strip()
    if client is None or not cleaned:
        return None

    lang_code = _to_sarvam_locale(language)
    if not is_tts_supported(lang_code):
        log.info("Sarvam Bulbul TTS does not support language=%s; caller should use fallback", lang_code)
        return None

    chosen_model = model or get_tts_model()
    chosen_speaker = get_tts_speaker(lang_code, override=speaker)

    try:
        resp = client.text_to_speech.convert(
            text=cleaned[:2500],
            language_code=lang_code,
            speaker=chosen_speaker,
            model=chosen_model,
            output_audio_codec="mp3",
        )
        audios = getattr(resp, "audios", None) or []
        if not audios:
            return None
        return base64.b64decode(audios[0])
    except Exception as exc:
        log.warning("Sarvam TTS failed (%s, lang=%s): %s", chosen_model, lang_code, exc)
        return None


def _chunk_text(text: str, max_chars: int = 1800) -> list[str]:
    """Split long text on paragraph/newline/sentence boundaries without exceeding max_chars."""
    if len(text) <= max_chars:
        return [text]
    chunks: list[str] = []
    cur = ""
    for para in text.split("\n"):
        candidate = f"{cur}\n{para}".strip() if cur else para
        if len(candidate) <= max_chars:
            cur = candidate
            continue
        if cur:
            chunks.append(cur)
            cur = ""
        if len(para) <= max_chars:
            cur = para
        else:
            # Hard split on spaces if a single paragraph exceeds max_chars
            words = para.split(" ")
            for w in words:
                cand_w = f"{cur} {w}".strip() if cur else w
                if len(cand_w) <= max_chars:
                    cur = cand_w
                else:
                    if cur:
                        chunks.append(cur)
                    cur = w[:max_chars]
    if cur:
        chunks.append(cur)
    return chunks


def sarvam_translate(
    text: str,
    *,
    target_language: str = "hi",
    source_language: str = "en",
    model: Optional[str] = None,
) -> Optional[str]:
    """Translate text via Sarvam Translate, chunking safely past the 2000-char limit."""
    client = get_sarvam_client()
    cleaned = (text or "").strip()
    if client is None or not cleaned:
        return None

    src_code = "auto" if source_language == "auto" else _to_sarvam_locale(source_language)
    tgt_code = _to_sarvam_locale(target_language)
    if src_code == tgt_code:
        return cleaned
    if not is_sarvam_translate_supported(tgt_code):
        return None

    chosen_model = model or get_translate_model()
    chunks = _chunk_text(cleaned, max_chars=1800)
    translated_parts: list[str] = []
    try:
        for chunk in chunks:
            resp = client.text.translate(
                input=chunk,
                source_language_code=src_code,
                target_language_code=tgt_code,
                model=chosen_model,
            )
            translated = getattr(resp, "translated_text", None)
            if not translated:
                return None
            translated_parts.append(translated.strip())
        return "\n".join(translated_parts)
    except Exception as exc:
        log.warning("Sarvam translate failed (%s, target=%s): %s", chosen_model, tgt_code, exc)
        return None


def translate_with_fallback(
    text: str,
    *,
    target_language: str,
    source_language: str = "en",
) -> Optional[str]:
    """Translate text using Sarvam-Translate v1 for Indic languages, or Sarvam Chat otherwise."""
    cleaned = (text or "").strip()
    if not cleaned:
        return None
    if target_language == source_language:
        return cleaned

    if is_sarvam_translate_supported(target_language):
        res = sarvam_translate(
            cleaned,
            target_language=target_language,
            source_language=source_language,
        )
        if res:
            return res

    # Fallback via Sarvam Chat for non-Indic languages (e.g., Spanish, Arabic, French)
    out = sarvam_chat(
        messages=[
            {
                "role": "system",
                "content": (
                    f"Translate the user's medical/UI text accurately into language '{target_language}'. "
                    "Preserve meaning, numbers, and formatting. Return ONLY the translated text."
                ),
            },
            {"role": "user", "content": cleaned},
        ],
        temperature=0.1,
        max_tokens=1500,
    )
    return out or None
