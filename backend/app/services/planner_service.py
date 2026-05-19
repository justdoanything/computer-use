import logging

from app.schemas.task import PlannerResponse, TaskStep
from app.services.llm_factory import get_llm_client

logger = logging.getLogger("app.planner")


class PlannerService:
    def generate(self, prompt: str) -> PlannerResponse:
        logger.info("플랜 생성 시작 — prompt=%r", prompt[:100])
        client = get_llm_client()
        raw = client.plan_tasks(prompt)
        steps = [TaskStep(**s) for s in raw.get("steps", [])]
        result = PlannerResponse(
            name=raw.get("name", "Untitled Task"),
            description=raw.get("description", ""),
            steps=steps,
        )
        logger.info(
            "플랜 생성 완료 — name=%r steps=%d",
            result.name, len(result.steps),
        )
        for s in result.steps:
            logger.debug("  step %d [%s] %s params=%s", s.order, s.command_type, s.description, s.parameters)
        return result
