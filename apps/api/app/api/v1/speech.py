import os
import tempfile
import traceback
import logging
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel
from app.core.languages import is_auto, is_tts_supported, normalize_lang
from app.services.speech import transcribe_file
from app.services.sarvam_client import sarvam_tts, translate_with_fallback

log = logging.getLogger("medigraph.speech")
router = APIRouter(prefix="/speech", tags=["speech"])

ALLOWED = {
    "audio/webm", "audio/ogg", "audio/wav", "audio/x-wav",
    "audio/mp4", "audio/mpeg", "audio/m4a", "audio/x-m4a",
    "audio/flac", "audio/aac", "audio/opus", "video/webm",
}


@router.post("/transcribe")
async def transcribe(
    file: UploadFile = File(...),
    language: str | None = Form(None),
    mode: str = Form("transcribe"),
    auto_detect: bool = Form(True),
):
    raw_ct = (file.content_type or "").split(";")[0].strip().lower()
    log.info("incoming file: name=%r content_type=%r language=%r mode=%r auto_detect=%s",
             file.filename, file.content_type, language, mode, auto_detect)

    if raw_ct and raw_ct not in ALLOWED:
        raise HTTPException(415, f"unsupported content-type: {file.content_type}")

    lang = None
    if language and not is_auto(language):
        # If auto_detect is True and caller only sent a fallback, still let Saaras auto-detect;
        # when caller explicitly disables auto_detect (or passes a locked language), forward the hint.
        if not auto_detect:
            lang = normalize_lang(language)

    allowed_modes = {"transcribe", "translate", "verbatim", "translit", "codemix"}
    chosen_mode = mode if mode in allowed_modes else "transcribe"

    raw = await file.read()
    log.info("received %d bytes", len(raw))
    if len(raw) < 1000:
        raise HTTPException(400, f"audio too small ({len(raw)} bytes)")

    suffix = ".webm"
    if file.filename and "." in file.filename:
        suffix = "." + file.filename.rsplit(".", 1)[-1]

    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(raw)
            tmp_path = tmp.name
        log.info("wrote temp file %s (%d bytes)", tmp_path, len(raw))
        result = transcribe_file(tmp_path, language=lang, mode=chosen_mode)
        log.info("transcribed via %s: %r confidence=%.3f lang=%s",
                 result.get("provider"), result.get("text"),
                 result.get("confidence", 0.0), result.get("language"))
        return result
    except HTTPException:
        raise
    except Exception as e:
        log.error("transcription failed: %s", e)
        log.error(traceback.format_exc())
        raise HTTPException(500, f"transcription failed: {type(e).__name__}: {e}")
    finally:
        if tmp_path:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass


class SpeakRequest(BaseModel):
    text: str
    language: str = "en"
    speaker: str | None = None
    translate_from: str | None = None


@router.post("/speak")
def speak(payload: SpeakRequest):
    """Synthesize speech audio (MP3) for medical intake prompts/replies via Sarvam TTS."""
    text = (payload.text or "").strip()
    if not text:
        raise HTTPException(400, "text cannot be empty")

    target_lang = normalize_lang(payload.language, default="en-IN")
    if is_auto(target_lang):
        target_lang = "en-IN"

    if not is_tts_supported(target_lang):
        raise HTTPException(
            422,
            detail=f"tts_unsupported_for_language:{target_lang}",
        )

    if payload.translate_from:
        src_lang = normalize_lang(payload.translate_from, default="en-IN")
        if src_lang != target_lang:
            translated = translate_with_fallback(
                text,
                target_language=target_lang,
                source_language=src_lang,
            )
            if translated:
                text = translated

    audio_bytes = sarvam_tts(
        text,
        language=target_lang,
        speaker=payload.speaker,
    )
    if not audio_bytes:
        raise HTTPException(503, "Sarvam TTS unavailable")
    return Response(content=audio_bytes, media_type="audio/mpeg")
