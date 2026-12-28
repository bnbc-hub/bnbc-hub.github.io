/**
 * ============================================================================
 * MMA GYM MANAGER - UFC UNIFIED RULES 150 MOVES DATABASE (mma/mma-moves.js)
 * ============================================================================
 * 구성: 펀치 24 + 엘보우/니킥 16 + 킥 28 + 클린치/TD 24 + 그라운드 타격 8
 *       + 그라운드 전환 20 + 서브미션 30 = 총 150개 (공용 기본기 10개 포함)
 * ============================================================================
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MMA_MOVES_150 = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  return [
  {
    "id": "M001_PUNCH_JAB_STD",
    "name": "스탠다드 잽 (리드 잽)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": true,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": -0.02,
      "P3_MID_SHORT": 0.04,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.78,
    "baseDamage": 8,
    "koMultiplier": 0.25,
    "staminaCost": 4,
    "counterRisk": 0.1,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.45,
      "POW": 0.1
    },
    "tags": [
      "JAB",
      "VOLUME",
      "COMBO"
    ],
    "effect": "거리 측정 및 다음 콤비네이션 명중률 +6% 보정"
  },
  {
    "id": "M002_PUNCH_STEP_JAB",
    "name": "스텝인 잽 (전진 잽)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.03,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.72,
    "baseDamage": 10,
    "koMultiplier": 0.35,
    "staminaCost": 6,
    "counterRisk": 0.16,
    "statWeights": {
      "STR": 0.4,
      "SPD": 0.45,
      "POW": 0.15
    },
    "tags": [
      "JAB",
      "SWITCH",
      "COMBO"
    ],
    "effect": "적중 시 거리를 1단계 좁혀 근접·중단거리로 진입"
  },
  {
    "id": "M003_PUNCH_DOUBLE_JAB",
    "name": "더블 잽 (2연속 잽)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": -0.02,
      "P3_MID_SHORT": 0.05
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.74,
    "baseDamage": 12,
    "koMultiplier": 0.3,
    "staminaCost": 7,
    "counterRisk": 0.14,
    "statWeights": {
      "STR": 0.4,
      "SPD": 0.4,
      "CRD": 0.2
    },
    "tags": [
      "JAB",
      "VOLUME",
      "COMBO"
    ],
    "effect": "2연타 판정, 상대 가드 시야 차단 및 판정 포인트 우위"
  },
  {
    "id": "M004_PUNCH_BODY_JAB",
    "name": "바디 잽 (레벨체인지 잽)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": -0.01,
      "P3_MID_SHORT": 0.04
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.75,
    "baseDamage": 9,
    "koMultiplier": 0.15,
    "staminaCost": 5,
    "counterRisk": 0.15,
    "statWeights": {
      "STR": 0.4,
      "SPD": 0.45,
      "WR": 0.15
    },
    "tags": [
      "JAB",
      "BODY",
      "TD"
    ],
    "effect": "상대 시선을 아래로 끌어 다음 턴 헤드 타격·태클 성공률 +7%"
  },
  {
    "id": "M005_PUNCH_STOP_JAB",
    "name": "카운터 잽 (스톱 잽)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P3_MID_SHORT": 0.05,
      "P4_MID_LONG": 0.07
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.7,
    "baseDamage": 11,
    "koMultiplier": 0.5,
    "staminaCost": 5,
    "counterRisk": 0.13,
    "statWeights": {
      "STR": 0.5,
      "SPD": 0.35,
      "POW": 0.15
    },
    "tags": [
      "JAB",
      "COUNTER"
    ],
    "effect": "상대 전진 시도 시 발동 우대, 거리 좁히기 차단"
  },
  {
    "id": "M006_PUNCH_UP_JAB",
    "name": "업 잽 (하단 기습 잽)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P2_CLOSE": 0.01,
      "P3_MID_SHORT": 0.04
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.73,
    "baseDamage": 10,
    "koMultiplier": 0.4,
    "staminaCost": 5,
    "counterRisk": 0.14,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.45,
      "POW": 0.1
    },
    "tags": [
      "JAB",
      "COUNTER",
      "SWITCH"
    ],
    "effect": "하이 가드 틈새 관통, 방어 관통률 +10%"
  },
  {
    "id": "M007_PUNCH_REAR_CROSS",
    "name": "리어 크로스 (스트레이트)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": true,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": -0.03,
      "P3_MID_SHORT": 0.05,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.66,
    "baseDamage": 17,
    "koMultiplier": 1.2,
    "staminaCost": 8,
    "counterRisk": 0.2,
    "statWeights": {
      "STR": 0.45,
      "POW": 0.4,
      "SPD": 0.15
    },
    "tags": [
      "STRAIGHT",
      "COMBO"
    ],
    "effect": "정통 직선 강타, 사우스포·긴 팔 리치에서 위력 극대화"
  },
  {
    "id": "M008_PUNCH_BODY_CROSS",
    "name": "바디 크로스 (명치 스트레이트)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": -0.02,
      "P3_MID_SHORT": 0.04
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.68,
    "baseDamage": 15,
    "koMultiplier": 0.65,
    "staminaCost": 8,
    "counterRisk": 0.22,
    "statWeights": {
      "STR": 0.4,
      "POW": 0.4,
      "SPD": 0.2
    },
    "tags": [
      "STRAIGHT",
      "BODY"
    ],
    "effect": "적중 시 상대 라운드 체력(피로도) 추가 -3% 소모"
  },
  {
    "id": "M009_PUNCH_COUNTER_CROSS",
    "name": "카운터 크로스 (크로스 카운터)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": -0.02,
      "P3_MID_SHORT": 0.05
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.58,
    "baseDamage": 21,
    "koMultiplier": 1.55,
    "staminaCost": 9,
    "counterRisk": 0.25,
    "statWeights": {
      "STR": 0.5,
      "POW": 0.35,
      "SPD": 0.15
    },
    "tags": [
      "STRAIGHT",
      "COUNTER"
    ],
    "effect": "상대 잽·원투 진입 맞받아칠 시 명중률 +10% 및 치명타"
  },
  {
    "id": "M010_PUNCH_PULL_COUNTER",
    "name": "풀 카운터 스트레이트 (스웨이 카운터)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": -0.01,
      "P3_MID_SHORT": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.56,
    "baseDamage": 22,
    "koMultiplier": 1.65,
    "staminaCost": 9,
    "counterRisk": 0.22,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.35,
      "POW": 0.2
    },
    "tags": [
      "STRAIGHT",
      "COUNTER"
    ],
    "effect": "상체 회피 직후 반격, 적중 시 높은 확률로 다운(녹다운) 유발"
  },
  {
    "id": "M011_PUNCH_LEAD_HOOK",
    "name": "리드 훅 (레프트 훅)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": true,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.03,
      "P2_CLOSE": -0.02,
      "P3_MID_SHORT": 0.04
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.64,
    "baseDamage": 17,
    "koMultiplier": 1.35,
    "staminaCost": 8,
    "counterRisk": 0.21,
    "statWeights": {
      "STR": 0.45,
      "POW": 0.35,
      "SPD": 0.2
    },
    "tags": [
      "HOOK",
      "COMBO"
    ],
    "effect": "사각지대 측면 강타, 짧은 팔 인파이터는 P2 회전력 보너스"
  },
  {
    "id": "M012_PUNCH_REAR_HOOK",
    "name": "리어 훅 (라이트 훅)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": true,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P2_CLOSE": -0.03,
      "P3_MID_SHORT": 0.05
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.62,
    "baseDamage": 18,
    "koMultiplier": 1.35,
    "staminaCost": 9,
    "counterRisk": 0.24,
    "statWeights": {
      "STR": 0.45,
      "POW": 0.4,
      "SPD": 0.15
    },
    "tags": [
      "HOOK",
      "COMBO"
    ],
    "effect": "적중 시 상대 턱 내구도 피해 가중, 팔 길이에 따라 P2/P3 유불리 분기"
  },
  {
    "id": "M013_PUNCH_CHECK_HOOK",
    "name": "체크 훅 (피벗 카운터 훅)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P2_CLOSE": -0.01,
      "P3_MID_SHORT": 0.04
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.63,
    "baseDamage": 16,
    "koMultiplier": 1.4,
    "staminaCost": 8,
    "counterRisk": 0.16,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.4,
      "POW": 0.15
    },
    "tags": [
      "HOOK",
      "COUNTER"
    ],
    "effect": "측면 피벗 이탈 동시 타격, 상대 전진 압박 저지 및 거리 유지"
  },
  {
    "id": "M014_PUNCH_LIVER_SHOT",
    "name": "리버 샷 (리드 바디 훅)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.03,
      "P2_CLOSE": -0.02
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.65,
    "baseDamage": 17,
    "koMultiplier": 1.1,
    "staminaCost": 8,
    "counterRisk": 0.22,
    "statWeights": {
      "STR": 0.4,
      "POW": 0.45,
      "SPD": 0.15
    },
    "tags": [
      "HOOK",
      "BODY"
    ],
    "effect": "간 부위 정타 시 바디 TKO 가능, 상대 체력 -5% 추가 감소"
  },
  {
    "id": "M015_PUNCH_REAR_BODY_HOOK",
    "name": "리어 바디 훅 (복부 강타)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.03,
      "P2_CLOSE": -0.02
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.63,
    "baseDamage": 16,
    "koMultiplier": 0.85,
    "staminaCost": 8,
    "counterRisk": 0.24,
    "statWeights": {
      "STR": 0.35,
      "POW": 0.5,
      "SPD": 0.15
    },
    "tags": [
      "HOOK",
      "BODY"
    ],
    "effect": "갈비뼈 누적 피해, 상대 라운드 후반 전투력 저하"
  },
  {
    "id": "M016_PUNCH_DIRTY_SHORT_HOOK",
    "name": "쇼트 더티 훅 (클린치 단타 훅)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.04,
      "P2_CLOSE": -0.01
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.71,
    "baseDamage": 14,
    "koMultiplier": 0.95,
    "staminaCost": 6,
    "counterRisk": 0.15,
    "statWeights": {
      "STR": 0.4,
      "POW": 0.35,
      "WR": 0.25
    },
    "tags": [
      "HOOK",
      "CLINCH"
    ],
    "effect": "클린치 한 손 제어 상태 연타, 팔 짧은 선수에게 강한 회전 보너스"
  },
  {
    "id": "M017_PUNCH_LEAD_UPPERCUT",
    "name": "리드 어퍼컷 (근접 올려치기)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.03,
      "P2_CLOSE": -0.02
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.62,
    "baseDamage": 16,
    "koMultiplier": 1.3,
    "staminaCost": 8,
    "counterRisk": 0.23,
    "statWeights": {
      "STR": 0.45,
      "POW": 0.35,
      "SPD": 0.2
    },
    "tags": [
      "UPPERCUT",
      "COUNTER"
    ],
    "effect": "상대 레벨체인지·태클 진입 시 명중률 +12% 보정"
  },
  {
    "id": "M018_PUNCH_REAR_UPPERCUT",
    "name": "리어 어퍼컷 (파워 어퍼컷)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.04,
      "P2_CLOSE": -0.02
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.57,
    "baseDamage": 21,
    "koMultiplier": 1.6,
    "staminaCost": 10,
    "counterRisk": 0.28,
    "statWeights": {
      "POW": 0.5,
      "STR": 0.35,
      "SPD": 0.15
    },
    "tags": [
      "UPPERCUT",
      "COUNTER"
    ],
    "effect": "턱 끝 정타 시 단발 실신 KO 확률 급상승"
  },
  {
    "id": "M019_PUNCH_BODY_UPPERCUT",
    "name": "바디 어퍼컷 (명치 올려치기)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.03,
      "P2_CLOSE": -0.01
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.67,
    "baseDamage": 15,
    "koMultiplier": 0.75,
    "staminaCost": 7,
    "counterRisk": 0.19,
    "statWeights": {
      "STR": 0.4,
      "POW": 0.4,
      "WR": 0.2
    },
    "tags": [
      "UPPERCUT",
      "BODY",
      "CLINCH"
    ],
    "effect": "클린치 밀착 상태에서 상대 호흡 차단 및 체력 -4%"
  },
  {
    "id": "M020_PUNCH_OVERHAND",
    "name": "오버핸드 펀치 (오버핸드 라이트/레프트)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P2_CLOSE": -0.02,
      "P3_MID_SHORT": 0.04
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.53,
    "baseDamage": 24,
    "koMultiplier": 1.75,
    "staminaCost": 12,
    "counterRisk": 0.32,
    "statWeights": {
      "POW": 0.55,
      "STR": 0.3,
      "WR": 0.15
    },
    "tags": [
      "OVERHAND",
      "TD"
    ],
    "effect": "레슬링 태클 페이크와 연계 시 명중률 +8%, 빗나가면 큰 카운터 위험"
  },
  {
    "id": "M021_PUNCH_SHIFTING_STRAIGHT",
    "name": "시프팅 스트레이트 (스위치 전진 펀치)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": -0.02,
      "P3_MID_SHORT": 0.04,
      "P4_MID_LONG": 0.05
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.61,
    "baseDamage": 18,
    "koMultiplier": 1.35,
    "staminaCost": 10,
    "counterRisk": 0.24,
    "statWeights": {
      "SPD": 0.4,
      "STR": 0.4,
      "POW": 0.2
    },
    "tags": [
      "SWITCH",
      "STRAIGHT"
    ],
    "effect": "스탠스 전환 동시 돌진, 스위치 친화/블랙 스위치 특전 시 명중+10%"
  },
  {
    "id": "M022_PUNCH_SUPERMAN",
    "name": "슈퍼맨 펀치 (페이크 도약 스트레이트)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.03,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.55,
    "baseDamage": 19,
    "koMultiplier": 1.3,
    "staminaCost": 12,
    "counterRisk": 0.28,
    "statWeights": {
      "SPD": 0.45,
      "STR": 0.35,
      "POW": 0.2
    },
    "tags": [
      "FLYING",
      "STRAIGHT",
      "SWITCH"
    ],
    "effect": "로우킥 페이크 후 원거리 도약 강타, 적중 시 거리 1단계 단축"
  },
  {
    "id": "M023_PUNCH_SPIN_BACKFIST",
    "name": "스피닝 백피스트 (회전 등주먹)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P2_CLOSE": 0.01,
      "P3_MID_SHORT": 0.05
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.46,
    "baseDamage": 23,
    "koMultiplier": 1.7,
    "staminaCost": 13,
    "counterRisk": 0.38,
    "statWeights": {
      "SPD": 0.4,
      "STR": 0.35,
      "POW": 0.25
    },
    "tags": [
      "SPIN",
      "COUNTER"
    ],
    "effect": "사각 회전 기습, 빗나갈 경우 백 포지션 허용 위험 증가"
  },
  {
    "id": "M024_PUNCH_VOLUME_COMBO",
    "name": "3연타 포켓 콤비네이션 (잽-크로스-훅)",
    "category": "PUNCH",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P2_CLOSE": -0.02,
      "P3_MID_SHORT": 0.04
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.67,
    "baseDamage": 20,
    "koMultiplier": 1.1,
    "staminaCost": 11,
    "counterRisk": 0.21,
    "statWeights": {
      "STR": 0.4,
      "SPD": 0.35,
      "CRD": 0.25
    },
    "tags": [
      "VOLUME",
      "COMBO",
      "HOOK"
    ],
    "effect": "연속 유효타 누적, 볼륨 타격가 체형 시 추가 1타 발동"
  },
  {
    "id": "M025_ELBOW_LEAD_HORIZ",
    "name": "리드 수평 엘보우 (근접 횡 엘보우)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.02,
      "P2_CLOSE": 0.02
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.66,
    "baseDamage": 16,
    "koMultiplier": 1.25,
    "staminaCost": 7,
    "counterRisk": 0.18,
    "statWeights": {
      "STR": 0.45,
      "POW": 0.35,
      "SPD": 0.2
    },
    "tags": [
      "ELBOW",
      "CLINCH"
    ],
    "effect": "높은 열상(컷) 유발 확률, 출혈 시 상대 명중률 -5%"
  },
  {
    "id": "M026_ELBOW_REAR_HORIZ",
    "name": "리어 수평 엘보우 (강타 횡 엘보우)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.02,
      "P2_CLOSE": 0.02
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.61,
    "baseDamage": 19,
    "koMultiplier": 1.45,
    "staminaCost": 8,
    "counterRisk": 0.22,
    "statWeights": {
      "POW": 0.45,
      "STR": 0.4,
      "SPD": 0.15
    },
    "tags": [
      "ELBOW",
      "CLINCH"
    ],
    "effect": "초근접 강타 및 안면 열상 유발, 가드 관통력 높음"
  },
  {
    "id": "M027_ELBOW_STEPIN_SLASH",
    "name": "스텝인 슬래싱 엘보우 (전진 대각선 엘보우)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P2_CLOSE": 0.01,
      "P3_MID_SHORT": 0.04
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.59,
    "baseDamage": 19,
    "koMultiplier": 1.4,
    "staminaCost": 9,
    "counterRisk": 0.25,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.35,
      "POW": 0.2
    },
    "tags": [
      "ELBOW",
      "SWITCH"
    ],
    "effect": "스텝인 거리 단축 + 눈썹 부위 열상 확률 2배"
  },
  {
    "id": "M028_ELBOW_UPWARD",
    "name": "업 엘보우 (하단 올려치기 엘보우)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.02,
      "P2_CLOSE": 0.01
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.63,
    "baseDamage": 18,
    "koMultiplier": 1.45,
    "staminaCost": 8,
    "counterRisk": 0.2,
    "statWeights": {
      "STR": 0.45,
      "POW": 0.35,
      "SPD": 0.2
    },
    "tags": [
      "ELBOW",
      "COUNTER"
    ],
    "effect": "상대 양손 하이 가드 중앙을 정면 돌파하는 수직 올려치기"
  },
  {
    "id": "M029_ELBOW_CLINCH_BREAK",
    "name": "클린치 브레이크 엘보우 (이탈 기습 팔꿈치)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.01,
      "P2_CLOSE": 0.02
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.68,
    "baseDamage": 17,
    "koMultiplier": 1.35,
    "staminaCost": 7,
    "counterRisk": 0.14,
    "statWeights": {
      "STR": 0.45,
      "WR": 0.3,
      "SPD": 0.25
    },
    "tags": [
      "ELBOW",
      "CLINCH",
      "COUNTER"
    ],
    "effect": "클린치 해제 순간 기습 강타 후 P2/P3 거리로 안전 이탈"
  },
  {
    "id": "M030_ELBOW_SPINNING_BACK",
    "name": "스피닝 백 엘보우 (회전 팔꿈치)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.01,
      "P2_CLOSE": 0.03
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.45,
    "baseDamage": 25,
    "koMultiplier": 1.85,
    "staminaCost": 13,
    "counterRisk": 0.39,
    "statWeights": {
      "STR": 0.4,
      "SPD": 0.35,
      "POW": 0.25
    },
    "tags": [
      "ELBOW",
      "SPIN"
    ],
    "effect": "최상급 일격 KO 배율 및 출혈 유발, 빗나가면 백 노출 위험"
  },
  {
    "id": "M031_ELBOW_DOWNWARD_126",
    "name": "다운워드 엘보우 (수직 내려찍기 엘보우)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.01,
      "P2_CLOSE": 0.02
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.58,
    "baseDamage": 20,
    "koMultiplier": 1.4,
    "staminaCost": 9,
    "counterRisk": 0.24,
    "statWeights": {
      "POW": 0.45,
      "STR": 0.35,
      "WR": 0.2
    },
    "tags": [
      "ELBOW",
      "CLINCH"
    ],
    "effect": "UFC 개정 룰 합법 기술, 머리 숙인 태클 방어 시 위력 +15%"
  },
  {
    "id": "M032_ELBOW_SHORT_COUNTER",
    "name": "카운터 쇼트 엘보우 (진입 차단 팔꿈치)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.02,
      "P2_CLOSE": 0.02
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.62,
    "baseDamage": 18,
    "koMultiplier": 1.5,
    "staminaCost": 7,
    "counterRisk": 0.18,
    "statWeights": {
      "STR": 0.5,
      "SPD": 0.3,
      "POW": 0.2
    },
    "tags": [
      "ELBOW",
      "COUNTER"
    ],
    "effect": "상대 훅/오버핸드 진입을 안쪽 궤적으로 먼저 끊는 카운터"
  },
  {
    "id": "M033_KNEE_STEPIN_BODY",
    "name": "스탠딩 바디 니킥 (스텝인 복부 니킥)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.01,
      "P2_CLOSE": 0.04
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.65,
    "baseDamage": 18,
    "koMultiplier": 1.1,
    "staminaCost": 9,
    "counterRisk": 0.24,
    "statWeights": {
      "STR": 0.4,
      "POW": 0.4,
      "SPD": 0.2
    },
    "tags": [
      "KNEE",
      "BODY"
    ],
    "effect": "명치 정타 시 상대 체력 -6%, 다리가 긴 선수에게 명중 보정"
  },
  {
    "id": "M034_KNEE_SWITCH_BODY",
    "name": "스위치 바디 니킥 (스탠스 전환 복부 니킥)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P2_CLOSE": 0.03,
      "P3_MID_SHORT": 0.05
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.62,
    "baseDamage": 19,
    "koMultiplier": 1.15,
    "staminaCost": 10,
    "counterRisk": 0.25,
    "statWeights": {
      "SPD": 0.35,
      "STR": 0.35,
      "POW": 0.3
    },
    "tags": [
      "KNEE",
      "BODY",
      "SWITCH"
    ],
    "effect": "스위치 스텝으로 사거리 확장, 상대 복부 충격 및 스턴 유발"
  },
  {
    "id": "M035_KNEE_THAI_CLINCH_BODY",
    "name": "타이 클린치 바디 니킥 (더블 칼라타이 복부)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.02
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.74,
    "baseDamage": 17,
    "koMultiplier": 1.05,
    "staminaCost": 8,
    "counterRisk": 0.16,
    "statWeights": {
      "WR": 0.35,
      "POW": 0.35,
      "STR": 0.3
    },
    "tags": [
      "KNEE",
      "CLINCH",
      "BODY"
    ],
    "effect": "초근접 목 제압 후 복부 연타, 상대 체력 -5% 및 클린치 유지"
  },
  {
    "id": "M036_KNEE_THAI_CLINCH_HEAD",
    "name": "타이 클린치 헤드 니킥 (안면 무릎 강타)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.03
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.56,
    "baseDamage": 23,
    "koMultiplier": 1.7,
    "staminaCost": 11,
    "counterRisk": 0.26,
    "statWeights": {
      "STR": 0.35,
      "POW": 0.4,
      "WR": 0.25
    },
    "tags": [
      "KNEE",
      "CLINCH"
    ],
    "effect": "상대 머리를 끌어내려 안면 직격, 장신·긴 다리일수록 적중 우대"
  },
  {
    "id": "M037_KNEE_CLINCH_THIGH",
    "name": "클린치 허벅지 니킥 (케이지 대퇴부 니킥)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.0
    },
    "targetPart": "THIGH",
    "baseAccuracy": 0.82,
    "baseDamage": 10,
    "koMultiplier": 0.1,
    "staminaCost": 5,
    "counterRisk": 0.09,
    "statWeights": {
      "WR": 0.45,
      "CRD": 0.35,
      "POW": 0.2
    },
    "tags": [
      "KNEE",
      "CLINCH",
      "WRESTLE"
    ],
    "effect": "저위험 판정 점수 확보 + 상대 하체 피로 누적(TD 방어 저하)"
  },
  {
    "id": "M038_KNEE_INTERCEPT_COUNTER",
    "name": "인터셉트 카운터 니킥 (태클 저지 니킥)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P2_CLOSE": 0.02,
      "P3_MID_SHORT": 0.04
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.5,
    "baseDamage": 26,
    "koMultiplier": 1.85,
    "staminaCost": 11,
    "counterRisk": 0.36,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.3,
      "POW": 0.25
    },
    "tags": [
      "KNEE",
      "COUNTER"
    ],
    "effect": "상대 더블렉·싱글렉 진입 턴에 명중률 +18%, 즉사급 KO 연출"
  },
  {
    "id": "M039_KNEE_FLYING",
    "name": "플라잉 니킥 (점프 안면 니킥)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": 0.01,
      "P3_MID_SHORT": 0.04,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.42,
    "baseDamage": 28,
    "koMultiplier": 1.95,
    "staminaCost": 16,
    "counterRisk": 0.44,
    "statWeights": {
      "POW": 0.4,
      "SPD": 0.4,
      "STR": 0.2
    },
    "tags": [
      "KNEE",
      "FLYING"
    ],
    "effect": "최고 수준 원샷 KO 잠재력, 빗나가면 즉각 테이크다운 허용 위험"
  },
  {
    "id": "M040_KNEE_SWITCH_JUMP",
    "name": "스위치 점프 니킥 (페이크 도약 니킥)",
    "category": "ELBOW_KNEE",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P2_CLOSE": 0.02,
      "P3_MID_SHORT": 0.05
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.48,
    "baseDamage": 24,
    "koMultiplier": 1.75,
    "staminaCost": 14,
    "counterRisk": 0.37,
    "statWeights": {
      "SPD": 0.45,
      "STR": 0.35,
      "POW": 0.2
    },
    "tags": [
      "KNEE",
      "FLYING",
      "SWITCH"
    ],
    "effect": "스위치 스텝 페이크 후 도약, 상대 가드 타이밍 교란"
  },
  {
    "id": "M041_KICK_OUTSIDE_LOW",
    "name": "아웃사이드 로우킥 (외측 허벅지 킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": true,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P3_MID_SHORT": 0.03,
      "P4_MID_LONG": 0.05
    },
    "targetPart": "THIGH",
    "baseAccuracy": 0.72,
    "baseDamage": 11,
    "koMultiplier": 0.15,
    "staminaCost": 6,
    "counterRisk": 0.18,
    "statWeights": {
      "STR": 0.4,
      "POW": 0.35,
      "SPD": 0.25
    },
    "tags": [
      "KICK",
      "LOW_KICK"
    ],
    "effect": "허벅지 대퇴근 누적 피해 → 상대 테이크다운 추진력 및 펀치 파워 저하"
  },
  {
    "id": "M042_KICK_INSIDE_LOW",
    "name": "인사이드 로우킥 (내측 허벅지 킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": true,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P3_MID_SHORT": 0.03,
      "P4_MID_LONG": 0.05
    },
    "targetPart": "THIGH",
    "baseAccuracy": 0.74,
    "baseDamage": 10,
    "koMultiplier": 0.12,
    "staminaCost": 6,
    "counterRisk": 0.16,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.35,
      "POW": 0.2
    },
    "tags": [
      "KICK",
      "LOW_KICK",
      "COMBO"
    ],
    "effect": "상대 앞다리 중심 흔들기, 사우스포·오소독스 교차 거리 견제에 탁월"
  },
  {
    "id": "M043_KICK_OUTSIDE_CALF",
    "name": "아웃사이드 카프킥 (외측 종아리 킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": 0.02,
      "P3_MID_SHORT": 0.04
    },
    "targetPart": "CALF",
    "baseAccuracy": 0.78,
    "baseDamage": 12,
    "koMultiplier": 0.28,
    "staminaCost": 5,
    "counterRisk": 0.14,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.35,
      "POW": 0.2
    },
    "tags": [
      "KICK",
      "CALF_KICK"
    ],
    "effect": "체크 난이도 높음. 누적 시 상대 스텝(SPD)과 주특기 포켓 유지력 급감, 체크당할 시 시전자 정강이 부상 위험"
  },
  {
    "id": "M044_KICK_INSIDE_CALF",
    "name": "인사이드 카프킥 (내측 종아리 킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": 0.02,
      "P3_MID_SHORT": 0.04
    },
    "targetPart": "CALF",
    "baseAccuracy": 0.76,
    "baseDamage": 11,
    "koMultiplier": 0.22,
    "staminaCost": 5,
    "counterRisk": 0.15,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.4,
      "POW": 0.15
    },
    "tags": [
      "KICK",
      "CALF_KICK"
    ],
    "effect": "앞다리 안쪽 비골 신경 타격, 상대 스탠스 전환 및 카운터 스텝 저해"
  },
  {
    "id": "M045_KICK_STEPIN_CALF",
    "name": "스텝인 카프킥 (전진 기습 종아리 킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P3_MID_SHORT": 0.04,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "CALF",
    "baseAccuracy": 0.73,
    "baseDamage": 14,
    "koMultiplier": 0.35,
    "staminaCost": 7,
    "counterRisk": 0.19,
    "statWeights": {
      "STR": 0.4,
      "POW": 0.35,
      "SPD": 0.25
    },
    "tags": [
      "KICK",
      "CALF_KICK",
      "SWITCH"
    ],
    "effect": "중거리에서 단숨에 파고드는 강타 카프킥, 3회 누적 시 레그 TKO 가능"
  },
  {
    "id": "M046_KICK_COUNTER_LOW",
    "name": "체크 카운터 로우킥 (스텝 차단 허벅지 킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": 0.01,
      "P3_MID_SHORT": 0.04
    },
    "targetPart": "THIGH",
    "baseAccuracy": 0.71,
    "baseDamage": 14,
    "koMultiplier": 0.25,
    "staminaCost": 7,
    "counterRisk": 0.15,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.35,
      "POW": 0.2
    },
    "tags": [
      "KICK",
      "LOW_KICK",
      "COUNTER"
    ],
    "effect": "상대 펀치 체중 실리는 순간 디딤발 강타, 중심 붕괴 및 콤보 차단"
  },
  {
    "id": "M047_KICK_OBLIQUE",
    "name": "오블리크 킥 (무릎 상단 스토핑 킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.03,
      "P4_MID_LONG": 0.07
    },
    "targetPart": "KNEE",
    "baseAccuracy": 0.74,
    "baseDamage": 10,
    "koMultiplier": 0.15,
    "staminaCost": 5,
    "counterRisk": 0.11,
    "statWeights": {
      "STR": 0.5,
      "SPD": 0.35,
      "POW": 0.15
    },
    "tags": [
      "KICK",
      "TEEP",
      "COUNTER"
    ],
    "effect": "긴 다리 리치에 압도적 보정, 상대 전진 차단 및 P4 거리 강제 유지"
  },
  {
    "id": "M048_KICK_LEAD_TEEP",
    "name": "리드 팁 킥 (앞발 프론트 푸시 킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.03,
      "P4_MID_LONG": 0.07
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.75,
    "baseDamage": 10,
    "koMultiplier": 0.2,
    "staminaCost": 5,
    "counterRisk": 0.13,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.4,
      "POW": 0.15
    },
    "tags": [
      "KICK",
      "TEEP",
      "BODY"
    ],
    "effect": "적중 시 상대를 밀어내 거리를 1단계 벌림(아웃파이팅 핵심 견제기)"
  },
  {
    "id": "M049_KICK_REAR_FRONT_BODY",
    "name": "리어 프론트 바디 킥 (뒷발 명치 꽂기)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.03,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.66,
    "baseDamage": 17,
    "koMultiplier": 0.95,
    "staminaCost": 8,
    "counterRisk": 0.21,
    "statWeights": {
      "STR": 0.4,
      "POW": 0.4,
      "SPD": 0.2
    },
    "tags": [
      "KICK",
      "TEEP",
      "BODY"
    ],
    "effect": "발끝·발볼로 명치 직격, 상대 체력 -5% 및 바디 TKO 가능"
  },
  {
    "id": "M050_KICK_FRONT_SNAP_FACE",
    "name": "프론트 스냅 페이스 킥 (안면 프론트 킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.02,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.52,
    "baseDamage": 23,
    "koMultiplier": 1.75,
    "staminaCost": 11,
    "counterRisk": 0.29,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.35,
      "POW": 0.2
    },
    "tags": [
      "KICK",
      "TEEP",
      "COUNTER"
    ],
    "effect": "턱 아래로 꽂히는 기습 안면 앞차기, 긴 다리 선수에게 명중+위력 보정"
  },
  {
    "id": "M051_KICK_REAR_BODY_ROUND",
    "name": "리어 라운드하우스 바디킥 (뒷발 미들킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.02,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.67,
    "baseDamage": 17,
    "koMultiplier": 0.95,
    "staminaCost": 8,
    "counterRisk": 0.23,
    "statWeights": {
      "STR": 0.4,
      "POW": 0.4,
      "SPD": 0.2
    },
    "tags": [
      "KICK",
      "BODY"
    ],
    "effect": "갈비뼈·팔뚝 누적 충격, 상대 라운드 체력 -5% 및 킥 캐치 리스크 존재"
  },
  {
    "id": "M052_KICK_SWITCH_BODY",
    "name": "스위치 바디킥 (스탠스 전환 미들킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P3_MID_SHORT": 0.04,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.69,
    "baseDamage": 16,
    "koMultiplier": 0.9,
    "staminaCost": 8,
    "counterRisk": 0.21,
    "statWeights": {
      "STR": 0.4,
      "SPD": 0.35,
      "POW": 0.25
    },
    "tags": [
      "KICK",
      "BODY",
      "SWITCH"
    ],
    "effect": "빠른 스위치 스텝으로 간 부위 직격, 상대 가드 타이밍 교란"
  },
  {
    "id": "M053_KICK_LEAD_BODY_SNAP",
    "name": "리드 스냅 바디킥 (앞발 기습 미들킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": -0.01,
      "P3_MID_SHORT": 0.04,
      "P4_MID_LONG": 0.05
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.73,
    "baseDamage": 13,
    "koMultiplier": 0.55,
    "staminaCost": 6,
    "counterRisk": 0.16,
    "statWeights": {
      "SPD": 0.45,
      "STR": 0.4,
      "POW": 0.15
    },
    "tags": [
      "KICK",
      "BODY",
      "COMBO"
    ],
    "effect": "예비 동작이 적어 킥 캐치 당할 확률 절반, 견제와 체력 갉아먹기에 탁월"
  },
  {
    "id": "M054_KICK_REAR_HEAD",
    "name": "리어 하이킥 (뒷발 헤드킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.01,
      "P4_MID_LONG": 0.07
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.5,
    "baseDamage": 26,
    "koMultiplier": 1.9,
    "staminaCost": 12,
    "counterRisk": 0.3,
    "statWeights": {
      "STR": 0.4,
      "POW": 0.35,
      "SPD": 0.25
    },
    "tags": [
      "KICK",
      "COUNTER"
    ],
    "effect": "정타 시 최고 수준 원샷 KO 위력, 긴 다리 리치에서 명중률 대폭 상승"
  },
  {
    "id": "M055_KICK_SWITCH_HEAD",
    "name": "스위치 헤드킥 (앞발 전환 하이킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P3_MID_SHORT": 0.03,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.53,
    "baseDamage": 24,
    "koMultiplier": 1.8,
    "staminaCost": 11,
    "counterRisk": 0.28,
    "statWeights": {
      "SPD": 0.4,
      "STR": 0.35,
      "POW": 0.25
    },
    "tags": [
      "KICK",
      "SWITCH"
    ],
    "effect": "스위치 바디킥과 동일 궤적 페이크로 하이 가드 관통"
  },
  {
    "id": "M056_KICK_QUESTION_MARK",
    "name": "퀘스천마크 킥 (브라질리언 킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.02,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.55,
    "baseDamage": 22,
    "koMultiplier": 1.7,
    "staminaCost": 11,
    "counterRisk": 0.26,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.4,
      "POW": 0.15
    },
    "tags": [
      "KICK",
      "SWITCH"
    ],
    "effect": "프론트킥 궤적에서 상단으로 꺾여 방어 관통률 +15%"
  },
  {
    "id": "M057_KICK_SIDE_BODY",
    "name": "사이드 바디킥 (복부 옆차기)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.02,
      "P4_MID_LONG": 0.07
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.66,
    "baseDamage": 16,
    "koMultiplier": 0.85,
    "staminaCost": 8,
    "counterRisk": 0.2,
    "statWeights": {
      "STR": 0.4,
      "SPD": 0.35,
      "POW": 0.25
    },
    "tags": [
      "KICK",
      "TEEP",
      "BODY"
    ],
    "effect": "적중 시 상대를 크게 밀어내 P4 중거리 확보 + 체력 -4%"
  },
  {
    "id": "M058_KICK_SIDE_HEAD",
    "name": "사이드 헤드킥 (안면 옆차기)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.02,
      "P4_MID_LONG": 0.07
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.49,
    "baseDamage": 23,
    "koMultiplier": 1.65,
    "staminaCost": 11,
    "counterRisk": 0.29,
    "statWeights": {
      "SPD": 0.45,
      "STR": 0.4,
      "POW": 0.15
    },
    "tags": [
      "KICK",
      "TEEP"
    ],
    "effect": "사이드 스탠스에서 예측 불가능한 직선 안면 타격"
  },
  {
    "id": "M059_KICK_SPIN_BACK_BODY",
    "name": "스피닝 백킥 (회전 뒤차기)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": -0.01,
      "P3_MID_SHORT": 0.04,
      "P4_MID_LONG": 0.05
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.52,
    "baseDamage": 24,
    "koMultiplier": 1.55,
    "staminaCost": 13,
    "counterRisk": 0.33,
    "statWeights": {
      "POW": 0.4,
      "STR": 0.35,
      "SPD": 0.25
    },
    "tags": [
      "KICK",
      "SPIN",
      "BODY"
    ],
    "effect": "명치·간 직격 시 단발 바디 KO 가능, 상대 체력 -8%"
  },
  {
    "id": "M060_KICK_SPIN_WHEEL",
    "name": "스피닝 휠 킥 (뒤돌려차기)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.02,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.4,
    "baseDamage": 30,
    "koMultiplier": 2.1,
    "staminaCost": 15,
    "counterRisk": 0.42,
    "statWeights": {
      "STR": 0.35,
      "POW": 0.35,
      "SPD": 0.3
    },
    "tags": [
      "KICK",
      "SPIN"
    ],
    "effect": "하이라이트급 즉사 KO 잠재력, 빗나갈 시 백 포지션 허용 위험 매우 높음"
  },
  {
    "id": "M061_KICK_SPIN_HOOK",
    "name": "스피닝 훅 킥 (회전 후려차기)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": 0.0,
      "P3_MID_SHORT": 0.04,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.45,
    "baseDamage": 25,
    "koMultiplier": 1.85,
    "staminaCost": 13,
    "counterRisk": 0.36,
    "statWeights": {
      "SPD": 0.45,
      "STR": 0.35,
      "POW": 0.2
    },
    "tags": [
      "KICK",
      "SPIN"
    ],
    "effect": "가드 뒤쪽 관자놀이를 감아 치는 변칙 회전 킥"
  },
  {
    "id": "M062_KICK_AXE",
    "name": "액스 킥 (내려찍기 킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P3_MID_SHORT": 0.03,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.47,
    "baseDamage": 21,
    "koMultiplier": 1.4,
    "staminaCost": 11,
    "counterRisk": 0.31,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.35,
      "POW": 0.2
    },
    "tags": [
      "KICK",
      "SWITCH"
    ],
    "effect": "상단에서 수직으로 떨어져 양손 가드를 강제로 무너뜨림"
  },
  {
    "id": "M063_KICK_CRESCENT",
    "name": "크레센트 킥 (반달 안면 킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": 0.01,
      "P3_MID_SHORT": 0.04
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.54,
    "baseDamage": 18,
    "koMultiplier": 1.25,
    "staminaCost": 9,
    "counterRisk": 0.24,
    "statWeights": {
      "SPD": 0.45,
      "STR": 0.4,
      "POW": 0.15
    },
    "tags": [
      "KICK",
      "COMBO"
    ],
    "effect": "상대 앞손 가드를 걷어내며 안면 타격, 후속 펀치 연계 보정"
  },
  {
    "id": "M064_KICK_JUMP_SWITCH",
    "name": "점핑 스위치 킥 (도약 전환 킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.03,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.44,
    "baseDamage": 25,
    "koMultiplier": 1.75,
    "staminaCost": 14,
    "counterRisk": 0.37,
    "statWeights": {
      "SPD": 0.45,
      "POW": 0.3,
      "STR": 0.25
    },
    "tags": [
      "KICK",
      "FLYING",
      "SWITCH"
    ],
    "effect": "원거리에서 단숨에 거리를 좁히며 기습하는 공중 전환 킥"
  },
  {
    "id": "M065_KICK_SHOWTIME",
    "name": "쇼타임 케이지 킥 (케이지 반동 킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P3_MID_SHORT": 0.03,
      "P4_MID_LONG": 0.05
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.38,
    "baseDamage": 28,
    "koMultiplier": 2.0,
    "staminaCost": 16,
    "counterRisk": 0.43,
    "statWeights": {
      "SPD": 0.45,
      "STR": 0.35,
      "POW": 0.2
    },
    "tags": [
      "KICK",
      "FLYING",
      "SPIN"
    ],
    "effect": "케이지 벽을 밟고 차는 고난도 필살기, 적중 시 확정 녹다운 및 흥행 보너스"
  },
  {
    "id": "M066_KICK_ROLLING_THUNDER",
    "name": "롤링 썬더 킥 (공중 회전 내려차기)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P3_MID_SHORT": 0.02,
      "P4_MID_LONG": 0.05
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.36,
    "baseDamage": 27,
    "koMultiplier": 1.9,
    "staminaCost": 15,
    "counterRisk": 0.45,
    "statWeights": {
      "SPD": 0.4,
      "POW": 0.35,
      "STR": 0.25
    },
    "tags": [
      "KICK",
      "FLYING",
      "SPIN"
    ],
    "effect": "빗나가면 바닥에 눕지만, 적중 시 방어 무시급 충격"
  },
  {
    "id": "M067_KICK_COUNTER_HEAD",
    "name": "카운터 하이킥 (스텝인 차단 헤드킥)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": 0.01,
      "P3_MID_SHORT": 0.04,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.52,
    "baseDamage": 25,
    "koMultiplier": 1.95,
    "staminaCost": 11,
    "counterRisk": 0.27,
    "statWeights": {
      "STR": 0.45,
      "SPD": 0.35,
      "POW": 0.2
    },
    "tags": [
      "KICK",
      "COUNTER"
    ],
    "effect": "상대 훅·태클 진입 턴에 명중률 +12%, 충돌 가속으로 KO율 급증"
  },
  {
    "id": "M068_KICK_TORNADO",
    "name": "토네이도 킥 (360도 도약 돌려차기)",
    "category": "KICK",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.02,
      "P4_MID_LONG": 0.06
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.41,
    "baseDamage": 26,
    "koMultiplier": 1.85,
    "staminaCost": 15,
    "counterRisk": 0.4,
    "statWeights": {
      "SPD": 0.45,
      "STR": 0.35,
      "POW": 0.2
    },
    "tags": [
      "KICK",
      "SPIN",
      "FLYING"
    ],
    "effect": "360도 공중 회전 타격, 스위치·킥 스페셜리스트 체형에서 위력 증폭"
  },
  {
    "id": "M069_TD_DOUBLE_LEG",
    "name": "스탠다드 더블렉 테이크다운",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": true,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P2_CLOSE": -0.02,
      "P3_MID_SHORT": 0.02
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "FULL_GUARD",
    "baseAccuracy": 0.58,
    "baseDamage": 4,
    "koMultiplier": 0.0,
    "staminaCost": 11,
    "counterRisk": 0.24,
    "statWeights": {
      "WR": 0.55,
      "POW": 0.25,
      "SPD": 0.2
    },
    "tags": [
      "TD",
      "WRESTLE"
    ],
    "effect": "성공 시 풀가드 탑 포지션 진입, 펀치 콤비네이션 직후 성공률 +8%"
  },
  {
    "id": "M070_TD_BLAST_DOUBLE",
    "name": "블래스트 더블렉 (폭발적 정면 태클)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": -0.01,
      "P3_MID_SHORT": 0.02,
      "P4_MID_LONG": 0.01
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "HALF_GUARD",
    "baseAccuracy": 0.54,
    "baseDamage": 7,
    "koMultiplier": 0.1,
    "staminaCost": 14,
    "counterRisk": 0.29,
    "statWeights": {
      "WR": 0.45,
      "POW": 0.35,
      "SPD": 0.2
    },
    "tags": [
      "TD",
      "WRESTLE",
      "SLAM"
    ],
    "effect": "가슴을 머리로 밀어붙이는 폭발적 태클, 성공 시 하프가드 탑 직행"
  },
  {
    "id": "M071_TD_SINGLE_LEG",
    "name": "스탠다드 싱글렉 테이크다운",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.0,
      "P2_CLOSE": 0.01,
      "P3_MID_SHORT": 0.02
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "HALF_GUARD",
    "baseAccuracy": 0.61,
    "baseDamage": 3,
    "koMultiplier": 0.0,
    "staminaCost": 9,
    "counterRisk": 0.2,
    "statWeights": {
      "WR": 0.6,
      "SPD": 0.25,
      "CRD": 0.15
    },
    "tags": [
      "TD",
      "WRESTLE"
    ],
    "effect": "스태미나 소모가 적고 안정적, 케이지 압박 시 성공률 +10%"
  },
  {
    "id": "M072_TD_RUN_THE_PIPE",
    "name": "싱글렉 런 더 파이프 (회전 꺾기)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.0,
      "P2_CLOSE": 0.01
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "SIDE_CONTROL",
    "baseAccuracy": 0.56,
    "baseDamage": 5,
    "koMultiplier": 0.0,
    "staminaCost": 10,
    "counterRisk": 0.18,
    "statWeights": {
      "WR": 0.65,
      "SPD": 0.2,
      "POW": 0.15
    },
    "tags": [
      "TD",
      "WRESTLE",
      "CLINCH"
    ],
    "effect": "한쪽 다리를 회전축으로 꺾어 사이드컨트롤 탑으로 직행"
  },
  {
    "id": "M073_TD_HIGH_CROTCH",
    "name": "하이 크로치 슬램 (들어올려 메치기)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.01,
      "P2_CLOSE": 0.0
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "SIDE_CONTROL",
    "baseAccuracy": 0.51,
    "baseDamage": 13,
    "koMultiplier": 0.4,
    "staminaCost": 14,
    "counterRisk": 0.25,
    "statWeights": {
      "WR": 0.5,
      "POW": 0.4,
      "CRD": 0.1
    },
    "tags": [
      "TD",
      "WRESTLE",
      "SLAM"
    ],
    "effect": "강력한 바닥 충돌 피해 + 상대 체력 -5%, 사이드컨트롤 직행"
  },
  {
    "id": "M074_TD_ANKLE_PICK",
    "name": "앵클 픽 (발목 낚아채기)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": 0.01,
      "P3_MID_SHORT": 0.05
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "FULL_GUARD",
    "baseAccuracy": 0.6,
    "baseDamage": 3,
    "koMultiplier": 0.0,
    "staminaCost": 7,
    "counterRisk": 0.15,
    "statWeights": {
      "WR": 0.5,
      "SPD": 0.35,
      "STR": 0.15
    },
    "tags": [
      "TD",
      "WRESTLE"
    ],
    "effect": "팔이 긴 레슬러에게 유리, 실패 시 카운터 위험이 낮고 체력 소모 최소"
  },
  {
    "id": "M075_TD_LOW_SINGLE",
    "name": "로우 싱글렉 (초저자세 발목 태클)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P3_MID_SHORT",
      "P4_MID_LONG"
    ],
    "bestPocket": "P4_MID_LONG",
    "reachScale": {
      "P3_MID_SHORT": 0.02,
      "P4_MID_LONG": 0.04
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "FULL_GUARD",
    "baseAccuracy": 0.53,
    "baseDamage": 3,
    "koMultiplier": 0.0,
    "staminaCost": 10,
    "counterRisk": 0.23,
    "statWeights": {
      "SPD": 0.45,
      "WR": 0.45,
      "CRD": 0.1
    },
    "tags": [
      "TD",
      "WRESTLE"
    ],
    "effect": "중거리 킥커의 디딤발을 바닥에서 기습 포획"
  },
  {
    "id": "M076_TD_BODY_LOCK",
    "name": "바디락 테이크다운 (허리 감싸 넘기기)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.01
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "HALF_GUARD",
    "baseAccuracy": 0.64,
    "baseDamage": 5,
    "koMultiplier": 0.0,
    "staminaCost": 9,
    "counterRisk": 0.14,
    "statWeights": {
      "WR": 0.55,
      "POW": 0.3,
      "CRD": 0.15
    },
    "tags": [
      "TD",
      "CLINCH",
      "WRESTLE"
    ],
    "effect": "초근접 밀착 제압 후 안정적 하프가드 탑 확보"
  },
  {
    "id": "M077_TD_OUTSIDE_TRIP",
    "name": "아웃사이드 트립 (밭다리걸기)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.03
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "SIDE_CONTROL",
    "baseAccuracy": 0.59,
    "baseDamage": 8,
    "koMultiplier": 0.15,
    "staminaCost": 8,
    "counterRisk": 0.17,
    "statWeights": {
      "WR": 0.45,
      "BJJ": 0.3,
      "POW": 0.25
    },
    "tags": [
      "TD",
      "CLINCH",
      "WRESTLE"
    ],
    "effect": "긴 다리로 바깥쪽 발을 걸어 강하게 넘김, 사이드컨트롤 직행"
  },
  {
    "id": "M078_TD_INSIDE_TRIP",
    "name": "인사이드 트립 (안다리걸기)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.02
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "HALF_GUARD",
    "baseAccuracy": 0.62,
    "baseDamage": 6,
    "koMultiplier": 0.05,
    "staminaCost": 7,
    "counterRisk": 0.15,
    "statWeights": {
      "WR": 0.5,
      "BJJ": 0.3,
      "SPD": 0.2
    },
    "tags": [
      "TD",
      "CLINCH",
      "WRESTLE"
    ],
    "effect": "클린치 중심 무너뜨리기, 스태미나 효율 최상급"
  },
  {
    "id": "M079_TD_FOOT_SWEEP",
    "name": "타이 클린치 풋 스윕 (발목 쓸어내기)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.02,
      "P2_CLOSE": 0.03
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "SIDE_CONTROL",
    "baseAccuracy": 0.58,
    "baseDamage": 6,
    "koMultiplier": 0.05,
    "staminaCost": 6,
    "counterRisk": 0.14,
    "statWeights": {
      "STR": 0.4,
      "SPD": 0.35,
      "WR": 0.25
    },
    "tags": [
      "TD",
      "CLINCH",
      "COUNTER"
    ],
    "effect": "무에타이식 타이밍 스윕, 상대 판정 인상 크게 하락 + 탑 포지션"
  },
  {
    "id": "M080_TD_HIP_TOSS",
    "name": "힙 토스 (유도식 허리치기)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.02
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "SIDE_CONTROL",
    "baseAccuracy": 0.54,
    "baseDamage": 12,
    "koMultiplier": 0.3,
    "staminaCost": 11,
    "counterRisk": 0.25,
    "statWeights": {
      "WR": 0.45,
      "BJJ": 0.3,
      "POW": 0.25
    },
    "tags": [
      "TD",
      "CLINCH",
      "SLAM"
    ],
    "effect": "단신·낮은 무게중심 선수에게 보정, 실패 시 백 노출 위험 존재"
  },
  {
    "id": "M081_TD_HEAD_AND_ARM",
    "name": "헤드 앤 암 쓰로우 (목감아 메치기)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.01
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "SIDE_CONTROL",
    "baseAccuracy": 0.52,
    "baseDamage": 11,
    "koMultiplier": 0.25,
    "staminaCost": 10,
    "counterRisk": 0.28,
    "statWeights": {
      "WR": 0.4,
      "POW": 0.35,
      "BJJ": 0.25
    },
    "tags": [
      "TD",
      "CLINCH",
      "SLAM"
    ],
    "effect": "성공 시 사이드컨트롤 직행 및 케사 가타메·아메리카나 연계 보너스"
  },
  {
    "id": "M082_TD_UCHI_MATA",
    "name": "우치마타 (허벅다리걸기)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.03
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "SIDE_CONTROL",
    "baseAccuracy": 0.55,
    "baseDamage": 13,
    "koMultiplier": 0.3,
    "staminaCost": 11,
    "counterRisk": 0.22,
    "statWeights": {
      "WR": 0.4,
      "BJJ": 0.35,
      "SPD": 0.25
    },
    "tags": [
      "TD",
      "CLINCH",
      "COUNTER"
    ],
    "effect": "상대 싱글렉·언더훅 진입 카운터 시 성공률 +12%"
  },
  {
    "id": "M083_TD_SUPLEX",
    "name": "백 슈플렉스 (후방 아치 메치기)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.02
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "BACK_CONTROL",
    "baseAccuracy": 0.48,
    "baseDamage": 16,
    "koMultiplier": 0.55,
    "staminaCost": 15,
    "counterRisk": 0.22,
    "statWeights": {
      "WR": 0.45,
      "POW": 0.45,
      "CRD": 0.1
    },
    "tags": [
      "TD",
      "SLAM",
      "WRESTLE"
    ],
    "effect": "강력한 슬램 데미지 + 백 컨트롤 직행, 상대 체력 -7%"
  },
  {
    "id": "M084_TD_MAT_RETURN",
    "name": "매트 리턴 (백 클린치 강제 착지)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.0
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "TURTLE",
    "baseAccuracy": 0.68,
    "baseDamage": 6,
    "koMultiplier": 0.05,
    "staminaCost": 9,
    "counterRisk": 0.11,
    "statWeights": {
      "WR": 0.55,
      "CRD": 0.3,
      "POW": 0.15
    },
    "tags": [
      "TD",
      "WRESTLE",
      "CLINCH"
    ],
    "effect": "일어나려는 상대를 다시 바닥으로 끌어내려 터틀 제압 + 상대 체력 -5%"
  },
  {
    "id": "M085_TD_SNAPDOWN",
    "name": "스냅다운 (목 눌러 바닥 제압)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.01,
      "P2_CLOSE": 0.03
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "TURTLE",
    "baseAccuracy": 0.63,
    "baseDamage": 4,
    "koMultiplier": 0.0,
    "staminaCost": 7,
    "counterRisk": 0.12,
    "statWeights": {
      "WR": 0.5,
      "POW": 0.25,
      "BJJ": 0.25
    },
    "tags": [
      "TD",
      "CLINCH",
      "SUB"
    ],
    "effect": "상대를 터틀 포지션으로 제압, 다음 턴 길로틴·다스 초크 성공률 +12%"
  },
  {
    "id": "M086_TD_ARM_DRAG",
    "name": "암 드래그 백 테이크 (팔 당겨 등 잡기)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P2_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.0,
      "P2_CLOSE": 0.02
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "BACK_CONTROL",
    "baseAccuracy": 0.57,
    "baseDamage": 2,
    "koMultiplier": 0.0,
    "staminaCost": 8,
    "counterRisk": 0.16,
    "statWeights": {
      "BJJ": 0.45,
      "SPD": 0.35,
      "WR": 0.2
    },
    "tags": [
      "TD",
      "SUB",
      "COUNTER"
    ],
    "effect": "성공 시 타격전 건너뛰고 즉시 백 컨트롤 포지션 확보"
  },
  {
    "id": "M087_TD_CAGE_WALL_PRESS",
    "name": "케이지 월 레슬링 압박 (펜스 가두기)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.0,
      "P2_CLOSE": 0.0
    },
    "targetPart": "POSITION",
    "landPosition": null,
    "baseAccuracy": 0.76,
    "baseDamage": 4,
    "koMultiplier": 0.0,
    "staminaCost": 6,
    "counterRisk": 0.08,
    "statWeights": {
      "WR": 0.5,
      "CRD": 0.35,
      "POW": 0.15
    },
    "tags": [
      "CLINCH",
      "WRESTLE"
    ],
    "effect": "상대를 케이지에 고정해 P1 초근접 유지, 판정 컨트롤 포인트 + 상대 체력 -4%"
  },
  {
    "id": "M088_TD_CAGE_CHAIN",
    "name": "체인 레슬링 (연속 콤비네이션 태클)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.0,
      "P2_CLOSE": 0.01
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "HALF_GUARD",
    "baseAccuracy": 0.67,
    "baseDamage": 5,
    "koMultiplier": 0.0,
    "staminaCost": 12,
    "counterRisk": 0.14,
    "statWeights": {
      "WR": 0.5,
      "CRD": 0.4,
      "SPD": 0.1
    },
    "tags": [
      "TD",
      "WRESTLE",
      "CLINCH"
    ],
    "effect": "싱글→더블→바디락 3연속 전환, 상대 테이크다운 방어 보정 절반 무시"
  },
  {
    "id": "M089_CLINCH_UNDERHOOK_DIG",
    "name": "언더훅 전환 (클린치 주도권 탈환)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": -0.01
    },
    "targetPart": "POSITION",
    "landPosition": null,
    "baseAccuracy": 0.74,
    "baseDamage": 2,
    "koMultiplier": 0.0,
    "staminaCost": 5,
    "counterRisk": 0.09,
    "statWeights": {
      "WR": 0.55,
      "POW": 0.25,
      "CRD": 0.2
    },
    "tags": [
      "CLINCH",
      "WRESTLE"
    ],
    "effect": "클린치 열세 탈출 및 다음 턴 테이크다운·더티복싱 성공률 +10%"
  },
  {
    "id": "M090_CLINCH_COLLAR_TIE",
    "name": "타이 클린치 목 제압 (플럼 컨트롤)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.02,
      "P2_CLOSE": 0.02
    },
    "targetPart": "POSITION",
    "landPosition": null,
    "baseAccuracy": 0.71,
    "baseDamage": 3,
    "koMultiplier": 0.0,
    "staminaCost": 6,
    "counterRisk": 0.13,
    "statWeights": {
      "STR": 0.4,
      "WR": 0.35,
      "POW": 0.25
    },
    "tags": [
      "CLINCH",
      "KNEE",
      "ELBOW"
    ],
    "effect": "양손 목 장악, 다음 턴 클린치 니킥·엘보우 명중률 +14%"
  },
  {
    "id": "M091_TD_GUARD_PULL",
    "name": "가드 풀 (전략적 하부 그라운드 유도)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.02,
      "P2_CLOSE": 0.02
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "FULL_GUARD_BOTTOM",
    "baseAccuracy": 0.82,
    "baseDamage": 0,
    "koMultiplier": 0.0,
    "staminaCost": 5,
    "counterRisk": 0.15,
    "statWeights": {
      "BJJ": 0.7,
      "SPD": 0.2,
      "WR": 0.1
    },
    "tags": [
      "TD",
      "SUB"
    ],
    "effect": "높은 확률로 강제 그라운드 전환(본인 풀가드 하부), 스탠딩 열세 회피용"
  },
  {
    "id": "M092_TD_IMANARI_ROLL",
    "name": "이마나리 롤 (회전 하체 진입)",
    "category": "CLINCH_TD",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P2_CLOSE",
      "P3_MID_SHORT"
    ],
    "bestPocket": "P3_MID_SHORT",
    "reachScale": {
      "P2_CLOSE": 0.0,
      "P3_MID_SHORT": 0.02
    },
    "targetPart": "TAKEDOWN",
    "landPosition": "LEG_ENTANGLEMENT",
    "baseAccuracy": 0.43,
    "baseDamage": 2,
    "koMultiplier": 0.0,
    "staminaCost": 10,
    "counterRisk": 0.38,
    "statWeights": {
      "BJJ": 0.6,
      "SPD": 0.3,
      "WR": 0.1
    },
    "tags": [
      "TD",
      "LEG_LOCK",
      "SUB"
    ],
    "effect": "성공 시 즉시 하체 관절기(힐훅/니바) 셋업 진입, 실패 시 하부 파운딩 노출"
  },
  {
    "id": "M093_GNP_GUARD_PUNCH",
    "name": "스탠다드 그라운드 파운딩",
    "category": "GROUND_STRIKE",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": true,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD",
      "HALF_GUARD",
      "SIDE_CONTROL",
      "MOUNT"
    ],
    "reachScale": {
      "GROUND": 0.02
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.72,
    "baseDamage": 13,
    "koMultiplier": 0.85,
    "staminaCost": 7,
    "counterRisk": 0.14,
    "statWeights": {
      "STR": 0.4,
      "POW": 0.35,
      "WR": 0.25
    },
    "tags": [
      "GNP",
      "WRESTLE"
    ],
    "effect": "안정적인 탑 포지션 펀치 연타, 판정 점수 누적 및 상대 가드 약화"
  },
  {
    "id": "M094_GNP_POSTURE_BOMB",
    "name": "포스처업 파워 파운딩 (상체 세워 강타)",
    "category": "GROUND_STRIKE",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD",
      "HALF_GUARD",
      "MOUNT"
    ],
    "reachScale": {
      "GROUND": 0.04
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.62,
    "baseDamage": 22,
    "koMultiplier": 1.65,
    "staminaCost": 11,
    "counterRisk": 0.25,
    "statWeights": {
      "POW": 0.5,
      "STR": 0.3,
      "WR": 0.2
    },
    "tags": [
      "GNP",
      "OVERHAND"
    ],
    "effect": "긴 팔 리치에서 낙차 극대화, 높은 TKO 피니시율(단 하부 스윕·암바 위험 증가)"
  },
  {
    "id": "M095_GNP_HAMMERFIST",
    "name": "해머피스트 연타 (철퇴 파운딩)",
    "category": "GROUND_STRIKE",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "HALF_GUARD",
      "SIDE_CONTROL",
      "MOUNT",
      "TURTLE"
    ],
    "reachScale": {
      "GROUND": 0.02
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.76,
    "baseDamage": 16,
    "koMultiplier": 1.25,
    "staminaCost": 8,
    "counterRisk": 0.12,
    "statWeights": {
      "POW": 0.45,
      "WR": 0.35,
      "STR": 0.2
    },
    "tags": [
      "GNP",
      "COMBO"
    ],
    "effect": "체중을 실은 손날 연타, 자세가 무너지지 않아 서브미션 역습 위험 낮음"
  },
  {
    "id": "M096_GNP_SHORT_ELBOW",
    "name": "그라운드 쇼트 엘보우 (근접 팔꿈치 파운딩)",
    "category": "GROUND_STRIKE",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD",
      "HALF_GUARD",
      "SIDE_CONTROL",
      "MOUNT"
    ],
    "reachScale": {
      "GROUND": -0.01
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.74,
    "baseDamage": 17,
    "koMultiplier": 1.3,
    "staminaCost": 7,
    "counterRisk": 0.11,
    "statWeights": {
      "STR": 0.4,
      "POW": 0.35,
      "WR": 0.25
    },
    "tags": [
      "GNP",
      "ELBOW"
    ],
    "effect": "밀착 상태에서 공간 없이 강타, 안면 열상(출혈) 확률 2.5배"
  },
  {
    "id": "M097_GNP_126_ELBOW",
    "name": "그라운드 수직 엘보우 (12-6 내려찍기)",
    "category": "GROUND_STRIKE",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "SIDE_CONTROL",
      "MOUNT"
    ],
    "reachScale": {
      "GROUND": 0.01
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.68,
    "baseDamage": 21,
    "koMultiplier": 1.6,
    "staminaCost": 9,
    "counterRisk": 0.15,
    "statWeights": {
      "POW": 0.45,
      "STR": 0.3,
      "WR": 0.25
    },
    "tags": [
      "GNP",
      "ELBOW"
    ],
    "effect": "UFC 개정 룰 합법 강타, 마운트·사이드에서 방어 뚫고 높은 TKO 유발"
  },
  {
    "id": "M098_GNP_BODY_KNEE",
    "name": "그라운드 바디 니킥 (사이드·니온벨리 복부 니킥)",
    "category": "GROUND_STRIKE",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "SIDE_CONTROL",
      "TURTLE"
    ],
    "reachScale": {
      "GROUND": 0.01
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.78,
    "baseDamage": 16,
    "koMultiplier": 0.85,
    "staminaCost": 7,
    "counterRisk": 0.1,
    "statWeights": {
      "WR": 0.4,
      "POW": 0.35,
      "STR": 0.25
    },
    "tags": [
      "GNP",
      "KNEE",
      "BODY"
    ],
    "effect": "그라운드 합법 복부 니킥, 상대 체력 -6% 및 가드 해체"
  },
  {
    "id": "M099_GNP_CRUCIFIX_FLURRY",
    "name": "크루시픽스 안면 파운딩 (양팔 봉쇄 연타)",
    "category": "GROUND_STRIKE",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "SIDE_CONTROL"
    ],
    "reachScale": {
      "GROUND": 0.0
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.84,
    "baseDamage": 20,
    "koMultiplier": 1.75,
    "staminaCost": 9,
    "counterRisk": 0.07,
    "statWeights": {
      "BJJ": 0.4,
      "WR": 0.35,
      "STR": 0.25
    },
    "tags": [
      "GNP",
      "ELBOW",
      "SUB"
    ],
    "effect": "상대 양팔을 다리와 팔로 묶어 무방비 연타, 심판 중단 TKO 확률 급등"
  },
  {
    "id": "M100_GNP_BACK_FLURRY",
    "name": "백 마운트 턱 파운딩 (초크 셋업 파운딩)",
    "category": "GROUND_STRIKE",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "BACK_CONTROL"
    ],
    "reachScale": {
      "GROUND": 0.01
    },
    "targetPart": "HEAD",
    "baseAccuracy": 0.79,
    "baseDamage": 18,
    "koMultiplier": 1.4,
    "staminaCost": 8,
    "counterRisk": 0.08,
    "statWeights": {
      "WR": 0.4,
      "BJJ": 0.35,
      "POW": 0.25
    },
    "tags": [
      "GNP",
      "SUB"
    ],
    "effect": "합법 측면 안면 연타로 가드 강제 개방, 다음 턴 리어 네이키드 초크 성공률 +15%"
  },
  {
    "id": "M101_GRD_PASS_KNEE_SLICE",
    "name": "니 슬라이스 패스 (무릎 미끄러짐 패스)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "HALF_GUARD",
      "FULL_GUARD"
    ],
    "targetPosition": "SIDE_CONTROL",
    "reachScale": {
      "GROUND": 0.01
    },
    "targetPart": "POSITION",
    "baseAccuracy": 0.64,
    "baseDamage": 2,
    "koMultiplier": 0.0,
    "staminaCost": 7,
    "counterRisk": 0.16,
    "statWeights": {
      "BJJ": 0.5,
      "SPD": 0.3,
      "WR": 0.2
    },
    "tags": [
      "SUB",
      "WRESTLE"
    ],
    "effect": "오픈·하프가드를 빠르게 돌파해 사이드컨트롤 탑 확보"
  },
  {
    "id": "M102_GRD_PASS_TOREANDO",
    "name": "토레안도 패스 (투우사 가드패스)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD"
    ],
    "targetPosition": "SIDE_CONTROL",
    "reachScale": {
      "GROUND": 0.02
    },
    "targetPart": "POSITION",
    "baseAccuracy": 0.6,
    "baseDamage": 1,
    "koMultiplier": 0.0,
    "staminaCost": 8,
    "counterRisk": 0.18,
    "statWeights": {
      "SPD": 0.45,
      "BJJ": 0.4,
      "WR": 0.15
    },
    "tags": [
      "SUB",
      "COMBO"
    ],
    "effect": "상대 양다리를 측면으로 젖히며 사이드컨트롤 진입"
  },
  {
    "id": "M103_GRD_PASS_STACK",
    "name": "더블 언더 스택 패스 (압박 접기 패스)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD"
    ],
    "targetPosition": "SIDE_CONTROL",
    "reachScale": {
      "GROUND": -0.01
    },
    "targetPart": "POSITION",
    "baseAccuracy": 0.63,
    "baseDamage": 4,
    "koMultiplier": 0.0,
    "staminaCost": 10,
    "counterRisk": 0.14,
    "statWeights": {
      "WR": 0.45,
      "POW": 0.35,
      "BJJ": 0.2
    },
    "tags": [
      "WRESTLE",
      "GNP"
    ],
    "effect": "상대 골반을 접어 체력 -5% 소모시키며 사이드컨트롤 장악"
  },
  {
    "id": "M104_GRD_PASS_BODY_LOCK",
    "name": "바디락 스매시 패스 (다게스탄 압박 패스)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD",
      "HALF_GUARD"
    ],
    "targetPosition": "MOUNT",
    "reachScale": {
      "GROUND": 0.0
    },
    "targetPart": "POSITION",
    "baseAccuracy": 0.61,
    "baseDamage": 3,
    "koMultiplier": 0.0,
    "staminaCost": 9,
    "counterRisk": 0.11,
    "statWeights": {
      "WR": 0.5,
      "BJJ": 0.3,
      "CRD": 0.2
    },
    "tags": [
      "WRESTLE",
      "CLINCH"
    ],
    "effect": "하체를 완전히 묶어 탈출 차단, 마운트 직행 및 상대 체력 -4%"
  },
  {
    "id": "M105_GRD_PASS_OVER_UNDER",
    "name": "오버-언더 패스 (밀착 저중심 패스)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "HALF_GUARD",
      "FULL_GUARD"
    ],
    "targetPosition": "SIDE_CONTROL",
    "reachScale": {
      "GROUND": -0.01
    },
    "targetPart": "POSITION",
    "baseAccuracy": 0.66,
    "baseDamage": 2,
    "koMultiplier": 0.0,
    "staminaCost": 7,
    "counterRisk": 0.1,
    "statWeights": {
      "BJJ": 0.45,
      "WR": 0.35,
      "POW": 0.2
    },
    "tags": [
      "WRESTLE",
      "SUB"
    ],
    "effect": "낮은 무게중심으로 안정적 패스, 서브미션 역습 위험 최저"
  },
  {
    "id": "M106_GRD_PASS_KNEE_ON_BELLY",
    "name": "니 온 벨리 전환 (복부 무릎 압박)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "SIDE_CONTROL",
      "HALF_GUARD"
    ],
    "targetPosition": "MOUNT",
    "reachScale": {
      "GROUND": 0.01
    },
    "targetPart": "BODY",
    "baseAccuracy": 0.69,
    "baseDamage": 6,
    "koMultiplier": 0.05,
    "staminaCost": 7,
    "counterRisk": 0.15,
    "statWeights": {
      "BJJ": 0.45,
      "WR": 0.3,
      "SPD": 0.25
    },
    "tags": [
      "GNP",
      "BODY",
      "SUB"
    ],
    "effect": "명치 압박으로 상대 체력 -5% 및 마운트·암바 연계 보정"
  },
  {
    "id": "M107_GRD_TRANS_MOUNT_TO_BACK",
    "name": "기프트랩 백 테이크 (마운트→백 전환)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "MOUNT",
      "SIDE_CONTROL",
      "TURTLE"
    ],
    "targetPosition": "BACK_CONTROL",
    "reachScale": {
      "GROUND": 0.02
    },
    "targetPart": "POSITION",
    "baseAccuracy": 0.62,
    "baseDamage": 2,
    "koMultiplier": 0.0,
    "staminaCost": 8,
    "counterRisk": 0.13,
    "statWeights": {
      "BJJ": 0.55,
      "WR": 0.3,
      "SPD": 0.15
    },
    "tags": [
      "SUB",
      "WRESTLE"
    ],
    "effect": "상대 한 팔을 감싸 백 컨트롤 확보 + 훅 삽입(다음 턴 RNC +12%)"
  },
  {
    "id": "M108_GRD_SWEEP_SCISSOR",
    "name": "시저 스윕 (가위차기 뒤집기)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD_BOTTOM"
    ],
    "targetPosition": "MOUNT",
    "reachScale": {
      "GROUND": 0.03
    },
    "targetPart": "POSITION",
    "baseAccuracy": 0.55,
    "baseDamage": 2,
    "koMultiplier": 0.0,
    "staminaCost": 8,
    "counterRisk": 0.19,
    "statWeights": {
      "BJJ": 0.6,
      "SPD": 0.25,
      "POW": 0.15
    },
    "tags": [
      "SUB",
      "COUNTER"
    ],
    "effect": "긴 다리 리치에 유리, 하부 풀가드에서 단숨에 마운트 탑 역전"
  },
  {
    "id": "M109_GRD_SWEEP_HIP_BUMP",
    "name": "힙 범프 스윕 (골반 밀어 뒤집기)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD_BOTTOM"
    ],
    "targetPosition": "MOUNT",
    "reachScale": {
      "GROUND": 0.0
    },
    "targetPart": "POSITION",
    "baseAccuracy": 0.57,
    "baseDamage": 3,
    "koMultiplier": 0.0,
    "staminaCost": 9,
    "counterRisk": 0.18,
    "statWeights": {
      "BJJ": 0.45,
      "WR": 0.3,
      "POW": 0.25
    },
    "tags": [
      "SUB",
      "WRESTLE"
    ],
    "effect": "상대 포스처업 파운딩 타이밍에 성공률 +12%, 마운트 역전"
  },
  {
    "id": "M110_GRD_SWEEP_BUTTERFLY",
    "name": "버터플라이 스윕 (양발 훅 띄워 뒤집기)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD_BOTTOM",
      "HALF_GUARD_BOTTOM"
    ],
    "targetPosition": "SIDE_CONTROL",
    "reachScale": {
      "GROUND": 0.02
    },
    "targetPart": "POSITION",
    "baseAccuracy": 0.6,
    "baseDamage": 2,
    "koMultiplier": 0.0,
    "staminaCost": 7,
    "counterRisk": 0.15,
    "statWeights": {
      "BJJ": 0.55,
      "SPD": 0.25,
      "WR": 0.2
    },
    "tags": [
      "SUB",
      "LEG_LOCK"
    ],
    "effect": "안쪽 훅으로 상대를 띄워 탑 포지션 역전 또는 하체관절기 진입"
  },
  {
    "id": "M111_GRD_SWEEP_PENDULUM",
    "name": "펜듈럼 스윕 (진자 회전 뒤집기)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD_BOTTOM"
    ],
    "targetPosition": "MOUNT",
    "reachScale": {
      "GROUND": 0.03
    },
    "targetPart": "POSITION",
    "baseAccuracy": 0.53,
    "baseDamage": 2,
    "koMultiplier": 0.0,
    "staminaCost": 8,
    "counterRisk": 0.17,
    "statWeights": {
      "BJJ": 0.65,
      "SPD": 0.25,
      "CRD": 0.1
    },
    "tags": [
      "SUB"
    ],
    "effect": "팔·다리 각도를 동시에 꺾어 마운트 역전, 암바 실패 후 연계 우대"
  },
  {
    "id": "M112_GRD_SWEEP_DEEP_HALF",
    "name": "딥 하프가드 스윕 (하부 파고들어 뒤집기)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "HALF_GUARD_BOTTOM"
    ],
    "targetPosition": "HALF_GUARD",
    "reachScale": {
      "GROUND": -0.01
    },
    "targetPart": "POSITION",
    "baseAccuracy": 0.58,
    "baseDamage": 2,
    "koMultiplier": 0.0,
    "staminaCost": 8,
    "counterRisk": 0.16,
    "statWeights": {
      "BJJ": 0.5,
      "WR": 0.35,
      "SPD": 0.15
    },
    "tags": [
      "SUB",
      "WRESTLE"
    ],
    "effect": "하프가드 압박 속에서 상대 무게중심 아래로 파고들어 상하 역전"
  },
  {
    "id": "M113_GRD_SWEEP_SINGLE_X",
    "name": "싱글렉 X 스윕 (엑스가드 넘어뜨리기)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD_BOTTOM",
      "HALF_GUARD_BOTTOM"
    ],
    "targetPosition": "LEG_ENTANGLEMENT",
    "reachScale": {
      "GROUND": 0.02
    },
    "targetPart": "POSITION",
    "baseAccuracy": 0.56,
    "baseDamage": 2,
    "koMultiplier": 0.0,
    "staminaCost": 8,
    "counterRisk": 0.18,
    "statWeights": {
      "BJJ": 0.6,
      "SPD": 0.3,
      "WR": 0.1
    },
    "tags": [
      "LEG_LOCK",
      "SUB"
    ],
    "effect": "일어서려는 상대를 넘어뜨리며 하체관절기 포지션 직행"
  },
  {
    "id": "M114_GRD_DEF_CLOSED_GUARD",
    "name": "클로즈드 가드 유지·방어 (밀착 방어)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": true,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD_BOTTOM",
      "HALF_GUARD_BOTTOM"
    ],
    "targetPosition": "FULL_GUARD_BOTTOM",
    "reachScale": {
      "GROUND": 0.03
    },
    "targetPart": "DEFENSE",
    "baseAccuracy": 0.78,
    "baseDamage": 0,
    "koMultiplier": 0.0,
    "staminaCost": 4,
    "counterRisk": 0.06,
    "statWeights": {
      "BJJ": 0.5,
      "CRD": 0.3,
      "WR": 0.2
    },
    "tags": [
      "SUB",
      "WRESTLE"
    ],
    "effect": "상대 자세를 끌어내려 이번 턴 파운딩 피해 -50%, 긴 다리에서 유지력 우대"
  },
  {
    "id": "M115_GRD_ESC_WALL_WALK",
    "name": "케이지 월워크 스탠드업 (펜스 짚고 기립)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "BODY",
    "isBasic": true,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD_BOTTOM",
      "HALF_GUARD_BOTTOM",
      "SIDE_CONTROL_BOTTOM",
      "TURTLE_BOTTOM"
    ],
    "targetPosition": "STANDING",
    "reachScale": {
      "GROUND": 0.0
    },
    "targetPart": "ESCAPE",
    "baseAccuracy": 0.64,
    "baseDamage": 0,
    "koMultiplier": 0.0,
    "staminaCost": 9,
    "counterRisk": 0.17,
    "statWeights": {
      "WR": 0.45,
      "CRD": 0.3,
      "SPD": 0.25
    },
    "tags": [
      "WRESTLE",
      "CLINCH"
    ],
    "effect": "케이지 벽을 타고 스탠딩(P1 초근접) 복귀, 백 노출 위험 소폭 존재"
  },
  {
    "id": "M116_GRD_ESC_SHRIMP",
    "name": "힙 이스케이프 (새우빼기 가드 회복)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "SIDE_CONTROL_BOTTOM",
      "MOUNT_BOTTOM"
    ],
    "targetPosition": "FULL_GUARD_BOTTOM",
    "reachScale": {
      "GROUND": 0.01
    },
    "targetPart": "ESCAPE",
    "baseAccuracy": 0.66,
    "baseDamage": 0,
    "koMultiplier": 0.0,
    "staminaCost": 7,
    "counterRisk": 0.12,
    "statWeights": {
      "BJJ": 0.55,
      "SPD": 0.25,
      "CRD": 0.2
    },
    "tags": [
      "SUB"
    ],
    "effect": "마운트·사이드 위기 탈출 후 안전한 풀가드 하부 회복"
  },
  {
    "id": "M117_GRD_ESC_UPA_BRIDGE",
    "name": "우파 브릿지 탈출 (마운트 뒤집기 탈출)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "MOUNT_BOTTOM"
    ],
    "targetPosition": "FULL_GUARD",
    "reachScale": {
      "GROUND": -0.01
    },
    "targetPart": "ESCAPE",
    "baseAccuracy": 0.55,
    "baseDamage": 2,
    "koMultiplier": 0.0,
    "staminaCost": 10,
    "counterRisk": 0.2,
    "statWeights": {
      "POW": 0.4,
      "BJJ": 0.35,
      "WR": 0.25
    },
    "tags": [
      "WRESTLE",
      "SUB"
    ],
    "effect": "상대 한쪽 팔·발을 묶고 강하게 브릿지해 탑 포지션으로 즉시 탈출"
  },
  {
    "id": "M118_GRD_ESC_TECHNICAL_STAND",
    "name": "테크니컬 스탠드업 (거리 확보 기립)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD_BOTTOM",
      "HALF_GUARD_BOTTOM"
    ],
    "targetPosition": "STANDING",
    "reachScale": {
      "GROUND": 0.02
    },
    "targetPart": "ESCAPE",
    "baseAccuracy": 0.68,
    "baseDamage": 2,
    "koMultiplier": 0.0,
    "staminaCost": 7,
    "counterRisk": 0.11,
    "statWeights": {
      "BJJ": 0.4,
      "SPD": 0.35,
      "WR": 0.25
    },
    "tags": [
      "COUNTER",
      "TEEP"
    ],
    "effect": "업킥 견제와 함께 안전하게 P3 중단거리 스탠딩 복귀"
  },
  {
    "id": "M119_GRD_ESC_GRANBY_ROLL",
    "name": "그랜비 롤 스크램블 (어깨 회전 탈출)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "TURTLE_BOTTOM",
      "BACK_CONTROL_BOTTOM"
    ],
    "targetPosition": "STANDING",
    "reachScale": {
      "GROUND": 0.0
    },
    "targetPart": "ESCAPE",
    "baseAccuracy": 0.57,
    "baseDamage": 0,
    "koMultiplier": 0.0,
    "staminaCost": 9,
    "counterRisk": 0.19,
    "statWeights": {
      "WR": 0.45,
      "SPD": 0.35,
      "BJJ": 0.2
    },
    "tags": [
      "WRESTLE",
      "SPIN"
    ],
    "effect": "터틀·백 포지션에서 역회전으로 빠져나와 스탠딩 또는 가드 회복"
  },
  {
    "id": "M120_GRD_ESC_HAND_FIGHT_BACK",
    "name": "백 컨트롤 핸드파이팅 탈출 (초크 손 뜯기)",
    "category": "GROUND_TRANSITION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "BACK_CONTROL_BOTTOM"
    ],
    "targetPosition": "FULL_GUARD",
    "reachScale": {
      "GROUND": 0.01
    },
    "targetPart": "ESCAPE",
    "baseAccuracy": 0.54,
    "baseDamage": 0,
    "koMultiplier": 0.0,
    "staminaCost": 8,
    "counterRisk": 0.14,
    "statWeights": {
      "BJJ": 0.5,
      "CRD": 0.3,
      "WR": 0.2
    },
    "tags": [
      "SUB",
      "WRESTLE"
    ],
    "effect": "상대 훅을 벗기고 등을 바닥에 대어 백 초크 위기 완전 해제"
  },
  {
    "id": "M121_SUB_RNC",
    "name": "리어 네이키드 초크 (백 초크)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "BACK_CONTROL"
    ],
    "reachScale": {
      "GROUND": 0.02
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.52,
    "baseDamage": 8,
    "koMultiplier": 0.0,
    "subMultiplier": 1.55,
    "staminaCost": 11,
    "counterRisk": 0.1,
    "statWeights": {
      "BJJ": 0.55,
      "WR": 0.25,
      "POW": 0.2
    },
    "tags": [
      "SUB"
    ],
    "effect": "MMA 최고 피니시율 서브미션, 상대 체력 60% 이하일 때 성공률 급상승"
  },
  {
    "id": "M122_SUB_BODY_TRIANGLE_RNC",
    "name": "바디 트라이앵글 RNC (하체 잠금 백 초크)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "BACK_CONTROL"
    ],
    "reachScale": {
      "GROUND": 0.05
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.56,
    "baseDamage": 10,
    "koMultiplier": 0.0,
    "subMultiplier": 1.65,
    "staminaCost": 12,
    "counterRisk": 0.08,
    "statWeights": {
      "BJJ": 0.55,
      "CRD": 0.25,
      "POW": 0.2
    },
    "tags": [
      "SUB"
    ],
    "effect": "긴 다리 리치에 압도적 보정, 상대 탈출 확률 절반 + 복부 압박 체력 -5%"
  },
  {
    "id": "M123_SUB_GUILLOTINE_HIGH",
    "name": "하이 엘보우 길로틴 초크",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD_BOTTOM",
      "MOUNT",
      "TURTLE"
    ],
    "reachScale": {
      "GROUND": 0.02,
      "P1_ULTRA_CLOSE": 0.02
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.44,
    "baseDamage": 7,
    "koMultiplier": 0.0,
    "subMultiplier": 1.4,
    "staminaCost": 11,
    "counterRisk": 0.24,
    "statWeights": {
      "BJJ": 0.55,
      "POW": 0.25,
      "WR": 0.2
    },
    "tags": [
      "SUB",
      "COUNTER"
    ],
    "effect": "상대 더블렉·싱글렉 카운터 시 성공률 +15%, 실패 시 하부 포지션 허용"
  },
  {
    "id": "M124_SUB_GUILLOTINE_ARM_IN",
    "name": "암인 길로틴 초크 (팔 포함 목 조르기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD_BOTTOM",
      "HALF_GUARD_BOTTOM",
      "TURTLE"
    ],
    "reachScale": {
      "GROUND": 0.03
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.48,
    "baseDamage": 6,
    "koMultiplier": 0.0,
    "subMultiplier": 1.25,
    "staminaCost": 10,
    "counterRisk": 0.16,
    "statWeights": {
      "BJJ": 0.6,
      "CRD": 0.25,
      "WR": 0.15
    },
    "tags": [
      "SUB"
    ],
    "effect": "일반 길로틴보다 셋업이 안정적이고 실패 시에도 가드 유지 가능"
  },
  {
    "id": "M125_SUB_GUILLOTINE_STANDING",
    "name": "스탠딩 점핑 길로틴 초크 (케이지 목 조르기)",
    "category": "SUBMISSION",
    "state": "STANDING",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.03
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.39,
    "baseDamage": 8,
    "koMultiplier": 0.0,
    "subMultiplier": 1.5,
    "staminaCost": 13,
    "counterRisk": 0.28,
    "statWeights": {
      "BJJ": 0.5,
      "POW": 0.3,
      "WR": 0.2
    },
    "tags": [
      "SUB",
      "CLINCH"
    ],
    "effect": "초근접 클린치에서 서서 바로 탭을 받아내는 기습 피니시"
  },
  {
    "id": "M126_SUB_TRIANGLE_CHOKE",
    "name": "트라이앵글 초크 (삼각 조르기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD_BOTTOM"
    ],
    "reachScale": {
      "GROUND": 0.06
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.46,
    "baseDamage": 6,
    "koMultiplier": 0.0,
    "subMultiplier": 1.45,
    "staminaCost": 10,
    "counterRisk": 0.18,
    "statWeights": {
      "BJJ": 0.65,
      "SPD": 0.2,
      "CRD": 0.15
    },
    "tags": [
      "SUB"
    ],
    "effect": "다리가 길수록 잠금 각도 극대화(legDelta 보정 최상), 하부 역전 필살기"
  },
  {
    "id": "M127_SUB_MOUNTED_TRIANGLE",
    "name": "마운티드 트라이앵글 (상부 삼각 조르기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "MOUNT"
    ],
    "reachScale": {
      "GROUND": 0.05
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.51,
    "baseDamage": 8,
    "koMultiplier": 0.0,
    "subMultiplier": 1.6,
    "staminaCost": 11,
    "counterRisk": 0.11,
    "statWeights": {
      "BJJ": 0.65,
      "WR": 0.2,
      "POW": 0.15
    },
    "tags": [
      "SUB",
      "GNP"
    ],
    "effect": "마운트 탑에서 잠가 탈출 극난, 암바·파운딩 동시 압박 가능"
  },
  {
    "id": "M128_SUB_ARM_TRIANGLE",
    "name": "암 트라이앵글 초크 (카타가타메)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "MOUNT",
      "SIDE_CONTROL"
    ],
    "reachScale": {
      "GROUND": 0.02
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.5,
    "baseDamage": 7,
    "koMultiplier": 0.0,
    "subMultiplier": 1.45,
    "staminaCost": 10,
    "counterRisk": 0.1,
    "statWeights": {
      "BJJ": 0.5,
      "POW": 0.3,
      "WR": 0.2
    },
    "tags": [
      "SUB",
      "WRESTLE"
    ],
    "effect": "레슬러·중량급도 안정적으로 구사하는 압박 초크, 실패해도 탑 유지"
  },
  {
    "id": "M129_SUB_DARCE_CHOKE",
    "name": "다스 초크 (브라보 초크)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "SIDE_CONTROL",
      "HALF_GUARD",
      "TURTLE"
    ],
    "reachScale": {
      "GROUND": 0.06
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.47,
    "baseDamage": 7,
    "koMultiplier": 0.0,
    "subMultiplier": 1.5,
    "staminaCost": 10,
    "counterRisk": 0.14,
    "statWeights": {
      "BJJ": 0.6,
      "WR": 0.25,
      "SPD": 0.15
    },
    "tags": [
      "SUB",
      "COUNTER"
    ],
    "effect": "긴 팔 리치(armDelta)에서 성공률 폭발, 스크램블 전환 순간 기습에 최강"
  },
  {
    "id": "M130_SUB_ANACONDA_CHOKE",
    "name": "아나콘다 초크 (회전 목 조르기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "TURTLE",
      "SIDE_CONTROL"
    ],
    "reachScale": {
      "GROUND": 0.05
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.45,
    "baseDamage": 7,
    "koMultiplier": 0.0,
    "subMultiplier": 1.45,
    "staminaCost": 11,
    "counterRisk": 0.16,
    "statWeights": {
      "BJJ": 0.55,
      "WR": 0.3,
      "POW": 0.15
    },
    "tags": [
      "SUB",
      "WRESTLE"
    ],
    "effect": "터틀 포지션에서 굴리며 조르는 연계 초크, 긴 팔 리치 보정"
  },
  {
    "id": "M131_SUB_VON_FLUE",
    "name": "본 플루 초크 (길로틴 카운터 압박 초크)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "SIDE_CONTROL",
      "HALF_GUARD"
    ],
    "reachScale": {
      "GROUND": -0.01
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.42,
    "baseDamage": 6,
    "koMultiplier": 0.0,
    "subMultiplier": 1.4,
    "staminaCost": 9,
    "counterRisk": 0.09,
    "statWeights": {
      "WR": 0.45,
      "BJJ": 0.35,
      "POW": 0.2
    },
    "tags": [
      "SUB",
      "COUNTER",
      "WRESTLE"
    ],
    "effect": "상대가 길로틴 시도 직후 카운터로 발동 시 성공률 +25%"
  },
  {
    "id": "M132_SUB_NORTH_SOUTH",
    "name": "노스-사우스 초크 (남북 압박 초크)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "SIDE_CONTROL"
    ],
    "reachScale": {
      "GROUND": 0.01
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.45,
    "baseDamage": 6,
    "koMultiplier": 0.0,
    "subMultiplier": 1.35,
    "staminaCost": 9,
    "counterRisk": 0.1,
    "statWeights": {
      "BJJ": 0.6,
      "WR": 0.25,
      "POW": 0.15
    },
    "tags": [
      "SUB"
    ],
    "effect": "사이드컨트롤에서 포지션 손실 없이 묵직하게 경동맥 차단"
  },
  {
    "id": "M133_SUB_EZEKIEL_NOGI",
    "name": "노기 에제키엘 초크 (펀치 초크)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "MOUNT",
      "FULL_GUARD_BOTTOM"
    ],
    "reachScale": {
      "GROUND": 0.03
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.38,
    "baseDamage": 6,
    "koMultiplier": 0.0,
    "subMultiplier": 1.45,
    "staminaCost": 9,
    "counterRisk": 0.15,
    "statWeights": {
      "BJJ": 0.55,
      "POW": 0.3,
      "CRD": 0.15
    },
    "tags": [
      "SUB",
      "COUNTER"
    ],
    "effect": "심지어 하부 풀가드나 마운트 피격 중에도 기습 실신시키는 변칙 초크"
  },
  {
    "id": "M134_SUB_PERUVIAN_NECKTIE",
    "name": "페루비안 넥타이 (체중 압박 넥타이 초크)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "TURTLE"
    ],
    "reachScale": {
      "GROUND": 0.04
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.41,
    "baseDamage": 7,
    "koMultiplier": 0.0,
    "subMultiplier": 1.5,
    "staminaCost": 11,
    "counterRisk": 0.22,
    "statWeights": {
      "BJJ": 0.6,
      "SPD": 0.25,
      "WR": 0.15
    },
    "tags": [
      "SUB"
    ],
    "effect": "터틀 상대를 다리로 덮어 꺾는 고난도 기습 초크"
  },
  {
    "id": "M135_SUB_BULLDOG_CHOKE",
    "name": "불독 초크 (헤드락 압박 초크)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "TURTLE",
      "SIDE_CONTROL"
    ],
    "reachScale": {
      "GROUND": 0.0,
      "P1_ULTRA_CLOSE": 0.0
    },
    "targetPart": "NECK",
    "subType": "CHOKE",
    "baseAccuracy": 0.43,
    "baseDamage": 8,
    "koMultiplier": 0.0,
    "subMultiplier": 1.35,
    "staminaCost": 11,
    "counterRisk": 0.18,
    "statWeights": {
      "POW": 0.45,
      "WR": 0.35,
      "BJJ": 0.2
    },
    "tags": [
      "SUB",
      "WRESTLE"
    ],
    "effect": "압도적인 완력과 팔 힘으로 턱·목을 짓누르는 파워형 초크"
  },
  {
    "id": "M136_SUB_ARMBAR_GUARD",
    "name": "가드 암바 (하부 십자 팔꺾기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD_BOTTOM"
    ],
    "reachScale": {
      "GROUND": 0.03
    },
    "targetPart": "ARM",
    "subType": "JOINT",
    "baseAccuracy": 0.44,
    "baseDamage": 10,
    "koMultiplier": 0.0,
    "subMultiplier": 1.45,
    "staminaCost": 10,
    "counterRisk": 0.21,
    "statWeights": {
      "BJJ": 0.65,
      "SPD": 0.25,
      "WR": 0.1
    },
    "tags": [
      "SUB",
      "COUNTER"
    ],
    "effect": "상대 포스처업 파운딩 카운터 시 성공률 +12%, 부상(팔꿈치) 유발률 높음"
  },
  {
    "id": "M137_SUB_ARMBAR_MOUNT",
    "name": "마운트 암바 (상부 십자 팔꺾기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "MOUNT",
      "SIDE_CONTROL"
    ],
    "reachScale": {
      "GROUND": 0.01
    },
    "targetPart": "ARM",
    "subType": "JOINT",
    "baseAccuracy": 0.5,
    "baseDamage": 11,
    "koMultiplier": 0.0,
    "subMultiplier": 1.55,
    "staminaCost": 10,
    "counterRisk": 0.19,
    "statWeights": {
      "BJJ": 0.6,
      "SPD": 0.25,
      "WR": 0.15
    },
    "tags": [
      "SUB"
    ],
    "effect": "마운트 파운딩 방어하는 팔을 낚아채 피니시, 실패 시 하부로 내려올 위험"
  },
  {
    "id": "M138_SUB_FLYING_ARMBAR",
    "name": "플라잉 암바 (스탠딩 도약 팔꺾기)",
    "category": "SUBMISSION",
    "state": "STANDING",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "P1_ULTRA_CLOSE",
      "P2_CLOSE"
    ],
    "bestPocket": "P1_ULTRA_CLOSE",
    "reachScale": {
      "P1_ULTRA_CLOSE": 0.01,
      "P2_CLOSE": 0.02
    },
    "targetPart": "ARM",
    "subType": "JOINT",
    "baseAccuracy": 0.33,
    "baseDamage": 12,
    "koMultiplier": 0.0,
    "subMultiplier": 1.7,
    "staminaCost": 15,
    "counterRisk": 0.41,
    "statWeights": {
      "BJJ": 0.55,
      "SPD": 0.35,
      "POW": 0.1
    },
    "tags": [
      "SUB",
      "FLYING"
    ],
    "effect": "클린치에서 뛰어올라 단숨에 피니시, 실패 시 슬램 피격 위험 매우 높음"
  },
  {
    "id": "M139_SUB_KIMURA",
    "name": "기무라 락 (더블 리스트 락)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "SIDE_CONTROL",
      "HALF_GUARD",
      "FULL_GUARD_BOTTOM"
    ],
    "reachScale": {
      "GROUND": 0.0
    },
    "targetPart": "ARM",
    "subType": "JOINT",
    "baseAccuracy": 0.49,
    "baseDamage": 12,
    "koMultiplier": 0.0,
    "subMultiplier": 1.4,
    "staminaCost": 10,
    "counterRisk": 0.13,
    "statWeights": {
      "BJJ": 0.5,
      "POW": 0.3,
      "WR": 0.2
    },
    "tags": [
      "SUB",
      "WRESTLE"
    ],
    "effect": "어깨 관절 강력 압박, 실패해도 스윕·백 테이크 연계 전환 가능"
  },
  {
    "id": "M140_SUB_AMERICANA",
    "name": "아메리카나 (키락 어깨 꺾기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "SIDE_CONTROL",
      "MOUNT"
    ],
    "reachScale": {
      "GROUND": 0.0
    },
    "targetPart": "ARM",
    "subType": "JOINT",
    "baseAccuracy": 0.47,
    "baseDamage": 11,
    "koMultiplier": 0.0,
    "subMultiplier": 1.35,
    "staminaCost": 9,
    "counterRisk": 0.11,
    "statWeights": {
      "POW": 0.4,
      "BJJ": 0.4,
      "WR": 0.2
    },
    "tags": [
      "SUB",
      "WRESTLE"
    ],
    "effect": "헤드앤암·사이드 제압 상태에서 안정적 피니시, 중량급 효율 우수"
  },
  {
    "id": "M141_SUB_OMOPLATA",
    "name": "오모플라타 (다리 걸어 어깨 꺾기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "FULL_GUARD_BOTTOM"
    ],
    "reachScale": {
      "GROUND": 0.04
    },
    "targetPart": "ARM",
    "subType": "JOINT",
    "baseAccuracy": 0.4,
    "baseDamage": 9,
    "koMultiplier": 0.0,
    "subMultiplier": 1.25,
    "staminaCost": 9,
    "counterRisk": 0.15,
    "statWeights": {
      "BJJ": 0.65,
      "SPD": 0.25,
      "CRD": 0.1
    },
    "tags": [
      "SUB"
    ],
    "effect": "긴 다리로 어깨 봉쇄, 탭을 못 받아도 높은 확률로 탑 스윕 성공"
  },
  {
    "id": "M142_SUB_SCARF_HOLD_ARMLOCK",
    "name": "케사 가타메 스트레이트 암락 (다리 팔꺾기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "SIDE_CONTROL"
    ],
    "reachScale": {
      "GROUND": 0.01
    },
    "targetPart": "ARM",
    "subType": "JOINT",
    "baseAccuracy": 0.46,
    "baseDamage": 11,
    "koMultiplier": 0.0,
    "subMultiplier": 1.4,
    "staminaCost": 9,
    "counterRisk": 0.14,
    "statWeights": {
      "WR": 0.4,
      "BJJ": 0.4,
      "POW": 0.2
    },
    "tags": [
      "SUB",
      "SLAM"
    ],
    "effect": "유도식 곁누르기에서 다리로 상대 팔을 꺾는 클래식 캐치 레슬링 기술"
  },
  {
    "id": "M143_SUB_NECK_CRANK",
    "name": "페이스·넥 크랭크 (턱·경추 압박 꺾기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "BACK_CONTROL",
      "SIDE_CONTROL"
    ],
    "reachScale": {
      "GROUND": 0.01
    },
    "targetPart": "NECK",
    "subType": "JOINT",
    "baseAccuracy": 0.46,
    "baseDamage": 13,
    "koMultiplier": 0.0,
    "subMultiplier": 1.4,
    "staminaCost": 11,
    "counterRisk": 0.11,
    "statWeights": {
      "POW": 0.45,
      "WR": 0.3,
      "BJJ": 0.25
    },
    "tags": [
      "SUB",
      "WRESTLE"
    ],
    "effect": "상대가 턱으로 RNC를 방어할 때 그대로 턱을 으스러뜨려 탭 강요"
  },
  {
    "id": "M144_SUB_TWISTER",
    "name": "트위스터 (척추 비틀기 관절기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "BACK_CONTROL",
      "TURTLE"
    ],
    "reachScale": {
      "GROUND": 0.02
    },
    "targetPart": "BODY",
    "subType": "JOINT",
    "baseAccuracy": 0.32,
    "baseDamage": 14,
    "koMultiplier": 0.0,
    "subMultiplier": 1.75,
    "staminaCost": 13,
    "counterRisk": 0.2,
    "statWeights": {
      "BJJ": 0.7,
      "SPD": 0.2,
      "WR": 0.1
    },
    "tags": [
      "SUB"
    ],
    "effect": "UFC 역사상 극소수만 성공한 희귀 합법 필살기, 성공 시 보너스·흥행 폭증"
  },
  {
    "id": "M145_SUB_INSIDE_HEEL_HOOK",
    "name": "인사이드 힐 훅 (내측 발뒤꿈치 비틀기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "LEG_ENTANGLEMENT",
      "FULL_GUARD_BOTTOM"
    ],
    "reachScale": {
      "GROUND": 0.02
    },
    "targetPart": "KNEE",
    "subType": "LEG_LOCK",
    "baseAccuracy": 0.43,
    "baseDamage": 15,
    "koMultiplier": 0.0,
    "subMultiplier": 1.7,
    "staminaCost": 10,
    "counterRisk": 0.24,
    "statWeights": {
      "BJJ": 0.65,
      "SPD": 0.25,
      "POW": 0.1
    },
    "tags": [
      "LEG_LOCK",
      "SUB"
    ],
    "effect": "가장 치명적인 하체관절기, 성공 시 상대 무릎 중상·치명상 확률 상승"
  },
  {
    "id": "M146_SUB_OUTSIDE_HEEL_HOOK",
    "name": "아웃사이드 힐 훅 (외측 발뒤꿈치 비틀기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "LEG_ENTANGLEMENT",
      "HALF_GUARD_BOTTOM"
    ],
    "reachScale": {
      "GROUND": 0.02
    },
    "targetPart": "KNEE",
    "subType": "LEG_LOCK",
    "baseAccuracy": 0.45,
    "baseDamage": 14,
    "koMultiplier": 0.0,
    "subMultiplier": 1.55,
    "staminaCost": 10,
    "counterRisk": 0.22,
    "statWeights": {
      "BJJ": 0.65,
      "SPD": 0.2,
      "WR": 0.15
    },
    "tags": [
      "LEG_LOCK",
      "SUB"
    ],
    "effect": "이마나리 롤·싱글X에서 직결되는 빠른 하체 피니시"
  },
  {
    "id": "M147_SUB_KNEEBAR",
    "name": "니바 (무릎 십자 꺾기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "BODY",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "LEG_ENTANGLEMENT",
      "HALF_GUARD",
      "FULL_GUARD_BOTTOM"
    ],
    "reachScale": {
      "GROUND": 0.01
    },
    "targetPart": "KNEE",
    "subType": "LEG_LOCK",
    "baseAccuracy": 0.44,
    "baseDamage": 13,
    "koMultiplier": 0.0,
    "subMultiplier": 1.5,
    "staminaCost": 10,
    "counterRisk": 0.2,
    "statWeights": {
      "BJJ": 0.6,
      "POW": 0.2,
      "WR": 0.2
    },
    "tags": [
      "LEG_LOCK",
      "SUB"
    ],
    "effect": "하프가드 압박 중에도 기습 전환 가능한 무릎 관절기"
  },
  {
    "id": "M148_SUB_STRAIGHT_ANKLE",
    "name": "스트레이트 앵클 락 (아킬레스 락)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "LEG_ENTANGLEMENT",
      "FULL_GUARD_BOTTOM",
      "FULL_GUARD"
    ],
    "reachScale": {
      "GROUND": 0.01
    },
    "targetPart": "CALF",
    "subType": "LEG_LOCK",
    "baseAccuracy": 0.5,
    "baseDamage": 10,
    "koMultiplier": 0.0,
    "subMultiplier": 1.3,
    "staminaCost": 8,
    "counterRisk": 0.14,
    "statWeights": {
      "BJJ": 0.55,
      "POW": 0.25,
      "WR": 0.2
    },
    "tags": [
      "LEG_LOCK",
      "SUB"
    ],
    "effect": "발목·아킬레스건 압박, 실패해도 포지션 리스크가 가장 적은 하체기"
  },
  {
    "id": "M149_SUB_TOE_HOLD",
    "name": "토 홀드 (발목 비틀기 꺾기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "ARM",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "LEG_ENTANGLEMENT",
      "HALF_GUARD",
      "SIDE_CONTROL"
    ],
    "reachScale": {
      "GROUND": 0.0
    },
    "targetPart": "CALF",
    "subType": "LEG_LOCK",
    "baseAccuracy": 0.43,
    "baseDamage": 12,
    "koMultiplier": 0.0,
    "subMultiplier": 1.4,
    "staminaCost": 9,
    "counterRisk": 0.18,
    "statWeights": {
      "BJJ": 0.6,
      "POW": 0.25,
      "SPD": 0.15
    },
    "tags": [
      "LEG_LOCK",
      "SUB"
    ],
    "effect": "기무라 그립으로 발목을 비트는 기습기, 하체 방어 틈새 공략"
  },
  {
    "id": "M150_SUB_CALF_SLICER",
    "name": "카프 슬라이서 (종아리 압착 꺾기)",
    "category": "SUBMISSION",
    "state": "GROUND",
    "limb": "LEG",
    "isBasic": false,
    "validPockets": [
      "GROUND"
    ],
    "bestPocket": "GROUND",
    "validPositions": [
      "LEG_ENTANGLEMENT",
      "BACK_CONTROL",
      "TURTLE"
    ],
    "reachScale": {
      "GROUND": 0.02
    },
    "targetPart": "CALF",
    "subType": "LEG_LOCK",
    "baseAccuracy": 0.37,
    "baseDamage": 13,
    "koMultiplier": 0.0,
    "subMultiplier": 1.55,
    "staminaCost": 10,
    "counterRisk": 0.19,
    "statWeights": {
      "BJJ": 0.65,
      "POW": 0.2,
      "SPD": 0.15
    },
    "tags": [
      "LEG_LOCK",
      "SUB"
    ],
    "effect": "무릎 뒤 오금에 정강이를 끼워 압착, 카프킥 누적 상대에게 성공률 +15%"
  }
];
});
