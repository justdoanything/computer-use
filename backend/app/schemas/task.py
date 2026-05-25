from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class TaskStep(BaseModel):
    order: int
    description: str = ""
    command_type: str
    parameters: dict[str, Any] = Field(default_factory=dict)


class TaskCreate(BaseModel):
    name: str
    description: str = ""
    steps: list[TaskStep]


class TaskUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    steps: list[TaskStep] | None = None


class TaskVersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    version: int
    steps: list[TaskStep]
    created_at: datetime


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    description: str
    current_version: int
    created_at: datetime
    updated_at: datetime


class TaskDetailOut(TaskOut):
    versions: list[TaskVersionOut]


class PlannerRequest(BaseModel):
    prompt: str
    mode: str = "browser"


class PlannerResponse(BaseModel):
    name: str
    description: str = ""
    steps: list[TaskStep]
