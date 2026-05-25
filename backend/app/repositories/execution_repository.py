from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.execution import Execution, ExecutionStep


class ExecutionRepository:
    def __init__(self, db: Session):
        self.db = db

    def list_executions(self) -> list[Execution]:
        stmt = select(Execution).order_by(Execution.started_at.desc())
        return list(self.db.execute(stmt).scalars().all())

    def get_execution(self, execution_id: int) -> Execution | None:
        stmt = (
            select(Execution)
            .options(selectinload(Execution.steps))
            .where(Execution.id == execution_id)
        )
        return self.db.execute(stmt).scalar_one_or_none()

    def create_execution(
        self,
        *,
        task_id: int | None,
        task_name: str,
        task_version: int | None,
        steps_snapshot: list[dict],
        mode: str = "browser",
    ) -> Execution:
        execution = Execution(
            task_id=task_id,
            task_name=task_name,
            task_version=task_version,
            mode=mode,
            steps_snapshot=steps_snapshot,
            status="running",
        )
        self.db.add(execution)
        self.db.flush()
        for step in steps_snapshot:
            self.db.add(
                ExecutionStep(
                    execution_id=execution.id,
                    order=step["order"],
                    description=step.get("description", ""),
                    command_type=step["command_type"],
                    parameters=step.get("parameters", {}),
                    status="pending",
                    logs=[],
                )
            )
        self.db.commit()
        self.db.refresh(execution)
        return execution

    def get_step(self, execution_id: int, order: int) -> ExecutionStep | None:
        stmt = select(ExecutionStep).where(
            ExecutionStep.execution_id == execution_id,
            ExecutionStep.order == order,
        )
        return self.db.execute(stmt).scalar_one_or_none()

    def update_step(
        self,
        step: ExecutionStep,
        *,
        status: str | None = None,
        logs: list | None = None,
        result: str | None = None,
        error: str | None = None,
        started: bool = False,
        finished: bool = False,
    ) -> ExecutionStep:
        if status is not None:
            step.status = status
        if logs is not None:
            step.logs = logs
        if result is not None:
            step.result = result
        if error is not None:
            step.error = error
        now = datetime.now(timezone.utc)
        if started and step.started_at is None:
            step.started_at = now
        if finished:
            step.finished_at = now
        self.db.commit()
        self.db.refresh(step)
        return step

    def finalize_execution(
        self,
        execution: Execution,
        *,
        status: str,
        error: str | None = None,
        final_result: str | None = None,
    ) -> Execution:
        execution.status = status
        execution.error = error
        execution.final_result = final_result
        execution.finished_at = datetime.now(timezone.utc)
        self.db.commit()
        self.db.refresh(execution)
        return execution
