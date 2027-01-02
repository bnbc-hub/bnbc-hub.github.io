# BNBC 아키텍처 가이드 (v230)

`BB 스파링` → `BB LIVE` → `2027 정규 시즌` 토너먼트가 모두 동일한 3종 코어 레이어 위에서 구동됩니다.

## 1. 로드 순서 계약 (`index.html`)
1. `./mma/bnbc-core.js?v=230` (**`window.BNBC_CORE`** — 정규화·세션·RPC·버스·자가 진단)
2. `./mma/sparring-sync-engine.js?v=230` (**`window.BNBC_SPARRING_ENGINE`** — 5단계 FSM·적응형 폴링·자동 합류·상태 모니터)
3. `./mma/tactical-orders.js?v=230` (**`window.BNBC_TACTICAL_ORDERS`** — 5종 작전 명령)
4. 기존 엔진 및 UI/브리지 모듈

## 2. 결정론적 5단계 상태 머신 (`BNBC_SPARRING_ENGINE`)
- `IDLE → PENDING → ACCEPTED_LAUNCHING → RUNNING → FINISHED`
- 동일 `roomId` 중복 기동 원천 차단 (`_startedRoomIds`).
- 적응형 폴링: `pending`/`active` 시 **2,000ms**, 평시 **8,000ms**, 오류 시 지수 백오프(최대 30,000ms), `visibilitychange` 복귀 시 즉시 1회 폴링.
- 새로고침/모바일 복귀: `startedAt` 기반 `computeElapsedState()`로 라운드·경과시간 계산 후 자동 합류.
- 모든 상태 변화는 `BNBC_CORE.bus.emit('sparring:state', snapshot)`으로 전파해 배지·모달·아레나·상태 바·작전 명령 바가 SSoT로 일치.

## 3. 진단 JSON 규약 (민감정보 0건)
- `BNBC_SPARRING_ENGINE.getDiagnostics()` → `{ version, phase, shortRoomId, fastMode, pollIntervalMs, connStatus, lastSyncAt, lastError, pendingCount, logCount }` (PIN·키 0건).
