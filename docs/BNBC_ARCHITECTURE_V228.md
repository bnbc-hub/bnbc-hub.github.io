# BNBC 아키텍처 가이드 (v228)

모든 PIN 유저 기능(`BB LIVE`, `BB 스파링`, `Pado` 8경기 선택기, 실시간 접속자 바, 파이터 프로필·`H2H`, `TITLE`전, 연동 상태 점검)은 단일 표준 코어 레이어 **`window.BNBC_CORE`** (`mma/bnbc-core.js`) 위에서 동작합니다.

## 1. 로드 순서 계약 (`index.html`)
1. `./mma/bnbc-core.js?v=228` (**최상단 선로드**)
2. 엔진/데이터 (`mma-moves`, `mma-gacha`, `mma-audio`, `mma-combat`, `mma-pvp`, `mma-content`, `mma-choreo`, `mma-coach`)
3. UI/브리지 (`mma-presence-bar`, `mma-ui`, `fighter-profile-modal`, `mma-bridge`, `foty-2026`, `live-bout-tracker`, `bnbc-sync-health`, `pado-card-editor`, `super-rizin-6-trial`, `mma-flair`, `bb-sparring-banner`)

## 2. `window.BNBC_CORE` 표준 API
- `BNBC_CORE.normNick(v)`: 공백·언더스코어·대소문자 통일 정규화 (`iron_turtle === IRON TURTLE`, SQL `regexp_replace(lower(trim(...)), '[\s_]+', '', 'g')` 1:1 일치).
- `BNBC_CORE.getSession()`: `{ isLoggedIn, nickname, accountId, expiresAt }` 반환 (PIN 원문 비노출).
- `BNBC_CORE.getBridge()`: `BNBC_MMA_BRIDGE` / `BNBCMmaBridge` 통합 조회.
- `BNBC_CORE.rpc(fnName, params, { timeoutMs })`: PostgREST 표준 호출기 (`AbortController` 타임아웃 기본 8,000ms, `{ ok, data, error, code, status }` 반환).
- `BNBC_CORE.bus`: 경량 이벤트 버스 (`on`, `off`, `emit`).
  - 표준 이벤트: `session:changed`, `sparring:changed`, `bblive:updated`, `roster:changed`, `theme:changed`, `sync:health`.
- `BNBC_CORE.getHealth()`: 민감정보 0건 자가 진단 요약 (`coreVersion`, `bridgeReady`, `sessionReady`, `nickNormCheck`, `lastRpcError`, `busEvents`).

## 3. 신규 기능 추가 체크리스트 (2027 시즌 · 10인+ 확장 대비)
1. 닉네임·계정 키 비교 시 `.trim().toLowerCase()` 대신 **`BNBC_CORE.normNick()`** 사용.
2. 신규 Supabase RPC 호출 시 **`BNBC_CORE.rpc()`** 사용 (고유 `fetch` 래퍼 및 `.catch(() => {})` 금지).
3. 상태 변경 후 **`BNBC_CORE.bus.emit(...)`**으로 알림을 보내 Split-Brain 방지.
4. 새 전역 객체 이름 추가 시 `BNBC_CORE` 정적 감사(정의 없는 참조 0건) 통과 확인.
5. 코드·로그·SQL·진단 JSON 어디에도 실제 4자리 PIN·비밀번호·`service_role` 키를 포함하지 않음.
