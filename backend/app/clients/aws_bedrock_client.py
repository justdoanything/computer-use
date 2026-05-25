"""AWS Bedrock client wrapping the Converse / ConverseStream APIs.

Same surface area as the Anthropic client: `plan_tasks` returns a JSON
task list, `request_actions` returns a list of event dicts.
"""

from __future__ import annotations

import base64
import json
import logging
import re
from typing import Any, Iterator

import boto3

from app.core.config import get_settings

logger = logging.getLogger("app.bedrock")


def _find_json_blocks(text: str, open_c: str) -> list[str]:
    """Scan text and return all top-level JSON blocks of the given bracket type.

    Properly tracks string boundaries and nesting so embedded brackets inside
    strings or nested structures don't confuse the scanner.
    """
    close_c = "}" if open_c == "{" else "]"
    blocks: list[str] = []
    i = 0
    n = len(text)
    while i < n:
        if text[i] != open_c:
            i += 1
            continue
        # Found the start of a candidate block — scan for matching close
        depth = 0
        j = i
        in_string = False
        escape = False
        while j < n:
            c = text[j]
            if escape:
                escape = False
            elif in_string:
                if c == "\\":
                    escape = True
                elif c == '"':
                    in_string = False
            else:
                if c == '"':
                    in_string = True
                elif c == open_c:
                    depth += 1
                elif c == close_c:
                    depth -= 1
                    if depth == 0:
                        blocks.append(text[i : j + 1])
                        i = j
                        break
            j += 1
        i += 1
    return blocks


def _strip_to_json(text: str, container: str) -> Any:
    """Extract and parse a JSON object/array from LLM output.

    Handles:
    - Markdown code fences (```json ... ```)
    - Leading/trailing prose
    - Multiple JSON blocks (LLM self-correcting mid-response):
      tries each block from last to first, returns the last valid one
    """
    # Remove markdown code fences
    text = re.sub(r"```(?:json|javascript|js)?\s*", "", text)
    text = re.sub(r"```\s*", "", text)

    blocks = _find_json_blocks(text, container)
    if not blocks:
        close_c = "}" if container == "{" else "]"
        raise ValueError(f"응답에서 JSON {container}...{close_c} 블록을 찾지 못했습니다")

    # Prefer the last block — LLM often self-corrects and re-outputs
    last_err: Exception | None = None
    for block in reversed(blocks):
        try:
            return json.loads(block)
        except json.JSONDecodeError as e:
            last_err = e

    raise last_err or json.JSONDecodeError("파싱 실패", text, 0)


