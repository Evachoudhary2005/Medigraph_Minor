from fastapi import APIRouter, HTTPException, Query
from app.core.languages import is_auto, normalize_lang, to_short_lang
from app.data.questionnaire_gm import REGISTRY
from app.services.intake_localization import localize_questionnaire_sections, localize_text

router = APIRouter(prefix="/questionnaires", tags=["questionnaires"])


@router.get("/{questionnaire_id}")
def get_questionnaire(
    questionnaire_id: str,
    lang: str = Query("en"),
    mode: str = Query("full", pattern="^(full|brief|returning)$"),
):
    """Return a questionnaire localized for any supported language."""
    if questionnaire_id == "gm_v1":
        key = {
            "full": "gm_v1",
            "brief": "gm_v1_brief",
            "returning": "gm_v1_returning",
        }[mode]
    else:
        key = questionnaire_id

    q = REGISTRY.get(key)
    if not q:
        raise HTTPException(404, "questionnaire not found")

    target_lang = "en-IN" if is_auto(lang) else normalize_lang(lang)
    short = to_short_lang(target_lang)
    if short in ("en", "hi"):
        name = q.get(f"name_{short}") or q["name_en"]
        sections = q["sections"]
    else:
        name = localize_text(q["name_en"], target_lang, q.get("name_hi"))
        sections = localize_questionnaire_sections(q["sections"], target_lang)

    return {
        "id": q["id"],
        "name": name,
        "language": target_lang,
        "mode": mode,
        "sections": sections,
    }
