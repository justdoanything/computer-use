from enum import Enum


class CommandType(str, Enum):
    OPEN_URL = "open_url"
    MOUSE_CLICK = "mouse_click"
    MOUSE_MOVE = "mouse_move"
    KEYBOARD_TYPE = "keyboard_type"
    KEYBOARD_HOTKEY = "keyboard_hotkey"
    SCREENSHOT = "screenshot"
    LLM_ACTION = "llm_action"
    SHELL_COMMAND = "shell_command"
    SAVE_TEXT = "save_text"
    SAVE_SCREENSHOT = "save_screenshot"
    WAIT = "wait"


class ExecutionStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    SUCCESS = "success"
    FAILED = "failed"
    CANCELLED = "cancelled"
