"""Tests for multilingual intake detection, localization, STT/TTS routing, and summary translation."""
from __future__ import annotations

import io
import json
import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi import FastAPI, HTTPException
from starlette.datastructures import Headers, UploadFile

API_DIR = Path(__file__).resolve().parents[1]
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

_TEST_DB_DIR = tempfile.mkdtemp(prefix="medigraph_multi_test_")
_TEST_DB_PATH = Path(_TEST_DB_DIR) / "test.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB_PATH.as_posix()}"

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.api.v1 import (  # noqa: E402
    intake_sessions,
    patients,
    questionnaires,
    speech,
    summary,
)
from app.core.languages import (  # noqa: E402
    is_tts_supported,
    normalize_lang,
    to_sarvam_locale,
    to_sarvam_stt_lang,
    to_whisper_lang,
)
from app.db.session import Base  # noqa: E402
from app.models import audit, document, fact, intake, patient, summary_draft, timeline  # noqa: F401,E402
from app.schemas.intake import (  # noqa: E402
    IntakeChatInitRequest,
    IntakeChatRequest,
    IntakeSessionCreate,
)
from app.schemas.patient import PatientCreate  # noqa: E402


def _run_coro_sync(coro):
    """Drive an async coroutine without creating an OS socketpair in restricted sandboxes."""
    try:
        while True:
            coro.send(None)
    except StopIteration as exc:
        return exc.value


@pytest.fixture()
def db_session(tmp_path):
    db_file = tmp_path / "test_multilingual.db"
    engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        future=True,
        connect_args={"check_same_thread": False},
    )
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)
    db = TestingSession()
    try:
        yield db
    finally:
        db.close()
        engine.dispose()


def test_fastapi_openapi_schema_compiles():
    app = FastAPI()
    for r in (
        patients.router,
        questionnaires.router,
        intake_sessions.router,
        speech.router,
        summary.router,
    ):
        app.include_router(r, prefix="/api/v1")
    schema = app.openapi()
    assert "/api/v1/speech/transcribe" in schema["paths"]
    assert "/api/v1/speech/speak" in schema["paths"]
    assert "/api/v1/intake-sessions/{session_id}/chat" in schema["paths"]
    assert "/api/v1/intake-ui-strings" in schema["paths"]


def test_language_registry_normalization_and_capabilities():
    assert normalize_lang("ta") == "ta-IN"
    assert normalize_lang("bn-IN") == "bn-IN"
    assert normalize_lang("or") == "od-IN"
    assert normalize_lang("ur") == "ur-IN"
    assert normalize_lang("auto") == "auto"
    assert to_sarvam_stt_lang("auto") == "unknown"
    assert to_sarvam_stt_lang("ta") == "ta-IN"
    assert to_sarvam_locale("mr") == "mr-IN"
    assert to_whisper_lang("auto") is None
    assert to_whisper_lang("ta-IN") == "ta"
    assert to_whisper_lang("od-IN") == "or"
    assert is_tts_supported("ta-IN") is True
    assert is_tts_supported("bn-IN") is True
    assert is_tts_supported("ur-IN") is False
    assert is_tts_supported("as-IN") is False


class _InMemUploadFile(UploadFile):
    def __init__(self, payload: bytes, filename: str, content_type: str):
        super().__init__(
            file=io.BytesIO(payload),
            filename=filename,
            headers=Headers({"content-type": content_type}),
        )
        self._payload = payload

    async def read(self, size: int = -1) -> bytes:
        return self._payload if size == -1 else self._payload[:size]


def test_speech_transcribe_accepts_auto_and_indic_languages():
    fake_payload = b"\x00" * 1500
    with patch("app.api.v1.speech.transcribe_file") as mock_transcribe:
        mock_transcribe.return_value = {
            "text": "எனக்கு மூன்று நாட்களாக காய்ச்சல்",
            "language": "ta",
            "language_code": "ta-IN",
            "language_probability": 0.96,
            "confidence": 0.96,
            "duration_s": 1.2,
            "provider": "sarvam:saaras:v4",
        }
        upload_auto = _InMemUploadFile(fake_payload, "clip.webm", "audio/webm")
        body = _run_coro_sync(
            speech.transcribe(file=upload_auto, language="auto", mode="transcribe", auto_detect=True)
        )
        assert body["language_code"] == "ta-IN"
        assert mock_transcribe.call_args.kwargs["language"] is None

        upload_locked = _InMemUploadFile(fake_payload, "clip.webm", "audio/webm")
        _run_coro_sync(
            speech.transcribe(file=upload_locked, language="bn", mode="transcribe", auto_detect=False)
        )
        assert mock_transcribe.call_args.kwargs["language"] == "bn-IN"


