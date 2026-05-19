"""Executes a Task step-by-step inside a Playwright browser.

visible=True  → separate Chromium window the user can watch
visible=False → headless Chromium, hidden from the user

Each step emits progress events via `progress_cb` so the frontend can
display real-time status through the SSE stream.
"""

from __future__ import annotations

import logging
import threading
import traceback
from typing import Any, Callable

from sqlalchemy.orm import Session

from app.clients.playwright_controller import PlaywrightController
from app.repositories.execution_repository import ExecutionRepository
from app.schemas.common import CommandType
from app.schemas.execution import ExecuteRequest
from app.schemas.task import TaskStep
from app.services.llm_factory import get_llm_client

logger = logging.getLogger("app.executor")

ProgressCb = Callable[[dict[str, Any]], None]


class StepPreconditionError(Exception):
    """현재 화면 상태에서 step을 실행할 수 없을 때 발생."""


class ExecutorService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = ExecutionRepository(db)

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def create_execution(self, payload: ExecuteRequest) -> int:
        """Persist a new execution record and return its id."""
        steps_snapshot = [s.model_dump() for s in payload.steps]
        execution = self.repo.create_execution(
            task_id=payload.task_id,
            task_name=payload.name,
            task_version=payload.task_version,
            steps_snapshot=steps_snapshot,
        )
        return execution.id

    def run(
        self,
        payload: ExecuteRequest,
        exec_id: int,
        progress_cb: ProgressCb | None = None,
        cancel_flag: threading.Event | None = None,
    ) -> None:
        """Execute all steps for an already-created execution record."""

        def emit(event: dict[str, Any]) -> None:
            if progress_cb:
                progress_cb(event)

        steps_snapshot = [s.model_dump() for s in payload.steps]
        logger.info(
            "실행 시작 — execution_id=%d task=%r steps=%d visible=%s",
            exec_id, payload.name, len(steps_snapshot), payload.visible,
        )

        overall_status = "success"
        overall_error: str | None = None
        final_result_chunks: list[str] = []

        with PlaywrightController(
            visible=payload.visible,
            window_width=payload.window_width,
            window_height=payload.window_height,
            window_position=payload.window_position,
        ) as ctrl:
            for step_data in steps_snapshot:
                if cancel_flag and cancel_flag.is_set():
                    overall_status = "cancelled"
                    overall_error = "사용자에 의해 실행이 취소되었습니다."
                    logger.info("실행 취소 감지 — execution_id=%d", exec_id)
                    break

                step = self.repo.get_step(exec_id, step_data["order"])
                if step is None:
                    continue

                self.repo.update_step(step, status="running", started=True)
                emit({
                    "type": "step_start",
                    "order": step_data["order"],
                    "command_type": step_data["command_type"],
                    "description": step_data["description"],
                })
                logger.info(
                    "  step %d 시작 — %s",
                    step_data["order"], step_data["command_type"],
                )

                save_path = ctrl.set_step_context(
                    task_id=payload.task_id,
                    exec_id=exec_id,
                    step_order=step_data["order"],
                )
                logger.info("    저장 경로 → %s", save_path)

                logs: list[Any] = []
                try:
                    result = self._dispatch(TaskStep(**step_data), ctrl=ctrl, logs=logs)
                    self.repo.update_step(
                        step, status="success", logs=logs, result=result, finished=True
                    )
                    logger.info("  step %d 성공 — %s", step_data["order"], result)
                    if result:
                        final_result_chunks.append(f"[{step.order}] {result}")
                    emit({
                        "type": "step_done",
                        "order": step_data["order"],
                        "status": "success",
                        "result": result,
                    })
                except Exception as exc:
                    tb = traceback.format_exc()
                    logs.append({"type": "error", "message": str(exc), "traceback": tb})
                    self.repo.update_step(
                        step, status="failed", logs=logs, error=str(exc), finished=True
                    )
                    overall_status = "failed"
                    overall_error = f"step {step.order} 실패: {exc}"
                    logger.error("  step %d 실패 — %s\n%s", step_data["order"], exc, tb)
                    emit({
                        "type": "step_done",
                        "order": step_data["order"],
                        "status": "failed",
                        "error": str(exc),
                    })
                    break

        execution = self.repo.get_execution(exec_id)
        self.repo.finalize_execution(
            execution,
            status=overall_status,
            error=overall_error,
            final_result="\n".join(final_result_chunks) or None,
        )
        logger.info(
            "실행 완료 — execution_id=%d status=%s",
            exec_id, overall_status,
        )
        emit({
            "type": "done",
            "status": overall_status,
            "error": overall_error,
            "final_result": "\n".join(final_result_chunks) or None,
        })

    # ------------------------------------------------------------------
    # Step dispatch
    # ------------------------------------------------------------------

    def _dispatch(
        self,
        step: TaskStep,
        *,
        ctrl: PlaywrightController,
        logs: list[Any],
    ) -> str:
        ct = step.command_type
        params = step.parameters or {}

        if ct == CommandType.OPEN_URL.value:
            url = params["url"]
            ctrl.open_url(url)
            ctrl.wait(float(params.get("wait_after", 2.0)))
            logs.append({"type": "info", "message": f"opened {url}"})
            return f"opened {url}"

        if ct == CommandType.MOUSE_CLICK.value:
            x, y = int(params["x"]), int(params["y"])
            ctrl.mouse_click(x, y, button=params.get("button", "left"), clicks=int(params.get("clicks", 1)))
            logs.append({"type": "info", "message": f"click ({x},{y})"})
            return f"clicked ({x},{y})"

        if ct == CommandType.MOUSE_MOVE.value:
            ctrl.mouse_move(int(params["x"]), int(params["y"]))
            return f"moved to ({params['x']},{params['y']})"

        if ct == CommandType.KEYBOARD_TYPE.value:
            text = str(params["text"])
            ctrl.keyboard_type(text)
            logs.append({"type": "info", "message": f"typed {len(text)} chars"})
            return f"typed {len(text)} chars"

        if ct == CommandType.KEYBOARD_HOTKEY.value:
            keys = list(params["keys"])
            ctrl.keyboard_hotkey(keys)
            return f"hotkey {'+'.join(keys)}"

        if ct == CommandType.SCREENSHOT.value:
            full_page = bool(params.get("full_page", False))
            path, _ = ctrl.screenshot(full_page=full_page)
            logs.append({"type": "screenshot", "path": path})
            return f"screenshot saved: {path}"

        if ct == CommandType.WAIT.value:
            if "seconds" in params:
                seconds = float(params["seconds"])
            elif "duration_ms" in params:
                seconds = float(params["duration_ms"]) / 1000.0
            else:
                seconds = 1.0
            ctrl.wait(seconds)
            return f"waited {seconds}s"

        if ct == CommandType.SAVE_TEXT.value:
            path = ctrl.save_text(
                params.get("filename", "result.txt"),
                str(params.get("content", "")),
            )
            return f"saved text: {path}"

        if ct == CommandType.SAVE_SCREENSHOT.value:
            full_page = bool(params.get("full_page", False))
            path = ctrl.save_screenshot(params.get("filename", "result.png"), full_page=full_page)
            return f"saved screenshot: {path}"

        if ct == CommandType.LLM_ACTION.value:
            instruction = str(params.get("instruction") or step.description)
            full_page = bool(params.get("full_page", False))
            return self._run_llm_action(instruction, ctrl=ctrl, logs=logs, full_page=full_page)

        raise ValueError(f"지원하지 않는 command_type: {ct}")

    # ------------------------------------------------------------------
    # LLM action
    # ------------------------------------------------------------------

    def _run_llm_action(
        self,
        instruction: str,
        *,
        ctrl: PlaywrightController,
        logs: list[Any],
        full_page: bool = False,
    ) -> str:
        logger.info("    llm_action 시작 — instruction=%r full_page=%s", instruction, full_page)
        client = get_llm_client()
        path, b64 = ctrl.screenshot(full_page=full_page)
        env = ctrl.describe_environment(full_page=full_page)
        logs.append({"type": "screenshot", "path": path, **env})

        executable, reason = client.verify_precondition(
            instruction=instruction,
            screenshot_b64=b64,
            screen_width=env["screen_width"],
            screen_height=env["screen_height"],
        )
        logs.append({
            "type": "llm_precondition",
            "instruction": instruction,
            "executable": executable,
            "reason": reason,
        })
        if not executable:
            raise StepPreconditionError(
                f"현재 화면에서 실행할 수 없습니다: {reason}"
            )

        events = client.request_actions(
            instruction=instruction,
            screenshot_b64=b64,
            screen_width=env["screen_width"],
            screen_height=env["screen_height"],
        )
        logs.append({"type": "llm_events", "events": events})
        logger.info("    LLM 이벤트 수신 — %d개", len(events))

        for i, ev in enumerate(events):
            logger.debug("    이벤트 [%d/%d] — %s", i + 1, len(events), ev)
            self._apply_event(ev, ctrl=ctrl, logs=logs, full_page=full_page, index=i)
        return f"llm_action 완료 (events={len(events)})"

    @staticmethod
    def _apply_event(
        ev: dict[str, Any],
        *,
        ctrl: PlaywrightController,
        logs: list[Any],
        full_page: bool = False,
        index: int = 0,
    ) -> None:
        kind = ev.get("event")
        if kind in ("mouse_click", "mouse_move"):
            x, y = int(ev["x"]), int(ev["y"])
            orig_y = y
            if full_page:
                # y is in full-page coordinates; scroll so the target is
                # centred in the viewport, then rebase y to viewport-relative.
                ctrl.scroll_to_y(y)
                scroll_y = int(ctrl._page.evaluate("window.scrollY"))
                y = y - scroll_y
            if kind == "mouse_click":
                btn = ev.get("button", "left")
                clicks = int(ev.get("clicks", 1))
                ctrl.mouse_click(x, y, button=btn, clicks=clicks)
                logs.append({"type": "llm_event_applied", "index": index, "event": kind, "x": x, "y": orig_y, "button": btn, "clicks": clicks})
            else:
                ctrl.mouse_move(x, y)
                logs.append({"type": "llm_event_applied", "index": index, "event": kind, "x": x, "y": orig_y})
        elif kind == "scroll":
            direction = str(ev.get("direction", "down"))
            amount = int(ev.get("amount", 300))
            ctrl.scroll(x=int(ev.get("x", 0)), y=int(ev.get("y", 0)), direction=direction, amount=amount)
            logs.append({"type": "llm_event_applied", "index": index, "event": kind, "direction": direction, "amount": amount})
        elif kind == "keyboard_type":
            text = str(ev["text"])
            ctrl.keyboard_type(text)
            logs.append({"type": "llm_event_applied", "index": index, "event": kind, "text": text})
        elif kind == "keyboard_hotkey":
            keys = list(ev["keys"])
            ctrl.keyboard_hotkey(keys)
            logs.append({"type": "llm_event_applied", "index": index, "event": kind, "keys": keys})
        elif kind == "wait":
            seconds = float(ev.get("seconds", 1.0))
            ctrl.wait(seconds)
            logs.append({"type": "llm_event_applied", "index": index, "event": kind, "seconds": seconds})
        else:
            logger.warning("알 수 없는 이벤트: %s", ev)
            logs.append({"type": "warn", "message": f"unknown event: {ev}"})
