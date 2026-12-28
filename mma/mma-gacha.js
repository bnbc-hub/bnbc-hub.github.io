/**
 * ============================================================================
 * MMA GYM MANAGER - GACHA, POTENTIAL & BNBC REWARD ENGINE (mma/mma-gacha.js)
 * ============================================================================
 * 1. 주간 뽑기 20회 제한 / 10+1 자동 보너스(한도 10 차감, 11명 획득, 천장 11 인정)
 * 2. 하이브리드 재화 (뽑기권 1/10장 or 현금 800/8,000만 원, 적자 시 현금 잠금)
 * 3. 20회 블랙 확정 천장 + 10회 메인카드 이상 보장
 * 4. 6단계 고유 등급 (34 / 30 / 22 / 8 / 4 / 2%)
 * 5. 메인카드 4% 블랙급 잠재력 + 부상/패배 시 PA 붕괴 + 단련도 60 개화
 * 6. 18종 체형 아키타입 + 40종 특성(전투15/경영15/결함10) + 블랙 3종 특전
 * 7. 4인 고정 로스터(경량2 + 중량2) + 보류함 2칸 + 11연 임시 트레이 일괄 환원
 * 8. BNBC 기존 승부예측(1등 점수 +10 / 2등 점수 +5) & 주간 격투퀴즈(마감 1등 +5) 연동
 * ============================================================================
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MMAGachaEngine = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const CONFIG = {
    WEEKLY_PULL_LIMIT: 20,
    CASH_COST_SINGLE: 800,
    CASH_COST_TEN_PLUS_ONE: 8000,
    PITY_BLACK_LIMIT: 20,
    PITY_MAINCARD_LIMIT: 10,
    MAINCARD_BLACK_POTENTIAL_RATE: 0.04,
    AWAKENING_TRAINING_REQ: 60,
    AWAKENING_PA_MIN: 92,
    ROSTER_PER_WEIGHT: 2,
    BENCH_LIMIT: 2,
    INITIAL_MOVE_COUNT: 30,
    REWARDS: {
      PREDICTION_FIRST: 10,
      PREDICTION_SECOND: 5,
      WEEKLY_QUIZ_FIRST: 5,
      MISSION_DEFAULT: 1
    }
  };

  const POCKETS = ["P1_ULTRA_CLOSE", "P2_CLOSE", "P3_MID_SHORT", "P4_MID_LONG"];
  const POCKET_LABEL = {
    P1_ULTRA_CLOSE: "초근접",
    P2_CLOSE: "근접",
    P3_MID_SHORT: "중단거리",
    P4_MID_LONG: "중거리"
  };

  const WEIGHT_BASE = {
    LIGHT: { label: "경량급", height: 175, armReach: 180, legReach: 102 },
    HEAVY: { label: "중량급", height: 190, armReach: 198, legReach: 112 }
  };

  const STAT_KEYS = ["STR", "SPD", "CRD", "BJJ", "WR", "POW", "CHN"];

  const GRADES = {
    STREET:    { code: "STREET",    name: "스트리트", color: "#8b9bb4", rate: 0.34, statRange: [34, 42], basePA: 66, subPocket: false, pros: [1, 1], flawChance: 0.70, sigLv: 1, manualExp: 2 },
    LOCAL:     { code: "LOCAL",     name: "로컬",     color: "#cd7f32", rate: 0.30, statRange: [38, 46], basePA: 74, subPocket: false, pros: [1, 1], flawChance: 0.50, sigLv: 1, manualExp: 3 },
    UNDERCARD: { code: "UNDERCARD", name: "언더카드", color: "#c0cbd8", rate: 0.22, statRange: [42, 50], basePA: 81, subPocket: false, pros: [1, 2], flawChance: 0.35, sigLv: 1, manualExp: 5 },
    MAINCARD:  { code: "MAINCARD",  name: "메인카드", color: "#f5b942", rate: 0.08, statRange: [46, 54], basePA: 88, subPocket: true,  pros: [2, 2], flawChance: 0.25, sigLv: 1, manualExp: 8 },
    TITLE:     { code: "TITLE",     name: "타이틀급", color: "#b388ff", rate: 0.04, statRange: [50, 58], basePA: 94, subPocket: true,  pros: [2, 2], flawChance: 0.15, sigLv: 2, manualExp: 12 },
    BLACK:     { code: "BLACK",     name: "블랙",     color: "#2ee5b5", rate: 0.02, statRange: [54, 62], basePA: 99, subPocket: true,  pros: [2, 3], flawChance: 0.10, sigLv: 2, manualExp: 20 }
  };

  const GRADE_ORDER = ["STREET", "LOCAL", "UNDERCARD", "MAINCARD", "TITLE", "BLACK"];

  const BLACK_PERKS = {
    APEX_SWITCH: {
      code: "APEX_SWITCH",
      name: "완벽한 스위치 히터",
      desc: "스탠스 자유 전환(패널티 0), 상대 스탠스 상성·스카우팅 무효화, 턴당 35% 기습 전환(명중+12%, 카운터피격-40%)"
    },
    APEX_FOOTWORK: {
      code: "APEX_FOOTWORK",
      name: "엘리트 스텝",
      desc: "포켓 거리 주도권 확보 확률 +25%, 상대 거리 변경 회피 시 75% 위력 반격 1타 자동 발동, 기본 회피율 +8%"
    },
    APEX_FIGHT_IQ: {
      code: "APEX_FIGHT_IQ",
      name: "초월적 파이트 IQ",
      desc: "스카우팅 상시 +3, 2R부터 상대 스타일 상성 역전(+2 획득), 상대 약점 포착 시 피니시(KO/SUB) ×1.22 · 피격 치명타 -25%"
    }
  };

  const ARCHETYPES = [
    { code: "APE_TANK",           name: "고릴라 에이프",          motive: "볼카노프스키",          h: [-7, -2], arm: [6, 12],  leg: [-4, 0],  stance: { ORT: 0.70, SWI: 0.30 }, pockets: ["P2_CLOSE", "P3_MID_SHORT"],        statBias: { WR: 4, CRD: 4, STR: 3 }, tags: ["HOOK", "WRESTLE", "CLINCH"] },
    { code: "SNIPER_SOUTHPAW",    name: "저격수 사우스포",        motive: "맥그리거·프라치스",     h: [2, 7],   arm: [6, 11],  leg: [3, 7],   stance: { SOU: 0.90, SWI: 0.10 }, pockets: ["P3_MID_SHORT", "P4_MID_LONG"],     statBias: { STR: 5, POW: 5, SPD: 3 }, tags: ["STRAIGHT", "COUNTER", "KICK"] },
    { code: "EXPLOSIVE_FREAK",    name: "폭발적 괴물 피지컬",     motive: "은가누·앤소니 존슨",    h: [2, 8],   arm: [7, 13],  leg: [2, 6],   stance: { ORT: 0.75, SOU: 0.25 }, pockets: ["P2_CLOSE", "P3_MID_SHORT"],        statBias: { POW: 8, CHN: 3, CRD: -4 }, tags: ["OVERHAND", "HOOK", "UPPERCUT"] },
    { code: "STONE_KICKBOXER",    name: "돌석상 장신 킥복서",     motive: "알렉스 페레이라",       h: [6, 11],  arm: [5, 9],   leg: [6, 10],  stance: { ORT: 0.80, SOU: 0.20 }, pockets: ["P3_MID_SHORT", "P4_MID_LONG"],     statBias: { STR: 6, POW: 6, BJJ: -3 }, tags: ["CALF_KICK", "HOOK", "KNEE"] },
    { code: "HEX_ATHLETE",        name: "완성형 육각형 애슬릿",   motive: "GSP·리치 프랭클린",     h: [1, 5],   arm: [4, 8],   leg: [1, 4],   stance: { ORT: 0.55, SOU: 0.45 }, pockets: ["P3_MID_SHORT"],                    statBias: { STR: 3, WR: 4, CRD: 3, BJJ: 2 }, tags: ["JAB", "TD", "GNP"] },
    { code: "COMPACT_BOMBER",     name: "단신 폭탄 인파이터",     motive: "토푸리아·챈들러",       h: [-8, -3], arm: [-6, -1], leg: [-6, -2], stance: { ORT: 0.85, SOU: 0.15 }, pockets: ["P2_CLOSE"],                        statBias: { POW: 6, STR: 4, WR: 3 }, tags: ["HOOK", "BODY", "TD"] },
    { code: "CARDIO_MACHINE",     name: "무한동력 카디오 머신",   motive: "메랍·존 피치",          h: [-4, 1],  arm: [-2, 3],  leg: [-3, 1],  stance: { ORT: 0.80, SOU: 0.20 }, pockets: ["P1_ULTRA_CLOSE", "P2_CLOSE"],      statBias: { CRD: 8, WR: 6, POW: -3 }, tags: ["WRESTLE", "CLINCH", "TD"] },
    { code: "LANKY_ZOMBIE",       name: "고무인간 좀비 복서",     motive: "네이트 디아즈",         h: [4, 9],   arm: [5, 10],  leg: [3, 7],   stance: { SOU: 0.85, ORT: 0.15 }, pockets: ["P3_MID_SHORT"],                    statBias: { CRD: 6, CHN: 6, BJJ: 4, POW: -3 }, tags: ["JAB", "VOLUME", "SUB"] },
    { code: "BARREL_BRAWLER",     name: "헤비 배럴 브롤러",       motive: "로이 넬슨·조쉬 바넷",   h: [-5, 0],  arm: [-6, -2], leg: [-5, -1], stance: { ORT: 0.85, SOU: 0.15 }, pockets: ["P1_ULTRA_CLOSE", "P2_CLOSE"],      statBias: { CHN: 7, POW: 5, BJJ: 3, SPD: -4 }, tags: ["OVERHAND", "CLINCH", "SUB"] },
    { code: "FLASH_POCKET",       name: "스피드 포켓 복서",       motive: "조슈아 반·카이 카라",   h: [-6, -2], arm: [-5, -1], leg: [-5, -1], stance: { ORT: 0.75, SOU: 0.25 }, pockets: ["P2_CLOSE"],                        statBias: { SPD: 7, STR: 5, CRD: 2 }, tags: ["HOOK", "COMBO", "COUNTER"] },
    { code: "NEO_FOOTWORK",       name: "변칙 풋워크 스위치",     motive: "TJ 딜라쇼",             h: [-3, 2],  arm: [-2, 2],  leg: [-2, 2],  stance: { SWI: 0.80, ORT: 0.20 }, pockets: ["P3_MID_SHORT"],                    statBias: { SPD: 6, STR: 4, WR: 3 }, tags: ["SWITCH", "KICK", "JAB"] },
    { code: "WILD_CHAOS",         name: "광기 아크로바틱",        motive: "제앙 실바",             h: [-2, 3],  arm: [1, 5],   leg: [1, 4],   stance: { ORT: 0.60, SWI: 0.40 }, pockets: ["P2_CLOSE", "P3_MID_SHORT"],        statBias: { POW: 5, SPD: 4, STR: 4 }, tags: ["ELBOW", "SPIN", "FLYING"] },
    { code: "BLUE_COLLAR",        name: "정석 복싱-레슬러",       motive: "스티페 미오치치",       h: [3, 7],   arm: [3, 7],   leg: [1, 4],   stance: { ORT: 0.90, SOU: 0.10 }, pockets: ["P3_MID_SHORT", "P1_ULTRA_CLOSE"],  statBias: { STR: 4, WR: 4, CHN: 4, CRD: 2 }, tags: ["STRAIGHT", "CLINCH", "GNP"] },
    { code: "PRIMAL_GRAPPLER",    name: "원초적 힘의 그래플러",   motive: "켄 샴락·조쉬 바넷",     h: [-1, 4],  arm: [-2, 2],  leg: [-2, 2],  stance: { ORT: 0.80, SOU: 0.20 }, pockets: ["P1_ULTRA_CLOSE"],                  statBias: { WR: 6, BJJ: 6, POW: 3, STR: -3 }, tags: ["SLAM", "LEG_LOCK", "SUB"] },
    { code: "COMPACT_KICKER",     name: "콤팩트 킥 스페셜리스트", motive: "앤소니 페티스·야이르",  h: [-1, 4],  arm: [0, 4],   leg: [3, 8],   stance: { ORT: 0.60, SWI: 0.40 }, pockets: ["P3_MID_SHORT", "P4_MID_LONG"],     statBias: { SPD: 5, STR: 5, BJJ: 3 }, tags: ["KICK", "SPIN", "SUB"] },
    { code: "TOWER_SNIPER",       name: "초장신 리치 지배자",     motive: "션 오말리·볼코프",      h: [8, 13],  arm: [8, 14],  leg: [7, 12],  stance: { ORT: 0.50, SWI: 0.50 }, pockets: ["P4_MID_LONG"],                     statBias: { STR: 6, SPD: 4, WR: -3 }, tags: ["JAB", "KICK", "TEEP"] },
    { code: "STANDARD_ALLROUNDER",name: "스탠다드 올라운더",      motive: "데니스 시버",           h: [-4, 1],  arm: [-3, 1],  leg: [-2, 2],  stance: { ORT: 0.80, SOU: 0.20 }, pockets: ["P3_MID_SHORT", "P2_CLOSE"],        statBias: { STR: 2, SPD: 2, CRD: 2, WR: 2, BJJ: 2, POW: 2, CHN: 2 }, tags: ["SPIN", "LOW_KICK", "WRESTLE"] },
    { code: "VOLUME_STRIKER",     name: "무한 볼륨 타격가",       motive: "맥스 할로웨이",         h: [2, 6],   arm: [-2, 2],  leg: [1, 5],   stance: { ORT: 0.55, SWI: 0.45 }, pockets: ["P2_CLOSE", "P3_MID_SHORT"],        statBias: { CRD: 7, STR: 6, CHN: 5, POW: -3 }, tags: ["VOLUME", "COMBO", "BODY"] }
  ];

  const TRAITS = {
    COMBAT_PRO: [
      { code: "T_C01", name: "강철 턱",              desc: "피격 KO 확률 -20%, KO패 시 CHN 영구 하락 확률 절반" },
      { code: "T_C02", name: "1R 광폭화",            desc: "1라운드 한정 위력 +15%, KO/SUB 확률 ×1.20" },
      { code: "T_C03", name: "후반의 악마",          desc: "3R(타이틀 4~5R) 진입 시 전투력 +6, 피로도 10% 회복" },
      { code: "T_C04", name: "카프킥 장인",          desc: "카프킥 명중률 +12%, 상대 SPD 저하 디버프 1.5배" },
      { code: "T_C05", name: "체크 훅 스페셜리스트", desc: "상대 전진 진입 시 카운터 훅 발동률 +15%" },
      { code: "T_C06", name: "케이지 사냥꾼",        desc: "초근접(P1) 클린치·월 레슬링 성공률 +12%" },
      { code: "T_C07", name: "서브미션 헌터",        desc: "체력 70% 이하 상대 대상 서브미션 성공률 ×1.25" },
      { code: "T_C08", name: "스크램블 귀재",        desc: "테이크다운 허용 직후 1턴 내 이스케이프 성공률 +18%" },
      { code: "T_C09", name: "바디 킬러",            desc: "바디샷·바디킥·니킥 적중 시 상대 피로도 추가 -4%" },
      { code: "T_C10", name: "피의 투혼",            desc: "열세 시 역전 KO/SUB 확률 ×1.18" },
      { code: "T_C11", name: "사우스포 킬러",        desc: "사우스포 상대 명중률 +10%, 리드 레그킥 위력 +12%" },
      { code: "T_C12", name: "철벽 가드",            desc: "그라운드 파운딩 피해 -25%, 가드패스 방어 +12%" },
      { code: "T_C13", name: "헤드 무브먼트 장인",   desc: "P2·P3 펀치 회피율 +12%, 회피 후 카운터 정확도 +10%" },
      { code: "T_C14", name: "더티 복싱·엘보우 전문가", desc: "초근접(P1) 엘보우·쇼트펀치 위력 +16%, 출혈 유발 2배" },
      { code: "T_C15", name: "킥 캐치 카운터",       desc: "바디·로우킥 피격 시 22% 확률로 캐치 후 즉시 TD/반격" }
    ],
    MGMT_PRO: [
      { code: "T_M01", name: "연습벌레",             desc: "주간 단련도 및 스탯 획득량 +20%" },
      { code: "T_M02", name: "금강불괴 회복력",      desc: "중상·치명상 의무 결장 기간 -1주 (최소 1주)" },
      { code: "T_M03", name: "타고난 흥행꾼",        desc: "승리·피니시 보너스 수당 +25%, 라이벌전 성사율 상승" },
      { code: "T_M04", name: "스폰서 워너비",        desc: "체육관 주간 스폰서 수입 +15%, 연패 해지 유예 +1회" },
      { code: "T_M05", name: "검소한 파이터",        desc: "본인 주간 유지비 -30% 절감" },
      { code: "T_M06", name: "스파링 스승",          desc: "미출전 주간 동료와 스파링 시 동료 훈련 효율 +15%" },
      { code: "T_M07", name: "단기 오퍼 달인",       desc: "피로 상태(0.85) 전투 페널티 50% 경감" },
      { code: "T_M08", name: "빅매치 체질",          desc: "상위 티어·라이벌전·타이틀전에서 전 스탯 +4" },
      { code: "T_M09", name: "철저한 자기관리",      desc: "부상·패배 시 잠재력(PA) 하락량 50% 경감, 훈련 부상률 -50%" },
      { code: "T_M10", name: "재활 우등생",          desc: "부상 단축 치료비 및 주간 재활 관리비 40% 할인" },
      { code: "T_M11", name: "비디오 분석광",        desc: "출전 시 기본 스카우팅 보너스 +1 자동 적용" },
      { code: "T_M12", name: "체육관의 의리파",      desc: "적자 시 컨디션 하락 면제, 소속 동료 전원 매주 컨디션 +0.02" },
      { code: "T_M13", name: "SNS 인플루언서",       desc: "미디어 데이 현금 보상 +50%, 난투/어그로 벌금 면제" },
      { code: "T_M14", name: "초회복 체질",          desc: "경기 후 컨디션 소모 -40%, 휴식 시 회복 +0.25" },
      { code: "T_M15", name: "스펀지 흡수력",        desc: "단련 미션·퀴즈 정답 시 단련도 추가 +2, 신규 기술 습득 -30%" }
    ],
    FLAW: [
      { code: "T_F01", name: "유리몸",               desc: "경기·스파링 훈련 부상 발생률 ×1.30" },
      { code: "T_F02", name: "슬로우 스타터",        desc: "1라운드 실효 전투력 -6, 1R 피격 KO 확률 ×1.15" },
      { code: "T_F03", name: "유리 멘탈",            desc: "라운드 판정 열세 후 다음 라운드 전투력 -4" },
      { code: "T_F04", name: "연료 탱크 부족",       desc: "라운드 체력 소모 계수(α) ×1.25 증가" },
      { code: "T_F05", name: "스파링 광인",          desc: "훈련 스탯 +1 대신 훈련 부상 확률 +8% 추가" },
      { code: "T_F06", name: "사치스러운 생활",      desc: "본인 주간 유지비 +35% 증가" },
      { code: "T_F07", name: "악동 기질",            desc: "주간 랜덤 벌금 사고 빈발 (대신 악역 성향 가속)" },
      { code: "T_F08", name: "턱 노화 징후",         desc: "누적 KO패 5회가 아닌 3회만으로 유리턱 조기 발동" },
      { code: "T_F09", name: "그라운드 공포증",      desc: "테이크다운 허용 시 이스케이프 -15%, 서브미션 방어 -10%" },
      { code: "T_F10", name: "노가드 본능",          desc: "타격 위력 +8% 대신 피격 명중률 +10% · 카운터 위험 증가" }
    ]
  };

  const ALL_PRO_TRAITS = [...TRAITS.COMBAT_PRO, ...TRAITS.MGMT_PRO];
  const FIRST_NAMES = ["강", "김", "박", "최", "이", "정", "한", "윤", "조", "서", "임", "장", "백", "송", "문", "신", "허", "오"];
  const LAST_NAMES  = ["태산", "도현", "준호", "민수", "진우", "혁준", "승우", "건우", "재원", "지훈", "성민", "호진", "우석", "현우", "시우", "대호", "찬혁", "유성"];

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function randInt(rng, min, max) { return Math.floor(rng() * (max - min + 1)) + min; }
  function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }

  function createRng(seed) {
    if (seed === null || seed === undefined || seed === "") return Math.random;
    let s = Number(seed) >>> 0;
    return function () {
      s |= 0; s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function sampleUnique(rng, pool, count, excludeSet = new Set()) {
    const filtered = pool.filter(x => !excludeSet.has(x.id || x.code || x));
    const copy = filtered.slice();
    const out = [];
    while (out.length < count && copy.length > 0) {
      const idx = Math.floor(rng() * copy.length);
      out.push(copy.splice(idx, 1)[0]);
    }
    return out;
  }

  function pickWeighted(rng, weightObj) {
    const entries = Object.entries(weightObj);
    const total = entries.reduce((sum, [, w]) => sum + w, 0);
    let r = rng() * total;
    for (const [k, w] of entries) {
      r -= w;
      if (r <= 0) return k;
    }
    return entries[entries.length - 1][0];
  }

  function createAccountState() {
    return {
      tickets: 3,
      weeklyPullUsed: 0,
      pityBlack: 0,
      pityMaincard: 0,
      totalPulls: 0,
      trainingManualExp: 0,
      roster: { LIGHT: [], HEAVY: [] },
      bench: [],
      pendingTray: [],
      claimedRewards: {}
    };
  }

  function resetWeeklyPullLimit(account) {
    account.weeklyPullUsed = 0;
    return account;
  }

  function rollGradeWithPity(account, rng) {
    account.pityBlack += 1;
    account.pityMaincard += 1;
    account.totalPulls += 1;

    let gradeCode;
    let pityTriggered = null;

    if (account.pityBlack >= CONFIG.PITY_BLACK_LIMIT) {
      gradeCode = "BLACK";
      pityTriggered = "BLACK_20_PITY";
    } else if (account.pityMaincard >= CONFIG.PITY_MAINCARD_LIMIT) {
      gradeCode = pickWeighted(rng, { MAINCARD: 8, TITLE: 4, BLACK: 2 });
      pityTriggered = "MAINCARD_10_PITY";
    } else {
      const weights = {};
      for (const k of GRADE_ORDER) weights[k] = GRADES[k].rate;
      gradeCode = pickWeighted(rng, weights);
    }

    if (GRADE_ORDER.indexOf(gradeCode) >= GRADE_ORDER.indexOf("MAINCARD")) account.pityMaincard = 0;
    if (gradeCode === "BLACK") account.pityBlack = 0;
    return { gradeCode, pityTriggered };
  }

  function assignPockets(rng, archetype, hasSubPocket) {
    const specialtyPocket = pick(rng, archetype.pockets);
    if (!hasSubPocket) return { specialtyPocket, subPocket: null, subPocketMultiplier: 0 };
    const otherArch = archetype.pockets.filter(p => p !== specialtyPocket);
    let subPocket;
    if (otherArch.length > 0) {
      subPocket = pick(rng, otherArch);
    } else {
      const idx = POCKETS.indexOf(specialtyPocket);
      const adj = [];
      if (idx > 0) adj.push(POCKETS[idx - 1]);
      if (idx < POCKETS.length - 1) adj.push(POCKETS[idx + 1]);
      subPocket = pick(rng, adj);
    }
    return { specialtyPocket, subPocket, subPocketMultiplier: 1.0 };
  }

  function assignInitialMoves(rng, archetype, pockets, movesDb, sigLv) {
    if (!Array.isArray(movesDb) || movesDb.length < CONFIG.INITIAL_MOVE_COUNT) {
      return { moveIds: [], signatureMoveId: null, signatureLevel: sigLv, pendingMoveBinding: true };
    }

    const chosen = new Set();
    const result = [];
    function addMoves(list) {
      for (const m of list) {
        if (!chosen.has(m.id)) {
          chosen.add(m.id);
          result.push(m);
        }
      }
    }

    const basics = movesDb.filter(m => m.isBasic);
    addMoves(sampleUnique(rng, basics, 10, chosen));

    const activePockets = new Set([pockets.specialtyPocket, pockets.subPocket].filter(Boolean));
    const strikePool = movesDb.filter(m => ["PUNCH", "ELBOW_KNEE", "KICK"].includes(m.category));
    const preferredStrikes = strikePool.filter(m =>
      (m.validPockets && m.validPockets.some(p => activePockets.has(p))) ||
      (m.tags && m.tags.some(t => archetype.tags.includes(t)))
    );
    addMoves(sampleUnique(rng, preferredStrikes, 8, chosen));
    if (result.length < 18) addMoves(sampleUnique(rng, strikePool, 18 - result.length, chosen));

    const clinchPool = movesDb.filter(m => m.category === "CLINCH_TD");
    addMoves(sampleUnique(rng, clinchPool, 5, chosen));

    const groundPool = movesDb.filter(m => m.category === "GROUND_TRANSITION" || m.category === "GROUND_STRIKE");
    const subPool = movesDb.filter(m => m.category === "SUBMISSION");
    addMoves(sampleUnique(rng, groundPool, 4, chosen));
    addMoves(sampleUnique(rng, subPool, 3, chosen));

    if (result.length < CONFIG.INITIAL_MOVE_COUNT) {
      addMoves(sampleUnique(rng, movesDb, CONFIG.INITIAL_MOVE_COUNT - result.length, chosen));
    }

    const sigCandidates = result.filter(m => !m.isBasic && m.tags && m.tags.some(t => archetype.tags.includes(t)));
    const sigMove = sigCandidates.length > 0 ? pick(rng, sigCandidates) : result[result.length - 1];

    return {
      moveIds: result.slice(0, CONFIG.INITIAL_MOVE_COUNT).map(m => m.id),
      signatureMoveId: sigMove ? sigMove.id : null,
      signatureLevel: sigLv,
      pendingMoveBinding: false
    };
  }

  function generateFighter({ weightClass, gradeCode, pityTriggered = null, movesDb = null, rng = Math.random }) {
    const wc = WEIGHT_BASE[weightClass] ? weightClass : "LIGHT";
    const grade = GRADES[gradeCode] || GRADES.STREET;
    const baseBody = WEIGHT_BASE[wc];
    const archetype = pick(rng, ARCHETYPES);

    const height = baseBody.height + randInt(rng, archetype.h[0], archetype.h[1]);
    const armReach = baseBody.armReach + randInt(rng, archetype.arm[0], archetype.arm[1]);
    const legReach = baseBody.legReach + randInt(rng, archetype.leg[0], archetype.leg[1]);
    const stance = pickWeighted(rng, archetype.stance);

    const stats = {};
    for (const k of STAT_KEYS) {
      const baseVal = randInt(rng, grade.statRange[0], grade.statRange[1]);
      const bias = (archetype.statBias && archetype.statBias[k]) || 0;
      stats[k] = clamp(baseVal + bias, 25, 85);
    }

    let pa = grade.basePA;
    let potentialTag = null;
    let potentialState = "STABLE";
    if (gradeCode === "MAINCARD" && rng() < CONFIG.MAINCARD_BLACK_POTENTIAL_RATE) {
      pa = randInt(rng, 96, 99);
      potentialTag = "BLACK_POTENTIAL";
      potentialState = "UNSTABLE";
    }

    const pockets = assignPockets(rng, archetype, grade.subPocket);
    const proCount = randInt(rng, grade.pros[0], grade.pros[1]);
    const proTraits = sampleUnique(rng, ALL_PRO_TRAITS, proCount);
    const flawTraits = rng() < grade.flawChance ? sampleUnique(rng, TRAITS.FLAW, 1) : [];

    let blackPerk = null;
    if (gradeCode === "BLACK") {
      const perkCode = pick(rng, Object.keys(BLACK_PERKS));
      blackPerk = BLACK_PERKS[perkCode];
    }

    const moveset = assignInitialMoves(rng, archetype, pockets, movesDb, grade.sigLv);

    return {
      id: `F_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      name: `${pick(rng, FIRST_NAMES)}${pick(rng, LAST_NAMES)}`,
      weightClass: wc,
      grade: gradeCode,
      effectiveGrade: gradeCode,
      pityTriggered,
      pa,
      initialPa: pa,
      potentialTag,
      potentialState,
      archetypeCode: archetype.code,
      archetypeName: archetype.name,
      motive: archetype.motive,
      body: {
        height,
        armReach,
        legReach,
        armDelta: Math.round(((armReach - baseBody.armReach) / 10) * 100) / 100,
        legDelta: Math.round(((legReach - baseBody.legReach) / 10) * 100) / 100,
        stance
      },
      specialtyPocket: pockets.specialtyPocket,
      subPocket: pockets.subPocket,
      subPocketMultiplier: pockets.subPocketMultiplier,
      blackPerk: blackPerk ? blackPerk.code : null,
      stats,
      traits: [...proTraits.map(t => t.code), ...flawTraits.map(t => t.code)],
      moves: moveset.moveIds,
      signatureMove: moveset.signatureMoveId,
      signatureMoves: moveset.signatureMoveId ? [moveset.signatureMoveId] : [],
      signatureLevel: moveset.signatureLevel,
      training: 0,
      tier: "ROOKIE",
      wins: 0,
      losses: 0,
      finishes: 0,
      koLosses: 0,
      condition: 1.0,
      suspensionWeeks: 0,
      injury: null,
      createdAt: new Date().toISOString()
    };
  }

  function pullFighters(account, gymState, options = {}) {
    const mode = options.mode === "TEN_PLUS_ONE" ? "TEN_PLUS_ONE" : "SINGLE";
    const payMode = options.payMode === "CASH" ? "CASH" : "TICKET";
    const weightClass = WEIGHT_BASE[options.weightClass] ? options.weightClass : "LIGHT";
    const rng = createRng(options.seed);
    const movesDb = options.movesDb || null;

    const quotaCost = mode === "TEN_PLUS_ONE" ? 10 : 1;
    const spawnCount = mode === "TEN_PLUS_ONE" ? 11 : 1;

    if (account.weeklyPullUsed + quotaCost > CONFIG.WEEKLY_PULL_LIMIT) {
      return {
        ok: false,
        reason: "WEEKLY_LIMIT_EXCEEDED",
        message: `이번 주 뽑기 잔여 한도(${CONFIG.WEEKLY_PULL_LIMIT - account.weeklyPullUsed}회)가 부족합니다.`
      };
    }

    if (payMode === "TICKET") {
      if (account.tickets < quotaCost) {
        return { ok: false, reason: "INSUFFICIENT_TICKETS", message: `뽑기권이 부족합니다. (필요: ${quotaCost}장, 보유: ${account.tickets}장)` };
      }
      account.tickets -= quotaCost;
    } else {
      const cashCost = mode === "TEN_PLUS_ONE" ? CONFIG.CASH_COST_TEN_PLUS_ONE : CONFIG.CASH_COST_SINGLE;
      if (!gymState || gymState.cash < 0) {
        return { ok: false, reason: "DEFICIT_LOCKED", message: "체육관이 적자 상태일 때는 현금 뽑기를 이용할 수 없습니다." };
      }
      if (gymState.cash < cashCost) {
        return { ok: false, reason: "INSUFFICIENT_CASH", message: `체육관 자금이 부족합니다. (필요: ${cashCost}만 원)` };
      }
      gymState.cash -= cashCost;
    }

    account.weeklyPullUsed += quotaCost;
    const pulled = [];
    for (let i = 0; i < spawnCount; i++) {
      const { gradeCode, pityTriggered } = rollGradeWithPity(account, rng);
      const fighter = generateFighter({ weightClass, gradeCode, pityTriggered, movesDb, rng });
      fighter.isBonusPull = mode === "TEN_PLUS_ONE" && i === 10;
      pulled.push(fighter);
    }

    account.pendingTray.push(...pulled);

    return {
      ok: true,
      mode,
      payMode,
      weightClass,
      pulled,
      remainingWeeklyQuota: CONFIG.WEEKLY_PULL_LIMIT - account.weeklyPullUsed,
      pityBlack: account.pityBlack,
      pityMaincard: account.pityMaincard
    };
  }

  function assignFromTrayToRoster(account, trayFighterId, replaceFighterId = null) {
    const idx = account.pendingTray.findIndex(f => f.id === trayFighterId);
    if (idx === -1) return { ok: false, message: "트레이에 해당 선수가 없습니다." };

    const fighter = account.pendingTray[idx];
    const slotArr = account.roster[fighter.weightClass];

    if (slotArr.length < CONFIG.ROSTER_PER_WEIGHT) {
      account.pendingTray.splice(idx, 1);
      slotArr.push(fighter);
      return { ok: true, action: "ADDED", fighter };
    }

    if (!replaceFighterId) {
      return {
        ok: false,
        reason: "WEIGHT_SLOT_FULL",
        message: `${WEIGHT_BASE[fighter.weightClass].label} 슬롯(2/2)이 가득 찼습니다. 교체할 선수를 지정하거나 보류함으로 보내세요.`
      };
    }

    const repIdx = slotArr.findIndex(f => f.id === replaceFighterId);
    if (repIdx === -1) return { ok: false, message: "교체 대상 선수를 해당 체급 슬롯에서 찾을 수 없습니다." };

    const released = slotArr.splice(repIdx, 1)[0];
    account.pendingTray.splice(idx, 1);
    slotArr.push(fighter);
    const expGain = (GRADES[released.grade] || GRADES.STREET).manualExp;
    account.trainingManualExp += expGain;
    return { ok: true, action: "REPLACED", fighter, released, manualExpGained: expGain };
  }

  function moveTrayToBench(account, trayFighterId) {
    if (account.bench.length >= CONFIG.BENCH_LIMIT) {
      return { ok: false, reason: "BENCH_FULL", message: `연습생 보류함(${CONFIG.BENCH_LIMIT}/${CONFIG.BENCH_LIMIT})이 가득 찼습니다.` };
    }
    const idx = account.pendingTray.findIndex(f => f.id === trayFighterId);
    if (idx === -1) return { ok: false, message: "트레이에 해당 선수가 없습니다." };
    const fighter = account.pendingTray.splice(idx, 1)[0];
    account.bench.push(fighter);
    return { ok: true, fighter };
  }

  function dismantleRemainingTray(account, keepIds = []) {
    const keepSet = new Set(keepIds);
    let gainedExp = 0;
    let count = 0;
    const remained = [];

    for (const f of account.pendingTray) {
      if (keepSet.has(f.id)) {
        remained.push(f);
      } else {
        gainedExp += (GRADES[f.grade] || GRADES.STREET).manualExp;
        count += 1;
      }
    }
    account.pendingTray = remained;
    account.trainingManualExp += gainedExp;
    return { ok: true, dismantledCount: count, gainedExp, totalManualExp: account.trainingManualExp };
  }

  const PA_DECAY_TABLE = {
    INJURY_MODERATE: -4,
    INJURY_SEVERE: -9,
    FORCED_REINJURY: -7,
    LOSS_NORMAL: -2,
    LOSS_STREAK_EXTRA: -3,
    LOSS_KO: -5
  };

  function applyPotentialDecay(fighter, events = []) {
    if (!fighter || fighter.potentialState !== "UNSTABLE") {
      return { changed: false, paDelta: 0, fighter };
    }

    const hasSelfCare = fighter.traits.includes("T_M09");
    let totalDrop = 0;
    for (const ev of events) {
      const raw = Math.abs(PA_DECAY_TABLE[ev] || 0);
      totalDrop += hasSelfCare ? Math.round(raw * 0.5) : raw;
    }
    if (totalDrop === 0) return { changed: false, paDelta: 0, fighter };

    const prevTag = fighter.potentialTag;
    fighter.pa = Math.max(66, fighter.pa - totalDrop);

    if (fighter.pa >= 88) {
      fighter.potentialTag = "BLACK_POTENTIAL";
      fighter.effectiveGrade = "MAINCARD";
      fighter.subPocketMultiplier = 1.0;
    } else if (fighter.pa >= 82) {
      fighter.potentialTag = "LOST_POTENTIAL";
      fighter.effectiveGrade = "MAINCARD";
      fighter.subPocketMultiplier = 1.0;
    } else if (fighter.pa >= 75) {
      fighter.potentialTag = "FALLEN_UNDERCARD";
      fighter.effectiveGrade = "UNDERCARD";
      fighter.subPocketMultiplier = 0.5;
    } else {
      fighter.potentialTag = "FALLEN_LOCAL";
      fighter.effectiveGrade = "LOCAL";
      fighter.subPocket = null;
      fighter.subPocketMultiplier = 0;
    }

    return {
      changed: true,
      paDelta: -totalDrop,
      newPa: fighter.pa,
      prevTag,
      newTag: fighter.potentialTag,
      effectiveGrade: fighter.effectiveGrade
    };
  }

  function checkPotentialAwakening(fighter, rng = Math.random) {
    if (!fighter || fighter.potentialState !== "UNSTABLE") {
      return { awakened: false };
    }
    if (fighter.training >= CONFIG.AWAKENING_TRAINING_REQ && fighter.pa >= CONFIG.AWAKENING_PA_MIN) {
      const perkCode = pick(rng, Object.keys(BLACK_PERKS));
      fighter.potentialState = "AWAKENED";
      fighter.potentialTag = "AWAKENED_BLACK";
      fighter.grade = "BLACK";
      fighter.effectiveGrade = "BLACK";
      fighter.blackPerk = perkCode;
      return {
        awakened: true,
        perk: BLACK_PERKS[perkCode],
        message: `${fighter.name}의 블랙급 잠재력이 개화했습니다! [${BLACK_PERKS[perkCode].name}] 획득!`
      };
    }
    return { awakened: false };
  }

  function settlePredictionRankingRewards(account, eventId, standings, targetUserId, options = {}) {
    const claimKey = `PRED_${eventId}`;
    if (account.claimedRewards[claimKey]) {
      return { ok: false, alreadyClaimed: true, grantedTickets: 0, message: "이미 해당 승부예측 보상을 수령했습니다." };
    }
    if (!Array.isArray(standings) || standings.length === 0) {
      return { ok: false, grantedTickets: 0, message: "집계된 승부예측 점수가 없습니다." };
    }

    const me = standings.find(row => row.userId === targetUserId);
    if (!me) {
      return { ok: false, grantedTickets: 0, message: "해당 승부예측에 참여한 기록이 없습니다." };
    }

    const tiePolicy = options.tiePolicy || "SHARED_TOP_SCORE";
    let rank = null;
    let grantedTickets = 0;

    if (tiePolicy === "STRICT_RANK") {
      const sorted = standings.slice().sort((a, b) => (b.score - a.score) || ((a.submittedAt || 0) - (b.submittedAt || 0)));
      const idx = sorted.findIndex(r => r.userId === targetUserId);
      rank = idx + 1;
      if (rank === 1) grantedTickets = CONFIG.REWARDS.PREDICTION_FIRST;
      else if (rank === 2) grantedTickets = CONFIG.REWARDS.PREDICTION_SECOND;
    } else {
      const uniqueScores = [...new Set(standings.map(r => Number(r.score)))].sort((a, b) => b - a);
      const firstScore = uniqueScores[0];
      const secondScore = uniqueScores.length > 1 ? uniqueScores[1] : null;
      const myScore = Number(me.score);

      if (myScore === firstScore) {
        rank = 1;
        grantedTickets = CONFIG.REWARDS.PREDICTION_FIRST;
      } else if (secondScore !== null && myScore === secondScore) {
        rank = 2;
        grantedTickets = CONFIG.REWARDS.PREDICTION_SECOND;
      }
    }

    if (grantedTickets > 0) account.tickets += grantedTickets;
    account.claimedRewards[claimKey] = {
      type: "PREDICTION", eventId, rank, score: me.score, grantedTickets, claimedAt: new Date().toISOString()
    };

    return {
      ok: true, rank, grantedTickets, totalTickets: account.tickets,
      message: grantedTickets > 0
        ? `승부예측 ${rank}등 점수 달성! 뽑기권 +${grantedTickets}장 지급 완료.`
        : `승부예측 보상 대상(1~2등 점수)이 아닙니다.`
    };
  }

  function settleWeeklyQuizRankingRewards(account, weekKey, isWeekClosed, standings, targetUserId) {
    const claimKey = `QUIZ_${weekKey}`;
    if (account.claimedRewards[claimKey]) {
      return { ok: false, status: "CLAIMED", alreadyClaimed: true, grantedTickets: 0, message: `${weekKey} 주간 퀴즈 보상은 이미 정산되었습니다.` };
    }
    if (!Array.isArray(standings) || standings.length === 0) {
      return { ok: false, status: "EMPTY", grantedTickets: 0, message: "해당 주차 퀴즈 기록이 없습니다." };
    }

    const topScore = Math.max(...standings.map(r => Number(r.score)));
    const me = standings.find(r => r.userId === targetUserId);
    const isLeader = Boolean(me && Number(me.score) === topScore);

    if (!isWeekClosed) {
      return {
        ok: true, status: "PENDING", isCurrentLeader: isLeader,
        pendingTickets: isLeader ? CONFIG.REWARDS.WEEKLY_QUIZ_FIRST : 0,
        grantedTickets: 0,
        message: isLeader
          ? `${weekKey} 현재 격투 퀴즈 1위 유지 중! 주차 종료 시 뽑기권 +${CONFIG.REWARDS.WEEKLY_QUIZ_FIRST}장이 지급됩니다.`
          : `${weekKey} 진행 중 (현재 1위 점수: ${topScore}점).`
      };
    }

    const grantedTickets = isLeader ? CONFIG.REWARDS.WEEKLY_QUIZ_FIRST : 0;
    if (grantedTickets > 0) account.tickets += grantedTickets;
    account.claimedRewards[claimKey] = {
      type: "WEEKLY_QUIZ", weekKey, isWinner: isLeader, grantedTickets, claimedAt: new Date().toISOString()
    };

    return {
      ok: true, status: "SETTLED", isWinner: isLeader, grantedTickets, totalTickets: account.tickets,
      message: grantedTickets > 0
        ? `${weekKey} 격투 퀴즈 최종 1위 확정! 뽑기권 +${grantedTickets}장이 지급되었습니다.`
        : `${weekKey} 격투 퀴즈 마감 결과 1위를 유지하지 못했습니다.`
    };
  }

  function grantMissionTicket(account, missionKey, amount = CONFIG.REWARDS.MISSION_DEFAULT) {
    const claimKey = `MIS_${missionKey}`;
    if (account.claimedRewards[claimKey]) return { ok: false, alreadyClaimed: true, grantedTickets: 0 };
    account.tickets += amount;
    account.claimedRewards[claimKey] = { type: "MISSION", missionKey, grantedTickets: amount, claimedAt: new Date().toISOString() };
    return { ok: true, grantedTickets: amount, totalTickets: account.tickets };
  }

  function getIsoWeekKey(dateInput = new Date()) {
    const d = new Date(Date.UTC(dateInput.getFullYear(), dateInput.getMonth(), dateInput.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
  }

  return {
    CONFIG, POCKETS, POCKET_LABEL, WEIGHT_BASE, GRADES, GRADE_ORDER, BLACK_PERKS, ARCHETYPES, TRAITS,
    createAccountState, resetWeeklyPullLimit, generateFighter, pullFighters,
    assignFromTrayToRoster, moveTrayToBench, dismantleRemainingTray,
    applyPotentialDecay, checkPotentialAwakening,
    settlePredictionRankingRewards, settleWeeklyQuizRankingRewards, grantMissionTicket, getIsoWeekKey
  };
});
