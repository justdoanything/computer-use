import logging

from fastapi import APIRouter, HTTPException

from app.schemas.task import PlannerRequest, PlannerResponse
from app.services.planner_service import PlannerService

logger = logging.getLogger("app.routers.planner")
router = APIRouter(prefix="/planner", tags=["planner"])


@router.post("/generate", response_model=PlannerResponse)
def generate(payload: PlannerRequest):
    logger.info("POST /planner/generate — prompt=%r", payload.prompt[:80])
    try:
        result = PlannerService().generate(payload.prompt, mode=payload.mode)
        return result
    except RuntimeError as e:
        logger.error("플래너 오류 — %s", e)
        raise HTTPException(status_code=500, detail=str(e))
