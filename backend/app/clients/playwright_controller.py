"""Playwright-based browser controller.

visible=True  → launches a real Chromium window (isolated from the user's Chrome)
visible=False → headless Chromium, nothing shown on screen

All file I/O (screenshots, saved text/images) goes into a per-step directory:
  data/task_{task_id}/exec_{exec_id}/step_{step_order}/
Call set_step_context() before each step so saves land in the right place.
"""

from __future__ import annotations

import base64
import time
from pathlib import Path
from typing import Any

from playwright.sync_api import Browser, Page, sync_playwright

DATA_ROOT = Path(__file__).resolve().parents[2] / "data"
DATA_ROOT.mkdir(parents=True, exist_ok=True)


def _screen_size() -> tuple[int, int]:
    import mss
    with mss.mss() as sct:
        m = sct.monitors[1]  # primary monitor
        return m["width"], m["height"]


def resolve_position(
    position: str,
    win_w: int,
    win_h: int,
) -> tuple[int, int]:
    """Convert a named position to (x, y) screen coordinates."""
    sw, sh = _screen_size()
    cx, cy = sw // 2 - win_w // 2, sh // 2 - win_h // 2
    table: dict[str, tuple[int, int]] = {
        "top-left":     (0,        0),
        "top":          (cx,       0),
        "top-right":    (sw - win_w, 0),
        "left":         (0,        cy),
        "center":       (cx,       cy),
        "right":        (sw - win_w, cy),
        "bottom-left":  (0,        sh - win_h),
        "bottom":       (cx,       sh - win_h),
        "bottom-right": (sw - win_w, sh - win_h),
    }
    x, y = table.get(position, table["center"])
    return max(0, x), max(0, y)


def step_dir(task_id: int | None, exec_id: int, step_order: int) -> Path:
    """Return (and create) the canonical per-step directory."""
    task_part = f"task_{task_id}" if task_id is not None else "pre_save"
    p = DATA_ROOT / task_part / f"exec_{exec_id}" / f"step_{step_order}"
    p.mkdir(parents=True, exist_ok=True)
    return p


_KEY_MAP = {
    "ctrl": "Control", "control": "Control",
    "alt": "Alt", "shift": "Shift",
    "cmd": "Meta", "meta": "Meta", "win": "Meta",
    "enter": "Enter", "return": "Enter",
    "tab": "Tab", "space": "Space",
    "backspace": "Backspace", "delete": "Delete",
    "esc": "Escape", "escape": "Escape",
    "up": "ArrowUp", "down": "ArrowDown",
    "left": "ArrowLeft", "right": "ArrowRight",
    "f1": "F1", "f2": "F2", "f3": "F3", "f4": "F4",
    "f5": "F5", "f6": "F6", "f7": "F7", "f8": "F8",
    "f9": "F9", "f10": "F10", "f11": "F11", "f12": "F12",
}


class PlaywrightController:
    def __init__(
        self,
        visible: bool = True,
        window_width: int = 1280,
        window_height: int = 900,
        window_position: str = "center",
    ):
        self._pw = sync_playwright().start()

        args = [f"--window-size={window_width},{window_height}"]
        if visible:
            x, y = resolve_position(window_position, window_width, window_height)
            args.append(f"--window-position={x},{y}")

        self._browser: Browser = self._pw.chromium.launch(
            headless=not visible,
            args=args,
        )
        self._page: Page = self._browser.new_page(
            viewport={"width": window_width, "height": window_height},
        )
        # Set by set_step_context() before each step; falls back to DATA_ROOT
        self._save_dir: Path = DATA_ROOT

    # ── lifecycle ──────────────────────────────────────────────────────────

    def close(self) -> None:
        try:
            self._browser.close()
        finally:
            self._pw.stop()

    def __enter__(self) -> "PlaywrightController":
        return self

    def __exit__(self, *_: Any) -> None:
        self.close()

    # ── step context ───────────────────────────────────────────────────────

    def set_step_context(
        self,
        task_id: int | None,
        exec_id: int,
        step_order: int,
    ) -> Path:
        """Point all save operations at the correct per-step directory."""
        self._save_dir = step_dir(task_id, exec_id, step_order)
        return self._save_dir

    # ── info ───────────────────────────────────────────────────────────────

    def screen_size(self) -> tuple[int, int]:
        vp = self._page.viewport_size or {"width": 1280, "height": 900}
        return vp["width"], vp["height"]

    def page_height(self) -> int:
        """Return the full scrollable height of the current page."""
        return int(self._page.evaluate("document.body.scrollHeight"))

    def describe_environment(self, full_page: bool = False) -> dict[str, Any]:
        w, h = self.screen_size()
        if full_page:
            h = self.page_height()
        return {"screen_width": w, "screen_height": h}

    # ── navigation ─────────────────────────────────────────────────────────

    def open_url(self, url: str) -> None:
        self._page.goto(url, wait_until="domcontentloaded", timeout=30_000)

    # ── screenshot ─────────────────────────────────────────────────────────

    def screenshot(self, save_name: str | None = None, full_page: bool = False) -> tuple[str, str]:
        """Capture page and save to the current step directory."""
        ts = int(time.time() * 1000)
        name = save_name or f"screen_{ts}.png"
        path = self._save_dir / name
        png = self._page.screenshot(full_page=full_page)
        path.write_bytes(png)
        b64 = base64.b64encode(png).decode("ascii")
        return str(path), b64

    # ── mouse ──────────────────────────────────────────────────────────────

    def mouse_click(self, x: int, y: int, button: str = "left", clicks: int = 1) -> None:
        btn = button if button in ("left", "right", "middle") else "left"
        for _ in range(clicks):
            self._page.mouse.click(x, y, button=btn)  # type: ignore[arg-type]

    def mouse_move(self, x: int, y: int, duration: float = 0.2) -> None:
        self._page.mouse.move(x, y)

    def scroll(self, x: int, y: int, direction: str = "down", amount: int = 300) -> None:
        delta_y = amount if direction == "down" else -amount
        self._page.mouse.move(x, y)
        self._page.mouse.wheel(0, delta_y)

    # ── keyboard ───────────────────────────────────────────────────────────

    def keyboard_type(self, text: str, interval: float = 0.02) -> None:
        self._page.keyboard.type(text, delay=int(interval * 1000))

    def keyboard_hotkey(self, keys: list[str]) -> None:
        converted = [_KEY_MAP.get(k.lower(), k) for k in keys]
        self._page.keyboard.press("+".join(converted))

    # ── utils ──────────────────────────────────────────────────────────────

    def wait(self, seconds: float) -> None:
        time.sleep(seconds)

    def save_text(self, filename: str, content: str) -> str:
        path = self._save_dir / filename
        path.write_text(content, encoding="utf-8")
        return str(path)

    def scroll_to_y(self, y: int) -> None:
        """Scroll the page so that document-y is vertically centered in the viewport."""
        _, vh = self.screen_size()
        target = max(0, y - vh // 2)
        self._page.evaluate(f"window.scrollTo(0, {target})")

    def save_screenshot(self, filename: str, full_page: bool = False) -> str:
        path, _ = self.screenshot(save_name=filename, full_page=full_page)
        return path
