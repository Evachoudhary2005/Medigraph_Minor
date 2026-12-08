import json
from uuid import uuid4
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.models.patient import Patient
from app.models.intake import IntakeSession, IntakeAnswer
from app.schemas.intake import (
    IntakeSessionCreate,
    IntakeAnswerUpsert,
    IntakeSessionOut,
    IntakeAnswerOut,
    IntakeChatInitRequest,
    IntakeChatRequest,
    IntakeChatResponse,
)
from app.services.intake_assistant import build_initial_greeting, run_intake_turn

router = APIRouter(tags=["intake"])

def _session_out(s: IntakeSession) -> IntakeSessionOut:
    return IntakeSessionOut(
        id=s.id, patient_id=s.patient_id, questionnaire_id=s.questionnaire_id,
        language=s.language, status=s.status, started_at=s.started_at,
        completed_at=s.completed_at,
        answers=[IntakeAnswerOut(question_id=a.question_id,
                                 value=json.loads(a.value_json),
                                 source=a.source, confidence=a.confidence,
                                 updated_at=a.updated_at) for a in s.answers],
    )

@router.post("/patients/{patient_id}/intake-sessions", response_model=IntakeSessionOut)
def create_session(patient_id: str, payload: IntakeSessionCreate, db: Session = Depends(get_db)):
    p = db.get(Patient, patient_id)
    if not p:
        raise HTTPException(404, "patient not found")
    existing = (db.query(IntakeSession)
                  .filter_by(patient_id=patient_id, status="in_progress")
                  .order_by(IntakeSession.started_at.desc())
                  .first())
    if existing:
        return _session_out(existing)
    s = IntakeSession(
        id=str(uuid4()), patient_id=patient_id,
        questionnaire_id="gm_v1", language=payload.language,
    )
    db.add(s); db.commit(); db.refresh(s)
    return _session_out(s)

@router.get("/intake-sessions/{session_id}", response_model=IntakeSessionOut)
def get_session(session_id: str, db: Session = Depends(get_db)):
    s = db.get(IntakeSession, session_id)
    if not s:
        raise HTTPException(404, "session not found")
    return _session_out(s)

def _upsert_answer_row(
    db: Session,
    session_id: str,
    question_id: str,
    value,
    source: str = "touch",
    confidence: float | None = None,
) -> None:
    a = (
        db.query(IntakeAnswer)
        .filter_by(session_id=session_id, question_id=question_id)
        .first()
    )
    if a is None:
        a = IntakeAnswer(
            id=str(uuid4()),
            session_id=session_id,
            question_id=question_id,
            value_json=json.dumps(value, ensure_ascii=False),
            source=source,
            confidence=confidence,
        )
        db.add(a)
    else:
        a.value_json = json.dumps(value, ensure_ascii=False)
        a.source = source
        a.confidence = confidence


@router.put("/intake-sessions/{session_id}/answers/{question_id}", response_model=IntakeSessionOut)
def upsert_answer(session_id: str, question_id: str, payload: IntakeAnswerUpsert,
                  db: Session = Depends(get_db)):
    s = db.get(IntakeSession, session_id)
    if not s:
        raise HTTPException(404, "session not found")
    _upsert_answer_row(
        db,
        session_id=session_id,
        question_id=question_id,
        value=payload.value,
        source=payload.source,
        confidence=payload.confidence,
    )
    db.commit(); db.refresh(s)
    return _session_out(s)


def _answers_map(s: IntakeSession) -> dict:
    current_answers = {}
    for a in s.answers:
        try:
            current_answers[a.question_id] = json.loads(a.value_json)
        except Exception:
            current_answers[a.question_id] = a.value_json
    return current_answers


@router.post("/intake-sessions/{session_id}/chat/init", response_model=IntakeChatResponse)
def init_chat_intake(session_id: str, payload: IntakeChatInitRequest, db: Session = Depends(get_db)):
    s = db.get(IntakeSession, session_id)
    if not s:
        raise HTTPException(404, "session not found")

    lang = payload.language if payload.language in ("en", "hi") else (s.language or "en")
    mode = payload.mode if payload.mode in ("brief", "returning", "full") else "brief"
    turn = build_initial_greeting(
        current_answers=_answers_map(s),
        questionnaire_id=s.questionnaire_id or "gm_v1",
        mode=mode,
        language=lang,
    )
    return IntakeChatResponse(
        reply=turn["reply"],
        extracted_answers={},
        active_question=turn.get("active_question"),
        missing_questions=turn.get("missing_questions") or [],
        completed_count=turn.get("completed_count", 0),
        total_count=turn.get("total_count", 0),
        ready_to_complete=bool(turn.get("ready_to_complete")),
        model=turn["model"],
        session=_session_out(s),
    )


@router.post("/intake-sessions/{session_id}/chat", response_model=IntakeChatResponse)
def chat_intake(session_id: str, payload: IntakeChatRequest, db: Session = Depends(get_db)):
    s = db.get(IntakeSession, session_id)
    if not s:
        raise HTTPException(404, "session not found")
    if not payload.message.strip():
        raise HTTPException(400, "message cannot be empty")

    current_answers = _answers_map(s)
    lang = payload.language if payload.language in ("en", "hi") else (s.language or "en")
    mode = payload.mode if payload.mode in ("brief", "returning", "full") else "brief"
    src = "voice" if payload.source == "voice" else "chat"

    turn = run_intake_turn(
        message=payload.message,
        history=[{"role": m.role, "content": m.content} for m in payload.history],
        current_answers=current_answers,
        questionnaire_id=s.questionnaire_id or "gm_v1",
        mode=mode,
        language=lang,
        question_id=payload.question_id,
        selected_value=payload.selected_value,
    )

    for qid, val in (turn.get("extracted_answers") or {}).items():
        _upsert_answer_row(
            db,
            session_id=session_id,
            question_id=qid,
            value=val,
            source=src,
            confidence=0.95 if payload.question_id == qid else 0.92,
        )

    if turn.get("extracted_answers"):
        db.commit()
        db.refresh(s)

    return IntakeChatResponse(
        reply=turn["reply"],
        extracted_answers=turn.get("extracted_answers") or {},
        active_question=turn.get("active_question"),
        missing_questions=turn.get("missing_questions") or [],
        completed_count=turn.get("completed_count", 0),
        total_count=turn.get("total_count", 0),
        ready_to_complete=bool(turn.get("ready_to_complete")),
        model=turn["model"],
        session=_session_out(s),
    )

@router.post("/intake-sessions/{session_id}/complete", response_model=IntakeSessionOut)
def complete_session(session_id: str, db: Session = Depends(get_db)):
    s = db.get(IntakeSession, session_id)
    if not s:
        raise HTTPException(404, "session not found")
    s.status = "completed"
    s.completed_at = datetime.utcnow()
    db.commit(); db.refresh(s)
    return _session_out(s)