from datetime import datetime
from typing import Any
from pydantic import BaseModel


class IntakeSessionCreate(BaseModel):
    language: str = "en"


class IntakeAnswerUpsert(BaseModel):
    value: Any
    source: str = "touch"
    confidence: float | None = None


class IntakeAnswerOut(BaseModel):
    question_id: str
    value: Any
    source: str
    confidence: float | None
    updated_at: datetime


class IntakeSessionOut(BaseModel):
    id: str
    patient_id: str
    questionnaire_id: str
    language: str
    status: str
    started_at: datetime
    completed_at: datetime | None
    answers: list[IntakeAnswerOut] = []


class ActiveOptionOut(BaseModel):
    value: Any
    label: str
    label_en: str
    label_hi: str


class ActiveQuestionOut(BaseModel):
    id: str
    type: str
    text: str
    text_en: str
    text_hi: str
    options: list[ActiveOptionOut] = []


class IntakeChatMessage(BaseModel):
    role: str
    content: str


class IntakeChatInitRequest(BaseModel):
    mode: str = "brief"
    language: str = "en"


class IntakeChatRequest(BaseModel):
    message: str
    history: list[IntakeChatMessage] = []
    mode: str = "brief"
    language: str = "auto"
    stt_language: str | None = None
    source: str = "chat"
    question_id: str | None = None
    selected_value: Any = None


class IntakeChatResponse(BaseModel):
    reply: str
    extracted_answers: dict[str, Any] = {}
    active_question: ActiveQuestionOut | None = None
    missing_questions: list[str] = []
    completed_count: int = 0
    total_count: int = 0
    ready_to_complete: bool = False
    model: str
    language: str = "en-IN"
    detected_language: str | None = None
    tts_supported: bool = True
    session: IntakeSessionOut
