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
    PITY_MAINCARD_LIMIT: 10,
    MAINCARD_BLACK_POTENTIAL_RATE: 0.01,
    AWAKENING_TRAINING_REQ: 60,
    AWAKENING_PA_MIN: 92,
    ROSTER_PER_WEIGHT: 2,
    BENCH_LIMIT: 2,
    INITIAL_MOVE_COUNT: 30,
    AGE_START: 18,
    AGE_PEAK_START: 27,
    AGE_DECLINE_START: 35,
    AGE_MAX: 45,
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

  const STAT_KEYS = ["STR", "SPD", "CRD", "BJJ", "WR", "POW", "CHN"];

  // 합계: 0.478 + 0.400 + 0.080 + 0.030 + 0.010 + 0.002 = 1.000 (100.0%)
  // v110: 전 화면 공통 고대비 티어 색상 시스템 (단일 진실 공급원)
  const GRADES = {
    STREET:    { code: "STREET",    cssKey: "street",    name: "스트리트", color: "#64748b", textColor: "#cbd5e1", bgColor: "rgba(100,116,139,0.22)", borderColor: "#64748b", rate: 0.478, statRange: [34, 42], basePA: 66, subPocket: false, pros: [1, 1], flawChance: 0.70, sigLv: 1, manualExp: 2 },
    LOCAL:     { code: "LOCAL",     cssKey: "local",     name: "로컬",     color: "#10b981", textColor: "#6ee7b7", bgColor: "rgba(16,185,129,0.20)",  borderColor: "#10b981", rate: 0.400, statRange: [38, 46], basePA: 74, subPocket: false, pros: [1, 1], flawChance: 0.50, sigLv: 1, manualExp: 3 },
    UNDERCARD: { code: "UNDERCARD", cssKey: "undercard", name: "언더카드", color: "#3b82f6", textColor: "#93c5fd", bgColor: "rgba(59,130,246,0.20)",  borderColor: "#3b82f6", rate: 0.080, statRange: [42, 50], basePA: 81, subPocket: false, pros: [1, 2], flawChance: 0.35, sigLv: 1, manualExp: 5 },
    MAINCARD:  { code: "MAINCARD",  cssKey: "maincard",  name: "메인카드", color: "#a855f7", textColor: "#d8b4fe", bgColor: "rgba(168,85,247,0.22)",  borderColor: "#a855f7", rate: 0.030, statRange: [46, 54], basePA: 88, subPocket: true,  pros: [2, 2], flawChance: 0.25, sigLv: 1, manualExp: 8 },
    TITLE:     { code: "TITLE",     cssKey: "title",     name: "타이틀",   color: "#f59e0b", textColor: "#fde68a", bgColor: "rgba(245,158,11,0.20)",  borderColor: "#f59e0b", rate: 0.010, statRange: [50, 58], basePA: 94, subPocket: true,  pros: [2, 2], flawChance: 0.15, sigLv: 2, manualExp: 12 },
    BLACK:     { code: "BLACK",     cssKey: "black",     name: "블랙",     color: "#fbbf24", textColor: "#fef3c7", bgColor: "#0b0f17",                borderColor: "#fbbf24", rate: 0.002, statRange: [54, 62], basePA: 99, subPocket: true,  pros: [2, 3], flawChance: 0.10, sigLv: 2, manualExp: 20 }
  };

  function getTierMetaV110(code) {
    const k = String(code || "LOCAL").toUpperCase();
    return GRADES[k] || GRADES.LOCAL;
  }

  const GRADE_ORDER = ["STREET", "LOCAL", "UNDERCARD", "MAINCARD", "TITLE", "BLACK"];

  // v112: 20개국 글로벌 국적 가중치 테이블 (합계 정확히 100.0%) & 국적 DNA
  // US 18.0 | BR 13.0 | RU 10.5 | KR 9.5 | GB 6.0 | MX 5.5 | AU 4.5 | GE 4.0 | JP 4.0 | FR 3.5
  // CN 3.0  | CA 3.0  | IE 2.5  | PL 2.5 | NZ 2.5 | NG 2.0 | ZA 2.0 | KZ 1.5 | PT 1.5 | MN 1.0
  const COUNTRIES = [
    {
      code: "US", name: "미국", flag: "🇺🇸", color: "#2563eb", weight: 18.0,
      order: "FL",
      dna: { statBias: { WR: 2, STR: 1 }, archBoost: ["HEX_ATHLETE", "BLUE_COLLAR", "CARDIO_MACHINE"] },
      skinWeights: [0.22, 0.20, 0.16, 0.14, 0.10, 0.08, 0.06, 0.04],
      first: ["저스틴", "더스틴", "콜비", "션", "맥스", "라이언", "마이크", "크리스", "케빈", "데릭", "브라이언", "토니"],
      last:  ["게이치", "포이리에", "스트릭랜드", "오말리", "할로웨이", "블레이즈", "루이스", "벨랄", "샌드하겐", "힐", "번즈", "커티스"]
    },
    {
      code: "BR", name: "브라질", flag: "🇧🇷", color: "#22c55e", weight: 13.0,
      order: "FL",
      dna: { statBias: { BJJ: 2, POW: 1 }, archBoost: ["STONE_KICKBOXER", "WILD_CHAOS", "PRIMAL_GRAPPLER"] },
      skinWeights: [0.08, 0.14, 0.20, 0.24, 0.16, 0.10, 0.05, 0.03],
      first: ["찰스", "알렉스", "알레샨드리", "데이비슨", "카를로스", "제앙", "루카스", "마테우스", "페드루", "브루누"],
      last:  ["올리베이라", "페레이라", "판토자", "피게이레두", "프라치스", "실바", "보할류", "모이카노", "번즈", "코스타"]
    },
    {
      code: "RU", name: "러시아", flag: "🇷🇺", color: "#0ea5e9", weight: 10.5,
      order: "FL",
      dna: { statBias: { WR: 2, CRD: 1 }, archBoost: ["CARDIO_MACHINE", "PRIMAL_GRAPPLER", "HEX_ATHLETE"] },
      skinWeights: [0.28, 0.30, 0.22, 0.12, 0.05, 0.02, 0.01, 0.00],
      first: ["이슬람", "마고메드", "샤밀", "표트르", "알렉산더", "드미트리", "니키타", "세르게이", "우마르", "아르만", "무슬림", "이브라힘"],
      last:  ["마카체프", "안칼라예프", "얀", "볼코프", "파블로비치", "누르마고메도프", "차루키안", "치마예프", "모블로예프", "크릴로프", "아스카로프", "살리호프"]
    },
    {
      code: "KR", name: "대한민국", flag: "🇰🇷", color: "#3b82f6", weight: 9.5,
      order: "FL",
      dna: { statBias: { CRD: 2, CHN: 1 }, archBoost: ["VOLUME_STRIKER", "FLASH_POCKET", "BLUE_COLLAR"] },
      skinWeights: [0.24, 0.36, 0.26, 0.11, 0.03, 0.00, 0.00, 0.00],
      first: ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임", "한", "오", "서", "신", "권", "황"],
      last:  ["태산", "도현", "준호", "민수", "진우", "혁준", "승우", "건우", "재원", "지훈", "성민", "호진", "우석", "현우", "대호", "찬혁"]
    },
    {
      code: "GB", name: "영국", flag: "🇬🇧", color: "#1d4ed8", weight: 6.0,
      order: "FL",
      dna: { statBias: { STR: 2, SPD: 1 }, archBoost: ["SNIPER_SOUTHPAW", "NEO_FOOTWORK", "HEX_ATHLETE"] },
      skinWeights: [0.30, 0.28, 0.18, 0.10, 0.06, 0.04, 0.03, 0.01],
      first: ["톰", "리온", "패디", "아놀드", "마이클", "대런", "폴", "루크", "해리", "조지"],
      last:  ["아스피날", "에드워즈", "핌블렛", "앨런", "페이지", "틸", "크레이그", "모카예프", "우드", "쇼어"]
    },
    {
      code: "MX", name: "멕시코", flag: "🇲🇽", color: "#10b981", weight: 5.5,
      order: "FL",
      dna: { statBias: { CHN: 2, CRD: 1 }, archBoost: ["VOLUME_STRIKER", "COMPACT_BOMBER", "LANKY_ZOMBIE"] },
      skinWeights: [0.06, 0.14, 0.26, 0.30, 0.16, 0.06, 0.02, 0.00],
      first: ["브랜든", "야이르", "라울", "디에고", "에드가", "마누엘", "카를로스", "오스카", "페르난도", "마리오"],
      last:  ["모레노", "로드리게스", "로사스", "로페스", "차이레스", "토레스", "에르난데스", "가르시아", "라미레스", "셀라야"]
    },
    {
      code: "AU", name: "호주", flag: "🇦🇺", color: "#eab308", weight: 4.5,
      order: "FL",
      dna: { statBias: { CRD: 1, STR: 1, WR: 1 }, archBoost: ["APE_TANK", "BLUE_COLLAR", "VOLUME_STRIKER"] },
      skinWeights: [0.30, 0.30, 0.20, 0.10, 0.05, 0.03, 0.01, 0.01],
      first: ["잭", "리암", "라클란", "타이슨", "딜런", "알렉스", "댄", "조쉬", "벤", "샘", "코너", "네이선"],
      last:  ["볼카노프스키", "휘태커", "델라 마달레나", "후커", "튜이바사", "머피", "크레이그", "매디슨", "켈리", "브라운", "밀러", "스미스"]
    },
    {
      code: "GE", name: "조지아", flag: "🇬🇪", color: "#f43f5e", weight: 4.0,
      order: "FL",
      dna: { statBias: { CRD: 2, WR: 1 }, archBoost: ["CARDIO_MACHINE", "COMPACT_BOMBER", "APE_TANK"] },
      skinWeights: [0.22, 0.32, 0.26, 0.14, 0.05, 0.01, 0.00, 0.00],
      first: ["일리아", "메랍", "기가", "로만", "구람", "알렉산드레", "바노", "기오르기", "다비트", "레반"],
      last:  ["토푸리아", "드발리쉬빌리", "치카제", "돌리제", "쿠타텔라제", "마카샤라", "벨라키아", "바라미제", "조지아니", "아브라미아"]
    },
    {
      code: "JP", name: "일본", flag: "🇯🇵", color: "#ef4444", weight: 4.0,
      order: "LF",
      dna: { statBias: { SPD: 2, BJJ: 1 }, archBoost: ["FLASH_POCKET", "NEO_FOOTWORK", "COMPACT_KICKER"] },
      skinWeights: [0.26, 0.36, 0.24, 0.11, 0.03, 0.00, 0.00, 0.00],
      first: ["켄타", "타쿠야", "유토", "렌", "하루토", "카즈마", "료", "신지", "다이스케", "히로키", "소타", "케이"],
      last:  ["타카하시", "사토", "스즈키", "와타나베", "이토", "야마모토", "나카무라", "코바야시", "호리구치", "아사쿠라", "모리", "오카다"]
    },
    {
      code: "FR", name: "프랑스", flag: "🇫🇷", color: "#6366f1", weight: 3.5,
      order: "FL",
      dna: { statBias: { STR: 1, SPD: 2 }, archBoost: ["TOWER_SNIPER", "STONE_KICKBOXER", "NEO_FOOTWORK"] },
      skinWeights: [0.20, 0.22, 0.16, 0.12, 0.10, 0.10, 0.06, 0.04],
      first: ["시릴", "브누아", "나수르딘", "앙투안", "루카", "마티유", "플로리안", "쥘리앙", "케빈", "테오"],
      last:  ["간", "생드니", "이마보프", "라파", "르클레르", "로랑", "디알로", "모렐", "뒤부아", "베르나르"]
    },
    {
      code: "CN", name: "중국", flag: "🇨🇳", color: "#dc2626", weight: 3.0,
      order: "LF",
      dna: { statBias: { SPD: 1, POW: 1, CRD: 1 }, archBoost: ["COMPACT_BOMBER", "COMPACT_KICKER", "FLASH_POCKET"] },
      skinWeights: [0.22, 0.34, 0.28, 0.12, 0.04, 0.00, 0.00, 0.00],
      first: ["웨일", "하오", "진", "리", "펑", "준", "밍", "웨이", "타오", "카이", "보", "샤오"],
      last:  ["장", "왕", "리", "류", "천", "양", "자오", "황", "송", "저우", "우", "쉬"]
    },
    {
      code: "CA", name: "캐나다", flag: "🇨🇦", color: "#ef4444", weight: 3.0,
      order: "FL",
      dna: { statBias: { WR: 1, STR: 1, BJJ: 1 }, archBoost: ["HEX_ATHLETE", "BLUE_COLLAR", "STANDARD_ALLROUNDER"] },
      skinWeights: [0.30, 0.30, 0.18, 0.10, 0.05, 0.04, 0.02, 0.01],
      first: ["조르주", "마이크", "찰스", "카일", "에릭", "제이슨", "마크", "타일러", "브랜든", "노아"],
      last:  ["생피에르", "맬롯", "주르댕", "넬슨", "로버트슨", "클라크", "트렘블레이", "가뇽", "부샤르", "고티에"]
    },
    {
      code: "IE", name: "아일랜드", flag: "🇮🇪", color: "#16a34a", weight: 2.5,
      order: "FL",
      dna: { statBias: { STR: 2, POW: 1 }, archBoost: ["SNIPER_SOUTHPAW", "NEO_FOOTWORK", "VOLUME_STRIKER"] },
      skinWeights: [0.42, 0.34, 0.16, 0.06, 0.02, 0.00, 0.00, 0.00],
      first: ["코너", "이안", "리암", "셰인", "패트릭", "킬리언", "데클란", "에이든", "핀", "로리"],
      last:  ["맥그리거", "개리", "오코너", "갤러거", "머피", "번", "월시", "케네디", "브레넌", "도일"]
    },
    {
      code: "PL", name: "폴란드", flag: "🇵🇱", color: "#e11d48", weight: 2.5,
      order: "FL",
      dna: { statBias: { CHN: 1, WR: 2 }, archBoost: ["BLUE_COLLAR", "STONE_KICKBOXER", "BARREL_BRAWLER"] },
      skinWeights: [0.36, 0.34, 0.20, 0.08, 0.02, 0.00, 0.00, 0.00],
      first: ["얀", "마테우스", "마르친", "야쿠브", "바르토시", "토마시", "카밀", "피오트르", "미하우", "파벨"],
      last:  ["블라코비츠", "감롯", "티부라", "렌보츠키", "파비안스키", "코발스키", "노박", "비엔코프스키", "카롤라크", "브조조프스키"]
    },
    {
      code: "NZ", name: "뉴질랜드", flag: "🇳🇿", color: "#06b6d4", weight: 2.5,
      order: "FL",
      dna: { statBias: { STR: 2, SPD: 1 }, archBoost: ["TOWER_SNIPER", "STONE_KICKBOXER", "NEO_FOOTWORK"] },
      skinWeights: [0.18, 0.20, 0.18, 0.18, 0.12, 0.08, 0.04, 0.02],
      first: ["이스라엘", "댄", "카이", "카를로스", "브래드", "저스틴", "셰인", "마크", "루크", "핀"],
      last:  ["아데산야", "후커", "카라프랑스", "울버그", "리델", "타파", "영", "헌트", "네이선", "브룩스"]
    },
    {
      code: "NG", name: "나이지리아", flag: "🇳🇬", color: "#15803d", weight: 2.0,
      order: "FL",
      dna: { statBias: { POW: 2, SPD: 1 }, archBoost: ["EXPLOSIVE_FREAK", "TOWER_SNIPER", "HEX_ATHLETE"] },
      skinWeights: [0.00, 0.00, 0.02, 0.06, 0.16, 0.28, 0.30, 0.18],
      first: ["카마루", "이스라엘", "소디크", "치디", "케네디", "에제", "치부이케", "톨루", "올루와", "엠마누엘"],
      last:  ["우스만", "아데산야", "유수프", "은조쿠아니", "은제추쿠", "오카포", "아데바요", "발로군", "오그부", "아킨"]
    },
    {
      code: "ZA", name: "남아공", flag: "🇿🇦", color: "#ca8a04", weight: 2.0,
      order: "FL",
      dna: { statBias: { POW: 2, CHN: 1 }, archBoost: ["EXPLOSIVE_FREAK", "WILD_CHAOS", "BLUE_COLLAR"] },
      skinWeights: [0.18, 0.18, 0.14, 0.10, 0.10, 0.12, 0.10, 0.08],
      first: ["드리커스", "카메론", "테무", "마크", "데인", "시포", "졸라", "키건", "조안", "타보"],
      last:  ["뒤 플레시", "사이만", "보타", "달비", "프레토리우스", "모코에나", "엔코시", "드 비어", "반 더 메르베", "음발루"]
    },
    {
      code: "KZ", name: "카자흐스탄", flag: "🇰🇿", color: "#0284c7", weight: 1.5,
      order: "FL",
      dna: { statBias: { WR: 1, BJJ: 1, CHN: 1 }, archBoost: ["HEX_ATHLETE", "STONE_KICKBOXER", "COMPACT_BOMBER"] },
      skinWeights: [0.14, 0.26, 0.30, 0.20, 0.08, 0.02, 0.00, 0.00],
      first: ["샤브캇", "아수", "세르게이", "아자트", "누르란", "예르잔", "다리야르", "알마스", "다미르", "베크자트"],
      last:  ["라흐모노프", "알마바예프", "모로조프", "막숨", "이스마굴로프", "아바카로프", "카세노프", "눌르갈리", "투르순", "아흐메토프"]
    },
    {
      code: "PT", name: "포르투갈", flag: "🇵🇹", color: "#16a34a", weight: 1.5,
      order: "FL",
      dna: { statBias: { SPD: 1, STR: 1, POW: 1 }, archBoost: ["FLASH_POCKET", "WILD_CHAOS", "SNIPER_SOUTHPAW"] },
      skinWeights: [0.14, 0.24, 0.26, 0.20, 0.10, 0.04, 0.02, 0.00],
      first: ["마넬", "주앙", "디에구", "티아구", "안드레", "페드루", "하파엘", "곤살루", "미겔", "루이스"],
      last:  ["카페", "페레이라", "실바", "산투스", "올리베이라", "코스타", "멘데스", "알메이다", "로페스", "피레이"]
    },
    {
      code: "MN", name: "몽골", flag: "🇲🇳", color: "#f59e0b", weight: 1.0,
      order: "FL",
      dna: { statBias: { POW: 1, CHN: 2 }, archBoost: ["COMPACT_BOMBER", "BARREL_BRAWLER", "APE_TANK"] },
      skinWeights: [0.10, 0.22, 0.30, 0.26, 0.10, 0.02, 0.00, 0.00],
      first: ["바트", "에르데네", "간볼드", "템울렌", "수흐", "바야르", "오치르", "뭉크", "나랑", "투무르"],
      last:  ["바타르", "볼드", "도르지", "에르덴", "간투가", "하스바타르", "체렌", "자르갈", "오트곤", "수렌"]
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
    const ln = pick(rng, c.last);
    let name;
    if (c.code === "KR") {
      name = fn + ln;
    } else if (c.order === "LF") {
      name = ln + " " + fn;
    } else {
      name = fn + " " + ln;
    }
    return { name, countryCode: c.code, nationality: c.name, flag: c.flag, countryColor: c.color };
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
      pityBlack: 0,
      pityMaincard: 0,
      totalPulls: 0,
      trainingManualExp: 0,
      roster: { LIGHT: [], HEAVY: [] },
      bench: [],
      pendingTray: [],
      hallOfFame: [],
      retiredHistory: [],
      claimedRewards: {}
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
    if (!account.weeklyPullWeekKey) {
      account.weeklyPullWeekKey = getKstSeasonWeekKey();
    }
    if (!Array.isArray(account.hallOfFame)) account.hallOfFame = [];
    if (!Array.isArray(account.retiredHistory)) account.retiredHistory = [];
    if (!account.claimedRewards) account.claimedRewards = {};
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
    TRASH_TALKER: { code: "TRASH_TALKER", name: "트래쉬토커", badgeCls: "trash", desc: "도발·심리전·노가드 제스처에 능한 악동 스타일", trashW: 0.56, respectW: 0.14, cornerW: 0.30 },
    RESPECTFUL:   { code: "RESPECTFUL",   name: "리스펙트형", badgeCls: "respect", desc: "글러브 터치와 상대 존중을 중시하는 스포츠맨", trashW: 0.10, respectW: 0.62, cornerW: 0.28 },
    COLD_BLOOD:   { code: "COLD_BLOOD",   name: "냉혈 승부사", badgeCls: "cold", desc: "감정 흔들림 없이 코너 전술을 수행하는 냉철한 타입", trashW: 0.20, respectW: 0.28, cornerW: 0.52 },
    PASSIONATE:   { code: "PASSIONATE",   name: "열혈 파이터", badgeCls: "passion", desc: "관장·코치와의 교감과 투지로 관중을 깨우는 타입", trashW: 0.26, respectW: 0.26, cornerW: 0.48 },
    SHOWMAN:      { code: "SHOWMAN",      name: "쇼맨",       badgeCls: "showman", desc: "화려한 퍼포먼스와 관중 호응을 즐기는 스타 기질", trashW: 0.46, respectW: 0.22, cornerW: 0.32 }
  };
  const PERSONALITY_CODES = Object.keys(PERSONALITY_TAGS);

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
    if (Number.isFinite(v) && v >= 74) return { code: "STEEL", label: "강철 멘탈", cls: "steel" };
    if (Number.isFinite(v) && v >= 50) return { code: "NORMAL", label: "보통", cls: "normal" };
    return { code: "HOTHEAD", label: "다혈질", cls: "hothead" };
  }

  function computeMentalV109(fighter) {
    const pers = String((fighter && fighter.personality) || "COLD_BLOOD").toUpperCase();
    const arch = String((fighter && fighter.archetypeCode) || "STANDARD_ALLROUNDER").toUpperCase();
    const country = String((fighter && fighter.countryCode) || "KOR").toUpperCase();
    const grade = String((fighter && (fighter.effectiveGrade || fighter.grade)) || "LOCAL").toUpperCase();
    const tier = String((fighter && fighter.tier) || "ROOKIE").toUpperCase();

    const persBase =
      pers === "COLD_BLOOD"   ? 76 :
      pers === "RESPECTFUL"   ? 66 :
      pers === "SHOWMAN"      ? 58 :
      pers === "TRASH_TALKER" ? 55 :
      pers === "PASSIONATE"   ? 44 : 58;

    const archMod = /SNIPER|COUNTER|TECH|IQ|DAGESTAN/.test(arch) ? 4 :
                    /CHAOS|WILD|BRAWL|PRESSURE/.test(arch) ? -3 : 0;

    const gradeMod =
      grade === "BLACK" ? 6 :
      grade === "TITLE" ? 4 :
      grade === "MAINCARD" ? 2 :
      grade === "UNDERCARD" ? 0 : -2;
    const tierMod =
      tier === "CHAMP" || tier === "LEGEND" ? 3 :
      tier === "CONTENDER" || tier === "ELITE" ? 2 : 0;

    // 국적 기반 미세한 개성 분산 (±2 범위, 특정 국적 불공정 편향 없음)
    const cHash = hashFighterSeedV102(`v109c|${country}`);
    const countryFlavor = (cHash % 5) - 2;

    const hSeed = hashFighterSeedV102(`v109m|${(fighter && fighter.id) || ""}|${(fighter && fighter.name) || ""}|${pers}|${arch}`);
    const jitter = (hSeed % 17) - 8; // -8 ~ +8

    return clamp(Math.round(persBase + archMod + gradeMod + tierMod + countryFlavor + jitter), 25, 99);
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
    // v109 비파괴 보충: 기존 저장된 fighter.mental이 있으면 절대 덮어쓰지 않음
    const existingMental = Number(fighter.mental);
    if (Number.isFinite(existingMental)) {
      fighter.mental = clamp(Math.round(existingMental), 25, 99);
      fighter.extStats.MENTAL = fighter.mental;
    } else {
      const mVal = clamp(Math.round(Number(fighter.extStats.MENTAL) || computeMentalV109(fighter)), 25, 99);
      fighter.mental = mVal;
      fighter.extStats.MENTAL = mVal;
    }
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
    "PONYTAIL", "BOX_CUT"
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
      shortsStyle: fighter.grade === "TITLE" || fighter.grade === "BLACK" ? (rng() < 0.5 ? "CHAMP_GOLD" : pick(rng, V112_SHORTS_STYLES)) : pick(rng, V112_SHORTS_STYLES)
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

  function ensureFighterV109Fields(fighter) {
    return ensureFighterV102Fields(fighter);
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
    if (!fighter.inheritedBonus) fighter.inheritedBonus = { STR: 0, SPD: 0, CRD: 0, BJJ: 0, WR: 0, POW: 0, CHN: 0 };
    if (!fighter.inheritedAccum) fighter.inheritedAccum = { STR: 0, SPD: 0, CRD: 0, BJJ: 0, WR: 0, POW: 0, CHN: 0 };
    if (typeof fighter.inheritCount !== "number") fighter.inheritCount = 0;
    ensureFighterV102Fields(fighter);
    return fighter;
  }

  function resetWeeklyPullLimit(account, nextWeekKey = null) {
    const targetKey = nextWeekKey || getKstSeasonWeekKey();
    if (account.weeklyPullWeekKey && account.weeklyPullWeekKey === targetKey) {
      return account;
    }
    account.weeklyPullWeekKey = targetKey;
    account.weeklyPullUsed = 0;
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
      // 10회 보장 시에도 블랙 0.2% 희소성 유지 (메인카드 80% / 타이틀 19.8% / 블랙 0.2%)
      gradeCode = pickWeighted(rng, { MAINCARD: 0.800, TITLE: 0.198, BLACK: 0.002 });
      pityTriggered = "MAINCARD_10_PITY";
    } else {
      const weights = {};
      for (const k of GRADE_ORDER) weights[k] = GRADES[k].rate;
      gradeCode = pickWeighted(rng, weights);
    }

    if (GRADE_ORDER.indexOf(gradeCode) >= GRADE_ORDER.indexOf("MAINCARD")) account.pityMaincard = 0;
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

  function generateFighter({ weightClass, gradeCode, pityTriggered = null, movesDb = null, rng = Math.random, countryCode = null, isAiSparring = false }) {
    const wc = WEIGHT_BASE[weightClass] ? weightClass : "LIGHT";
    const grade = GRADES[gradeCode] || GRADES.STREET;
    const baseBody = WEIGHT_BASE[wc];
    const identity = generateGlobalName(rng, countryCode);
    const cMeta = COUNTRY_MAP[identity.countryCode] || null;
    let archetype;
    if (cMeta && cMeta.dna && Array.isArray(cMeta.dna.archBoost) && rng() < 0.28) {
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
      const baseVal = randInt(rng, grade.statRange[0], grade.statRange[1]);
      const bias = (archetype.statBias && archetype.statBias[k]) || 0;
      const countryBias = (cMeta && cMeta.dna && cMeta.dna.statBias && cMeta.dna.statBias[k]) || 0;
      stats[k] = clamp(baseVal + bias + countryBias, 25, 85);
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
      inheritedBonus: { STR: 0, SPD: 0, CRD: 0, BJJ: 0, WR: 0, POW: 0, CHN: 0 },
      inheritedAccum: { STR: 0, SPD: 0, CRD: 0, BJJ: 0, WR: 0, POW: 0, CHN: 0 },
      inheritCount: 0,
      isAiSparring: Boolean(isAiSparring),
      personality: (() => {
        const idx = Math.floor(rng() * PERSONALITY_CODES.length);
        return PERSONALITY_CODES[idx] || "COLD_BLOOD";
      })(),
      careerStats: createEmptyCareerStatsV102(),
      createdAt: nowIso
    };
    return ensureFighterV102Fields(__created);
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

  function retireFighterCeremony(account, fighterId, nowMs = Date.now()) {
    ensureAccountV95Fields(account);
    if (account.hallOfFame.length >= CONFIG.HOF_MAX_SLOTS) {
      return { ok: false, message: `명예의 전당 슬롯(${CONFIG.HOF_MAX_SLOTS}명)이 가득 찼습니다.` };
    }
    const loc = findFighterLocation(account, fighterId);
    if (!loc) return { ok: false, message: "은퇴식을 진행할 선수를 찾을 수 없습니다." };

    const f = loc.fighter;
    if (loc.area === "roster") account.roster[loc.wc].splice(loc.idx, 1);
    else account.bench.splice(loc.idx, 1);

    const iso = new Date(nowMs).toISOString();
    f.isRetired = true;
    f.retireType = "CEREMONY";
    f.ageAtRetire = computeFighterAge(f, nowMs);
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
      ageAtRetire: f.ageAtRetire,
      wins: f.wins || 0,
      losses: f.losses || 0,
      retireType: "CEREMONY",
      retiredAt: iso
    });

    return {
      ok: true,
      fighter: f,
      message: `${f.name} 은퇴식 완료! 명예의 전당에 영구 헌액되었습니다. (7일마다 뽑기권 +${CONFIG.HOF_WEEKLY_TICKETS}장)`
    };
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
    CONFIG, POCKETS, POCKET_LABEL, WEIGHT_BASE, STAT_KEYS, GRADES, GRADE_ORDER, getTierMetaV110,
    COUNTRIES, COUNTRY_MAP, BLACK_PERKS, ARCHETYPES, TRAITS,
    PERSONALITY_TAGS, getPersonalityMeta, createEmptyCareerStatsV102, ensureFighterV102Fields,
    EXTENDED_STAT_KEYS, EXTENDED_STAT_META, computeExtendedStatsV103, ensureFighterV103Fields,
    computeMentalV109, getMentalLabelV109, ensureFighterV109Fields,
    ensureFighterModeRecords, ensureFighterAppearanceV112, pickWeightedCountry,
    createAccountState, ensureAccountV95Fields, ensureFighterV95Fields,
    resetWeeklyPullLimit, generateGlobalName, generateFighter, rollGradeWithPity, pullFighters,
    computeFighterAge, getAgeCurveModifiers, getEffectiveStats,
    previewEarlyRetirement, retireFighterEarly,
    retireFighterCeremony, getHofClaimStatus, claimHofTickets,
    assignFromTrayToRoster, moveTrayToBench, dismantleRemainingTray,
    applyPotentialDecay, checkPotentialAwakening,
    settlePredictionRankingRewards, settleWeeklyQuizRankingRewards, grantMissionTicket, getIsoWeekKey, getKstSeasonWeekKey
  };
});
