"""Speech-to-text powered by Sarvam AI (Saaras v4), with local Whisper fallback.

Supports English, Hindi, Hinglish/code-mixed speech, and auto-detection across
Indian languages via Sarvam's speech_to_text.transcribe API.
"""
from __future__ import annotations

import logging
import math
import os
import threading
from pathlib import Path
from typing import Optional

from app.services.sarvam_client import get_sarvam_client, get_stt_model

logger = logging.getLogger("medigraph.speech")

# Silence the Hugging Face symlink warning on Windows (cosmetic only)
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

_whisper_model = None
_whisper_lock = threading.Lock()
_WHISPER_SIZE = "small"

_LANG_TO_SARVAM = {
    "en": "en-IN",
    "en-in": "en-IN",
    "hi": "hi-IN",
    "hi-in": "hi-IN",
}

_EXT_TO_CODEC = {
    ".wav": "wav",
    ".webm": "webm",
    ".ogg": "ogg",
    ".opus": "opus",
    ".mp3": "mp3",
    ".mp4": "mp4",
    ".m4a": "x-m4a",
    ".flac": "flac",
    ".aac": "aac",
}

_EXT_TO_MIME = {
    ".wav": "audio/wav",
    ".webm": "audio/webm",
    ".ogg": "audio/ogg",
    ".opus": "audio/opus",
    ".mp3": "audio/mpeg",
    ".mp4": "audio/mp4",
    ".m4a": "audio/m4a",
    ".flac": "audio/flac",
    ".aac": "audio/aac",
}


def _to_sarvam_lang(language: Optional[str]) -> str:
    if not language:
        return "unknown"
    norm = language.strip().lower()
    if norm in _LANG_TO_SARVAM:
        return _LANG_TO_SARVAM[norm]
    if "-" in language:
        return language
    return "unknown"


def _from_sarvam_lang(language_code: Optional[str], fallback: Optional[str]) -> str:
    if not language_code or language_code == "unknown":
        return fallback or "en"
    return language_code.split("-")[0].lower()


def _transcribe_with_sarvam(path: str, language: Optional[str] = None, mode: str = "transcribe") -> Optional[dict]:
    client = get_sarvam_client()
    if client is None:
        return None

    ext = Path(path).suffix.lower()
    codec = _EXT_TO_CODEC.get(ext)
    mime = _EXT_TO_MIME.get(ext, "application/octet-stream")
    sarvam_lang = _to_sarvam_lang(language)
    model = get_stt_model()

    with open(path, "rb") as audio_file:
        kwargs = {
            "file": (Path(path).name, audio_file, mime),
            "model": model,
            "mode": mode,
            "language_code": sarvam_lang,
        }
        if codec:
            kwargs["input_audio_codec"] = codec
        resp = client.speech_to_text.transcribe(**kwargs)

    text = (getattr(resp, "transcript", None) or "").strip()
    detected_code = getattr(resp, "language_code", None)
    prob = float(getattr(resp, "language_probability", None) or (0.95 if text else 0.0))

    return {
        "text": text,
        "language": _from_sarvam_lang(detected_code, language),
        "language_code": detected_code or sarvam_lang,
        "language_probability": prob,
        "confidence": prob if text else 0.0,
        "duration_s": 0.0,
        "provider": f"sarvam:{model}",
    }


def _get_whisper_model():
    global _whisper_model
    if _whisper_model is None:
        with _whisper_lock:
            if _whisper_model is None:
                from faster_whisper import WhisperModel
                _whisper_model = WhisperModel(_WHISPER_SIZE, device="cpu", compute_type="int8")
    return _whisper_model


def _confidence_from_segments(segments) -> float:
    logprobs = [s.avg_logprob for s in segments if s.avg_logprob is not None]
    if not logprobs:
        return 0.0
    avg = sum(logprobs) / len(logprobs)
    return max(0.0, min(1.0, math.exp(avg)))


def _transcribe_with_whisper(path: str, language: Optional[str] = None) -> dict:
    model = _get_whisper_model()
    lang_short = language.split("-")[0].lower() if language else None
    segments, info = model.transcribe(
        path,
        language=lang_short,
        beam_size=1,
        vad_filter=True,
        vad_parameters={
            "threshold": 0.30,
            "min_silence_duration_ms": 500,
            "speech_pad_ms": 250,
        },
    )
    segments = list(segments)
    text = " ".join(s.text.strip() for s in segments).strip()

    if not text:
        logger.info("VAD filter returned empty audio; retrying with vad_filter=False")
        segments, info = model.transcribe(
            path,
            language=lang_short,
            beam_size=1,
            vad_filter=False,
        )
        segments = list(segments)
        text = " ".join(s.text.strip() for s in segments).strip()
    return {
        "text": text,
        "language": info.language,
        "language_probability": float(info.language_probability or 0.0),
        "confidence": _confidence_from_segments(segments),
        "duration_s": float(info.duration or 0.0),
        "provider": f"faster-whisper:{_WHISPER_SIZE}",
    }


def transcribe_file(path: str, language: Optional[str] = None, mode: str = "transcribe") -> dict:
    """Transcribe an audio file using Sarvam STT first, falling back to Whisper."""
    try:
        sarvam_res = _transcribe_with_sarvam(path, language=language, mode=mode)
        if sarvam_res is not None:
            return sarvam_res
    except Exception as exc:
        logger.warning("Sarvam STT failed, falling back to local Whisper: %s", exc)

    return _transcribe_with_whisper(path, language=language)
