/**
 * ============================================================================
 * MMA GYM MANAGER - COMBAT ENGINE V2 (mma/mma-combat.js)
 * ============================================================================
 * 통합 사양:
 *  - 4단계 스탠딩 포켓(P1~P4) 거리 주도권 싸움 + 7종 그라운드 포지션 전환
 *  - 팔/다리 리치 편차(armDelta / legDelta) × 기술별 reachScale 실시간 보정
 *  - 주특기 포켓(+8% 명중/+10% 위력/+6% 회피) & 보조 포켓(+4%/+5%/+3%)
 *  - 150개 기술(보유 30~36개 + 시그니처 1~3개) 호출, 카프킥/로우킥/바디/출혈 누적
 *  - 18종 체형 고유 보정 + 40종 특성 + 블랙 3종 특전(스위치/스텝/파이트IQ)
 *  - 경기 후 부상·결장·영구 하락·유리턱 + 잠재력 붕괴 이벤트 배열(decayEvents) 반환
 * ============================================================================
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MMACombatEngine = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const POCKETS = ["P1_ULTRA_CLOSE", "P2_CLOSE", "P3_MID_SHORT", "P4_MID_LONG"];
  const POCKET_LABEL = {
    P1_ULTRA_CLOSE: "초근접(클린치)",
    P2_CLOSE: "근접(포켓)",
    P3_MID_SHORT: "중단거리",
    P4_MID_LONG: "중거리(아웃)"
  };

  const POSITION_LABEL = {
    FULL_GUARD: "풀가드",
    HALF_GUARD: "하프가드",
    SIDE_CONTROL: "사이드컨트롤",
    MOUNT: "마운트",
    BACK_CONTROL: "백 컨트롤",
    TURTLE: "터틀",
    LEG_ENTANGLEMENT: "하체 얽힘"
  };

  const WEIGHT_RULES = {
    LIGHT: {
      label: "경량급",
      fatigueAlpha: 0.09,
      koScale: 0.85,
      subScale: 1.15,
      minSuspensionOnKO: 2,
      chinWearChance: 0.20,
      damageToKoThreshold: 105
    },
    HEAVY: {
      label: "중량급",
      fatigueAlpha: 0.18,
      koScale: 1.40,
      subScale: 0.82,
      minSuspensionOnKO: 3,
      chinWearChance: 0.40,
      damageToKoThreshold: 92
    }
  };

  const TACTIC_FOCUS = {
    STRIKE:  { label: "타격 집중",     strikeWeight: 1.55, grappleWeight: 0.65 },
    GRAPPLE: { label: "그래플링 집중", strikeWeight: 0.65, grappleWeight: 1.65 },
    BALANCE: { label: "밸런스",       strikeWeight: 1.00, grappleWeight: 1.00 }
  };

  const TACTIC_PACE = {
    FINISH:   { label: "피니시 집착", offMod: 1.16, defRisk: 1.18, stamCostMod: 1.22, injuryMod: 1.20 },
    DECISION: { label: "안전 판정",   offMod: 0.88, defRisk: 0.84, stamCostMod: 0.84, injuryMod: 0.85 },
    NORMAL:   { label: "표준 페이싱", offMod: 1.00, defRisk: 1.00, stamCostMod: 1.00, injuryMod: 1.00 }
  };

  const STYLE_COUNTERS = {
    PRESSURE_WRESTLE: "OUTFIGHT",
    OUTFIGHT: "COUNTER_FINISH",
    COUNTER_FINISH: "PRESSURE_WRESTLE"
  };

  const FORCED_INJURY_MOD = {
    NONE:         { condCap: 1.05, incomingKoMod: 1.00, injuryMod: 1.00, sevBias: 0 },
    MINOR_FORCED: { condCap: 0.78, incomingKoMod: 1.20, injuryMod: 1.50, sevBias: 25 },
    MAJOR_FORCED: { condCap: 0.72, incomingKoMod: 1.45, injuryMod: 1.50, sevBias: 25 }
  };

  const INJURY_RATE = {
    WIN_QUICK: { LIGHT: 0.15, HEAVY: 0.22 },
    WIN_LONG:  { LIGHT: 0.28, HEAVY: 0.38 },
    LOSS_SUB:  { LIGHT: 0.25, HEAVY: 0.30 },
    LOSS_DEC:  { LIGHT: 0.38, HEAVY: 0.50 },
    LOSS_KO:   { LIGHT: 0.65, HEAVY: 0.85 }
  };

  const INJURY_POOL = {
    MINOR: ["타박상", "눈썹 열상", "코피·미세 부종", "정강이 멍"],
    MODERATE_GENERAL: ["손등 미세 골절", "어깨 인대 염좌", "갈비뼈 금", "발목 인대 손상"],
    MODERATE_KO: ["중등도 뇌진탕", "안면 부종·턱 타박", "코뼈 골절", "고막 손상"],
    MODERATE_SUB: ["어깨 관절 염좌", "팔꿈치 과신전", "무릎 인대 염좌", "손목 염좌"],
    SEVERE_GENERAL: ["십자인대 파열", "안와골절", "손뼈 복합 골절", "반월상 연골 파열"],
    SEVERE_KO: ["중증 뇌진탕", "안와골절", "턱뼈 골절", "경추 디스크 손상"],
    SEVERE_LEG: ["전방십자인대 파열", "정강이뼈 골절", "내측측부인대 손상"]
  };

  const PURSE_TABLE = {
    ROOKIE:    { LIGHT: { show: 200, win: 150, finish: 80 },  HEAVY: { show: 220, win: 180, finish: 150 } },
    CONTENDER: { LIGHT: { show: 400, win: 300, finish: 150 }, HEAVY: { show: 450, win: 350, finish: 280 } },
    RANKER:    { LIGHT: { show: 800, win: 600, finish: 300 }, HEAVY: { show: 900, win: 700, finish: 550 } },
    WORLD:     { LIGHT: { show: 1600, win: 1200, finish: 600 }, HEAVY: { show: 1800, win: 1500, finish: 1100 } }
  };

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round2(v) { return Math.round(v * 100) / 100; }
  function randInt(rng, min, max) { return Math.floor(rng() * (max - min + 1)) + min; }
  function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }

  function hashString(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createRng(seed) {
    if (seed === null || seed === undefined || seed === "") return Math.random;
    let s = typeof seed === "string" ? hashString(seed) : (Number(seed) >>> 0);
    return function () {
      s |= 0;
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pickWeightedItem(rng, items) {
    const total = items.reduce((sum, x) => sum + Math.max(0.01, x.weight), 0);
    let r = rng() * total;
    for (const item of items) {
      r -= Math.max(0.01, item.weight);
      if (r <= 0) return item.value;
    }
    return items[items.length - 1].value;
  }

  function formatTurnTime(turnIdx, turnsPerRound, rng, roundSec = 300) {
    const rSec = Math.max(60, Number(roundSec) || 300);
    const seg = Math.floor(rSec / turnsPerRound);
    const baseSec = (turnIdx - 1) * seg;
    const secTotal = clamp(baseSec + randInt(rng, 8, Math.max(12, seg - 4)), 12, rSec - 2);
    return `${Math.floor(secTotal / 60)}:${String(secTotal % 60).padStart(2, "0")}`;
  }


  // v103: 세부 능력치 10종 계산 및 전투 엔진 연동 헬퍼
  const EXT_STAT_KEYS_V103 = ["TDD","SUB_DEF","SUB_OFF","PWR","R_HAND","L_HAND","R_KICK","L_KICK","VISION","UNORTHODOX"];
  function fallbackExtStatsV103(raw, stats) {
    const s = stats || (raw && raw.stats) || {};
    const str = Number(s.STR) || 55, spd = Number(s.SPD) || 55, crd = Number(s.CRD) || 55;
    const bjj = Number(s.BJJ) || 55, wr = Number(s.WR) || 55, pow = Number(s.POW) || 55, chn = Number(s.CHN) || 55;
    const st = String((raw && raw.body && raw.body.stance) || "ORT").toUpperCase();
    const ob = st === "ORT" ? 4 : (st === "SWI" ? 2 : -2);
    const sb = st === "SOU" ? 4 : (st === "SWI" ? 2 : -2);
    const srcExt = (raw && raw.extStats && typeof raw.extStats === "object") ? raw.extStats : {};
    const defs = {
      TDD: wr * 0.62 + spd * 0.22 + chn * 0.16,
      SUB_DEF: bjj * 0.58 + wr * 0.26 + chn * 0.16,
      SUB_OFF: bjj * 0.76 + spd * 0.24,
      PWR: pow * 0.74 + str * 0.26,
      R_HAND: pow * 0.58 + str * 0.42 + ob,
      L_HAND: pow * 0.58 + str * 0.42 + sb,
      R_KICK: pow * 0.46 + str * 0.30 + spd * 0.24 + ob,
      L_KICK: pow * 0.46 + str * 0.30 + spd * 0.24 + sb,
      VISION: spd * 0.46 + crd * 0.30 + str * 0.24,
      UNORTHODOX: spd * 0.42 + crd * 0.26 + str * 0.32
    };
    const out = {};
    for (const k of EXT_STAT_KEYS_V103) {
      const v = Number(srcExt[k]);
      out[k] = Number.isFinite(v) ? clamp(v, 25, 99) : clamp(Math.round(defs[k] * 10) / 10, 25, 99);
    }
    return out;
  }

  function getEffectiveExtStat(f, key, round) {
    const base = (f && f.extStats && typeof f.extStats[key] === "number") ? f.extStats[key] : 55;
    const fatigueMult = 0.70 + 0.30 * (clamp(f.stamina, 0, 100) / 100);
    let val = base * (f.condition || 1) * fatigueMult;
    if (key === "VISION" && f.damage.HEAD > 40) val *= 0.90;
    if ((key === "R_KICK" || key === "L_KICK") && f.damage.CALF > 25) val *= clamp(1 - f.damage.CALF * 0.005, 0.72, 1.0);
    if (key === "TDD" && f.damage.THIGH > 25) val *= clamp(1 - f.damage.THIGH * 0.004, 0.75, 1.0);
    if (f.mentalPenalty > 0) val -= f.mentalPenalty * 0.6;
    return Math.max(15, val);
  }

  function isUnorthodoxMoveV103(m) {
    if (!m) return false;
    const nm = String(m.name || "");
    const tags = Array.isArray(m.tags) ? m.tags : [];
    if (tags.includes("SPIN") || tags.includes("FLYING") || tags.includes("SHOWTIME") || tags.includes("UNORTHODOX")) return true;
    return /스피닝|백피스트|플라잉|카트휠|쇼타임|토네이도|슈퍼맨|스위치|백킥|힐킥|백엘보|롤링/.test(nm);
  }

  function pickStrikeLimbKeyV103(move, actor) {
    const nm = String((move && move.name) || "");
    const cat = String((move && move.category) || "").toUpperCase();
    const isRear = /크로스|오버핸드|리어|스트레이트|하이킥|바디킥|미들킥|로우킥/.test(nm);
    const isLead = /잽|체크 훅|리드/.test(nm);
    const isSouthpaw = actor && actor.body && actor.body.stance === "SOU";
    if (cat === "KICK") {
      if (/왼|레프트/.test(nm)) return "L_KICK";
      if (/오른|라이트/.test(nm)) return "R_KICK";
      if (isLead) return isSouthpaw ? "R_KICK" : "L_KICK";
      return isSouthpaw ? "L_KICK" : "R_KICK";
    }
    if (/왼|레프트/.test(nm)) return "L_HAND";
    if (/오른|라이트/.test(nm)) return "R_HAND";
    if (isLead) return isSouthpaw ? "R_HAND" : "L_HAND";
    if (isRear) return isSouthpaw ? "L_HAND" : "R_HAND";
    return "PWR";
  }

  function createRuntimeFighter(raw, side, movesMap, allMoves, isBigMatch) {
    const traits = new Set(Array.isArray(raw.traits) ? raw.traits : []);
    const forcedKey = FORCED_INJURY_MOD[raw.forcedInjury] ? raw.forcedInjury : "NONE";
    const forcedCfg = FORCED_INJURY_MOD[forcedKey];

    let cond = typeof raw.condition === "number" ? raw.condition : 1.0;
    if (cond < 1.0 && traits.has("T_M07")) cond = 1.0 - (1.0 - cond) * 0.5;
    cond = Math.min(cond, forcedCfg.condCap);

    const stats = {};
    for (const k of ["STR", "SPD", "CRD", "BJJ", "WR", "POW", "CHN"]) {
      const base = (raw.stats && raw.stats[k]) || 50;
      stats[k] = clamp(base + (isBigMatch && traits.has("T_M08") ? 4 : 0), 1, 100);
    }

    let moveList = [];
    if (Array.isArray(raw.moves) && raw.moves.length > 0) {
      moveList = raw.moves.map(id => movesMap.get(id)).filter(Boolean);
    }
    if (moveList.length < 10) moveList = allMoves.slice(0, Math.min(30, allMoves.length));

    const sigSet = new Set();
    if (raw.signatureMove) sigSet.add(raw.signatureMove);
    if (Array.isArray(raw.signatureMoves)) raw.signatureMoves.forEach(id => { if (id) sigSet.add(id); });

    const focusKey = (raw.tactic && TACTIC_FOCUS[raw.tactic.focus]) ? raw.tactic.focus : "BALANCE";
    const paceKey = (raw.tactic && TACTIC_PACE[raw.tactic.pace]) ? raw.tactic.pace : "NORMAL";
    const style = (raw.tactic && raw.tactic.style) || "BALANCED";
    let scouting = Number((raw.tactic && raw.tactic.scoutingBonus) || 0);
    if (traits.has("T_M11")) scouting += 1;
    if (raw.blackPerk === "APEX_FIGHT_IQ") scouting = 3;
    scouting = clamp(scouting, 0, 3);

    const koThreshold = traits.has("T_F08") ? 3 : 5;

    return {
      side,
      id: raw.id || side,
      name: raw.name || `파이터 ${side}`,
      tier: raw.tier || "ROOKIE",
      grade: raw.grade || "LOCAL",
      archetypeCode: raw.archetypeCode || "STANDARD_ALLROUNDER",
      body: {
        height: (raw.body && raw.body.height) || 180,
        armReach: (raw.body && raw.body.armReach) || 185,
        legReach: (raw.body && raw.body.legReach) || 105,
        armDelta: (raw.body && typeof raw.body.armDelta === "number") ? raw.body.armDelta : 0,
        legDelta: (raw.body && typeof raw.body.legDelta === "number") ? raw.body.legDelta : 0,
        stance: (raw.body && raw.body.stance) || "ORT"
      },
      specialtyPocket: raw.specialtyPocket || "P3_MID_SHORT",
      subPocket: raw.subPocket || null,
      subPocketMultiplier: typeof raw.subPocketMultiplier === "number" ? raw.subPocketMultiplier : (raw.subPocket ? 1.0 : 0),
      blackPerk: raw.blackPerk || null,
      traits,
      stats,
      extStats: fallbackExtStatsV103(raw, stats),
      condition: cond,
      forcedInjury: forcedKey,
      koLosses: raw.koLosses || 0,
      glassJaw: Boolean((raw.traits && raw.traits.glassJaw) || raw.glassJaw || (raw.koLosses || 0) >= koThreshold),
      tactic: { focusKey, paceKey, style, scouting },
      moves: moveList,
      signatureMove: raw.signatureMove || null,
      signatureMoveSet: sigSet,
      signatureLevel: raw.signatureLevel || 1,
      stamina: 100,
      damage: { HEAD: 0, BODY: 0, THIGH: 0, CALF: 0, KNEE: 0, ARM: 0, NECK: 0 },
      bleeding: false,
      stunTurns: 0,
      nextTurnBonusAcc: 0,
      nextTurnBonusTd: 0,
      nextTurnBonusSub: 0,
      mentalPenalty: 0,
      shinCheckDamage: 0,
      lastMoveId: null,
      statsLog: { strikesLanded: 0, strikesAttempted: 0, takedownsLanded: 0, takedownsAttempted: 0, subAttempts: 0, knockdowns: 0, sigUsed: 0, head: 0, body: 0, leg: 0, ctrlSec: 0, unorthodoxUsed: 0, visionSaves: 0, visionCounters: 0, tdDefended: 0, subDefended: 0 }
    };
  }

  function getEffectiveStat(f, key, round) {
    let val = f.stats[key];
    const fatigueMult = 0.65 + 0.35 * (clamp(f.stamina, 0, 100) / 100);
    val *= f.condition * fatigueMult;

    if (key === "SPD") val *= clamp(1 - f.damage.CALF * 0.0085, 0.55, 1.0);
    if (key === "POW") val *= clamp(1 - f.damage.THIGH * 0.0055, 0.68, 1.0);
    if (key === "WR")  val *= clamp(1 - f.damage.THIGH * 0.0065 - f.damage.KNEE * 0.006, 0.62, 1.0);
    if (key === "STR" && f.bleeding) val *= 0.95;

    if (f.archetypeCode === "EXPLOSIVE_FREAK" && round <= 2 && key === "POW") val *= 1.12;
    if (f.archetypeCode === "APE_TANK" && key === "WR") val += 4;

    if (round === 1 && f.traits.has("T_F02")) val -= 6;
    if (round >= 3 && f.traits.has("T_C03")) val += 6;
    if (f.mentalPenalty > 0) val -= f.mentalPenalty;

    return Math.max(10, val);
  }

  function getPocketModifiers(fighter, currentPocket) {
    if (currentPocket === fighter.specialtyPocket) {
      return { acc: 0.08, dmg: 1.10, evade: 0.06, isMatched: "SPECIALTY" };
    }
    if (fighter.subPocket && currentPocket === fighter.subPocket && fighter.subPocketMultiplier > 0) {
      const m = fighter.subPocketMultiplier;
      return { acc: 0.04 * m, dmg: 1 + 0.05 * m, evade: 0.03 * m, isMatched: "SUB" };
    }
    return { acc: 0, dmg: 1.0, evade: 0, isMatched: "NONE" };
  }

  function getReachAccuracyDelta(fighter, move, locationKey) {
    if (!move.reachScale || move.reachScale[locationKey] === undefined) return 0;
    const scale = move.reachScale[locationKey];
    let delta = 0;
    if (move.limb === "ARM") delta = fighter.body.armDelta;
    else if (move.limb === "LEG") delta = fighter.body.legDelta;
    else return 0;

    let bonus = delta * scale;
    if (fighter.archetypeCode === "TOWER_SNIPER" && locationKey === "P1_ULTRA_CLOSE" && bonus < 0) {
      bonus *= 1.4;
    }
    return clamp(bonus, -0.14, 0.16);
  }

  function getStyleTacticEdge(actor, target, round) {
    let rps = 0;
    if (STYLE_COUNTERS[actor.tactic.style] === target.tactic.style) rps = 2;
    else if (STYLE_COUNTERS[target.tactic.style] === actor.tactic.style) rps = -2;

    if (actor.blackPerk === "APEX_FIGHT_IQ" && round >= 2 && rps <= 0) rps = 2;
    if (target.blackPerk === "APEX_FIGHT_IQ" && round >= 2 && rps > 0) rps = -2;

    const scout = target.blackPerk === "APEX_SWITCH" ? 0 : actor.tactic.scouting;
    return clamp(rps + scout, -5, 5);
  }

  function getPerspectivePosition(groundState, side) {
    if (groundState.position === "LEG_ENTANGLEMENT") return "LEG_ENTANGLEMENT";
    return groundState.topSide === side ? groundState.position : `${groundState.position}_BOTTOM`;
  }

  function applyGroundTransition(combat, actorSide, targetPos, moveId) {
    const oppSide = actorSide === "A" ? "B" : "A";
    if (targetPos === "STANDING") {
      combat.state = "STANDING";
      combat.ground = null;
      combat.pocket = moveId === "M118_GRD_ESC_TECHNICAL_STAND" ? "P3_MID_SHORT" : "P1_ULTRA_CLOSE";
      return;
    }
    combat.state = "GROUND";
    if (targetPos === "LEG_ENTANGLEMENT") {
      combat.ground = { topSide: actorSide, position: "LEG_ENTANGLEMENT" };
    } else if (targetPos.endsWith("_BOTTOM")) {
      combat.ground = { topSide: oppSide, position: targetPos.replace("_BOTTOM", "") };
    } else {
      combat.ground = { topSide: actorSide, position: targetPos };
    }
  }

  function resolvePocketControl(rng, A, B, combat, round, logs) {
    const idxCur = POCKETS.indexOf(combat.pocket);
    const idxA = POCKETS.indexOf(A.specialtyPocket);
    const idxB = POCKETS.indexOf(B.specialtyPocket);

    let scoreA = getEffectiveStat(A, "SPD", round) * 0.55 + getEffectiveStat(A, "WR", round) * 0.30 + A.tactic.scouting * 3;
    let scoreB = getEffectiveStat(B, "SPD", round) * 0.55 + getEffectiveStat(B, "WR", round) * 0.30 + B.tactic.scouting * 3;

    if (A.blackPerk === "APEX_FOOTWORK") scoreA *= 1.25;
    if (B.blackPerk === "APEX_FOOTWORK") scoreB *= 1.25;

    scoreA -= A.damage.CALF * 0.45;
    scoreB -= B.damage.CALF * 0.45;

    const mover = rng() < (scoreA / Math.max(1, scoreA + scoreB)) ? A : B;
    const defender = mover === A ? B : A;
    const desiredIdx = mover === A ? idxA : idxB;

    if (desiredIdx === idxCur) return { pocketChanged: false, advancedBy: null };

    const nextIdx = desiredIdx > idxCur ? idxCur + 1 : idxCur - 1;
    const nextPocket = POCKETS[nextIdx];
    const movingCloser = nextIdx < idxCur;

    if (defender.blackPerk === "APEX_FOOTWORK" && rng() < 0.30) {
      const counterDmg = round2(10 * (getEffectiveStat(defender, "STR", round) / 65));
      mover.damage.HEAD += counterDmg;
      defender.statsLog.strikesLanded += 1;
      logs.push(`  [엘리트 스텝] ${defender.name}가 스텝으로 ${mover.name}의 거리 이동을 흘리며 날카로운 반격타(-${Math.round(counterDmg)})를 꽂습니다!`);
      return { pocketChanged: false, advancedBy: null, blockedByFootwork: true, counterPointsTo: defender.side, counterDmg };
    }

    if (movingCloser && defender.traits.has("T_C05") && rng() < 0.22) {
      const chkDmg = round2(11 * (getEffectiveStat(defender, "POW", round) / 65));
      mover.damage.HEAD += chkDmg;
      defender.statsLog.strikesLanded += 1;
      logs.push(`  [체크 훅] ${mover.name}가 거리를 좁히려는 찰나 ${defender.name}의 체크 훅이 턱에 걸립니다!`);
      return { pocketChanged: false, advancedBy: null, counterPointsTo: defender.side, counterDmg: chkDmg };
    }

    combat.pocket = nextPocket;
    return { pocketChanged: true, advancedBy: movingCloser ? mover.side : null };
  }

  function selectMoveForTurn(rng, actor, target, combat, round) {
    const isStanding = combat.state === "STANDING";
    const perspPos = isStanding ? null : getPerspectivePosition(combat.ground, actor.side);

    let candidates = actor.moves.filter(m => {
      if (isStanding) return m.state === "STANDING" && m.validPockets && m.validPockets.includes(combat.pocket);
      return m.state === "GROUND" && m.validPositions && m.validPositions.includes(perspPos);
    });

    if (candidates.length === 0) candidates = actor.moves.filter(m => m.state === combat.state);
    if (candidates.length === 0) candidates = actor.moves;

    const focus = TACTIC_FOCUS[actor.tactic.focusKey];
    const weighted = candidates.map(m => {
      let w = 1.0;
      const isStrike = m.category === "PUNCH" || m.category === "ELBOW_KNEE" || m.category === "KICK" || m.category === "GROUND_STRIKE";
      w *= isStrike ? focus.strikeWeight : focus.grappleWeight;

      if (isStanding && m.bestPocket === combat.pocket) w *= 1.45;
      if (actor.signatureMoveSet.has(m.id)) w *= 1.55;
      if (m.id === actor.lastMoveId) w *= 0.55;
      if (actor.stamina < 35 && m.staminaCost >= 12) w *= 0.4;

      if (actor.traits.has("T_C04") && m.targetPart === "CALF") w *= 1.8;
      if (actor.traits.has("T_C09") && m.targetPart === "BODY") w *= 1.5;
      if (isUnorthodoxMoveV103(m)) {
        const unx = getEffectiveExtStat(actor, "UNORTHODOX", round);
        w *= clamp(0.45 + (unx / 65) * 1.45, 0.4, 2.8);
      }
      if (actor.blackPerk === "APEX_FIGHT_IQ" && round >= 2) {
        if (target.damage.CALF >= 20 && m.targetPart === "CALF") w *= 1.7;
        if (target.stamina <= 55 && m.category === "SUBMISSION") w *= 1.9;
        if (target.damage.HEAD >= 45 && m.koMultiplier >= 1.3) w *= 1.8;
      }
      return { value: m, weight: w };
    });

    return pickWeightedItem(rng, weighted);
  }

  function calcMoveStatScore(fighter, move, round) {
    let score = 0;
    for (const [k, w] of Object.entries(move.statWeights || { STR: 1 })) {
      score += getEffectiveStat(fighter, k, round) * w;
    }
    return score;
  }

  function executeMove(rng, actor, target, move, combat, round, turnTime, wcRule, logs) {
    const isSig = actor.signatureMoveSet.has(move.id);
    const paceActor = TACTIC_PACE[actor.tactic.paceKey];
    const paceTarget = TACTIC_PACE[target.tactic.paceKey];
    const locationKey = combat.state === "STANDING" ? combat.pocket : "GROUND";

    let stamCost = move.staminaCost * paceActor.stamCostMod;
    if (actor.archetypeCode === "CARDIO_MACHINE") stamCost *= 0.65;
    if (actor.archetypeCode === "EXPLOSIVE_FREAK") stamCost *= 1.15;
    if (actor.traits.has("T_F04")) stamCost *= 1.25;
    actor.stamina = clamp(actor.stamina - stamCost, 0, 100);
    actor.lastMoveId = move.id;

    let switchAmbush = false;
    if (actor.blackPerk === "APEX_SWITCH" && combat.state === "STANDING" && rng() < 0.35) {
      switchAmbush = true;
    }

    const pocketActor = combat.state === "STANDING" ? getPocketModifiers(actor, combat.pocket) : { acc: 0, dmg: 1, evade: 0 };
    const pocketTarget = combat.state === "STANDING" ? getPocketModifiers(target, combat.pocket) : { acc: 0, dmg: 1, evade: 0 };
    const reachDelta = getReachAccuracyDelta(actor, move, locationKey);
    const tacticEdge = getStyleTacticEdge(actor, target, round);
    const actorStatScore = calcMoveStatScore(actor, move, round);
    const targetDefScore = combat.state === "STANDING"
      ? (getEffectiveStat(target, "SPD", round) * 0.5 + getEffectiveStat(target, "STR", round) * 0.5)
      : (getEffectiveStat(target, "BJJ", round) * 0.55 + getEffectiveStat(target, "WR", round) * 0.45);

    let acc = move.baseAccuracy
      + (actorStatScore - targetDefScore) * 0.0045
      + pocketActor.acc
      - pocketTarget.evade
      + reachDelta
      + tacticEdge * 0.012
      + actor.nextTurnBonusAcc;

    if (isSig) acc += 0.10 + (actor.signatureLevel - 1) * 0.02;
    if (switchAmbush) acc += 0.12;
    if (target.blackPerk === "APEX_FOOTWORK" && combat.state === "STANDING") acc -= 0.08;
    if (target.stunTurns > 0) acc += 0.14;

    if (actor.traits.has("T_C04") && move.targetPart === "CALF") acc += 0.12;
    if (actor.traits.has("T_C06") && combat.pocket === "P1_ULTRA_CLOSE" && move.category === "CLINCH_TD") acc += 0.12;
    if (actor.traits.has("T_C11") && target.body.stance === "SOU" && target.blackPerk !== "APEX_SWITCH") acc += 0.10;
    if (actor.traits.has("T_F10") && combat.state === "STANDING") acc += 0.02;
    if (target.traits.has("T_F10") && combat.state === "STANDING") acc += 0.10;
    if (target.traits.has("T_C13") && move.category === "PUNCH" && (combat.pocket === "P2_CLOSE" || combat.pocket === "P3_MID_SHORT")) acc -= 0.12;
    if (actor.archetypeCode === "WILD_CHAOS" && move.tags && (move.tags.includes("ELBOW") || move.tags.includes("SPIN") || move.tags.includes("FLYING"))) acc += 0.07;
    if (actor.archetypeCode === "COMPACT_KICKER" && move.category === "KICK") acc += 0.10;
    if (actor.archetypeCode === "SNIPER_SOUTHPAW" && move.tags && (move.tags.includes("STRAIGHT") || move.tags.includes("COUNTER"))) acc += 0.08;

    actor.nextTurnBonusAcc = 0;
    const sigTag = isSig ? "★[시그니처] " : "";
    const switchTag = switchAmbush ? "[스위치 기습] " : "";

    if (move.category === "PUNCH" || move.category === "ELBOW_KNEE" || move.category === "KICK" || move.category === "GROUND_STRIKE") {
      actor.statsLog.strikesAttempted += 1;
      const finalAcc = clamp(acc, 0.12, 0.93);
      const hit = rng() < finalAcc;

      if (!hit) {
        if (move.targetPart === "CALF" && rng() < 0.28) {
          actor.shinCheckDamage += 1;
          actor.damage.CALF += 6;
          logs.push(`[${round}R ${turnTime}] ${actor.name}의 ${move.name}이 ${target.name}의 정강이 체크에 걸렸습니다! 시전자 정강이에 충격!`);
          return { pointsA: actor.side === "A" ? 0 : 4, pointsB: actor.side === "B" ? 0 : 4 };
        }

        let cRisk = move.counterRisk * paceActor.defRisk * (switchAmbush ? 0.60 : 1.0);
        if (actor.archetypeCode === "WILD_CHAOS") cRisk *= 1.10;
        if (target.traits.has("T_C13") && move.category === "PUNCH") cRisk *= 1.15;
        const tVisionMiss = getEffectiveExtStat(target, "VISION", round);
        cRisk *= clamp(0.78 + (tVisionMiss - 55) * 0.011, 0.65, 1.55);

        if (rng() < clamp(cRisk, 0.05, 0.55)) {
          const cDmg = round2(9 * (getEffectiveStat(target, "STR", round) / 65));
          actor.damage.HEAD += cDmg;
          target.statsLog.strikesLanded += 1;
          target.statsLog.visionCounters = (target.statsLog.visionCounters || 0) + 1;
          const visNote = getEffectiveExtStat(target, "VISION", round) >= 68 ? " (동체 시력 포착!)" : "";
          logs.push(`[${round}R ${turnTime}] ${actor.name}의 ${move.name}이 빗나갔고, ${target.name}가 빈틈을 찔러 카운터를 맞힙니다!${visNote}`);
          return { pointsA: target.side === "A" ? cDmg * 0.9 : 0, pointsB: target.side === "B" ? cDmg * 0.9 : 0 };
        }

        logs.push(`[${round}R ${turnTime}] ${actor.name}가 ${move.name}을 시도했으나 ${target.name}가 회피·가드합니다.`);
        return { pointsA: 0, pointsB: 0 };
      }

      actor.statsLog.strikesLanded += 1;
      if (isSig) actor.statsLog.sigUsed += 1;

      const limbKeyV103 = pickStrikeLimbKeyV103(move, actor);
      const pwrExtV103 = getEffectiveExtStat(actor, "PWR", round);
      const limbExtV103 = getEffectiveExtStat(actor, limbKeyV103, round);
      const powerBlendV103 = pwrExtV103 * 0.55 + limbExtV103 * 0.45;
      const isUnxV103 = isUnorthodoxMoveV103(move);
      if (isUnxV103) actor.statsLog.unorthodoxUsed = (actor.statsLog.unorthodoxUsed || 0) + 1;
      let dmg = move.baseDamage
        * (0.68 + 0.62 * ((getEffectiveStat(actor, "POW", round) * 0.45 + powerBlendV103 * 0.55) / 70))
        * pocketActor.dmg
        * paceActor.offMod
        * (isUnxV103 ? 1.12 : 1.0);

      if (isSig) dmg *= 1.18 + (actor.signatureLevel - 1) * 0.04;
      if (actor.traits.has("T_C02") && round === 1) dmg *= 1.15;
      if (actor.traits.has("T_F10")) dmg *= 1.08;
      if (actor.traits.has("T_C14") && combat.pocket === "P1_ULTRA_CLOSE" && (move.category === "ELBOW_KNEE" || move.category === "PUNCH")) dmg *= 1.16;
      if (target.traits.has("T_C12") && move.category === "GROUND_STRIKE") dmg *= 0.75;
      if (actor.archetypeCode === "COMPACT_BOMBER" && combat.pocket === "P2_CLOSE" && move.category === "PUNCH") dmg *= 1.12;
      if (actor.archetypeCode === "STONE_KICKBOXER" && (move.targetPart === "CALF" || move.category === "ELBOW_KNEE" || (move.tags && move.tags.includes("HOOK")))) dmg *= 1.12;
      if (actor.archetypeCode === "COMPACT_KICKER" && move.category === "KICK") dmg *= 1.15;
      if (actor.archetypeCode === "WILD_CHAOS" && move.tags && (move.tags.includes("ELBOW") || move.tags.includes("SPIN") || move.tags.includes("FLYING"))) dmg *= 1.15;
      if (target.blackPerk === "APEX_FIGHT_IQ" && round >= 2) dmg *= 0.88;

      let extraHitText = "";
      if (actor.archetypeCode === "VOLUME_STRIKER" && move.category === "PUNCH") {
        dmg *= 1.16;
        actor.statsLog.strikesLanded += 1;
        target.stamina = clamp(target.stamina - 3.5, 0, 100);
        extraHitText = " (볼륨 연타 추가 적중!)";
      }

      // v103: 동체 시력(VISION) 피격 데미지 감소 ("보고 맞는다" 롤)
      let visionSavedNote = "";
      const targetVisionV103 = getEffectiveExtStat(target, "VISION", round);
      const visionSaveProb = clamp((targetVisionV103 - 40) * 0.0085, 0.04, 0.46);
      if (rng() < visionSaveProb) {
        const reduceRate = clamp(0.16 + (targetVisionV103 - 45) * 0.0045, 0.14, 0.38);
        dmg *= (1 - reduceRate);
        target.statsLog.visionSaves = (target.statsLog.visionSaves || 0) + 1;
        visionSavedNote = ` [${target.name} 동체 시력으로 보고 맞아 충격 -${Math.round(reduceRate * 100)}%]`;
      }
      const unxTagV103 = isUnxV103 ? "[변칙!] " : "";
      const part = target.damage[move.targetPart] !== undefined ? move.targetPart : "HEAD";
      target.damage[part] += dmg;

      let extraDesc = "";
      if (part === "BODY") {
        const drain = 4 + (actor.traits.has("T_C09") ? 4 : 0);
        target.stamina = clamp(target.stamina - drain, 0, 100);
        extraDesc = " 복부 충격으로 호흡이 거칠어집니다.";
      } else if (part === "CALF") {
        if (actor.traits.has("T_C04")) target.damage.CALF += dmg * 0.45;
        extraDesc = " 종아리 데미지 누적! 스텝이 무뎌집니다.";
      } else if (part === "THIGH") {
        extraDesc = " 허벅지에 묵직한 충격이 쌓입니다.";
      } else if (move.tags && move.tags.includes("ELBOW")) {
        const cutChance = actor.traits.has("T_C14") ? 0.36 : 0.18;
        if (!target.bleeding && rng() < cutChance) {
          target.bleeding = true;
          extraDesc = " 안면에 깊은 열상(출혈)이 발생했습니다!";
        }
      }

      if (combat.state === "STANDING") {
        const idx = POCKETS.indexOf(combat.pocket);
        if (move.id === "M048_KICK_LEAD_TEEP" || move.id === "M057_KICK_SIDE_BODY") combat.pocket = POCKETS[Math.min(3, idx + 1)];
        else if (move.id === "M002_PUNCH_STEP_JAB" || move.id === "M022_PUNCH_SUPERMAN") combat.pocket = POCKETS[Math.max(0, idx - 1)];
      }
      if (move.id === "M001_PUNCH_JAB_STD") actor.nextTurnBonusAcc = 0.06;
      if (move.id === "M004_PUNCH_BODY_JAB") { actor.nextTurnBonusAcc = 0.05; actor.nextTurnBonusTd = 0.07; }
      if (move.id === "M100_GNP_BACK_FLURRY") actor.nextTurnBonusSub = 0.15;

      if (target.traits.has("T_C15") && move.category === "KICK" && (part === "BODY" || part === "THIGH") && combat.state === "STANDING" && rng() < 0.22) {
        applyGroundTransition(combat, target.side, "HALF_GUARD", "KICK_CATCH");
        target.statsLog.takedownsLanded += 1;
        logs.push(`[${round}R ${turnTime}] ${sigTag}${actor.name}의 ${move.name} 적중 직후, ${target.name}가 다리를 낚아채 테이크다운으로 전환합니다!`);
        return { pointsA: actor.side === "A" ? dmg * 0.5 : 8, pointsB: actor.side === "B" ? dmg * 0.5 : 8 };
      }

      let koProb = 0;
      const chinEff = getEffectiveStat(target, "CHN", round);
      const forcedCfg = FORCED_INJURY_MOD[target.forcedInjury];

      if (part === "HEAD" && move.koMultiplier > 0) {
        const headRatio = target.damage.HEAD / wcRule.damageToKoThreshold;
        koProb = (0.025 + Math.pow(headRatio, 1.8) * 0.22)
          * move.koMultiplier
          * wcRule.koScale
          * Math.pow(getEffectiveStat(actor, "POW", round) / Math.max(20, chinEff), 1.25)
          * paceTarget.defRisk
          * forcedCfg.incomingKoMod
          * (target.glassJaw ? 1.25 : 1.0);
      } else if (part === "BODY" && target.damage.BODY >= 55 && move.koMultiplier >= 0.65) {
        koProb = ((target.damage.BODY - 45) / 80) * 0.38 * move.koMultiplier;
      } else if ((part === "CALF" || part === "THIGH") && (target.damage.CALF >= 48 || target.damage.THIGH >= 60)) {
        koProb = 0.28;
      }

      if (actor.archetypeCode === "EXPLOSIVE_FREAK" && round <= 2) koProb *= 1.18;
      if (actor.archetypeCode === "VOLUME_STRIKER") koProb *= 0.90;
      if (actor.traits.has("T_C02") && round === 1) koProb *= 1.20;
      if (target.traits.has("T_C01")) koProb *= 0.80;
      if (target.archetypeCode === "BARREL_BRAWLER") koProb *= 0.85;
      if (target.traits.has("T_F02") && round === 1) koProb *= 1.15;
      if (actor.blackPerk === "APEX_FIGHT_IQ" && round >= 2) koProb *= 1.22;
      if (target.blackPerk === "APEX_FIGHT_IQ" && round >= 2) koProb *= 0.75;
      if (actor.traits.has("T_C10") && actor.damage.HEAD > target.damage.HEAD + 15) koProb *= 1.18;

      if (visionSavedNote) koProb *= 0.65;
      if (koProb > 0 && rng() < clamp(koProb, 0, 0.72)) {
        const koType = part === "BODY" ? "바디 샷 TKO" : (part === "CALF" || part === "THIGH") ? "레그 데미지 TKO" : "KO/TKO";
        logs.push(`[${round}R ${turnTime}] ${sigTag}${switchTag}${actor.name}의 ${move.name} 정타! ${target.name}가 쓰러지며 심판이 경기를 중단합니다! (${koType})`);
        return { finished: true, winner: actor.side, method: "KO/TKO", finishTime: turnTime, finishMove: move.name };
      }

      if (part === "HEAD" && dmg >= 19 && rng() < 0.24) {
        target.stunTurns = 1;
        actor.statsLog.knockdowns += 1;
        logs.push(`[${round}R ${turnTime}] ${sigTag}${switchTag}다운! ${actor.name}의 ${move.name}이 정확히 꽂히며 ${target.name}가 크게 흔들립니다!${extraHitText}`);
        return { pointsA: actor.side === "A" ? dmg + 14 : 0, pointsB: actor.side === "B" ? dmg + 14 : 0 };
      }

      logs.push(`[${round}R ${turnTime}] ${sigTag}${switchTag}${unxTagV103}${actor.name}, ${move.name} 적중!${extraHitText}${extraDesc}${visionSavedNote}`);
      return { pointsA: actor.side === "A" ? dmg : 0, pointsB: actor.side === "B" ? dmg : 0 };
    }

    if (move.category === "CLINCH_TD") {
      actor.statsLog.takedownsAttempted += 1;
      let tdChance = acc + actor.nextTurnBonusTd;
      actor.nextTurnBonusTd = 0;
      if (actor.archetypeCode === "HEX_ATHLETE") tdChance += 0.08;
      if (actor.archetypeCode === "CARDIO_MACHINE") tdChance += 0.07;
      const tddTargetV103 = getEffectiveExtStat(target, "TDD", round);
      tdChance += (getEffectiveStat(actor, "WR", round) - tddTargetV103) * 0.0045;

      if (rng() < clamp(tdChance, 0.14, 0.90)) {
        if (move.landPosition) {
          actor.statsLog.takedownsLanded += 1;
          applyGroundTransition(combat, actor.side, move.landPosition, move.id);
          if (move.baseDamage > 0) target.damage.BODY += move.baseDamage;
          target.stamina = clamp(target.stamina - 4, 0, 100);
          if (move.id === "M085_TD_SNAPDOWN") actor.nextTurnBonusSub = 0.12;
          logs.push(`[${round}R ${turnTime}] ${sigTag}${actor.name}의 ${move.name} 성공! 그라운드 [${POSITION_LABEL[combat.ground.position]}] 돌입!`);
          return { pointsA: actor.side === "A" ? 11 + move.baseDamage : 0, pointsB: actor.side === "B" ? 11 + move.baseDamage : 0 };
        }
        combat.pocket = "P1_ULTRA_CLOSE";
        target.stamina = clamp(target.stamina - 4, 0, 100);
        actor.nextTurnBonusAcc = 0.10;
        logs.push(`[${round}R ${turnTime}] ${sigTag}${actor.name}가 ${move.name}으로 케이지 초근접 주도권을 완전히 장악합니다.`);
        return { pointsA: actor.side === "A" ? 7 : 0, pointsB: actor.side === "B" ? 7 : 0 };
      }

      target.statsLog.tdDefended = (target.statsLog.tdDefended || 0) + 1;
      logs.push(`[${round}R ${turnTime}] ${actor.name}가 ${move.name}을 시도했으나 ${target.name}가 스프롤로 깔끔히 방어합니다.`);
      return { pointsA: target.side === "A" ? 4 : 0, pointsB: target.side === "B" ? 4 : 0 };
    }

    if (move.category === "GROUND_TRANSITION") {
      let transChance = acc;
      if (move.targetPart === "ESCAPE" && actor.traits.has("T_C08")) transChance += 0.18;
      if (move.targetPart === "ESCAPE" && actor.traits.has("T_F09")) transChance -= 0.15;
      if (move.targetPart === "POSITION" && target.traits.has("T_C12")) transChance -= 0.12;

      if (rng() < clamp(transChance, 0.15, 0.90)) {
        applyGroundTransition(combat, actor.side, move.targetPosition, move.id);
        if (move.id === "M107_GRD_TRANS_MOUNT_TO_BACK") actor.nextTurnBonusSub = 0.12;
        const posName = combat.state === "STANDING" ? `스탠딩(${POCKET_LABEL[combat.pocket]})` : `[${POSITION_LABEL[combat.ground.position]}]`;
        logs.push(`[${round}R ${turnTime}] ${sigTag}${actor.name}, ${move.name} 성공! 국면이 ${posName}으로 전환됩니다.`);
        return { pointsA: actor.side === "A" ? 8 : 0, pointsB: actor.side === "B" ? 8 : 0 };
      }

      logs.push(`[${round}R ${turnTime}] ${actor.name}가 ${move.name}을 시도했으나 ${target.name}가 무게중심으로 눌러 막아냅니다.`);
      return { pointsA: target.side === "A" ? 3 : 0, pointsB: target.side === "B" ? 3 : 0 };
    }

    if (move.category === "SUBMISSION") {
      actor.statsLog.subAttempts += 1;
      const bjjActor = getEffectiveStat(actor, "BJJ", round) * 0.45 + getEffectiveExtStat(actor, "SUB_OFF", round) * 0.55;
      const bjjTarget = getEffectiveStat(target, "BJJ", round) * 0.45 + getEffectiveExtStat(target, "SUB_DEF", round) * 0.55;
      const fatigueFactor = 1 + (100 - target.stamina) / 110;

      let subChance = (move.baseAccuracy * 0.42)
        * (move.subMultiplier || 1.35)
        * wcRule.subScale
        * Math.pow(bjjActor / Math.max(20, bjjTarget), 1.25)
        * fatigueFactor
        + reachDelta
        + actor.nextTurnBonusSub;
      actor.nextTurnBonusSub = 0;

      if (isSig) subChance *= 1.22;
      if (actor.traits.has("T_C07") && target.stamina <= 70) subChance *= 1.25;
      if (target.traits.has("T_F09")) subChance *= 1.15;
      if (actor.archetypeCode === "PRIMAL_GRAPPLER" || actor.archetypeCode === "LANKY_ZOMBIE") subChance *= 1.10;
      if (actor.blackPerk === "APEX_FIGHT_IQ" && round >= 2) subChance *= 1.22;
      if (move.id === "M150_SUB_CALF_SLICER" && target.damage.CALF >= 18) subChance += 0.15;

      if (rng() < clamp(subChance, 0.04, 0.68)) {
        logs.push(`[${round}R ${turnTime}] ${sigTag}서브미션 완성! ${actor.name}가 ${move.name}을 깊게 잠그며 ${target.name}의 탭을 받아냅니다!`);
        return { finished: true, winner: actor.side, method: "SUB", finishTime: turnTime, finishMove: move.name, finishSubType: move.subType };
      }

      target.stamina = clamp(target.stamina - 6, 0, 100);
      logs.push(`[${round}R ${turnTime}] ${actor.name}가 ${move.name}을 시도해 강하게 압박했으나 ${target.name}가 간신히 버텨내며 탈출합니다!`);
      return { pointsA: actor.side === "A" ? 9 : 0, pointsB: actor.side === "B" ? 9 : 0 };
    }

    return { pointsA: 0, pointsB: 0 };
  }

  function buildPostFightReport(rng, f, resultKey, weightClass, wcRule, isWinner, method, isRivalMatch, finishSubType) {
    const pace = TACTIC_PACE[f.tactic.paceKey];
    const forcedCfg = FORCED_INJURY_MOD[f.forcedInjury];
    const isKoLoss = resultKey === "LOSS_KO";
    const isSubLoss = resultKey === "LOSS_SUB";

    const pRow = (PURSE_TABLE[f.tier] || PURSE_TABLE.ROOKIE)[weightClass];
    const rMult = isRivalMatch ? 1.5 : 1.0;
    let show = Math.round(pRow.show * rMult);
    let win = isWinner ? Math.round(pRow.win * rMult) : 0;
    let finish = isWinner && (method === "KO/TKO" || method === "SUB") ? pRow.finish : 0;
    if (isWinner && f.traits.has("T_M03")) {
      win = Math.round(win * 1.25);
      finish = Math.round(finish * 1.25);
    }

    let injRate = INJURY_RATE[resultKey][weightClass] * pace.injuryMod * forcedCfg.injuryMod;
    injRate *= 1 + (70 - f.stats.CHN) / 200;
    if (f.traits.has("T_F01")) injRate *= 1.30;
    if (f.shinCheckDamage >= 2) injRate += 0.18;
    if (isSubLoss && finishSubType === "LEG_LOCK") injRate += 0.25;
    injRate = clamp(injRate, 0.01, 0.95);

    const occurred = rng() < injRate;
    const permanentStatDrops = {};
    const addDrop = (k, amt) => { permanentStatDrops[k] = (permanentStatDrops[k] || 0) - amt; };

    let injury = { occurred: false, injuryRate: round2(injRate), severity: "NONE", part: null, suspensionWeeks: 0, rehabCostPerWeek: 0 };

    if (occurred) {
      const sevRoll = rng() * 100 + forcedCfg.sevBias;
      let severity;
      if (weightClass === "HEAVY" && isKoLoss) severity = sevRoll <= 70 ? "MODERATE" : "SEVERE";
      else severity = sevRoll <= 50 ? "MINOR" : sevRoll <= 88 ? "MODERATE" : "SEVERE";

      if (severity === "MINOR") {
        injury = { occurred: true, injuryRate: round2(injRate), severity: "MINOR", part: pick(rng, INJURY_POOL.MINOR), suspensionWeeks: randInt(rng, 0, 1), rehabCostPerWeek: 0 };
      } else if (severity === "MODERATE") {
        const pool = isKoLoss ? INJURY_POOL.MODERATE_KO : isSubLoss ? INJURY_POOL.MODERATE_SUB : INJURY_POOL.MODERATE_GENERAL;
        let cost = randInt(rng, 4, 7) * 50;
        if (f.traits.has("T_M10")) cost = Math.round(cost * 0.6);
        injury = { occurred: true, injuryRate: round2(injRate), severity: "MODERATE", part: pick(rng, pool), suspensionWeeks: randInt(rng, 2, 4), rehabCostPerWeek: cost };
        if (rng() < 0.10) addDrop(rng() < 0.5 ? "CHN" : "SPD", 1);
      } else {
        const pool = (isSubLoss && finishSubType === "LEG_LOCK") || f.shinCheckDamage >= 2
          ? INJURY_POOL.SEVERE_LEG : isKoLoss ? INJURY_POOL.SEVERE_KO : INJURY_POOL.SEVERE_GENERAL;
        let cost = randInt(rng, 10, 16) * 50;
        if (f.traits.has("T_M10")) cost = Math.round(cost * 0.6);
        const majors = weightClass === "HEAVY" ? ["POW", "CHN", "WR", "STR"] : ["SPD", "CRD", "STR", "BJJ"];
        injury = { occurred: true, injuryRate: round2(injRate), severity: "SEVERE", part: pick(rng, pool), suspensionWeeks: randInt(rng, 5, 8), rehabCostPerWeek: cost };
        if (rng() < 0.35) addDrop(pick(rng, majors), randInt(rng, 2, 4));
      }

      if ((severity === "MODERATE" || severity === "SEVERE") && f.traits.has("T_M02")) {
        injury.suspensionWeeks = Math.max(1, injury.suspensionWeeks - 1);
      }
    }

    if (isKoLoss && injury.suspensionWeeks < wcRule.minSuspensionOnKO) {
      injury.suspensionWeeks = wcRule.minSuspensionOnKO;
      if (!injury.occurred) injury.part = "머리(뇌진탕 프로토콜)";
    }

    let koLossesAfter = f.koLosses;
    let glassJaw = f.glassJaw;
    let glassJawNewlyTriggered = false;
    if (isKoLoss) {
      koLossesAfter += 1;
      const chinChance = f.traits.has("T_C01") ? wcRule.chinWearChance * 0.5 : wcRule.chinWearChance;
      if (rng() < chinChance) addDrop("CHN", weightClass === "LIGHT" ? 1 : randInt(rng, 1, 2));
      const limit = f.traits.has("T_F08") ? 3 : 5;
      if (!glassJaw && koLossesAfter >= limit) { glassJaw = true; glassJawNewlyTriggered = true; }
    }

    const decayEvents = [];
    if (injury.severity === "MODERATE") decayEvents.push("INJURY_MODERATE");
    if (injury.severity === "SEVERE") decayEvents.push("INJURY_SEVERE");
    if (f.forcedInjury !== "NONE" && injury.occurred) decayEvents.push("FORCED_REINJURY");
    if (isKoLoss) decayEvents.push("LOSS_KO");
    else if (resultKey === "LOSS_DEC" || resultKey === "LOSS_SUB") decayEvents.push("LOSS_NORMAL");

    return {
      id: f.id,
      name: f.name,
      tier: f.tier,
      resultKey,
      purse: { show, win, finish, total: show + win + finish },
      injury,
      totalSuspensionWeeks: injury.suspensionWeeks,
      permanentStatDrops,
      koLossesAfter,
      glassJaw,
      glassJawNewlyTriggered,
      decayEvents,
      damageTaken: f.damage,
      bleeding: f.bleeding,
      statsLog: f.statsLog
    };
  }

  function simulateMatchV2(rawA, rawB, options = {}) {
    const weightClass = WEIGHT_RULES[options.weightClass] ? options.weightClass : (rawA.weightClass || "LIGHT");
    const wcRule = WEIGHT_RULES[weightClass];
    const totalRounds = options.totalRounds || 3;
    const roundSec = Math.max(60, Number(options.roundSec) || 300);
    const __archPaceV102 = (raw) => {
      const ac = String((raw && raw.archetypeCode) || "");
      const st = (raw && raw.stats) || {};
      let p = 0;
      if (/VOLUME_STRIKER|CARDIO_MACHINE|WILD_CHAOS/.test(ac)) p += 2;
      else if (/BARREL_BRAWLER|COMPACT_BOMBER|EXPLOSIVE_FREAK|HEX_ATHLETE/.test(ac)) p += 1;
      else if (/PRIMAL_GRAPPLER/.test(ac)) p += 0.5;
      if ((Number(st.CRD) || 65) >= 78) p += 1;
      if ((Number(st.SPD) || 65) >= 78) p += 0.5;
      return p;
    };
    const __autoTurnsV102 = Math.max(8, Math.min(14, Math.round(8 + (__archPaceV102(rawA) + __archPaceV102(rawB)) * 0.75 + (((options.seed ? ((Number(options.seed) * 1664525 + 1013904223) >>> 0) / 4294967296 : Math.random())) * 2 - 0.5))));
    const turnsPerRound = options.turnsPerRound || __autoTurnsV102;
    const isRivalMatch = Boolean(options.isRivalMatch);
    const isTitleMatch = totalRounds === 5;
    const movesDb = Array.isArray(options.movesDb) ? options.movesDb : (root.MMA_MOVES_150 || []);
    const rng = createRng(options.seed);

    if (movesDb.length === 0) {
      throw new Error("150개 기술 데이터(movesDb 또는 window.MMA_MOVES_150)가 로드되지 않았습니다.");
    }

    const movesMap = new Map(movesDb.map(m => [m.id, m]));
    const isBigMatch = isRivalMatch || isTitleMatch;
    const A = createRuntimeFighter(rawA, "A", movesMap, movesDb, isBigMatch);
    const B = createRuntimeFighter(rawB, "B", movesMap, movesDb, isBigMatch);

    const logs = [];
    const rounds = [];
    let scoreA = 0, scoreB = 0;
    let winner = "DRAW", method = "DEC", finishRound = totalRounds, finishTime = `${Math.floor(roundSec / 60)}:${String(roundSec % 60).padStart(2, "0")}`, finishMove = null, finishSubType = null;

    logs.push(`=== [${wcRule.label} ${totalRounds}R] ${A.name} (${A.archetypeCode} / ${POCKET_LABEL[A.specialtyPocket]}) vs ${B.name} (${B.archetypeCode} / ${POCKET_LABEL[B.specialtyPocket]}) ===`);
    logs.push(`신체: ${A.name}[팔 ${A.body.armReach}cm·다리 ${A.body.legReach}cm·${A.body.stance}] vs ${B.name}[팔 ${B.body.armReach}cm·다리 ${B.body.legReach}cm·${B.body.stance}]`);
    if (A.blackPerk) logs.push(`★ ${A.name} 블랙 특전 발동: ${A.blackPerk}`);
    if (B.blackPerk) logs.push(`★ ${B.name} 블랙 특전 발동: ${B.blackPerk}`);
    if (isRivalMatch) logs.push("라이벌 매치 성사! 출전·승리 수당 1.5배가 적용됩니다.");

    const combat = { state: "STANDING", pocket: "P3_MID_SHORT", ground: null };

    for (let r = 1; r <= totalRounds; r++) {
      combat.state = "STANDING";
      combat.pocket = "P3_MID_SHORT";
      combat.ground = null;

      if (r >= 3) {
        if (A.traits.has("T_C03")) A.stamina = clamp(A.stamina + 10, 0, 100);
        if (B.traits.has("T_C03")) B.stamina = clamp(B.stamina + 10, 0, 100);
      }

      let rPtsA = 0, rPtsB = 0;
      logs.push(`\n--- ${r}라운드 시작 (${A.name} 체력 ${Math.round(A.stamina)}% vs ${B.name} 체력 ${Math.round(B.stamina)}%) ---`);

      let roundFinished = false;
      for (let t = 1; t <= turnsPerRound; t++) {
        const turnTime = formatTurnTime(t, turnsPerRound, rng, roundSec);

        if (combat.state === "STANDING") {
          const pRes = resolvePocketControl(rng, A, B, combat, r, logs);
          if (pRes.counterPointsTo === "A") rPtsA += pRes.counterDmg;
          if (pRes.counterPointsTo === "B") rPtsB += pRes.counterDmg;
        }

        let initA = getEffectiveStat(A, "SPD", r) + (A.blackPerk === "APEX_FOOTWORK" ? 10 : 0) - (A.stunTurns > 0 ? 18 : 0);
        let initB = getEffectiveStat(B, "SPD", r) + (B.blackPerk === "APEX_FOOTWORK" ? 10 : 0) - (B.stunTurns > 0 ? 18 : 0);
        if (combat.state === "GROUND" && combat.ground) {
          if (combat.ground.topSide === "A") initA += 14;
          else initB += 14;
        }
        const actor = rng() < (initA / Math.max(1, initA + initB)) ? A : B;
        const target = actor === A ? B : A;

        const move = selectMoveForTurn(rng, actor, target, combat, r);
        const turnOut = executeMove(rng, actor, target, move, combat, r, turnTime, wcRule, logs);

        if (A.stunTurns > 0) A.stunTurns -= 1;
        if (B.stunTurns > 0) B.stunTurns -= 1;

        if (turnOut.finished) {
          roundFinished = true;
          winner = turnOut.winner;
          method = turnOut.method;
          finishRound = r;
          finishTime = turnOut.finishTime;
          finishMove = turnOut.finishMove;
          finishSubType = turnOut.finishSubType || null;
          rounds.push({ round: r, finished: true, winner, method, finishTime, finishMove });
          break;
        }

        rPtsA += turnOut.pointsA || 0;
        rPtsB += turnOut.pointsB || 0;
      }

      if (roundFinished) break;

      const gap = rPtsA - rPtsB;
      let sA = 9, sB = 9, rWin = "A";
      if (gap >= 0) {
        rWin = "A"; sA = 10; sB = gap >= 28 ? 8 : 9;
        if (B.traits.has("T_F03")) B.mentalPenalty = 4;
        A.mentalPenalty = 0;
      } else {
        rWin = "B"; sB = 10; sA = gap <= -28 ? 8 : 9;
        if (A.traits.has("T_F03")) A.mentalPenalty = 4;
        B.mentalPenalty = 0;
      }
      scoreA += sA; scoreB += sB;
      rounds.push({ round: r, finished: false, roundWinner: rWin, scoreA: sA, scoreB: sB, pointsA: Math.round(rPtsA), pointsB: Math.round(rPtsB) });
      logs.push(`[${r}R 종료] 라운드 채점: ${rWin === "A" ? A.name : B.name} 우세 (${sA}-${sB})`);

      if (r < totalRounds) {
        const recA = clamp(12 + (A.stats.CRD - 50) * 0.25 - wcRule.fatigueAlpha * 40, 4, 24);
        const recB = clamp(12 + (B.stats.CRD - 50) * 0.25 - wcRule.fatigueAlpha * 40, 4, 24);
        A.stamina = clamp(A.stamina + recA, 10, 100);
        B.stamina = clamp(B.stamina + recB, 10, 100);
      }
    }

    if (method === "DEC") {
      if (scoreA > scoreB) { winner = "A"; logs.push(`\n=== 경기 종료: ${A.name} 판정승 (${scoreA}-${scoreB}) ===`); }
      else if (scoreB > scoreA) { winner = "B"; logs.push(`\n=== 경기 종료: ${B.name} 판정승 (${scoreB}-${scoreA}) ===`); }
      else { winner = "DRAW"; method = "DRAW"; logs.push(`\n=== 경기 종료: 무승부 (${scoreA}-${scoreB}) ===`); }
    } else {
      logs.push(`\n=== 경기 종료: ${winner === "A" ? A.name : B.name} ${finishRound}R ${finishTime} ${method} (${finishMove}) ===`);
    }

    const mapResultKey = side => {
      if (winner === "DRAW") return "LOSS_DEC";
      if (winner === side) return (method === "SUB" || (method === "KO/TKO" && finishRound === 1)) ? "WIN_QUICK" : "WIN_LONG";
      return method === "KO/TKO" ? "LOSS_KO" : method === "SUB" ? "LOSS_SUB" : "LOSS_DEC";
    };

    const reportA = buildPostFightReport(rng, A, mapResultKey("A"), weightClass, wcRule, winner === "A", method, isRivalMatch, finishSubType);
    const reportB = buildPostFightReport(rng, B, mapResultKey("B"), weightClass, wcRule, winner === "B", method, isRivalMatch, finishSubType);

    logs.push("\n[정산 & 메디컬 리포트]");
    for (const rep of [reportA, reportB]) {
      const inj = rep.injury.occurred
        ? `${rep.injury.severity} (${rep.injury.part}) / 결장 ${rep.totalSuspensionWeeks}주`
        : rep.totalSuspensionWeeks > 0 ? `뇌진탕 의무 결장 ${rep.totalSuspensionWeeks}주` : "이상 없음 (0주)";
      const drops = Object.entries(rep.permanentStatDrops).map(([k, v]) => `${k} ${v}`).join(", ");
      logs.push(`- ${rep.name}: 수당 ${rep.purse.total}만 원 | ${inj}${drops ? " | 영구 하락: " + drops : ""}`);
    }

    return {
      weightClass, totalRounds, roundSec, winner,
      winnerName: winner === "A" ? A.name : winner === "B" ? B.name : null,
      method, finishRound, finishTime, finishMove,
      score: { A: scoreA, B: scoreB }, rounds, logs,
      fighters: { A: reportA, B: reportB }
    };
  }

  return { POCKETS, POCKET_LABEL, POSITION_LABEL, WEIGHT_RULES, TACTIC_FOCUS, TACTIC_PACE, simulateMatchV2 };
});
