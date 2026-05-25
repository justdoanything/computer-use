"""Thin wrapper around pyautogui / mss for full-desktop screen control.

Importing pyautogui touches the OS accessibility APIs. On macOS the host process
needs Accessibility + Screen Recording permission for this to work.
"""

from __future__ import annotations

import base64
import io
import time
import webbrowser
from pathlib import Path
from typing import Any

import mss
from PIL import Image

try:
    import pyautogui  # type: ignore

    pyautogui.FAILSAFE = False
    pyautogui.PAUSE = 0.1
    _PYAUTOGUI_IMPORT_ERROR: Exception | None = None
except Exception as _e:  # pragma: no cover - import-time env issue
    pyautogui = None  # type: ignore
    _PYAUTOGUI_IMPORT_ERROR = _e


def _require_pyautogui():
    if pyautogui is None:
        raise RuntimeError(
            "pyautogui를 사용할 수 없습니다. macOS의 손쉬운 사용/화면 기록 권한을 확인하세요. "
            f"원인: {_PYAUTOGUI_IMPORT_ERROR}"
        )
    return pyautogui


DATA_ROOT = Path(__file__).resolve().parents[2] / "data"
SCREENSHOT_DIR = DATA_ROOT / "screenshots"
SAVED_DIR = DATA_ROOT / "saved"
SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)
SAVED_DIR.mkdir(parents=True, exist_ok=True)


class ComputerController:
    def __init__(self) -> None:
        self._save_dir: Path = SCREENSHOT_DIR

    # ── lifecycle ──────────────────────────────────────────────────────────

    def __enter__(self) -> "ComputerController":
        return self

    def __exit__(self, *_: Any) -> None:
        pass  # No resources to clean up

    # ── step context ───────────────────────────────────────────────────────

    def set_step_context(
        self,
        task_id: int | None,
        exec_id: int,
        step_order: int,
    ) -> Path:
        task_part = f"task_{task_id}" if task_id is not None else "pre_save"
        p = DATA_ROOT / task_part / f"exec_{exec_id}" / f"step_{step_order}"
        p.mkdir(parents=True, exist_ok=True)
        self._save_dir = p
        return p

    # ── info ───────────────────────────────────────────────────────────────

    def screen_size(self) -> tuple[int, int]:
        w, h = _require_pyautogui().size()
        return int(w), int(h)

    def describe_environment(self, full_page: bool = False) -> dict[str, Any]:
        w, h = self.screen_size()
        return {"screen_width": w, "screen_height": h}

    # ── screenshot ─────────────────────────────────────────────────────────

    def screenshot(self, save_name: str | None = None, full_page: bool = False) -> tuple[str, str]:
        """Capture the primary monitor. Returns (file_path, base64_png)."""
        with mss.mss() as sct:
            monitor = sct.monitors[1]
            raw = sct.grab(monitor)
            img = Image.frombytes("RGB", raw.size, raw.rgb)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")

        ts = int(time.time() * 1000)
        name = save_name or f"screen_{ts}.png"
        path = self._save_dir / name
        path.write_bytes(buf.getvalue())
        return str(path), b64

    # ── mouse ──────────────────────────────────────────────────────────────

    def mouse_click(self, x: int, y: int, button: str = "left", clicks: int = 1) -> None:
        _require_pyautogui().click(x=x, y=y, button=button, clicks=clicks)

    def mouse_move(self, x: int, y: int, duration: float = 0.2) -> None:
        _require_pyautogui().moveTo(x, y, duration=duration)

    def scroll(self, x: int, y: int, direction: str = "down", amount: int = 300) -> None:
        pg = _require_pyautogui()
        pg.moveTo(x, y, duration=0.1)
        clicks = max(1, amount // 100)
        pg.scroll(-clicks if direction == "down" else clicks)

    # ── keyboard ───────────────────────────────────────────────────────────

    def keyboard_type(self, text: str, interval: float = 0.02) -> None:
        _require_pyautogui().typewrite(text, interval=interval)

    def keyboard_hotkey(self, keys: list[str]) -> None:
        _require_pyautogui().hotkey(*keys)

    # ── navigation ─────────────────────────────────────────────────────────

    def open_url(self, url: str) -> None:
        webbrowser.open(url)

    # ── utils ──────────────────────────────────────────────────────────────

    def wait(self, seconds: float) -> None:
        time.sleep(seconds)

    def save_text(self, filename: str, content: str) -> str:
        path = self._save_dir / filename
        path.write_text(content, encoding="utf-8")
        return str(path)

    def save_screenshot(self, filename: str, full_page: bool = False) -> str:
        path, _ = self.screenshot(save_name=filename)
        return path
