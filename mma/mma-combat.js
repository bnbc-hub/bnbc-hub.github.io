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
    module.exports = factory(root);
  } else {
    root.MMACombatEngine = factory(root);
  }
})(typeof self !== "undefined" ? self : this, function (root) {
  root = root || (typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : {}));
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
    ROOKIE:    { LIGHT: { show: 256, win: 192, finish: 102 },   HEAVY: { show: 320, win: 262, finish: 218 } },
    CONTENDER: { LIGHT: { show: 400, win: 300, finish: 150 },   HEAVY: { show: 450, win: 350, finish: 280 } },
    RANKER:    { LIGHT: { show: 1180, win: 880, finish: 440 },  HEAVY: { show: 1176, win: 915, finish: 719 } },
    WORLD:     { LIGHT: { show: 2400, win: 1800, finish: 900 }, HEAVY: { show: 2536, win: 2114, finish: 1550 } }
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

    const rawMnt = (raw.stats && typeof raw.stats.MNT === "number")
      ? raw.stats.MNT
      : (typeof raw.mental === "number")
        ? raw.mental
        : (raw.extStats && typeof raw.extStats.MENTAL === "number")
          ? raw.extStats.MENTAL
          : 55;
    const maxStatCap = Math.max(100, Math.min(120, Number(raw.pa) || (String(raw.effectiveGrade || raw.grade || "").toUpperCase() === "LEGEND" ? 120 : (String(raw.effectiveGrade || raw.grade || "").toUpperCase() === "BLACK" ? 105 : 100))));
    const stats = {};
    for (const k of ["STR", "SPD", "CRD", "BJJ", "WR", "POW", "CHN"]) {
      const base = (raw.stats && raw.stats[k]) || 50;
      stats[k] = clamp(base + (isBigMatch && traits.has("T_M08") ? 4 : 0), 1, maxStatCap);
    }
    stats.MNT = clamp(Math.round(rawMnt), 20, maxStatCap);
    if (raw.blackPerk === "APEX_FIGHT_IQ" && stats.MNT < 85) stats.MNT = 85;

    let moveList = [];
    if (Array.isArray(raw.moves) && raw.moves.length > 0) {
      moveList = raw.moves.map(id => movesMap.get(id)).filter(Boolean);
    }
    if (moveList.length < 10) moveList = allMoves.slice(0, Math.min(30, allMoves.length));

    const sigSet = new Set();
    if (raw.signatureMove) sigSet.add(typeof raw.signatureMove === "string" ? raw.signatureMove : raw.signatureMove.moveId);
    if (Array.isArray(raw.signatureMoves)) raw.signatureMoves.forEach(it => {
      const id = typeof it === "string" ? it : (it && (it.moveId || it.id));
      if (id) sigSet.add(id);
    });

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
      personality: raw.personality || "COLD_BLOOD",
      isBigMatch: Boolean(isBigMatch),
      losingStreak: Number(raw.losingStreak || raw.lossStreak || 0),
      returningFromInjury: Boolean(raw.returningFromInjury || (raw.injury && raw.injury.severity && raw.injury.severity !== "NONE")),
      mentalPenalty: 0,
      mentalBuff: 0,
      confidencePenalty: 0,
      shinCheckDamage: 0,
      lastMoveId: null,
      statsLog: { strikesLanded: 0, strikesAttempted: 0, takedownsLanded: 0, takedownsAttempted: 0, subAttempts: 0, knockdowns: 0, sigUsed: 0, head: 0, body: 0, leg: 0, ctrlSec: 0, unorthodoxUsed: 0, visionSaves: 0, visionCounters: 0, tdDefended: 0, subDefended: 0, clutchBonusHits: 0, panicErrors: 0, subMentalEscapes: 0, comebackCounters: 0, mentalHolds: 0, mentalShakes: 0 }
    };
  }

  function getEffectiveStat(f, key, round) {
    let val = f.stats[key];
    const fatigueMult = 0.65 + 0.35 * (clamp(f.stamina, 0, 100) / 100);
    val *= f.condition * fatigueMult;
    if (f.foulDebuff) {
      if (key === "STR" || key === "POW") val *= (1 + (f.foulDebuff.accPenalty || 0));
      if (key === "SPD") val *= (1 + (f.foulDebuff.evadePenalty || 0));
      if (key === "CHN" && f.foulDebuff.chinPenalty) val *= (1 + f.foulDebuff.chinPenalty);
    }

    if (key === "SPD") val *= clamp(1 - f.damage.CALF * 0.0085, 0.55, 1.0);
    if (key === "POW") val *= clamp(1 - f.damage.THIGH * 0.0055, 0.68, 1.0);
    if (key === "WR")  val *= clamp(1 - f.damage.THIGH * 0.0065 - f.damage.KNEE * 0.006, 0.62, 1.0);
    if (key === "STR" && f.bleeding) val *= 0.95;

    if (f.archetypeCode === "EXPLOSIVE_FREAK" && round <= 2 && key === "POW") val *= 1.12;
    if (f.archetypeCode === "APE_TANK" && key === "WR") val += 4;

    if (round === 1 && f.traits.has("T_F02")) val -= 6;
    if (round >= 3 && f.traits.has("T_C03")) val += 6;
    const mnt = (f.stats && typeof f.stats.MNT === "number") ? f.stats.MNT : 55;
    if (f.isBigMatch || round >= 4) {
      if (mnt >= 75) {
        val += Math.round(2 + (mnt - 75) * 0.125);
      } else if (mnt < 48 && (key === "STR" || key === "SPD" || key === "WR" || key === "BJJ")) {
        val -= Math.round(2 + (48 - mnt) * 0.08);
      }
    }
    if (f.mentalBuff > 0) val += f.mentalBuff;
    if (f.mentalPenalty > 0) val -= f.mentalPenalty;
    if (f.confidencePenalty > 0) val -= f.confidencePenalty;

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
        const actorMnt = (actor.stats && actor.stats.MNT) || 55;
        const targetMnt = (target.stats && target.stats.MNT) || 55;
        const actorHpEst = 100 - (actor.damage.HEAD * 0.8 + actor.damage.BODY * 0.45);
        const targetHpEst = 100 - (target.damage.HEAD * 0.8 + target.damage.BODY * 0.45);
        let mntCounterNote = "";
        if (actorHpEst <= 40 && actorMnt < 48) {
          cRisk += 0.12;
          actor.statsLog.panicErrors = (actor.statsLog.panicErrors || 0) + 1;
          mntCounterNote = ` [멘탈 동요! ${actor.name}의 패닉 스윙]`;
        }
        if (targetHpEst <= 40 && targetMnt >= 70) {
          cRisk += clamp((targetMnt - 65) * 0.0033, 0.02, 0.10);
          target.statsLog.comebackCounters = (target.statsLog.comebackCounters || 0) + 1;
          mntCounterNote += ` [클러치 반격! ${target.name}의 침착한 카운터]`;
        }

        if (rng() < clamp(cRisk, 0.05, 0.62)) {
          const cDmg = round2(9 * (getEffectiveStat(target, "STR", round) / 65));
          actor.damage.HEAD += cDmg;
          target.statsLog.strikesLanded += 1;
          target.statsLog.visionCounters = (target.statsLog.visionCounters || 0) + 1;
          const visNote = getEffectiveExtStat(target, "VISION", round) >= 68 ? " (동체 시력 포착!)" : "";
          logs.push(`[${round}R ${turnTime}] ${actor.name}의 ${move.name}이 빗나갔고, ${target.name}가 빈틈을 찔러 카운터를 맞힙니다!${visNote}${mntCounterNote}`);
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

      // v174: 티어 무관 역전 타격 KO 보너스
      const _cbKo174 = (part === "HEAD" && move.koMultiplier > 0)
        ? computeComebackKoBonusV174(actor, target, { coachActive: Boolean(actor.coachCommandActive) })
        : { bonus: 0, triggered: false };
      if (_cbKo174.triggered) koProb += _cbKo174.bonus;

      if (visionSavedNote) koProb *= 0.65;
      const _koCap174 = _cbKo174.triggered ? 0.76 : 0.72;
      if (koProb > 0 && rng() < clamp(koProb, 0, _koCap174)) {
        const koType = part === "BODY" ? "바디 샷 TKO" : (part === "CALF" || part === "THIGH") ? "레그 데미지 TKO" : (_cbKo174.triggered ? "대역전 KO/TKO" : "KO/TKO");
        const cbPrefix = _cbKo174.triggered ? "[역전 드라마!] " : "";
        logs.push(`[${round}R ${turnTime}] ${cbPrefix}${sigTag}${switchTag}${actor.name}의 ${move.name} 정타! ${target.name}가 쓰러지며 심판이 경기를 중단합니다! (${koType})`);
        return { finished: true, winner: actor.side, method: "KO/TKO", finishTime: turnTime, finishMove: move.name, isComebackKo: _cbKo174.triggered };
      }

      const _kdChance174 = _cbKo174.triggered ? 0.34 : 0.24;
      if (part === "HEAD" && dmg >= 19 && rng() < _kdChance174) {
        const tMntKd = (target.stats && target.stats.MNT) || 55;
        let kdNote = "";
        if (tMntKd >= 80 && rng() < 0.45) {
          target.stunTurns = 0;
          target.statsLog.mentalHolds = (target.statsLog.mentalHolds || 0) + 1;
          kdNote = ` [${target.name} 강철 심장! 스턴 즉시 회복·가드 유지]`;
        } else {
          target.stunTurns = (tMntKd < 45 && rng() < 0.35) ? 2 : 1;
          if (target.stunTurns === 2) {
            target.statsLog.panicErrors = (target.statsLog.panicErrors || 0) + 1;
            kdNote = ` [${target.name} 패닉! 회복 지연]`;
          }
        }
        actor.statsLog.knockdowns += 1;
        logs.push(`[${round}R ${turnTime}] ${sigTag}${switchTag}다운! ${actor.name}의 ${move.name}이 정확히 꽂히며 ${target.name}가 크게 흔들립니다!${extraHitText}${kdNote}`);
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

      // v174: 티어 무관 이변 서브미션 보너스
      const _upSub174 = computeUpsetSubBonusV174(actor, target, { coachActive: Boolean(actor.coachCommandActive) });
      if (_upSub174.bonus > 0) subChance += _upSub174.bonus;
      const _subCap174 = _upSub174.triggered ? 0.74 : 0.68;

      if (rng() < clamp(subChance, 0.04, _subCap174)) {
        const upTag = _upSub174.triggered ? "[이변 서브미션!] " : "";
        logs.push(`[${round}R ${turnTime}] ${upTag}${sigTag}서브미션 완성! ${actor.name}가 ${move.name}을 깊게 잠그며 ${target.name}의 탭을 받아냅니다!`);
        return { finished: true, winner: actor.side, method: "SUB", finishTime: turnTime, finishMove: move.name, finishSubType: move.subType, isUpsetSub: _upSub174.triggered };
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

  // ============================================================================
  // v112: 5배 공방 엔진 (라운드당 48~72비트, 7대 멀티비트 시스템, 9종 능동 방어)
  // ============================================================================
  const V112_DEFENSE_TYPES = [
    "HIGH_GUARD", "BODY_GUARD", "PARRY", "SLIP", "WEAVE",
    "PULL_BACK", "BACKSTEP", "SHIN_CHECK", "KICK_CATCH"
  ];

  const V112_SUB_NAMES = [
    { id: "SUB_RNC", name: "리어네이키드 초크", type: "CHOKE", pos: ["BACK_CONTROL", "TURTLE"] },
    { id: "SUB_ARMBAR", name: "암바", type: "ARM_LOCK", pos: ["MOUNT", "FULL_GUARD", "SIDE_CONTROL"] },
    { id: "SUB_TRIANGLE", name: "트라이앵글 초크", type: "CHOKE", pos: ["FULL_GUARD", "HALF_GUARD"] },
    { id: "SUB_DARCE", name: "다스 초크", type: "CHOKE", pos: ["TURTLE", "SIDE_CONTROL", "HALF_GUARD"] },
    { id: "SUB_GUILLOTINE", name: "길로틴 초크", type: "CHOKE", pos: ["FULL_GUARD", "TURTLE"] },
    { id: "SUB_KIMURA", name: "키무라 락", type: "ARM_LOCK", pos: ["SIDE_CONTROL", "HALF_GUARD"] },
    { id: "SUB_HEELHOOK", name: "힐훅", type: "LEG_LOCK", pos: ["LEG_ENTANGLEMENT"] },
    { id: "SUB_ARM_TRIANGLE", name: "암 트라이앵글 초크", type: "CHOKE", pos: ["MOUNT", "SIDE_CONTROL", "HALF_GUARD"] }
  ];

  function formatSecV112(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function pickMoveByCategoryV112(rng, actor, pocket, categories, state) {
    const pool = actor.moves.filter(m => {
      if (!m) return false;
      const inState = state === "GROUND"
        ? (m.state === "GROUND" || m.category === "GNP" || m.category === "SUB" || m.category === "PASS" || m.category === "ESCAPE")
        : (m.state !== "GROUND");
      if (!inState) return false;
      if (categories && categories.length > 0 && !categories.includes(m.category)) return false;
      if (pocket && Array.isArray(m.pockets) && m.pockets.length > 0 && !m.pockets.includes(pocket)) return false;
      return true;
    });
    const recent = Array.isArray(actor.recentMoveIds) ? actor.recentMoveIds : [];
    const fresh1 = pool.filter(m => !recent.includes(m.id));
    if (fresh1.length > 0) {
      const chosen = pick(rng, fresh1);
      if (!Array.isArray(actor.recentMoveIds)) actor.recentMoveIds = [];
      actor.recentMoveIds.push(chosen.id);
      if (actor.recentMoveIds.length > 3) actor.recentMoveIds.shift();
      return chosen;
    }
    if (pool.length > 0) {
      const chosen = pick(rng, pool);
      if (!Array.isArray(actor.recentMoveIds)) actor.recentMoveIds = [];
      actor.recentMoveIds.push(chosen.id);
      if (actor.recentMoveIds.length > 3) actor.recentMoveIds.shift();
      return chosen;
    }
    // Fallback ignoring pocket
    const pool2 = actor.moves.filter(m => m && (!categories || categories.includes(m.category)));
    const fresh2 = pool2.filter(m => !recent.includes(m.id));
    if (fresh2.length > 0) {
      const chosen = pick(rng, fresh2);
      if (!Array.isArray(actor.recentMoveIds)) actor.recentMoveIds = [];
      actor.recentMoveIds.push(chosen.id);
      if (actor.recentMoveIds.length > 3) actor.recentMoveIds.shift();
      return chosen;
    }
    if (pool2.length > 0) return pick(rng, pool2);
    return actor.moves.length > 0 ? pick(rng, actor.moves) : { id: "M_JAB", name: "잽", category: "STRIKE", target: "HEAD", limb: "ARM", power: 1.0, acc: 0.72, sigEligible: false };
  }

  // ==========================================================================
  // v117-Step1: UFC 통합 룰 반칙 8종 (2024년 11월 개정 반영: 12-6 엘보우 합법화 → 제외!)
  // ==========================================================================
  const UFC_FOULS_V117 = [
    { code: "EYE_POKE",            name: "아이포크 (눈 찌르기)",   severe: true,  recoveryType: "EYE_POKE",     baseDeductionChance: 0.42 },
    { code: "HEADBUTT",            name: "버팅 (헤드벗)",           severe: true,  recoveryType: "HEADBUTT",     baseDeductionChance: 0.40 },
    { code: "GROIN_STRIKE",        name: "로블로 (급소 타격)",      severe: true,  recoveryType: "GROIN_STRIKE", baseDeductionChance: 0.35 },
    { code: "FENCE_GRAB",          name: "펜스 그랩 (철창 잡기)",   severe: false, recoveryType: null,           baseDeductionChance: 0.28 },
    { code: "BACK_OF_HEAD",        name: "후두부 타격",             severe: true,  recoveryType: null,           baseDeductionChance: 0.45 },
    { code: "GLOVE_SHORTS_GRAB",   name: "글러브·트렁크 잡기",      severe: false, recoveryType: null,           baseDeductionChance: 0.22 },
    { code: "ILLEGAL_GROUND_KNEE", name: "그라운드 두부 니킥",      severe: true,  recoveryType: null,           baseDeductionChance: 0.55 },
    { code: "MOUTHPIECE_SPIT",     name: "마우스피스 고의 뱉기",    severe: false, recoveryType: null,           baseDeductionChance: 0.50 }
  ];

  function resolveFoulProfileCombatV117(raw) {
    if (raw && raw.foulProfile && raw.foulProfile.foulTendency && raw.foulProfile.grievanceLevel) {
      return raw.foulProfile;
    }
    const p = (raw && raw.personality) || "COLD_BLOOD";
    if (p === "DIRTY_VETERAN") return { foulTendency: "DIRTY", grievanceLevel: "HIGH" };
    if (p === "TRASH_TALKER") return { foulTendency: "OPPORTUNISTIC", grievanceLevel: "MID" };
    return { foulTendency: "CLEAN", grievanceLevel: "MID" };
  }

  function getFoulRatePerRoundV117(tendency, isLosing) {
    if (tendency === "DIRTY") return isLosing ? 0.120 : 0.095;
    if (tendency === "OPPORTUNISTIC") return isLosing ? 0.032 : 0.020;
    return 0.006; // CLEAN: ~0.6%/R (~1.5% per 3R incl. early finishes)
  }

  function getVictimRecoveryV117(grievanceLevel, foulCode, rng) {
    const g = String(grievanceLevel || "MID").toUpperCase();
    if (g === "HIGH") {
      const recPct = Math.round(75 + rng() * 15); // 75~90%
      return {
        grievanceLevel: "HIGH",
        recoveryPct: recPct,
        accPenalty: -0.02,
        evadePenalty: 0,
        visionPenalty: 0,
        staminaRecover: 5 + Math.round(rng() * 3), // +5~8%
        deductionBonusChance: 0.15,
        crowdLevel: 2,
        persistsNextRound: false,
        note: `회복 시간 충분히 활용(${recPct}% 회복), 스태미나 회복, 심판 감점 압박(+15%p)`
      };
    }
    if (g === "LOW") {
      const recPct = Math.round(25 + rng() * 17); // 25~42%
      const isEye = foulCode === "EYE_POKE";
      const isHead = foulCode === "HEADBUTT";
      return {
        grievanceLevel: "LOW",
        recoveryPct: recPct,
        accPenalty: isEye ? -0.095 : (isHead ? -0.05 : -0.03),
        evadePenalty: isEye ? -0.07 : (isHead ? -0.07 : -0.02),
        visionPenalty: isEye ? -12 : 0,
        chinPenalty: isHead ? -0.07 : 0,
        staminaRecover: 1,
        deductionBonusChance: 0,
        crowdLevel: 3,
        persistsNextRound: true,
        note: isEye
          ? `투혼 재개(${recPct}% 회복) — 시야 흐림(명중 -9.5%, 회피 -7%, VISION -12)이 다음 라운드 초반까지 지속`
          : (isHead ? `투혼 재개(${recPct}% 회복) — 어지럼·출혈(턱/회피 -7%)이 다음 라운드 초반까지 지속` : `투혼 재개(${recPct}% 회복) — 급소 통증 잔존`)
      };
    }
    // MID
    const recPct = Math.round(52 + rng() * 16); // 52~68%
    return {
      grievanceLevel: "MID",
      recoveryPct: recPct,
      accPenalty: -0.04,
      evadePenalty: -0.03,
      visionPenalty: 0,
      staminaRecover: 3,
      deductionBonusChance: 0,
      crowdLevel: 1,
      persistsNextRound: false,
      note: `침착 확인 후 재개(${recPct}% 회복), 해당 라운드 경미 디버프(명중 -4%, 회피 -3%)`
    };
  }

  // v118: 파이터 실제 대화 & 상대 관장/코치(PIN 유저) 언급 생성기
  const V118_DIALOGUE_FALLBACK = {
    COLD_BLOOD: { label: "냉혈 승부사", self: ["\"감정 빼. 거리만 보면 끝나.\"", "\"움직임이 다 읽힌다.\""], coachCall: ["\"{coach} 관장님, 저 선수 리듬이 무너졌네요.\""] },
    PASSIONATE: { label: "열혈 파이터", self: ["\"이 정도론 안 쓰러져! 더 들어와!!\"", "\"저희 관장님 작전 그대로 들어갔습니다!\""], coachCall: ["\"{coach} 관장님! 보고 계십니까? 아직 안 끝났습니다!\""] },
    SHOWMAN: { label: "쇼맨", self: ["\"관중들 소리 질러! 이제 쇼타임이야!\"", "\"방금 각도 예술이지 않았어?\""], coachCall: ["\"{coach} 관장님, 지금 표정 굳으셨는데요?\""] },
    TRASH_TALKER: { label: "트래쉬토커", self: ["\"그게 펀치냐? 이미 멘탈 나갔지?\"", "\"턱 자꾸 열리는데 고맙게 받을게.\""], coachCall: ["\"{coach} 관장님, 선수 가드 내려간 거 안 보이세요?\""] },
    RESPECTFUL: { label: "리스펙트형", self: ["\"좋은 펀치입니다. 끝까지 멋지게 붙어봅시다.\"", "\"코너 지시 지키며 정정당당히 가겠습니다.\""], coachCall: ["\"{coach} 관장님, 훌륭한 선수와 붙어 영광입니다.\""] },
    DIRTY_VETERAN: { label: "더티 베테랑", self: ["\"심판님, 그건 그냥 실수지 고의 아닙니다~\"", "\"노련함이 뭔지 제대로 보여줄게.\""], coachCall: ["\"{coach} 관장님, 너무 항의하지 마세요. 원래 이런 거죠.\""] }
  };
  function buildFighterDialogueV118(speaker, oppCoachName, matchMode, rng, forceCoach = false) {
    const pCode = String((speaker && speaker.personality) || "COLD_BLOOD").toUpperCase();
    const extPool = (typeof root !== "undefined" && root.MMAContentEngine && root.MMAContentEngine.V118_FIGHTER_DIALOGUE_POOL) || null;
    const pool = (extPool && extPool[pCode]) || V118_DIALOGUE_FALLBACK[pCode] || V118_DIALOGUE_FALLBACK.COLD_BLOOD;
    const hasRealCoach = Boolean(oppCoachName && !String(oppCoachName).includes("AI"));
    const useCoach = forceCoach || (hasRealCoach ? rng() < 0.55 : rng() < 0.25);
    const coachLabel = hasRealCoach
      ? String(oppCoachName).replace(/\s*관장.*$/, "").trim()
      : "AI 코치";
    let quote = "";
    let targetLabel = "";
    if (useCoach) {
      const tpl = pool.coachCall[Math.floor(rng() * pool.coachCall.length)] || pool.coachCall[0];
      quote = hasRealCoach
        ? tpl.replace(/\{coach\}/g, coachLabel)
        : tpl.replace(/\{coach\}\s*관장님/g, "AI 코치님").replace(/\{coach\}/g, "AI 코치");
      targetLabel = hasRealCoach ? `상대 관장 ${coachLabel} 쪽을 바라보며` : "상대 코너 AI 코치를 향해";
    } else {
      quote = pool.self[Math.floor(rng() * pool.self.length)] || pool.self[0];
      targetLabel = matchMode === "CASUAL_SPARRING" ? "링 중앙에서" : "상대를 노려보며";
    }
    const text = `[대사] ${speaker.name} [${pool.label}] → (${targetLabel}) ${quote}`;
    return { pCode, pLabel: pool.label, coachLabel: useCoach ? coachLabel : null, targetLabel, quote, text };
  }

  function simulateMatchV2(rawA, rawB, options = {}) {
    const weightClass = WEIGHT_RULES[options.weightClass] ? options.weightClass : (rawA.weightClass || "LIGHT");
    const wcRule = WEIGHT_RULES[weightClass];
    const totalRounds = options.totalRounds || 3;
    const roundSec = Math.max(60, Number(options.roundSec) || 300);
    const isRivalMatch = Boolean(options.isRivalMatch);
    const isTitleMatch = totalRounds === 5;
    const movesDb = Array.isArray(options.movesDb) ? options.movesDb : (root.MMA_MOVES_150 || []);
    const rng = createRng(options.seed);

    if (movesDb.length === 0) {
      throw new Error("150개 기술 데이터(movesDb 또는 window.MMA_MOVES_150)가 로드되지 않았습니다.");
    }

    const coachNameA = options.coachNameA || (rawA && rawA.gymName) || null;
    const coachNameB = options.coachNameB || (rawB && rawB.gymName) || null;
    const matchMode = options.matchMode || "BB_LIVE";
    const movesMap = new Map(movesDb.map(m => [m.id, m]));
    const isBigMatch = isRivalMatch || isTitleMatch;
    const A = createRuntimeFighter(rawA, "A", movesMap, movesDb, isBigMatch);
    const B = createRuntimeFighter(rawB, "B", movesMap, movesDb, isBigMatch);

    // v179: 성장·업셋 4종 실효 보정 (상성 카운터/시너지 콤보/리벤지 각성/피크 폼, 엄격 캡핑)
    const _gr179 = root.MMAGrowthV179 || null;
    if (_gr179 && typeof _gr179.computeGrowthCombatModsV179 === "function") {
      const _gA = _gr179.computeGrowthCombatModsV179(A, B, { currentWeekNumber: options.currentWeekNumber || 1 });
      const _gB = _gr179.computeGrowthCombatModsV179(B, A, { currentWeekNumber: options.currentWeekNumber || 1 });
      if (_gA.atkBonus > 0 && A.stats) { A.stats.STR = Math.min(99, (A.stats.STR || 50) * (1 + _gA.atkBonus)); A.stats.POW = Math.min(99, (A.stats.POW || 50) * (1 + _gA.atkBonus * 0.6)); }
      if (_gA.defBonus > 0 && A.stats) { A.stats.CHN = Math.min(99, (A.stats.CHN || 50) * (1 + _gA.defBonus)); A.stats.SPD = Math.min(99, (A.stats.SPD || 50) * (1 + _gA.defBonus * 0.5)); }
      if (_gA.mntBonus > 0 && A.stats) A.stats.MNT = Math.min(99, (A.stats.MNT || 50) + _gA.mntBonus);
      if (_gB.atkBonus > 0 && B.stats) { B.stats.STR = Math.min(99, (B.stats.STR || 50) * (1 + _gB.atkBonus)); B.stats.POW = Math.min(99, (B.stats.POW || 50) * (1 + _gB.atkBonus * 0.6)); }
      if (_gB.defBonus > 0 && B.stats) { B.stats.CHN = Math.min(99, (B.stats.CHN || 50) * (1 + _gB.defBonus)); B.stats.SPD = Math.min(99, (B.stats.SPD || 50) * (1 + _gB.defBonus * 0.5)); }
      if (_gB.mntBonus > 0 && B.stats) B.stats.MNT = Math.min(99, (B.stats.MNT || 50) + _gB.mntBonus);
    }

    // v175: 실시간 코치 작전 개입 보정 (활성 시 전투 능력치·이변 서브미션·대역전 KO 보너스 연동)
    const _cc175 = (options && options.coachCommand && options.coachCommand.active !== false) ? options.coachCommand : null;
    if (_cc175 && (_cc175.side === "A" || _cc175.side === "B")) {
      const _cf = _cc175.side === "A" ? A : B;
      const _of = _cc175.side === "A" ? B : A;
      const _atk = Math.max(0.95, Math.min(1.28, Number(_cc175.atkMult) || 1.06));
      const _def = Math.max(0.95, Math.min(1.25, Number(_cc175.defMult) || 1.04));
      const _eva = Math.max(0, Math.min(0.18, Number(_cc175.evaBonus) || 0.03));
      const _tdd = Math.max(0, Math.min(0.18, Number(_cc175.tdDefBonus) || 0.03));
      _cf.coachCommandActive = true;
      _cf.coachModV175 = _cc175;
      if (_cf.stats) {
        _cf.stats.STR = Math.min(99, (_cf.stats.STR || 50) * _atk);
        _cf.stats.POW = Math.min(99, (_cf.stats.POW || 50) * _atk);
        _cf.stats.SPD = Math.min(99, (_cf.stats.SPD || 50) + _eva * 100);
        _cf.stats.WR  = Math.min(99, (_cf.stats.WR  || 50) + _tdd * 60);
        _cf.stats.BJJ = Math.min(99, (_cf.stats.BJJ || 50) + (_atk - 1) * 45);
        _cf.stats.CHN = Math.min(99, (_cf.stats.CHN || 50) * _def);
        _cf.stats.MNT = Math.min(99, (_cf.stats.MNT || 50) * (1 + (_def - 1) * 0.7));
      }
      if (_of.extStats) {
        _of.extStats.TDD = Math.max(10, (_of.extStats.TDD || _of.stats.WR || 50) - (_atk - 1) * 35);
      }
    }

    // Link v112 physique if present (non-destructive)
    const physA = (rawA && rawA.physique && typeof rawA.physique === "object") ? rawA.physique : null;
    const physB = (rawB && rawB.physique && typeof rawB.physique === "object") ? rawB.physique : null;
    if (physA && Number.isFinite(Number(physA.armReachCm))) A.body.armReach = Number(physA.armReachCm);
    if (physA && Number.isFinite(Number(physA.legReachCm))) A.body.legReach = Number(physA.legReachCm);
    if (physB && Number.isFinite(Number(physB.armReachCm))) B.body.armReach = Number(physB.armReachCm);
    if (physB && Number.isFinite(Number(physB.legReachCm))) B.body.legReach = Number(physB.legReachCm);

    // Dynamic HP pool scaled by weight class & CHN
    const maxHpA = wcRule.damageToKoThreshold + (A.stats.CHN - 50) * 0.45 + (A.traits.has("T_C01") ? 12 : 0) - (A.glassJaw ? 14 : 0);
    const maxHpB = wcRule.damageToKoThreshold + (B.stats.CHN - 50) * 0.45 + (B.traits.has("T_C01") ? 12 : 0) - (B.glassJaw ? 14 : 0);
    A.hp = 100; B.hp = 100;
    A.maxHp = Math.max(70, maxHpA);
    B.maxHp = Math.max(70, maxHpB);
    A.calfHits = 0; B.calfHits = 0;
    A.bodyHits = 0; B.bodyHits = 0;
    A.headHits = 0; B.headHits = 0;
    A.bleedLevel = 0; B.bleedLevel = 0;

    // Frame width subtle modifier (physique linkage)
    const framePowMod = (p) => {
      if (!p) return 1.0;
      if (p.frameWidth === "TANK" || p.frameWidth === "BARREL") return 1.03;
      if (p.frameWidth === "SLIM") return 0.98;
      return 1.0;
    };
    const powModA = framePowMod(physA);
    const powModB = framePowMod(physB);

    const logs = [];
    for (const f of [A, B]) {
      const mntV = (f.stats && f.stats.MNT) || 55;
      let rawPen = 0;
      if (f.losingStreak >= 2) rawPen += Math.min(6, f.losingStreak * 1.5);
      if (f.returningFromInjury) rawPen += 3;
      if (rawPen > 0) {
        const reduceRate = clamp((mntV - 45) * 0.008, 0, 0.40);
        f.confidencePenalty = round2(rawPen * (1 - reduceRate));
        if (reduceRate >= 0.15) {
          logs.push(`[멘탈 방어] ${f.name}(MNT ${mntV}): 연패/복귀 페널티 -${rawPen.toFixed(1)} → -${f.confidencePenalty.toFixed(1)} (${Math.round(reduceRate * 100)}% 완화)`);
        }
      }
    }
    const mntA0 = (A.stats && A.stats.MNT) || 55;
    const mntB0 = (B.stats && B.stats.MNT) || 55;
    if (A.personality === "TRASH_TALKER" || B.personality === "TRASH_TALKER") {
      if (A.personality === "TRASH_TALKER") {
        if (mntA0 >= mntB0) { B.mentalPenalty += 2; logs.push(`[심리전] ${A.name}의 트래시토크! ${B.name}의 멘탈이 흔들립니다 (-2).`); }
        else { A.mentalPenalty += 1; logs.push(`[심리전] ${A.name}의 도발이 ${B.name}(MNT ${mntB0})의 평정심에 막혀 역풍을 맞습니다.`); }
      }
      if (B.personality === "TRASH_TALKER") {
        if (mntB0 >= mntA0) { A.mentalPenalty += 2; logs.push(`[심리전] ${B.name}의 트래시토크! ${A.name}의 멘탈이 흔들립니다 (-2).`); }
        else { B.mentalPenalty += 1; logs.push(`[심리전] ${B.name}의 도발이 ${A.name}(MNT ${mntA0})의 평정심에 막혀 역풍을 맞습니다.`); }
      }
    }
    if (isBigMatch) {
      if (A.personality === "SHOWMAN") { A.mentalBuff += 2; logs.push(`[관중 환호] ${A.name}(쇼맨)가 관중의 에너지를 받아 사기가 오릅니다 (+2).`); }
      if (B.personality === "SHOWMAN") { B.mentalBuff += 2; logs.push(`[관중 환호] ${B.name}(쇼맨)가 관중의 에너지를 받아 사기가 오릅니다 (+2).`); }
      if (mntA0 >= 75) { A.statsLog.clutchBonusHits += 1; logs.push(`[빅매치 압박] ${A.name}(MNT ${mntA0}) 클러치 각성! 전 스탯 보정 활성화.`); }
      if (mntB0 >= 75) { B.statsLog.clutchBonusHits += 1; logs.push(`[빅매치 압박] ${B.name}(MNT ${mntB0}) 클러치 각성! 전 스탯 보정 활성화.`); }
    }
    const events = [];
    const rounds = [];
    const roundStaminaEnd = [];
    let seq = 0;
    let brawlTriggered = false;
    let scoreA = 0, scoreB = 0;
    let rawScoreA = 0, rawScoreB = 0;
    let totalDeductionsA = 0, totalDeductionsB = 0;
    const fouls = [];
    A.personality = (rawA && rawA.personality) || A.personality || "COLD_BLOOD";
    B.personality = (rawB && rawB.personality) || B.personality || "COLD_BLOOD";
    A.foulProfile = resolveFoulProfileCombatV117(rawA);
    B.foulProfile = resolveFoulProfileCombatV117(rawB);
    A.foulCount = 0; B.foulCount = 0;
    A.foulWarnings = 0; B.foulWarnings = 0;
    A.foulDebuff = null; B.foulDebuff = null;
    let winner = "DRAW", method = "DEC", finishRound = totalRounds, finishTime = formatSecV112(roundSec), finishMove = null, finishSubType = null;

    // v113: Density normalization (baseline ~58 beats/round vs 300s:175~208, 180s:110~130)
    let activeBeatScale = 1.0;
    let activeDmgScale = 1.0;
    let activeKoScale = 1.0;
    let activeSubScale = 1.0;
    const combatPos = { x: 0.0, y: -0.1, nearCage: "NONE", pressedSide: null };

    const computeNearCage = (x, y) => {
      if (y <= -0.72) return "TOP";
      if (x <= -0.72) return "LEFT";
      if (x >= 0.72) return "RIGHT";
      return "NONE";
    };

    const advanceArenaPos = (actorSide, pushStrength, lateralDrift) => {
      const dir = actorSide === "A" ? 1 : -1;
      combatPos.x = clamp(combatPos.x + dir * pushStrength + (rng() - 0.5) * 0.14, -0.96, 0.96);
      combatPos.y = clamp(combatPos.y + lateralDrift + (rng() - 0.5) * 0.18, -0.96, 0.56);
      const nc = computeNearCage(combatPos.x, combatPos.y);
      combatPos.nearCage = nc;
      if (nc === "LEFT") combatPos.pressedSide = "A";
      else if (nc === "RIGHT") combatPos.pressedSide = "B";
      else if (nc === "TOP") combatPos.pressedSide = actorSide === "A" ? "B" : "A";
      else combatPos.pressedSide = null;
    };

    const inferCrowdLevel = (payload) => {
      if (typeof payload.crowdLevel === "number") return clamp(Math.round(payload.crowdLevel), 0, 4);
      const ph = String(payload.phase || "");
      const oc = String(payload.outcome || "");
      if (ph === "FINISH" || oc === "KO_FINISH" || oc === "SUB_FINISH" || ph === "SHOWTIME_CAGE") return 4;
      if (payload.sigTriggered || ph === "LAST10_BRAWL" || oc === "DEEP_LOCK" || oc === "COUNTER" || (payload.damage || 0) >= 3.2) return 3;
      if (oc === "HIT" || oc === "TD_SUCCESS" || oc === "SWEEP" || oc === "PASS" || oc === "SUB_ESCAPE" || ph === "WALL_WALK" || ph === "WALL_PRESS" || oc === "TD_DEFEND") return 2;
      if (ph === "FEINT" || ph === "CLINCH_CAGE" || oc === "EVADE" || oc === "BLOCK" || oc === "HOLD" || oc === "LOCK_SETUP") return 1;
      return 0;
    };

    const inferFace = (fighter, side, payload) => {
      const ph = String(payload.phase || "");
      const oc = String(payload.outcome || "");
      const isAct = payload.actor === side;
      const isDef = payload.defender === side;
      if (ph === "FINISH") {
        if (isAct) return "VICTORY";
        if (isDef && oc === "KO_FINISH") return "KO_OUT";
        return "HURT";
      }
      if (fighter.bleeding && (fighter.hp <= 55 || isDef)) return "BLOODIED";
      if (fighter.hp <= 22 || fighter.stunTurns > 0) return "GROGGY";
      if (isDef && (payload.damage || 0) >= 2.8) return "HURT";
      if (isDef && (oc === "HIT" || oc === "SIG_HIT" || oc === "COUNTER" || oc === "DEEP_LOCK")) return "WINCE";
      if (isDef && (oc === "BLOCK" || oc === "EVADE" || oc === "TD_DEFEND" || oc === "HOLD")) return "GUARD_GRIT";
      if (isAct && (payload.sigTriggered || ph === "LAST10_BRAWL" || ph === "SHOWTIME_CAGE" || oc === "COUNTER" || oc === "TD_SUCCESS")) return "SHOUT";
      if (isAct && (oc === "HIT" || oc === "PASS" || oc === "LOCK_SETUP" || ph === "WALL_PRESS")) return "FIERCE";
      return "CALM";
    };

    // Calibrated per-round base stamina drain so 3R ends ~ R1 75% / R2 51% / R3 28%
    const getStamDrainPerBeat = (f, round, baseCost) => {
      const crdFactor = clamp(1.16 - (f.stats.CRD - 40) * 0.0055, 0.78, 1.24);
      const paceMod = TACTIC_PACE[f.tactic.paceKey] ? TACTIC_PACE[f.tactic.paceKey].stamCostMod : 1.0;
      const flawMod = f.traits.has("T_F04") ? 1.15 : 1.0;
      const wcStam = weightClass === "HEAVY" ? 1.12 : 0.96;
      const roundScale = totalRounds >= 5 ? 0.72 : 1.32;
      return baseCost * crdFactor * paceMod * flawMod * wcStam * roundScale * activeBeatScale;
    };

    const pushEvent = (payload) => {
      seq += 1;
      const isCounterEv = Boolean(payload.isCounter || payload.outcome === "COUNTER");
      const rawTime = Math.round(payload.timeSec * 10) / 10;
      const crowdLevel = inferCrowdLevel(payload);
      const prevEv = events.length > 0 ? events[events.length - 1] : null;
      let finalTime = rawTime;
      if (prevEv && prevEv.round === payload.round) {
        if (rawTime < prevEv.timeSec) finalTime = Math.round(Math.min(roundSec, prevEv.timeSec + 0.3) * 10) / 10;
        const dt = finalTime - prevEv.timeSec;
        if (isCounterEv && dt > 0.95) {
          finalTime = Math.round(Math.min(roundSec, prevEv.timeSec + 0.45 + rng() * 0.45) * 10) / 10;
        } else if (dt > 1.95) {
          finalTime = Math.round(Math.min(roundSec, prevEv.timeSec + 1.85) * 10) / 10;
        }
      }
      // v119: 연속 동일 moveId 반복 방지 (그라운드/페인트/풋워크/서브미션 변형 회전)
      let outMoveId = payload.moveId || null;
      let outMoveName = payload.moveName || "";
      if (outMoveId && payload.phase !== "DIALOGUE" && payload.phase !== "FOUL") {
        let sameStreak = 0;
        for (let k = events.length - 1; k >= 0 && sameStreak < 3; k--) {
          const pk = events[k];
          if (pk.phase === "DIALOGUE" || pk.phase === "FOUL") continue;
          if (pk.moveId === outMoveId) sameStreak += 1;
          else break;
        }
        if (sameStreak >= 2) {
          const variantMap = {
            G_GNP: [["G_GNP_ELBOW", "숏 엘보 파운딩"], ["G_GNP_HAMMER", "해머피스트 파운딩"], ["G_GNP_BODY", "바디 파운딩"]],
            G_HOLD: [["G_HOLD_CROSSFACE", "크로스페이스 압박"], ["G_HOLD_HIP", "힙 컨트롤"], ["G_HOLD_WRIST", "리스트 라이딩"]],
            G_PASS: [["G_PASS_KNEE", "니 슬라이스 패스"], ["G_PASS_TOR", "토레안도 패스"], ["G_PASS_SMASH", "스매시 패스"]],
            G_ESCAPE_FAIL: [["G_ESC_HIP", "힙 이스케이프 시도"], ["G_ESC_BRIDGE", "브릿지 탈출 시도"], ["G_ESC_SHRIMP", "새우빼기 시도"]],
            FW_SHIFT: [["FW_ANGLE", "앵글 전환 스텝"], ["FW_CIRCLE", "사이드 서클링"], ["FW_CHECKSTEP", "체크 스텝"]],
            FEINT_CTR: [["FEINT_CHECK_HOOK", "체크 훅 카운터"], ["FEINT_SLIP_CROSS", "슬립 크로스 카운터"], ["FEINT_LOWKICK", "리턴 로우킥 카운터"]]
          };
          const pool = variantMap[outMoveId] || [
            [`${outMoveId}_V2`, `${outMoveName || outMoveId} (각도 전환)`],
            [`${outMoveId}_V3`, `${outMoveName || outMoveId} (페인트 연계)`]
          ];
          const picked = pool[seq % pool.length];
          outMoveId = picked[0];
          outMoveName = picked[1];
        }
      }
      const ev = {
        seq,
        round: payload.round,
        timeSec: finalTime,
        timeStr: formatSecV112(finalTime),
        phase: payload.phase,
        state: payload.state,
        pocket: payload.pocket,
        groundPos: payload.groundPos || null,
        actor: payload.actor,
        defender: payload.defender,
        moveId: outMoveId,
        moveName: outMoveName,
        outcome: payload.outcome,
        defenseType: payload.defenseType || null,
        comboStep: payload.comboStep || 0,
        damage: Math.round((payload.damage || 0) * 10) / 10,
        targetPart: payload.targetPart || null,
        hpA: Math.round(clamp(A.hp, 0, 100) * 10) / 10,
        hpB: Math.round(clamp(B.hp, 0, 100) * 10) / 10,
        stamA: Math.round(clamp(A.stamina, 0, 100) * 10) / 10,
        stamB: Math.round(clamp(B.stamina, 0, 100) * 10) / 10,
        bleedA: A.bleeding,
        bleedB: B.bleeding,
        sigTriggered: Boolean(payload.sigTriggered),
        slowMo: Boolean(payload.slowMo),
        isCounter: isCounterEv,
        arenaX: Math.round(combatPos.x * 100) / 100,
        arenaY: Math.round(combatPos.y * 100) / 100,
        nearCage: combatPos.nearCage,
        pressedSide: combatPos.pressedSide,
        crowdLevel,
        faceA: payload.faceA || inferFace(A, "A", payload),
        faceB: payload.faceB || inferFace(B, "B", payload),
        personality: payload.personality || null,
        targetCoach: payload.targetCoach || null,
        text: payload.text || ""
      };
      events.push(ev);
      if (ev.text) logs.push(`[${ev.round}R ${ev.timeStr}] ${ev.text}`);
      return ev;
    };

    logs.push(`=== [${wcRule.label} ${totalRounds}R] ${A.name} (${A.archetypeCode} / ${POCKET_LABEL[A.specialtyPocket]}) vs ${B.name} (${B.archetypeCode} / ${POCKET_LABEL[B.specialtyPocket]}) ===`);
    logs.push(`신체: ${A.name}[팔 ${A.body.armReach}cm·다리 ${A.body.legReach}cm·${A.body.stance}] vs ${B.name}[팔 ${B.body.armReach}cm·다리 ${B.body.legReach}cm·${B.body.stance}]`);
    if (A.blackPerk) logs.push(`★ ${A.name} 블랙 특전 발동: ${A.blackPerk}`);
    if (B.blackPerk) logs.push(`★ ${B.name} 블랙 특전 발동: ${B.blackPerk}`);
    if (isRivalMatch) logs.push("라이벌 매치 성사! 출전·승리 수당 1.5배가 적용됩니다.");

    const combat = { state: "STANDING", pocket: "P3_MID_SHORT", ground: null, cagePress: 0 };

    const applyDamage = (target, part, rawDmg, isHeadKOEligible) => {
      const _atkRage211 = (typeof actor !== "undefined" && actor && actor.rageActive) ? 1.18 : 1.0;
      const dmg = Math.max(0, rawDmg * activeDmgScale * _atkRage211);
      target.damage[part] = (target.damage[part] || 0) + dmg;
      const hpLoss = (dmg / target.maxHp) * 100;
      try { evaluateRageTriggerV211(target, (typeof actor !== "undefined" ? actor : null), (typeof logs !== "undefined" ? logs : null)); } catch (e) {}
      target.hp = clamp(target.hp - hpLoss, 0, 100);
      if (part === "HEAD") target.headHits += 1;
      if (part === "BODY") target.bodyHits += 1;
      if (part === "CALF") target.calfHits += 1;
      return hpLoss;
    };

    for (let r = 1; r <= totalRounds; r++) {
      combat.state = "STANDING";
      combat.pocket = "P3_MID_SHORT";
      combat.ground = null;
      combat.cagePress = 0;

      if (r >= 3) {
        if (A.traits.has("T_C03")) A.stamina = clamp(A.stamina + 8, 0, 100);
        if (B.traits.has("T_C03")) B.stamina = clamp(B.stamina + 8, 0, 100);
      }

      // v113: Reset octagon coordinates each round
      combatPos.x = (rng() - 0.5) * 0.2;
      combatPos.y = -0.15 + (rng() - 0.5) * 0.15;
      combatPos.nearCage = "NONE";
      combatPos.pressedSide = null;

      // v113: High-density beat counts (5m: 170~215, 3m: 105~135)
      const targetBeats = roundSec >= 240 ? randInt(rng, 178, 206) : randInt(rng, 110, 128);
      activeBeatScale = 58 / Math.max(1, targetBeats);
      // v217: Realistic MMA finish balance (target DEC 30-45%, KO/TKO 30-40%, SUB 18-30%, spread R1/R2/R3)
      activeDmgScale = activeBeatScale * (roundSec >= 240 ? 0.78 : 0.79);
      activeKoScale = activeBeatScale * (roundSec >= 240 ? 1.38 : 1.05);
      activeSubScale = activeBeatScale * (roundSec >= 240 ? 3.55 : 3.60);

      const isFinalRound = r === totalRounds;
      const triggerLast10Brawl = isFinalRound && rng() < 0.18;
      if (triggerLast10Brawl) brawlTriggered = true;
      const regularEndTime = triggerLast10Brawl ? roundSec - 12 : roundSec - 2;
      const regularBeats = triggerLast10Brawl ? targetBeats - 4 : targetBeats;

      let rPtsA = 0, rPtsB = 0;
      const kdBeforeA = A.statsLog.knockdowns || 0, kdBeforeB = B.statsLog.knockdowns || 0;
      let roundBeats = 0;
      let roundFinished = false;
      let currentTime = 1.2;

      logs.push(`\n--- ${r}라운드 시작 (${A.name} 체력 ${Math.round(A.stamina)}% vs ${B.name} 체력 ${Math.round(B.stamina)}%) ---`);

      // Round tempo parameters
      const feintBaseProb = r === 1 ? 0.24 : (r === 2 ? 0.18 : 0.13);
      const urgencyMod = r === 1 ? 0.96 : (r === 2 ? 1.00 : 1.06);
      const maxComboCap = r === 1 ? 2 : (r === 2 ? 3 : 4);

      while (roundBeats < regularBeats && !roundFinished) {
        const remTime = Math.max(0.9, regularEndTime - currentTime);
        const remBeats = Math.max(1, regularBeats - roundBeats);
        const idealStep = remTime / remBeats;
        const timeStep = clamp(idealStep * (0.85 + rng() * 0.30), 0.9, 1.85);
        currentTime = Math.min(regularEndTime, currentTime + timeStep);

        // Initiative
        let initA = getEffectiveStat(A, "SPD", r) + (A.blackPerk === "APEX_FOOTWORK" ? 10 : 0) - (A.stunTurns > 0 ? 14 : 0) - A.calfHits * 1.6;
        let initB = getEffectiveStat(B, "SPD", r) + (B.blackPerk === "APEX_FOOTWORK" ? 10 : 0) - (B.stunTurns > 0 ? 14 : 0) - B.calfHits * 1.6;
        if (combat.state === "GROUND" && combat.ground) {
          if (combat.ground.topSide === "A") initA += 18;
          else initB += 18;
        }
        const actor = rng() < (initA / Math.max(1, initA + initB)) ? A : B;
        const defender = actor === A ? B : A;
        const isActorA = actor === A;

        if (A.stunTurns > 0) A.stunTurns -= 1;
        if (B.stunTurns > 0) B.stunTurns -= 1;

        // ============================================================
        // SYSTEM 6 & 7: GROUND (7 positions, scrambles, 3-stage SUB)
        // ============================================================
        if (combat.state === "GROUND" && combat.ground) {
          const isTop = combat.ground.topSide === actor.side;
          const pos = combat.ground.pos;
          const topF = combat.ground.topSide === "A" ? A : B;
          const botF = topF === A ? B : A;
          topF.statsLog.ctrlSec += Math.round(timeStep);
          topF.stamina = clamp(topF.stamina - getStamDrainPerBeat(topF, r, 0.42), 5, 100);
          botF.stamina = clamp(botF.stamina - getStamDrainPerBeat(botF, r, 0.50), 5, 100);

          if (isTop) {
            const subReadyPos = (pos === "BACK_CONTROL" || pos === "MOUNT" || pos === "SIDE_CONTROL" || pos === "TURTLE" || pos === "LEG_ENTANGLEMENT" || pos === "FULL_GUARD");
            const roll = rng();

            // 3-Stage Submission Attempt
            if (subReadyPos && roll < (0.065 + (pos === "BACK_CONTROL" || pos === "MOUNT" ? 0.06 : pos === "FULL_GUARD" ? -0.015 : 0) + (actor.stats.BJJ - 45) * 0.0024) * urgencyMod) {
              const candSubs = V112_SUB_NAMES.filter(s => s.pos.includes(pos));
              const subMeta = candSubs.length > 0 ? pick(rng, candSubs) : V112_SUB_NAMES[0];
              actor.statsLog.subAttempts += 1;
              actor.nextTurnBonusSub = 0;

              // Stage 1: SUB_SETUP
              roundBeats += 1;
              const setupOk = rng() < clamp(0.62 + (actor.stats.BJJ - defender.stats.BJJ) * 0.008 + (100 - defender.stamina) * 0.0025 + actor.nextTurnBonusTd, 0.30, 0.88);
              pushEvent({
                round: r, timeSec: currentTime, phase: "SUB_SETUP", state: "GROUND", pocket: "P1_ULTRA_CLOSE", groundPos: pos,
                actor: actor.side, defender: defender.side, moveId: subMeta.id, moveName: subMeta.name,
                outcome: setupOk ? "LOCK_SETUP" : "STUFFED", defenseType: setupOk ? null : "PARRY",
                damage: setupOk ? 1.5 : 0, targetPart: subMeta.type === "LEG_LOCK" ? "KNEE" : "NECK",
                text: setupOk
                  ? `${actor.name}, ${POSITION_LABEL[pos]}에서 ${subMeta.name} 셋업을 잡습니다!`
                  : `${actor.name}의 ${subMeta.name} 시도를 ${defender.name}가 손목 컨트롤로 차단합니다.`
              });

              if (setupOk && roundBeats < regularBeats) {
                // Stage 2: SUB_FIGHT
                roundBeats += 1;
                currentTime = Math.min(regularEndTime, currentTime + clamp(1.1 + rng() * 0.6, 0.9, 1.9));
                const subOff = (actor.extStats.SUB_OFF || actor.stats.BJJ) + (actor.traits.has("T_C07") && defender.hp < 70 ? 12 : 0);
                const subDef = (defender.extStats.SUB_DEF || defender.stats.BJJ) - (defender.traits.has("T_F09") ? 8 : 0);
                const defMntSub = (defender.stats && defender.stats.MNT) || 55;
                const mntSubAdj = defMntSub >= 70
                  ? -clamp((defMntSub - 65) * 0.004, 0.02, 0.12)
                  : defMntSub < 48
                    ? clamp((48 - defMntSub) * 0.0045, 0.02, 0.10)
                    : 0;
                // v217: Balanced subOff vs subDef weight & capped fatigue effect (prevents R2 SUB snowball)
                const fatigueSub = Math.min(0.09, (100 - defender.stamina) * 0.0010);
                const posBonus = pos === "BACK_CONTROL" ? 0.08 : pos === "MOUNT" ? 0.05 : pos === "FULL_GUARD" ? -0.02 : 0;
                const finishChance = clamp(0.14 + (subOff - subDef) * 0.0070 + fatigueSub + posBonus + mntSubAdj, 0.03, 0.62) * wcRule.subScale * activeSubScale;
                const fightDeep = rng() < 0.72;
                pushEvent({
                  round: r, timeSec: currentTime, phase: "SUB_FIGHT", state: "GROUND", pocket: "P1_ULTRA_CLOSE", groundPos: pos,
                  actor: actor.side, defender: defender.side, moveId: subMeta.id, moveName: subMeta.name,
                  outcome: fightDeep ? "DEEP_LOCK" : "SCRAMBLE_DEF",
                  damage: fightDeep ? 3.5 : 1.0, targetPart: subMeta.type === "LEG_LOCK" ? "KNEE" : "NECK", slowMo: fightDeep,
                  text: fightDeep
                    ? `${actor.name}, ${subMeta.name} 각도를 깊게 파고듭니다! ${defender.name} 위험합니다!`
                    : `${defender.name}가 침착하게 턱을 당기고 각도를 비틀어 압박을 늦춥니다.`
                });
                if (fightDeep) {
                  if (isActorA) rPtsA += 9; else rPtsB += 9;
                }

                // Stage 3: FINISH or SUB_ESCAPE
                if (fightDeep && roundBeats < regularBeats) {
                  roundBeats += 1;
                  currentTime = Math.min(regularEndTime, currentTime + clamp(1.0 + rng() * 0.55, 0.9, 1.85));
                  if (rng() < finishChance) {
                    applyDamage(defender, "NECK", 18, false);
                    roundFinished = true;
                    winner = actor.side;
                    method = "SUB";
                    finishRound = r;
                    finishTime = formatSecV112(currentTime);
                    finishMove = subMeta.name;
                    finishSubType = subMeta.type;
                    pushEvent({
                      round: r, timeSec: currentTime, phase: "FINISH", state: "GROUND", pocket: "P1_ULTRA_CLOSE", groundPos: pos,
                      actor: actor.side, defender: defender.side, moveId: subMeta.id, moveName: subMeta.name,
                      outcome: "SUB_FINISH", damage: 18, targetPart: subMeta.type === "LEG_LOCK" ? "KNEE" : "NECK", slowMo: true,
                      text: `탭아웃! ${actor.name}가 ${subMeta.name}(으)로 ${defender.name}를 피니시합니다!`
                    });
                    rounds.push({ round: r, finished: true, winner, method, finishTime, finishMove, beats: roundBeats });
                    break;
                  } else {
                    defender.statsLog.subDefended += 1;
                    const escMntTag = (defMntSub >= 75) ? " (강철 심장 버티기!)" : "";
                    if (defMntSub >= 75) defender.statsLog.subMentalEscapes = (defender.statsLog.subMentalEscapes || 0) + 1;
                    combat.ground.pos = pos === "BACK_CONTROL" ? "HALF_GUARD" : "FULL_GUARD";
                    pushEvent({
                      round: r, timeSec: currentTime, phase: "SUB_ESCAPE", state: "GROUND", pocket: "P1_ULTRA_CLOSE", groundPos: combat.ground.pos,
                      actor: defender.side, defender: actor.side, moveId: subMeta.id, moveName: subMeta.name,
                      outcome: "SUB_ESCAPE", damage: 0,
                      text: `극적인 탈출! ${defender.name}가 ${subMeta.name}에서 벗어나며 포지션을 회복합니다!${escMntTag}`
                    });
                  }
                }
              }
              continue;
            }

            // Guard pass / position advance
            if (roll < 0.56) {
              const passMap = {
                FULL_GUARD: "HALF_GUARD",
                HALF_GUARD: rng() < 0.55 ? "SIDE_CONTROL" : "MOUNT",
                SIDE_CONTROL: rng() < 0.55 ? "MOUNT" : "BACK_CONTROL",
                TURTLE: "BACK_CONTROL",
                LEG_ENTANGLEMENT: "FULL_GUARD"
              };
              const nextPos = passMap[pos];
              roundBeats += 1;
              if (nextPos && rng() < clamp(0.42 + (actor.stats.WR + actor.stats.BJJ - defender.stats.WR - defender.stats.BJJ) * 0.005, 0.22, 0.72)) {
                combat.ground.pos = nextPos;
                if (isActorA) rPtsA += 4.5; else rPtsB += 4.5;
                pushEvent({
                  round: r, timeSec: currentTime, phase: "GROUND_PASS", state: "GROUND", pocket: "P1_ULTRA_CLOSE", groundPos: nextPos,
                  actor: actor.side, defender: defender.side, moveId: "G_PASS", moveName: "가드 패스",
                  outcome: "PASS", damage: 0,
                  text: `${actor.name}, 압박으로 ${POSITION_LABEL[pos]} → ${POSITION_LABEL[nextPos]} 포지션 점령!`
                });
              } else {
                pushEvent({
                  round: r, timeSec: currentTime, phase: "GROUND_SCRAMBLE", state: "GROUND", pocket: "P1_ULTRA_CLOSE", groundPos: pos,
                  actor: actor.side, defender: defender.side, moveId: "G_HOLD", moveName: "탑 컨트롤",
                  outcome: "HOLD", damage: 0,
                  text: `${actor.name}가 탑에서 체중을 실어 눌러놓지만 ${defender.name}가 프레임을 세워 버팁니다.`
                });
              }
              continue;
            }

            // Ground and Pound (GnP)
            const gnpDmg = (2.1 + (actor.stats.POW - 40) * 0.05) * (pos === "MOUNT" || pos === "BACK_CONTROL" ? 1.38 : 1.0) * (defender.traits.has("T_C12") ? 0.75 : 1.0);
            roundBeats += 1;
            const gnpLanded = rng() < 0.68;
            if (gnpLanded) {
              applyDamage(defender, "HEAD", gnpDmg, true);
              actor.statsLog.strikesLanded += 1;
              actor.statsLog.head += 1;
              if (isActorA) rPtsA += gnpDmg * 1.1; else rPtsB += gnpDmg * 1.1;
              if (!defender.bleeding && rng() < 0.06) defender.bleeding = true;
            }
            actor.statsLog.strikesAttempted += 1;
            pushEvent({
              round: r, timeSec: currentTime, phase: "GNP", state: "GROUND", pocket: "P1_ULTRA_CLOSE", groundPos: pos,
              actor: actor.side, defender: defender.side, moveId: "G_GNP", moveName: "파운딩",
              outcome: gnpLanded ? "HIT" : "BLOCK", defenseType: gnpLanded ? null : "HIGH_GUARD",
              damage: gnpLanded ? gnpDmg : 0, targetPart: "HEAD",
              text: gnpLanded
                ? `${actor.name}, ${POSITION_LABEL[pos]}에서 묵직한 파운딩 적중! (${gnpDmg.toFixed(1)} 피해)`
                : `${defender.name}가 높은 가드로 ${actor.name}의 파운딩을 막아냅니다.`
            });

            // TKO check from heavy GnP
            if (gnpLanded && defender.hp <= 34 && (pos === "MOUNT" || pos === "BACK_CONTROL" || (pos === "SIDE_CONTROL" && defender.hp <= 22)) && rng() < (defender.hp <= 18 ? 0.48 : 0.24) * wcRule.koScale * activeKoScale) {
              roundFinished = true; winner = actor.side; method = "KO/TKO";
              finishRound = r; finishTime = formatSecV112(currentTime); finishMove = "파운딩 TKO";
              pushEvent({
                round: r, timeSec: currentTime, phase: "FINISH", state: "GROUND", pocket: "P1_ULTRA_CLOSE", groundPos: pos,
                actor: actor.side, defender: defender.side, moveId: "G_GNP_TKO", moveName: "파운딩 TKO",
                outcome: "KO_FINISH", damage: gnpDmg, targetPart: "HEAD", slowMo: true,
                text: `심판 스톱! ${actor.name}의 연속 파운딩에 ${defender.name}가 방어 불능 상태가 됩니다! (TKO)`
              });
              rounds.push({ round: r, finished: true, winner, method, finishTime, finishMove, beats: roundBeats });
              break;
            }
            continue;
          } else {
            // Bottom fighter: scramble / sweep / stand-up
            roundBeats += 1;
            const escChance = clamp(0.26 + (actor.stats.WR + actor.stats.SPD - defender.stats.WR) * 0.004 - (actor.traits.has("T_F09") ? 0.12 : 0) + (actor.traits.has("T_C08") ? 0.10 : 0), 0.14, 0.58);
            if (rng() < escChance) {
              if (rng() < 0.25) {
                combat.ground.topSide = actor.side;
                combat.ground.pos = "HALF_GUARD";
                if (isActorA) rPtsA += 4; else rPtsB += 4;
                pushEvent({
                  round: r, timeSec: currentTime, phase: "GROUND_SCRAMBLE", state: "GROUND", pocket: "P1_ULTRA_CLOSE", groundPos: "HALF_GUARD",
                  actor: actor.side, defender: defender.side, moveId: "G_SWEEP", moveName: "스윕",
                  outcome: "SWEEP", damage: 0,
                  text: `역전 스윕! ${actor.name}가 스크램블 끝에 탑 포지션을 뒤집습니다!`
                });
              } else {
                combat.state = "STANDING";
                combat.ground = null;
                combat.pocket = "P2_CLOSE";
                pushEvent({
                  round: r, timeSec: currentTime, phase: "STAND_UP", state: "STANDING", pocket: combat.pocket, groundPos: null,
                  actor: actor.side, defender: defender.side, moveId: "G_GETUP", moveName: "스케이프 & 스탠드업",
                  outcome: "ESCAPE", damage: 0,
                  text: `${actor.name}, 케이지 월을 짚고 일어나 스탠딩으로 복귀합니다.`
                });
              }
            } else {
              pushEvent({
                round: r, timeSec: currentTime, phase: "GROUND_SCRAMBLE", state: "GROUND", pocket: "P1_ULTRA_CLOSE", groundPos: pos,
                actor: actor.side, defender: defender.side, moveId: "G_ESCAPE_FAIL", moveName: "언더훅 탈출 시도",
                outcome: "STUFFED", damage: 0,
                text: `${actor.name}가 일어서려 하지만 ${defender.name}가 힙을 낮춰 눌러둡니다.`
              });
            }
            continue;
          }
        }

        // ============================================================
        // SYSTEM 4: FOOTWORK & 4-POCKET CONTROL (incl. APEX_FOOTWORK)
        // ============================================================
        // v113: Cage wall-specific actions when nearCage !== "NONE"
        if (combatPos.nearCage !== "NONE" && rng() < 0.22) {
          roundBeats += 1;
          const cageRoll = rng();
          actor.stamina = clamp(actor.stamina - getStamDrainPerBeat(actor, r, 0.44), 5, 100);
          defender.stamina = clamp(defender.stamina - getStamDrainPerBeat(defender, r, 0.38), 5, 100);
          if (cageRoll < 0.14 && actor.stats.SPD >= 55 && combatPos.nearCage !== "NONE") {
            const stDmg = 2.9 + (actor.stats.POW - 40) * 0.05;
            applyDamage(defender, "HEAD", stDmg, true);
            if (isActorA) rPtsA += stDmg * 1.3; else rPtsB += stDmg * 1.3;
            pushEvent({
              round: r, timeSec: currentTime, phase: "SHOWTIME_CAGE", state: "STANDING", pocket: "P2_CLOSE",
              actor: actor.side, defender: defender.side, moveId: "CG_SHOWTIME", moveName: "쇼타임 케이지 킥",
              outcome: "SIG_HIT", damage: stDmg, targetPart: "HEAD", sigTriggered: true, slowMo: true, crowdLevel: 4,
              text: `★ ${actor.name}, 케이지 월을 박차고 쇼타임 킥을 적중시킵니다! (${stDmg.toFixed(1)})`
            });
            advanceArenaPos(actor.side, -0.18, 0.22);
          } else if (cageRoll < 0.48) {
            const wpDmg = 1.4 + (actor.stats.POW - 40) * 0.03;
            applyDamage(defender, "BODY", wpDmg, false);
            if (isActorA) rPtsA += 2.2; else rPtsB += 2.2;
            pushEvent({
              round: r, timeSec: currentTime, phase: "WALL_PRESS", state: "STANDING", pocket: "P1_ULTRA_CLOSE",
              actor: actor.side, defender: defender.side, moveId: "CG_WALL_PRESS", moveName: "케이지 월 압박",
              outcome: "HIT", damage: wpDmg, targetPart: "BODY", crowdLevel: 2,
              text: `${actor.name}, ${combatPos.nearCage} 케이지에 ${defender.name}를 강하게 눌러붙입니다.`
            });
          } else if (cageRoll < 0.76) {
            combatPos.y = clamp(combatPos.y + 0.34, -0.96, 0.56);
            combatPos.x = combatPos.x * 0.62;
            combatPos.nearCage = computeNearCage(combatPos.x, combatPos.y);
            combatPos.pressedSide = null;
            pushEvent({
              round: r, timeSec: currentTime, phase: "WALL_WALK", state: "STANDING", pocket: "P2_CLOSE",
              actor: defender.side, defender: actor.side, moveId: "CG_WALL_WALK", moveName: "월 워크 탈출",
              outcome: "ESCAPE", damage: 0, crowdLevel: 2,
              text: `${defender.name}, 케이지 펜스를 짚고 옆으로 빠져나와 중심을 되찾습니다.`
            });
          } else {
            combatPos.x = combatPos.x * 0.5;
            combatPos.y = -0.1;
            combatPos.nearCage = "NONE";
            combatPos.pressedSide = null;
            pushEvent({
              round: r, timeSec: currentTime, phase: "MAT_RETURN", state: "STANDING", pocket: "P3_MID_SHORT",
              actor: actor.side, defender: defender.side, moveId: "CG_MAT_RETURN", moveName: "중앙 복귀",
              outcome: "RESET", damage: 0, crowdLevel: 1,
              text: `두 선수, 케이지 공방을 정리하고 옥타곤 중앙으로 복귀합니다.`
            });
          }
          continue;
        }

        if (rng() < 0.22) {
          roundBeats += 1;
          advanceArenaPos(actor.side, (rng() < 0.6 ? 0.22 : -0.12), (rng() < 0.5 ? -0.18 : 0.14));
          const prevPocket = combat.pocket;
          const prefIdx = POCKETS.indexOf(actor.specialtyPocket);
          const curIdx = POCKETS.indexOf(combat.pocket);
          let nextPocket = combat.pocket;
          if (curIdx !== prefIdx && prefIdx >= 0) {
            nextPocket = POCKETS[curIdx + (prefIdx > curIdx ? 1 : -1)];
          } else {
            const alt = clamp(curIdx + (rng() < 0.5 ? -1 : 1), 0, POCKETS.length - 1);
            nextPocket = POCKETS[alt];
          }
          const footBonus = actor.blackPerk === "APEX_FOOTWORK" ? 0.22 : 0;
          const wonPocket = rng() < clamp(0.52 + (actor.stats.SPD - defender.stats.SPD) * 0.006 + footBonus, 0.28, 0.85);
          actor.stamina = clamp(actor.stamina - getStamDrainPerBeat(actor, r, 0.22), 5, 100);
          defender.stamina = clamp(defender.stamina - getStamDrainPerBeat(defender, r, 0.20), 5, 100);

          if (wonPocket) {
            combat.pocket = nextPocket;
            pushEvent({
              round: r, timeSec: currentTime, phase: "FOOTWORK", state: "STANDING", pocket: combat.pocket,
              actor: actor.side, defender: defender.side, moveId: "FW_SHIFT", moveName: "스텝 & 거리 조절",
              outcome: "POCKET_WIN", damage: 0,
              text: `${actor.name}, 풋워크로 ${POCKET_LABEL[prevPocket]} → ${POCKET_LABEL[nextPocket]} 주도권 확보.`
            });
          } else if (defender.blackPerk === "APEX_FOOTWORK" && rng() < 0.45) {
            const ctrDmg = 2.6;
            applyDamage(actor, "HEAD", ctrDmg, true);
            defender.statsLog.strikesLanded += 1;
            defender.statsLog.strikesAttempted += 1;
            if (isActorA) rPtsB += 3.5; else rPtsA += 3.5;
            pushEvent({
              round: r, timeSec: currentTime, phase: "FOOTWORK", state: "STANDING", pocket: combat.pocket,
              actor: defender.side, defender: actor.side, moveId: "FW_APEX_CTR", moveName: "엘리트 스텝 카운터",
              outcome: "COUNTER", defenseType: "BACKSTEP", damage: ctrDmg, targetPart: "HEAD", slowMo: true,
              text: `★ ${defender.name}의 엘리트 스텝 회피! 진입하는 ${actor.name}에게 반격 1타 적중!`
            });
          } else {
            pushEvent({
              round: r, timeSec: currentTime, phase: "FOOTWORK", state: "STANDING", pocket: combat.pocket,
              actor: actor.side, defender: defender.side, moveId: "FW_RESET", moveName: "거리 탐색",
              outcome: "RESET", damage: 0,
              text: `${actor.name}와 ${defender.name}, ${POCKET_LABEL[combat.pocket]} 거리에서 스텝을 주고받으며 각을 잽니다.`
            });
          }
          continue;
        }

        // ============================================================
        // SYSTEM 5: CLINCH & CAGE WALL WRESTLING (P1_ULTRA_CLOSE)
        // ============================================================
        if (combat.pocket === "P1_ULTRA_CLOSE" && rng() < 0.34) {
          roundBeats += 1;
          const cageWin = rng() < clamp(0.48 + (actor.stats.WR - defender.stats.WR) * 0.007 + (actor.traits.has("T_C06") ? 0.12 : 0), 0.25, 0.78);
          actor.stamina = clamp(actor.stamina - getStamDrainPerBeat(actor, r, 0.56), 5, 100);
          defender.stamina = clamp(defender.stamina - getStamDrainPerBeat(defender, r, 0.68), 5, 100);
          if (cageWin) {
            combat.cagePress += 1;
            advanceArenaPos(actor.side, 0.28, -0.22);
            const cDmg = (1.6 + (actor.stats.POW - 40) * 0.04) * (actor.traits.has("T_C14") ? 1.18 : 1.0);
            const targetPart = rng() < 0.55 ? "BODY" : "HEAD";
            applyDamage(defender, targetPart, cDmg, targetPart === "HEAD");
            if (isActorA) rPtsA += 3.0; else rPtsB += 3.0;
            if (targetPart === "HEAD" && !defender.bleeding && rng() < (actor.traits.has("T_C14") ? 0.12 : 0.05)) {
              defender.bleeding = true;
            }
            pushEvent({
              round: r, timeSec: currentTime, phase: "CLINCH_CAGE", state: "STANDING", pocket: "P1_ULTRA_CLOSE",
              actor: actor.side, defender: defender.side, moveId: "CL_DIRTY", moveName: targetPart === "HEAD" ? "더티 복싱·엘보우" : "클린치 니킥",
              outcome: "HIT", damage: cDmg, targetPart,
              text: `${actor.name}, 케이지에 ${defender.name}를 몰아넣고 ${targetPart === "HEAD" ? "쇼트 엘보우" : "바디 니킥"} 적중!`
            });
            // Takedown blend from clinch
            if (rng() < 0.36 && roundBeats < regularBeats) {
              roundBeats += 1;
              const tdOk = rng() < clamp(0.38 + (actor.stats.WR - (defender.extStats.TDD || defender.stats.WR)) * 0.008, 0.18, 0.72);
              if (tdOk) {
                combat.state = "GROUND";
                combat.ground = { topSide: actor.side, pos: rng() < 0.4 ? "HALF_GUARD" : "FULL_GUARD" };
                actor.statsLog.takedownsLanded += 1;
                if (isActorA) rPtsA += 5; else rPtsB += 5;
                pushEvent({
                  round: r, timeSec: currentTime + 1.5, phase: "CLINCH_CAGE", state: "GROUND", pocket: "P1_ULTRA_CLOSE", groundPos: combat.ground.pos,
                  actor: actor.side, defender: defender.side, moveId: "CL_TD", moveName: "월 레슬링 테이크다운",
                  outcome: "TD_SUCCESS", damage: 1.5, targetPart: "BODY",
                  text: `테이크다운 성공! ${actor.name}, 케이지에서 ${defender.name}를 끌어내려 ${POSITION_LABEL[combat.ground.pos]} 확보!`
                });
              } else {
                defender.statsLog.tdDefended += 1;
                pushEvent({
                  round: r, timeSec: currentTime + 1.2, phase: "CLINCH_CAGE", state: "STANDING", pocket: "P1_ULTRA_CLOSE",
                  actor: actor.side, defender: defender.side, moveId: "CL_TD_DEF", moveName: "테이크다운 방어",
                  outcome: "TD_DEFEND", defenseType: "BODY_GUARD", damage: 0,
                  text: `${defender.name}, 위저와 언더훅으로 ${actor.name}의 테이크다운을 막아냅니다.`
                });
              }
              actor.statsLog.takedownsAttempted += 1;
            }
          } else {
            combat.pocket = "P2_CLOSE";
            pushEvent({
              round: r, timeSec: currentTime, phase: "CLINCH_CAGE", state: "STANDING", pocket: combat.pocket,
              actor: defender.side, defender: actor.side, moveId: "CL_BREAK", moveName: "클린치 이탈",
              outcome: "ESCAPE", damage: 0,
              text: `${defender.name}가 프레임을 밀어내며 클린치에서 빠져나옵니다.`
            });
          }
          continue;
        }

        // ============================================================
        // SYSTEM 1: FEINT & SETUP (acc +10% or TD +12% next beat)
        // ============================================================
        if (rng() < feintBaseProb) {
          roundBeats += 1;
          const feintType = rng() < 0.45 ? "잽 페인트" : (rng() < 0.55 ? "레벨 체인지 페인트" : "킥 페인트");
          const readChance = clamp(0.22 + ((defender.extStats.VISION || 50) - 50) * 0.006, 0.14, 0.42);
          const wasRead = rng() < readChance;
          actor.stamina = clamp(actor.stamina - getStamDrainPerBeat(actor, r, 0.18), 5, 100);
          if (!wasRead) {
            if (feintType === "레벨 체인지 페인트") actor.nextTurnBonusTd = 0.12;
            else actor.nextTurnBonusAcc = 0.10;
            pushEvent({
              round: r, timeSec: currentTime, phase: "FEINT", state: "STANDING", pocket: combat.pocket,
              actor: actor.side, defender: defender.side, moveId: "FEINT_SETUP", moveName: feintType,
              outcome: "SETUP", damage: 0,
              text: `${actor.name}, ${feintType}로 ${defender.name}의 중심을 흔듭니다.`
            });
          } else {
            // Read feint -> intercept counter
            const ctrDmg = 2.4;
            applyDamage(actor, "HEAD", ctrDmg, true);
            defender.statsLog.visionCounters += 1;
            if (isActorA) rPtsB += 3.0; else rPtsA += 3.0;
            pushEvent({
              round: r, timeSec: currentTime, phase: "FEINT", state: "STANDING", pocket: combat.pocket,
              actor: defender.side, defender: actor.side, moveId: "FEINT_CTR", moveName: "인터셉트 카운터",
              outcome: "COUNTER", defenseType: "PARRY", damage: ctrDmg, targetPart: "HEAD",
              text: `간파! ${defender.name}가 ${actor.name}의 ${feintType}에 속지 않고 즉시 카운터를 꽂습니다!`
            });
          }
          continue;
        }

        // Open-space takedown attempt (level-change blending)
        const tdPref = actor.tactic.focusKey === "GRAPPLE" ? 0.24 : (actor.tactic.focusKey === "STRIKE" ? 0.07 : 0.13);
        if (rng() < tdPref + (actor.nextTurnBonusTd > 0 ? 0.22 : 0)) {
          roundBeats += 1;
          actor.statsLog.takedownsAttempted += 1;
          const tdAcc = clamp(0.32 + (actor.stats.WR - (defender.extStats.TDD || defender.stats.WR)) * 0.009 + actor.nextTurnBonusTd, 0.14, 0.72);
          actor.nextTurnBonusTd = 0;
          actor.stamina = clamp(actor.stamina - getStamDrainPerBeat(actor, r, 0.72), 5, 100);
          defender.stamina = clamp(defender.stamina - getStamDrainPerBeat(defender, r, 0.45), 5, 100);
          if (rng() < tdAcc) {
            combat.state = "GROUND";
            const startPos = actor.stats.BJJ > defender.stats.BJJ + 6 && rng() < 0.3 ? "HALF_GUARD" : "FULL_GUARD";
            combat.ground = { topSide: actor.side, pos: startPos };
            actor.statsLog.takedownsLanded += 1;
            if (isActorA) rPtsA += 5.5; else rPtsB += 5.5;
            pushEvent({
              round: r, timeSec: currentTime, phase: "TAKEDOWN", state: "GROUND", pocket: "P1_ULTRA_CLOSE", groundPos: startPos,
              actor: actor.side, defender: defender.side, moveId: "TD_DBL", moveName: "더블렉 테이크다운",
              outcome: "TD_SUCCESS", damage: 1.5, targetPart: "BODY",
              text: `테이크다운 성공! ${actor.name}의 타이밍 태클로 ${defender.name}가 매트에 눕습니다 (${POSITION_LABEL[startPos]}).`
            });
          } else {
            defender.statsLog.tdDefended += 1;
            combat.pocket = "P2_CLOSE";
            pushEvent({
              round: r, timeSec: currentTime, phase: "TAKEDOWN", state: "STANDING", pocket: combat.pocket,
              actor: actor.side, defender: defender.side, moveId: "TD_STUFF", moveName: "더블렉 테이크다운",
              outcome: "TD_DEFEND", defenseType: "BACKSTEP", damage: 0,
              text: `${defender.name}, 빠른 스프롤로 ${actor.name}의 테이크다운을 방어합니다!`
            });
          }
          continue;
        }

        // ============================================================
        // SYSTEM 2 & 3: 2~4 HIT COMBO + 9 ACTIVE DEFENSES + COUNTER
        // ============================================================
        const comboLen = Math.min(maxComboCap, rng() < 0.34 ? 1 : (rng() < 0.56 ? 2 : (rng() < 0.72 ? 3 : 4)));
        const pocketModA = getPocketModifiers(actor, combat.pocket);
        const pocketModD = getPocketModifiers(defender, combat.pocket);
        const edge = getStyleTacticEdge(actor, defender, r);
        const powModActor = isActorA ? powModA : powModB;

        for (let step = 1; step <= comboLen && roundBeats < regularBeats && !roundFinished; step++) {
          roundBeats += 1;
          if (step > 1) currentTime = Math.min(regularEndTime, currentTime + clamp(0.55 + rng() * 0.35, 0.55, 0.90));

          const move = pickMoveByCategoryV112(rng, actor, combat.pocket, ["STRIKE", "KICK", "ELBOW", "KNEE"], "STANDING");
          const isSig = Boolean(actor.signatureMoveSet && actor.signatureMoveSet.has(move.id) && rng() < 0.14);
          if (isSig) actor.statsLog.sigUsed += 1;
          const isKick = /KICK|CALF|TEEP|LOW/i.test(String(move.name || "") + " " + String(move.category || ""));
          let targetPart = move.target || (isKick ? (rng() < 0.55 ? "CALF" : "BODY") : (rng() < 0.66 ? "HEAD" : "BODY"));
          if (!["HEAD", "BODY", "CALF", "THIGH", "KNEE"].includes(targetPart)) targetPart = "HEAD";

          const reachDelta = getReachAccuracyDelta(actor, move, combat.pocket);
          const bodyGuardDrop = defender.bodyHits >= 3 ? 0.05 : 0;
          const calfSlow = defender.calfHits >= 2 ? 0.04 : 0;
          const bleedPenalty = actor.bleeding ? -0.04 : 0;

          const baseHit = clamp(
            0.52 + (actor.stats.STR - defender.stats.SPD) * 0.0055
            + pocketModA.acc - pocketModD.evade + reachDelta
            + edge * 0.02 + actor.nextTurnBonusAcc
            + bodyGuardDrop + calfSlow + bleedPenalty
            - (step - 1) * 0.04,
            0.22, 0.84
          );
          actor.nextTurnBonusAcc = 0;

          actor.statsLog.strikesAttempted += 1;
          actor.stamina = clamp(actor.stamina - getStamDrainPerBeat(actor, r, isKick ? 0.52 : 0.36), 5, 100);
          defender.stamina = clamp(defender.stamina - getStamDrainPerBeat(defender, r, 0.18), 5, 100);

          if (rng() < baseHit) {
            const rawDmg = (2.35 + (actor.stats.POW - 40) * 0.056 + (isSig ? 1.8 : 0))
              * (move.power ? clamp(move.power, 0.8, 1.35) : 1.0)
              * pocketModA.dmg * powModActor * (step === 1 ? 1.0 : 0.90)
              * (r === 1 && actor.traits.has("T_C02") ? 1.12 : 1.0)
              * (targetPart === "HEAD" ? 1.12 : 0.92);

            applyDamage(defender, targetPart, rawDmg, targetPart === "HEAD");
            advanceArenaPos(actor.side, 0.16, rng() < 0.45 ? -0.14 : 0.08);
            actor.statsLog.strikesLanded += 1;
            if (targetPart === "HEAD") actor.statsLog.head += 1;
            else if (targetPart === "BODY") {
              actor.statsLog.body += 1;
              defender.stamina = clamp(defender.stamina - (actor.traits.has("T_C09") ? 1.4 : 0.7), 5, 100);
            } else {
              actor.statsLog.leg += 1;
            }
            if (isActorA) rPtsA += rawDmg * 1.15; else rPtsB += rawDmg * 1.15;

            let cutTriggered = false;
            if (targetPart === "HEAD" && !defender.bleeding && /ELBOW|엘보우/.test(String(move.name || "")) && rng() < 0.28) {
              defender.bleeding = true;
              cutTriggered = true;
            }

            const isHeavyRock = rawDmg >= 4.2 || isSig;
            if (isHeavyRock && targetPart === "HEAD") defender.stunTurns = Math.min(2, defender.stunTurns + 1);

            pushEvent({
              round: r, timeSec: currentTime, phase: "COMBO", state: "STANDING", pocket: combat.pocket,
              actor: actor.side, defender: defender.side, moveId: move.id, moveName: move.name,
              outcome: isSig ? "SIG_HIT" : "HIT", comboStep: step,
              damage: rawDmg, targetPart, sigTriggered: isSig, slowMo: isHeavyRock || cutTriggered,
              text: `${isSig ? "★시그니처! " : ""}${actor.name}의 ${step > 1 ? step + "타 " : ""}${move.name} 적중! (${targetPart} ${rawDmg.toFixed(1)})${cutTriggered ? " — 출혈 발생!" : ""}`
            });

            // KO / TKO Check (v217: power vs chin + stamina + damage curve)
            if (targetPart === "HEAD" && (defender.hp <= 46 || isSig || (defender.glassJaw && defender.hp <= 58))) {
              const powStat = (actor.extStats && actor.extStats.PWR) || (actor.stats && actor.stats.POW) || 55;
              const chnStat = (defender.stats && defender.stats.CHN) || 55;
              const powEdge = clamp(1 + (powStat - chnStat) * 0.012, 0.65, 1.55);
              const hpTier = defender.hp <= 12 ? 0.50 : defender.hp <= 24 ? 0.30 : defender.hp <= 38 ? 0.14 : (isSig ? 0.055 : 0.030);
              const baseKo = hpTier * powEdge
                * wcRule.koScale * (isSig ? 1.55 : 1.0) * (defender.glassJaw ? 1.35 : 1.0)
                * (actor.traits.has("T_C10") && actor.hp < defender.hp ? 1.18 : 1.0)
                * (defender.traits.has("T_C01") ? 0.80 : 1.0);
              if (rng() < clamp(baseKo * activeKoScale, 0.0, 0.58)) {
                actor.statsLog.knockdowns += 1;
                roundFinished = true;
                winner = actor.side;
                method = "KO/TKO";
                finishRound = r;
                finishTime = formatSecV112(currentTime);
                finishMove = move.name;
                pushEvent({
                  round: r, timeSec: currentTime, phase: "FINISH", state: "STANDING", pocket: combat.pocket,
                  actor: actor.side, defender: defender.side, moveId: move.id, moveName: move.name,
                  outcome: "KO_FINISH", comboStep: step, damage: rawDmg, targetPart: "HEAD",
                  sigTriggered: isSig, slowMo: true,
                  text: `다운! ${actor.name}의 결정적인 ${move.name}! ${defender.name}가 쓰러지며 경기가 종료됩니다! (KO/TKO)`
                });
                rounds.push({ round: r, finished: true, winner, method, finishTime, finishMove, beats: roundBeats });
                break;
              }
            }
          } else {
            // Active Defense (9 types)
            let defType;
            if (isKick) {
              defType = rng() < 0.42 ? "SHIN_CHECK" : (rng() < 0.40 ? "KICK_CATCH" : "BACKSTEP");
            } else if (targetPart === "BODY") {
              defType = rng() < 0.55 ? "BODY_GUARD" : "BACKSTEP";
            } else {
              defType = pick(rng, ["HIGH_GUARD", "PARRY", "SLIP", "WEAVE", "PULL_BACK", "BACKSTEP"]);
            }
            pushEvent({
              round: r, timeSec: currentTime, phase: "DEFENSE_EVADE", state: "STANDING", pocket: combat.pocket,
              actor: actor.side, defender: defender.side, moveId: move.id, moveName: move.name,
              outcome: "EVADE", defenseType: defType, comboStep: step, damage: 0, targetPart,
              text: `${defender.name}, ${defType}로 ${actor.name}의 ${move.name}을(를) 흘려냅니다.`
            });

            // Immediate 2nd-beat counter on evade/parry/check/catch
            const canCounter = ["PARRY", "SLIP", "WEAVE", "PULL_BACK", "SHIN_CHECK", "KICK_CATCH"].includes(defType);
            if (canCounter && roundBeats < regularBeats && rng() < 0.46) {
              roundBeats += 1;
              currentTime = Math.min(regularEndTime, currentTime + clamp(0.45 + rng() * 0.50, 0.45, 0.95));
              if (defType === "SHIN_CHECK") {
                actor.shinCheckDamage += 1;
                applyDamage(actor, "CALF", 1.8, false);
                if (isActorA) rPtsB += 2.2; else rPtsA += 2.2;
                pushEvent({
                  round: r, timeSec: currentTime, phase: "DEFENSE_EVADE", state: "STANDING", pocket: combat.pocket,
                  actor: defender.side, defender: actor.side, moveId: "CTR_CHECK", moveName: "정강이 체크 데미지",
                  outcome: "COUNTER", defenseType: "SHIN_CHECK", damage: 1.8, targetPart: "CALF",
                  text: `아픈 체크! ${actor.name}의 정강이에 충격이 그대로 되돌아갑니다.`
                });
              } else {
                const ctrDmg = 2.0 + (defender.stats.POW - 40) * 0.04;
                applyDamage(actor, "HEAD", ctrDmg, true);
                defender.statsLog.strikesLanded += 1;
                defender.statsLog.strikesAttempted += 1;
                defender.statsLog.visionCounters += 1;
                if (isActorA) rPtsB += ctrDmg * 1.25; else rPtsA += ctrDmg * 1.25;
                pushEvent({
                  round: r, timeSec: currentTime, phase: "DEFENSE_EVADE", state: "STANDING", pocket: combat.pocket,
                  actor: defender.side, defender: actor.side, moveId: "CTR_STRIKE", moveName: defType === "KICK_CATCH" ? "킥 캐치 카운터" : "리턴 카운터",
                  outcome: "COUNTER", defenseType: defType, damage: ctrDmg, targetPart: "HEAD", slowMo: ctrDmg >= 3.2,
                  text: `즉시 반격! ${defender.name}, ${defType} 직후 카운터 적중! (${ctrDmg.toFixed(1)})`
                });
              }
              break; // combo interrupted by counter
            }
          }
        }
      }

      // ============================================================
      // LAST 10 SECONDS "POINT TO THE CENTER" BRAWL (18% in final R)
      // ============================================================
      if (!roundFinished && triggerLast10Brawl) {
        logs.push(`[${r}R 4:50] ★ 옥타곤 중앙 손가락질! 마지막 10초 난타전(Point to the Center) 개시!`);
        for (let b = 0; b < 4 && !roundFinished; b++) {
          roundBeats += 1;
          const bTime = roundSec - 8.2 + b * 1.8;
          const actor = b % 2 === 0 ? A : B;
          const defender = actor === A ? B : A;
          const isActorA = actor === A;
          const bDmg = 3.2 + rng() * 2.4 + (actor.stats.POW - 40) * 0.06;
          actor.stamina = clamp(actor.stamina - 1.2, 5, 100);
          const landed = rng() < 0.72;
          if (landed) {
            applyDamage(defender, "HEAD", bDmg, true);
            actor.statsLog.strikesLanded += 1;
            actor.statsLog.strikesAttempted += 1;
            if (isActorA) rPtsA += bDmg * 1.2; else rPtsB += bDmg * 1.2;
          }
          pushEvent({
            round: r, timeSec: bTime, phase: "LAST10_BRAWL", state: "STANDING", pocket: "P2_CLOSE",
            actor: actor.side, defender: defender.side, moveId: "BRAWL_SWING", moveName: "종료 10초 풀스윙",
            outcome: landed ? "HIT" : "EVADE", defenseType: landed ? null : "SLIP",
            comboStep: b + 1, damage: landed ? bDmg : 0, targetPart: "HEAD", slowMo: true,
            text: landed
              ? `난타전! ${actor.name}의 종료 직전 풀스윙 적중! (${bDmg.toFixed(1)})`
              : `${actor.name}의 폭풍 스윙을 ${defender.name}가 간발의 차로 피합니다!`
          });
          if (landed && defender.hp <= 20 && rng() < 0.45 * wcRule.koScale * activeKoScale) {
            roundFinished = true; winner = actor.side; method = "KO/TKO";
            finishRound = r; finishTime = formatSecV112(bTime); finishMove = "종료 10초 버저비터 KO";
            pushEvent({
              round: r, timeSec: bTime, phase: "FINISH", state: "STANDING", pocket: "P2_CLOSE",
              actor: actor.side, defender: defender.side, moveId: "BRAWL_KO", moveName: finishMove,
              outcome: "KO_FINISH", damage: bDmg, targetPart: "HEAD", slowMo: true,
              text: `버저비터 KO!! 종료 직전 ${actor.name}가 ${defender.name}를 쓰러뜨립니다!`
            });
            rounds.push({ round: r, finished: true, winner, method, finishTime, finishMove, beats: roundBeats });
            break;
          }
        }
      }

      if (roundFinished) {
        roundStaminaEnd.push({ round: r, stamA: round2(A.stamina), stamB: round2(B.stamina) });
        break;
      }

      // v118: 라운드당 1~2회 파이터 실제 대화 & 상대 관장(PIN 유저) 언급 삽입
      const dlgCount = rng() < 0.58 ? 2 : 1;
      for (let dIdx = 0; dIdx < dlgCount; dIdx++) {
        const isSpkA = (dIdx === 0) ? (rng() < 0.5) : (rPtsA < rPtsB);
        const spk = isSpkA ? A : B;
        const oppCoach = isSpkA ? coachNameB : coachNameA;
        const dlg = buildFighterDialogueV118(spk, oppCoach, matchMode, rng, dIdx === 1 && Boolean(oppCoach));
        const dTime = round2(clamp(42 + dIdx * 95 + rng() * 55, 25, roundSec - 20));
        logs.push(dlg.text);
        pushEvent({
          round: r, timeSec: dTime, phase: "DIALOGUE", state: combat.state, pocket: combat.pocket,
          actor: isSpkA ? "A" : "B", defender: isSpkA ? "B" : "A",
          moveId: "DIALOGUE_" + dlg.pCode, moveName: dlg.pLabel,
          outcome: dlg.coachLabel ? "COACH_CALL" : "SELF",
          personality: dlg.pCode, targetCoach: dlg.coachLabel,
          damage: 0, crowdLevel: dlg.coachLabel ? 2 : 1, text: dlg.text
        });
      }

            // v117-Step1: 라운드 중 UFC 통합 룰 반칙 체크 (최대 2~3회/선수/경기)
      let rDeductA = 0, rDeductB = 0;
      const foulPairs = [
        { off: A, vic: B, offSide: "A", vicSide: "B", losing: rPtsA < rPtsB },
        { off: B, vic: A, offSide: "B", vicSide: "A", losing: rPtsB < rPtsA }
      ];
      for (const fp of foulPairs) {
        const maxFouls = fp.off.foulProfile.foulTendency === "DIRTY" ? 3 : 2;
        if (fp.off.foulCount >= maxFouls) continue;
        const rate = getFoulRatePerRoundV117(fp.off.foulProfile.foulTendency, fp.losing);
        if (rng() < rate) {
          const foul = pick(rng, UFC_FOULS_V117);
          fp.off.foulCount += 1;
          let recovery = null;
          let dedBonus = 0;
          if (foul.recoveryType) {
            recovery = getVictimRecoveryV117(fp.vic.foulProfile.grievanceLevel, foul.code, rng);
            dedBonus = recovery.deductionBonusChance || 0;
            fp.vic.stamina = clamp(fp.vic.stamina + (recovery.staminaRecover || 0), 5, 100);
            fp.vic.foulDebuff = {
              code: foul.code,
              accPenalty: recovery.accPenalty || 0,
              evadePenalty: recovery.evadePenalty || 0,
              visionPenalty: recovery.visionPenalty || 0,
              chinPenalty: recovery.chinPenalty || 0,
              persistsNextRound: Boolean(recovery.persistsNextRound),
              roundsLeft: recovery.persistsNextRound ? 1 : 0
            };
            if (recovery.visionPenalty && fp.vic.extStats && typeof fp.vic.extStats.VISION === "number") {
              fp.vic.extStats.VISION = Math.max(20, fp.vic.extStats.VISION + recovery.visionPenalty);
            }
          }
          // Warning -> Point Deduction (-1, or extreme -2)
          let action = "WARNING";
          let deduct = 0;
          const dedChance = foul.baseDeductionChance + (fp.off.foulWarnings >= 1 ? 0.35 : 0) + dedBonus;
          if (fp.off.foulWarnings >= 1 || rng() < dedChance) {
            deduct = (fp.off.foulCount >= 3 && foul.severe && rng() < 0.25) ? 2 : 1;
            action = "DEDUCTION";
            if (fp.offSide === "A") { rDeductA += deduct; totalDeductionsA += deduct; }
            else { rDeductB += deduct; totalDeductionsB += deduct; }
          } else {
            fp.off.foulWarnings += 1;
          }
          const foulEntry = {
            round: r,
            timeSec: round2(clamp(30 + rng() * (roundSec - 60), 15, roundSec - 15)),
            offender: fp.offSide,
            offenderName: fp.off.name,
            victim: fp.vicSide,
            victimName: fp.vic.name,
            code: foul.code,
            name: foul.name,
            action,
            deduct,
            crowdLevel: recovery ? recovery.crowdLevel : (action === "DEDUCTION" ? 2 : 1),
            recovery
          };
          fouls.push(foulEntry);
          const fText = `[반칙/${r}R] ${fp.off.name} → ${foul.name} (${action === "DEDUCTION" ? `감점 -${deduct}` : "심판 주의/경고"})${recovery ? ` | 피해자(${recovery.grievanceLevel}) ${recovery.note}` : ""}`;
          logs.push(fText);
          pushEvent({
            round: r, timeSec: foulEntry.timeSec, phase: "FOUL", state: combat.state, pocket: combat.pocket,
            actor: fp.offSide, defender: fp.vicSide, moveId: foul.code, moveName: foul.name,
            outcome: action, damage: 0, crowdLevel: foulEntry.crowdLevel, text: fText
          });
        }
      }

      const rKdA = Math.max(0, (A.statsLog.knockdowns || 0) - kdBeforeA);
      const rKdB = Math.max(0, (B.statsLog.knockdowns || 0) - kdBeforeB);
      const totalRPts = Math.max(1, rPtsA + rPtsB);
      const gap = rPtsA - rPtsB;
      const absGap = Math.abs(gap);
      const shareW = Math.max(rPtsA, rPtsB) / totalRPts;
      // Calibrated to actual combat-engine point distribution (p88~p90 -> ~8-14% 10-8 rounds)
      const is108A = (shareW >= 0.94 && absGap >= Math.max(265, totalRPts * 0.86)) || (rKdA >= 2 && rKdB === 0);
      const is108B = (shareW >= 0.94 && absGap >= Math.max(265, totalRPts * 0.86)) || (rKdB >= 2 && rKdA === 0);
      let sA = 9, sB = 9, rWin = "A";
      if (gap >= 0) {
        rWin = "A"; sA = 10; sB = is108A ? 8 : 9;
        A.mentalPenalty = 0;
        const mntB = (B.stats && B.stats.MNT) || 55;
        if (mntB >= 70) {
          B.mentalPenalty = 0;
          B.mentalBuff = Math.min(4, (B.mentalBuff || 0) + 2);
          B.statsLog.mentalHolds = (B.statsLog.mentalHolds || 0) + 1;
          logs.push(`[멘탈 유지] ${B.name}(MNT ${mntB}), ${r}R 열세에도 침착하게 전술을 재정비합니다 (+2).`);
        } else if (B.traits.has("T_F03") || mntB < 50) {
          B.mentalPenalty = B.traits.has("T_F03") ? 4 : 2;
          B.statsLog.mentalShakes = (B.statsLog.mentalShakes || 0) + 1;
          logs.push(`[멘탈 동요] ${B.name}(MNT ${mntB}), ${r}R 열세 충격으로 집중력이 떨어집니다 (-${B.mentalPenalty}).`);
        }
      } else {
        rWin = "B"; sB = 10; sA = is108B ? 8 : 9;
        B.mentalPenalty = 0;
        const mntA = (A.stats && A.stats.MNT) || 55;
        if (mntA >= 70) {
          A.mentalPenalty = 0;
          A.mentalBuff = Math.min(4, (A.mentalBuff || 0) + 2);
          A.statsLog.mentalHolds = (A.statsLog.mentalHolds || 0) + 1;
          logs.push(`[멘탈 유지] ${A.name}(MNT ${mntA}), ${r}R 열세에도 침착하게 전술을 재정비합니다 (+2).`);
        } else if (A.traits.has("T_F03") || mntA < 50) {
          A.mentalPenalty = A.traits.has("T_F03") ? 4 : 2;
          A.statsLog.mentalShakes = (A.statsLog.mentalShakes || 0) + 1;
          logs.push(`[멘탈 동요] ${A.name}(MNT ${mntA}), ${r}R 열세 충격으로 집중력이 떨어집니다 (-${A.mentalPenalty}).`);
        }
      }
      rawScoreA += sA; rawScoreB += sB;
      const finalSA = Math.max(7, sA - rDeductA);
      const finalSB = Math.max(7, sB - rDeductB);
      scoreA += finalSA; scoreB += finalSB;
      // Clear non-persistent debuffs at end of round; decrement persistent ones
      [A, B].forEach((ft) => {
        if (!ft.foulDebuff) return;
        if (ft.foulDebuff.persistsNextRound && ft.foulDebuff.roundsLeft > 0) {
          ft.foulDebuff.roundsLeft -= 1;
        } else {
          ft.foulDebuff = null;
        }
      });
      roundStaminaEnd.push({ round: r, stamA: round2(A.stamina), stamB: round2(B.stamina) });
      rounds.push({ round: r, finished: false, roundWinner: rWin, scoreA: finalSA, scoreB: finalSB, rawScoreA: sA, rawScoreB: sB, deductA: rDeductA, deductB: rDeductB, pointsA: Math.round(rPtsA), pointsB: Math.round(rPtsB), beats: roundBeats });
      const fmtS = (sc, d) => d > 0 ? `${sc}(-${d})` : `${sc}`;
      const dedTag = (rDeductA > 0 || rDeductB > 0) ? ` [감점 A:-${rDeductA}, B:-${rDeductB}]` : "";
      logs.push(`[${r}R 종료] 라운드 채점: ${rWin === "A" ? A.name : B.name} 우세 (${fmtS(finalSA, rDeductA)}-${fmtS(finalSB, rDeductB)})${dedTag} | 공방 ${roundBeats}비트`);

      if (r < totalRounds) {
        const recA = clamp(3.5 + (A.stats.CRD - 50) * 0.08, 1.5, 7);
        const recB = clamp(3.5 + (B.stats.CRD - 50) * 0.08, 1.5, 7);
        A.stamina = clamp(A.stamina + recA, 8, 100);
        B.stamina = clamp(B.stamina + recB, 8, 100);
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

    const totalBeats = events.length;
    const avgBeatsPerRound = rounds.length > 0 ? round2(totalBeats / rounds.length) : 0;

    return {
      weightClass, totalRounds, roundSec, winner,
      winnerName: winner === "A" ? A.name : winner === "B" ? B.name : null,
      method, finishRound, finishTime, finishMove,
      score: { A: scoreA, B: scoreB },
      scoreRaw: { A: rawScoreA, B: rawScoreB },
      deductions: { A: totalDeductionsA, B: totalDeductionsB },
      fouls,
      rounds, logs,
      events,
      totalBeats, avgBeatsPerRound, roundStaminaEnd, brawlTriggered,
      fighters: { A: reportA, B: reportB }
    };
  }

  const _TIER_RANK_V174 = {
    STREET: 0, ROOKIE: 0, LOCAL: 1, UNDERCARD: 2, MAINCARD: 3, TITLE: 4, BLACK_POT: 5, BLACK: 6, LEGEND: 7
  };

  function _getStatValV174(f, k, fallback) {
    if (!f) return fallback;
    if (f.stats && f.stats[k] != null) return Number(f.stats[k]) || fallback;
    if (f[k] != null) return Number(f[k]) || fallback;
    return fallback;
  }

  function computeUpsetSubBonusV174(actor, target, opts) {
    opts = opts || {};
    const actorWR = _getStatValV174(actor, "WR", 50);
    const targetWR = _getStatValV174(target, "WR", 50);
    const actorBJJ = _getStatValV174(actor, "BJJ", 50);
    const targetBJJ = _getStatValV174(target, "BJJ", 50);
    const grappleDiff = Math.max(actorWR - targetWR, actorBJJ - targetBJJ);
    let bonus = 0;
    if (grappleDiff >= 18) bonus += 0.12;
    else if (grappleDiff >= 12) bonus += 0.08;
    else if (grappleDiff >= 8) bonus += 0.04;
    const coachActive = Boolean(opts.coachActive || (actor && actor.coachCommandActive));
    if (bonus > 0 && coachActive) bonus += 0.06;
    return { grappleDiff, bonus, coachActive, triggered: bonus > 0 };
  }

  function computeComebackKoBonusV174(actor, target, opts) {
    opts = opts || {};
    const aHeadDmg = Number((actor && actor.damage && actor.damage.HEAD) || 0);
    const tHeadDmg = Number((target && target.damage && target.damage.HEAD) || 0);
    const aStam = Number((actor && actor.stamina != null) ? actor.stamina : 100);
    const tStam = Number((target && target.stamina != null) ? target.stamina : 100);
    const aRank = _TIER_RANK_V174[(actor && (actor.effectiveGrade || actor.grade || actor.tier)) || ""] ?? 2;
    const tRank = _TIER_RANK_V174[(target && (target.effectiveGrade || target.grade || target.tier)) || ""] ?? 2;
    const isTrailing = (aHeadDmg > tHeadDmg + 8) || (aStam + 10 < tStam) || (aRank < tRank);
    const targetCHN = _getStatValV174(target, "CHN", 55);
    const lowTargetDefense = (tStam < 65) || (targetCHN <= 52);
    const actorVIS = _getStatValV174(actor, "VIS", _getStatValV174(actor, "MNT", 50));
    const actorUNX = _getStatValV174(actor, "UNX", _getStatValV174(actor, "SPD", 50));
    const actorPOW = _getStatValV174(actor, "POW", 50);
    const highActorIQ = (actorVIS >= 60) || (actorUNX >= 60) || (actorPOW >= 62);
    if (!(isTrailing && lowTargetDefense && highActorIQ)) {
      return { bonus: 0, triggered: false, isTrailing, lowTargetDefense, highActorIQ };
    }
    let bonus = 0.045;
    if (actorPOW - targetCHN >= 8) bonus += 0.03;
    const coachActive = Boolean(opts.coachActive || (actor && actor.coachCommandActive));
    if (coachActive) bonus += 0.05;
    return { bonus, triggered: true, isTrailing, lowTargetDefense, highActorIQ, coachActive };
  }

  function resimulateFromCoachCommandV175(match, elapsedSec, coachSide, coachMod, opts) {
    opts = opts || {};
    if (!match || !match.sideA || !match.sideB) {
      return { applied: false, reason: "INVALID_MATCH" };
    }
    const side = (coachSide === "B") ? "B" : "A";
    const tSec = Math.max(0, Number(elapsedSec) || 0);
    const roundSec = Math.max(60, Number(match.roundSec) || 300);
    const totalRounds = Number(match.totalRounds) || 3;
    const startRound = Math.min(totalRounds, Math.max(1, Math.floor(tSec / roundSec) + 1));
    const baseSeed = match.seed || 175001;
    const cmdId = (coachMod && coachMod.commandId) || "CMD_COACH";
    const newSeed = `${baseSeed}|COACH|${side}|${cmdId}|${Math.floor(tSec)}`;
    const prevWinner = (match.result && match.result.winner) || null;
    const prevMethod = (match.result && match.result.method) || null;

    const fA = JSON.parse(JSON.stringify(match.sideA.fighter || {}));
    const fB = JSON.parse(JSON.stringify(match.sideB.fighter || {}));
    const stateAtT = opts.stateAtT || null;
    if (stateAtT && typeof stateAtT === "object") {
      if (stateAtT.hpA != null && fA.stats) fA.startHpPct = Math.max(15, Number(stateAtT.hpA) || 100);
      if (stateAtT.hpB != null && fB.stats) fB.startHpPct = Math.max(15, Number(stateAtT.hpB) || 100);
      if (stateAtT.stA != null) fA.startStaminaPct = Math.max(15, Number(stateAtT.stA) || 100);
      if (stateAtT.stB != null) fB.startStaminaPct = Math.max(15, Number(stateAtT.stB) || 100);
    }

    const activeMod = Object.assign({
      active: true,
      side,
      startSec: tSec,
      endSec: tSec + 20,
      commandId: cmdId,
      atkMult: 1.06,
      defMult: 1.04,
      evaBonus: 0.03,
      tdDefBonus: 0.03
    }, coachMod || {});

    const movesDb = Array.isArray(opts.movesDb) ? opts.movesDb : (root.MMA_MOVES_150 || []);
    const newRes = simulateMatchV2(fA, fB, {
      weightClass: match.weightClass || fA.weightClass || "LIGHT",
      totalRounds,
      roundSec,
      isRivalMatch: Boolean(match.isTitle || match.isRival),
      seed: newSeed,
      movesDb,
      coachCommand: activeMod
    });

    if (newRes && Array.isArray(newRes.logs)) {
      newRes.logs.unshift(`[코치 작전 개입 ${Math.floor(tSec)}초] ${side === "A" ? fA.name : fB.name} 코너 작전 반영 → 잔여 전개 실시간 재연산`);
    }

    return {
      applied: true,
      coachSide: side,
      elapsedSec: tSec,
      startRound,
      commandId: cmdId,
      seedUsed: newSeed,
      prevWinner,
      prevMethod,
      winnerChanged: Boolean(prevWinner && newRes && newRes.winner !== prevWinner),
      methodChanged: Boolean(prevMethod && newRes && newRes.method !== prevMethod),
      result: newRes
    };
  }


  // ===== v211: 철권식 레이지 모드 (RAGE MODE) — 공정·결정론적 (BB LIVE 10인 동일 결과) =====
  const GRADE_RANK_V211 = {
    LOCAL: 1, ROOKIE: 1,
    UNDERCARD: 2,
    MAINCARD: 3, MAIN: 3,
    TITLE: 4, CONTENDER: 4, CHAMPION: 4,
    LEGEND: 5,
  };
  function normalizeGradeKeyV211(f) {
    const raw = String((f && (f.effectiveGrade || f.grade)) || "LOCAL").trim().toUpperCase();
    if (raw === "로컬" || raw === "루키") return "LOCAL";
    if (raw === "언더카드") return "UNDERCARD";
    if (raw === "메인카드" || raw === "메인") return "MAINCARD";
    if (raw === "타이틀" || raw === "챔피언") return "TITLE";
    if (raw === "레전드") return "LEGEND";
    return raw;
  }
  function getRageThresholdPctV211(fighter, opponent) {
    const rSelf = GRADE_RANK_V211[normalizeGradeKeyV211(fighter)] || 1;
    const rOpp = GRADE_RANK_V211[normalizeGradeKeyV211(opponent)] || 1;
    return (rOpp - rSelf >= 1) ? 20 : 10;
  }
  function getRageModifiersV211(fighterState, opponentState) {
    const thresholdPct = (fighterState && Number(fighterState.rageThreshold)) || getRageThresholdPctV211(fighterState, opponentState);
    if (fighterState && fighterState.rageActive) {
      return { active: true, dmgMult: 1.18, finishMult: 1.12, tdEscMult: 1.10, thresholdPct };
    }
    return { active: false, dmgMult: 1.0, finishMult: 1.0, tdEscMult: 1.0, thresholdPct };
  }
  function evaluateRageTriggerV211(fighterState, opponentState, logs) {
    if (!fighterState || fighterState.rageTriggered) return false;
    const maxHp = Number(fighterState.maxHp) || 100;
    const hpPct = (fighterState.hp != null) ? ((Number(fighterState.hp) / maxHp) * 100) : 100;
    const thresholdPct = getRageThresholdPctV211(fighterState, opponentState);
    if (hpPct <= thresholdPct) {
      fighterState.rageTriggered = true;
      fighterState.rageActive = true;
      fighterState.rageThreshold = thresholdPct;
      if (Array.isArray(logs)) {
        logs.push(`🔥 [RAGE] ${fighterState.name || "선수"} 레이지 모드 발동! (HP ${Math.max(0, Math.round(hpPct))}% · 기준 ${thresholdPct}%)`);
      }
      return true;
    }
    return false;
  }

  return {
    POCKETS, POCKET_LABEL, POSITION_LABEL, WEIGHT_RULES, TACTIC_FOCUS, TACTIC_PACE, UFC_FOULS_V117,
    simulateMatchV2, computeUpsetSubBonusV174, computeComebackKoBonusV174, resimulateFromCoachCommandV175,
    GRADE_RANK_V211, getRageThresholdPctV211, getRageModifiersV211, evaluateRageTriggerV211
  };
});


  if (typeof globalThis !== "undefined") {
    globalThis.BNBC_COMBAT_AUDIT_V241 = function (rawFighter) {
      const r = rawFighter || {};
      const sigs = [];
      if (r.signatureMove) sigs.push(typeof r.signatureMove === "string" ? r.signatureMove : r.signatureMove.moveId);
      if (Array.isArray(r.signatureMoves)) {
        r.signatureMoves.forEach(it => {
          const id = typeof it === "string" ? it : (it && (it.moveId || it.id));
          if (id && !sigs.includes(id)) sigs.push(id);
        });
      }
      return {
        name: r.name || "FIGHTER",
        archetypeCode: r.archetypeCode || "STANDARD_ALLROUNDER",
        style: (r.tactic && r.tactic.style) || "BALANCED",
        traitsCount: Array.isArray(r.traits) ? r.traits.length : 0,
        signatureMoves: sigs,
        hasStats: Boolean(r.stats || r.effectiveStats || r.baseStats),
        hasSponsor: Boolean(r.sponsor)
      };
    };
  }
