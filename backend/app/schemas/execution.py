from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

from app.schemas.task import TaskStep


class ExecuteRequest(BaseModel):
    name: str = "ad-hoc"
    task_id: int | None = None
    task_version: int | None = None
    steps: list[TaskStep]
    mode: Literal["browser", "computer"] = "browser"
    visible: bool = True
    window_width: int = 1280
    window_height: int = 900
    window_position: str = "center"


class ExecutionStepOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    order: int
    description: str
    command_type: str
    parameters: dict[str, Any]
    status: str
    logs: list[Any]
    result: str | None
    error: str | None
    started_at: datetime | None
    finished_at: datetime | None


class ExecutionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    task_id: int | None
    task_name: str
    task_version: int | None
    mode: str = "browser"
    status: str
    error: str | None
    final_result: str | None
    started_at: datetime
    finished_at: datetime | None


class ExecutionDetailOut(ExecutionOut):
    steps_snapshot: list[TaskStep]
    steps: list[ExecutionStepOut]
