# Computer Use Claude

사용자가 자연어로 작업을 입력하면 LLM이 화면을 보고 마우스/키보드 이벤트를 생성하여 실행하는 데모 애플리케이션.

## 구성
- `frontend/` — React + Vite + TypeScript + MUI
- `backend/`  — Python + FastAPI (네이티브 실행, pyautogui로 마우스/키보드 제어)
- `docker-compose.yml` — PostgreSQL

## 사전 준비
- Python 3.11+, Node.js 20+, Docker
- macOS의 경우 **시스템 설정 → 개인 정보 보호 및 보안 → 손쉬운 사용 / 화면 기록**에서 터미널(또는 Python)에 권한 부여
- 환경변수: `backend/.env` 파일을 만들어 사용 (`.env.example` 참고)

## 실행
```bash
# 1) DB
docker compose up -d

# 2) Backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env  # 값 채우기
uvicorn app.main:app --reload --port 8000

# 3) Frontend
cd frontend
npm install
npm run dev
```

기본 포트: Frontend `http://localhost:5173`, Backend `http://localhost:8000`.

## 종료
```bash
docker compose down
```

## 주요 흐름
- **작업 실행 화면 (`/tasks`)**: 등록된 Task 목록을 Grid로 표시. 행 클릭 시 상세 편집 화면, 우상단 "+생성" 버튼으로 신규 작성.
- **신규 작성 (`/tasks/new`)**: Planner Agent 체크박스로 자연어 → Task List 자동 생성. 직접 Row 단위 편집도 가능. **작업 실행** 성공 후에만 **작업 생성** 버튼이 활성화됨. Steps를 수정하면 다시 비활성화.
- **상세 편집 (`/tasks/:id`)**: 동일한 편집 UI에 버전(V1/V2/...) 표시 + "버전 이력 확인" 다이얼로그 (Accordion으로 펼침).
- **이력 화면 (`/history`)**: 모든 실행 이력 Grid. 행 클릭 시 단계별 logs/result/error를 포함한 상세 이력.

## Command Type
`open_url, mouse_click, mouse_move, keyboard_type, keyboard_hotkey, screenshot, llm_action, save_text, save_screenshot, wait`

`llm_action`은 화면 캡처 → 선택한 LLM Provider에 instruction과 함께 전달 → LLM이 반환한 이벤트들을 실행하는 핵심 step입니다. parameters 예: `{"instruction": "검색창을 찾아 'Computer Use'를 입력하고 엔터"}`
