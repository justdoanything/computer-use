# 동작 흐름

## 전체 구조

```mermaid
flowchart TD
    subgraph PHASE1 ["① 작업 정의"]
        direction LR
        A([사용자]) -->|자연어로 원하는 작업 입력| P[AI Planner]
        P -->|Step 목록 자동 생성| STEPS
        A -->|직접 Step 추가·편집| STEPS

        STEPS["완성된 Step 목록
        ───────────────────
        1. open_url       → 사이트 접속
        2. llm_action     → AI가 화면 보고 조작
        3. llm_action     → AI가 화면 보고 조작
        4. save_screenshot → 결과 저장
        "]
    end

    subgraph PHASE2 ["② 작업 실행"]
        direction TB
        NEXT{다음 Step?} -->|있음| TYPE{Step 유형}

        TYPE -->|"open_url
        mouse_click
        keyboard_type
        wait 등"| DIRECT["직접 실행
        (좌표·URL·텍스트가
        이미 정해져 있음)"]

        TYPE -->|llm_action| CAP["① 현재 화면 캡처"]
        CAP --> CHK["② LLM에 질의
        '이 화면에서 실행 가능한가?'"]
        CHK -->|불가능| ERR["에러 표시
        이후 Step 전체 중단"]
        CHK -->|가능| REQ["③ LLM에 요청
        화면 이미지 + 해야 할 일 + 해상도"]
        REQ --> RES["④ LLM이 이벤트 목록 반환
        ──────────────────────
        mouse_click  (x, y)
        keyboard_type  '검색어'
        scroll  down  300px
        …"]
        RES --> RUN["⑤ 이벤트 순차 실행
        (브라우저 실제 조작)"]
        RUN --> DIRECT

        DIRECT --> NEXT
        NEXT -->|"없음
        (모두 완료)"| DONE
    end

    PHASE1 -->|실행 시작| PHASE2
    DONE([완료]) --> SAVE["실행 이력 저장
    (단계별 결과·로그·스크린샷)"]
```

---

## 역할 분담

```mermaid
sequenceDiagram
    actor User as 사용자
    participant App as Application
    participant LLM as LLM (AI)
    participant Browser as Browser

    Note over User,Browser: ① 작업 정의
    User->>App: 자연어로 원하는 작업 설명
    App->>LLM: 작업을 Step 목록으로 변환 요청
    LLM-->>App: Step 목록 반환
    App-->>User: Step 목록 표시 (수정 가능)

    Note over User,Browser: ② 작업 실행
    User->>App: 실행 버튼 클릭

    loop 각 Step 반복
        alt 직접 실행 (open_url / mouse_click 등)
            App->>Browser: 명령 직접 전달
            Browser-->>App: 완료
        else llm_action
            App->>Browser: 화면 캡처 요청
            Browser-->>App: 스크린샷 반환

            App->>LLM: 이미지 + 지시문 전달
            Note right of LLM: "지금 화면에서<br/>검색창을 찾아 클릭하고<br/>텍스트를 입력해"
            LLM-->>App: 이벤트 목록 반환
            Note left of App: [{mouse_click, x, y},<br/>{keyboard_type, "검색어"},<br/>{keyboard_hotkey, Enter}]

            App->>Browser: 이벤트 순차 실행
            Browser-->>App: 완료
        end
    end

    App-->>User: 실행 결과 표시
```

---

## 핵심 아이디어

> **기존 자동화 도구**는 버튼의 위치(좌표)를 사람이 미리 알아야 합니다.
>
> **이 애플리케이션**은 LLM이 현재 화면을 직접 보고 "어디를 클릭해야 하는지"를 스스로 판단합니다.
> 사용자는 *무엇을 할지*만 알려주면 됩니다.
