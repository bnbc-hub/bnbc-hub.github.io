/**
 * ============================================================================
 * MMA MANAGER v95 - GACHA, GLOBAL ROSTER, AGING & HOF ENGINE (mma/mma-gacha.js)
 * ============================================================================
 * [밸런스 요약 (v95)]
 * - 주간 뽑기 한도: 20회 / 주 (10+1 일괄 뽑기 시 한도 10 차감, 11명 획득)
 * - 등급 확률 (합계 정확히 100.0%):
 *     STREET 47.8% | LOCAL 40.0% | UNDERCARD 8.0% | MAINCARD 3.0%(중 1.0% 블랙잠재력) | TITLE 1.0% | BLACK 0.2%
 *     -> 블랙 기본 확률 0.2% (단순 기댓값 약 500회 뽑기) · 200회 천장: 메인카드 1장 100% 확정 지급 (블랙 천장 폐지)
 * - 티켓 수급 vs 소비 비교:
 *     * BNBC 승부예측 1위: +10장 / 2위: +5장 (대회 마감 기준)
 *     * BNBC 주간 격투퀴즈 1위: +5장 / 주
 *     * 명예의 전당(HOF) 은퇴 선수 1명당: +5장 / 7일 (중복 수령 차단, 최대 10명 슬롯)
 *     * 주간 미션 완료: 항목당 +1장
 *     * 평가: 무과금 상위권(예측1위+퀴즈1위+HOF 1명)은 주 20회 한도를 안정적으로 채우며,
 *       HOF 2명 이상 보유 시 초과 티켓은 차주 이월되도록 설계(한도 20회/주로 인플레이션 제어).
 * - 생애주기(에이징):
 *     * 영입 시 만 18세 시작, 현실 시간 7일마다 +1세 (최대 45세)
 *     * 18~26세 성장기 / 27~34세 전성기 / 35~44세 노쇠화(-2.5%/세, 경험 IQ 보존) / 45세 은퇴 대기
 * - 은퇴 시스템:
 *     * 조기 은퇴: 보유 현역 선수 1명에게 은퇴 선수 능력치의 1% 영구 전승 (스탯당 최대 +8 상한)
 *     * 은퇴식 → 명예의 전당(HOF): 영구 전시 + 7일마다 뽑기권 +5장 수령
 * - 국적: 16개국(한국·일본·중국·호주·미국·러시아·조지아·프랑스·영국·브라질·캐나다·몽골·포르투갈·멕시코·폴란드·뉴질랜드)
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

  const MS_PER_DAY = 24 * 60 * 60 * 1000;

  const CONFIG = {
    WEEKLY_PULL_LIMIT: 20,
    CASH_COST_SINGLE: 800,
    CASH_COST_TEN_PLUS_ONE: 8000,
    PITY_MAINCARD_200_LIMIT: 200,
    LEGEND_BLACK_HOF_REQ: 5,
    PITY_MAINCARD_LIMIT: 10,
    MAINCARD_BLACK_POTENTIAL_RATE: 0.01,
    AWAKENING_TRAINING_REQ: 60,
    AWAKENING_PA_MIN: 92,
    ROSTER_PER_WEIGHT: 3,
    BENCH_LIMIT: 2,
    INITIAL_MOVE_COUNT: 30,
    AGE_START: 18,
    AGE_PEAK_START: 27,
    AGE_DECLINE_START: 35,
    AGE_MAX: 45,
    EARLY_RETIRE_MIN_AGE: 30,
    CEREMONY_RETIRE_MIN_AGE: 45,
    AGE_DAYS_PER_YEAR: 7,
    INHERIT_RATE: 0.01,
    INHERIT_MAX_BONUS_PER_STAT: 8,
    INHERIT_MAX_COUNT: 10,
    HOF_WEEKLY_TICKETS: 5,
    HOF_CLAIM_DAYS: 7,
    HOF_MAX_SLOTS: 10,
    REWARDS: {
      PREDICTION_FIRST: 10,
      PREDICTION_SECOND: 5,
      WEEKLY_QUIZ_FIRST: 5,
      HOF_WEEKLY: 5,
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

  const STAT_KEYS = ["STR", "SPD", "CRD", "BJJ", "WR", "POW", "CHN", "MNT"];

  // 합계: 0.47799 + 0.400 + 0.080 + 0.030 + 0.010 + 0.002 + 0.00001 = 1.00000 (100.000%)
  // v135: 최상위 레전드(LEGEND) 티어 추가 (0.001% 확률 + 블랙 5명 HOF 헌액 확정 영입)
  const GRADES = {
    STREET:    { code: "STREET",    cssKey: "street",    name: "스트리트", color: "#64748b", textColor: "#cbd5e1", bgColor: "rgba(100,116,139,0.22)", borderColor: "#64748b", rate: 0.47799, statRange: [34, 42], basePA: 70,  subPocket: false, pros: [1, 1], flawChance: 0.70, sigLv: 1, manualExp: 2 },
    LOCAL:     { code: "LOCAL",     cssKey: "local",     name: "로컬",     color: "#10b981", textColor: "#6ee7b7", bgColor: "rgba(16,185,129,0.20)",  borderColor: "#10b981", rate: 0.400,   statRange: [38, 46], basePA: 75,  subPocket: false, pros: [1, 1], flawChance: 0.50, sigLv: 1, manualExp: 3 },
    UNDERCARD: { code: "UNDERCARD", cssKey: "undercard", name: "언더카드", color: "#3b82f6", textColor: "#93c5fd", bgColor: "rgba(59,130,246,0.20)",  borderColor: "#3b82f6", rate: 0.080,   statRange: [42, 50], basePA: 84,  subPocket: false, pros: [1, 2], flawChance: 0.35, sigLv: 1, manualExp: 5 },
    MAINCARD:  { code: "MAINCARD",  cssKey: "maincard",  name: "메인카드", color: "#a855f7", textColor: "#d8b4fe", bgColor: "rgba(168,85,247,0.22)",  borderColor: "#a855f7", rate: 0.030,   statRange: [46, 54], basePA: 95,  subPocket: true,  pros: [2, 2], flawChance: 0.25, sigLv: 1, manualExp: 8 },
    TITLE:     { code: "TITLE",     cssKey: "title",     name: "타이틀",   color: "#f59e0b", textColor: "#fde68a", bgColor: "rgba(245,158,11,0.20)",  borderColor: "#f59e0b", rate: 0.010,   statRange: [50, 58], basePA: 100, subPocket: true,  pros: [2, 2], flawChance: 0.15, sigLv: 2, manualExp: 12 },
    BLACK:     { code: "BLACK",     cssKey: "black",     name: "블랙",     color: "#fbbf24", textColor: "#fef3c7", bgColor: "#0b0f17",                borderColor: "#fbbf24", rate: 0.002,   statRange: [54, 62], basePA: 105, subPocket: true,  pros: [2, 3], flawChance: 0.10, sigLv: 2, manualExp: 20 },
    LEGEND:    { code: "LEGEND",    cssKey: "legend",    name: "레전드",   color: "#fde047", textColor: "#fef9c3", bgColor: "#09070c",                borderColor: "#f59e0b", rate: 0.00001, statRange: [59, 68], basePA: 120, subPocket: true,  pros: [3, 3], flawChance: 0.05, sigLv: 3, manualExp: 40 }
  };

  // v135: 실제 UFC 전설 선수 오마주/패러디 레전드 로스터 (경량 6 + 중량 6 = 총 12명)
  const LEGEND_ROSTER_V135 = {
    LIGHT: [
      { name: "이글 하비브",       nickname: "더 이글",         countryCode: "RU", nationality: "러시아",   flag: "🇷🇺", countryColor: "#3b82f6", style: "스매시 그라운드",   signatureLabel: "다게스탄 수갑 압박", quote: "스매시 타임. 옥타곤은 이제 내 산이다.",   archetypeCode: "CHAIN_WRESTLER",    stance: "ORT", specialtyPocket: "P1_CLINCH",    subPocket: "P2_CLOSE",    perkCode: "IRON_WILL",      statBias: { WR: 6, BJJ: 4, CRD: 5 }, skinIdx: 1, hairStyle: "BUZZ",       beardStyle: "FULL_BEARD", shortsStyle: "CHAMP_GOLD" },
      { name: "코너 맥딜러",       nickname: "더 노토리어스",   countryCode: "IE", nationality: "아일랜드", flag: "🇮🇪", countryColor: "#22c55e", style: "레프트 카운터",     signatureLabel: "크로니 레프트 훅",   quote: "정밀함이 파워를 이기고, 타이밍이 스피드를 이긴다.", archetypeCode: "SNIPER_SOUTHPAW", stance: "SOU", specialtyPocket: "P3_MID_SHORT", subPocket: "P4_MID_LONG", perkCode: "KILL_SHOT",      statBias: { STR: 6, POW: 6, SPD: 4 }, skinIdx: 0, hairStyle: "SLICK_BACK", beardStyle: "FULL_BEARD", shortsStyle: "CHAMP_GOLD" },
      { name: "찰스 브롱크스",     nickname: "두 브롱크스",     countryCode: "BR", nationality: "브라질",   flag: "🇧🇷", countryColor: "#facc15", style: "서브미션 사냥꾼",   signatureLabel: "등짝 리어네이키드",   quote: "챔피언에게는 이름이 있다. 두 브롱크스!",     archetypeCode: "SUB_HUNTER",       stance: "ORT", specialtyPocket: "P2_CLOSE",     subPocket: "P1_CLINCH",   perkCode: "APEX_PREDATOR",  statBias: { BJJ: 7, STR: 4, POW: 3 }, skinIdx: 2, hairStyle: "SPIKY",      beardStyle: "GOATEE",     shortsStyle: "CHAMP_GOLD" },
      { name: "이슬람 산맥",       nickname: "더 마운틴",       countryCode: "RU", nationality: "러시아",   flag: "🇷🇺", countryColor: "#3b82f6", style: "다게스탄 클린치",   signatureLabel: "바디록 트립 초크",   quote: "벨트는 그냥 내 허리 위를 기다릴 뿐이다.",   archetypeCode: "CHAIN_WRESTLER",    stance: "SOU", specialtyPocket: "P1_CLINCH",    subPocket: "P3_MID_SHORT",perkCode: "IRON_WILL",      statBias: { WR: 5, BJJ: 5, STR: 4 }, skinIdx: 1, hairStyle: "SHORT_CROP", beardStyle: "CHIN_STRAP", shortsStyle: "CHAMP_GOLD" },
      { name: "일리아 마타도르",   nickname: "엘 마타도르",     countryCode: "ES", nationality: "스페인",   flag: "🇪🇸", countryColor: "#ef4444", style: "컴비네이션 훅",     signatureLabel: "불스아이 바디-헤드", quote: "장미를 던져라. 오늘 밤 전설이 태어난다.",   archetypeCode: "FLASH_POCKET",      stance: "ORT", specialtyPocket: "P2_CLOSE",     subPocket: "P3_MID_SHORT",perkCode: "KILL_SHOT",      statBias: { STR: 6, POW: 5, SPD: 5 }, skinIdx: 1, hairStyle: "FADE_QUIFF", beardStyle: "FULL_BEARD", shortsStyle: "CHAMP_GOLD" },
      { name: "저스틴 하이라이트", nickname: "더 하이라이트",   countryCode: "US", nationality: "미국",     flag: "🇺🇸", countryColor: "#60a5fa", style: "레그킥 난타",       signatureLabel: "캐넌 로우킥 & 훅",   quote: "판정? 그런 건 내 사전에 없다. 끝장낸다.",   archetypeCode: "PRESSURE_BRAWLER",  stance: "ORT", specialtyPocket: "P3_MID_SHORT", subPocket: "P2_CLOSE",    perkCode: "ZOMBIE_CHIN",    statBias: { POW: 6, CHN: 5, CRD: 4 }, skinIdx: 0, hairStyle: "BUZZ",       beardStyle: "STUBBLE",    shortsStyle: "CHAMP_GOLD" },
      { name: "맥스 블레스드",     nickname: "블레스드",        countryCode: "US", nationality: "미국",     flag: "🇺🇸", countryColor: "#60a5fa", style: "하와이 볼륨 복서",   signatureLabel: "노룩 바디-헤드 러시", quote: "최고는 최고다. 오늘 밤 5라운드 내내 쏜다!", archetypeCode: "PRESSURE_BRAWLER",  stance: "ORT", specialtyPocket: "P3_MID_SHORT", subPocket: "P2_CLOSE",    perkCode: "IRON_WILL",      statBias: { STR: 6, CRD: 7, CHN: 5 }, skinIdx: 2, hairStyle: "SHORT_CROP", beardStyle: "NONE",       shortsStyle: "CHAMP_GOLD" },
      { name: "더스틴 다이아몬드", nickname: "더 다이아몬드",   countryCode: "US", nationality: "미국",     flag: "🇺🇸", countryColor: "#60a5fa", style: "사우스포 길로틴",     signatureLabel: "스위치 쉬프팅 콤보", quote: "압박이 다이아몬드를 만든다. 링 위로 가자.", archetypeCode: "SNIPER_SOUTHPAW",   stance: "SOU", specialtyPocket: "P2_CLOSE",     subPocket: "P3_MID_SHORT",perkCode: "KILL_SHOT",      statBias: { STR: 6, BJJ: 5, CHN: 4 }, skinIdx: 0, hairStyle: "SLICK_BACK", beardStyle: "FULL_BEARD", shortsStyle: "CHAMP_GOLD" },
      { name: "호세 킹알도",       nickname: "킹 오브 리오",    countryCode: "BR", nationality: "브라질",   flag: "🇧🇷", countryColor: "#facc15", style: "레그킥 왕",         signatureLabel: "리버풀 채찍 로우킥", quote: "내 다리에 걸리면 누구든 주저앉는다.",       archetypeCode: "FLASH_POCKET",      stance: "ORT", specialtyPocket: "P3_MID_SHORT", subPocket: "P1_CLINCH",   perkCode: "MATRIX_REFLEX",  statBias: { STR: 6, SPD: 6, WR: 4 },  skinIdx: 2, hairStyle: "BUZZ",       beardStyle: "NONE",       shortsStyle: "CHAMP_GOLD" },
      { name: "토니 엘쿠쿠이",     nickname: "엘 쿠쿠이",       countryCode: "US", nationality: "미국",     flag: "🇺🇸", countryColor: "#60a5fa", style: "앨보우 난타",       signatureLabel: "다스초크 & 엘보우",  quote: "CSO. 옥타곤은 이제 내 놀이터다.",           archetypeCode: "SUB_HUNTER",        stance: "SWI", specialtyPocket: "P2_CLOSE",     subPocket: "P1_CLINCH",   perkCode: "ZOMBIE_CHIN",    statBias: { CRD: 7, BJJ: 5, CHN: 6 }, skinIdx: 2, hairStyle: "BUZZ",       beardStyle: "STUBBLE",    shortsStyle: "CHAMP_GOLD" }
    ],
    HEAVY: [
      { name: "알렉스 포아탄",     nickname: "스톤 핸드",       countryCode: "BR", nationality: "브라질",   flag: "🇧🇷", countryColor: "#facc15", style: "스톤 레프트 훅",     signatureLabel: "차마 레프트 훅",     quote: "차마. 말보다 왼손이 빠르다.",               archetypeCode: "SNIPER_SOUTHPAW",   stance: "ORT", specialtyPocket: "P4_MID_LONG",  subPocket: "P3_MID_SHORT",perkCode: "KILL_SHOT",      statBias: { POW: 7, STR: 6, CHN: 4 }, skinIdx: 2, hairStyle: "BUZZ",       beardStyle: "NONE",       shortsStyle: "CHAMP_GOLD" },
      { name: "존 본즈",           nickname: "본즈",            countryCode: "US", nationality: "미국",     flag: "🇺🇸", countryColor: "#60a5fa", style: "오블리크 킥·엘보우", signatureLabel: "스피닝 헬보우",     quote: "규칙 안에서 가능한 모든 걸 지배한다.",       archetypeCode: "LONG_SNIPER",       stance: "SWI", specialtyPocket: "P4_MID_LONG",  subPocket: "P1_CLINCH",   perkCode: "APEX_PREDATOR",  statBias: { STR: 6, WR: 5, BJJ: 5 },  skinIdx: 4, hairStyle: "BUZZ",       beardStyle: "STUBBLE",    shortsStyle: "CHAMP_GOLD" },
      { name: "다니엘 블랙베어",   nickname: "블랙베어",        countryCode: "US", nationality: "미국",     flag: "🇺🇸", countryColor: "#60a5fa", style: "하이 레슬링",       signatureLabel: "하이 크로치 슬램",   quote: "중력은 언제나 내 편이다.",                   archetypeCode: "CHAIN_WRESTLER",    stance: "ORT", specialtyPocket: "P1_CLINCH",    subPocket: "P2_CLOSE",    perkCode: "ZOMBIE_CHIN",    statBias: { WR: 7, CHN: 5, CRD: 4 },  skinIdx: 4, hairStyle: "BUZZ",       beardStyle: "GOATEE",     shortsStyle: "CHAMP_GOLD" },
      { name: "앤더슨 스파이더",   nickname: "더 스파이더",     countryCode: "BR", nationality: "브라질",   flag: "🇧🇷", countryColor: "#facc15", style: "카운터 니킥",       signatureLabel: "매트릭스 프론트킥", quote: "이즈 노멀. 옥타곤은 내 무대다.",             archetypeCode: "LONG_SNIPER",       stance: "SOU", specialtyPocket: "P4_MID_LONG",  subPocket: "P3_MID_SHORT",perkCode: "MATRIX_REFLEX",  statBias: { STR: 7, SPD: 6, CRD: 3 }, skinIdx: 4, hairStyle: "BALD",       beardStyle: "STUBBLE",    shortsStyle: "CHAMP_GOLD" },
      { name: "이스라엘 스타일러", nickname: "라스트 스타일러", countryCode: "NZ", nationality: "뉴질랜드", flag: "🇳🇿", countryColor: "#38bdf8", style: "퀘스천마크 킥",     signatureLabel: "퀘스천마크 헤드킥", quote: "애니메이션처럼 움직이고 현실처럼 쓰러뜨린다.", archetypeCode: "LONG_SNIPER",     stance: "SWI", specialtyPocket: "P4_MID_LONG",  subPocket: "P3_MID_SHORT",perkCode: "MATRIX_REFLEX",  statBias: { STR: 6, SPD: 6, CRD: 4 }, skinIdx: 4, hairStyle: "AFRO_FADE",  beardStyle: "NONE",       shortsStyle: "CHAMP_GOLD" },
      { name: "조르주 러쉬",       nickname: "러쉬",            countryCode: "CA", nationality: "캐나다",   flag: "🇨🇦", countryColor: "#ef4444", style: "타이밍 더블렉",     signatureLabel: "슈퍼맨 잽-더블렉",  quote: "너의 퍼포먼스에 전혀 감명받지 못했다.",     archetypeCode: "CHAIN_WRESTLER",    stance: "ORT", specialtyPocket: "P3_MID_SHORT", subPocket: "P1_CLINCH",   perkCode: "IRON_WILL",      statBias: { WR: 6, CRD: 6, STR: 5 },  skinIdx: 0, hairStyle: "BUZZ",       beardStyle: "NONE",       shortsStyle: "CHAMP_GOLD" },
      { name: "스티페 파이어맨",   nickname: "파이어파이터",    countryCode: "US", nationality: "미국",     flag: "🇺🇸", countryColor: "#60a5fa", style: "헤비급 복싱",       signatureLabel: "클린치 쇼트 어퍼컷", quote: "말은 줄이고, 벨트는 내가 챙긴다.",         archetypeCode: "PRESSURE_BRAWLER",  stance: "ORT", specialtyPocket: "P2_CLOSE",     subPocket: "P3_MID_SHORT",perkCode: "IRON_WILL",      statBias: { STR: 6, WR: 5, CHN: 6 },  skinIdx: 0, hairStyle: "SHORT_CROP", beardStyle: "NONE",       shortsStyle: "CHAMP_GOLD" },
      { name: "케인 하이팩터",     nickname: "하이팩터",        countryCode: "US", nationality: "미국",     flag: "🇺🇸", countryColor: "#60a5fa", style: "무한 카디오 레슬링", signatureLabel: "무한 체인 테이크다운", quote: "고산지대에서도 내 숨은 절대 안 찬다.",     archetypeCode: "CHAIN_WRESTLER",    stance: "ORT", specialtyPocket: "P1_CLINCH",    subPocket: "P2_CLOSE",    perkCode: "IRON_WILL",      statBias: { WR: 7, CRD: 7, POW: 4 },  skinIdx: 2, hairStyle: "BUZZ",       beardStyle: "GOATEE",     shortsStyle: "CHAMP_GOLD" },
      { name: "프란시스 프레데터", nickname: "더 프레데터",     countryCode: "FR", nationality: "프랑스/카메룬", flag: "🇫🇷", countryColor: "#a855f7", style: "핵어퍼컷",         signatureLabel: "포드 트럭 어퍼컷",   quote: "스치기만 해도 불이 꺼진다.",                 archetypeCode: "FLASH_POCKET",      stance: "ORT", specialtyPocket: "P3_MID_SHORT", subPocket: "P4_MID_LONG", perkCode: "KILL_SHOT",      statBias: { POW: 9, CHN: 5, STR: 4 }, skinIdx: 4, hairStyle: "BUZZ",       beardStyle: "STUBBLE",    shortsStyle: "CHAMP_GOLD" },
      { name: "톰 애스파인",       nickname: "애스파인",        countryCode: "GB", nationality: "영국",     flag: "🇬🇧", countryColor: "#38bdf8", style: "초고속 헤비 스트라이커", signatureLabel: "1라운드 번개 스트레이트", quote: "1라운드 안에 끝내면 다들 집에 빨리 간다.", archetypeCode: "FLASH_POCKET",  stance: "ORT", specialtyPocket: "P3_MID_SHORT", subPocket: "P2_CLOSE",    perkCode: "APEX_PREDATOR",  statBias: { SPD: 7, POW: 6, BJJ: 5 }, skinIdx: 0, hairStyle: "SHORT_CROP", beardStyle: "FULL_BEARD", shortsStyle: "CHAMP_GOLD" }
    ]
  };

  function getTierMetaV110(code) {
    const k = String(code || "LOCAL").toUpperCase();
    return GRADES[k] || GRADES.LOCAL;
  }

  const GRADE_ORDER = ["STREET", "LOCAL", "UNDERCARD", "MAINCARD", "TITLE", "BLACK", "LEGEND"];

  // v112: 20개국 글로벌 국적 가중치 테이블 (합계 정확히 100.0%) & 국적 DNA
  // US 18.0 | BR 13.0 | RU 10.5 | KR 9.5 | GB 6.0 | MX 5.5 | AU 4.5 | GE 4.0 | JP 4.0 | FR 3.5
  // CN 3.0  | CA 3.0  | IE 2.5  | PL 2.5 | NZ 2.5 | NG 2.0 | ZA 2.0 | KZ 1.5 | PT 1.5 | MN 1.0
  const COUNTRIES = [
    {
      code: "US", name: "미국", flag: "🇺🇸", weight: 18.0, color: "#2563eb", order: "FL",
      dna: { archBoost: ["WRESTLE_PRESSURE", "HEX_ATHLETE"], statBias: { WR: 2, POW: 1 } },
      middleInitials: ["J.", "M.", "D.", "R.", "T.", "C.", "A.", "L."],
      first: [
        "칼레브", "트레버", "메이슨", "개릿", "콜튼", "달튼", "브라이스", "놀란", "웨스턴", "로건",
        "개빈", "오스틴", "블레이크", "타일러", "헌터", "랜든", "조슈아", "이선", "조던", "딜런",
        "카터", "와이어트", "데빈", "트리스탄", "스펜서", "브로디", "코디", "제이콥"
      ],
      last: [
        "콜린스", "브룩스", "헤이스", "마이어스", "레이놀즈", "포터", "그리핀", "베넷", "프라이스", "샌더스",
        "로저스", "리드", "쿡", "모건", "벨", "머피", "베일리", "리베라", "쿠퍼", "리처드슨",
        "콕스", "하워드", "워드", "토레스", "피터슨", "그레이", "라미레즈", "제임스"
      ]
    },
    {
      code: "BR", name: "브라질", flag: "🇧🇷", weight: 13.0, color: "#16a34a", order: "FL",
      dna: { archBoost: ["BACKPACK_SPECIALIST", "LONG_RANGER"], statBias: { BJJ: 3, STR: 1 } },
      first: [
        "가브리엘", "마테우스", "루카스", "펠리페", "기예르미", "비토르", "티아고", "엔리케", "카이오", "브루노",
        "디에고", "에두아르두", "구스타부", "이아구", "주앙", "레안드루", "마르셀루", "무릴루", "오타비우", "페드루",
        "레난", "로드리구", "사무엘", "비니시우스", "단테", "카를로스", "아르투르", "다니엘"
      ],
      last: [
        "멘데스", "테이셰이라", "바르보자", "리베이루", "마르틴스", "아라우주", "멜루", "소우자", "고메스", "로페스",
        "디아스", "페르난데스", "카르발류", "로차", "모레이라", "카스트루", "아제베두", "캄포스", "카르도주", "두아르테",
        "피게이레두", "프레이타스", "마샤두", "몬테이루", "모우라", "누네스", "파이바", "핀투"
      ]
    },
    {
      code: "RU", name: "러시아", flag: "🇷🇺", weight: 10.5, color: "#0ea5e9", order: "FL",
      dna: { archBoost: ["APE_TANK", "BLUE_COLLAR"], statBias: { WR: 3, CRD: 1 } },
      patronymics: ["비탈리예비치", "세르게예비치", "알렉산드로비치", "이고레비치", "드미트리예비치", "니콜라예비치", "올레고비치"],
      first: [
        "아르툠", "막심", "데니스", "알렉세이", "안톤", "일랴", "키릴", "니키타", "파벨", "로만",
        "타라스", "바딤", "예고르", "티무르", "마라트", "루슬란", "아슬란", "자우르", "무라드", "사이드",
        "샤밀", "술탄", "아담", "안바르", "바시르", "가산", "이브라힘", "유수프"
      ],
      last: [
        "모로조프", "볼코프", "소콜로프", "레베데프", "코즐로프", "노비코프", "고르부노프", "포포프", "오를로프", "자하로프",
        "스미르노프", "이바노프", "페트로프", "쿠즈네초프", "미하일로프", "표도로프", "알리예프", "가사노프", "마고메도프", "이사예프",
        "아흐메도프", "무사예프", "카리모프", "라술로프", "솔로비요프", "바실리예프", "니콜라예프", "예고로프"
      ]
    },
    {
      code: "KR", name: "한국", flag: "🇰🇷", weight: 9.5, color: "#ef4444", order: "FL", noSpace: true,
      dna: { archBoost: ["LANKY_ZOMBIE", "BLUE_COLLAR"], statBias: { CRD: 2, CHN: 2 } },
      first: [
        "김", "이", "박", "최", "정", "강", "조", "윤", "장", "임",
        "한", "오", "서", "신", "권", "황", "안", "송", "류", "홍",
        "고", "문"
      ],
      last: [
        "서준", "민재", "하준", "시현", "지성", "태윤", "현진", "규민", "동혁", "성훈",
        "윤재", "건호", "재민", "진혁", "도윤", "승현", "우진", "준서", "지후", "예준",
        "수호", "시우", "주원", "건우", "선우", "연우", "민성", "태민", "진우", "현우",
        "승우", "지훈", "동현", "성민", "재윤", "도현", "준혁", "승민"
      ]
    },
    {
      code: "GB", name: "영국", flag: "🇬🇧", weight: 6.0, color: "#1d4ed8", order: "FL",
      dna: { archBoost: ["SNIPER_SOUTHPAW", "HEX_ATHLETE"], statBias: { STR: 2, SPD: 1 } },
      first: [
        "올리버", "조지", "해리", "아치", "찰리", "잭", "리오", "오스카", "알피", "테오",
        "아서", "헨리", "샘", "베니", "루이", "칼럼", "딜런", "프레디", "조셉", "맥스",
        "토비", "루크", "리스", "키어런", "제이미", "스코티", "크레이그", "개레스"
      ],
      last: [
        "테일러", "데이비스", "에반스", "토마스", "로버츠", "워커", "라이트", "로빈슨", "톰슨", "화이트",
        "휴즈", "그린", "홀", "우드", "클락", "루이스", "해리스", "마틴", "잭슨", "쇼",
        "터너", "힐", "베일", "베이커", "모리스", "워렌", "파커", "팔머"
      ]
    },
    {
      code: "MX", name: "멕시코", flag: "🇲🇽", weight: 5.5, color: "#059669", order: "FL",
      dna: { archBoost: ["VOLUME_STRIKER", "LANKY_ZOMBIE"], statBias: { CHN: 2, CRD: 2 } },
      hyphenLast: true,
      first: [
        "마테오", "산티아고", "세바스티안", "레오나르도", "마티아스", "에밀리아노", "디에고", "다니엘", "미겔", "알레한드로",
        "앙헬", "아드리안", "헤수스", "가엘", "아르투로", "페르난도", "하비에르", "오스카", "라울", "세르히오",
        "빅토르", "엔리케", "헤라르도", "마우리시오", "오마르", "르네", "사울", "크리스티안"
      ],
      last: [
        "에르난데스", "가르시아", "마르티네스", "로페스", "곤살레스", "페레스", "로드리게스", "산체스", "라미레스", "크루스",
        "플로레스", "고메스", "모랄레스", "바스케스", "레예스", "히메네스", "토레스", "디아스", "구티에레스", "루이스",
        "멘도사", "아길라르", "오르티스", "실바", "카스티요", "바르가스", "구스만", "메디나"
      ]
    },
    {
      code: "AU", name: "호주", flag: "🇦🇺", weight: 4.5, color: "#f59e0b", order: "FL",
      dna: { archBoost: ["COMPACT_KICKER", "HEX_ATHLETE"], statBias: { SPD: 2, STR: 1 } },
      first: [
        "라클란", "코디", "베일리", "리암", "브로디", "제이든", "쿠퍼", "다렌", "미첼", "플린",
        "하비", "휴고", "제시", "카이", "로건", "노아", "라이더", "타일러", "윌", "자크",
        "애덤", "벤", "칼럽", "데클란", "에이든", "핀", "해미시", "아이작"
      ],
      last: [
        "켈리", "월시", "라이언", "오코너", "매카시", "머레이", "케네디", "도일", "번", "매키",
        "캠벨", "존스턴", "스튜어트", "로버트슨", "워트슨", "맥도널드", "프레이저", "해밀턴", "그레이엄", "스콧",
        "영", "브라운", "밀러", "윌슨", "무어", "앤더슨", "웨스트", "킹"
      ]
    },
    {
      code: "GE", name: "조지아", flag: "🇬🇪", weight: 4.0, color: "#dc2626", order: "FL",
      dna: { archBoost: ["APE_TANK", "BLUE_COLLAR"], statBias: { WR: 2, CRD: 2 } },
      first: [
        "기오르기", "다비트", "니콜로즈", "알렉산드레", "루카", "토르니케", "바흐탕", "이라클리", "즈라브", "레반",
        "마무카", "산드로", "라샤", "코테", "베카", "템우리", "고차", "노다르", "안드리아", "샤타",
        "바실", "테도", "오타르", "아르칠", "가브리엘", "사바"
      ],
      last: [
        "베리제", "카파나제", "겔라슈빌리", "마이사라제", "츠키티슈빌리", "키키나제", "고글리제", "아부라제", "초콜라바", "기오르가제",
        "롬타제", "마무라슈빌리", "나카니", "파파슈빌리", "쿠타텔라제", "시모니아", "타타라슈빌리", "우그렐리제", "바사제", "자파리제",
        "메스히", "츠베라바", "도리제", "고자슈빌리", "카브타라제", "멜라제"
      ]
    },
    {
      code: "JP", name: "일본", flag: "🇯🇵", weight: 4.0, color: "#be123c", order: "FL",
      dna: { archBoost: ["COMPACT_KICKER", "BACKPACK_SPECIALIST"], statBias: { SPD: 2, BJJ: 1 } },
      first: [
        "소타", "유토", "하루토", "리쿠", "렌", "카즈키", "다이키", "쇼타", "유키", "타쿠야",
        "켄타", "코헤이", "료타", "마사토", "나오키", "사토시", "타츠야", "히로토", "케이타", "아오이",
        "히나타", "잇세이", "코타", "유이토", "토모야", "시온", "츠바사"
      ],
      last: [
        "사토", "스즈키", "타카하시", "타나카", "와타나베", "이토", "야마모토", "나카무라", "코바야시", "카토",
        "요시다", "야마다", "사사키", "야마구치", "마츠모토", "이노우에", "키무라", "하야시", "사이토", "시미즈",
        "야마자키", "모리", "아베", "이케다", "하시모토", "야마시타", "이시카와"
      ]
    },
    {
      code: "FR", name: "프랑스", flag: "🇫🇷", weight: 3.5, color: "#2563eb", order: "FL",
      dna: { archBoost: ["LONG_RANGER", "HEX_ATHLETE"], statBias: { STR: 2, SPD: 1 } },
      first: [
        "뤼카", "위고", "테오", "나탄", "톰", "엔조", "마티스", "클레망", "바티스트", "폴",
        "앙투안", "쥘", "로맹", "쥘리앙", "막심", "알렉상드르", "플로리앙", "니콜라", "세바스티앙", "케뱅",
        "아드리앙", "티보", "뱅상", "다미앙", "레오", "라파엘"
      ],
      last: [
        "마르탱", "베르나르", "뒤부아", "로베르", "리샤르", "프티", "뒤랑", "르루아", "모로", "시몽",
        "로랑", "르페브르", "미셸", "가르시아", "다비드", "베르트랑", "루", "뱅상", "푸르니에", "지라르",
        "보네", "뒤퐁", "랑베르", "퐁텐", "루소", "블랑"
      ]
    },
    {
      code: "CN", name: "중국", flag: "🇨🇳", weight: 3.0, color: "#dc2626", order: "FL",
      dna: { archBoost: ["COMPACT_BOMBER", "BLUE_COLLAR"], statBias: { POW: 2, CRD: 1 } },
      first: [
        "웨이", "하오", "밍", "제", "준", "양", "치앙", "레이", "빈", "위",
        "펑", "타오", "카이", "보", "룽", "천", "신", "위안", "하오란", "쯔하오",
        "위항", "민제", "쯔위", "젠위", "진보", "샹"
      ],
      last: [
        "왕", "리", "장", "류", "천", "양", "자오", "황", "저우", "우",
        "쉬", "쑨", "후", "주", "가오", "린", "허", "궈", "마", "뤄",
        "량", "송", "정", "셰", "한", "탕"
      ]
    },
    {
      code: "CA", name: "캐나다", flag: "🇨🇦", weight: 3.0, color: "#b91c1c", order: "FL",
      dna: { archBoost: ["HEX_ATHLETE", "BLUE_COLLAR"], statBias: { WR: 1, CRD: 2 } },
      first: [
        "리암", "노아", "올리버", "윌리엄", "벤자민", "루카스", "시어도어", "헨리", "제임스", "잭슨",
        "로건", "메이슨", "에이든", "엘리자", "다니엘", "카터", "오웬", "와이어트", "그레이슨", "코너",
        "마크", "펠릭스", "에밀", "올리비에", "가브리엘", "토마"
      ],
      last: [
        "트랑블레", "가뇽", "루아", "코테", "부샤르", "고티에", "모랭", "라부아", "포르탱", "펠티에",
        "맥도널드", "캠벨", "스튜어트", "맥킨지", "맥레오드", "로스", "프레이저", "그랜트", "로버트슨", "영",
        "벨", "리드", "밀러", "스미스", "브라운", "윌슨"
      ]
    },
    {
      code: "IE", name: "아일랜드", flag: "🇮🇪", weight: 2.5, color: "#15803d", order: "FL",
      dna: { archBoost: ["SNIPER_SOUTHPAW", "WILD_CHAOS"], statBias: { STR: 2, POW: 1 } },
      first: [
        "킬리안", "오이신", "핀", "로난", "셰인", "디클란", "에이먼", "니알", "파드리그", "브렌단",
        "콜럼", "키어런", "대러", "피온", "카할", "루아리", "세아무스", "타드", "이언", "가렛",
        "로리", "토마스", "오웬", "데니스", "코름", "앤드류"
      ],
      last: [
        "오설리번", "오브라이언", "오닐", "오하라", "오도넬", "오레이리", "오코넬", "맥그래스", "맥마흔", "맥나마라",
        "맥도너", "갤러거", "케네디", "퀸", "버크", "콜린스", "플린", "하티", "힐리", "카바나",
        "린치", "말로니", "놀란", "레이", "로슈", "시핸"
      ]
    },
    {
      code: "PL", name: "폴란드", flag: "🇵🇱", weight: 2.5, color: "#dc2626", order: "FL",
      dna: { archBoost: ["STONE_KICKBOXER", "BLUE_COLLAR"], statBias: { POW: 2, CHN: 1 } },
      first: [
        "야쿠브", "카츠페르", "필리프", "시몬", "미하우", "아담", "바르토시", "마테우시", "피오트르", "다비드",
        "마르친", "토마시", "우카시", "카밀", "파베우", "라파우", "그제고시", "야체크", "비톨트", "올라프",
        "보이치에흐", "에밀", "마렉", "크시슈토프", "유리안", "안제이"
      ],
      last: [
        "노박", "코발스키", "비시니에프스키", "부이치크", "코발치크", "카민스키", "레반도프스키", "지엘린스키", "시만스키", "보지니아크",
        "돔브로프스키", "코즐로프스키", "얀코프스키", "마주르", "크비아트코프스키", "크라브치크", "피오트로프스키", "그라보프스키", "자욘츠", "크롤",
        "비에초레크", "브로벨", "아담치크", "노바코프스키", "스테피엔", "두다"
      ]
    },
    {
      code: "NZ", name: "뉴질랜드", flag: "🇳🇿", weight: 2.5, color: "#111827", order: "FL",
      dna: { archBoost: ["LONG_RANGER", "HEX_ATHLETE"], statBias: { SPD: 2, STR: 1 } },
      first: [
        "니카우", "아리카", "마나", "타네", "카이", "로하", "와레", "리암", "올리버", "노아",
        "잭", "조지", "루카스", "헌터", "테오", "마타", "코디", "타일러", "샘", "베니",
        "플린", "하비", "로건", "리키", "데이먼", "조엘"
      ],
      last: [
        "라파타", "테파", "헤미", "와이타", "포티", "투히", "타마", "레이너", "카터", "베넷",
        "프레이저", "그랜트", "켈리", "마셜", "노리스", "오웬스", "리드", "소여", "테일러", "워커",
        "영", "브룩스", "쿠퍼", "데이비스", "에반스", "그린"
      ]
    },
    {
      code: "NG", name: "나이지리아", flag: "🇳🇬", weight: 2.0, color: "#16a34a", order: "FL",
      dna: { archBoost: ["EXPLOSIVE_FREAK", "HEX_ATHLETE"], statBias: { POW: 2, SPD: 2 } },
      first: [
        "치디", "오비나", "에메카", "우체", "이케나", "치네두", "오루와세운", "바바툰데", "아데바요", "올라미데",
        "세군", "툰지", "아킨", "케힌데", "타이워", "대밀롤라", "오라토쿤보", "노나", "토비", "주드",
        "고드윈", "샘슨", "에제", "온예카", "은남디", "치에메지에"
      ],
      last: [
        "오카포르", "아데예미", "발로군", "은와디케", "오비", "에제", "우조르", "아킨데", "올루세군", "아비올라",
        "바바지데", "이그웨", "오구치", "오모토쇼", "아데토군", "치코지", "오니에마", "아데도쿠", "은와추쿠", "오켈레",
        "아지보예", "다다", "파시나", "올라지데", "오세이", "우조마"
      ]
    },
    {
      code: "ZA", name: "남아공", flag: "🇿🇦", weight: 2.0, color: "#ca8a04", order: "FL",
      dna: { archBoost: ["BARREL_BRAWLER", "HEX_ATHLETE"], statBias: { POW: 2, CHN: 1 } },
      first: [
        "피에르", "요한", "헨드릭", "비렘", "얀", "디르크", "크리스티안", "스테판", "프랑수아", "마리우스",
        "시포", "타보", "카가소", "음폰", "루바발로", "레보", "은두미소", "봉가니", "시에보", "테보",
        "다리오", "코부스", "리안", "루이", "네일", "루벤"
      ],
      last: [
        "반데르메르베", "보타", "프레토리우스", "벤터", "스테인", "프리즐", "코체", "데빌리어스", "반지엘", "네르",
        "주버트", "스완포엘", "들라미니", "음벨레", "은콜로", "쿠말로", "시톨레", "즐루", "은코시", "모코에나",
        "말라", "엔고보", "피터스", "스미트", "비세르", "마이부르흐"
      ]
    },
    {
      code: "KZ", name: "카자흐스탄", flag: "🇰🇿", weight: 1.5, color: "#0284c7", order: "FL",
      dna: { archBoost: ["STONE_KICKBOXER", "BLUE_COLLAR"], statBias: { CHN: 2, STR: 1 } },
      first: [
        "누르술탄", "알리한", "아이도스", "다미르", "예르볼", "바우이르잔", "다우렌", "아르만", "베크자트", "디다르",
        "예르메크", "자나트", "카이랏", "마디", "누르란", "올자스", "루스템", "사비르", "탈가트", "티무르",
        "아스카르", "에르킨", "세릭", "아자마트", "누르베크"
      ],
      last: [
        "누르마간베토프", "아흐메토프", "사티발디예프", "오마로프", "이브라예프", "카심베코프", "세릭바예프", "주마베코프", "타시모프", "예르갈리예프",
        "아비셰프", "볼라토프", "가비덴", "다우레노프", "이슬라모프", "칼리예프", "마메토프", "누랄리예프", "오스파노프", "라히모프",
        "사파로프", "툴레게노프", "우라조프", "자키포프", "베이세노프"
      ]
    },
    {
      code: "PT", name: "포르투갈", flag: "🇵🇹", weight: 1.5, color: "#047857", order: "FL",
      dna: { archBoost: ["VOLUME_STRIKER", "COMPACT_KICKER"], statBias: { SPD: 2, CRD: 1 } },
      first: [
        "아폰수", "베르나르두", "디니스", "두아르테", "곤살루", "기예르미", "구스타부", "엔리케", "주앙", "로렌수",
        "마르팀", "미겔", "누누", "페드루", "라파엘", "로드리구", "살바도르", "산티아고", "시망", "티아구",
        "토마스", "바스쿠", "디에구", "필리피", "리우"
      ],
      last: [
        "페레이라", "올리베이라", "코스타", "로드리게스", "마르틴스", "제주스", "소우자", "페르난데스", "곤살베스", "고메스",
        "로페스", "마르케스", "알메이다", "리베이루", "핀투", "카르발류", "테이셰이라", "모레이라", "코헤이아", "멘데스",
        "누네스", "소아레스", "비에이라", "몽테이루", "카르도주"
      ]
    },
    {
      code: "MN", name: "몽골", flag: "🇲🇳", weight: 1.0, color: "#7c3aed", order: "FL",
      dna: { archBoost: ["BARREL_BRAWLER", "BLUE_COLLAR"], statBias: { WR: 2, CHN: 2 } },
      first: [
        "바트", "바야르", "간볼드", "템울렌", "에르데네", "알탄", "몽흐", "엔흐", "투브신", "나란",
        "사란", "오윤", "둘군", "비리그", "체베그", "감바타르", "바트볼드", "간투르", "오치르", "수흐바트",
        "체렌", "자야", "솔롱고", "간조릭", "테무진"
      ],
      last: [
        "도르지", "바야르사이한", "에르데네바트", "간바트", "몽흐바트", "엔흐타이번", "바트후야그", "투브신바야르", "알탄후야그", "나란바타르",
        "사란바트", "오윤바트", "둘군바트", "비리그바트", "체베그미드", "감바트", "바트조릭", "간투르", "오치르바트", "수흐바타르",
        "체렌도르지", "자야바트", "간에르데네", "바트오치르", "몽흐에르데네"
      ]
    }
  ];

  const COUNTRY_MAP = {};
  COUNTRIES.forEach(c => { COUNTRY_MAP[c.code] = c; });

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

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function randInt(rng, min, max) { return Math.floor(rng() * (max - min + 1)) + min; }
  function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }
  function round2(n) { return Math.round(n * 100) / 100; }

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

  function pickWeightedCountry(rng, pool) {
    const arr = Array.isArray(pool) && pool.length > 0 ? pool : COUNTRIES;
    let total = 0;
    for (let i = 0; i < arr.length; i++) total += Number(arr[i].weight) || 1;
    let r = rng() * total;
    for (let i = 0; i < arr.length; i++) {
      r -= Number(arr[i].weight) || 1;
      if (r <= 0) return arr[i];
    }
    return arr[arr.length - 1];
  }

  function generateGlobalName(rng, preferredCode = null) {
    const c = (preferredCode && COUNTRY_MAP[preferredCode]) ? COUNTRY_MAP[preferredCode] : pickWeightedCountry(rng, COUNTRIES);
    const fn = pick(rng, c.first);
    let ln = pick(rng, c.last);
    let name;
    if (c.code === "KR" || c.noSpace) {
      name = fn + ln;
    } else if (c.hyphenLast && rng() < 0.16) {
      let ln2 = pick(rng, c.last);
      if (ln2 === ln) ln2 = c.last[(c.last.indexOf(ln) + 1) % c.last.length];
      name = `${fn} ${ln}-${ln2}`;
    } else if (c.middleInitials && rng() < 0.18) {
      const mi = pick(rng, c.middleInitials);
      name = `${fn} ${mi} ${ln}`;
    } else if (c.patronymics && rng() < 0.10) {
      const pat = pick(rng, c.patronymics);
      name = `${fn} ${pat} ${ln}`;
    } else if (c.order === "LF") {
      name = ln + " " + fn;
    } else {
      name = fn + " " + ln;
    }
    return { name, countryCode: c.code, nationality: c.name, flag: c.flag, countryColor: c.color };
  }

  // v116: 링네임/별명 생성기 (80+ 조합: 국적·아키타입·성격·전장 연동)
  const NICK_PREFIX_BY_COUNTRY = {
    US: ["아메리칸", "자유투사", "철갑", "빅타임"],
    BR: ["상파울루", "아마존", "삼바", "파벨라"],
    RU: ["시베리안", "코카서스", "설원", "철의"],
    KR: ["서울", "백호", "화랑", "조선"],
    GB: ["런던", "로열", "불독", "브리티시"],
    MX: ["아즈텍", "마타도르", "멕시칸", "솔라"],
    AU: ["오지", "아웃백", "남십자", "딩고"],
    GE: ["트빌리시", "카프카스", "바위산", "고지대"],
    JP: ["도쿄", "사무라이", "시노비", "붉은"],
    FR: ["파리지앵", "트라이컬러", "리옹", "펜싱"],
    CN: ["청룡", "철권", "화산", "북방"],
    CA: ["노스랜드", "메이플", "툰드라", "그리즐리"],
    IE: ["더블린", "켈틱", "에메랄드", "클로버"],
    PL: ["바르샤바", "후사르", "백독수리", "폴리시"],
    NZ: ["아오테아로아", "마오리", "키위", "서던"],
    NG: ["라고스", "블랙팬서", "나이자", "썬더"],
    ZA: ["케이프타운", "스프링복", "사바나", "다이아몬드"],
    KZ: ["스텝", "알마티", "늑대", "카자흐"],
    PT: ["리스본", "항해사", "루시타노", "이베리아"],
    MN: ["초원", "칭기즈", "울란바토르", "황금"]
  };
  const NICK_CORE_BY_ARCH = {
    HEX_ATHLETE: ["육각형", "올라운드", "교과서", "마스터"],
    BLUE_COLLAR: ["머슴", "불도저", "탱크", "철벽"],
    STONE_KICKBOXER: ["돌주먹", "파괴신", "스톤", "하이킥"],
    LANKY_ZOMBIE: ["좀비", "무한엔진", "아이언", "끈질긴"],
    WILD_CHAOS: ["광견", "와일드카드", "카오스", "폭주기관차"],
    EXPLOSIVE_FREAK: ["다이너마이트", "화약고", "괴물", "번개"],
    WRESTLE_PRESSURE: ["그라인더", "아나콘다", "중력", "락다운"],
    BACKPACK_SPECIALIST: ["백팩", "타란툴라", "서브미션킹", "올가미"],
    SNIPER_SOUTHPAW: ["스나이퍼", "저격수", "왼손잡이", "면도날"],
    VOLUME_STRIKER: ["기관총", "폭풍연타", "메트로놈", "쇼크웨이브"],
    COMPACT_KICKER: ["로켓킥", "레그헌터", "도끼발", "채찍"],
    COMPACT_BOMBER: ["핵주먹", "다이너모", "바주카", "해머"],
    LONG_RANGER: ["긴팔", "창기사", "타워", "스피어"],
    APE_TANK: ["고릴라", "중전차", "장갑차", "크러셔"],
    BARREL_BRAWLER: ["황소", "드럼통", "난타왕", "슬러거"]
  };
  const NICK_SUFFIX_BY_PERS = {
    COLD_BLOOD: ["아이시맨", "사일런트", "콜드", "분석가"],
    RESPECTFUL: ["젠틀맨", "기사", "명인", "장인"],
    DIRTY_VETERAN: ["독침의", "비열한", "더티", "노회한", "반칙왕", "어둠의"],
      SHOWMAN: ["쇼타임", "슈퍼스타", "엔터테이너", "매직"],
    TRASH_TALKER: ["악동", "트러블메이커", "독설가", "마피아"],
    PASSIONATE: ["불꽃", "야수", "투사", "전사"]
  };
  function generateNicknameV116(fighter, rng = Math.random) {
    const cc = fighter.countryCode || "KR";
    const arch = fighter.archetypeCode || "HEX_ATHLETE";
    const pers = fighter.personality || "COLD_BLOOD";
    const pList = NICK_PREFIX_BY_COUNTRY[cc] || NICK_PREFIX_BY_COUNTRY.KR;
    const cList = NICK_CORE_BY_ARCH[arch] || ["파이터", "에이스", "스트라이커", "그래플러"];
    const sList = NICK_SUFFIX_BY_PERS[pers] || NICK_SUFFIX_BY_PERS.COLD_BLOOD;
    const roll = rng();
    if (roll < 0.45) return `${pick(rng, pList)} ${pick(rng, cList)}`;
    if (roll < 0.80) return `${pick(rng, cList)} ${pick(rng, sList)}`;
    return `${pick(rng, pList)} ${pick(rng, sList)}`;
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
      weeklyPullWeekKey: getKstSeasonWeekKey(),
      bonusFreePulls: 0,
      bonusV188FreePull10Applied: false,
      pityBlack: 0,
      pityMaincard: 0,
      totalPulls: 0,
      trainingManualExp: 0,
      roster: { LIGHT: [], HEAVY: [] },
      bench: [],
      pendingTray: [],
      hallOfFame: [],
      retiredHistory: [],
      claimedRewards: {},
      legendBlackClaimedCount: 0
    };
  }

  function getKstSeasonWeekKey(dateInput = new Date()) {
    const ms = (dateInput instanceof Date) ? dateInput.getTime() : Number(dateInput) || Date.now();
    const KST_OFFSET = 9 * 60 * 60 * 1000;
    const anchorMs = Date.UTC(2026, 11, 28, 0, 0, 0) - KST_OFFSET; // 2026-12-28(월) 00:00 KST = 시즌 1 · 1주차
    const weekMs = 7 * 24 * 60 * 60 * 1000;
    if (ms < anchorMs) return "2026-12-28_S1W01";
    const idx = Math.floor((ms - anchorMs) / weekMs);
    const weekNum = idx + 1;
    return `S1W${String(weekNum).padStart(2, "0")}`;
  }

  function ensureAccountV95Fields(account) {
    if (!account) return account;
    if (typeof account.weeklyPullUsed !== "number" || Number.isNaN(account.weeklyPullUsed) || account.weeklyPullUsed < 0) {
      account.weeklyPullUsed = 0;
    }
    if (typeof account.bonusFreePulls !== "number" || Number.isNaN(account.bonusFreePulls) || account.bonusFreePulls < 0) {
      account.bonusFreePulls = 0;
    }
    if (typeof account.bonusV188FreePull10Applied !== "boolean") {
      account.bonusV188FreePull10Applied = false;
    }
    if (!account.weeklyPullWeekKey) {
      account.weeklyPullWeekKey = getKstSeasonWeekKey();
    }
    if (!Array.isArray(account.hallOfFame)) account.hallOfFame = [];
    if (!Array.isArray(account.retiredHistory)) account.retiredHistory = [];
    if (!account.claimedRewards) account.claimedRewards = {};
    if (typeof account.legendBlackClaimedCount !== "number" || Number.isNaN(account.legendBlackClaimedCount) || account.legendBlackClaimedCount < 0) account.legendBlackClaimedCount = 0;
    if (!account.roster) account.roster = { LIGHT: [], HEAVY: [] };
    if (!Array.isArray(account.roster.LIGHT)) account.roster.LIGHT = [];
    if (!Array.isArray(account.roster.HEAVY)) account.roster.HEAVY = [];
    if (!Array.isArray(account.bench)) account.bench = [];
    if (!Array.isArray(account.pendingTray)) account.pendingTray = [];
    account.roster.LIGHT.forEach(ensureFighterV95Fields);
    account.roster.HEAVY.forEach(ensureFighterV95Fields);
    account.bench.forEach(ensureFighterV95Fields);
    account.pendingTray.forEach(ensureFighterV95Fields);
    account.hallOfFame.forEach(ensureFighterV95Fields);
    return account;
  }


  // ==========================================================================
  // v102: 파이터 성향(성격) 태그 & 누적 커리어 스탯 초기화
  // ==========================================================================
  const PERSONALITY_TAGS = {
    TRASH_TALKER:  { code: "TRASH_TALKER",  name: "트래쉬토커",  badgeCls: "trash",   desc: "도발·심리전·노가드 제스처에 능한 악동 스타일", trashW: 0.56, respectW: 0.14, cornerW: 0.30, mntBonus: 0, spawnWeight: 0.19 },
    RESPECTFUL:    { code: "RESPECTFUL",    name: "리스펙트형",  badgeCls: "respect", desc: "글러브 터치와 상대 존중을 중시하는 스포츠맨", trashW: 0.10, respectW: 0.62, cornerW: 0.28, mntBonus: 0, spawnWeight: 0.18 },
    COLD_BLOOD:    { code: "COLD_BLOOD",    name: "냉혈 승부사", badgeCls: "cold",    desc: "감정 흔들림 없이 코너 전술을 수행하는 냉철한 타입", trashW: 0.20, respectW: 0.28, cornerW: 0.52, mntBonus: 0, spawnWeight: 0.19 },
    PASSIONATE:    { code: "PASSIONATE",    name: "열혈 파이터", badgeCls: "passion", desc: "관장·코치와의 교감과 투지로 관중을 깨우는 타입", trashW: 0.26, respectW: 0.26, cornerW: 0.48, mntBonus: 0, spawnWeight: 0.18 },
    SHOWMAN:       { code: "SHOWMAN",       name: "쇼맨",        badgeCls: "showman", desc: "화려한 퍼포먼스와 관중 호응을 즐기는 스타 기질", trashW: 0.46, respectW: 0.22, cornerW: 0.32, mntBonus: 0, spawnWeight: 0.17 },
    DIRTY_VETERAN: { code: "DIRTY_VETERAN", name: "반칙형 / 더티 베테랑", badgeCls: "dirty", desc: "교묘한 반칙·심리전과 노련함으로 상대 리듬을 끊는 베테랑", trashW: 0.48, respectW: 0.08, cornerW: 0.44, mntBonus: 1, spawnWeight: 0.09 }
  };
  const PERSONALITY_CODES = Object.keys(PERSONALITY_TAGS);
  const FOCUS_CAMPS = ["STRIKE", "WRESTLE", "BJJ", "PHYSICAL", "MENTAL"];
  const FOUL_TENDENCIES = ["CLEAN", "OPPORTUNISTIC", "DIRTY"];
  const GRIEVANCE_LEVELS = ["HIGH", "MID", "LOW"];

  function pickPersonalityV117(rng = Math.random) {
    const total = PERSONALITY_CODES.reduce((acc, k) => acc + (PERSONALITY_TAGS[k].spawnWeight || 0.15), 0);
    let roll = rng() * total;
    for (const k of PERSONALITY_CODES) {
      roll -= (PERSONALITY_TAGS[k].spawnWeight || 0.15);
      if (roll <= 0) return k;
    }
    return "COLD_BLOOD";
  }

  function makeDetRngV117(seedStr) {
    let h = hashFighterSeedV102(seedStr);
    return () => {
      h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
      return h / 4294967296;
    };
  }

  function computeFoulProfileV117(fighter) {
    const pCode = (fighter && fighter.personality) || "COLD_BLOOD";
    const traits = Array.isArray(fighter && fighter.traits) ? fighter.traits : [];
    const hasDirtyTrait = traits.includes("T_F07");
    const rng = makeDetRngV117(`v117foul|${(fighter && fighter.id) || ""}|${(fighter && fighter.name) || ""}|${pCode}`);
    const rTend = rng();
    let foulTendency = "CLEAN";
    if (pCode === "DIRTY_VETERAN") {
      foulTendency = rTend < 0.72 ? "DIRTY" : (rTend < 0.94 ? "OPPORTUNISTIC" : "CLEAN");
    } else if (pCode === "TRASH_TALKER" || hasDirtyTrait) {
      foulTendency = rTend < 0.13 ? "DIRTY" : (rTend < 0.43 ? "OPPORTUNISTIC" : "CLEAN");
    } else {
      foulTendency = rTend < 0.006 ? "DIRTY" : (rTend < 0.085 ? "OPPORTUNISTIC" : "CLEAN");
    }
    const rGr = rng();
    let grievanceLevel = "MID";
    if (foulTendency === "DIRTY") {
      grievanceLevel = rGr < 0.48 ? "HIGH" : (rGr < 0.84 ? "MID" : "LOW");
    } else if (pCode === "PASSIONATE" || pCode === "RESPECTFUL") {
      grievanceLevel = rGr < 0.30 ? "LOW" : (rGr < 0.70 ? "MID" : "HIGH");
    } else {
      grievanceLevel = rGr < 0.25 ? "HIGH" : (rGr < 0.72 ? "MID" : "LOW");
    }
    return { foulTendency, grievanceLevel };
  }

  function assignDefaultFocusCampV117(fighter) {
    const arch = String((fighter && (fighter.archetypeCode || fighter.archetype)) || "").toUpperCase();
    if (arch.includes("WRESTL") || arch.includes("GRAPPL_TD")) return "WRESTLE";
    if (arch.includes("BJJ") || arch.includes("SUB") || arch.includes("JIU")) return "BJJ";
    if (arch.includes("STRIK") || arch.includes("BOX") || arch.includes("KICK") || arch.includes("SNIPER")) return "STRIKE";
    if (arch.includes("MENTAL") || arch.includes("IQ") || arch.includes("VETERAN")) return "MENTAL";
    const s = (fighter && fighter.stats) || {};
    const pairs = [
      ["STRIKE", (s.STR || 50) + (s.SPD || 50)],
      ["WRESTLE", (s.WR || 50) * 2],
      ["BJJ", (s.BJJ || 50) * 2],
      ["PHYSICAL", (s.CRD || 50) + (s.POW || 50)],
      ["MENTAL", (s.MNT || 50) + (s.CHN || 50)]
    ];
    pairs.sort((a, b) => b[1] - a[1]);
    return pairs[0] ? pairs[0][0] : "STRIKE";
  }

  function getPersonalityMeta(code) {
    return PERSONALITY_TAGS[code] || PERSONALITY_TAGS.COLD_BLOOD;
  }

  function createEmptyCareerStatsV102() {
    return {
      fights: 0, wins: 0, losses: 0, draws: 0,
      koWins: 0, subWins: 0, decWins: 0,
      sigLanded: 0, sigAtt: 0,
      totalLanded: 0, totalAtt: 0,
      head: 0, body: 0, leg: 0,
      tdLanded: 0, tdAtt: 0,
      ctrlSec: 0, subAtt: 0, kd: 0,
      trashCount: 0, respectCount: 0, cornerCount: 0,
      ttResist: 0, ttShaken: 0,
      recent: [],
      processedMatchIds: []
    };
  }

  function hashFighterSeedV102(str) {
    let h = 2166136261;
    const s = String(str || "default");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createEmptyModeRecordV113() {
    return {
      wins: 0, losses: 0, draws: 0,
      koWins: 0, subWins: 0, decWins: 0,
      finishes: 0, streak: 0,
      recent: [], processedMatchIds: []
    };
  }

  function ensureFighterModeRecords(fighter) {
    if (!fighter || typeof fighter !== "object") return fighter;
    const isFresh = !fighter.modeRecords || typeof fighter.modeRecords !== "object";
    if (isFresh) fighter.modeRecords = {};
    ["bbLive", "bbSparring", "casualAi"].forEach((key) => {
      const def = createEmptyModeRecordV113();
      if (!fighter.modeRecords[key] || typeof fighter.modeRecords[key] !== "object") {
        fighter.modeRecords[key] = def;
      } else {
        Object.keys(def).forEach((rk) => {
          if (Array.isArray(def[rk])) {
            if (!Array.isArray(fighter.modeRecords[key][rk])) fighter.modeRecords[key][rk] = [];
          } else if (typeof fighter.modeRecords[key][rk] !== "number" || !Number.isFinite(fighter.modeRecords[key][rk])) {
            fighter.modeRecords[key][rk] = 0;
          }
        });
      }
    });
    // v112 기존 전적 비파괴 승계 (modeRecords가 처음 생성될 때만 bbLive로 복사)
    if (isFresh) {
      const prevWins = Number(fighter.wins) || 0;
      const prevLosses = Number(fighter.losses) || 0;
      const prevDraws = Number(fighter.draws) || 0;
      const cs = fighter.careerStats || {};
      if (prevWins > 0 || prevLosses > 0 || prevDraws > 0) {
        fighter.modeRecords.bbLive.wins = prevWins;
        fighter.modeRecords.bbLive.losses = prevLosses;
        fighter.modeRecords.bbLive.draws = prevDraws;
        fighter.modeRecords.bbLive.koWins = Number(cs.koWins) || 0;
        fighter.modeRecords.bbLive.subWins = Number(cs.subWins) || 0;
        fighter.modeRecords.bbLive.decWins = Number(cs.decWins) || 0;
        fighter.modeRecords.bbLive.finishes = Number(fighter.finishes) || (Number(cs.koWins) || 0) + (Number(cs.subWins) || 0);
        fighter.modeRecords.bbLive.streak = Number(fighter.winStreak) || 0;
      }
    }
    return fighter;
  }

  function ensureFighterV102Fields(fighter) {
    if (!fighter) return fighter;
    if (!fighter.personality || !PERSONALITY_TAGS[fighter.personality]) {
      const h = hashFighterSeedV102(`${fighter.id || ""}|${fighter.name || ""}|${fighter.archetypeCode || ""}`);
      const code = PERSONALITY_CODES[h % PERSONALITY_CODES.length];
      fighter.personality = code;
    }
    fighter.personalityLabel = PERSONALITY_TAGS[fighter.personality].name;
    if (!fighter.careerStats || typeof fighter.careerStats !== "object") {
      fighter.careerStats = createEmptyCareerStatsV102();
    } else {
      const def = createEmptyCareerStatsV102();
      for (const k of Object.keys(def)) {
        if (Array.isArray(def[k])) {
          if (!Array.isArray(fighter.careerStats[k])) fighter.careerStats[k] = [];
        } else if (typeof fighter.careerStats[k] !== "number" || !Number.isFinite(fighter.careerStats[k])) {
          fighter.careerStats[k] = 0;
        }
      }
    }
    ensureFighterModeRecords(fighter);
    return ensureFighterV103Fields(fighter);
  }

  // v103: 신규 세부 능력치 10종 (스타일·성향·스탠스·등급 반영 자동 부여 + 소수점 누적 성장 지원)
  const EXTENDED_STAT_KEYS = [
    "TDD", "SUB_DEF", "SUB_OFF",
    "PWR", "R_HAND", "L_HAND", "R_KICK", "L_KICK",
    "VISION", "UNORTHODOX", "MENTAL"
  ];
  const EXTENDED_STAT_META = {
    TDD:        { label: "테이크다운 방어", short: "TDD", cat: "DEF" },
    SUB_DEF:    { label: "서브미션 방어",   short: "SDEF", cat: "DEF" },
    SUB_OFF:    { label: "서브미션 공격",   short: "SOFF", cat: "GRP" },
    PWR:        { label: "타격 파워 종합",  short: "PWR", cat: "PWR" },
    R_HAND:     { label: "오른손 파워",     short: "R-HND", cat: "PWR" },
    L_HAND:     { label: "왼손 파워",       short: "L-HND", cat: "PWR" },
    R_KICK:     { label: "오른 킥 파워",    short: "R-KCK", cat: "PWR" },
    L_KICK:     { label: "왼 킥 파워",      short: "L-KCK", cat: "PWR" },
    VISION:     { label: "동체 시력",       short: "VIS", cat: "TEC" },
    UNORTHODOX: { label: "변칙 기술 관심도", short: "UNX", cat: "TEC" },
    MENTAL:     { label: "멘탈",             short: "MNT", cat: "TEC" }
  };


  // v109: 파이터 멘탈(MENTAL) 산출 & 트래쉬토크 반응 등급
  function getMentalLabelV109(val) {
    const v = Number(val);
    if (Number.isFinite(v) && v >= 80) return { code: "CLUTCH", label: "강철 심장(CLUTCH)", cls: "steel" };
    if (Number.isFinite(v) && v >= 65) return { code: "COMPOSED", label: "냉철함(COMPOSED)", cls: "composed" };
    if (Number.isFinite(v) && v >= 48) return { code: "STEADY", label: "평정심(STEADY)", cls: "normal" };
    return { code: "VOLATILE", label: "다혈질·기복형(VOLATILE)", cls: "hothead" };
  }

  const MNT_GRADE_RANGE_V116 = {
    STREET: [32, 48],
    LOCAL: [38, 56],
    UNDERCARD: [46, 66],
    MAINCARD: [56, 76],
    TITLE: [66, 86],
    BLACK: [76, 96]
  };
  function computeMentalV116(fighter, rng = null) {
    if (!fighter) return 55;
    const grade = String(fighter.effectiveGrade || fighter.grade || "LOCAL").toUpperCase();
    const range = MNT_GRADE_RANGE_V116[grade] || MNT_GRADE_RANGE_V116.LOCAL;
    const span = range[1] - range[0] + 1;
    let base;
    if (typeof rng === "function") {
      base = range[0] + Math.floor(rng() * span);
    } else {
      const hSeed = hashFighterSeedV102(`v116m|${fighter.id || ""}|${fighter.name || ""}|${grade}`);
      base = range[0] + (hSeed % span);
    }
    if (grade === "MAINCARD" && fighter.potentialTag === "BLACK_POTENTIAL") {
      base += typeof rng === "function" ? (6 + Math.floor(rng() * 5)) : (6 + (hashFighterSeedV102(`v116bp|${fighter.id || ""}`) % 5));
    }
    const pers = String(fighter.personality || "COLD_BLOOD").toUpperCase();
    const persBonusMap = {
      COLD_BLOOD: 10, RESPECTFUL: 5, SHOWMAN: 0, TRASH_TALKER: -2, PASSIONATE: -6
    };
    const pBonus = persBonusMap[pers] !== undefined ? persBonusMap[pers] : 0;
    const arch = String(fighter.archetypeCode || "").toUpperCase();
    const archBonusMap = {
      HEX_ATHLETE: 5, BLUE_COLLAR: 5, STONE_KICKBOXER: 4, LANKY_ZOMBIE: 6,
      WILD_CHAOS: -4, EXPLOSIVE_FREAK: -4
    };
    const aBonus = archBonusMap[arch] || 0;
    const traits = Array.isArray(fighter.traits) ? fighter.traits : [];
    let tBonus = 0;
    if (traits.includes("T_M08")) tBonus += 6;
    if (traits.includes("T_C10")) tBonus += 5;
    if (traits.includes("T_F03")) tBonus -= 10;
    if (traits.includes("T_F07")) tBonus -= 4;
    let mnt = Math.round(clamp(base + pBonus + aBonus + tBonus, 20, 99));
    if (fighter.blackPerk === "APEX_FIGHT_IQ" && mnt < 85) mnt = 85;
    return mnt;
  }
  function computeMentalV109(fighter) {
    return computeMentalV116(fighter, null);
  }

  function computeExtendedStatsV103(fighter) {
    const s = (fighter && fighter.stats) || {};
    const str = Number(s.STR) || 55;
    const spd = Number(s.SPD) || 55;
    const crd = Number(s.CRD) || 55;
    const bjj = Number(s.BJJ) || 55;
    const wr  = Number(s.WR)  || 55;
    const pow = Number(s.POW) || 55;
    const chn = Number(s.CHN) || 55;

    const arch = String((fighter && fighter.archetypeCode) || "STANDARD_ALLROUNDER").toUpperCase();
    const pers = String((fighter && fighter.personality) || "COLD_BLOOD").toUpperCase();
    const stance = String((fighter && fighter.body && fighter.body.stance) || "ORT").toUpperCase();
    const grade = String((fighter && (fighter.effectiveGrade || fighter.grade)) || "LOCAL").toUpperCase();
    const tier = String((fighter && fighter.tier) || "ROOKIE").toUpperCase();

    const hBase = hashFighterSeedV102(`v103ext|${(fighter && fighter.id) || ""}|${(fighter && fighter.name) || ""}|${arch}|${stance}`);
    const jitter = (idx, amp) => (((hBase >>> (idx % 20)) + idx * 31) % (amp * 2 + 1)) - amp;

    const gradeShift =
      grade === "LEGEND" ? 10 :
      grade === "BLACK" ? 8 :
      grade === "TITLE" ? 5 :
      grade === "MAINCARD" ? 2 :
      grade === "UNDERCARD" ? -1 : -3;
    const tierShift =
      tier === "CHAMP" || tier === "LEGEND" ? 5 :
      tier === "CONTENDER" || tier === "ELITE" ? 3 :
      tier === "PRO" || tier === "MAIN" ? 1 : 0;
    const baseShift = gradeShift + tierShift;

    const isWrestler = /TANK|WRESTL|GRAPPL|HEX|PRESSURE|APE/.test(arch);
    const isBjj = /SUB|BJJ|GRAPPL|DAGESTAN|BOA/.test(arch);
    const isStriker = /BOMBER|KICK|SNIPER|VOLUME|CHAOS|STRIK|BOX|MUAY/.test(arch);
    const isKicker = /KICK|MUAY|KARATE|TKD|STONE/.test(arch);
    const isFlashy = /CHAOS|WILD|KICK|SHOW|KARATE/.test(arch);
    const isSniper = /SNIPER|COUNTER|TECH|IQ/.test(arch);

    const ortBias = stance === "ORT" ? 5 : (stance === "SWI" ? 2 : -2);
    const souBias = stance === "SOU" ? 5 : (stance === "SWI" ? 2 : -2);

    const raw = {
      TDD:        wr * 0.62 + spd * 0.22 + chn * 0.16 + baseShift + (isWrestler ? 7 : isStriker ? 2 : 0) + jitter(1, 5),
      SUB_DEF:    bjj * 0.58 + wr * 0.26 + chn * 0.16 + baseShift + (isBjj ? 8 : isWrestler ? 4 : 0) + jitter(2, 5),
      SUB_OFF:    bjj * 0.76 + spd * 0.24 + baseShift + (isBjj ? 10 : isStriker ? -6 : 0) + jitter(3, 6),
      PWR:        pow * 0.74 + str * 0.26 + baseShift + (/BOMBER|EXPLOSIVE|KO|POWER/.test(arch) ? 7 : 0) + jitter(4, 4),
      R_HAND:     pow * 0.58 + str * 0.42 + baseShift + ortBias + (/BOMBER|BOX/.test(arch) ? 4 : 0) + jitter(5, 5),
      L_HAND:     pow * 0.58 + str * 0.42 + baseShift + souBias + (/SNIPER|BOX/.test(arch) ? 4 : 0) + jitter(6, 5),
      R_KICK:     pow * 0.46 + str * 0.30 + spd * 0.24 + baseShift + ortBias + (isKicker ? 8 : 0) + jitter(7, 5),
      L_KICK:     pow * 0.46 + str * 0.30 + spd * 0.24 + baseShift + souBias + (isKicker ? 8 : 0) + jitter(8, 5),
      VISION:     spd * 0.46 + crd * 0.30 + str * 0.24 + baseShift + (isSniper ? 8 : 0) + (pers === "COLD_BLOOD" || pers === "RESPECTFUL" ? 4 : 0) + jitter(9, 5),
      UNORTHODOX: spd * 0.42 + crd * 0.26 + str * 0.32 + (isFlashy ? 12 : -2) + (pers === "SHOWMAN" ? 16 : pers === "PASSIONATE" ? 5 : pers === "COLD_BLOOD" ? -10 : 0) + jitter(10, 7),
      MENTAL:     computeMentalV109(fighter)
    };
    const out = {};
    for (const k of EXTENDED_STAT_KEYS) {
      out[k] = clamp(Math.round(raw[k] * 10) / 10, 25, 99);
    }
    return out;
  }

  function ensureFighterV103Fields(fighter) {
    if (!fighter) return fighter;
    const computed = computeExtendedStatsV103(fighter);
    if (!fighter.extStats || typeof fighter.extStats !== "object") {
      fighter.extStats = computed;
    } else {
      for (const k of EXTENDED_STAT_KEYS) {
        const v = Number(fighter.extStats[k]);
        fighter.extStats[k] = Number.isFinite(v) ? clamp(Math.round(v * 10) / 10, 25, 99) : computed[k];
      }
    }
    if (!fighter.extStatsAccum || typeof fighter.extStatsAccum !== "object") {
      fighter.extStatsAccum = {};
    }
    for (const k of EXTENDED_STAT_KEYS) {
      const a = Number(fighter.extStatsAccum[k]);
      fighter.extStatsAccum[k] = Number.isFinite(a) ? a : 0;
    }
    // v116 비파괴 동기화: stats.MNT 단일 진실 공급원 (mental & extStats.MENTAL 자동 일치)
    if (!fighter.stats || typeof fighter.stats !== "object") fighter.stats = {};
    const existingStatsMnt = Number(fighter.stats.MNT);
    const existingMental = Number(fighter.mental);
    let mVal;
    if (Number.isFinite(existingStatsMnt)) {
      mVal = clamp(Math.round(existingStatsMnt), 20, 99);
    } else if (Number.isFinite(existingMental)) {
      mVal = clamp(Math.round(existingMental), 20, 99);
    } else if (Number.isFinite(Number(fighter.extStats.MENTAL))) {
      mVal = clamp(Math.round(Number(fighter.extStats.MENTAL)), 20, 99);
    } else {
      mVal = computeMentalV116(fighter, null);
    }
    if (fighter.blackPerk === "APEX_FIGHT_IQ" && mVal < 85) mVal = 85;
    fighter.stats.MNT = mVal;
    fighter.mental = mVal;
    fighter.extStats.MENTAL = mVal;
    ensureFighterAppearanceV112(fighter);
    return fighter;
  }

  // v112: 시드 기반 체형(physique) & 외형(appearance) 메타데이터 (비파괴 보충)
  const V112_FACE_SHAPES = ["OVAL", "SQUARE", "DIAMOND", "ROUND", "HEART", "OBLONG", "TRIANGLE", "CHISELED"];
  const V112_EYE_STYLES = ["SHARP", "ALMOND", "DEEP_SET", "ROUND", "NARROW", "FIERCE", "CALM", "WIDE"];
  const V112_BROW_STYLES = ["THICK", "STRAIGHT", "ARCHED", "FURROWED", "SLANTED", "SCARRED"];
  const V112_NOSE_STYLES = ["STRAIGHT", "BROAD", "CROOKED", "BUTTON", "ROMAN"];
  const V112_HAIR_STYLES = [
    "BUZZ", "BALD", "CREW", "FADE_LOW", "FADE_HIGH", "UNDERCUT", "SLICK_BACK", "POMPADOUR",
    "QUIFF", "CURLY_SHORT", "AFRO", "CORNROWS", "DREADS", "BRAIDS", "MOHAWK", "MULLET",
    "TOP_KNOT", "MAN_BUN", "SHAGGY", "SIDE_PART", "SPIKY", "CAESAR", "TAPER", "LONG_FLOW",
    "PONYTAIL", "BOX_CUT", "PAPAKHA", "TWOBLOCK", "EMO_FRINGE", "WAVY_LONG", "NEON_CURLS",
    "ANTENNA_TOPKNOT", "SAMURAI_BUN"
  ];
  const V112_BEARD_STYLES = [
    "NONE", "STUBBLE", "FULL_TRIM", "FULL_BUSHY", "DAGESTAN_CHINSTRAP", "GOATEE",
    "VAN_DYKE", "MUSTACHE", "HANDLEBAR", "SIDEBURNS", "SOUL_PATCH", "BEARD_NO_MUSTACHE"
  ];
  const V112_SCAR_TYPES = ["NONE", "BROW_CUT", "CHEEK_LINE", "NOSE_BRIDGE", "JAW_MARK"];
  const V112_TATTOO_TYPES = ["NONE", "TRIBAL_ARM", "SLEEVE", "CHEST_CREST", "RIB_SCRIPT", "BACK_PIECE"];
  const V112_ACCESSORIES = ["NONE", "NOSE_BAND", "HEADBAND", "ANKLE_WRAP", "MOUTHGUARD_FLASH"];
  const V112_SHORTS_STYLES = [
    "UFC_BLACK", "COUNTRY_FLAG", "CHAMP_GOLD", "FIRE_RED", "ICE_BLUE", "VENOM_GREEN", "CAMO_DESERT", "RETRO_STRIPE"
  ];
  const V112_FRAME_WIDTHS = ["SLIM", "LEAN", "ATHLETIC", "BROAD", "TANK", "BARREL"];

  function ensureFighterAppearanceV112(fighter) {
    if (!fighter) return fighter;
    const seedStr = `${fighter.id || ""}|${fighter.name || ""}|${fighter.countryCode || ""}|${fighter.archetypeCode || ""}|v112`;
    const seedNum = (typeof hashFighterSeedV102 === "function") ? hashFighterSeedV102(seedStr) : 1122026;
    const rng = createRng(seedNum);

    const wc = WEIGHT_BASE[fighter.weightClass] ? fighter.weightClass : "LIGHT";
    const baseBody = WEIGHT_BASE[wc];
    const body = fighter.body && typeof fighter.body === "object" ? fighter.body : {};
    const arch = String(fighter.archetypeCode || "");
    const cMeta = COUNTRY_MAP[fighter.countryCode] || null;

    // Archetype-linked frame & proportion defaults
    let framePool = ["LEAN", "ATHLETIC", "BROAD"];
    let torsoRange = [0.95, 1.06], legRange = [0.95, 1.06], armRange = [0.95, 1.06];
    let limbRange = [0.92, 1.08], neckRange = [0.94, 1.08];
    if (/TOWER|LANKY|SNIPER/.test(arch)) {
      framePool = ["SLIM", "LEAN"];
      torsoRange = [0.88, 1.00]; legRange = [1.04, 1.16]; armRange = [1.05, 1.16];
      limbRange = [0.82, 0.96]; neckRange = [0.85, 0.98];
    } else if (/TANK|BARREL|BOMBER|EXPLOSIVE/.test(arch)) {
      framePool = ["BROAD", "TANK", "BARREL"];
      torsoRange = [1.04, 1.16]; legRange = [0.86, 0.98]; armRange = [0.92, 1.06];
      limbRange = [1.08, 1.24]; neckRange = [1.10, 1.25];
    } else if (/PRIMAL|CARDIO|BLUE_COLLAR/.test(arch)) {
      framePool = ["ATHLETIC", "BROAD", "TANK"];
      torsoRange = [1.00, 1.12]; legRange = [0.92, 1.04]; armRange = [0.96, 1.08];
      limbRange = [1.00, 1.18]; neckRange = [1.04, 1.20];
    } else if (/FLASH|NEO|COMPACT_KICKER/.test(arch)) {
      framePool = ["SLIM", "LEAN", "ATHLETIC"];
      torsoRange = [0.90, 1.02]; legRange = [0.98, 1.12]; armRange = [0.92, 1.04];
      limbRange = [0.86, 1.02]; neckRange = [0.90, 1.04];
    }

    const randF = (a, b) => Math.round((a + rng() * (b - a)) * 100) / 100;
    const heightCm = Number.isFinite(Number(body.height)) ? Number(body.height) : baseBody.height;
    const legReachCm = Number.isFinite(Number(body.legReach)) ? Number(body.legReach) : baseBody.legReach;
    const armReachCm = Number.isFinite(Number(body.armReach)) ? Number(body.armReach) : baseBody.armReach;

    const genPhys = {
      heightCm,
      torsoRatio: clamp(randF(torsoRange[0], torsoRange[1]), 0.86, 1.16),
      legReachCm,
      legRatio: clamp(randF(legRange[0], legRange[1]), 0.86, 1.16),
      armReachCm,
      armRatio: clamp(randF(armRange[0], armRange[1]), 0.86, 1.16),
      frameWidth: pick(rng, framePool),
      limbThickness: clamp(randF(limbRange[0], limbRange[1]), 0.82, 1.24),
      neckThickness: clamp(randF(neckRange[0], neckRange[1]), 0.85, 1.25)
    };

    if (!fighter.physique || typeof fighter.physique !== "object") {
      fighter.physique = genPhys;
    } else {
      for (const k of Object.keys(genPhys)) {
        if (fighter.physique[k] === undefined || fighter.physique[k] === null) {
          fighter.physique[k] = genPhys[k];
        }
      }
      if (!V112_FRAME_WIDTHS.includes(fighter.physique.frameWidth)) {
        fighter.physique.frameWidth = genPhys.frameWidth;
      }
    }

    // Skin index weighted by country realism
    let skinIdx = Math.floor(rng() * 8);
    if (cMeta && Array.isArray(cMeta.skinWeights) && cMeta.skinWeights.length === 8) {
      let r = rng();
      let sum = 0;
      for (let i = 0; i < 8; i++) {
        sum += cMeta.skinWeights[i];
        if (r <= sum) { skinIdx = i; break; }
      }
    }
    const isGrappler = /WRESTL|GRAPPL|CARDIO|APE|BLUE_COLLAR/.test(arch) || (fighter.countryCode === "RU" || fighter.countryCode === "GE");
    const isDagestanLike = fighter.countryCode === "RU" || fighter.countryCode === "GE" || fighter.countryCode === "KZ";

    const genApp = {
      skinIdx,
      faceShape: pick(rng, V112_FACE_SHAPES),
      eyeStyle: pick(rng, V112_EYE_STYLES),
      browStyle: pick(rng, V112_BROW_STYLES),
      noseStyle: pick(rng, V112_NOSE_STYLES),
      hairStyle: pick(rng, V112_HAIR_STYLES),
      hairColorIdx: Math.floor(rng() * 10),
      beardStyle: (isDagestanLike && rng() < 0.45) ? "DAGESTAN_CHINSTRAP" : pick(rng, V112_BEARD_STYLES),
      cauliflowerEar: rng() < (isGrappler ? 0.58 : 0.22),
      scarType: rng() < 0.42 ? pick(rng, V112_SCAR_TYPES.slice(1)) : "NONE",
      tattooType: rng() < 0.55 ? pick(rng, V112_TATTOO_TYPES.slice(1)) : "NONE",
      accessory: rng() < 0.28 ? pick(rng, V112_ACCESSORIES.slice(1)) : "NONE",
      shortsStyle: fighter.grade === "TITLE" || fighter.grade === "BLACK" || fighter.grade === "LEGEND" ? (rng() < 0.5 ? "CHAMP_GOLD" : pick(rng, V112_SHORTS_STYLES)) : pick(rng, V112_SHORTS_STYLES)
    };

    if (!fighter.appearance || typeof fighter.appearance !== "object") {
      fighter.appearance = genApp;
    } else {
      for (const k of Object.keys(genApp)) {
        if (fighter.appearance[k] === undefined || fighter.appearance[k] === null) {
          fighter.appearance[k] = genApp[k];
        }
      }
    }
    return fighter;
  }

  function ensureFighterV116Fields(fighter) {
    if (!fighter) return fighter;
    ensureFighterV102Fields(fighter);
    if (!fighter.stats || typeof fighter.stats !== "object") fighter.stats = {};
    if (typeof fighter.stats.MNT !== "number" || !Number.isFinite(fighter.stats.MNT)) {
      const m = (typeof fighter.mental === "number" && Number.isFinite(fighter.mental))
        ? Math.round(clamp(fighter.mental, 20, 99))
        : computeMentalV116(fighter, null);
      fighter.stats.MNT = m;
    }
    if (fighter.blackPerk === "APEX_FIGHT_IQ" && fighter.stats.MNT < 85) {
      fighter.stats.MNT = 85;
    }
    fighter.stats.MNT = Math.round(clamp(fighter.stats.MNT, 20, 99));
    fighter.mental = fighter.stats.MNT;
    if (!fighter.extStats || typeof fighter.extStats !== "object") fighter.extStats = {};
    fighter.extStats.MENTAL = fighter.stats.MNT;
    if (!fighter.nickname || typeof fighter.nickname !== "string") {
      let h = hashFighterSeedV102(`v116nick|${fighter.id || ""}|${fighter.name || ""}`);
      const detRng = () => {
        h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
        return h / 4294967296;
      };
      fighter.nickname = generateNicknameV116(fighter, detRng);
    }
    if (!fighter.inheritedBonus || typeof fighter.inheritedBonus !== "object") fighter.inheritedBonus = {};
    if (typeof fighter.inheritedBonus.MNT !== "number") fighter.inheritedBonus.MNT = 0;
    if (!fighter.inheritedAccum || typeof fighter.inheritedAccum !== "object") fighter.inheritedAccum = {};
    if (typeof fighter.inheritedAccum.MNT !== "number") fighter.inheritedAccum.MNT = 0;
    fighter._v116Migrated = true;
    return fighter;
  }

  function ensureFighterV117Fields(fighter) {
    if (!fighter || typeof fighter !== "object") return fighter;
    ensureFighterV116Fields(fighter);
    if (!fighter._v117MntBonusApplied) {
      if (fighter.personality === "DIRTY_VETERAN" && fighter.stats && typeof fighter.stats.MNT === "number") {
        fighter.stats.MNT = Math.round(clamp(fighter.stats.MNT + 1, 20, 99));
        fighter.mental = fighter.stats.MNT;
        if (fighter.extStats && typeof fighter.extStats === "object") {
          fighter.extStats.MENTAL = fighter.stats.MNT;
        }
      }
      fighter._v117MntBonusApplied = true;
    }
    if (!fighter.foulProfile || typeof fighter.foulProfile !== "object"
        || !FOUL_TENDENCIES.includes(fighter.foulProfile.foulTendency)
        || !GRIEVANCE_LEVELS.includes(fighter.foulProfile.grievanceLevel)) {
      fighter.foulProfile = computeFoulProfileV117(fighter);
    }
    if (!fighter.focusCamp || !FOCUS_CAMPS.includes(fighter.focusCamp)) {
      fighter.focusCamp = assignDefaultFocusCampV117(fighter);
    }
    if (!fighter.statProgress || typeof fighter.statProgress !== "object") {
      fighter.statProgress = {};
    }
    const prevAccum = (fighter.sparringAccum && typeof fighter.sparringAccum === "object") ? fighter.sparringAccum : {};
    STAT_KEYS.forEach((k) => {
      const existing = Number(fighter.statProgress[k]);
      const migrated = Number(prevAccum[k]);
      let val = Number.isFinite(existing) && existing >= 0 ? existing : (Number.isFinite(migrated) && migrated > 0 ? migrated : 0);
      if (val >= 1.0 && fighter.stats && typeof fighter.stats[k] === "number") {
        const cap = Number(fighter.pa) || 99;
        const whole = Math.floor(val);
        if (fighter.stats[k] < cap) {
          fighter.stats[k] = Math.min(cap, fighter.stats[k] + whole);
          if (k === "MNT") {
            fighter.mental = fighter.stats.MNT;
            if (fighter.extStats && typeof fighter.extStats === "object") fighter.extStats.MENTAL = fighter.stats.MNT;
          }
        }
        val = val - whole;
      }
      fighter.statProgress[k] = Math.round(clamp(val, 0, 0.999) * 100) / 100;
    });
    if (!fighter.milestones || typeof fighter.milestones !== "object") {
      const cs = fighter.careerStats || {};
      fighter.milestones = {
        sigHits: Math.max(0, Number(cs.sigLanded) || 0),
        tdLanded: Math.max(0, Number(cs.tdLanded) || 0),
        subDefended: 0,
        cleanWins: Math.max(0, Number(cs.wins) || 0),
        unlocked: []
      };
    } else {
      ["sigHits", "tdLanded", "subDefended", "cleanWins"].forEach((mk) => {
        if (typeof fighter.milestones[mk] !== "number" || !Number.isFinite(fighter.milestones[mk])) {
          fighter.milestones[mk] = 0;
        }
      });
      if (!Array.isArray(fighter.milestones.unlocked)) fighter.milestones.unlocked = [];
    }
    if (typeof fighter.casualGrowthUsedToday !== "number" || !Number.isFinite(fighter.casualGrowthUsedToday)) {
      fighter.casualGrowthUsedToday = 0;
    }
    if (typeof fighter.casualGrowthDateKey !== "string") fighter.casualGrowthDateKey = "";
    fighter._v117Migrated = true;
    return fighter;
  }

  function ensureFighterV109Fields(fighter) {
    return ensureFighterV117Fields(fighter);
  }

  function ensureFighterV95Fields(fighter) {
    if (!fighter) return fighter;
    if (!fighter.countryCode || !COUNTRY_MAP[fighter.countryCode]) {
      const seedStr = String(fighter.id || fighter.name || "default");
      let h = 0;
      for (let i = 0; i < seedStr.length; i++) h = ((h << 5) - h + seedStr.charCodeAt(i)) | 0;
      const c = COUNTRIES[Math.abs(h) % COUNTRIES.length] || COUNTRY_MAP.KR;
      fighter.countryCode = c.code;
      fighter.nationality = c.name;
      fighter.flag = c.flag;
      fighter.countryColor = c.color;
    } else {
      const c = COUNTRY_MAP[fighter.countryCode];
      fighter.nationality = fighter.nationality || c.name;
      fighter.flag = fighter.flag || c.flag;
      fighter.countryColor = fighter.countryColor || c.color;
    }
    if (!fighter.bornAt) fighter.bornAt = fighter.createdAt || new Date().toISOString();
    if (typeof fighter.ageBase !== "number") fighter.ageBase = CONFIG.AGE_START;
    if (typeof fighter.isRetired !== "boolean") fighter.isRetired = false;
    if (typeof fighter.retireType === "undefined") fighter.retireType = null;
    if (!fighter.inheritedBonus) fighter.inheritedBonus = { STR: 0, SPD: 0, CRD: 0, BJJ: 0, WR: 0, POW: 0, CHN: 0, MNT: 0 };
    if (!fighter.inheritedAccum) fighter.inheritedAccum = { STR: 0, SPD: 0, CRD: 0, BJJ: 0, WR: 0, POW: 0, CHN: 0, MNT: 0 };
    if (typeof fighter.inheritCount !== "number") fighter.inheritCount = 0;
    ensureFighterV116Fields(fighter);
    return fighter;
  }

  function getFreePullsRemaining(account) {
    if (!account) return CONFIG.WEEKLY_PULL_LIMIT;
    const weeklyRem = Math.max(0, CONFIG.WEEKLY_PULL_LIMIT - (Number(account.weeklyPullUsed) || 0));
    const bonusRem = Math.max(0, Math.floor(Number(account.bonusFreePulls) || 0));
    return weeklyRem + bonusRem;
  }

  function applyV188BonusFreePulls(account) {
    if (!account || typeof account !== "object") return { applied: false, reason: "NO_ACCOUNT" };
    if (account.bonusV188FreePull10Applied === true) {
      return { applied: false, reason: "ALREADY_APPLIED", remaining: getFreePullsRemaining(account) };
    }
    const prevBonus = Math.max(0, Math.floor(Number(account.bonusFreePulls) || 0));
    account.bonusFreePulls = prevBonus + 10;
    account.bonusV188FreePull10Applied = true;
    return { applied: true, added: 10, remaining: getFreePullsRemaining(account) };
  }

  function resetWeeklyPullLimit(account, nextWeekKey = null) {
    const targetKey = nextWeekKey || getKstSeasonWeekKey();
    if (account.weeklyPullWeekKey && account.weeklyPullWeekKey === targetKey) {
      return account;
    }
    // v188: 월요일 주간 충전 시 Math.max(현재 보유, 20) 규칙 적용 (30/20 -> 30/20 유지, 20 미만 -> 20 충전)
    const remBefore = getFreePullsRemaining(account);
    const remAfter = Math.max(remBefore, CONFIG.WEEKLY_PULL_LIMIT);
    account.weeklyPullWeekKey = targetKey;
    account.weeklyPullUsed = 0;
    account.bonusFreePulls = Math.max(0, remAfter - CONFIG.WEEKLY_PULL_LIMIT);
    return account;
  }

  function rollGradeWithPity(account, rng) {
    account.pityBlack += 1;
    account.pityMaincard += 1;
    account.totalPulls += 1;

    let gradeCode;
    let pityTriggered = null;

    if (account.pityBlack >= CONFIG.PITY_MAINCARD_200_LIMIT) {
      gradeCode = "MAINCARD";
      pityTriggered = "MAINCARD_200_PITY";
    } else if (account.pityMaincard >= CONFIG.PITY_MAINCARD_LIMIT) {
      // v132: 10회 언더카드 이상 보장 (블랙 0.2% 희소성 유지)
      gradeCode = pickWeighted(rng, { UNDERCARD: 0.720, MAINCARD: 0.240, TITLE: 0.038, BLACK: 0.002 });
      pityTriggered = "UNDERCARD_10_PITY";
    } else {
      const weights = {};
      for (const k of GRADE_ORDER) weights[k] = GRADES[k].rate;
      gradeCode = pickWeighted(rng, weights);
    }

    if (GRADE_ORDER.indexOf(gradeCode) >= GRADE_ORDER.indexOf("UNDERCARD")) account.pityMaincard = 0;
    if (pityTriggered === "MAINCARD_200_PITY") account.pityBlack = 0;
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

  function generateFighter({ weightClass, gradeCode, pityTriggered = null, movesDb = null, rng = Math.random, countryCode = null, isAiSparring = false, excludeNames = null }) {
    const wc = WEIGHT_BASE[weightClass] ? weightClass : "LIGHT";
    const grade = GRADES[gradeCode] || GRADES.STREET;
    const baseBody = WEIGHT_BASE[wc];
    let legendTemplate = null;
    if (gradeCode === "LEGEND") {
      const pool = LEGEND_ROSTER_V135[wc] || LEGEND_ROSTER_V135.LIGHT;
      const excl = Array.isArray(excludeNames) ? new Set(excludeNames) : new Set();
      const filtered = pool.filter(x => !excl.has(x.name));
      legendTemplate = pick(rng, filtered.length > 0 ? filtered : pool);
    }
    const identity = legendTemplate
      ? {
          name: legendTemplate.name,
          countryCode: legendTemplate.countryCode,
          nationality: legendTemplate.nationality,
          flag: legendTemplate.flag,
          countryColor: legendTemplate.countryColor
        }
      : generateGlobalName(rng, countryCode);
    const cMeta = COUNTRY_MAP[identity.countryCode] || null;
    let archetype;
    if (legendTemplate) {
      archetype = ARCHETYPES.find(a => a.code === legendTemplate.archetypeCode) || pick(rng, ARCHETYPES);
    } else if (cMeta && cMeta.dna && Array.isArray(cMeta.dna.archBoost) && rng() < 0.28) {
      const boosted = ARCHETYPES.filter(a => cMeta.dna.archBoost.includes(a.code));
      archetype = boosted.length > 0 ? pick(rng, boosted) : pick(rng, ARCHETYPES);
    } else {
      archetype = pick(rng, ARCHETYPES);
    }

    const height = baseBody.height + randInt(rng, archetype.h[0], archetype.h[1]);
    const armReach = baseBody.armReach + randInt(rng, archetype.arm[0], archetype.arm[1]);
    const legReach = baseBody.legReach + randInt(rng, archetype.leg[0], archetype.leg[1]);
    const stance = pickWeighted(rng, archetype.stance);

    const stats = {};
    for (const k of STAT_KEYS) {
      if (k === "MNT") continue;
      const baseVal = randInt(rng, grade.statRange[0], grade.statRange[1]);
      const bias = (archetype.statBias && archetype.statBias[k]) || 0;
      const countryBias = (cMeta && cMeta.dna && cMeta.dna.statBias && cMeta.dna.statBias[k]) || 0;
      const legendBias = (legendTemplate && legendTemplate.statBias && legendTemplate.statBias[k]) || 0;
      stats[k] = clamp(baseVal + bias + countryBias + legendBias, 25, gradeCode === "LEGEND" ? 90 : 85);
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
    } else if (gradeCode === "LEGEND") {
      const preferred = legendTemplate && legendTemplate.perkCode && BLACK_PERKS[legendTemplate.perkCode];
      blackPerk = preferred || BLACK_PERKS[pick(rng, Object.keys(BLACK_PERKS))];
    }

    const moveset = assignInitialMoves(rng, archetype, pockets, movesDb, grade.sigLv);
    const nowIso = new Date().toISOString();

    const __created = {
      id: `F_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      name: identity.name,
      countryCode: identity.countryCode,
      nationality: identity.nationality,
      flag: identity.flag,
      countryColor: identity.countryColor,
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
      ageBase: CONFIG.AGE_START,
      bornAt: nowIso,
      isRetired: false,
      retireType: null,
      hofEnteredAt: null,
      lastHofClaimAt: null,
      inheritedBonus: { STR: 0, SPD: 0, CRD: 0, BJJ: 0, WR: 0, POW: 0, CHN: 0, MNT: 0 },
      inheritedAccum: { STR: 0, SPD: 0, CRD: 0, BJJ: 0, WR: 0, POW: 0, CHN: 0, MNT: 0 },
      inheritCount: 0,
      isAiSparring: Boolean(isAiSparring),
      personality: pickPersonalityV117(rng),
      careerStats: createEmptyCareerStatsV102(),
      createdAt: nowIso
    };
    if (legendTemplate) {
      __created.isLegend = true;
      __created.legendStyle = legendTemplate.style;
      __created.legendSignatureLabel = legendTemplate.signatureLabel;
      __created.legendQuote = legendTemplate.quote;
      __created.body.stance = legendTemplate.stance || __created.body.stance;
      __created.specialtyPocket = legendTemplate.specialtyPocket || __created.specialtyPocket;
      __created.subPocket = legendTemplate.subPocket || __created.subPocket;
      __created.subPocketMultiplier = 1.0;
      __created.stats.MNT = randInt(rng, 82, 92);
      __created.mental = __created.stats.MNT;
      __created.nickname = legendTemplate.nickname;
      __created.appearance = Object.assign({}, __created.appearance || {}, {
        skinIdx: legendTemplate.skinIdx,
        hairStyle: legendTemplate.hairStyle,
        beardStyle: legendTemplate.beardStyle,
        shortsStyle: legendTemplate.shortsStyle || "CHAMP_GOLD"
      });
    } else {
      __created.stats.MNT = computeMentalV116(__created, rng);
      __created.mental = __created.stats.MNT;
      __created.nickname = generateNicknameV116(__created, rng);
    }
    return ensureFighterV117Fields(__created);
  }

  // ==========================================================================
  // 에이징(18~45세) & 노쇠화(35세+) 엔진
  // ==========================================================================
  function computeFighterAge(fighter, nowMs = Date.now()) {
    ensureFighterV95Fields(fighter);
    const bornMs = Date.parse(fighter.bornAt || fighter.createdAt || "") || nowMs;
    const elapsedDays = Math.max(0, (nowMs - bornMs) / MS_PER_DAY);
    const ageYears = Math.floor(elapsedDays / CONFIG.AGE_DAYS_PER_YEAR);
    return clamp((fighter.ageBase || CONFIG.AGE_START) + ageYears, CONFIG.AGE_START, CONFIG.AGE_MAX);
  }

  function getAgeCurveModifiers(age) {
    const a = clamp(Math.floor(age), CONFIG.AGE_START, CONFIG.AGE_MAX);
    if (a >= CONFIG.AGE_MAX) {
      return {
        age: a,
        phase: "RETIRE_DUE",
        label: "은퇴 대기",
        isDeclining: true,
        isRetireDue: true,
        declineYears: a - (CONFIG.AGE_DECLINE_START - 1),
        spdCrdMult: round2(Math.max(0.65, 1 - (a - 34) * 0.028)),
        strChnMult: round2(Math.max(0.75, 1 - (a - 34) * 0.014)),
        powGrpMult: round2(Math.max(0.84, 1 - (a - 34) * 0.008)),
        fightIqBonus: round2((a - 34) * 0.5)
      };
    }
    if (a >= CONFIG.AGE_DECLINE_START) {
      const over = a - (CONFIG.AGE_DECLINE_START - 1);
      return {
        age: a,
        phase: "DECLINE",
        label: `노쇠화 (-${over}년차)`,
        isDeclining: true,
        isRetireDue: false,
        declineYears: over,
        spdCrdMult: round2(Math.max(0.68, 1 - over * 0.028)),
        strChnMult: round2(Math.max(0.78, 1 - over * 0.014)),
        powGrpMult: round2(Math.max(0.86, 1 - over * 0.008)),
        fightIqBonus: round2(over * 0.5)
      };
    }
    if (a >= CONFIG.AGE_PEAK_START) {
      return {
        age: a,
        phase: "PEAK",
        label: "전성기",
        isDeclining: false,
        isRetireDue: false,
        declineYears: 0,
        spdCrdMult: 1,
        strChnMult: 1,
        powGrpMult: 1,
        fightIqBonus: round2((a - 26) * 0.2)
      };
    }
    return {
      age: a,
      phase: "GROWTH",
      label: "성장기",
      isDeclining: false,
      isRetireDue: false,
      declineYears: 0,
      spdCrdMult: 1,
      strChnMult: 1,
      powGrpMult: 1,
      fightIqBonus: 0
    };
  }

  function getEffectiveStats(fighter, nowMs = Date.now()) {
    ensureFighterV95Fields(fighter);
    const age = computeFighterAge(fighter, nowMs);
    const curve = getAgeCurveModifiers(age);
    const stats = {};
    for (const k of STAT_KEYS) {
      const base = Number((fighter.stats && fighter.stats[k]) || 40);
      const inh = Number((fighter.inheritedBonus && fighter.inheritedBonus[k]) || 0);
      let mult = 1;
      if (k === "SPD" || k === "CRD") mult = curve.spdCrdMult;
      else if (k === "STR" || k === "CHN") mult = curve.strChnMult;
      else mult = curve.powGrpMult;
      stats[k] = clamp(Math.round((base + inh) * mult), 20, 99);
    }
    return { stats, age, curve, inheritedBonus: Object.assign({}, fighter.inheritedBonus) };
  }

  // ==========================================================================
  // 조기 은퇴(1% 능력치 전승) & 은퇴식 → 명예의 전당(HOF, 7일마다 +5권)
  // ==========================================================================
  function previewEarlyRetirement(retiringFighter, targetFighter) {
    if (!retiringFighter || !targetFighter) return null;
    ensureFighterV95Fields(retiringFighter);
    ensureFighterV95Fields(targetFighter);
    const deltas = {};
    const projectedIntGain = {};
    let totalRaw = 0;
    for (const k of STAT_KEYS) {
      const raw = round2(Number((retiringFighter.stats && retiringFighter.stats[k]) || 0) * CONFIG.INHERIT_RATE);
      deltas[k] = raw;
      totalRaw += raw;
      const curBonus = Number((targetFighter.inheritedBonus && targetFighter.inheritedBonus[k]) || 0);
      const curAccum = Number((targetFighter.inheritedAccum && targetFighter.inheritedAccum[k]) || 0);
      const nextTotal = curBonus + curAccum + raw;
      const nextInt = Math.min(CONFIG.INHERIT_MAX_BONUS_PER_STAT, Math.floor(nextTotal));
      projectedIntGain[k] = Math.max(0, nextInt - curBonus);
    }
    return {
      rate: CONFIG.INHERIT_RATE,
      deltas,
      projectedIntGain,
      totalRaw: round2(totalRaw),
      canInherit: (targetFighter.inheritCount || 0) < CONFIG.INHERIT_MAX_COUNT
    };
  }

  function findFighterLocation(account, fighterId) {
    for (const wc of ["LIGHT", "HEAVY"]) {
      const idx = (account.roster[wc] || []).findIndex(f => f.id === fighterId);
      if (idx !== -1) return { area: "roster", wc, idx, fighter: account.roster[wc][idx] };
    }
    const bIdx = (account.bench || []).findIndex(f => f.id === fighterId);
    if (bIdx !== -1) return { area: "bench", wc: null, idx: bIdx, fighter: account.bench[bIdx] };
    return null;
  }

  function retireFighterEarly(account, retiringFighterId, targetFighterId, nowMs = Date.now()) {
    ensureAccountV95Fields(account);
    if (retiringFighterId === targetFighterId) {
      return { ok: false, message: "은퇴 선수 본인에게는 능력치를 전승할 수 없습니다." };
    }
    const srcLoc = findFighterLocation(account, retiringFighterId);
    if (!srcLoc) return { ok: false, message: "은퇴시킬 선수를 찾을 수 없습니다." };
    const tgtLoc = findFighterLocation(account, targetFighterId);
    if (!tgtLoc) return { ok: false, message: "전승받을 현역 선수를 선택해 주세요." };

    const src = srcLoc.fighter;
    const tgt = tgtLoc.fighter;
    const srcAge = computeFighterAge(src, nowMs);
    if (srcAge < (CONFIG.EARLY_RETIRE_MIN_AGE || 30)) {
      return { ok: false, message: `조기 은퇴는 만 30세 이상부터 가능합니다. (현재 ${srcAge}세)` };
    }
    if ((tgt.inheritCount || 0) >= CONFIG.INHERIT_MAX_COUNT) {
      return { ok: false, message: `${tgt.name} 선수는 최대 전승 횟수(${CONFIG.INHERIT_MAX_COUNT}회)에 도달했습니다.` };
    }

    const preview = previewEarlyRetirement(src, tgt);
    const appliedInt = {};
    for (const k of STAT_KEYS) {
      const curBonus = Number(tgt.inheritedBonus[k] || 0);
      const curAccum = Number(tgt.inheritedAccum[k] || 0);
      const combined = curAccum + preview.deltas[k];
      const gainInt = Math.floor(combined);
      const nextBonus = Math.min(CONFIG.INHERIT_MAX_BONUS_PER_STAT, curBonus + gainInt);
      tgt.inheritedBonus[k] = nextBonus;
      tgt.inheritedAccum[k] = round2(combined - gainInt);
      appliedInt[k] = nextBonus - curBonus;
    }
    tgt.inheritCount = (tgt.inheritCount || 0) + 1;

    if (srcLoc.area === "roster") account.roster[srcLoc.wc].splice(srcLoc.idx, 1);
    else account.bench.splice(srcLoc.idx, 1);

    const retiredAt = new Date(nowMs).toISOString();
    const record = {
      fighterId: src.id,
      name: src.name,
      flag: src.flag,
      countryCode: src.countryCode,
      nationality: src.nationality,
      weightClass: src.weightClass,
      grade: src.grade,
      ageAtRetire: computeFighterAge(src, nowMs),
      wins: src.wins || 0,
      losses: src.losses || 0,
      retireType: "EARLY",
      targetFighterId: tgt.id,
      targetFighterName: tgt.name,
      inheritedRaw: preview.deltas,
      inheritedAppliedInt: appliedInt,
      retiredAt
    };
    account.retiredHistory.unshift(record);

    return {
      ok: true,
      record,
      targetFighter: tgt,
      message: `${src.name} 조기 은퇴 완료! ${tgt.name}에게 능력치 1% 전승 적용.`
    };
  }

  function retireFighterCeremony(account, fighterId, nowMs = Date.now(), opts = {}) {
    ensureAccountV95Fields(account);
    if (!Array.isArray(account.retiredFighters)) account.retiredFighters = [];
    const loc = findFighterLocation(account, fighterId);
    if (!loc) return { ok: false, message: "은퇴식을 진행할 선수를 찾을 수 없습니다." };

    const f = loc.fighter;
    const fAge = computeFighterAge(f, nowMs);
    const isAuto = Boolean(opts && opts.auto);
    const minAge = CONFIG.CEREMONY_RETIRE_MIN_AGE || 45;
    if (!isAuto && fAge < minAge) {
      return { ok: false, message: `은퇴식은 ${minAge}세 이상부터 가능합니다. (현재 ${fAge}세)` };
    }

    const hofFull = account.hallOfFame.length >= CONFIG.HOF_MAX_SLOTS;
    if (hofFull && !isAuto) {
      return { ok: false, message: `명예의 전당 슬롯(${CONFIG.HOF_MAX_SLOTS}/${CONFIG.HOF_MAX_SLOTS})이 가득 찼습니다.` };
    }

    if (loc.area === "roster") account.roster[loc.wc].splice(loc.idx, 1);
    else account.bench.splice(loc.idx, 1);

    const iso = new Date(nowMs).toISOString();
    f.isRetired = true;
    f.ageAtRetire = fAge;
    f.retiredAt = iso;

    if (hofFull) {
      f.retireType = "AUTO_ARCHIVE";
      account.retiredFighters.unshift(f);
      account.retiredHistory.unshift({
        fighterId: f.id,
        name: f.name,
        flag: f.flag,
        countryCode: f.countryCode,
        nationality: f.nationality,
        weightClass: f.weightClass,
        grade: f.grade,
        ageAtRetire: fAge,
        wins: f.wins || 0,
        losses: f.losses || 0,
        retireType: "AUTO_ARCHIVE",
        retiredAt: iso
      });
      return {
        ok: true,
        overflowed: true,
        fighter: f,
        message: `명예의 전당 슬롯(${CONFIG.HOF_MAX_SLOTS}/${CONFIG.HOF_MAX_SLOTS})이 가득 차 ${f.name} 선수가 은퇴 목록에 보관되었습니다.`
      };
    }

    f.retireType = isAuto ? "AUTO_CEREMONY" : "CEREMONY";
    f.hofEnteredAt = iso;
    f.lastHofClaimAt = iso; // 최초 7일 경과 후 +5장 수령 가능 (즉시 어뷰징 방지)
    f.hofClaimCount = 0;

    account.hallOfFame.unshift(f);
    account.retiredHistory.unshift({
      fighterId: f.id,
      name: f.name,
      flag: f.flag,
      countryCode: f.countryCode,
      nationality: f.nationality,
      weightClass: f.weightClass,
      grade: f.grade,
      ageAtRetire: fAge,
      wins: f.wins || 0,
      losses: f.losses || 0,
      retireType: "CEREMONY",
      retiredAt: iso
    });

    return {
      ok: true,
      overflowed: false,
      fighter: f,
      message: isAuto
        ? `🏆 ${f.name} 선수가 45세 은퇴식을 마치고 명예의 전당에 헌액되었습니다.`
        : `${f.name} 은퇴식 완료! 명예의 전당에 영구 헌액되었습니다. (7일마다 뽑기권 +${CONFIG.HOF_WEEKLY_TICKETS}장)`
    };
  }

  function processAutoRetirements(account, nowMs = Date.now()) {
    ensureAccountV95Fields(account);
    if (!Array.isArray(account.retiredFighters)) account.retiredFighters = [];
    const minAge = CONFIG.CEREMONY_RETIRE_MIN_AGE || 45;
    const dueIds = [];
    const scan = (arr) => {
      if (!Array.isArray(arr)) return;
      for (const f of arr) {
        if (f && !f.isRetired && f.id && computeFighterAge(f, nowMs) >= minAge) {
          dueIds.push(f.id);
        }
      }
    };
    scan(account.roster && account.roster.LIGHT);
    scan(account.roster && account.roster.HEAVY);
    scan(account.bench);

    const retired = [];
    const messages = [];
    for (const fid of dueIds) {
      const r = retireFighterCeremony(account, fid, nowMs, { auto: true });
      if (r && r.ok) {
        retired.push(r.fighter);
        messages.push(r.message);
      }
    }
    return { count: retired.length, retired, messages };
  }

  function getHofClaimStatus(hofFighter, nowMs = Date.now()) {
    if (!hofFighter) return { canClaim: false, remainingMs: 0, remainingLabel: "정보 없음", rewardTickets: CONFIG.HOF_WEEKLY_TICKETS };
    const lastMs = Date.parse(hofFighter.lastHofClaimAt || hofFighter.hofEnteredAt || "") || nowMs;
    const cycleMs = CONFIG.HOF_CLAIM_DAYS * MS_PER_DAY;
    const elapsed = Math.max(0, nowMs - lastMs);
    const remainingMs = Math.max(0, cycleMs - elapsed);
    const canClaim = remainingMs === 0;
    const d = Math.floor(remainingMs / MS_PER_DAY);
    const h = Math.floor((remainingMs % MS_PER_DAY) / 3600000);
    const m = Math.floor((remainingMs % 3600000) / 60000);
    return {
      canClaim,
      remainingMs,
      remainingLabel: canClaim ? "수령 가능!" : `${d}일 ${String(h).padStart(2, "0")}시간 ${String(m).padStart(2, "0")}분 남음`,
      rewardTickets: CONFIG.HOF_WEEKLY_TICKETS
    };
  }

  function claimHofTickets(account, hofFighterId, nowMs = Date.now()) {
    ensureAccountV95Fields(account);
    const hf = account.hallOfFame.find(x => x.id === hofFighterId);
    if (!hf) return { ok: false, grantedTickets: 0, message: "명예의 전당 선수를 찾을 수 없습니다." };

    const status = getHofClaimStatus(hf, nowMs);
    if (!status.canClaim) {
      return {
        ok: false,
        alreadyClaimed: true,
        grantedTickets: 0,
        remainingLabel: status.remainingLabel,
        message: `아직 수령 주기가 되지 않았습니다. (${status.remainingLabel})`
      };
    }

    const reward = CONFIG.HOF_WEEKLY_TICKETS;
    account.tickets = (account.tickets || 0) + reward;
    hf.lastHofClaimAt = new Date(nowMs).toISOString();
    hf.hofClaimCount = (hf.hofClaimCount || 0) + 1;

    return {
      ok: true,
      grantedTickets: reward,
      totalTickets: account.tickets,
      message: `명예의 전당 [${hf.name}] 주간 보상! 뽑기권 +${reward}장 지급 완료.`
    };
  }

  function pullFighters(account, gymState, options = {}) {
    ensureAccountV95Fields(account);
    const mode = options.mode === "TEN_PLUS_ONE" ? "TEN_PLUS_ONE" : (options.mode === "TEN" ? "TEN" : "SINGLE");
    const payMode = options.payMode === "FREE" ? "FREE" : (options.payMode === "CASH" ? "CASH" : "TICKET");
    const weightClass = WEIGHT_BASE[options.weightClass] ? options.weightClass : "LIGHT";
    const rng = createRng(options.seed);
    const movesDb = options.movesDb || null;

    const quotaCost = (mode === "TEN_PLUS_ONE" || mode === "TEN") ? 10 : 1;
    const spawnCount = mode === "TEN_PLUS_ONE" ? 11 : (mode === "TEN" ? 10 : 1);

    // v137: 주간 20회 한도는 무료 뽑기(FREE)에만 적용 — 티켓/현금은 20회 초과 자유 사용
    if (payMode === "FREE") {
      const remFree = getFreePullsRemaining(account);
      if (remFree < quotaCost) {
        return {
          ok: false,
          reason: "WEEKLY_LIMIT_EXCEEDED",
          message: `이번 주 무료 뽑기 잔여 횟수(${remFree}회)가 부족합니다. 보유 티켓이나 현금으로 계속 뽑을 수 있습니다.`
        };
      }
      // v188: 보너스 무료 뽑기(+10 이벤트 등)부터 우선 차감하여 다음 주 월요일 Math.max(현재 보유, 20) 정합성 유지
      const curBonus = Math.max(0, Math.floor(Number(account.bonusFreePulls) || 0));
      const useBonus = Math.min(curBonus, quotaCost);
      const useWeekly = quotaCost - useBonus;
      account.bonusFreePulls = curBonus - useBonus;
      account.weeklyPullUsed = (Number(account.weeklyPullUsed) || 0) + useWeekly;
    } else if (payMode === "TICKET") {
      if (account.tickets < quotaCost) {
        return { ok: false, reason: "INSUFFICIENT_TICKETS", message: `뽑기권이 부족합니다. (필요: ${quotaCost}장, 보유: ${account.tickets}장)` };
      }
      account.tickets -= quotaCost;
    } else {
      const cashCost = (mode === "TEN_PLUS_ONE" || mode === "TEN") ? CONFIG.CASH_COST_TEN_PLUS_ONE : CONFIG.CASH_COST_SINGLE;
      if (!gymState || gymState.cash < 0) {
        return { ok: false, reason: "DEFICIT_LOCKED", message: "체육관이 적자 상태일 때는 현금 뽑기를 이용할 수 없습니다." };
      }
      if (gymState.cash < cashCost) {
        return { ok: false, reason: "INSUFFICIENT_CASH", message: `체육관 자금이 부족합니다. (필요: ${cashCost}만 원)` };
      }
      gymState.cash -= cashCost;
    }
    const pulled = [];
    const countryCounts = {};
    let lastCountryCode = null;
    for (let i = 0; i < spawnCount; i++) {
      const { gradeCode, pityTriggered } = rollGradeWithPity(account, rng);
      const eligible = COUNTRIES.filter((c) => c.code !== lastCountryCode && (countryCounts[c.code] || 0) < 3);
      const pool = eligible.length > 0 ? eligible : COUNTRIES.filter((c) => c.code !== lastCountryCode);
      const chosenCountry = pickWeightedCountry(rng, pool.length > 0 ? pool : COUNTRIES);
      const fighter = generateFighter({ weightClass, gradeCode, pityTriggered, movesDb, rng, countryCode: chosenCountry ? chosenCountry.code : undefined });
      if (fighter && fighter.countryCode) {
        countryCounts[fighter.countryCode] = (countryCounts[fighter.countryCode] || 0) + 1;
        lastCountryCode = fighter.countryCode;
      }
      fighter.isBonusPull = mode === "TEN_PLUS_ONE" && i === 10;
      pulled.push(fighter);
      if (pityTriggered === "MAINCARD_200_PITY") {
        // v132: 200회 천장 확정 보상 — 메인카드 1장(위 fighter) + 언더카드 2장 추가 지급 (총 3장, 대기 로스터 안전 보관)
        for (let b = 0; b < 2; b++) {
          const bCountry = pickWeightedCountry(rng, pool.length > 0 ? pool : COUNTRIES);
          const bonusUnder = generateFighter({
            weightClass,
            gradeCode: "UNDERCARD",
            pityTriggered: "MAINCARD_200_PITY_BONUS",
            movesDb,
            rng,
            countryCode: bCountry ? bCountry.code : undefined
          });
          bonusUnder.isBonusPull = true;
          pulled.push(bonusUnder);
        }
      }
    }

    account.pendingTray.push(...pulled);

    return {
      ok: true,
      mode,
      payMode,
      weightClass,
      pulled,
      remainingWeeklyQuota: getFreePullsRemaining(account),
      pityBlack: account.pityBlack,
      pityMaincard: account.pityMaincard
    };
  }

  function assignFromTrayToRoster(account, trayFighterId, replaceFighterId = null) {
    ensureAccountV95Fields(account);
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
        message: `${WEIGHT_BASE[fighter.weightClass].label} 슬롯(${CONFIG.ROSTER_PER_WEIGHT}/${CONFIG.ROSTER_PER_WEIGHT})이 가득 찼습니다. 교체할 선수를 지정하거나 보류함으로 보내세요.`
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
    ensureAccountV95Fields(account);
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
    ensureAccountV95Fields(account);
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

  // v171: 연습생 보류함 단일 선수 방출 → 티어별 단련 교재(trainingManualExp) 환원
  function getManualRefundExpByGradeV171(grade) {
    return (GRADES[grade] || GRADES.STREET).manualExp;
  }

  function releaseBenchFighterToManual(account, benchFighterId) {
    ensureAccountV95Fields(account);
    if (!Array.isArray(account.bench)) account.bench = [];
    const idx = account.bench.findIndex(f => f && f.id === benchFighterId);
    if (idx === -1) {
      return { ok: false, reason: "NOT_FOUND", message: "보류함에서 해당 선수를 찾을 수 없습니다." };
    }
    const fighter = account.bench.splice(idx, 1)[0];
    const gainedExp = getManualRefundExpByGradeV171(fighter.grade);
    account.trainingManualExp = (Number(account.trainingManualExp) || 0) + gainedExp;
    return { ok: true, fighter, gainedExp, totalManualExp: account.trainingManualExp };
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

  // v135: 블랙(BLACK) 파이터 5명 명예의 전당(HOF) 헌액 -> 레전드(LEGEND) 1명 확정 영입
  function getLegendClaimStatus(account) {
    ensureAccountV95Fields(account);
    const req = CONFIG.LEGEND_BLACK_HOF_REQ || 5;
    const hof = Array.isArray(account.hallOfFame) ? account.hallOfFame : [];
    const blackHofCount = hof.filter(hf => String((hf && (hf.effectiveGrade || hf.grade)) || "").toUpperCase() === "BLACK").length;
    const spent = Math.max(0, Number(account.legendBlackClaimedCount || 0));
    const availableBlack = Math.max(0, blackHofCount - spent);
    const availableClaims = Math.floor(availableBlack / req);
    return {
      req,
      blackHofCount,
      spent,
      availableBlack,
      progress: availableClaims > 0 ? req : availableBlack,
      availableClaims,
      canClaim: availableClaims > 0
    };
  }

  function claimLegendFromHof(account, weightClass = "LIGHT", opts = {}) {
    ensureAccountV95Fields(account);
    const st = getLegendClaimStatus(account);
    if (!st.canClaim) {
      return {
        ok: false,
        error: "INSUFFICIENT_BLACK_HOF",
        status: st,
        message: `블랙 티어 명예의 전당 헌액이 부족합니다. (${st.availableBlack} / ${st.req}명)`
      };
    }
    const wc = WEIGHT_BASE[weightClass] ? weightClass : "LIGHT";
    const existingNames = [];
    for (const arr of [account.roster && account.roster.LIGHT, account.roster && account.roster.HEAVY, account.bench, account.pendingTray, account.hallOfFame]) {
      if (Array.isArray(arr)) arr.forEach(x => { if (x && x.name) existingNames.push(x.name); });
    }
    const fighter = generateFighter({
      weightClass: wc,
      gradeCode: "LEGEND",
      pityTriggered: "BLACK_5_HOF_EXCHANGE",
      movesDb: opts.movesDb || null,
      rng: opts.rng || Math.random,
      excludeNames: existingNames
    });
    account.legendBlackClaimedCount = st.spent + st.req;

    let placement = "PENDING_TRAY";
    if (Array.isArray(account.roster[wc]) && account.roster[wc].length < CONFIG.ROSTER_PER_WEIGHT) {
      account.roster[wc].push(fighter);
      placement = "ROSTER";
    } else {
      account.pendingTray.unshift(fighter);
      placement = "PENDING_TRAY";
    }
    return {
      ok: true,
      fighter,
      placement,
      status: getLegendClaimStatus(account),
      message: `👑 레전드 [${fighter.name}] 영입 완료! "${fighter.legendQuote || "전설이 옥타곤에 도착했습니다."}" (${placement === "ROSTER" ? "로스터 즉시 합류" : "대기함 안전 보관"})`
    };
  }

  return {
    CONFIG, POCKETS, POCKET_LABEL, WEIGHT_BASE, STAT_KEYS, GRADES, GRADE_ORDER, getTierMetaV110,
    COUNTRIES, COUNTRY_MAP, BLACK_PERKS, ARCHETYPES, TRAITS,
    PERSONALITY_TAGS, PERSONALITY_CODES, FOCUS_CAMPS, pickPersonalityV117, computeFoulProfileV117, assignDefaultFocusCampV117, getPersonalityMeta, createEmptyCareerStatsV102, ensureFighterV102Fields,
    EXTENDED_STAT_KEYS, EXTENDED_STAT_META, computeExtendedStatsV103, ensureFighterV103Fields,
    computeMentalV109, computeMentalV116, getMentalLabelV109, ensureFighterV109Fields, ensureFighterV116Fields, ensureFighterV117Fields, generateNicknameV116,
    ensureFighterModeRecords, ensureFighterAppearanceV112, pickWeightedCountry,
    createAccountState, ensureAccountV95Fields, ensureFighterV95Fields,
    resetWeeklyPullLimit, getFreePullsRemaining, applyV188BonusFreePulls, generateGlobalName, generateFighter, rollGradeWithPity, pullFighters,
    computeFighterAge, getAgeCurveModifiers, getEffectiveStats,
    previewEarlyRetirement, retireFighterEarly, processAutoRetirements,
    retireFighterCeremony, getHofClaimStatus, claimHofTickets,
    assignFromTrayToRoster, moveTrayToBench, dismantleRemainingTray, getManualRefundExpByGradeV171, releaseBenchFighterToManual,
    applyPotentialDecay, checkPotentialAwakening,
    settlePredictionRankingRewards, settleWeeklyQuizRankingRewards, grantMissionTicket, getIsoWeekKey, getKstSeasonWeekKey, LEGEND_ROSTER_V135, getLegendClaimStatus, claimLegendFromHof
  };
});
