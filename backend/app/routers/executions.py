import asyncio
import concurrent.futures
import json
import logging
import threading

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.database import SessionLocal, get_db
from app.repositories.execution_repository import ExecutionRepository
from app.schemas.execution import ExecuteRequest, ExecutionDetailOut, ExecutionOut
from app.schemas.task import TaskStep
from app.services.executor_service import ExecutorService

logger = logging.getLogger("app.routers.executions")
router = APIRouter(prefix="/executions", tags=["executions"])

# Thread pool for background execution (one task at a time to avoid conflicts)
_thread_pool = concurrent.futures.ThreadPoolExecutor(max_workers=2)

# Per-execution SSE queues: execution_id → asyncio.Queue[dict]
_streams: dict[int, "asyncio.Queue[dict]"] = {}

# Per-execution cancel flags: execution_id → threading.Event
_cancel_flags: dict[int, threading.Event] = {}


# ── run ──────────────────────────────────────────────────────────────────────

@router.post("/run")
async def run(payload: ExecuteRequest, db: Session = Depends(get_db)):
    """Start execution in a background thread; return execution_id immediately."""
    svc = ExecutorService(db)
    exec_id = svc.create_execution(payload)
    logger.info("POST /executions/run — exec_id=%d task=%r", exec_id, payload.name)

    queue: asyncio.Queue[dict] = asyncio.Queue()
    _streams[exec_id] = queue
    loop = asyncio.get_running_loop()

    cancel_flag = threading.Event()
    _cancel_flags[exec_id] = cancel_flag

    def progress_cb(event: dict) -> None:
        loop.call_soon_threadsafe(queue.put_nowait, event)

    def run_in_thread() -> None:
        thread_db = SessionLocal()
        try:
            ExecutorService(thread_db).run(
                payload, exec_id=exec_id, progress_cb=progress_cb, cancel_flag=cancel_flag,
            )
        except Exception as exc:
            logger.exception("백그라운드 실행 오류 — exec_id=%d", exec_id)
            loop.call_soon_threadsafe(
                queue.put_nowait,
                {"type": "done", "status": "failed", "error": str(exc)},
            )
        finally:
            thread_db.close()
            _cancel_flags.pop(exec_id, None)

    _thread_pool.submit(run_in_thread)
    return {"execution_id": exec_id}


# ── cancel ───────────────────────────────────────────────────────────────────

@router.post("/{execution_id}/cancel")
async def cancel_execution(execution_id: int):
    """Signal a running execution to stop after the current step."""
    flag = _cancel_flags.get(execution_id)
    if flag is None:
        raise HTTPException(status_code=404, detail="실행 중인 작업을 찾을 수 없습니다.")
    flag.set()
    logger.info("취소 요청 — exec_id=%d", execution_id)
    return {"status": "cancellation_requested"}


# ── SSE stream ────────────────────────────────────────────────────────────────

@router.get("/{execution_id}/stream")
async def stream_execution(execution_id: int, db: Session = Depends(get_db)):
    """SSE endpoint — streams step_start / step_done / done events."""
    execution = ExecutionRepository(db).get_execution(execution_id)
    if execution is None:
        raise HTTPException(status_code=404, detail="Execution not found")

    # If already finished, replay synthetic events from DB immediately
    if execution.status in ("success", "failed"):
        async def replay():
            for step in sorted(execution.steps, key=lambda s: s.order):
                yield _sse({"type": "step_start", "order": step.order,
                            "command_type": step.command_type,
                            "description": step.description})
                yield _sse({"type": "step_done", "order": step.order,
                            "status": step.status,
                            "result": step.result, "error": step.error})
            yield _sse({"type": "done", "status": execution.status,
                        "error": execution.error,
                        "final_result": execution.final_result})
        return StreamingResponse(replay(), media_type="text/event-stream",
                                 headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    queue = _streams.get(execution_id)
    if queue is None:
        raise HTTPException(status_code=404, detail="No active stream for this execution")

    async def live():
        while True:
            try:
                event = await asyncio.wait_for(queue.get(), timeout=20)
            except asyncio.TimeoutError:
                yield _sse({"type": "ping"})
                continue
            yield _sse(event)
            if event.get("type") == "done":
                _streams.pop(execution_id, None)
                break

    return StreamingResponse(live(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


def _sse(data: dict) -> str:
    return f"data: {json.dumps(data, ensure_ascii=False)}\n\n"


# ── list / get ────────────────────────────────────────────────────────────────

@router.get("", response_model=list[ExecutionOut])
def list_executions(db: Session = Depends(get_db)):
    return ExecutionRepository(db).list_executions()


@router.get("/{execution_id}", response_model=ExecutionDetailOut)
def get_execution(execution_id: int, db: Session = Depends(get_db)):
    execution = ExecutionRepository(db).get_execution(execution_id)
    if execution is None:
        raise HTTPException(status_code=404, detail="Execution not found")
    return _to_detail(execution)


def _to_detail(execution) -> ExecutionDetailOut:
    return ExecutionDetailOut(
        id=execution.id,
        task_id=execution.task_id,
        task_name=execution.task_name,
        task_version=execution.task_version,
        status=execution.status,
        error=execution.error,
        final_result=execution.final_result,
        started_at=execution.started_at,
        finished_at=execution.finished_at,
        steps_snapshot=[TaskStep(**s) for s in execution.steps_snapshot],
        steps=execution.steps,
    )
