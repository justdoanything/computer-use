from sqlalchemy.orm import Session

from app.repositories.task_repository import TaskRepository
from app.schemas.task import (
    TaskCreate,
    TaskDetailOut,
    TaskOut,
    TaskStep,
    TaskUpdate,
    TaskVersionOut,
)


class TaskService:
    def __init__(self, db: Session):
        self.repo = TaskRepository(db)

    def list_tasks(self) -> list[TaskOut]:
        return [TaskOut.model_validate(t) for t in self.repo.list_tasks()]

    def get_task(self, task_id: int) -> TaskDetailOut | None:
        task = self.repo.get_task(task_id)
        if task is None:
            return None
        return TaskDetailOut(
            id=task.id,
            name=task.name,
            description=task.description,
            current_version=task.current_version,
            created_at=task.created_at,
            updated_at=task.updated_at,
            versions=[
                TaskVersionOut(
                    version=v.version,
                    steps=[TaskStep(**s) for s in v.steps],
                    created_at=v.created_at,
                )
                for v in task.versions
            ],
        )

    def create_task(self, payload: TaskCreate) -> TaskDetailOut:
        steps = [s.model_dump() for s in payload.steps]
        task = self.repo.create_task(payload.name, payload.description, steps)
        result = self.get_task(task.id)
        assert result is not None
        return result

    def update_task(self, task_id: int, payload: TaskUpdate) -> TaskDetailOut | None:
        task = self.repo.get_task(task_id)
        if task is None:
            return None
        if payload.steps is not None:
            steps = [s.model_dump() for s in payload.steps]
            task = self.repo.append_new_version(
                task, steps, name=payload.name, description=payload.description
            )
        return self.get_task(task.id)

    def delete_task(self, task_id: int) -> bool:
        task = self.repo.get_task(task_id)
        if task is None:
            return False
        self.repo.delete_task(task)
        return True
