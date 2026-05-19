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

    def plan_tasks(self, prompt: str) -> dict[str, Any]:
        logger.info("Bedrock plan_tasks 호출 — model=%s prompt_len=%d", self.model_id, len(prompt))
        system = (
            "너는 Computer-Use 데모용 작업 플래너야. 사용자의 자연어 요청을 받아 "
            "실행 가능한 Task List(JSON)를 생성한다.\n\n"
            "사용 가능한 command_type과 반드시 지켜야 할 parameters 형식:\n"
            '- open_url: {"url": str}\n'
            '- mouse_click: {"x": int, "y": int, "button": "left"|"right", "clicks": int} '
            "— 반드시 픽셀 좌표(x, y)를 사용. selector 불가. 좌표를 알 수 없을 때는 llm_action을 써라.\n"
            '- mouse_move: {"x": int, "y": int}\n'
            '- keyboard_type: {"text": str}\n'
            '- keyboard_hotkey: {"keys": [str, ...]}\n'
            '- screenshot: {"full_page": bool} — full_page=true이면 스크롤 없이 페이지 전체 캡처\n'
            '- llm_action: {"instruction": str, "full_page": bool} '
            "— 화면을 보고 UI 요소를 찾아 클릭/입력 등 복합 행동을 수행할 때 사용. "
            "검색창 클릭, 버튼 찾기, 폼 입력 등 정확한 좌표를 모르는 모든 UI 인터랙션에 적합. "
            "full_page=true이면 전체 페이지 이미지를 보고 판단.\n"
            '- save_text: {"filename": str, "content": str}\n'
            '- save_screenshot: {"filename": str, "full_page": bool} — full_page=true이면 페이지 전체 저장\n'
            '- wait: {"seconds": float}\n\n'
            "규칙: mouse_click에는 반드시 정수 x, y 좌표만 넣어라. "
            "웹 페이지에서 UI 요소와 상호작용할 때는 llm_action을 사용하라.\n\n"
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
