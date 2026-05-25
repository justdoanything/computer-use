"""Unified executor: ComputerController is always active.
PlaywrightController opens lazily when open_url or a browser llm_action is needed.

llm_action target rules:
  target="browser"  → Playwright screenshot + browser action
  target="desktop"  → full-screen screenshot + OS action
  target omitted    → browser if Playwright is already open, else desktop
"""

from __future__ import annotations

import logging
import os
import subprocess
import threading
import traceback
from typing import Any, Callable

from sqlalchemy.orm import Session

from app.clients.computer_controller import ComputerController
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
        steps_snapshot = [s.model_dump() for s in payload.steps]
        execution = self.repo.create_execution(
            task_id=payload.task_id,
            task_name=payload.name,
            task_version=payload.task_version,
            steps_snapshot=steps_snapshot,
            mode="unified",
        )
        return execution.id

    def run(
        self,
        payload: ExecuteRequest,
        exec_id: int,
        progress_cb: ProgressCb | None = None,
        cancel_flag: threading.Event | None = None,
    ) -> None:
        def emit(event: dict[str, Any]) -> None:
            if progress_cb:
                progress_cb(event)

        steps_snapshot = [s.model_dump() for s in payload.steps]
        logger.info(
            "실행 시작 — execution_id=%d task=%r steps=%d",
            exec_id, payload.name, len(steps_snapshot),
        )

        overall_status = "success"
        overall_error: str | None = None
        final_result_chunks: list[str] = []

        computer = ComputerController()
        browser: PlaywrightController | None = None

        def get_browser() -> PlaywrightController:
            nonlocal browser
            if browser is None:
                logger.info("    브라우저 지연 초기화")
                browser = PlaywrightController(
                    visible=payload.visible,
                    window_width=payload.window_width,
                    window_height=payload.window_height,
                    window_position=payload.window_position,
                )
            return browser

        try:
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
                logger.info("  step %d 시작 — %s", step_data["order"], step_data["command_type"])

                # Set save context on both controllers
                computer.set_step_context(payload.task_id, exec_id, step_data["order"])
                if browser is not None:
                    browser.set_step_context(payload.task_id, exec_id, step_data["order"])

                logs: list[Any] = []
                try:
                    result = self._dispatch(
                        TaskStep(**step_data),
                        computer=computer,
                        get_browser=get_browser,
                        browser_ref=lambda: browser,
                        logs=logs,
                    )
                    self.repo.update_step(step, status="success", logs=logs, result=result, finished=True)
                    logger.info("  step %d 성공 — %s", step_data["order"], result)
                    if result:
                        final_result_chunks.append(f"[{step.order}] {result}")
                    emit({"type": "step_done", "order": step_data["order"], "status": "success", "result": result})
                except Exception as exc:
                    tb = traceback.format_exc()
                    logs.append({"type": "error", "message": str(exc), "traceback": tb})
                    self.repo.update_step(step, status="failed", logs=logs, error=str(exc), finished=True)
                    overall_status = "failed"
                    overall_error = f"step {step.order} 실패: {exc}"
                    logger.error("  step %d 실패 — %s\n%s", step_data["order"], exc, tb)
                    emit({"type": "step_done", "order": step_data["order"], "status": "failed", "error": str(exc)})
                    break
        finally:
            if browser is not None:
                browser.close()

        execution = self.repo.get_execution(exec_id)
        self.repo.finalize_execution(
            execution,
            status=overall_status,
            error=overall_error,
            final_result="\n".join(final_result_chunks) or None,
        )
        logger.info("실행 완료 — execution_id=%d status=%s", exec_id, overall_status)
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
        computer: ComputerController,
        get_browser: Callable[[], PlaywrightController],
        browser_ref: Callable[[], PlaywrightController | None],
        logs: list[Any],
    ) -> str:
        ct = step.command_type
        params = step.parameters or {}

        # -- browser-only commands --
        if ct == CommandType.OPEN_URL.value:
            url = params["url"]
            b = get_browser()
            b.open_url(url)
            b.wait(float(params.get("wait_after", 2.0)))
            logs.append({"type": "info", "message": f"opened {url}"})
            return f"opened {url}"

        # -- shell (no UI) --
        if ct == CommandType.SHELL_COMMAND.value:
            return self._run_shell_command(params, logs=logs)

        # -- OS-level mouse/keyboard (always ComputerController) --
        if ct == CommandType.MOUSE_CLICK.value:
            x, y = int(params["x"]), int(params["y"])
            computer.mouse_click(x, y, button=params.get("button", "left"), clicks=int(params.get("clicks", 1)))
            logs.append({"type": "info", "message": f"click ({x},{y})"})
            return f"clicked ({x},{y})"

        if ct == CommandType.MOUSE_MOVE.value:
            computer.mouse_move(int(params["x"]), int(params["y"]))
            return f"moved to ({params['x']},{params['y']})"

        if ct == CommandType.KEYBOARD_TYPE.value:
            text = str(params["text"])
            computer.keyboard_type(text)
            logs.append({"type": "info", "message": f"typed {len(text)} chars"})
            return f"typed {len(text)} chars"

        if ct == CommandType.KEYBOARD_HOTKEY.value:
            keys = list(params["keys"])
            computer.keyboard_hotkey(keys)
            return f"hotkey {'+'.join(keys)}"

        if ct == CommandType.WAIT.value:
            seconds = float(params.get("seconds") or params.get("duration_ms", 1000) / 1000)
            computer.wait(seconds)
            return f"waited {seconds}s"

        # -- screenshot: prefer browser if open, else desktop --
        if ct == CommandType.SCREENSHOT.value:
            full_page = bool(params.get("full_page", False))
            active = browser_ref() or computer
            path, _ = active.screenshot(full_page=full_page)
            logs.append({"type": "screenshot", "path": path})
            return f"screenshot saved: {path}"

        # -- save operations --
        if ct == CommandType.SAVE_TEXT.value:
            path = computer.save_text(params.get("filename", "result.txt"), str(params.get("content", "")))
            return f"saved text: {path}"

        if ct == CommandType.SAVE_SCREENSHOT.value:
            full_page = bool(params.get("full_page", False))
            active = browser_ref() or computer
            path = active.save_screenshot(params.get("filename", "result.png"), full_page=full_page)
            return f"saved screenshot: {path}"

        # -- llm_action: target determines which controller --
        if ct == CommandType.LLM_ACTION.value:
            instruction = str(params.get("instruction") or step.description)
            full_page = bool(params.get("full_page", False))
            target = str(params.get("target", "")).lower()

            # auto-detect: if browser is already open and no explicit target, use browser
            if target == "browser" or (target == "" and browser_ref() is not None):
                ctrl = get_browser()
                use_desktop = False
            else:
                ctrl = computer
                use_desktop = True

            return self._run_llm_action(
                instruction, ctrl=ctrl, logs=logs,
                full_page=full_page, desktop_mode=use_desktop,
            )

        raise ValueError(f"지원하지 않는 command_type: {ct}")

    # ------------------------------------------------------------------
    # Shell command
    # ------------------------------------------------------------------

    @staticmethod
    def _run_shell_command(params: dict[str, Any], *, logs: list[Any]) -> str:
        cmd = str(params.get("command", ""))
        if not cmd:
            raise ValueError("shell_command: 'command' 파라미터가 필요합니다")

        timeout = float(params.get("timeout", 30.0))
        env = {**os.environ, **(params.get("env", {}) or {})}

        logger.info("    shell_command 실행 — cmd=%r", cmd)
        logs.append({"type": "shell_input", "command": cmd})

        result = subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=timeout, env=env)
        stdout = result.stdout.strip()
        stderr = result.stderr.strip()
        logs.append({"type": "shell_output", "returncode": result.returncode, "stdout": stdout, "stderr": stderr})
        logger.info("    shell_command 완료 — returncode=%d stdout=%r", result.returncode, stdout[:200])

        if result.returncode != 0:
            raise RuntimeError(f"명령 실패 (returncode={result.returncode}): {stderr or stdout or cmd}")
        return stdout if stdout else "완료 (returncode=0)"

    # ------------------------------------------------------------------
    # LLM action
    # ------------------------------------------------------------------

    def _run_llm_action(
        self,
        instruction: str,
        *,
        ctrl: PlaywrightController | ComputerController,
        logs: list[Any],
        full_page: bool = False,
        desktop_mode: bool = False,
    ) -> str:
        logger.info("    llm_action 시작 — instruction=%r desktop=%s", instruction, desktop_mode)
        client = get_llm_client()
        path, b64 = ctrl.screenshot(full_page=full_page)
        env = ctrl.describe_environment(full_page=full_page)
        logs.append({"type": "screenshot", "path": path, **env})

        if desktop_mode and hasattr(client, "verify_precondition_computer"):
            executable, reason = client.verify_precondition_computer(
                instruction=instruction, screenshot_b64=b64,
                screen_width=env["screen_width"], screen_height=env["screen_height"],
            )
        else:
            executable, reason = client.verify_precondition(
                instruction=instruction, screenshot_b64=b64,
                screen_width=env["screen_width"], screen_height=env["screen_height"],
            )

        logs.append({"type": "llm_precondition", "instruction": instruction, "executable": executable, "reason": reason})
        if not executable:
            raise StepPreconditionError(f"현재 화면에서 실행할 수 없습니다: {reason}")

        if desktop_mode and hasattr(client, "request_actions_computer"):
            events = client.request_actions_computer(
                instruction=instruction, screenshot_b64=b64,
                screen_width=env["screen_width"], screen_height=env["screen_height"],
            )
        else:
            events = client.request_actions(
                instruction=instruction, screenshot_b64=b64,
                screen_width=env["screen_width"], screen_height=env["screen_height"],
            )

        logs.append({"type": "llm_events", "events": events})
        logger.info("    LLM 이벤트 수신 — %d개", len(events))

        for i, ev in enumerate(events):
            self._apply_event(ev, ctrl=ctrl, logs=logs, full_page=full_page, index=i)
        return f"llm_action 완료 (events={len(events)})"

    @staticmethod
    def _apply_event(
        ev: dict[str, Any],
        *,
        ctrl: PlaywrightController | ComputerController,
        logs: list[Any],
        full_page: bool = False,
        index: int = 0,
    ) -> None:
        kind = ev.get("event")
        if kind in ("mouse_click", "mouse_move"):
            x, y = int(ev["x"]), int(ev["y"])
            orig_y = y
            if full_page and hasattr(ctrl, "scroll_to_y"):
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
