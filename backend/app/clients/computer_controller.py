"""Thin wrapper around pyautogui / mss for screen control.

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


SCREENSHOT_DIR = Path(__file__).resolve().parents[2] / "data" / "screenshots"
SAVED_DIR = Path(__file__).resolve().parents[2] / "data" / "saved"
SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)
SAVED_DIR.mkdir(parents=True, exist_ok=True)


class ComputerController:
    @staticmethod
    def screen_size() -> tuple[int, int]:
        w, h = _require_pyautogui().size()
        return int(w), int(h)

    @staticmethod
    def screenshot(save_name: str | None = None) -> tuple[str, str]:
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
        path = SCREENSHOT_DIR / name
        path.write_bytes(buf.getvalue())
        return str(path), b64

    @staticmethod
    def mouse_click(x: int, y: int, button: str = "left", clicks: int = 1) -> None:
        _require_pyautogui().click(x=x, y=y, button=button, clicks=clicks)

    @staticmethod
    def mouse_move(x: int, y: int, duration: float = 0.2) -> None:
        _require_pyautogui().moveTo(x, y, duration=duration)

    @staticmethod
    def keyboard_type(text: str, interval: float = 0.02) -> None:
        _require_pyautogui().typewrite(text, interval=interval)

    @staticmethod
    def keyboard_hotkey(keys: list[str]) -> None:
        _require_pyautogui().hotkey(*keys)

    @staticmethod
    def open_url(url: str) -> None:
        webbrowser.open(url)

    @staticmethod
    def wait(seconds: float) -> None:
        time.sleep(seconds)

    @staticmethod
    def save_text(filename: str, content: str) -> str:
        path = SAVED_DIR / filename
        path.write_text(content, encoding="utf-8")
        return str(path)

    @staticmethod
    def save_screenshot(filename: str) -> str:
        path, _ = ComputerController.screenshot(save_name=filename)
        # The screenshot helper writes to SCREENSHOT_DIR; copy into SAVED_DIR too.
        target = SAVED_DIR / filename
        target.write_bytes(Path(path).read_bytes())
        return str(target)

    @staticmethod
    def describe_environment() -> dict[str, Any]:
        w, h = ComputerController.screen_size()
        return {"screen_width": w, "screen_height": h}