def test_speech_speak_translates_any_supported_language_and_flags_unsupported():
    with (
        patch("app.api.v1.speech.translate_with_fallback", return_value="நன்றி, பதிவு செய்யப்பட்டது.") as mock_tr,
        patch("app.api.v1.speech.sarvam_tts", return_value=b"FAKE_MP3") as mock_tts,
    ):
        resp = speech.speak(
            speech.SpeakRequest(text="Thank you, noted.", language="ta-IN", translate_from="en")
        )
        assert resp.status_code == 200
        assert resp.body == b"FAKE_MP3"
        mock_tr.assert_called_once()
        mock_tts.assert_called_once()

    with pytest.raises(HTTPException) as exc_info:
        speech.speak(speech.SpeakRequest(text="شکریہ", language="ur-IN"))
    assert exc_info.value.status_code == 422
    assert "tts_unsupported_for_language" in str(exc_info.value.detail)


def test_multilingual_intake_chat_detects_language_and_persists_canonical_answers(db_session):
    p = patients.create_patient(
        PatientCreate(synthetic_id="SYN-MULTI-1", preferred_language="en"),
        db=db_session,
    )
    s = intake_sessions.create_session(
        p.id,
        IntakeSessionCreate(language="auto"),
        db=db_session,
    )
    init_res = intake_sessions.init_chat_intake(
        s.id,
        IntakeChatInitRequest(mode="brief", language="auto"),
        db=db_session,
    )
    assert "any language" in init_res.reply.lower()

    fake_llm_json = json.dumps(
        {
            "detected_language": "ta-IN",
            "reply": "புரிந்தது, உங்களுக்கு 3 நாட்களாக காய்ச்சல் உள்ளது. இது எவ்வளவு தீவிரமாக உள்ளது?",
            "extracted_answers": {
                "q_cc_main": "எனக்கு காய்ச்சல் மற்றும் தலைவலி உள்ளது",
                "q_cc_duration": {"value": "3", "unit": "days"},
                "q_hpi_associated": ["fever", "headache"],
            },
        },
        ensure_ascii=False,
    )

    with (
        patch("app.services.intake_assistant.sarvam_chat", return_value=fake_llm_json),
        patch(
            "app.services.intake_localization.translate_with_fallback",
            side_effect=lambda txt, target_language, source_language="en-IN": f"[{target_language}] {txt}",
        ),
    ):
        data = intake_sessions.chat_intake(
            s.id,
            IntakeChatRequest(
                message="எனக்கு 3 நாட்களாக காய்ச்சல் மற்றும் தலைவலி உள்ளது",
                history=[],
                mode="brief",
                language="auto",
                stt_language="ta-IN",
                source="voice",
            ),
            db=db_session,
        )

    assert data.detected_language == "ta-IN"
    assert data.language == "ta-IN"
    assert data.tts_supported is True
    assert "காய்ச்சல்" in data.reply
    assert data.extracted_answers["q_cc_duration"] == {"value": "3", "unit": "days"}
    assert data.extracted_answers["q_hpi_associated"] == ["fever", "headache"]
    assert data.active_question is not None
    assert data.active_question.id == "q_cc_severity"
    assert data.active_question.text.startswith("[ta-IN]")
    assert data.active_question.options[0].label.startswith("[ta-IN]")

    p_after = patients.get_patient(p.id, db=db_session)
    assert p_after.preferred_language == "ta-IN"


def test_questionnaire_and_summary_support_non_hindi_languages(db_session):
    with patch(
        "app.services.intake_localization.translate_with_fallback",
        side_effect=lambda txt, target_language, source_language="en-IN": f"[{target_language}] {txt}",
    ):
        q_res = questionnaires.get_questionnaire("gm_v1", lang="bn", mode="brief")
    assert q_res["language"] == "bn-IN"
    assert q_res["name"].startswith("[bn-IN]")

    p = patients.create_patient(
        PatientCreate(synthetic_id="SYN-MULTI-2", preferred_language="bn-IN"),
        db=db_session,
    )
    with (
        patch(
            "app.services.clinical_summary_generator.generate_narrative",
            return_value={
                "patient_id": p.id,
                "narrative": "Patient Summary\nThe patient reports fever for 3 days.",
                "model": "medgemma:4b",
                "generated_at": "2026-12-08T00:00:00",
                "facts_used": 1,
                "error": None,
            },
        ),
        patch(
            "app.services.sarvam_client.translate_with_fallback",
            return_value="রোগীর সারাংশ\nরোগীর ৩ দিন ধরে জ্বর রয়েছে।",
        ),
    ):
        s_data = summary.generate_ai_summary(p.id, actor="system", db=db_session)
    assert s_data["language"] == "bn-IN"
    assert "Patient Summary" in s_data["narrative"]
    assert "রোগীর" in s_data["narrative_patient"]