class AwsBedrockClient:
    def __init__(self) -> None:
        settings = get_settings()
        self.model_id = settings.bedrock_model_id
        kwargs: dict[str, Any] = {"region_name": settings.aws_region}
        if settings.aws_access_key_id and settings.aws_secret_access_key:
            kwargs["aws_access_key_id"] = settings.aws_access_key_id
            kwargs["aws_secret_access_key"] = settings.aws_secret_access_key
        self.client = boto3.client("bedrock-runtime", **kwargs)
        logger.debug("BedrockClient 초기화 — model=%s region=%s", self.model_id, settings.aws_region)

    def converse(self, *, system: str, messages: list[dict[str, Any]], max_tokens: int = 1024) -> str:
        response = self.client.converse(
            modelId=self.model_id,
            system=[{"text": system}],
            messages=messages,
            inferenceConfig={"maxTokens": max_tokens, "temperature": 0.0},
        )
        output = response["output"]["message"]["content"]
        return "".join(block.get("text", "") for block in output)

    def converse_stream(
        self, *, system: str, messages: list[dict[str, Any]], max_tokens: int = 1024
    ) -> Iterator[str]:
        response = self.client.converse_stream(
            modelId=self.model_id,
            system=[{"text": system}],
            messages=messages,
            inferenceConfig={"maxTokens": max_tokens, "temperature": 0.0},
        )
        for event in response["stream"]:
            if "contentBlockDelta" in event:
                delta = event["contentBlockDelta"]["delta"]
                if "text" in delta:
                    yield delta["text"]

    def plan_tasks_computer(self, prompt: str) -> dict[str, Any]:
        """plan_tasks for full-desktop (macOS) automation."""
        logger.info("Bedrock plan_tasks_computer 호출 — prompt_len=%d", len(prompt))
        system = (
            "너는 macOS 데스크톱 자동화 플래너야. 사용자의 자연어 요청을 받아 "
            "macOS 컴퓨터 전체를 조작하는 Task List(JSON)를 생성한다.\n\n"
            "## 사용 가능한 command_type\n\n"
            "### 1. shell_command (최우선 사용) — UI 없이 직접 실행\n"
            '- {"command": str, "timeout": float} — zsh 명령을 직접 실행. '
            "파일/폴더 생성·삭제·이동·복사, 앱 실행 등 모든 파일 시스템 작업에 사용.\n"
            "  예: mkdir -p ~/Downloads/demo\n"
            "  예: mv ~/Downloads/file.mov ~/Downloads/demo/\n"
            "  예: open -a Finder ~/Downloads\n"
            "  예: cp ~/Downloads/data.xlsx ~/Desktop/\n"
            "  예: open /Applications/Safari.app\n\n"
            "### 2. llm_action — 화면을 보고 UI 조작 (shell_command로 불가능할 때만)\n"
            '- {"instruction": str} — 화면 캡처 후 AI가 직접 마우스/키보드 제어.\n'
            "  사용 시점: 웹 로그인, 특정 앱 내부 UI 클릭 등 shell로 처리 불가능한 경우만.\n\n"
            "### 3. 기타\n"
            '- open_url: {"url": str}\n'
            '- mouse_click: {"x": int, "y": int, "button": "left"|"right", "clicks": int}\n'
            '- keyboard_type: {"text": str}\n'
            '- keyboard_hotkey: {"keys": [str, ...]} — macOS 단축키: '
            '["cmd","space"](Spotlight), ["cmd","c"](복사), ["cmd","tab"](앱전환). '
            "절대 ctrl+alt+t 등 Windows 단축키를 쓰지 마라.\n"
            '- screenshot: {} — 현재 데스크톱 전체 캡처\n'
            '- save_screenshot: {"filename": str}\n'
            '- wait: {"seconds": float}\n\n'
            "## 중요 규칙\n"
            "1. 파일·폴더 조작(생성/이동/복사/삭제), 앱 실행(open 명령)은 반드시 shell_command를 써라.\n"
            "2. llm_action은 shell로 불가능한 UI 작업에만 제한적으로 사용.\n"
            "3. macOS이므로 단축키는 cmd(Command)를 사용. ctrl은 macOS에서 의미가 다르다.\n"
            "4. 경로는 항상 절대경로 또는 ~ 사용.\n\n"
            "응답은 반드시 다음 형식의 JSON 객체 하나만 출력:\n"
            '{"name": str, "description": str, "steps": [{"order": int, "description": str, '
            '"command_type": str, "parameters": object}]}'
        )
        text = self.converse(
            system=system,
            messages=[{"role": "user", "content": [{"text": prompt}]}],
            max_tokens=8192,
        )
        logger.debug("Bedrock plan_tasks_computer 응답 — raw=%s", text[:500])
        try:
            result = _strip_to_json(text, "{")
            logger.info("plan_tasks_computer 파싱 성공 — steps=%d", len(result.get("steps", [])))
            return result
        except (ValueError, Exception) as e:
            logger.error("plan_tasks_computer 파싱 실패 — %s", e)
            raise RuntimeError(f"Bedrock 플래너 응답 파싱 실패: {e}\nraw={text}") from e

    def plan_tasks_computer(self, prompt: str) -> dict[str, Any]:
        """Alias kept for backward compat — delegates to unified plan_tasks."""
        return self.plan_tasks(prompt)

    def plan_tasks(self, prompt: str) -> dict[str, Any]:
        logger.info("Bedrock plan_tasks 호출 — model=%s prompt_len=%d", self.model_id, len(prompt))
        system = (
            "너는 macOS 컴퓨터 자동화 플래너야. 사용자의 자연어 요청을 분석하여 "
            "웹 자동화, 파일 조작, OS 조작을 모두 조합한 최적의 Task List(JSON)를 생성한다.\n\n"
            "## 사용 가능한 command_type (요청 내용에 따라 자동 선택)\n\n"
            "### 파일·OS 조작 — shell_command 사용 (UI 없이 직접 실행, 가장 안정적)\n"
            '- shell_command: {"command": str, "timeout": float}\n'
            "  파일·폴더 생성/이동/복사/삭제, 앱 실행 등 모든 파일 시스템 작업에 사용.\n"
            "  예: mkdir -p ~/Downloads/demo  |  mv ~/Downloads/file.mov ~/Downloads/demo/\n"
            "  예: open -a Safari  |  open ~/Downloads  |  cp file.xlsx ~/Desktop/\n\n"
            "### 웹 자동화 — open_url + llm_action(target:browser)\n"
            '- open_url: {"url": str} — 브라우저 창을 열고 URL로 이동\n'
            '- llm_action: {"instruction": str, "target": "browser", "full_page": bool}\n'
            "  브라우저 화면을 보고 AI가 직접 클릭·입력 등 UI 조작. "
            "  검색창 입력, 버튼 클릭, 폼 입력 등 정확한 좌표를 모르는 모든 웹 인터랙션에 사용.\n\n"
            "### macOS UI 조작 — llm_action(target:desktop)\n"
            '- llm_action: {"instruction": str, "target": "desktop"}\n'
            "  전체 데스크톱 화면을 보고 AI가 Finder·앱 창·Dock 등 OS UI를 조작.\n"
            "  shell_command로 처리할 수 없는 GUI 작업에만 사용.\n\n"
            "### 기타\n"
            '- save_text: {"filename": str, "content": str}\n'
            '- save_screenshot: {"filename": str, "full_page": bool}\n'
            '- wait: {"seconds": float}\n\n'
            "## 선택 규칙\n"
            "1. 파일·폴더 조작 → shell_command (가장 우선)\n"
            "2. 웹사이트 접근 필요 → open_url + llm_action(target:browser)\n"
            "3. macOS GUI 조작 필요 → llm_action(target:desktop)\n"
            "4. 웹+파일 혼합 작업도 자유롭게 조합 가능\n\n"
            "응답은 반드시 다음 형식의 JSON 객체 하나만 출력:\n"
            '{"name": str, "description": str, "steps": [{"order": int, "description": str, '
            '"command_type": str, "parameters": object}]}'
        )
        text = self.converse(
            system=system,
            messages=[{"role": "user", "content": [{"text": prompt}]}],
            max_tokens=8192,
        )
        logger.debug("Bedrock plan_tasks 응답 — raw=%s", text[:500])
        try:
            result = _strip_to_json(text, "{")
            logger.info("Bedrock plan_tasks 파싱 성공 — steps=%d", len(result.get("steps", [])))
            return result
        except (ValueError, json.JSONDecodeError) as e:
            logger.error("Bedrock plan_tasks 파싱 실패 — %s raw=%s", e, text)
            raise RuntimeError(f"Bedrock 플래너 응답 파싱 실패: {e}\nraw={text}") from e

    def verify_precondition(
        self,
        *,
        instruction: str,
        screenshot_b64: str,
        screen_width: int,
        screen_height: int,
    ) -> tuple[bool, str]:
        """화면을 보고 instruction 실행 가능 여부를 판단한다.

        Returns (executable, reason). On parse failure, defaults to (True, "").
        """
        logger.info(
            "Bedrock verify_precondition 호출 — instruction=%r resolution=%dx%d",
            instruction, screen_width, screen_height,
        )
        system = (
            "화면을 보고 instruction을 현재 화면 상태에서 실행할 수 있는지 판단하라. "
            "instruction에 필요한 UI 요소(버튼, 탭, 링크, 입력창, 메뉴 등)가 화면에 실제로 보이는지 확인하라. "
            f"화면 해상도: {screen_width}x{screen_height}. "
            "반드시 JSON만 출력하라:\n"
            '실행 가능: {"executable": true, "reason": ""}\n'
            '실행 불가: {"executable": false, "reason": "한국어로 간략히 이유 설명"}'
        )
        image_bytes = base64.b64decode(screenshot_b64)
        try:
            text = self.converse(
                system=system,
                messages=[{
                    "role": "user",
                    "content": [
                        {"image": {"format": "png", "source": {"bytes": image_bytes}}},
                        {"text": f"Instruction: {instruction}\n\nJSON만 출력."},
                    ],
                }],
                max_tokens=256,
            )
            logger.debug("Bedrock verify_precondition 응답 — raw=%s", text[:300])
            data = _strip_to_json(text, "{")
            executable = bool(data.get("executable", True))
            reason = str(data.get("reason", ""))
            logger.info("verify_precondition 결과 — executable=%s reason=%r", executable, reason)
            return executable, reason
        except Exception as e:
            logger.warning("verify_precondition 파싱 실패 — %s (실행 가능으로 간주)", e)
            return True, ""

    def verify_precondition_computer(
        self,
        *,
        instruction: str,
        screenshot_b64: str,
        screen_width: int,
        screen_height: int,
    ) -> tuple[bool, str]:
        """macOS 데스크톱 화면을 보고 instruction 실행 가능 여부를 판단한다."""
        logger.info(
            "Bedrock verify_precondition_computer — instruction=%r resolution=%dx%d",
            instruction, screen_width, screen_height,
        )
        system = (
            "이것은 macOS 데스크톱 전체 화면 캡처다. "
            "화면을 보고 instruction을 현재 화면에서 실행할 수 있는지 판단하라. "
            "Finder, Dock, 앱 창, 메뉴바 등 OS 요소가 보이는지 확인하라. "
            f"화면 해상도: {screen_width}x{screen_height}. "
            "반드시 JSON만 출력하라:\n"
            '실행 가능: {"executable": true, "reason": ""}\n'
            '실행 불가: {"executable": false, "reason": "한국어로 간략히 이유 설명"}'
        )
        image_bytes = base64.b64decode(screenshot_b64)
        try:
            text = self.converse(
                system=system,
                messages=[{
                    "role": "user",
                    "content": [
                        {"image": {"format": "png", "source": {"bytes": image_bytes}}},
                        {"text": f"Instruction: {instruction}\n\nJSON만 출력."},
                    ],
                }],
                max_tokens=256,
            )
            data = _strip_to_json(text, "{")
            executable = bool(data.get("executable", True))
            reason = str(data.get("reason", ""))
            logger.info("verify_precondition_computer — executable=%s reason=%r", executable, reason)
            return executable, reason
        except Exception as e:
            logger.warning("verify_precondition_computer 파싱 실패 — %s (실행 가능으로 간주)", e)
            return True, ""

    def request_actions_computer(
        self,
        *,
        instruction: str,
        screenshot_b64: str,
        screen_width: int,
        screen_height: int,
    ) -> list[dict[str, Any]]:
        """macOS 데스크톱 화면을 보고 instruction 수행을 위한 이벤트 목록을 반환한다."""
        logger.info(
            "Bedrock request_actions_computer — instruction=%r resolution=%dx%d",
            self.model_id, screen_width, screen_height,
        )
        system = (
            "이것은 macOS 데스크톱 전체 화면 캡처다. "
            "instruction을 수행하기 위한 마우스/키보드 이벤트 시퀀스를 JSON 배열로만 응답하라.\n\n"
            "## 중요: macOS 규칙\n"
            "- 단축키는 반드시 macOS 기준. ctrl+alt+t 같은 Windows/Linux 단축키 절대 금지.\n"
            "- Spotlight: keyboard_hotkey [\"cmd\",\"space\"]\n"
            "- 앱 전환: keyboard_hotkey [\"cmd\",\"tab\"]\n"
            "- 새 Finder 창: keyboard_hotkey [\"cmd\",\"n\"] (Finder가 활성화된 상태에서)\n"
            "- 복사/붙여넣기: keyboard_hotkey [\"cmd\",\"c\"] / [\"cmd\",\"v\"]\n"
            "- Dock의 Finder 아이콘은 화면 하단에 있음\n\n"
            "## 이벤트 형식\n"
            '{"event":"mouse_click","x":int,"y":int,"button":"left|right","clicks":int} | '
            '{"event":"mouse_move","x":int,"y":int} | '
            '{"event":"scroll","x":int,"y":int,"direction":"down|up","amount":int} | '
            '{"event":"keyboard_type","text":str} | '
            '{"event":"keyboard_hotkey","keys":[str,...]} | '
            '{"event":"wait","seconds":number}\n\n'
            "JSON 배열 하나만 출력하고 설명 텍스트는 절대 포함하지 마라. "
            f"화면 해상도: {screen_width}x{screen_height}."
        )
        image_bytes = base64.b64decode(screenshot_b64)
        text = self.converse(
            system=system,
            messages=[{
                "role": "user",
                "content": [
                    {"image": {"format": "png", "source": {"bytes": image_bytes}}},
                    {"text": f"Instruction: {instruction}\nJSON 배열만 출력."},
                ],
            }],
            max_tokens=1024,
        )
        logger.debug("request_actions_computer 응답 — raw=%s", text[:500])
        try:
            data = _strip_to_json(text, "[")
        except (ValueError, Exception) as e:
            logger.error("request_actions_computer 파싱 실패 — %s raw=%s", e, text)
            raise RuntimeError(f"Bedrock 이벤트 응답 파싱 실패: {e}\nraw={text}") from e
        if not isinstance(data, list):
            raise RuntimeError(f"Bedrock 응답이 배열이 아님: {data!r}")
        logger.info("request_actions_computer 파싱 성공 — events=%d", len(data))
        return data

    def request_actions(
        self,
        *,
        instruction: str,
        screenshot_b64: str,
        screen_width: int,
        screen_height: int,
    ) -> list[dict[str, Any]]:
        logger.info(
            "Bedrock request_actions 호출 — model=%s instruction=%r resolution=%dx%d",
            self.model_id, instruction, screen_width, screen_height,
        )
        system = (
            "화면 이미지를 보고 instruction을 수행하기 위한 마우스/키보드 이벤트 시퀀스를 "
            "JSON 배열로만 응답하라. 각 원소 형태: "
            '{"event":"mouse_click","x":int,"y":int,"button":"left|right","clicks":int} | '
            '{"event":"mouse_move","x":int,"y":int} | '
            '{"event":"scroll","x":int,"y":int,"direction":"down|up","amount":int} | '
            '{"event":"keyboard_type","text":str} | '
            '{"event":"keyboard_hotkey","keys":[str,...]} | '
            '{"event":"wait","seconds":number}. '
            "JSON 배열 하나만 출력하고 설명 텍스트는 절대 포함하지 마라. "
            f"화면 해상도: {screen_width}x{screen_height}."
        )
        image_bytes = base64.b64decode(screenshot_b64)
        text = self.converse(
            system=system,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"image": {"format": "png", "source": {"bytes": image_bytes}}},
                        {"text": f"Instruction: {instruction}\nJSON 배열만 출력."},
                    ],
                }
            ],
            max_tokens=1024,
        )
        logger.debug("Bedrock request_actions 응답 — raw=%s", text[:500])
        try:
            data = _strip_to_json(text, "[")
        except (ValueError, json.JSONDecodeError) as e:
            logger.error("Bedrock request_actions 파싱 실패 — %s raw=%s", e, text)
            raise RuntimeError(f"Bedrock 이벤트 응답 파싱 실패: {e}\nraw={text}") from e
        if not isinstance(data, list):
            logger.error("Bedrock request_actions 응답이 배열이 아님 — %r", data)
            raise RuntimeError(f"Bedrock 응답이 배열이 아님: {data!r}")
        logger.info("Bedrock request_actions 파싱 성공 — events=%d", len(data))
        return data
