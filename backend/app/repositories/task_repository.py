from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.task import Task, TaskVersion


class TaskRepository:
    def __init__(self, db: Session):
        self.db = db

    def list_tasks(self) -> list[Task]:
        stmt = select(Task).order_by(Task.updated_at.desc())
        return list(self.db.execute(stmt).scalars().all())

    def get_task(self, task_id: int) -> Task | None:
        stmt = (
            select(Task)
            .options(selectinload(Task.versions))
            .where(Task.id == task_id)
        )
        return self.db.execute(stmt).scalar_one_or_none()

    def get_version(self, task_id: int, version: int) -> TaskVersion | None:
        stmt = select(TaskVersion).where(
            TaskVersion.task_id == task_id, TaskVersion.version == version
        )
        return self.db.execute(stmt).scalar_one_or_none()

    def create_task(self, name: str, description: str, steps: list[dict]) -> Task:
        task = Task(name=name, description=description, current_version=1)
        self.db.add(task)
        self.db.flush()
        version = TaskVersion(task_id=task.id, version=1, steps=steps)
        self.db.add(version)
        self.db.commit()
        self.db.refresh(task)
        return task

    def append_new_version(
        self,
        task: Task,
        steps: list[dict],
        name: str | None = None,
        description: str | None = None,
    ) -> Task:
        next_version = task.current_version + 1
        version = TaskVersion(task_id=task.id, version=next_version, steps=steps)
        self.db.add(version)
        task.current_version = next_version
        if name is not None:
            task.name = name
        if description is not None:
            task.description = description
        self.db.commit()
        self.db.refresh(task)
        return task

    def delete_task(self, task: Task) -> None:
        self.db.delete(task)
        self.db.commit()
