/**
 * ============================================================================
 * MMA GYM MANAGER - WEEKLY PVP, LEAGUE & SETTLEMENT ENGINE (mma/mma-pvp.js)
 * ============================================================================
 * 1. 경량급/중량급 ELO (초기 1000, 배치 K=40 / 일반 K=28 / 타이틀 K=36, 피니시 +3, NPC 50%)
 * 2. 챔피언 벨트 & 5R 방어전 (수당 1.5x[합산 상한 1.8x], 주간 수당 +300만, 방어 티켓 +1)
 * 3. 도장 복수전 (KO·SUB 패배 또는 2주+ 부상 시 복수권 발급, 유효 3주, 동일 도장 4주 쿨타임)
 * 4. 수요일 18:00 마감 · 20:00 BB LIVE 매칭 (타이틀 → 복수전 → ELO 근접+연속 리매치 회피 → 홀수 NPC 배정)
 * 5. 잠수 3단계 (1주 정상 / 2주 이자 면제 경고 / 3주 자동 동면: 자금·부상 동결+벨트 반납, 복귀 시 ELO -50)
 * 6. 일요일 22:00 정산 (미출전 훈련·재활·특성 반영, PA 붕괴/개화, 파산 유예 및 계정 자산 보존 리셋)
 * ============================================================================
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MMAPvpEngine = factory(root);
  }
})(typeof self !== "undefined" ? self : this, function (root) {
  "use strict";

  const PVP_CONFIG = {
    INITIAL_ELO: 1000,
    ELO_K_PLACEMENT: 40,
    ELO_K_NORMAL: 28,
    ELO_K_TITLE: 36,
    ELO_FINISH_BONUS: 3,
    ELO_NPC_MULTIPLIER: 0.5,
    TOP10_DECAY_WEEKS: 3,
    TOP10_DECAY_AMOUNT: 15,
    GYM_BELT_SCORE_BONUS: 150,

    TITLE_MIN_WEEK: 4,
    TITLE_MIN_FIGHTS: 10,
    TITLE_MIN_ENTRIES: 4,
    CHAMP_WEEKLY_STIPEND: 300,
    CHAMP_DEFENSE_TICKET: 5,
    CHAMP_DODGE_STRIP_WEEKS: 3,
    CHAMP_INJURY_VACATE_WEEKS: 5,
    MAX_PURSE_MULTIPLIER: 1.8,

    GRUDGE_VALID_WEEKS: 3,
    GRUDGE_PAIR_COOLDOWN: 4,
    GRUDGE_WIN_TICKET: 1,
    REMATCH_SWAP_ELO_GAP: 150,

    DORMANT_THRESHOLD_WEEKS: 3,
    DORMANT_WAKE_ELO_PENALTY: 50,

    STARTING_CASH: 2000,
    WEEKLY_LOAN_INTEREST: 0.05
  };

  // v140: 시설 5단계 확장 (T5 = 사용자 요청 "4억 월드클래스 랩")
  // 금액 단위: 만 원 (6000 = 6,000만 원, 15000 = 1억 5,000만 원, 40000 = 4억 원)
  const GYMS = [
    { tier: 1, name: "지하 단칸방",             moveCost: 0,     fixedWeekly: 150,  perFighter: 70,  rehabPerInjured: 50,  trainBonus: 0.00, debtLimit: -1000 },
    { tier: 2, name: "동네 체육관",             moveCost: 600,   fixedWeekly: 350,  perFighter: 100, rehabPerInjured: 80,  trainBonus: 0.10, debtLimit: -1000 },
    { tier: 3, name: "프로 아카데미",           moveCost: 6000,  fixedWeekly: 750,  perFighter: 140, rehabPerInjured: 120, trainBonus: 0.20, debtLimit: -1500 },
    { tier: 4, name: "월드 클래스 랩",          moveCost: 15000, fixedWeekly: 1400, perFighter: 200, rehabPerInjured: 180, trainBonus: 0.35, debtLimit: -2500 },
    { tier: 5, name: "월드클래스 퍼포먼스 랩",  moveCost: 40000, fixedWeekly: 2400, perFighter: 280, rehabPerInjured: 260, trainBonus: 0.50, debtLimit: -4000 }
  ];

  const GYM_MOVE_COSTS_V140 = { 1: 0, 2: 600, 3: 6000, 4: 15000, 5: 40000 };

  // v147: 체육관 등급별(T1~T5) 스폰서 개편 + 챔피언 벨트 전용 글로벌 브랜드
  const SPONSORS_V143 = [
    {
      id: "BUTCHER",
      name: "동네 정육점 후원",
      shortName: "동네 정육점",
      baseWeekly: 120,
      tier: 1,
      allowedTiers: [1],
      requireChamp: false,
      riskLevel: "LOW",
      riskBadge: "무패널티 · T1 전용",
      riskSummary: "T1 지하 단칸방 전용 · 패널티 없음",
      penaltyFee: 0,
      penaltyRep: 0,
      scandalChance: 0,
      scandalCutRate: 0,
      scandalRep: 0,
      scandalLabel: "",
      demoteTo: null
    },
    {
      id: "FITNESS",
      name: "지역 피트니스 체인",
      shortName: "피트니스 체인",
      baseWeekly: 250,
      tier: 2,
      allowedTiers: [2, 3, 4, 5],
      requireChamp: false,
      riskLevel: "LOW",
      riskBadge: "무패널티 · 안정형",
      riskSummary: "T2~T5 체육관 · 패널티 없음",
      penaltyFee: 0,
      penaltyRep: 0,
      scandalChance: 0,
      scandalCutRate: 0,
      scandalRep: 0,
      scandalLabel: "",
      demoteTo: null
    },
    {
      id: "SUPPLEMENT",
      name: "보충제 전문 기업",
      shortName: "보충제 기업",
      baseWeekly: 400,
      tier: 2,
      allowedTiers: [2],
      requireChamp: false,
      riskLevel: "MEDIUM",
      riskBadge: "중간 리스크",
      riskSummary: "패배/부상 시 위약금 -200만 · 평판 -10 (무사고 시 12% 구설수: 지급액 30% 삭감 · 평판 -10)",
      penaltyFee: 200,
      penaltyRep: -10,
      scandalChance: 0.12,
      scandalCutRate: 0.30,
      scandalRep: -10,
      scandalLabel: "성분·SNS 구설수",
      demoteTo: null
    },
    {
      id: "PREM_SUPPLEMENT",
      name: "프리미엄 보충제 전문 기업",
      shortName: "프리미엄 보충제",
      baseWeekly: 500,
      tier: 3,
      allowedTiers: [3, 4, 5],
      requireChamp: false,
      riskLevel: "MED_HIGH",
      riskBadge: "중상 리스크",
      riskSummary: "패배/부상 시 위약금 -280만 · 평판 -12 (무사고 시 13% 구설수: 지급액 35% 삭감 · 평판 -12)",
      penaltyFee: 280,
      penaltyRep: -12,
      scandalChance: 0.13,
      scandalCutRate: 0.35,
      scandalRep: -12,
      scandalLabel: "성분·SNS 구설수",
      demoteTo: null
    },
    {
      id: "APPAREL",
      name: "스포츠 어패럴 파트너",
      shortName: "스포츠 어패럴",
      baseWeekly: 650,
      tier: 4,
      allowedTiers: [4, 5],
      requireChamp: false,
      riskLevel: "HIGH_MID",
      riskBadge: "상 리스크",
      riskSummary: "패배/부상 시 위약금 -380만 · 평판 -15 (무사고 시 14% 구설수: 지급액 40% 삭감 · 평판 -15)",
      penaltyFee: 380,
      penaltyRep: -15,
      scandalChance: 0.14,
      scandalCutRate: 0.40,
      scandalRep: -15,
      scandalLabel: "화보·계약 구설수",
      demoteTo: null
    },
    {
      id: "MEDIA",
      name: "미디어 중계 파트너",
      shortName: "미디어 중계",
      baseWeekly: 700,
      tier: 5,
      allowedTiers: [5],
      requireChamp: false,
      riskLevel: "HIGH_MID",
      riskBadge: "상 리스크",
      riskSummary: "패배/부상 시 위약금 -430만 · 평판 -18 (무사고 시 14% 구설수: 지급액 45% 삭감 · 평판 -18)",
      penaltyFee: 430,
      penaltyRep: -18,
      scandalChance: 0.14,
      scandalCutRate: 0.45,
      scandalRep: -18,
      scandalLabel: "방송·여론 구설수",
      demoteTo: null
    },
    {
      id: "GLOBAL",
      name: "글로벌 브랜드",
      shortName: "글로벌 브랜드",
      baseWeekly: 800,
      tier: 6,
      allowedTiers: [1, 2, 3, 4, 5],
      requireChamp: true,
      riskLevel: "HIGH",
      riskBadge: "고위험 · 챔피언 전용",
      riskSummary: "챔피언 1명+ 보유 시 해금 · 벨트 전부 상실 시 체육관 등급별 하위 스폰서 자동 강등 · 패배/방어 실패/부상 시 위약금 -500만 · 평판 -20 (무사고 시 15% 이미지 훼손: 지급액 50% 삭감 · 평판 -20)",
      penaltyFee: 500,
      penaltyRep: -20,
      scandalChance: 0.15,
      scandalCutRate: 0.50,
      scandalRep: -20,
      scandalLabel: "이미지 훼손",
      demoteTo: "체육관 등급별 하위 스폰서"
    }
  ];

  const TIER_FALLBACK_SPONSOR_V147 = {
    1: "BUTCHER",
    2: "SUPPLEMENT",
    3: "PREM_SUPPLEMENT",
    4: "APPAREL",
    5: "MEDIA"
  };

  function getSponsorDefV143(idOrName) {
    const key = String(idOrName || "").trim();
    if (!key) return null;
    const low = key.toLowerCase();
    return SPONSORS_V143.find(s =>
      s.id.toLowerCase() === low ||
      s.name === key ||
      s.shortName === key ||
      (s.id === "GLOBAL" && /글로벌/.test(key)) ||
      (s.id === "MEDIA" && /미디어|중계/.test(key)) ||
      (s.id === "APPAREL" && /어패럴/.test(key)) ||
      (s.id === "PREM_SUPPLEMENT" && /프리미엄/.test(key) && /보충제/.test(key)) ||
      (s.id === "SUPPLEMENT" && /보충제/.test(key) && !/프리미엄/.test(key)) ||
      (s.id === "FITNESS" && /피트니스/.test(key)) ||
      (s.id === "BUTCHER" && /정육점/.test(key))
    ) || null;
  }

  function getFallbackSponsorByTierV147(gymTier) {
    const t = Math.max(1, Math.min(5, Math.round(Number(gymTier) || 1)));
    return getSponsorDefV143(TIER_FALLBACK_SPONSOR_V147[t] || "BUTCHER");
  }

  function getAvailableSponsorsForTierV147(gymTier) {
    const t = Math.max(1, Math.min(5, Math.round(Number(gymTier) || 1)));
    return SPONSORS_V143.filter(s => s.requireChamp || (Array.isArray(s.allowedTiers) && s.allowedTiers.includes(t)));
  }

  function isSameUserIdV143(a, b) {
    const sa = String(a || "").trim().toLowerCase();
    const sb = String(b || "").trim().toLowerCase();
    return Boolean(sa && sb && sa === sb);
  }

  function countBeltsObjV143(belts) {
    if (!belts) return 0;
    if (typeof belts === "number") return belts > 0 ? belts : 0;
    if (Array.isArray(belts)) return belts.filter(Boolean).length;
    if (typeof belts === "object") {
      let n = 0;
      for (const [k, v] of Object.entries(belts)) {
        if (!v) continue;
        if (k === "count" || k === "total") {
          const num = Number(v);
          if (Number.isFinite(num) && num > 0) n += num;
        } else if (typeof v === "boolean") {
          if (v) n += 1;
        } else if (typeof v === "number") {
          if (v > 0) n += v;
        } else if (typeof v === "object") {
          n += 1;
        } else if (typeof v === "string" && v.trim() && v.trim().toLowerCase() !== "none") {
          n += 1;
        }
      }
      return n;
    }
    return 0;
  }

  function accountHasChampionBeltV143(account, league, userId) {
    if (!account || typeof account !== "object") return false;
    const uidCandidates = [userId, account.userId, account.memberId, account.nickname].filter(Boolean);
    const activeFighters = [];
    if (account.roster && typeof account.roster === "object") {
      ["LIGHT", "HEAVY"].forEach(wc => {
        const arr = Array.isArray(account.roster[wc]) ? account.roster[wc] : [];
        arr.forEach(f => { if (f && !f.isRetired) activeFighters.push(f); });
      });
    }
    const fighterIds = new Set(activeFighters.map(f => f.id).filter(Boolean));

    // 1) league.divisions[wc].champion (정본 라이브 상태)
    if (league && league.divisions && typeof league.divisions === "object") {
      for (const wc of ["LIGHT", "HEAVY"]) {
        const ch = league.divisions[wc] && league.divisions[wc].champion;
        if (!ch) continue;
        if (uidCandidates.some(u => isSameUserIdV143(u, ch.userId))) return true;
        if (ch.fighterId && fighterIds.has(ch.fighterId)) return true;
      }
    }
    // 2) account.belts (get_bnbc_mma_hub 및 로컬 동기화 구조)
    if (countBeltsObjV143(account.belts) > 0) return true;
    // 3) account.champion (get_bnbc_mma_hub 및 단일 챔피언 슬롯 구조)
    if (account.champion && typeof account.champion === "object") {
      if (account.champion.fighterId || account.champion.userId || account.champion.LIGHT || account.champion.HEAVY) {
        return true;
      }
    } else if (typeof account.champion === "string" && account.champion.trim()) {
      return true;
    } else if (account.champion === true) {
      return true;
    }
    // 4) 로스터 파이터 플래그
    if (activeFighters.some(f => f.isChampion === true)) return true;
    return false;
  }

  function syncAccountBeltSnapshotV143(account, league, userId, wc, championObjOrNull) {
    if (!account || typeof account !== "object") return;
    if (!account.belts || typeof account.belts !== "object" || Array.isArray(account.belts)) {
      account.belts = {};
    }
    if (championObjOrNull) {
      account.belts[wc] = {
        fighterId: championObjOrNull.fighterId,
        fighterName: championObjOrNull.fighterName || "",
        wonWeek: championObjOrNull.wonWeek || 0,
        defenses: championObjOrNull.defenses || 0
      };
      account.champion = {
        userId: championObjOrNull.userId || userId || "",
        fighterId: championObjOrNull.fighterId,
        fighterName: championObjOrNull.fighterName || "",
        weightClass: wc
      };
    } else {
      delete account.belts[wc];
      if (account.champion && typeof account.champion === "object" && account.champion.weightClass === wc) {
        const remWc = wc === "LIGHT" ? "HEAVY" : "LIGHT";
        const rem = account.belts[remWc];
        account.champion = rem ? { userId: userId || "", fighterId: rem.fighterId, fighterName: rem.fighterName || "", weightClass: remWc } : null;
      }
    }
  }

  function appendSponsorLogV143(account, msg, kind = "INFO", weekKey = "") {
    if (!account || typeof account !== "object") return;
    if (!Array.isArray(account.sponsorLogs)) account.sponsorLogs = [];
    account.sponsorLogs.unshift({ weekKey: weekKey || account.weekKey || "", kind, msg, ts: Date.now() });
    if (account.sponsorLogs.length > 20) account.sponsorLogs.length = 20;
  }

  function enforceGlobalSponsorEligibilityV143(account, league, userId, reason = "챔피언 벨트 상실") {
    if (!account || !account.sponsor) return { demoted: false };
    const def = getSponsorDefV143(account.sponsor.id || account.sponsor.name);
    if (!def || def.id !== "GLOBAL") return { demoted: false };
    if (accountHasChampionBeltV143(account, league, userId)) return { demoted: false };
    const gymTier = Math.max(1, Math.min(5, Math.round(Number(account.gymTier) || 1)));
    const fallback = getFallbackSponsorByTierV147(gymTier);
    account.sponsor = {
      id: fallback.id,
      name: fallback.name,
      baseWeekly: fallback.baseWeekly,
      tier: fallback.tier,
      demotedFrom: def.name,
      demotedAt: Date.now()
    };
    const msg = `[스폰서 자동 강등] ${reason}(T${gymTier}) → ${def.name}(${def.baseWeekly}만)에서 ${fallback.name}(${fallback.baseWeekly}만)으로 전환되었습니다.`;
    appendSponsorLogV143(account, msg, "DEMOTE");
    return { demoted: true, from: def.name, to: fallback.name, toId: fallback.id, toWeekly: fallback.baseWeekly, message: msg };
  }

  function enforceGymTierSponsorCompatibilityV147(account, league, userId, reason = "체육관 등급 변경") {
    if (!account || !account.sponsor) return { changed: false };
    const globalCheck = enforceGlobalSponsorEligibilityV143(account, league, userId, "챔피언 벨트 미보유");
    if (globalCheck.demoted) return { changed: true, from: globalCheck.from, to: globalCheck.to, message: globalCheck.message };
    const def = getSponsorDefV143(account.sponsor.id || account.sponsor.name);
    if (!def || def.requireChamp) return { changed: false };
    const gymTier = Math.max(1, Math.min(5, Math.round(Number(account.gymTier) || 1)));
    if (Array.isArray(def.allowedTiers) && def.allowedTiers.includes(gymTier)) {
      return { changed: false };
    }
    const target = (def.id === "SUPPLEMENT" && gymTier >= 3)
      ? getSponsorDefV143("PREM_SUPPLEMENT")
      : getFallbackSponsorByTierV147(gymTier);
    if (!target || target.id === def.id) return { changed: false };
    account.sponsor = {
      id: target.id,
      name: target.name,
      baseWeekly: target.baseWeekly,
      tier: target.tier,
      demotedFrom: def.name,
      demotedAt: Date.now()
    };
    const msg = `[스폰서 자동 전환] ${reason}(T${gymTier}) → ${def.name}(${def.baseWeekly}만)에서 ${target.name}(${target.baseWeekly}만)으로 전환되었습니다.`;
    appendSponsorLogV143(account, msg, target.baseWeekly < def.baseWeekly ? "DEMOTE" : "INFO");
    return { changed: true, from: def.name, to: target.name, toId: target.id, toWeekly: target.baseWeekly, message: msg };
  }

  function applySponsorPenaltyV143(account, sponsorDef, ctx, rng) {
    const events = [];
    let incomeCut = 0;
    let penaltyFee = 0;
    let repDelta = 0;
    if (!account || !sponsorDef || sponsorDef.riskLevel === "LOW" || !(sponsorDef.penaltyFee > 0 || sponsorDef.scandalChance > 0)) {
      return { incomeCut, penaltyFee, repDelta, events };
    }
    const baseIncome = Math.max(0, Number(ctx.sponsorIncome || 0));
    const reasons = [];
    if (sponsorDef.id === "GLOBAL" && ctx.lostTitleDefense) reasons.push("타이틀 방어 실패");
    else if (ctx.lostMatch) reasons.push("경기 패배");
    if (ctx.hasInjury) reasons.push("소속 파이터 부상");
    if (reasons.length > 0 && sponsorDef.penaltyFee > 0) {
      penaltyFee = sponsorDef.penaltyFee;
      repDelta = sponsorDef.penaltyRep || 0;
      events.push(`[${sponsorDef.shortName} 패널티] ${reasons.join("·")} 발생 → 위약금 -${penaltyFee}만 · 평판 ${repDelta}`);
    } else if (typeof rng === "function" && sponsorDef.scandalChance > 0 && rng() < sponsorDef.scandalChance) {
      incomeCut = Math.round(baseIncome * (sponsorDef.scandalCutRate || 0));
      repDelta = sponsorDef.scandalRep || 0;
      const pctTxt = Math.round((sponsorDef.scandalCutRate || 0) * 100);
      events.push(`[${sponsorDef.shortName} ${sponsorDef.scandalLabel || "구설수"}] 대외 구설수 발생 → 스폰서금 -${incomeCut}만(${pctTxt}% 삭감) · 평판 ${repDelta}`);
    }
    if (repDelta !== 0) {
      account.alignment = clamp(Number(account.alignment || 0) + repDelta, -100, 100);
    }
    events.forEach(msg => appendSponsorLogV143(account, msg, "PENALTY", ctx.weekKey));
    return { incomeCut, penaltyFee, repDelta, events };
  }


  const GYM_ROOMS_V140 = [
    // T2 동네 체육관 (거친 기초·체력·근성)
    { id: "t2_bag",       minTier: 2, type: "STAT",     name: "낡은 샌드백 존",          cost: 80,  weeklyLimit: 2, stats: { STR: 0.6, POW: 0.6 },   manualExp: 0,  fatigue: 0,   rehabWeeks: 0, moveExp: 0,   desc: "타격(STR)·파워(POW) 소폭 강화(+0.6)" },
    { id: "t2_circuit",   minTier: 2, type: "STAT",     name: "체력 서킷 코너",          cost: 70,  weeklyLimit: 2, stats: { CRD: 0.6, CHN: 0.6 },   manualExp: 0,  fatigue: 0,   rehabWeeks: 0, moveExp: 0,   desc: "체력(CRD)·턱(CHN) 기초 단련(+0.6)" },
    { id: "t2_mat",       minTier: 2, type: "POLISH",   name: "기본기 매트",             cost: 100, weeklyLimit: 2, stats: {},                     manualExp: 2,  fatigue: 0,   rehabWeeks: 0, moveExp: 35,  desc: "보유 기술 숙련 EXP +35 · 단련 교재 +2" },
    // T3 프로 아카데미 (체계적 전술·스파링·기술 분석)
    { id: "t3_cage",      minTier: 3, type: "STAT",     name: "프로 스파링 케이지",      cost: 180, weeklyLimit: 2, stats: { STR: 0.5, SPD: 0.5, POW: 0.5, CRD: 0.5 }, manualExp: 0, fatigue: 0, rehabWeeks: 0, moveExp: 0, desc: "실전 타격·속도·파워·체력 균형 성장(+0.5)" },
    { id: "t3_grappling", minTier: 3, type: "STAT",     name: "그래플링 드릴 룸",       cost: 160, weeklyLimit: 2, stats: { WR: 1.1, BJJ: 1.1 },  manualExp: 0,  fatigue: 0,   rehabWeeks: 0, moveExp: 0,   desc: "레슬링(WR)·주짓수(BJJ) 집중 연마(+1.1)" },
    { id: "t3_video",     minTier: 3, type: "POLISH",   name: "기술 비디오 분석실",      cost: 100, weeklyLimit: 2, stats: {},                     manualExp: 4,  fatigue: 0,   rehabWeeks: 0, moveExp: 60,  desc: "보유 기술 숙련 EXP +60 · 단련 교재 +4" },
    { id: "t3_ice",       minTier: 3, type: "RECOVERY", name: "리커버리 아이스 배스",    cost: 150, weeklyLimit: 1, stats: {},                     manualExp: 0,  fatigue: -22, rehabWeeks: 1, moveExp: 0,   desc: "피로 -22 · 부상 회복 보조 -1주" },
    // T4 월드 클래스 랩 (과학적 최적화·시그니처 연마)
    { id: "t4_biomech",   minTier: 4, type: "STAT",     name: "바이오메카닉스 퍼포먼스 룸", cost: 350, weeklyLimit: 2, stats: { SPD: 1.0, STR: 1.0, POW: 1.0, CRD: 1.0 }, manualExp: 0, fatigue: 0, rehabWeeks: 0, moveExp: 0, desc: "SPD·STR·POW·CRD 정밀 성장(+1.0)" },
    { id: "t4_neuro",     minTier: 4, type: "STAT",     name: "멘탈·뉴로 포커스 챔버",  cost: 300, weeklyLimit: 2, stats: { MNT: 1.4, CHN: 1.4 }, manualExp: 0,  fatigue: 0,   rehabWeeks: 0, moveExp: 0,   desc: "멘탈(MNT)·턱(CHN) 집중 강화(+1.4)" },
    { id: "t4_siglab",    minTier: 4, type: "POLISH",   name: "시그니처 연구 랩",        cost: 100, weeklyLimit: 2, stats: {},                     manualExp: 6,  fatigue: 0,   rehabWeeks: 0, moveExp: 95,  desc: "보유 기술/시그니처 숙련 EXP +95 · 단련 교재 +6" },
    { id: "t4_medical",   minTier: 4, type: "RECOVERY", name: "스포츠 메디컬 센터",      cost: 320, weeklyLimit: 2, stats: {},                     manualExp: 0,  fatigue: -35, rehabWeeks: 1, moveExp: 0,   desc: "피로 -35 · 부상 회복 -1주" },
    // T5 월드클래스 퍼포먼스 랩 (4억 신규 정점 연구소)
    { id: "t5_ai_sim",    minTier: 5, type: "STAT",     name: "AI 모션 시뮬레이터",      cost: 600, weeklyLimit: 2, stats: { STR: 0.9, SPD: 0.9, CRD: 0.9, BJJ: 0.9, WR: 0.9, POW: 0.9, CHN: 0.9, MNT: 0.9 }, manualExp: 0, fatigue: 0, rehabWeeks: 0, moveExp: 0, desc: "8스탯 전원 정밀 균형 강화(+0.9)" },
    { id: "t5_grand_sig", minTier: 5, type: "POLISH",   name: "그랜드 시그니처 마스터 랩", cost: 100, weeklyLimit: 2, stats: {},                   manualExp: 10, fatigue: 0,   rehabWeeks: 0, moveExp: 140, desc: "보유 기술/시그니처 숙련 EXP +140 · 단련 교재 +10" },
    { id: "t5_hyper_pod", minTier: 5, type: "RECOVERY", name: "하이퍼 리커버리 포드",    cost: 550, weeklyLimit: 2, stats: {},                     manualExp: 0,  fatigue: -50, rehabWeeks: 2, moveExp: 0,   desc: "피로 -50 · 부상 고속 회복 -2주" }
  ];

  function getFighterOwnedMovesV142(fighter) {
    if (!fighter || typeof fighter !== "object") return [];
    const seen = new Set();
    const out = [];
    const add = (m) => {
      const id = (m && typeof m === "object") ? String(m.id || m.code || "").trim() : String(m || "").trim();
      if (!id || id === "BASIC_COMBO" || seen.has(id)) return;
      seen.add(id);
      out.push(id);
    };
    if (fighter.signatureMove) add(fighter.signatureMove);
    if (fighter.signature && (fighter.signature.id || fighter.signature.code)) add(fighter.signature.id || fighter.signature.code);
    if (Array.isArray(fighter.moves)) fighter.moves.forEach(add);
    if (Array.isArray(fighter.skills)) fighter.skills.forEach(add);
    if (Array.isArray(fighter.learnedMoves)) fighter.learnedMoves.forEach(add);
    return out;
  }

  function getGymRoomUsageV140(account, roomId, weekKey) {
    const wk = String(weekKey || (account && account.weekKey) || "CURRENT");
    if (!account || !account.gymRoomUsage || !account.gymRoomUsage[wk]) return 0;
    return Number(account.gymRoomUsage[wk][roomId] || 0);
  }

  function useGymFacilityRoomV140(account, roomId, fighterId, moveId, opts = {}) {
    if (!account || typeof account !== "object") return { ok: false, message: "계정 정보가 없습니다." };
    const room = GYM_ROOMS_V140.find(r => r.id === roomId);
    if (!room) return { ok: false, message: "존재하지 않는 단련실입니다." };
    const tier = Math.max(1, Number(account.gymTier || 1));
    if (tier < room.minTier) {
      return { ok: false, message: `이 단련실은 ${room.minTier}단계 이상 체육관에서 이용할 수 있습니다.` };
    }
    const wk = String(opts.weekKey || account.weekKey || "CURRENT");
    const used = getGymRoomUsageV140(account, room.id, wk);
    if (used >= room.weeklyLimit) {
      return { ok: false, message: `${room.name}의 이번 주 이용 한도(${room.weeklyLimit}회)를 모두 사용했습니다.` };
    }
    if (Number(account.cash || 0) < room.cost) {
      return { ok: false, message: `체육관 자금이 부족합니다. (필요: ${room.cost.toLocaleString()}만 원)` };
    }
    let fighter = null;
    ["LIGHT", "HEAVY"].forEach(wc => {
      const arr = (account.roster && Array.isArray(account.roster[wc])) ? account.roster[wc] : [];
      const found = arr.find(x => x && x.id === fighterId);
      if (found) fighter = found;
    });
    if (!fighter) return { ok: false, message: "대상 파이터를 찾을 수 없습니다." };

    let targetMove = "";
    if (room.type === "POLISH") {
      const ownedMoves = getFighterOwnedMovesV142(fighter);
      if (ownedMoves.length === 0) {
        return { ok: false, message: "보유한 기술이 없습니다." };
      }
      targetMove = String(moveId || "").trim();
      if (!targetMove || !ownedMoves.includes(targetMove)) {
        return { ok: false, message: "선택한 파이터가 실제로 보유한 기술만 연마할 수 있습니다." };
      }
    }

    account.cash = Number(account.cash || 0) - room.cost;
    if (!account.gymRoomUsage || typeof account.gymRoomUsage !== "object") account.gymRoomUsage = {};
    if (!account.gymRoomUsage[wk] || typeof account.gymRoomUsage[wk] !== "object") account.gymRoomUsage[wk] = {};
    account.gymRoomUsage[wk][room.id] = used + 1;

    const statDeltas = {};
    if (room.stats && typeof room.stats === "object") {
      if (!fighter.stats || typeof fighter.stats !== "object") fighter.stats = {};
      const _curWkNum180 = Number((opts && opts.currentWeekNumber) || 0) || 1;
      const _reboundActive180 = Number(fighter.reboundBoostUntilWeek || 0) >= _curWkNum180 && Number(fighter.reboundBoostUntilWeek || 0) > 0;
      const _reboundMult180 = _reboundActive180 ? 1.25 : 1.0;
      Object.keys(room.stats).forEach(sk => {
        const inc = round2(Number(room.stats[sk] || 0) * _reboundMult180);
        if (inc > 0) {
          const prev = round2(Number(fighter.stats[sk] || 50));
          const roomStatCap = Math.max(100, Math.min(120, Number(fighter.pa) || 100));
          const next = round2(clamp(prev + inc, 0, roomStatCap));
          fighter.stats[sk] = next;
          statDeltas[sk] = round2(next - prev);
        }
      });
    }

    if (room.manualExp > 0) {
      account.trainingManualExp = Number(account.trainingManualExp || 0) + room.manualExp;
    }
    if (room.fatigue < 0) {
      fighter.fatigue = Math.max(0, Number(fighter.fatigue || 0) + room.fatigue);
    }
    if (room.rehabWeeks > 0 && Number(fighter.suspensionWeeks || 0) > 0) {
      fighter.suspensionWeeks = Math.max(0, Number(fighter.suspensionWeeks || 0) - room.rehabWeeks);
    }

    let moveResult = null;
    if (room.type === "POLISH" && room.moveExp > 0) {
      if (!fighter.moveMastery || typeof fighter.moveMastery !== "object") fighter.moveMastery = {};
      const cur = fighter.moveMastery[targetMove] || { level: 1, exp: 0, hitBonus: 0, dmgBonus: 0 };
      let exp = Number(cur.exp || 0) + room.moveExp;
      let lv = Math.max(1, Number(cur.level || 1));
      let leveled = false;
      while (exp >= 100 && lv < 10) {
        exp -= 100;
        lv += 1;
        leveled = true;
      }
      if (lv >= 10) exp = Math.min(exp, 100);
      fighter.moveMastery[targetMove] = {
        level: lv,
        exp,
        hitBonus: round2((lv - 1) * 0.5),
        dmgBonus: round2((lv - 1) * 1.0)
      };
      if (leveled && targetMove === fighter.signatureMove) {
        fighter.signatureLevel = Math.min(10, Math.max(Number(fighter.signatureLevel || 1) + 1, lv));
      }
      moveResult = { moveId: targetMove, level: lv, exp, leveled, hitBonus: fighter.moveMastery[targetMove].hitBonus, dmgBonus: fighter.moveMastery[targetMove].dmgBonus };
    }

    const parts = [`${fighter.name} · [${room.name}] 완료 (-${room.cost.toLocaleString()}만)`];
    if (Object.keys(statDeltas).length) {
      parts.push(Object.keys(statDeltas).map(k => `${k}+${statDeltas[k]}`).join(", "));
    }
    if (moveResult) {
      parts.push(`기술 숙련 Lv.${moveResult.level} (${moveResult.exp}/100)${moveResult.leveled ? " ★레벨업!" : ""}`);
    }
    if (room.manualExp > 0) parts.push(`교재 +${room.manualExp}`);
    if (room.fatigue < 0) parts.push(`피로 ${room.fatigue}`);
    if (room.rehabWeeks > 0) parts.push(`부상 -${room.rehabWeeks}주`);
    return {
      ok: true,
      message: parts.join(" · "),
      room,
      fighter,
      statDeltas,
      moveResult,
      remainingUses: Math.max(0, room.weeklyLimit - (used + 1))
    };
  }

  const STAT_KEYS = ["STR", "SPD", "CRD", "BJJ", "WR", "POW", "CHN", "MNT"];

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round2(v) { return Math.round(v * 100) / 100; }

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
      s |= 0; s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function getGymConfig(tier) {
    return GYMS.find(g => g.tier === tier) || GYMS[0];
  }

  function getAllRosterFighters(account) {
    if (!account || !account.roster) return [];
    if (Array.isArray(account.roster)) return account.roster;
    return [...(account.roster.LIGHT || []), ...(account.roster.HEAVY || [])];
  }

  function findFighterInAccount(account, fighterId) {
    return getAllRosterFighters(account).find(f => f.id === fighterId) || null;
  }

  function createEmptyModeRecordV113() {
    return {
      wins: 0, losses: 0, draws: 0,
      koWins: 0, subWins: 0, decWins: 0,
      finishes: 0, streak: 0,
      recent: [], processedMatchIds: []
    };
  }

  function ensureFighterModeRecordsPvp(f) {
    if (!f || typeof f !== "object") return f;
    const isFresh = !f.modeRecords || typeof f.modeRecords !== "object";
    if (isFresh) f.modeRecords = {};
    ["bbLive", "bbSparring", "casualAi"].forEach((key) => {
      const def = createEmptyModeRecordV113();
      if (!f.modeRecords[key] || typeof f.modeRecords[key] !== "object") {
        f.modeRecords[key] = def;
      } else {
        Object.keys(def).forEach((rk) => {
          if (Array.isArray(def[rk])) {
            if (!Array.isArray(f.modeRecords[key][rk])) f.modeRecords[key][rk] = [];
          } else if (typeof f.modeRecords[key][rk] !== "number" || !Number.isFinite(f.modeRecords[key][rk])) {
            f.modeRecords[key][rk] = 0;
          }
        });
      }
    });
    if (isFresh) {
      const prevWins = Number(f.wins) || 0;
      const prevLosses = Number(f.losses) || 0;
      const prevDraws = Number(f.draws) || 0;
      const cs = f.careerStats || {};
      if (prevWins > 0 || prevLosses > 0 || prevDraws > 0) {
        f.modeRecords.bbLive.wins = prevWins;
        f.modeRecords.bbLive.losses = prevLosses;
        f.modeRecords.bbLive.draws = prevDraws;
        f.modeRecords.bbLive.koWins = Number(cs.koWins) || 0;
        f.modeRecords.bbLive.subWins = Number(cs.subWins) || 0;
        f.modeRecords.bbLive.decWins = Number(cs.decWins) || 0;
        f.modeRecords.bbLive.finishes = Number(f.finishes) || 0;
        f.modeRecords.bbLive.streak = Number(f.winStreak) || 0;
      }
    }
    return f;
  }

  function resolveMatchModeKey(match) {
    if (!match) return "bbLive";
    if (match.isAiSparring || match.mode === "CASUAL_AI" || match.mode === "casualAi" || match.isCasualAi) return "casualAi";
    if (match.isBbSparring || match.mode === "BB_SPARRING" || match.mode === "bbSparring") return "bbSparring";
    return "bbLive";
  }

  function ensureFighterPvpFields(f) {
    if (typeof f.elo !== "number") f.elo = PVP_CONFIG.INITIAL_ELO;
    if (typeof f.npcMatchCount !== "number") f.npcMatchCount = 0;
    if (typeof f.healthyIdleWeeks !== "number") f.healthyIdleWeeks = 0;
    if (typeof f.titleLossCooldown !== "number") f.titleLossCooldown = 0;
    if (typeof f.lastOpponentUserId === "undefined") f.lastOpponentUserId = null;
    if (typeof f.winStreak !== "number") f.winStreak = 0;
    if (typeof f.finishes !== "number") f.finishes = 0;
    if (!Array.isArray(f.finishHistory)) f.finishHistory = [];
    if (typeof f.isAiRookie !== "boolean") f.isAiRookie = false;
    if (!f.weeklyPlan) f.weeklyPlan = "TRAIN_STR";
    if (!f.trainIntensity) f.trainIntensity = "NORMAL";
    if (!f.forcedInjury) f.forcedInjury = "NONE";
    if (!Array.isArray(f.traits)) f.traits = [];
    ensureFighterModeRecordsPvp(f);
    return f;
  }

  function ensureAccountPvpFields(acc) {
    if (typeof acc.cash !== "number") acc.cash = PVP_CONFIG.STARTING_CASH;
    if (typeof acc.gymTier !== "number") acc.gymTier = 1;
    if (typeof acc.alignment !== "number") acc.alignment = 0;
    if (typeof acc.consecutiveLosses !== "number") acc.consecutiveLosses = 0;
    if (typeof acc.legacyLevel !== "number") acc.legacyLevel = 0;
    if (typeof acc.inactiveWeeks !== "number") acc.inactiveWeeks = 0;
    if (!acc.status) acc.status = "ACTIVE";
    if (typeof acc.bankruptcyWarning !== "boolean") acc.bankruptcyWarning = false;
    if (typeof acc.chickenDebuffWeeks !== "number") acc.chickenDebuffWeeks = 0;
    if (!acc.sideJob) acc.sideJob = "NONE";
    if (!Array.isArray(acc.hallOfFame)) acc.hallOfFame = [];
    if (!Array.isArray(acc.ledger)) acc.ledger = [];
    getAllRosterFighters(acc).forEach(ensureFighterPvpFields);
    return acc;
  }

  function pairKey(userIdA, userIdB) {
    return [userIdA, userIdB].sort().join("__");
  }

  function getKstSeasonSchedule(nowMs = Date.now()) {
    const KST_OFFSET = 9 * 60 * 60 * 1000;
    const weekMs = 7 * 24 * 60 * 60 * 1000;
    const anchorMs = Date.UTC(2026, 11, 28, 0, 0, 0) - KST_OFFSET; // 2026-12-28(월) 00:00 KST
    // v217: Thursday 00:00 KST automatic BB LIVE schedule rollover
    // Mon–Wed 23:59 KST => current week's Wednesday event
    // Thu 00:00–Sun 23:59 KST => automatically roll over to NEXT week's Wednesday event
    const thuAnchorMs = anchorMs + 3 * 24 * 60 * 60 * 1000; // 2026-12-31(목) 00:00 KST
    const weekIndex = nowMs < thuAnchorMs ? 0 : (Math.floor((nowMs - thuAnchorMs) / weekMs) + 1);
    const weekNumber = weekIndex + 1;
    const season = 1;
    const weekKey = `S${season}W${String(weekNumber).padStart(2, "0")}`;
    const prevWeekNumber = weekIndex > 0 ? weekIndex : 0;
    const prevWeekKey = prevWeekNumber > 0 ? `S${season}W${String(prevWeekNumber).padStart(2, "0")}` : null;
    const rolledOverToNextWeek = nowMs >= thuAnchorMs && (new Date(nowMs + KST_OFFSET).getUTCDay() >= 4 || new Date(nowMs + KST_OFFSET).getUTCDay() === 0);
    const isNumbered = weekNumber % 2 === 0;
    const eventType = isNumbered ? "NUMBERED_TITLE" : "FIGHT_NIGHT";
    const eventTitle = isNumbered ? "BB LIVE · 넘버링 (BB 타이틀전)" : "BB LIVE · 파이트 나이트";
    const shortType = isNumbered ? "넘버링 (BB 타이틀전)" : "파이트 나이트";
    const weekStartMs = anchorMs + weekIndex * weekMs;
    const weekEndMs = weekStartMs + weekMs;
    // 이번 주 수요일 18:00 KST 마감 / 20:00 KST 시작 / 20:15 KST 종료 / 20:20 KST 집계 완료
    const wedRegDeadlineMs = weekStartMs + 2 * 24 * 60 * 60 * 1000 + 18 * 60 * 60 * 1000;
    const wedStartMs = weekStartMs + 2 * 24 * 60 * 60 * 1000 + 20 * 60 * 60 * 1000;
    const wedEndMs = wedStartMs + 15 * 60 * 1000;
    const wedTallyMs = wedEndMs + 5 * 60 * 1000;
    const tallyTimeKst = "20:20";
    const kstDate = new Date(nowMs + KST_OFFSET);
    const kstDay = kstDate.getUTCDay(); // 0=일, 3=수
    const isWednesdayKst = kstDay === 3;
    const isLiveNow = nowMs >= wedStartMs && nowMs < wedEndMs;
    const isTallying = nowMs >= wedEndMs && nowMs < wedTallyMs;
    const isTallyDone = nowMs >= wedTallyMs;
    const regOpen = nowMs < wedRegDeadlineMs;
    const isLocked = nowMs >= wedRegDeadlineMs && nowMs < wedStartMs;
    const isPostMatch = nowMs >= wedEndMs;
    const phase = regOpen ? "REG_OPEN" : (isLocked ? "LOCKED_PREVIEW" : (isLiveNow ? "LIVE_NOW" : (isTallying ? "TALLYING" : "POST_MATCH")));
    const regCountdownMs = Math.max(0, wedRegDeadlineMs - nowMs);
    const liveCountdownMs = Math.max(0, wedStartMs - nowMs);
    // 다음 수요일 20:00 KST
    const nextWedStartMs = nowMs < wedEndMs ? wedStartMs : (wedStartMs + weekMs);
    const nextWeekNumber = isNumbered ? weekNumber + 2 : weekNumber + 1; // 다음 넘버링(짝수) 주차
    const nextNumberedStartMs = anchorMs + (nextWeekNumber - 1) * weekMs + 2 * 24 * 60 * 60 * 1000 + 20 * 60 * 60 * 1000;
    const bannerText = phase === "REG_OPEN"
      ? `${eventTitle} · 수요일 18:00 KST 사전 참가 신청 마감`
      : phase === "LOCKED_PREVIEW"
      ? "대진표 자동 확정 완료 · 20:00 BB LIVE 시작"
      : phase === "LIVE_NOW"
      ? "BB LIVE 실시간 동시 진행 중 · 수 20:00~20:15 (20:20 집계 완료)"
      : phase === "TALLYING"
      ? "BB LIVE 경기 종료 · 공식 전적/랭킹 집계 중 (20:20 KST 완료)"
      : "BB LIVE 20:20 집계 완료 · 결과/다시보기 및 다음 주 준비";
    const bannerSubText = phase === "REG_OPEN"
      ? "수 20:00 시작 · 20:15 종료 · 20:20 집계 완료 · 체급별 최대 2명 지정"
      : phase === "LOCKED_PREVIEW"
      ? "수 20:00 시작 · 20:15 종료 · 20:20 집계 완료 예정입니다."
      : phase === "LIVE_NOW"
      ? "매치 선택 탭에서 진행 중인 경기를 관전하세요. 결과는 20:15 종료 후 20:20 집계 완료됩니다."
      : phase === "TALLYING"
      ? "전체 공식 경기 결과를 집계하고 있습니다. 20:20 KST에 랭킹·벨트·H2H가 일괄 반영됩니다."
      : "수 20:00 시작 · 20:15 종료 · 20:20 집계 완료되었습니다.";
    const bannerCta = phase === "REG_OPEN"
      ? "사전 참가 신청 →"
      : phase === "LOCKED_PREVIEW"
      ? "대진표 보기 →"
      : phase === "LIVE_NOW"
      ? "LIVE 관전하기 →"
      : "결과·다시보기 →";
    return {
      season,
      weekNumber,
      weekKey,
      isNumbered,
      hasTitleBout: isNumbered,
      eventType,
      eventTitle,
      shortType,
      weekStartMs,
      weekEndMs,
      wedRegDeadlineMs,
      wedStartMs,
      wedEndMs,
      wedTallyMs,
      tallyTimeKst,
      isWednesdayKst,
      phase,
      regOpen,
      isLocked,
      isLiveNow,
      isTallying,
      isTallyDone,
      isPostMatch,
      regCountdownMs,
      liveCountdownMs,
      bannerText,
      bannerSubText,
      bannerCta,
      prevWeekKey,
      prevWeekNumber,
      rolledOverToNextWeek,
      lastResultLabel: "지난주 결과·다시보기",
      targetWedDateKst: new Date(wedStartMs + KST_OFFSET).toISOString().slice(0, 10),
      nextWedStartMs,
      nextNumberedWeek: nextWeekNumber,
      nextNumberedStartMs
    };
  }

  function createLeagueState(season = 1) {
    return {
      season,
      currentWeek: 1,
      divisions: {
        LIGHT: { champion: null, priorityChallengerId: null, totalFights: 0, history: [] },
        HEAVY: { champion: null, priorityChallengerId: null, totalFights: 0, history: [] }
      },
      grudges: [],
      grudgePairCooldowns: {},
      history: []
    };
  }

  function calculateEloDelta(fighterA, fighterB, winnerSide, method, opts = {}) {
    ensureFighterPvpFields(fighterA);
    ensureFighterPvpFields(fighterB);

    const isTitle = Boolean(opts.isTitle);
    const isNpcMatch = Boolean(opts.isNpcMatch);
    const fightsA = (fighterA.wins || 0) + (fighterA.losses || 0);
    const fightsB = (fighterB.wins || 0) + (fighterB.losses || 0);

    const kBaseA = isTitle ? PVP_CONFIG.ELO_K_TITLE : (fightsA < 5 ? PVP_CONFIG.ELO_K_PLACEMENT : PVP_CONFIG.ELO_K_NORMAL);
    const kBaseB = isTitle ? PVP_CONFIG.ELO_K_TITLE : (fightsB < 5 ? PVP_CONFIG.ELO_K_PLACEMENT : PVP_CONFIG.ELO_K_NORMAL);
    const kA = isNpcMatch ? kBaseA * PVP_CONFIG.ELO_NPC_MULTIPLIER : kBaseA;
    const kB = isNpcMatch ? kBaseB * PVP_CONFIG.ELO_NPC_MULTIPLIER : kBaseB;

    const expA = 1 / (1 + Math.pow(10, (fighterB.elo - fighterA.elo) / 400));
    const expB = 1 - expA;

    const scoreA = winnerSide === "A" ? 1 : winnerSide === "B" ? 0 : 0.5;
    const scoreB = 1 - scoreA;

    const isFinish = method === "KO/TKO" || method === "SUB";
    const finishBonusA = winnerSide === "A" && isFinish ? PVP_CONFIG.ELO_FINISH_BONUS : 0;
    const finishBonusB = winnerSide === "B" && isFinish ? PVP_CONFIG.ELO_FINISH_BONUS : 0;

    return {
      deltaA: Math.round(kA * (scoreA - expA)) + finishBonusA,
      deltaB: Math.round(kB * (scoreB - expB)) + finishBonusB
    };
  }

  function computeWeightClassRankings(accountsMap, league, weightClass) {
    const div = league.divisions[weightClass];
    const champId = div && div.champion ? div.champion.fighterId : null;
    const rows = [];

    for (const [userId, acc] of Object.entries(accountsMap)) {
      ensureAccountPvpFields(acc);
      if (acc.status === "DORMANT") continue;
      const list = (acc.roster && acc.roster[weightClass]) || [];
      for (const f of list) {
        ensureFighterPvpFields(f);
        rows.push({
          userId, gymName: acc.gymName || userId, fighterId: f.id, name: f.name,
          grade: f.effectiveGrade || f.grade, elo: f.elo, wins: f.wins || 0, losses: f.losses || 0,
          isChampion: f.id === champId, suspensionWeeks: f.suspensionWeeks || 0
        });
      }
    }

    rows.sort((a, b) => (b.isChampion ? 1 : 0) - (a.isChampion ? 1 : 0) || (b.elo - a.elo) || (b.wins - a.wins));
    return rows.map((r, idx) => Object.assign(r, { rank: r.isChampion ? "C" : idx + (champId ? 0 : 1) }));
  }

  function computeGymRankings(accountsMap, league) {
    const champOwners = {};
    for (const wc of ["LIGHT", "HEAVY"]) {
      const c = league.divisions[wc].champion;
      if (c) champOwners[c.userId] = (champOwners[c.userId] || 0) + 1;
    }

    const rows = [];
    for (const [userId, acc] of Object.entries(accountsMap)) {
      ensureAccountPvpFields(acc);
      if (acc.status === "DORMANT") continue;
      const fighters = getAllRosterFighters(acc);
      const eloSum = fighters.reduce((s, f) => s + (f.elo || PVP_CONFIG.INITIAL_ELO), 0);
      const belts = champOwners[userId] || 0;
      rows.push({
        userId, gymName: acc.gymName || userId, rosterCount: fighters.length,
        eloSum, belts, totalScore: eloSum + belts * PVP_CONFIG.GYM_BELT_SCORE_BONUS
      });
    }
    rows.sort((a, b) => b.totalScore - a.totalScore);
    return rows.map((r, i) => Object.assign(r, { rank: i + 1 }));
  }

  function issueGrudgeToken(league, fromUserId, targetUserId, reason) {
    if (!fromUserId || !targetUserId || fromUserId === targetUserId) return null;
    const pKey = pairKey(fromUserId, targetUserId);
    const lastRivalWeek = league.grudgePairCooldowns[pKey] || -99;
    if (league.currentWeek - lastRivalWeek < PVP_CONFIG.GRUDGE_PAIR_COOLDOWN) return null;

    const existing = league.grudges.find(
      g => g.fromUserId === fromUserId && g.targetUserId === targetUserId && g.status === "ISSUED"
    );
    if (existing) {
      existing.expiresWeek = league.currentWeek + PVP_CONFIG.GRUDGE_VALID_WEEKS;
      return existing;
    }

    const token = {
      id: `GRD_${league.currentWeek}_${hashString(fromUserId + targetUserId + league.currentWeek).toString(36)}`,
      fromUserId, targetUserId, reason,
      issuedWeek: league.currentWeek,
      expiresWeek: league.currentWeek + PVP_CONFIG.GRUDGE_VALID_WEEKS,
      weightClass: null,
      status: "ISSUED"
    };
    league.grudges.push(token);
    return token;
  }

  function declareGrudgeChallenge(league, grudgeId, fromUserId, weightClass) {
    const g = league.grudges.find(x => x.id === grudgeId && x.fromUserId === fromUserId);
    if (!g || g.status !== "ISSUED") return { ok: false, message: "사용 가능한 복수권이 없습니다." };
    if (league.currentWeek > g.expiresWeek) { g.status = "EXPIRED"; return { ok: false, message: "만료된 복수권입니다." }; }
    const pKey = pairKey(g.fromUserId, g.targetUserId);
    if (league.currentWeek - (league.grudgePairCooldowns[pKey] || -99) < PVP_CONFIG.GRUDGE_PAIR_COOLDOWN) {
      return { ok: false, message: "동일 도장 간 복수전은 4주에 1회만 성사될 수 있습니다." };
    }
    g.weightClass = weightClass === "HEAVY" ? "HEAVY" : "LIGHT";
    g.declaredWeek = league.currentWeek;
    g.status = "DECLARED";
    return { ok: true, grudge: g };
  }

  function respondGrudgeChallenge(league, accountsMap, grudgeId, targetUserId, accept) {
    const g = league.grudges.find(x => x.id === grudgeId && x.targetUserId === targetUserId && x.status === "DECLARED");
    if (!g) return { ok: false, message: "대기 중인 도장 복수전 신청이 없습니다." };

    if (accept) {
      g.status = "ACCEPTED";
      return { ok: true, status: "ACCEPTED", message: "도장 복수전 수락! 양측이 지정 체급 출전 시 파이트머니 1.5배가 적용됩니다." };
    }

    const targetAcc = accountsMap[targetUserId];
    const wcList = (targetAcc && targetAcc.roster && targetAcc.roster[g.weightClass]) || [];
    const allInjured = wcList.length > 0 && wcList.every(f => (f.suspensionWeeks || 0) > 0);

    if (allInjured) {
      g.status = "ISSUED";
      g.expiresWeek += 1;
      return { ok: true, status: "DEFERRED_INJURY", message: "지정 체급 선수가 전원 부상 중이라 패널티 없이 1주 연기되었습니다." };
    }

    g.status = "DECLINED";
    if (targetAcc) {
      ensureAccountPvpFields(targetAcc);
      targetAcc.chickenDebuffWeeks = Math.max(targetAcc.chickenDebuffWeeks, 1);
    }
    return { ok: true, status: "DECLINED", message: "복수전을 거절했습니다. 다음 주 '치킨(회피)' 디버프(스폰서 -20%, 흥행 보너스 불가)가 적용됩니다." };
  }

  function buildNpcGatekeeper(weekKey, targetFighter, gachaEngine, movesDb) {
    const seedStr = `${weekKey}_NPC_${targetFighter.id}`;
    const rng = createRng(seedStr);
    const tierToGrade = { ROOKIE: "LOCAL", CONTENDER: "UNDERCARD", RANKER: "MAINCARD", WORLD: "TITLE" };
    const gradeCode = tierToGrade[targetFighter.tier] || "LOCAL";

    let npc;
    if (gachaEngine && typeof gachaEngine.generateFighter === "function") {
      npc = gachaEngine.generateFighter({ weightClass: targetFighter.weightClass, gradeCode, movesDb, rng });
    } else {
      npc = {
        id: `NPC_${hashString(seedStr).toString(36)}`,
        name: "게이트키퍼 NPC",
        weightClass: targetFighter.weightClass,
        grade: gradeCode,
        archetypeCode: "STANDARD_ALLROUNDER",
        body: { height: 180, armReach: 185, legReach: 105, armDelta: 0, legDelta: 0, stance: "ORT" },
        specialtyPocket: "P3_MID_SHORT",
        subPocket: null,
        stats: { STR: 50, SPD: 50, CRD: 50, BJJ: 50, WR: 50, POW: 50, CHN: 50 },
        traits: [],
        moves: []
      };
    }

    const avgUser = STAT_KEYS.reduce((s, k) => s + (targetFighter.stats[k] || 50), 0) / STAT_KEYS.length;
    const avgNpc = STAT_KEYS.reduce((s, k) => s + (npc.stats[k] || 50), 0) / STAT_KEYS.length;
    const shift = Math.round(avgUser - avgNpc);
    for (const k of STAT_KEYS) {
      npc.stats[k] = clamp((npc.stats[k] || 50) + shift + Math.floor((rng() - 0.5) * 6), 28, 95);
    }

    npc.isNpc = true;
    npc.name = `[NPC] ${npc.name}`;
    npc.tier = targetFighter.tier;
    npc.elo = targetFighter.elo || PVP_CONFIG.INITIAL_ELO;
    npc.tactic = {
      focus: ["BALANCE", "STRIKE", "GRAPPLE"][Math.floor(rng() * 3)],
      pace: ["NORMAL", "FINISH", "DECISION"][Math.floor(rng() * 3)],
      style: ["BALANCED", "PRESSURE_WRESTLE", "OUTFIGHT", "COUNTER_FINISH"][Math.floor(rng() * 4)],
      scoutingBonus: 0
    };
    return npc;
  }


  // ===== v157 / v170: 타이틀전 우선권 & 랭킹전 비중 공식 (KO > SUB > TKO > DEC · AI 루키전 ×0.35 · 3연승+ 보너스) =====
  const METHOD_WEIGHTS_V157 = { KO: 4.0, SUB: 3.0, TKO: 2.0, DEC: 1.0 };
  const AI_ROOKIE_MATCH_WEIGHT_V157 = 0.35;

  function computeStreakBonusV170(winStreak) {
    const s = Math.max(0, Math.floor(Number(winStreak) || 0));
    if (s < 3) return 0;
    if (s === 3) return 2.0;
    if (s === 4) return 3.5;
    return round2(3.5 + (s - 4) * 1.5);
  }

  function classifyFinishMethodV157(methodStr) {
    const m = String(methodStr || "").toUpperCase();
    if (/SUB|TAP|CHOKE|LOCK|서브/.test(m)) return "SUB";
    if (/TKO/.test(m)) return "TKO";
    if (/\bKO\b|KNOCKOUT|KO\/TKO/.test(m)) return "KO";
    return "DEC";
  }

  function computeTitlePriorityMetrics(fighter) {
    // v206: 타이틀전 우선권은 100% BB LIVE 전용 기록만 집계 (BB 스파링 및 평소 AI 스파링 완전 제외)
    const f = ensureFighterPvpFields(Object.assign({}, fighter || {}));
    const lr = (f.bbLiveRecord && typeof f.bbLiveRecord === "object") ? f.bbLiveRecord : null;
    const wins = lr ? (Number(lr.w ?? lr.wins ?? 0) || 0) : 0;
    const losses = lr ? (Number(lr.l ?? lr.losses ?? 0) || 0) : 0;
    const draws = lr ? (Number(lr.d ?? lr.draws ?? 0) || 0) : 0;
    const total = wins + losses + draws;
    const winStreak = lr ? (Number(lr.streak ?? lr.winStreak ?? 0) || 0) : 0;
    const finishes = lr ? (Number(lr.fin ?? lr.finishes ?? ((Number(lr.ko) || 0) + (Number(lr.sub) || 0))) || 0) : 0;
    const finishRate = wins > 0 ? round2((finishes / wins) * 100) : 0;
    const rawHist = Array.isArray(f.finishHistory) ? f.finishHistory : [];
    const hist = rawHist.filter(h => h && !h.isAiRookie && !h.isAiSparring && !h.vsAi && h.source !== "BB_SPARRING" && h.source !== "CASUAL_AI");
    const recentFinishes = hist.slice(0, 3).filter(x => x && classifyFinishMethodV157(x.method) !== "DEC").length;
    const methodCounts = { KO: 0, SUB: 0, TKO: 0, DEC: 0 };
    let weightedWinScore = 0;
    if (hist.length > 0 && wins > 0) {
      let counted = 0;
      for (const h of hist) {
        if (!h || h.isWin === false) continue;
        if (counted >= wins) break;
        const mKey = classifyFinishMethodV157(h.method);
        methodCounts[mKey] = (methodCounts[mKey] || 0) + 1;
        weightedWinScore += (METHOD_WEIGHTS_V157[mKey] || 1.0);
        counted++;
      }
      weightedWinScore = round2(weightedWinScore);
    } else if (wins > 0) {
      const lko = lr ? (Number(lr.ko) || 0) : 0;
      const lsub = lr ? (Number(lr.sub) || 0) : 0;
      const ldec = lr ? (Number(lr.dec) || Math.max(0, wins - lko - lsub)) : wins;
      methodCounts.KO = lko;
      methodCounts.SUB = lsub;
      methodCounts.DEC = ldec;
      weightedWinScore = round2(lko * 4.0 + lsub * 3.0 + ldec * 1.0);
    }
    const liveEloDelta = Number(f.bbLiveEloDelta) || 0;
    const elo = lr ? Math.max(100, PVP_CONFIG.INITIAL_ELO + liveEloDelta) : (Number(f.elo) || PVP_CONFIG.INITIAL_ELO);
    const streakBonus = computeStreakBonusV170(winStreak);
    const streakBonusScore = Math.round(streakBonus * 1000);
    const score = winStreak * 10000 + Math.round((weightedWinScore + streakBonus) * 1000) + finishes * 200 + Math.round(finishRate * 3) + recentFinishes * 50 + Math.round(elo * 0.1);
    return {
      fighterId: f.id,
      winStreak,
      streakBonus,
      streakBonusScore,
      finishes,
      finishRate,
      recentFinishes,
      weightedWinScore,
      methodCounts,
      aiRookieWins: 0,
      wins,
      losses,
      draws,
      totalFights: total,
      elo,
      score
    };
  }

  function normCanonKeyV173(val) {
    let s = String(val || "");
    if (typeof s.normalize === "function") {
      try { s = s.normalize("NFC"); } catch (e) {}
    }
    return s.replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/^\[(?:NPC|AI\s*루키)\]\s*/gi, "").trim().toLowerCase().replace(/[\s_]+/g, "");
  }

  function rankTitleContenders(entries, div, opts = {}) {
    const champId = div && div.champion ? div.champion.fighterId : null;
    const list = (entries || []).filter(e => e && e.fighter && !e.isAiRookie && !e.fighter.isAiRookie && !e.isNpc);
    const ranked = list.map(e => {
      const m = computeTitlePriorityMetrics(e.fighter);
      const isChamp = Boolean(champId && e.fighter.id === champId);
      return Object.assign({}, e, { priority: m, isChampion: isChamp });
    });
    const tieWk = String((opts && opts.weekKey) || "");
    const tieWc = String((opts && opts.weightClass) || "");
    ranked.sort((a, b) => {
      // v170/v173: ① 통합 우선권 점수 내림차순 → 동점 시 연승/가중치/피니쉬/피니쉬율/최근 피니쉬/ELO
      const primary = (b.priority.score - a.priority.score) ||
        (b.priority.streakBonus - a.priority.streakBonus) ||
        (b.priority.winStreak - a.priority.winStreak) ||
        (b.priority.weightedWinScore - a.priority.weightedWinScore) ||
        (b.priority.finishes - a.priority.finishes) ||
        (b.priority.finishRate - a.priority.finishRate) ||
        (b.priority.recentFinishes - a.priority.recentFinishes) ||
        (b.priority.elo - a.priority.elo);
      if (primary !== 0) return primary;
      // v173: 완전 동점 시 weekKey + weightClass 기반 결정론적 셔플 → 이름/오너 키 오름차순 (10인 전원 100% 동일 순서)
      const kA = normCanonKeyV173((a.canonUserKey || a.gymName || a.userId || "") + "|" + (a.fighter.name || a.fighter.id || ""));
      const kB = normCanonKeyV173((b.canonUserKey || b.gymName || b.userId || "") + "|" + (b.fighter.name || b.fighter.id || ""));
      if (tieWk) {
        const hA = hashString(`${tieWk}::${tieWc}::${kA}`);
        const hB = hashString(`${tieWk}::${tieWc}::${kB}`);
        if (hA !== hB) return hA - hB;
      }
      return kA.localeCompare(kB);
    });
    return ranked.map((r, i) => Object.assign(r, { priorityRank: i + 1 }));
  }

  function getFighterUnavailableReason(fighter) {
    if (!fighter) return { code: "RELEASED", label: "로스터 제외/방출" };
    if (fighter.isRetired) return { code: "RETIRED", label: "은퇴" };
    if (fighter.isReleased) return { code: "RELEASED", label: "영구 방출/이탈" };
    if ((fighter.suspensionWeeks || 0) > 0 && (fighter.forcedInjury || "NONE") === "NONE") {
      return { code: "INJURY", label: `부상 결장(${fighter.suspensionWeeks}주)` };
    }
    return null;
  }

  function findHealthyReplacementInWeightClass(acc, weightClass, excludeFighterId) {
    if (!acc || !acc.roster) return null;
    const slot = Array.isArray(acc.roster[weightClass]) ? acc.roster[weightClass] : [];
    for (const cand of slot) {
      if (!cand || cand.id === excludeFighterId) continue;
      ensureFighterPvpFields(cand);
      if (!getFighterUnavailableReason(cand)) return cand;
    }
    return null;
  }

  function resolveAutoReplacementForUser(acc, userId, wc, entry, opts = {}) {
    const normWc = wc === "HEAVY" ? "HEAVY" : "LIGHT";
    const wcLabel = normWc === "HEAVY" ? "중량급" : "경량급";
    if (!acc) {
      return {
        ok: false, replaced: false, cancelled: true, entry: null,
        notice: {
          type: "AUTO_CANCEL", userId, weightClass: normWc,
          fromFighterId: entry ? entry.fighterId : null,
          fromFighterName: (entry && entry.fighterName) || "미상",
          reasonCode: "RELEASED", reasonLabel: "계정/로스터 정보 없음",
          message: `[자동 취소] ${wcLabel} 참가 신청이 계정 정보 누락으로 취소되었습니다.`,
          atMs: opts.nowMs || Date.now()
        }
      };
    }
    ensureAccountPvpFields(acc);
    const current = entry && entry.fighterId ? findFighterInAccount(acc, entry.fighterId) : null;
    const sameWeight = current && current.weightClass === normWc ? current : null;
    const unavail = getFighterUnavailableReason(sameWeight);

    if (!opts.overrideReason && !unavail && sameWeight) {
      return { ok: true, replaced: false, cancelled: false, entry: Object.assign({}, entry, { fighterId: sameWeight.id, fighterName: sameWeight.name, weightClass: normWc }), notice: null };
    }

    const reasonInfo = opts.overrideReason || unavail || { code: "UNAVAILABLE", label: "출전 불가" };
    const fromName = (sameWeight && sameWeight.name) || (entry && entry.fighterName) || "기존 선수";
    const fromId = (entry && entry.fighterId) || (sameWeight && sameWeight.id) || null;
    const replacement = findHealthyReplacementInWeightClass(acc, normWc, fromId);

    if (replacement) {
      const nextEntry = Object.assign({}, entry, {
        userId,
        weightClass: normWc,
        fighterId: replacement.id,
        fighterName: replacement.name,
        replacedFromFighterId: fromId,
        replacedFromFighterName: fromName,
        replacementReason: reasonInfo.label,
        replacementReasonCode: reasonInfo.code,
        autoReplacedAtMs: opts.nowMs || Date.now()
      });
      const message = `[자동 대체] 기존 선수 이탈(${fromName} · ${reasonInfo.label})로 같은 체급 보유 선수(${replacement.name})가 대체 출전합니다.`;
      return { ok: true, replaced: true, cancelled: false, entry: nextEntry, notice: {
        type: "AUTO_REPLACE",
        userId,
        weightClass: normWc,
        fromFighterId: fromId,
        fromFighterName: fromName,
        toFighterId: replacement.id,
        toFighterName: replacement.name,
        reasonCode: reasonInfo.code,
        reasonLabel: reasonInfo.label,
        message,
        atMs: opts.nowMs || Date.now()
      }};
    }

    return {
      ok: false, replaced: false, cancelled: true, entry: null,
      notice: {
        type: "AUTO_CANCEL",
        userId,
        weightClass: normWc,
        fromFighterId: fromId,
        fromFighterName: fromName,
        reasonCode: reasonInfo.code,
        reasonLabel: reasonInfo.label,
        message: `[자동 취소] ${wcLabel} 기존 선수(${fromName} · ${reasonInfo.label}) 이탈 후 대체 가능한 동일 체급 선수가 없어 참가 신청이 취소되었습니다.`,
        atMs: opts.nowMs || Date.now()
      }
    };
  }

  const BB_LIVE_MAX_PER_WEIGHT_V188 = 2;
  function validateAndNormalizeRegistrations(weekKey, accountsMap, rawEntries, opts = {}) {
    // v188: (userId, weightClass) 당 최대 2명 출전 허용 (경량급 2명 + 중량급 2명 동시 신청 가능)
    const byKey = new Map();
    const countByUserWc = new Map();
    const blockedDuplicates = [];
    for (const raw of (rawEntries || [])) {
      if (!raw || !raw.userId || !raw.fighterId) continue;
      const acc = accountsMap[raw.userId];
      const f = acc ? findFighterInAccount(acc, raw.fighterId) : null;
      const wc = (raw.weightClass === "HEAVY" || (f && f.weightClass === "HEAVY")) ? "HEAVY" : "LIGHT";
      const userWcKey = `${raw.userId}__${wc}`;
      const fighterKey = `${userWcKey}__${raw.fighterId}`;
      if (byKey.has(fighterKey)) {
        blockedDuplicates.push({ userId: raw.userId, weightClass: wc, replacedFighterId: raw.fighterId, keptFighterId: raw.fighterId });
        continue;
      }
      const curCnt = countByUserWc.get(userWcKey) || 0;
      if (curCnt >= BB_LIVE_MAX_PER_WEIGHT_V188) {
        blockedDuplicates.push({ userId: raw.userId, weightClass: wc, replacedFighterId: raw.fighterId, reason: "MAX_2_PER_WEIGHT" });
        continue;
      }
      countByUserWc.set(userWcKey, curCnt + 1);
      byKey.set(fighterKey, Object.assign({}, raw, { weekKey, weightClass: wc, fighterName: (f && f.name) || raw.fighterName || "" }));
    }

    const validEntries = [];
    const autoNotices = [];
    for (const [, entry] of byKey.entries()) {
      const acc = accountsMap[entry.userId];
      const check = resolveAutoReplacementForUser(acc, entry.userId, entry.weightClass, entry, opts);
      if (check.notice) autoNotices.push(check.notice);
      if (check.ok && check.entry) validEntries.push(check.entry);
    }

    return { validEntries, autoNotices, blockedDuplicates };
  }

  function buildAiRookieFighter(weekKey, weightClass, targetFighter, gachaEngine, movesDb) {
    const wc = weightClass === "HEAVY" ? "HEAVY" : "LIGHT";
    const seedStr = `${weekKey}_AI_ROOKIE_${wc}_${targetFighter ? targetFighter.id : "OPEN"}`;
    const rng = createRng(seedStr);
    const countries = [
      { nationality: "대한민국", flag: "🇰🇷", name: "강지훈" },
      { nationality: "일본", flag: "🇯🇵", name: "사토 켄지" },
      { nationality: "미국", flag: "🇺🇸", name: "콜튼 밀러" },
      { nationality: "브라질", flag: "🇧🇷", name: "루카스 실바" },
      { nationality: "영국", flag: "🇬🇧", name: "올리버 헤이스" },
      { nationality: "호주", flag: "🇦🇺", name: "잭슨 로이드" }
    ];
    const pick = countries[Math.floor(rng() * countries.length)];

    let rookie;
    if (gachaEngine && typeof gachaEngine.generateFighter === "function") {
      rookie = gachaEngine.generateFighter({ weightClass: wc, gradeCode: "LOCAL", movesDb: movesDb || [], rng, isAiSparring: true });
    } else {
      rookie = {
        id: `AIR_${hashString(seedStr).toString(36)}`,
        name: pick.name,
        flag: pick.flag,
        nationality: pick.nationality,
        weightClass: wc,
        grade: "LOCAL",
        archetypeCode: "STANDARD_ALLROUNDER",
        body: { height: wc === "HEAVY" ? 188 : 175, armReach: wc === "HEAVY" ? 192 : 179, legReach: wc === "HEAVY" ? 109 : 101, armDelta: 0, legDelta: 0, stance: "ORT" },
        specialtyPocket: "P3_MID_SHORT",
        subPocket: null,
        stats: { STR: 50, SPD: 52, CRD: 54, BJJ: 46, WR: 48, POW: 50, CHN: 52 },
        traits: [],
        moves: []
      };
    }

    if (targetFighter && targetFighter.stats) {
      const avgUser = STAT_KEYS.reduce((s, k) => s + (targetFighter.stats[k] || 50), 0) / STAT_KEYS.length;
      const avgAi = STAT_KEYS.reduce((s, k) => s + (rookie.stats[k] || 50), 0) / STAT_KEYS.length;
      const shift = Math.round(avgUser - avgAi - 2);
      for (const k of STAT_KEYS) {
        rookie.stats[k] = clamp((rookie.stats[k] || 50) + shift + Math.floor((rng() - 0.5) * 6), 30, 88);
      }
    }

    rookie.id = `AI_ROOKIE_${weekKey}_${wc}_${targetFighter ? targetFighter.id : "OPEN"}`;
    rookie.isNpc = true;
    rookie.isAiRookie = true;
    rookie.isAiSparring = true;
    if (!rookie.flag) rookie.flag = pick.flag;
    if (!rookie.nationality) rookie.nationality = pick.nationality;
    const baseName = String(rookie.name || pick.name).replace(/^\[(?:NPC|AI 루키)\]\s*/g, "");
    rookie.name = `[AI 루키] ${baseName}`;
    rookie.elo = targetFighter ? Math.max(900, (targetFighter.elo || 1000) - 25) : 975;
    rookie.winStreak = 0;
    rookie.finishes = 0;
    rookie.finishHistory = [];
    rookie.tactic = {
      focus: ["BALANCE", "STRIKE", "GRAPPLE"][Math.floor(rng() * 3)],
      pace: "NORMAL",
      style: ["BALANCED", "OUTFIGHT", "PRESSURE_WRESTLE"][Math.floor(rng() * 3)],
      scoutingBonus: 0
    };
    return rookie;
  }

  function buildBbLiveMatchups(weekKey, league, accountsMap, rawEntries, deps = {}) {
    const gachaEngine = deps.gachaEngine || root.MMAGachaEngine || null;
    const movesDb = deps.movesDb || root.MMA_MOVES_150 || [];
    const schedule = deps.schedule || getKstSeasonSchedule(deps.nowMs || Date.now());
    const isNumbered = typeof deps.isNumbered === "boolean" ? deps.isNumbered : Boolean(schedule.isNumbered);
    const wedStartMs = Number(deps.startedAtMs || schedule.wedStartMs) || Date.now();

    function normFighterNameV148(name) {
      return String(name || "")
        .replace(/^\[(?:NPC|AI\s*루키)\]\s*/gi, "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");
    }
    function canonUserKeyV148(acc, fallbackUid) {
      const raw = (acc && (acc.memberId || acc.userId || acc.nickname)) || fallbackUid || "";
      return String(raw).trim().toLowerCase();
    }
    function canonGymKeyV148(acc, fallbackUid) {
      const raw = (acc && (acc.gymName || acc.nickname || acc.memberId || acc.userId)) || fallbackUid || "";
      return String(raw).trim().toLowerCase();
    }

    const norm = validateAndNormalizeRegistrations(weekKey, accountsMap, rawEntries, { nowMs: deps.nowMs || Date.now() });
    const validByWeight = { LIGHT: [], HEAVY: [] };
    const seenFighterIdsPool = new Set();
    const seenFighterNamesPool = new Set();
    const userWcCountPool = new Map();

    for (const entry of norm.validEntries) {
      const acc = accountsMap[entry.userId];
      const fighter = findFighterInAccount(acc, entry.fighterId);
      if (!acc || !fighter) continue;
      const uKey = canonUserKeyV148(acc, entry.userId);
      const wc = entry.weightClass === "HEAVY" ? "HEAVY" : "LIGHT";
      const userWcKey = `${uKey}__${wc}`;
      const fIdKey = String(fighter.id || "").trim();
      const fNameKey = normFighterNameV148(fighter.name);
      // v188: 동일 유저(서로 다른 userId 키 포함)는 체급별 최대 2명 등록 허용 / 동일 fighterId·이름 중복은 1회 제한
      const curUserWcCnt = userWcCountPool.get(userWcKey) || 0;
      if (uKey && curUserWcCnt >= BB_LIVE_MAX_PER_WEIGHT_V188) continue;
      if (fIdKey && seenFighterIdsPool.has(fIdKey)) continue;
      if (fNameKey && seenFighterNamesPool.has(fNameKey)) continue;
      if (uKey) userWcCountPool.set(userWcKey, curUserWcCnt + 1);
      if (fIdKey) seenFighterIdsPool.add(fIdKey);
      if (fNameKey) seenFighterNamesPool.add(fNameKey);

      ensureFighterPvpFields(fighter);
      validByWeight[wc].push({
        userId: entry.userId,
        canonUserKey: uKey,
        canonGymKey: canonGymKeyV148(acc, entry.userId),
        gymName: acc.gymName || entry.userId,
        fighter,
        tactic: entry.tactic || fighter.tactic || { focus: "BALANCE", pace: "NORMAL", style: "BALANCED", scoutingBonus: 0 },
        forcedInjury: entry.forcedInjury || fighter.forcedInjury || "NONE",
        autoReplaced: Boolean(entry.replacedFromFighterId),
        replacedFromFighterName: entry.replacedFromFighterName || null,
        replacementReason: entry.replacementReason || null
      });
    }

    const matchups = [];
    function pushBbMatch(wc, eA, eB, meta) {
      const isAi = Boolean(meta.isAiRookieMatch || meta.isNpcMatch);
      // 하드 룰: AI 루키 경기는 어떤 경우에도 타이틀전이 될 수 없음!
      const isTitle = isAi ? false : Boolean(meta.isTitle);
      // v173: RED/BLUE 진영 및 boutId를 normKey(owner + fighter.name) 기준으로 100% 고정 (챔피언 방어전만 챔피언=RED)
      const ownerA = normCanonKeyV173(eA.canonUserKey || eA.gymName || eA.userId || "");
      const ownerB = isAi ? "ai_rookie" : normCanonKeyV173(eB.canonUserKey || eB.gymName || eB.userId || "");
      const fKeyA = normCanonKeyV173(ownerA + "|" + (eA.fighter.name || eA.fighter.id || ""));
      const fKeyB = isAi ? "ai_" + normCanonKeyV173(eB.fighter.name || eB.fighter.id || "") : normCanonKeyV173(ownerB + "|" + (eB.fighter.name || eB.fighter.id || ""));
      const isDefenseTitle = isTitle && !meta.isVacantTitle;
      let sideRed = eA, sideBlue = eB, rKey = fKeyA, bKey = fKeyB;
      if (!isAi && !isDefenseTitle && fKeyA.localeCompare(fKeyB) > 0) {
        sideRed = eB; sideBlue = eA; rKey = fKeyB; bKey = fKeyA;
      }
      eA = sideRed; eB = sideBlue;
      const canonBoutPair = isAi ? `${wc}_AI_${rKey}` : `${wc}_${rKey}_VS_${bKey}`;
      const boutHash = hashString(`${weekKey}::${canonBoutPair}`).toString(36).toUpperCase();
      const boutId = `BBL_${weekKey}_${wc}_${boutHash}`;
      const seedStr = `${weekKey}::${boutId}`;
      matchups.push({
        matchId: boutId,
        boutId,
        canonBoutPair,
        weekKey,
        weightClass: wc,
        totalRounds: isTitle ? 5 : 3,
        isTitle,
        isVacantTitle: isTitle && Boolean(meta.isVacantTitle),
        isNpcMatch: isAi,
        isAiRookieMatch: isAi,
        isSameGymMatch: Boolean(!isAi && ((eA.canonGymKey && eB.canonGymKey && eA.canonGymKey === eB.canonGymKey) || (eA.canonUserKey && eB.canonUserKey && eA.canonUserKey === eB.canonUserKey) || eA.userId === eB.userId)),
        sameGymReason: (!isAi && isTitle && ((eA.canonGymKey && eB.canonGymKey && eA.canonGymKey === eB.canonGymKey) || eA.userId === eB.userId)) ? "타이틀전 한정 동일 관장 맞대결 허용" : (meta.sameGymReason || null),
        isOfficial: true,
        startedAtMs: wedStartMs,
        durationSec: 900,
        matchSeed: hashString(seedStr),
        prioritySnapshot: meta.prioritySnapshot || null,
        sideA: {
          userId: eA.userId, gymName: eA.gymName, fighterId: eA.fighter.id, fighterName: eA.fighter.name,
          isNpc: false, isAiRookie: false, tactic: eA.tactic, forcedInjury: eA.forcedInjury,
          autoReplaced: Boolean(eA.autoReplaced), replacedFromFighterName: eA.replacedFromFighterName, replacementReason: eA.replacementReason
        },
        sideB: isAi
          ? {
              userId: "AI_ROOKIE", gymName: "AI 루키", fighterId: eB.fighter.id, fighterName: eB.fighter.name,
              isNpc: true, isAiRookie: true, npcSnapshot: eB.fighter, tactic: eB.fighter.tactic, forcedInjury: "NONE"
            }
          : {
              userId: eB.userId, gymName: eB.gymName, fighterId: eB.fighter.id, fighterName: eB.fighter.name,
              isNpc: false, isAiRookie: false, tactic: eB.tactic, forcedInjury: eB.forcedInjury,
              autoReplaced: Boolean(eB.autoReplaced), replacedFromFighterName: eB.replacedFromFighterName, replacementReason: eB.replacementReason
            },
        status: "SCHEDULED",
        result: null
      });
    }

    const priorityTables = { LIGHT: [], HEAVY: [] };

    for (const wc of ["LIGHT", "HEAVY"]) {
      const div = (league && league.divisions && league.divisions[wc]) || { champion: null, priorityChallengerId: null, totalFights: 0, history: [] };
      // v173: 입력 순서 의존 완전 제거 — 사전 정렬 후 weekKey + weightClass 결정론적 랭킹/페어링
      validByWeight[wc].sort((a, b) => {
        const ka = normCanonKeyV173((a.canonUserKey || a.gymName || a.userId || "") + "|" + (a.fighter.name || a.fighter.id || ""));
        const kb = normCanonKeyV173((b.canonUserKey || b.gymName || b.userId || "") + "|" + (b.fighter.name || b.fighter.id || ""));
        return ka.localeCompare(kb);
      });
      const ranked = rankTitleContenders(validByWeight[wc], div, { weekKey, weightClass: wc });
      priorityTables[wc] = ranked;
      const usedFighterIds = new Set();
      const isSameGymV188 = (x, y) => {
        if (!x || !y) return false;
        if (x.canonGymKey && y.canonGymKey && x.canonGymKey === y.canonGymKey) return true;
        if (x.canonUserKey && y.canonUserKey && x.canonUserKey === y.canonUserKey) return true;
        return String(x.userId || "") === String(y.userId || "");
      };

      // 짝수 주차(넘버링): 체급별 독립 BB 타이틀전 배정 (연승 → 피니쉬 우선권, AI 절대 불가)
      // v188: 타이틀전에 한해 동일 관장(같은 체육관) 소속 파이터 맞대결(내전) 허용!
      if (isNumbered) {
        const champEntry = div.champion ? ranked.find(e => e.fighter.id === div.champion.fighterId && !usedFighterIds.has(e.fighter.id)) : null;
        if (champEntry) {
          const challengers = ranked.filter(e => e.fighter.id !== champEntry.fighter.id && !usedFighterIds.has(e.fighter.id));
          if (challengers.length > 0) {
            const topChal = challengers[0];
            usedFighterIds.add(champEntry.fighter.id);
            usedFighterIds.add(topChal.fighter.id);
            pushBbMatch(wc, champEntry, topChal, {
              isTitle: true, isVacantTitle: false,
              sameGymReason: isSameGymV188(champEntry, topChal) ? "타이틀전 한정 동일 관장 맞대결 허용" : null,
              prioritySnapshot: { red: champEntry.priority, blue: topChal.priority }
            });
          }
        } else if (ranked.length >= 2) {
          const c1 = ranked[0];
          const c2 = ranked[1];
          usedFighterIds.add(c1.fighter.id);
          usedFighterIds.add(c2.fighter.id);
          pushBbMatch(wc, c1, c2, {
            isTitle: true, isVacantTitle: true,
            sameGymReason: isSameGymV188(c1, c2) ? "타이틀전 한정 동일 관장 맞대결 허용" : null,
            prioritySnapshot: { red: c1.priority, blue: c2.priority }
          });
        }
      }

      // v188: 일반(논타이틀전) 매칭 — 동일 관장(같은 체육관) 내전 엄격 차단!
      const rem = ranked.filter(e => !usedFighterIds.has(e.fighter.id));
      const unmatchedSameGym = [];
      while (rem.length > 0) {
        const a = rem.shift();
        const oppIdx = rem.findIndex(cand => !isSameGymV188(cand, a) && cand.fighter.id !== a.fighter.id);
        if (oppIdx < 0) {
          unmatchedSameGym.push(a);
          continue;
        }
        const b = rem.splice(oppIdx, 1)[0];
        usedFighterIds.add(a.fighter.id);
        usedFighterIds.add(b.fighter.id);
        pushBbMatch(wc, a, b, { isTitle: false, prioritySnapshot: { red: a.priority, blue: b.priority } });
      }
      // 홀수 또는 동일 관장만 남아 논타이틀 매칭이 불가한 선수는 AI 루키 자동 매칭 (타이틀전 절대 불가!)
      for (const solo of unmatchedSameGym) {
        usedFighterIds.add(solo.fighter.id);
        const rookie = buildAiRookieFighter(weekKey, wc, solo.fighter, gachaEngine, movesDb);
        const rNameKey = normFighterNameV148(rookie.name);
        if (rNameKey && seenFighterNamesPool.has(rNameKey)) {
          rookie.name = `${rookie.name} (루키)`;
        }
        pushBbMatch(wc, solo, { fighter: rookie }, {
          isTitle: false,
          isAiRookieMatch: true,
          isNpcMatch: true,
          sameGymReason: unmatchedSameGym.length > 1 ? "일반전 동일 관장 내전 불가 → AI 루키 매칭" : null,
          prioritySnapshot: { red: solo.priority, blue: null }
        });
      }
    }

    // v148: 최종 병합 중복 제거 가드 (동일 PIN 파이터 ID/이름이 한 주간 대진표에 절대 2회 등장하지 않음)
    const finalMatchups = [];
    const finalSeenId = new Set();
    const finalSeenName = new Set();
    for (const m of matchups) {
      const sA = m.sideA || {};
      const sB = m.sideB || {};
      const idA = !sA.isNpc && sA.fighterId ? String(sA.fighterId).trim() : "";
      const idB = !sB.isNpc && sB.fighterId ? String(sB.fighterId).trim() : "";
      const nmA = !sA.isNpc && sA.fighterName ? normFighterNameV148(sA.fighterName) : "";
      const nmB = !sB.isNpc && sB.fighterName ? normFighterNameV148(sB.fighterName) : "";
      if ((idA && finalSeenId.has(idA)) || (idB && finalSeenId.has(idB)) || (nmA && finalSeenName.has(nmA)) || (nmB && finalSeenName.has(nmB))) {
        continue;
      }
      if (idA) finalSeenId.add(idA);
      if (idB) finalSeenId.add(idB);
      if (nmA) finalSeenName.add(nmA);
      if (nmB) finalSeenName.add(nmB);
      finalMatchups.push(m);
    }

    // v173: 체급(LIGHT->HEAVY) -> 타이틀전 우선 -> boutId 오름차순으로 최종 카드 순서 고정
    finalMatchups.sort((a, b) => {
      if (a.weightClass !== b.weightClass) return a.weightClass === "LIGHT" ? -1 : 1;
      if (Boolean(a.isTitle) !== Boolean(b.isTitle)) return a.isTitle ? -1 : 1;
      return String(a.matchId || "").localeCompare(String(b.matchId || ""));
    });

    return {
      weekKey,
      isNumbered,
      lockedAtMs: deps.nowMs || Date.now(),
      startedAtMs: wedStartMs,
      matchups: finalMatchups,
      priorityTables,
      autoNotices: norm.autoNotices,
      blockedDuplicates: norm.blockedDuplicates
    };
  }

  function buildWeeklyMatchups(weekKey, league, accountsMap, entries, deps = {}) {
    const gachaEngine = deps.gachaEngine || root.MMAGachaEngine || null;
    const movesDb = deps.movesDb || root.MMA_MOVES_150 || [];
    const matchups = [];
    const seenUsers = new Set();

    const validByWeight = { LIGHT: [], HEAVY: [] };
    for (const rawEntry of entries) {
      const acc = accountsMap[rawEntry.userId];
      if (!acc) continue;
      ensureAccountPvpFields(acc);
      const fighter = findFighterInAccount(acc, rawEntry.fighterId);
      if (!fighter) continue;
      ensureFighterPvpFields(fighter);

      const forced = rawEntry.forcedInjury || fighter.forcedInjury || "NONE";
      if ((fighter.suspensionWeeks || 0) > 0 && forced === "NONE") continue;

      const userWcKey = `${rawEntry.userId}__${fighter.weightClass}`;
      if (seenUsers.has(userWcKey)) continue;
      seenUsers.add(userWcKey);
      validByWeight[fighter.weightClass].push({
        userId: rawEntry.userId,
        gymName: acc.gymName || rawEntry.userId,
        fighter,
        tactic: rawEntry.tactic || fighter.tactic || { focus: "BALANCE", pace: "NORMAL", style: "BALANCED", scoutingBonus: 0 },
        forcedInjury: forced
      });
    }

    function pushMatch(wc, eA, eB, meta) {
      const seedStr = `${weekKey}_${wc}_${eA.fighter.id}_${eB.fighter.id}`;
      matchups.push({
        matchId: `M_${weekKey}_${wc}_${matchups.length + 1}`,
        weekKey,
        weightClass: wc,
        totalRounds: meta.isTitle ? 5 : 3,
        isTitle: Boolean(meta.isTitle),
        isVacantTitle: Boolean(meta.isVacantTitle),
        isRival: Boolean(meta.isRival),
        grudgeId: meta.grudgeId || null,
        isNpcMatch: Boolean(meta.isNpcMatch),
        isChampTuneUp: Boolean(meta.isChampTuneUp),
        matchSeed: hashString(seedStr),
        sideA: {
          userId: eA.userId, gymName: eA.gymName, fighterId: eA.fighter.id,
          isNpc: false, tactic: eA.tactic, forcedInjury: eA.forcedInjury
        },
        sideB: meta.isNpcMatch
          ? {
              userId: "NPC", gymName: "리그 게이트키퍼", fighterId: eB.fighter.id,
              isNpc: true, npcSnapshot: eB.fighter, tactic: eB.fighter.tactic, forcedInjury: "NONE"
            }
          : {
              userId: eB.userId, gymName: eB.gymName, fighterId: eB.fighter.id,
              isNpc: false, tactic: eB.tactic, forcedInjury: eB.forcedInjury
            },
        status: "SCHEDULED",
        result: null
      });
    }

    for (const wc of ["LIGHT", "HEAVY"]) {
      const pool = validByWeight[wc].slice();
      const div = league.divisions[wc];
      const used = new Set();

      if (div.champion) {
        const champIdx = pool.findIndex(e => e.fighter.id === div.champion.fighterId && !used.has(e.userId));
        if (champIdx !== -1) {
          const champEntry = pool[champIdx];
          let challengers = pool.filter(e => e.userId !== champEntry.userId && !used.has(e.userId));
          const noCooldown = challengers.filter(e => (e.fighter.titleLossCooldown || 0) === 0);
          if (noCooldown.length > 0) challengers = noCooldown;

          if (challengers.length > 0) {
            challengers.sort((a, b) => {
              const priA = a.fighter.id === div.priorityChallengerId ? 1 : 0;
              const priB = b.fighter.id === div.priorityChallengerId ? 1 : 0;
              return (priB - priA) || (b.fighter.elo - a.fighter.elo);
            });
            const chal = challengers[0];
            used.add(champEntry.userId);
            used.add(chal.userId);
            const linkedGrudge = league.grudges.find(
              g => g.status === "ACCEPTED" && g.weightClass === wc &&
                ((g.fromUserId === champEntry.userId && g.targetUserId === chal.userId) ||
                 (g.fromUserId === chal.userId && g.targetUserId === champEntry.userId))
            );
            pushMatch(wc, champEntry, chal, {
              isTitle: true, isRival: Boolean(linkedGrudge), grudgeId: linkedGrudge ? linkedGrudge.id : null
            });
          } else {
            used.add(champEntry.userId);
            const npc = buildNpcGatekeeper(weekKey, champEntry.fighter, gachaEngine, movesDb);
            pushMatch(wc, champEntry, { fighter: npc }, { isNpcMatch: true, isChampTuneUp: true });
          }
        }
      } else {
        const canInaugural =
          (league.currentWeek >= PVP_CONFIG.TITLE_MIN_WEEK && pool.length >= 2) ||
          (div.totalFights >= PVP_CONFIG.TITLE_MIN_FIGHTS && pool.length >= PVP_CONFIG.TITLE_MIN_ENTRIES);
        if (canInaugural) {
          const sorted = pool.filter(e => !used.has(e.userId)).sort((a, b) => {
            const priA = a.fighter.id === div.priorityChallengerId ? 1 : 0;
            const priB = b.fighter.id === div.priorityChallengerId ? 1 : 0;
            return (priB - priA) || (b.fighter.elo - a.fighter.elo);
          });
          if (sorted.length >= 2) {
            used.add(sorted[0].userId);
            used.add(sorted[1].userId);
            pushMatch(wc, sorted[0], sorted[1], { isTitle: true, isVacantTitle: true });
          }
        }
      }

      const acceptedGrudges = league.grudges.filter(g => g.status === "ACCEPTED" && g.weightClass === wc);
      for (const g of acceptedGrudges) {
        if (used.has(g.fromUserId) || used.has(g.targetUserId)) continue;
        const eA = pool.find(e => e.userId === g.fromUserId);
        const eB = pool.find(e => e.userId === g.targetUserId);
        if (eA && eB) {
          used.add(eA.userId);
          used.add(eB.userId);
          pushMatch(wc, eA, eB, { isRival: true, grudgeId: g.id });
        }
      }

      const remaining = pool.filter(e => !used.has(e.userId)).sort((a, b) => b.fighter.elo - a.fighter.elo);

      if (remaining.length % 2 === 1) {
        let pickIdx = remaining.length - 1;
        let minNpc = Infinity;
        for (let i = remaining.length - 1; i >= 0; i--) {
          const cnt = remaining[i].fighter.npcMatchCount || 0;
          if (cnt < minNpc) { minNpc = cnt; pickIdx = i; }
        }
        const solo = remaining.splice(pickIdx, 1)[0];
        const npc = buildNpcGatekeeper(weekKey, solo.fighter, gachaEngine, movesDb);
        pushMatch(wc, solo, { fighter: npc }, { isNpcMatch: true });
      }

      for (let i = 0; i < remaining.length; i += 2) {
        const a = remaining[i];
        const b = remaining[i + 1];
        const isRematch = a.fighter.lastOpponentUserId === b.userId || b.fighter.lastOpponentUserId === a.userId;
        if (isRematch && i + 2 < remaining.length) {
          const c = remaining[i + 2];
          if (Math.abs(a.fighter.elo - c.fighter.elo) <= PVP_CONFIG.REMATCH_SWAP_ELO_GAP) {
            remaining[i + 1] = c;
            remaining[i + 2] = b;
          }
        }
        pushMatch(wc, remaining[i], remaining[i + 1], {});
      }
    }

    return matchups;
  }

  function runFightNight(matchups, league, accountsMap, deps = {}) {
    const combatEngine = deps.combatEngine || root.MMACombatEngine;
    const gachaEngine = deps.gachaEngine || root.MMAGachaEngine;
    const movesDb = deps.movesDb || root.MMA_MOVES_150 || [];

    if (!combatEngine || typeof combatEngine.simulateMatchV2 !== "function") {
      throw new Error("MMACombatEngine(mma-combat.js)이 로드되지 않았습니다.");
    }

    const matchSummaries = [];

    for (const match of matchups) {
      if (match.status === "COMPLETED") continue;

      const accA = accountsMap[match.sideA.userId];
      const fA = findFighterInAccount(accA, match.sideA.fighterId);
      const accB = match.isNpcMatch ? null : accountsMap[match.sideB.userId];
      const fB = match.isNpcMatch ? match.sideB.npcSnapshot : findFighterInAccount(accB, match.sideB.fighterId);
      if (!fA || !fB) continue;

      ensureAccountPvpFields(accA);
      ensureFighterPvpFields(fA);
      if (accB) { ensureAccountPvpFields(accB); ensureFighterPvpFields(fB); }

      const inputA = Object.assign({}, fA, { tactic: match.sideA.tactic, forcedInjury: match.sideA.forcedInjury });
      const inputB = Object.assign({}, fB, { tactic: match.sideB.tactic, forcedInjury: match.sideB.forcedInjury });

      const res = combatEngine.simulateMatchV2(inputA, inputB, {
        weightClass: match.weightClass,
        totalRounds: match.totalRounds,
        isRivalMatch: match.isTitle || match.isRival,
        seed: match.matchSeed,
        movesDb
      });

      if (match.isTitle && match.isRival) {
        for (const sideKey of ["A", "B"]) {
          const rep = res.fighters[sideKey];
          const extraShow = Math.round((rep.purse.show / 1.5) * 0.3);
          const extraWin = Math.round((rep.purse.win / 1.5) * 0.3);
          rep.purse.show += extraShow;
          rep.purse.win += extraWin;
          rep.purse.total = rep.purse.show + rep.purse.win + rep.purse.finish;
        }
      }

      const matchModeKey = resolveMatchModeKey(match);
      const isOfficialMode = matchModeKey !== "casualAi";
      const eloChange = isOfficialMode
        ? calculateEloDelta(fA, fB, res.winner, res.method, { isTitle: match.isTitle, isNpcMatch: match.isNpcMatch })
        : { deltaA: 0, deltaB: 0 };
      if (isOfficialMode) {
        fA.elo = Math.max(100, fA.elo + eloChange.deltaA);
        if (!match.isNpcMatch) fB.elo = Math.max(100, fB.elo + eloChange.deltaB);
      }

      const div = league.divisions[match.weightClass];
      if (isOfficialMode) div.totalFights += 1;

      function applyFighterAfterMatch(acc, f, rep, isWin, isLoss, oppUserId) {
        if (!acc || !f) return { decay: null, awakening: null };
        ensureFighterModeRecordsPvp(f);
        const mr = f.modeRecords[matchModeKey];
        const mMethodUpper = String(res.method || "DEC").toUpperCase();
        const modeMatchKey = match.matchId || `${matchModeKey}_${match.weekKey || ""}_${f.id || ""}_${mr.wins + mr.losses + mr.draws}`;
        if (!mr.processedMatchIds.includes(modeMatchKey)) {
          if (isWin) {
            mr.wins += 1;
            mr.streak += 1;
            if (/KO|TKO/.test(mMethodUpper)) { mr.koWins += 1; mr.finishes += 1; }
            else if (/SUB/.test(mMethodUpper)) { mr.subWins += 1; mr.finishes += 1; }
            else mr.decWins += 1;
          } else if (isLoss) {
            mr.losses += 1;
            mr.streak = 0;
          } else {
            mr.draws += 1;
          }
          mr.recent.unshift({
            matchId: modeMatchKey,
            date: new Date().toISOString().slice(0, 10),
            mode: matchModeKey,
            outcome: isWin ? "WIN" : (isLoss ? "LOSS" : "DRAW"),
            method: mMethodUpper
          });
          if (mr.recent.length > 12) mr.recent.length = 12;
          mr.processedMatchIds.push(modeMatchKey);
          if (mr.processedMatchIds.length > 200) mr.processedMatchIds.splice(0, mr.processedMatchIds.length - 200);
        }

        // 평소 스파링(vs AI)은 modeRecords.casualAi에만 기록하고 공식 통합 랭킹/전적 오염 방지
        if (!isOfficialMode) {
          return { decay: null, awakening: null, mode: matchModeKey };
        }

        f.healthyIdleWeeks = 0;
        if (match.isNpcMatch) f.npcMatchCount = (f.npcMatchCount || 0) + 1;
        else f.lastOpponentUserId = oppUserId;

        if (!Array.isArray(f.finishHistory)) f.finishHistory = [];
        if (isWin) {
          f.wins = (f.wins || 0) + 1;
          f.winStreak = (f.winStreak || 0) + 1;
          acc.consecutiveLosses = 0;
          if (res.method === "KO/TKO" || res.method === "SUB") {
            f.finishes = (f.finishes || 0) + 1;
            f.finishHistory.unshift({ method: res.method, round: res.finishRound || 1, weekKey: match.weekKey || "" });
            if (f.finishHistory.length > 5) f.finishHistory.pop();
          } else {
            f.finishHistory.unshift({ method: res.method || "DEC", round: res.finishRound || 3, weekKey: match.weekKey || "" });
            if (f.finishHistory.length > 5) f.finishHistory.pop();
          }
        } else if (isLoss) {
          f.losses = (f.losses || 0) + 1;
          f.winStreak = 0;
          acc.consecutiveLosses = (acc.consecutiveLosses || 0) + 1;
        }

        // v106: W-L 기록 시 개인 누적 통계(careerStats)도 반드시 1:1 동기화 (중복 방지)
        if (!f.careerStats || typeof f.careerStats !== "object") {
          f.careerStats = {
            fights: 0, wins: 0, losses: 0, draws: 0,
            koWins: 0, subWins: 0, decWins: 0,
            sigLanded: 0, sigAtt: 0, totalLanded: 0, totalAtt: 0,
            head: 0, body: 0, leg: 0, tdLanded: 0, tdAtt: 0,
            ctrlSec: 0, subAtt: 0, kd: 0,
            trashCount: 0, respectCount: 0, cornerCount: 0,
            recent: [], processedMatchIds: []
          };
        }
        const csRef = f.careerStats;
        if (!Array.isArray(csRef.processedMatchIds)) csRef.processedMatchIds = [];
        const matchKey = match.matchId || `PVP_${match.weekKey || ""}_${f.id || ""}_${f.wins || 0}_${f.losses || 0}`;
        if (!csRef.processedMatchIds.includes(matchKey)) {
          csRef.fights = (Number(csRef.fights) || 0) + 1;
          const mMethod = String(res.method || "DEC").toUpperCase();
          if (isWin) {
            csRef.wins = (Number(csRef.wins) || 0) + 1;
            if (/KO|TKO/.test(mMethod)) csRef.koWins = (Number(csRef.koWins) || 0) + 1;
            else if (/SUB/.test(mMethod)) csRef.subWins = (Number(csRef.subWins) || 0) + 1;
            else csRef.decWins = (Number(csRef.decWins) || 0) + 1;
          } else if (isLoss) {
            csRef.losses = (Number(csRef.losses) || 0) + 1;
          } else {
            csRef.draws = (Number(csRef.draws) || 0) + 1;
          }
          if (!Array.isArray(csRef.recent)) csRef.recent = [];
          csRef.recent.unshift({
            matchId: matchKey,
            date: new Date().toISOString().slice(0, 10),
            oppName: (match.sideA && match.sideB && ((match.sideA.fighter && match.sideA.fighter.id === f.id) ? (match.sideB.fighter && match.sideB.fighter.name) : (match.sideA.fighter && match.sideA.fighter.name))) || "상대",
            mode: match.isAiSparring ? "스파링" : (match.isTitle ? "타이틀" : "BB LIVE"),
            outcome: isWin ? "WIN" : (isLoss ? "LOSS" : "DRAW"),
            method: mMethod,
            sig: "0/0", td: "0/0", ctrlSec: 0, kd: 0
          });
          if (csRef.recent.length > 8) csRef.recent.length = 8;
          csRef.processedMatchIds.push(matchKey);
          if (csRef.processedMatchIds.length > 200) csRef.processedMatchIds.splice(0, csRef.processedMatchIds.length - 200);
        }

        if (match.isTitle && isLoss) f.titleLossCooldown = 1;

        f.koLosses = rep.koLossesAfter;
        f.glassJaw = rep.glassJaw;
        for (const [statK, dropVal] of Object.entries(rep.permanentStatDrops || {})) {
          f.stats[statK] = clamp((f.stats[statK] || 50) + dropVal, 1, 99);
        }

        const baseCondLoss = res.method === "DEC" ? 0.16 : 0.10;
        const condLoss = f.traits.includes("T_M14") ? baseCondLoss * 0.6 : baseCondLoss;
        f.condition = clamp(round2((f.condition || 1.0) - condLoss), 0.72, 1.05);
        f.training = Math.min(100, (f.training || 0) + (isWin ? 6 : 4));

        let _v156LiveSusp = rep.totalSuspensionWeeks || 0;
        if (_v156LiveSusp === 0) {
          const _v156Inj = rollBoutInjuryV156(f, "BB_LIVE");
          if (_v156Inj && _v156Inj.occurred) {
            _v156LiveSusp = _v156Inj.weeks;
            if (res && Array.isArray(res.logs)) res.logs.push(_v156Inj.log);
            rep.injury = { occurred: true, severity: "MINOR", part: _v156Inj.part, rehabCostPerWeek: _v156Inj.weeks >= 2 ? 120 : 0 };
          }
        }
        const newSusp = Math.max(f.forcedInjury !== "NONE" ? (f.suspensionWeeks || 0) : 0, _v156LiveSusp);
        f.suspensionWeeks = newSusp;
        f.injury = newSusp > 0 ? {
          severity: rep.injury.occurred ? rep.injury.severity : "MODERATE",
          part: rep.injury.part || "뇌진탕 프로토콜",
          rehabCostPerWeek: rep.injury.rehabCostPerWeek || 200
        } : null;
        f.forcedInjury = "NONE";

        let decay = null;
        let awakening = null;
        if (gachaEngine) {
          const decayEvs = (rep.decayEvents || []).slice();
          if (isLoss && acc.consecutiveLosses >= 2) decayEvs.push("LOSS_STREAK_EXTRA");
          if (decayEvs.length > 0 && typeof gachaEngine.applyPotentialDecay === "function") {
            decay = gachaEngine.applyPotentialDecay(f, decayEvs);
          }
          if (typeof gachaEngine.checkPotentialAwakening === "function") {
            awakening = gachaEngine.checkPotentialAwakening(f, createRng(match.matchSeed + hashString(f.id)));
          }
        }
        return { decay, awakening };
      }

      const postA = applyFighterAfterMatch(accA, fA, res.fighters.A, res.winner === "A", res.winner === "B", match.sideB.userId);
      const postB = match.isNpcMatch
        ? { decay: null, awakening: null }
        : applyFighterAfterMatch(accB, fB, res.fighters.B, res.winner === "B", res.winner === "A", match.sideA.userId);

      let beltEvent = null;
      if (isOfficialMode && match.isTitle && !match.isNpcMatch && !match.isAiRookieMatch && res.winner !== "DRAW") {
        const winSide = res.winner === "A" ? { acc: accA, f: fA, userId: match.sideA.userId } : { acc: accB, f: fB, userId: match.sideB.userId };
        const loseSide = res.winner === "A" ? { acc: accB, f: fB, userId: match.sideB.userId } : { acc: accA, f: fA, userId: match.sideA.userId };
        const wasChamp = div.champion && div.champion.fighterId === winSide.f.id;
        if (!Array.isArray(div.history)) div.history = [];

        if (wasChamp) {
          div.champion.defenses += 1;
          div.champion.healthyDodgeWeeks = 0;
          div.champion.fighterName = winSide.f.name;
          winSide.acc.tickets = (winSide.acc.tickets || 0) + PVP_CONFIG.CHAMP_DEFENSE_TICKET;
          beltEvent = `${winSide.f.name} ${match.weightClass === "LIGHT" ? "경량급" : "중량급"} 타이틀 ${div.champion.defenses}차 방어 성공! (뽑기권 +${PVP_CONFIG.CHAMP_DEFENSE_TICKET})`;
        } else {
          div.champion = {
            userId: winSide.userId, fighterId: winSide.f.id, fighterName: winSide.f.name,
            gymName: winSide.acc.gymName || winSide.userId,
            wonWeek: league.currentWeek, wonWeekKey: match.weekKey || "", defenses: 0, healthyDodgeWeeks: 0
          };
          syncAccountBeltSnapshotV143(winSide.acc, league, winSide.userId, match.weightClass, div.champion);
          if (loseSide.acc) {
            syncAccountBeltSnapshotV143(loseSide.acc, league, loseSide.userId, match.weightClass, null);
            const demRes = enforceGlobalSponsorEligibilityV143(loseSide.acc, league, loseSide.userId, "타이틀 벨트 상실");
            if (demRes.demoted) {
              beltEvent = `신규 ${match.weightClass === "LIGHT" ? "경량급" : "중량급"} BB 챔피언 등극: ${winSide.f.name}! · ${demRes.message}`;
            } else {
              beltEvent = `신규 ${match.weightClass === "LIGHT" ? "경량급" : "중량급"} BB 챔피언 등극: ${winSide.f.name}!`;
            }
          } else {
            beltEvent = `신규 ${match.weightClass === "LIGHT" ? "경량급" : "중량급"} BB 챔피언 등극: ${winSide.f.name}!`;
          }
        }
        div.history.unshift({
          weekKey: match.weekKey || "",
          weightClass: match.weightClass,
          championUserId: winSide.userId,
          championFighterId: winSide.f.id,
          championName: winSide.f.name,
          opponentName: loseSide.f ? loseSide.f.name : "",
          method: res.method || "DEC",
          eventType: wasChamp ? "DEFENSE" : "CROWNED",
          defenseNumber: wasChamp ? div.champion.defenses : 0
        });
        if (div.history.length > 30) div.history.pop();
        if (div.priorityChallengerId === fA.id || div.priorityChallengerId === fB.id) div.priorityChallengerId = null;
      }

      let grudgeIssued = null;
      if (isOfficialMode && match.isRival && match.grudgeId) {
        const gObj = league.grudges.find(x => x.id === match.grudgeId);
        if (gObj) gObj.status = "RESOLVED";
        league.grudgePairCooldowns[pairKey(match.sideA.userId, match.sideB.userId)] = league.currentWeek;
        if (res.winner === "A") accA.tickets = (accA.tickets || 0) + PVP_CONFIG.GRUDGE_WIN_TICKET;
        if (res.winner === "B" && accB) accB.tickets = (accB.tickets || 0) + PVP_CONFIG.GRUDGE_WIN_TICKET;
      } else if (isOfficialMode && !match.isNpcMatch && res.winner !== "DRAW") {
        const loserSide = res.winner === "A"
          ? { userId: match.sideB.userId, oppId: match.sideA.userId, rep: res.fighters.B }
          : { userId: match.sideA.userId, oppId: match.sideB.userId, rep: res.fighters.A };
        const byFinish = res.method === "KO/TKO" || res.method === "SUB";
        const heavyInjury = loserSide.rep.totalSuspensionWeeks >= 2;
        if (byFinish || heavyInjury) {
          grudgeIssued = issueGrudgeToken(league, loserSide.userId, loserSide.oppId, byFinish ? "FINISH_LOSS" : "INJURY_2W_PLUS");
        }
      }

      match.status = "COMPLETED";
      match.result = {
        winner: res.winner, winnerName: res.winnerName, method: res.method,
        finishRound: res.finishRound, finishTime: res.finishTime, finishMove: res.finishMove,
        score: res.score, eloChange, beltEvent,
        grudgeIssuedId: grudgeIssued ? grudgeIssued.id : null,
        fighters: res.fighters, potentialUpdates: { A: postA, B: postB }, logs: res.logs
      };

      matchSummaries.push({ matchId: match.matchId, weightClass: match.weightClass, winnerName: res.winnerName, method: res.method, beltEvent });
    }

    return matchSummaries;
  }

  function wakeFromDormancy(account) {
    ensureAccountPvpFields(account);
    if (account.status !== "DORMANT") return { wokeUp: false };
    account.status = "ACTIVE";
    account.inactiveWeeks = 0;
    getAllRosterFighters(account).forEach(f => {
      ensureFighterPvpFields(f);
      f.elo = Math.max(100, f.elo - PVP_CONFIG.DORMANT_WAKE_ELO_PENALTY);
    });
    return { wokeUp: true, message: `동면에서 복귀했습니다. (소속 선수 ELO -${PVP_CONFIG.DORMANT_WAKE_ELO_PENALTY} 적용)` };
  }

  function runSundaySettlement(weekKey, completedMatchups, league, accountsMap, deps = {}) {
    const gachaEngine = deps.gachaEngine || root.MMAGachaEngine || null;
    const rng = createRng(`${weekKey}_SUNDAY_SETTLE`);
    const settlementReports = {};

    const foughtByUser = {};
    for (const m of completedMatchups) {
      if (m.status !== "COMPLETED" || !m.result) continue;
      foughtByUser[m.sideA.userId] = {
        fighterId: m.sideA.fighterId, rep: m.result.fighters.A,
        isWin: m.result.winner === "A", method: m.result.method, isChampTuneUp: m.isChampTuneUp
      };
      if (!m.isNpcMatch) {
        foughtByUser[m.sideB.userId] = {
          fighterId: m.sideB.fighterId, rep: m.result.fighters.B,
          isWin: m.result.winner === "B", method: m.result.method, isChampTuneUp: false
        };
      }
    }

    const top10Set = new Set();
    for (const wc of ["LIGHT", "HEAVY"]) {
      computeWeightClassRankings(accountsMap, league, wc).slice(0, 10).forEach(r => top10Set.add(r.fighterId));
    }

    for (const [userId, acc] of Object.entries(accountsMap)) {
      ensureAccountPvpFields(acc);

      if (acc.status === "DORMANT") {
        settlementReports[userId] = { status: "DORMANT_FROZEN" };
        continue;
      }

      const foughtInfo = foughtByUser[userId] || null;
      const fighters = getAllRosterFighters(acc);
      const gym = getGymConfig(acc.gymTier);

      const activeThisWeek = Boolean(foughtInfo || acc.checkedInThisWeek);
      if (activeThisWeek) {
        acc.inactiveWeeks = 0;
        acc.status = "ACTIVE";
      } else {
        acc.inactiveWeeks += 1;
        if (acc.inactiveWeeks >= PVP_CONFIG.DORMANT_THRESHOLD_WEEKS) {
          acc.status = "DORMANT";
          for (const wc of ["LIGHT", "HEAVY"]) {
            if (league.divisions[wc].champion && league.divisions[wc].champion.userId === userId) {
              league.divisions[wc].champion = null;
            }
          }
          settlementReports[userId] = { status: "ENTERED_DORMANT", message: "3주 연속 미접속으로 자동 동면 전환(자산·부상 동결, 보유 벨트 반납)." };
          continue;
        }
        acc.status = acc.inactiveWeeks === 2 ? "IDLE_WARN" : "ACTIVE";
      }
      acc.checkedInThisWeek = false;

      const hasSparringMentor = fighters.some(f => (!foughtInfo || f.id !== foughtInfo.fighterId) && f.traits.includes("T_M06") && (f.suspensionWeeks || 0) === 0);
      const hasLoyalMember = fighters.some(f => f.traits.includes("T_M12"));
      const sidePenalty = acc.sideJob === "COACHING" ? 0.60 : acc.sideJob === "SEMINAR" ? 0.70 : 1.00;
      const trainingLogs = [];

      for (const f of fighters) {
        ensureFighterPvpFields(f);
        if (f.titleLossCooldown > 0 && (!foughtInfo || foughtInfo.fighterId !== f.id)) {
          f.titleLossCooldown = Math.max(0, f.titleLossCooldown - 1);
        }
        if (hasLoyalMember) f.condition = clamp(round2((f.condition || 1.0) + 0.02), 0.72, 1.05);
        if (foughtInfo && f.id === foughtInfo.fighterId) continue;

        if ((f.suspensionWeeks || 0) > 0) {
          f.suspensionWeeks = Math.max(0, f.suspensionWeeks - 1);
          f.condition = clamp(round2((f.condition || 1.0) + 0.08), 0.72, 1.05);
          if (f.suspensionWeeks === 0) f.injury = null;
          trainingLogs.push(`${f.name}: 재활 진행 (남은 결장 ${f.suspensionWeeks}주)`);
          continue;
        }

        f.healthyIdleWeeks += 1;
        if (top10Set.has(f.id) && f.healthyIdleWeeks >= PVP_CONFIG.TOP10_DECAY_WEEKS) {
          f.elo = Math.max(100, f.elo - PVP_CONFIG.TOP10_DECAY_AMOUNT);
          trainingLogs.push(`${f.name}: TOP10 비활동 ELO -${PVP_CONFIG.TOP10_DECAY_AMOUNT}`);
        }

        if (f.weeklyPlan === "REST") {
          const restRec = f.traits.includes("T_M14") ? 0.25 : 0.15;
          f.condition = clamp(round2((f.condition || 1.0) + restRec), 0.72, 1.05);
          trainingLogs.push(`${f.name}: 휴식 회복 (컨디션 ${f.condition})`);
          continue;
        }

        const isHigh = f.trainIntensity === "HIGH";
        let trainInjRate = isHigh ? 0.12 : 0.05;
        if (f.traits.includes("T_M09")) trainInjRate *= 0.50;
        if (f.traits.includes("T_F01")) trainInjRate *= 1.30;
        if (f.traits.includes("T_F05")) trainInjRate += 0.08;

        if (rng() < clamp(trainInjRate, 0.01, 0.60)) {
          const wks = 1 + Math.floor(rng() * (isHigh ? 3 : 2));
          f.suspensionWeeks = wks;
          f.injury = { severity: wks >= 2 ? "MODERATE" : "MINOR", part: "스파링 훈련 부상", rehabCostPerWeek: wks >= 2 ? 200 : 0 };
          if (gachaEngine && wks >= 2 && typeof gachaEngine.applyPotentialDecay === "function") {
            gachaEngine.applyPotentialDecay(f, ["INJURY_MODERATE"]);
          }
          trainingLogs.push(`${f.name}: 훈련 중 부상 (${wks}주 결장)`);
          continue;
        }

        if (gachaEngine && typeof gachaEngine.ensureFighterV117Fields === "function") {
          gachaEngine.ensureFighterV117Fields(f);
        } else {
          if (!f.statProgress || typeof f.statProgress !== "object") f.statProgress = {};
        }
        const _sunWkNum180 = Number((league && league.currentWeek) || 1) || 1;
        const _sunRebound180 = (Number(f.reboundBoostUntilWeek || 0) >= _sunWkNum180 && Number(f.reboundBoostUntilWeek || 0) > 0) ? 1.25 : 1.0;
        const trainMult = (1 + gym.trainBonus + acc.legacyLevel * 0.05 + (f.traits.includes("T_M01") ? 0.20 : 0) + (hasSparringMentor ? 0.15 : 0)) * sidePenalty * _sunRebound180;
        const baseProg = isHigh ? (0.55 + rng() * 0.30) : (0.35 + rng() * 0.30);
        const traitBonusProg = f.traits.includes("T_F05") ? 0.10 : 0;
        const expGain = Math.max(3, Math.min(5, Math.round((isHigh ? 4.4 : 3.2) * Math.max(0.85, trainMult))));
        const targetPool = f.weeklyPlan === "TRAIN_STR" ? ["STR", "SPD", "POW"] : f.weeklyPlan === "TRAIN_GRP" ? ["WR", "BJJ"] : f.weeklyPlan === "TRAIN_MNT" ? ["MNT", "MNT", "CRD"] : ["CRD", "POW", "CHN", "MNT"];
        const chosenStat = targetPool[Math.floor(rng() * targetPool.length)];
        const campStats = FOCUS_CAMP_STATS_V117[f.focusCamp] || [];
        const campMult = campStats.includes(chosenStat) ? 1.25 : 1.00;
        const curVal = Number((f.stats && f.stats[chosenStat]) || 50);
        const paCap = Number(f.pa) || 99;
        let highDecay = 1.0;
        if (curVal >= paCap - 5) highDecay *= 0.45;
        if (curVal >= 84) highDecay *= 0.40;
        const progGain = round2((baseProg + traitBonusProg) * trainMult * campMult * highDecay);
        const prevProg = Number(f.statProgress[chosenStat]) || 0;
        let nextProg = round2(prevProg + progGain);
        let intGain = 0;
        if (nextProg >= 1.0 && curVal < paCap) {
          const whole = Math.floor(nextProg);
          const nextStat = Math.min(paCap, curVal + whole);
          intGain = nextStat - curVal;
          f.stats[chosenStat] = nextStat;
          nextProg = round2(nextProg - whole);
          if (chosenStat === "MNT") {
            f.mental = f.stats.MNT;
            if (f.extStats && typeof f.extStats === "object") f.extStats.MENTAL = f.stats.MNT;
          }
        }
        f.statProgress[chosenStat] = clamp(round2(nextProg), 0, 0.99);
        if (f.sparringAccum && typeof f.sparringAccum === "object") f.sparringAccum[chosenStat] = f.statProgress[chosenStat];
        f.training = Math.min(100, (f.training || 0) + expGain);
        f.condition = clamp(round2((f.condition || 1.0) + (isHigh ? -0.07 : 0.02)), 0.72, 1.05);

        if (gachaEngine && typeof gachaEngine.checkPotentialAwakening === "function") {
          gachaEngine.checkPotentialAwakening(f, rng);
        }
        trainingLogs.push(`${f.name}: ${chosenStat} 숙련도 +${progGain}${intGain > 0 ? ` (정수 +${intGain} 승급!)` : ""} (PA ${paCap}), 단련도 +${expGain}→${f.training}`);
      }

      const purseIncome = foughtInfo ? foughtInfo.rep.purse.total : 0;

      let champStipend = 0;
      const beltStrips = [];
      for (const wc of ["LIGHT", "HEAVY"]) {
        const champ = league.divisions[wc].champion;
        if (!champ || champ.userId !== userId) continue;
        const cf = findFighterInAccount(acc, champ.fighterId);
        if (!cf) { league.divisions[wc].champion = null; syncAccountBeltSnapshotV143(acc, league, userId, wc, null); continue; }
        if ((cf.suspensionWeeks || 0) >= PVP_CONFIG.CHAMP_INJURY_VACATE_WEEKS) {
          league.divisions[wc].champion = null;
          syncAccountBeltSnapshotV143(acc, league, userId, wc, null);
          league.divisions[wc].priorityChallengerId = cf.id;
          beltStrips.push(`${cf.name} 장기 부상(${cf.suspensionWeeks}주)으로 벨트 반납 (복귀 시 1순위 도전권 부여)`);
          continue;
        }
        const foughtThisWeek = foughtInfo && foughtInfo.fighterId === cf.id;
        if (!foughtThisWeek && (cf.suspensionWeeks || 0) === 0) {
          champ.healthyDodgeWeeks = (champ.healthyDodgeWeeks || 0) + 1;
          if (champ.healthyDodgeWeeks >= PVP_CONFIG.CHAMP_DODGE_STRIP_WEEKS) {
            league.divisions[wc].champion = null;
            syncAccountBeltSnapshotV143(acc, league, userId, wc, null);
            beltStrips.push(`${cf.name} 정상 상태 ${PVP_CONFIG.CHAMP_DODGE_STRIP_WEEKS}주 연속 회피로 벨트 박탈`);
            continue;
          }
        }
        champStipend += PVP_CONFIG.CHAMP_WEEKLY_STIPEND;
      }

      const sponsorEvents = [];
      const demCheck = enforceGlobalSponsorEligibilityV143(acc, league, userId, beltStrips.length ? "벨트 박탈·반납" : "챔피언 벨트 미보유");
      if (demCheck.demoted) sponsorEvents.push(demCheck.message);

      let sponsorIncome = 0;
      let sponsorPenaltyFee = 0;
      const hasSponsorWannabe = fighters.some(f => f.traits.includes("T_M04"));
      if (acc.sponsor && acc.sponsor.baseWeekly > 0) {
        const spDef = getSponsorDefV143(acc.sponsor.id || acc.sponsor.name);
        let spMult = acc.alignment >= 20 ? 1.20 : acc.alignment <= -20 ? 0.80 : 1.00;
        if (hasSponsorWannabe) spMult += 0.15;
        if (acc.chickenDebuffWeeks > 0) spMult -= 0.20;
        sponsorIncome = Math.max(0, Math.round(acc.sponsor.baseWeekly * spMult));
        const hasInjury = fighters.some(f => (f.suspensionWeeks || 0) > 0 && (!f.injury || f.injury.severity !== "MINOR"));
        const lostMatch = Boolean(foughtInfo && !foughtInfo.isWin);
        const lostTitleDefense = Boolean(foughtInfo && !foughtInfo.isWin && beltStrips.length > 0);
        const spPen = applySponsorPenaltyV143(acc, spDef, {
          weekKey,
          sponsorIncome,
          lostMatch,
          lostTitleDefense,
          hasInjury
        }, rng);
        if (spPen.incomeCut > 0) sponsorIncome = Math.max(0, sponsorIncome - spPen.incomeCut);
        sponsorPenaltyFee = spPen.penaltyFee;
        if (spPen.events.length) sponsorEvents.push(...spPen.events);
      }

      let hypeBonus = 0;
      if (acc.alignment <= -20 && acc.chickenDebuffWeeks === 0 && foughtInfo && foughtInfo.rep.purse.finish > 0) {
        hypeBonus = Math.round(foughtInfo.rep.purse.finish * 0.40);
      }

      const sideJobIncome = acc.sideJob === "COACHING" ? 300 : acc.sideJob === "SEMINAR" ? 150 : 0;
      const totalIncome = purseIncome + champStipend + sponsorIncome + hypeBonus + sideJobIncome;

      const fixedCost = gym.fixedWeekly;
      let rosterCost = 0;
      let rehabCost = 0;
      for (const f of fighters) {
        let fCost = gym.perFighter;
        if (f.traits.includes("T_M05")) fCost = Math.round(fCost * 0.70);
        if (f.traits.includes("T_F06")) fCost = Math.round(fCost * 1.35);
        rosterCost += fCost;

        if ((f.suspensionWeeks || 0) > 0 && f.injury && f.injury.severity !== "MINOR") {
          let rCost = gym.rehabPerInjured;
          if (f.traits.includes("T_M10")) rCost = Math.round(rCost * 0.60);
          rehabCost += rCost;
        }
      }

      const balanceBeforeInterest = acc.cash + totalIncome - (fixedCost + rosterCost + rehabCost + sponsorPenaltyFee);
      const loanInterest = (balanceBeforeInterest < 0 && acc.status !== "IDLE_WARN")
        ? Math.round(Math.abs(balanceBeforeInterest) * PVP_CONFIG.WEEKLY_LOAN_INTEREST) : 0;

      const totalExpense = fixedCost + rosterCost + rehabCost + sponsorPenaltyFee + loanInterest;
      const netChange = totalIncome - totalExpense;
      acc.cash += netChange;

      let sponsorLost = false;
      if (acc.sponsor) {
        const loseLimit = 2 + (acc.alignment >= 20 ? 1 : 0) + (hasSponsorWannabe ? 1 : 0);
        if (acc.consecutiveLosses >= loseLimit) { acc.sponsor = null; sponsorLost = true; }
      }

      let bankruptcyState = "SAFE";
      if (acc.cash < gym.debtLimit) {
        if (acc.bankruptcyWarning) {
          bankruptcyState = "BANKRUPT";
          acc.legacyLevel += 1;
          acc.hallOfFame.unshift({
            weekKey, retiredAtWeek: league.currentWeek, finalCash: acc.cash,
            fighters: fighters.map(f => ({ name: f.name, wc: f.weightClass, wins: f.wins, losses: f.losses, elo: f.elo }))
          });
          for (const wc of ["LIGHT", "HEAVY"]) {
            if (league.divisions[wc].champion && league.divisions[wc].champion.userId === userId) {
              league.divisions[wc].champion = null;
            }
          }
          acc.cash = PVP_CONFIG.STARTING_CASH;
          acc.gymTier = 1;
          enforceGymTierSponsorCompatibilityV147(acc, league, userId, "파산으로 T1 강등");
          acc.roster = { LIGHT: [], HEAVY: [] };
          acc.bankruptcyWarning = false;
          acc.consecutiveLosses = 0;
        } else {
          bankruptcyState = "WARNING";
          acc.bankruptcyWarning = true;
        }
      } else {
        acc.bankruptcyWarning = false;
      }

      acc.sideJob = "NONE";
      if (acc.chickenDebuffWeeks > 0) acc.chickenDebuffWeeks -= 1;
      const _nextKey = `S${league.season}W${String(league.currentWeek + 1).padStart(2, "0")}`;
      if (gachaEngine && typeof gachaEngine.resetWeeklyPullLimit === "function") gachaEngine.resetWeeklyPullLimit(acc, _nextKey);
      else { acc.weeklyPullWeekKey = _nextKey; acc.weeklyPullUsed = 0; }

      acc.ledger.unshift({ weekKey, income: totalIncome, expense: totalExpense, net: netChange, balance: acc.cash, bankruptcyState });
      if (acc.ledger.length > 24) acc.ledger.pop();

      settlementReports[userId] = {
        status: acc.status, bankruptcyState, totalIncome, totalExpense, netChange,
        cashAfter: acc.cash, champStipend, sponsorLost, sponsorPenaltyFee, sponsorEvents, beltStrips, trainingLogs
      };
    }

    league.grudges.forEach(g => {
      if ((g.status === "ISSUED" || g.status === "DECLARED") && league.currentWeek >= g.expiresWeek) {
        g.status = "EXPIRED";
      }
    });
    league.currentWeek += 1;

    return { weekKey, nextWeek: league.currentWeek, reports: settlementReports };
  }


  // v103: 금·토·일 공식 스파링데이 PVP 단일 설정 상수 (이름/요일/제한 변경 용이)
  const BB_SPARRING_CONFIG = {
    LABEL: "BB 스파링",
    SUB_LABEL: "PIN 유저 전용 · 공식 PVP · 5분 × 3R",
    OPEN_DAYS_KST: [5, 6, 0], // 5=금, 6=토, 0=일 (KST 기준)
    DAILY_LIMIT: 3,
    ROUND_SEC: 300,
    TOTAL_ROUNDS: 3,
    DURATION_SEC: 900,
    PIN_ONLY: true,
    EXP_WIN: 32,
    EXP_LOSS: 14,
    MAX_STAT_CAP: 99,
    STORAGE_PREFIX: "bnbc_bb_sparring_v103_"
  };

  const CASUAL_SPARRING_CONFIG = {
    LABEL: "평소 스파링",
    SUB_LABEL: "일상 연습 · vs AI · 3분 × 3R (총 9분)",
    ROUND_SEC: 180,
    TOTAL_ROUNDS: 3,
    DURATION_SEC: 540,
    LOCK_WEDNESDAY: true,
    EXP_WIN: 14,
    EXP_LOSS: 6,
    AI_TIERS: [
      { code: "STREET", label: "스트리트 (입문)" },
      { code: "LOCAL", label: "로컬 (초급)" },
      { code: "UNDERCARD", label: "언더카드 (중급)" },
      { code: "MAINCARD", label: "메인카드 (상급)" },
      { code: "TITLE", label: "타이틀급 (고수)" }
    ]
  };

  function isWednesdayEveningBlockedKstV156(nowMs = Date.now()) {
    const KST_OFFSET = 9 * 60 * 60 * 1000;
    const d = new Date(nowMs + KST_OFFSET);
    const dow = d.getUTCDay();
    const hour = d.getUTCHours();
    const minute = d.getUTCMinutes();
    return dow === 3 && ((hour > 18) || (hour === 18 && minute >= 1));
  }

  function getCasualSparringStatus(nowMs = Date.now()) {
    const dateKey = getKstDateKey(nowMs);
    const dow = getKstDayOfWeek(nowMs);
    const isWednesday = dow === 3;
    const isWedBlocked = isWednesdayEveningBlockedKstV156(nowMs);
    const canChallenge = !isWedBlocked;
    return {
      canChallenge,
      isWednesday,
      isWedEveningBlocked: isWedBlocked,
      dayOfWeek: dow,
      dateKey,
      label: CASUAL_SPARRING_CONFIG.LABEL,
      subLabel: CASUAL_SPARRING_CONFIG.SUB_LABEL,
      roundSec: CASUAL_SPARRING_CONFIG.ROUND_SEC,
      totalRounds: CASUAL_SPARRING_CONFIG.TOTAL_ROUNDS,
      durationSec: CASUAL_SPARRING_CONFIG.DURATION_SEC,
      aiTiers: CASUAL_SPARRING_CONFIG.AI_TIERS,
      reason: isWedBlocked
        ? "수요일 18:01~23:59 KST는 공식 BB LIVE 준비·진행 시간이라 BB 스파링이 잠시 잠깁니다."
        : (isWednesday ? "수요일 18:00 KST까지 BB 스파링 가능 (18:01~23:59 공식 BB LIVE 준비·진행으로 잠금)" : "")
    };
  }

  // ===== v156: BB LIVE · BB 스파링 스타일/성향별 초저확률 부상 =====
  const MINOR_INJURY_PARTS_V156 = ["손목 염좌", "정강이 타박", "눈썹 열상", "어깨 경미한 염좌", "갈비 타박", "무릎 경미한 염좌"];

  function computeBoutInjuryChanceV156(fighter, mode = "BB_LIVE") {
    const isLive = mode === "BB_LIVE";
    const isSpar = mode === "BB_SPARRING";
    if (!isLive && !isSpar) return { chance: 0, mode, base: 0, styleMult: 1, persMult: 1, chnFactor: 1 };
    const base = isLive ? 0.015 : 0.008;
    const f = fighter || {};
    const styleTxt = `${f.specialtyPocket || ""} ${f.subPocket || ""} ${f.archetypeName || ""}`.toUpperCase();
    let styleMult = 1.0;
    if (/STRIKE|BRAWL|BOX|MUAY|난타|인파이트|복싱|무에타이|타격/.test(styleTxt)) {
      styleMult = 1.25;
    } else if (/OUTFIGHT|GRAPP|BJJ|COUNTER|SUB|아웃파이트|그래플링|주짓수|카운터|가드/.test(styleTxt)) {
      styleMult = 0.72;
    }
    const persTxt = `${f.personality || ""} ${f.personalityName || ""}`.toUpperCase();
    let persMult = 1.0;
    if (/RECKLESS|AGGRESS|BRAWL|BERSERK|HOT|광전사|저돌|난타|호전/.test(persTxt)) {
      persMult = 1.20;
    } else if (/CALM|CAUT|TACTIC|DEFENS|IRON|냉정|신중|철벽|방어|지능/.test(persTxt)) {
      persMult = 0.75;
    }
    const chn = Number((f.stats && f.stats.CHN) || 55);
    const chnFactor = Math.max(0.65, Math.min(1.45, 1 + (55 - chn) * 0.015));
    const traits = Array.isArray(f.traits) ? f.traits : [];
    const flawMult = traits.includes("T_F01") ? 1.20 : 1.0;
    const raw = base * styleMult * persMult * chnFactor * flawMult;
    const minCap = isLive ? 0.003 : 0.002;
    const maxCap = isLive ? 0.038 : 0.022;
    const chance = Math.max(minCap, Math.min(maxCap, Math.round(raw * 10000) / 10000));
    return { chance, mode, base, styleMult, persMult, chnFactor, flawMult };
  }

  function rollBoutInjuryV156(fighter, mode = "BB_LIVE", rng = Math.random) {
    const info = computeBoutInjuryChanceV156(fighter, mode);
    if (!fighter || info.chance <= 0) return { occurred: false, chance: 0, weeks: 0, part: "", log: "" };
    if (rng() >= info.chance) return { occurred: false, chance: info.chance, weeks: 0, part: "", log: "" };
    const weeks = rng() < 0.72 ? 1 : 2;
    const idx = Math.floor(rng() * MINOR_INJURY_PARTS_V156.length) % MINOR_INJURY_PARTS_V156.length;
    const part = MINOR_INJURY_PARTS_V156[idx];
    fighter.injuredWeeks = Math.max(Number(fighter.injuredWeeks) || 0, weeks);
    fighter.suspensionWeeks = Math.max(Number(fighter.suspensionWeeks) || 0, weeks);
    fighter.injury = {
      severity: "MINOR",
      part,
      rehabCostPerWeek: weeks >= 2 ? 120 : 0,
      source: mode
    };
    const modeLabel = mode === "BB_LIVE" ? "BB LIVE" : "BB 스파링";
    const pct = (info.chance * 100).toFixed(2);
    const log = `[부상 발생] ${fighter.name || "선수"} — ${modeLabel} 중 경미한 ${part} (${weeks}주 결장, 발생 확률 ${pct}%)`;
    return { occurred: true, chance: info.chance, weeks, part, severity: "MINOR", log };
  }

  function getKstDateKey(nowMs = Date.now()) {
    const KST_OFFSET = 9 * 60 * 60 * 1000;
    const d = new Date(nowMs + KST_OFFSET);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function getKstDayOfWeek(nowMs = Date.now()) {
    const KST_OFFSET = 9 * 60 * 60 * 1000;
    return new Date(nowMs + KST_OFFSET).getUTCDay(); // 0=일..6=토
  }

  // v178: 메인카드 이상 업셋 패배 페널티 (BB LIVE & BB 스파링 전용, 결정론적 중복 없는 4개 스탯 -1)
  const _UPSET_TIER_RANK_V178 = {
    STREET: 0, ROOKIE: 0, LOCAL: 1, UNDERCARD: 2, MAINCARD: 3, TITLE: 4, BLACK_POT: 5, BLACK: 6, LEGEND: 7
  };
  const _UPSET_STAT_KEYS_V178 = ["STR", "POW", "SPD", "WR", "BJJ", "CRD", "CHN", "MNT"];
  const _UPSET_STAT_LABELS_V178 = {
    STR: "타격", POW: "파워", SPD: "스피드", WR: "레슬링", BJJ: "주짓수", CRD: "체력", CHN: "맷집", MNT: "멘탈"
  };
  function _getTierRankV178(f) {
    if (!f) return 0;
    const raw = String(f.effectiveGrade || f.grade || f.tier || "STREET").toUpperCase();
    return Object.prototype.hasOwnProperty.call(_UPSET_TIER_RANK_V178, raw) ? _UPSET_TIER_RANK_V178[raw] : 0;
  }
  function _hashStrV178(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }
  function applyUpsetDefeatPenaltyV178(loserFighter, winnerFighter, boutKey, isRankedMode) {
    if (!isRankedMode || !loserFighter || !winnerFighter) return { applied: false, reason: "NOT_APPLICABLE", drops: [], summary: "" };
    const loserRank = _getTierRankV178(loserFighter);
    const winnerRank = _getTierRankV178(winnerFighter);
    // MAINCARD(3) 이상이면서 상대가 엄격히 낮은 티어일 때만 발동
    if (loserRank < 3 || winnerRank >= loserRank) {
      return { applied: false, reason: "TIER_CONDITION_NOT_MET", loserRank, winnerRank, drops: [], summary: "" };
    }
    if (!loserFighter.stats || typeof loserFighter.stats !== "object") loserFighter.stats = {};
    if (!Array.isArray(loserFighter.appliedUpsetPenaltyIdsV178)) loserFighter.appliedUpsetPenaltyIdsV178 = [];
    const key = String(boutKey || "");
    if (key && loserFighter.appliedUpsetPenaltyIdsV178.includes(key)) {
      return { applied: false, reason: "ALREADY_APPLIED", boutKey: key, drops: [], summary: "" };
    }
    // 결정론적 Fisher-Yates 셔플로 중복 없는 4개 스탯 선택
    const pool = _UPSET_STAT_KEYS_V178.slice();
    let seed = _hashStrV178(`${key}::UPSET_PENALTY::${loserFighter.id || loserFighter.name || "L"}`);
    const nextRand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(nextRand() * (i + 1));
      const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    const chosen = pool.slice(0, 4);
    const drops = [];
    for (const k of chosen) {
      const cur = Number(loserFighter.stats[k]);
      const base = Number.isFinite(cur) ? cur : 50;
      const next = Math.max(1, Math.round((base - 1) * 100) / 100);
      loserFighter.stats[k] = next;
      drops.push({ key: k, label: _UPSET_STAT_LABELS_V178[k] || k, delta: -1, before: base, after: next });
    }
    if (key) {
      loserFighter.appliedUpsetPenaltyIdsV178.push(key);
      if (loserFighter.appliedUpsetPenaltyIdsV178.length > 200) loserFighter.appliedUpsetPenaltyIdsV178.shift();
    }
    // v179: 업셋 패배 직후 1주간 반등 투지(+25% 훈련 효율) 자동 부여
    const _curWkNum = Number((arguments[4] && arguments[4].currentWeekNumber) || 1) || 1;
    loserFighter.reboundBoostUntilWeek = _curWkNum + 1;
    const summary = `업셋 패배 페널티: ${drops.map(d => `${d.label} -1`).join(" · ")} · 반등 투지 (+25%) 부여`;
    return { applied: true, boutKey: key, loserRank, winnerRank, drops, reboundBoostUntilWeek: loserFighter.reboundBoostUntilWeek, summary };
  }

  // v177: BB 스파링 금·토·일 일일 3회 신청 한도 & 주 1회 강제 도전(100만 원)
  const FORCED_SPARRING_COST_V177 = 100;

  function checkAndConsumeDailySparLimitV177(account, nowMs = Date.now()) {
    if (!account) return { ok: false, reason: "NO_ACCOUNT", used: 0, remaining: 0, dailyLimit: 3 };
    const status = getBbSparringStatus(nowMs, 0);
    if (!status.isOpenDay) {
      return { ok: false, reason: status.reason, used: 0, remaining: 0, dailyLimit: BB_SPARRING_CONFIG.DAILY_LIMIT, dateKey: status.dateKey };
    }
    if (!account.sparDailyCount || typeof account.sparDailyCount !== "object") account.sparDailyCount = {};
    const dateKey = status.dateKey;
    const used = Math.max(0, Number(account.sparDailyCount[dateKey]) || 0);
    const limit = BB_SPARRING_CONFIG.DAILY_LIMIT || 3;
    if (used >= limit) {
      return { ok: false, reason: `오늘(${dateKey}) BB 스파링 일일 신청 한도(${limit}/${limit}회)를 모두 사용했습니다.`, used, remaining: 0, dailyLimit: limit, dateKey };
    }
    account.sparDailyCount[dateKey] = used + 1;
    return { ok: true, used: used + 1, remaining: Math.max(0, limit - (used + 1)), dailyLimit: limit, dateKey };
  }

  // v221: Refund 1 reserved daily BB sparring attempt on rejected / cancelled / expired / RPC error
  function refundDailySparLimitV221(account, dateKey) {
    if (!account) return { ok: false, reason: "NO_ACCOUNT", used: 0, remaining: 0, dailyLimit: 3 };
    if (!account.sparDailyCount || typeof account.sparDailyCount !== "object") account.sparDailyCount = {};
    const dk = dateKey || getBbSparringStatus(Date.now(), 0).dateKey;
    const limit = BB_SPARRING_CONFIG.DAILY_LIMIT || 3;
    const cur = Math.max(0, Number(account.sparDailyCount[dk]) || 0);
    const next = Math.max(0, cur - 1);
    account.sparDailyCount[dk] = next;
    return { ok: true, used: next, remaining: Math.max(0, limit - next), dailyLimit: limit, dateKey: dk };
  }

  function canUseForcedSparringV177(account, weekKey, nowMs = Date.now()) {
    if (!account) return { ok: false, reason: "계정 정보가 없습니다." };
    const status = getBbSparringStatus(nowMs, 0);
    if (!status.isOpenDay) return { ok: false, reason: "BB 스파링은 금·토·일요일(KST)에만 진행됩니다." };
    if (weekKey && String(account.forcedSparUsedWeekKey || "") === String(weekKey)) {
      return { ok: false, reason: "이번 주 강제 도전(주 1회)을 이미 사용했습니다." };
    }
    const cash = Number(account.cash) || 0;
    if (cash < FORCED_SPARRING_COST_V177) {
      return { ok: false, reason: `강제 도전 비용(${FORCED_SPARRING_COST_V177}만 원)이 부족합니다. (현재 ${cash}만 원)` };
    }
    return { ok: true, cost: FORCED_SPARRING_COST_V177, cashAfter: cash - FORCED_SPARRING_COST_V177, weekKey: String(weekKey || "") };
  }

  function consumeForcedSparringV177(account, weekKey, nowMs = Date.now()) {
    const chk = canUseForcedSparringV177(account, weekKey, nowMs);
    if (!chk.ok) return chk;
    account.cash = Math.max(0, (Number(account.cash) || 0) - FORCED_SPARRING_COST_V177);
    account.forcedSparUsedWeekKey = String(weekKey || "");
    return { ok: true, cost: FORCED_SPARRING_COST_V177, cashAfter: account.cash, weekKey: account.forcedSparUsedWeekKey };
  }

  function getBbSparringStatus(nowMs = Date.now(), usedToday = 0) {
    const day = getKstDayOfWeek(nowMs);
    const dateKey = getKstDateKey(nowMs);
    const isWednesday = day === 3;
    const isWedBlocked = isWednesdayEveningBlockedKstV156(nowMs);
    // v174: BB 스파링은 금·토·일요일(KST)에만 개방 (월~목 잠금)
    const allowedDays = [5, 6, 0];
    const isOpenDay = allowedDays.includes(day);
    const used = Math.max(0, Number(usedToday) || 0);
    const remaining = Math.max(0, BB_SPARRING_CONFIG.DAILY_LIMIT - used);
    const dayNames = ["일", "월", "화", "수", "목", "금", "토"];
    const canChallenge = isOpenDay && remaining > 0;
    let reason = "";
    if (!isOpenDay) {
      reason = "BB 스파링은 금·토·일요일(KST)에만 진행됩니다.";
    } else if (remaining <= 0) {
      reason = `오늘(${dateKey}) ${BB_SPARRING_CONFIG.LABEL} 도전 횟수(${BB_SPARRING_CONFIG.DAILY_LIMIT}/${BB_SPARRING_CONFIG.DAILY_LIMIT})를 모두 사용했습니다.`;
    }
    return {
      label: BB_SPARRING_CONFIG.LABEL,
      subLabel: BB_SPARRING_CONFIG.SUB_LABEL,
      dateKey,
      kstDay: day,
      kstDayName: dayNames[day],
      isOpenDay,
      isWednesday,
      isWedEveningBlocked: isWedBlocked,
      dailyLimit: BB_SPARRING_CONFIG.DAILY_LIMIT,
      used,
      remaining,
      canChallenge,
      reason
    };
  }

  // ==========================================================================
  // v117-Step1: 완만·지속형 4축 통합 성장 엔진
  // ==========================================================================
  const FOCUS_CAMP_STATS_V117 = {
    STRIKE:   ["STR", "SPD", "POW"],
    WRESTLE:  ["WR", "CRD"],
    BJJ:      ["BJJ", "MNT"],
    PHYSICAL: ["CRD", "POW", "CHN"],
    MENTAL:   ["MNT", "CHN"]
  };

  const MILESTONE_RULES_V117 = [
    { id: "SIG_20",    key: "sigHits",     target: 20,  label: "유효타 20회 달성" },
    { id: "SIG_50",    key: "sigHits",     target: 50,  label: "유효타 50회 달성" },
    { id: "SIG_100",   key: "sigHits",     target: 100, label: "유효타 100회 달성" },
    { id: "TD_15",     key: "tdLanded",    target: 15,  label: "테이크다운 15회 성공" },
    { id: "TD_40",     key: "tdLanded",    target: 40,  label: "테이크다운 40회 성공" },
    { id: "SUBDEF_15", key: "subDefended", target: 15,  label: "서브미션 방어 15회" },
    { id: "SUBDEF_40", key: "subDefended", target: 40,  label: "서브미션 방어 40회" }
  ];

  const TIER_ORDER_V117 = { STREET: 0, LOCAL: 1, UNDERCARD: 2, MAINCARD: 3, TITLE: 4, BLACK: 5 };
  const CORE_STAT_KEYS_V117 = ["STR", "SPD", "CRD", "BJJ", "WR", "POW", "CHN", "MNT"];
  const DAILY_BB_SPARRING_DECAY = [1.00, 0.65, 0.40];

  function getSparringCapV117(pa) {
    const p = Number(pa) || 99;
    if (p < 78) return Math.max(p - 3, Math.floor(p * 0.92));
    return Math.min(p - 6, 86);
  }

  function getCasualCapV117(pa) {
    const p = Number(pa) || 99;
    return Math.min(Math.max(40, p - 14), 68);
  }

  function getAgeGrowthMultV117(age, statKey) {
    const a = Number(age) || 26;
    if (a <= 25) return 1.12;
    if (a <= 33) return 1.00;
    const isVeteran = (statKey === "WR" || statKey === "BJJ" || statKey === "MNT");
    return isVeteran ? 1.22 : 0.50;
  }

  function getTierTempoMultV117(fighter, mode) {
    const tier = String((fighter && (fighter.gradeCode || fighter.grade || fighter.tier)) || "UNDERCARD").toUpperCase();
    if (tier === "STREET" || tier === "LOCAL") return 1.20;
    if (tier === "TITLE" || tier === "BLACK" || tier === "LEGEND") {
      if (mode === "BB_LIVE") return 1.28;
      return 0.78;
    }
    // UNDERCARD / MAINCARD
    const pa = Number((fighter && fighter.pa) || 75);
    if (pa >= 85) {
      return (Number(fighter && fighter.training) || 0) < 40 ? 0.90 : 1.12;
    }
    return 1.00;
  }

  function getPersonalityGrowthMultV117(personality, statKey, isWin, isFinish, perf) {
    const p = String(personality || "COLD_BLOOD");
    let m = 1.00;
    if (p === "COLD_BLOOD" && statKey === "MNT") m *= 1.15;
    if (p === "PASSIONATE" && !isWin && (statKey === "CHN" || statKey === "MNT")) m *= 1.18;
    if (p === "SHOWMAN" && isFinish && (statKey === "STR" || statKey === "SPD")) m *= 1.15;
    if (p === "TRASH_TALKER" && isWin && (statKey === "MNT" || statKey === "STR")) m *= 1.12;
    if (p === "RESPECTFUL" && (statKey === "CRD" || statKey === "BJJ")) m *= 1.12;
    if (p === "DIRTY_VETERAN") {
      if (statKey === "WR" || statKey === "MNT") m *= 1.14;
      if (perf && perf.foulsCommitted > 0 && statKey === "MNT") m *= 1.06;
    }
    return m;
  }

  function applyUnifiedMatchGrowth(fighter, mode, isWin, perf, opts = {}) {
    const normMode = String(mode || "BB_SPARRING").toUpperCase();
    if (!fighter || typeof fighter !== "object") {
      return { mode: normMode, expGain: 0, trainingGain: 0, coreDeltas: {}, extDeltas: {}, appliedInt: {}, cappedStats: [], milestonesUnlocked: [], limitReached: false, isWin: Boolean(isWin) };
    }
    const gachaEngine = opts.gachaEngine || root.MMAGachaEngine || null;
    if (gachaEngine && typeof gachaEngine.ensureFighterV117Fields === "function") {
      gachaEngine.ensureFighterV117Fields(fighter);
    } else {
      if (!fighter.stats || typeof fighter.stats !== "object") fighter.stats = {};
      if (typeof fighter.stats.MNT !== "number") fighter.stats.MNT = Number(fighter.mental) || 55;
      if (!fighter.statProgress || typeof fighter.statProgress !== "object") fighter.statProgress = {};
      if (!fighter.milestones || typeof fighter.milestones !== "object") {
        fighter.milestones = { sigHits: 0, tdLanded: 0, subDefended: 0, cleanWins: 0, unlocked: [] };
      }
      if (typeof fighter.casualGrowthUsedToday !== "number") fighter.casualGrowthUsedToday = 0;
      if (typeof fighter.casualGrowthDateKey !== "string") fighter.casualGrowthDateKey = "";
    }

    const dateKey = opts.dateKey || getKstDateKey();
    if (normMode === "CASUAL_SPARRING") {
      if (fighter.casualGrowthDateKey !== dateKey) {
        fighter.casualGrowthDateKey = dateKey;
        fighter.casualGrowthUsedToday = 0;
      }
      if (fighter.casualGrowthUsedToday >= 1) {
        return {
          mode: normMode, expGain: 0, trainingGain: 0,
          coreDeltas: {}, extDeltas: {}, appliedInt: {},
          cappedStats: [], milestonesUnlocked: [],
          limitReached: true, isWin: Boolean(isWin),
          message: "오늘 평소 스파링 성장 횟수(1/1)를 이미 사용했습니다."
        };
      }
      fighter.casualGrowthUsedToday += 1;
    }

    const p = perf || {};
    const sigLanded = Math.max(0, Number(p.sigLanded || p.strikesLanded) || 0);
    const tdLanded = Math.max(0, Number(p.tdLanded || p.takedownsLanded) || 0);
    const tdDefended = Math.max(0, Number(p.tdDefended) || 0);
    const subDefended = Math.max(0, Number(p.subDefended) || 0);
    const visionSaves = Math.max(0, Number(p.visionSaves) || 0);
    const visionCounters = Math.max(0, Number(p.visionCounters) || 0);
    const unorthodoxUsed = Math.max(0, Number(p.unorthodoxUsed) || 0);
    const subAttempts = Math.max(0, Number(p.subAttempts) || 0);
    const isFinish = Boolean(p.isFinish);
    const foulsCommitted = Math.max(0, Number(p.foulsCommitted) || 0);
    const pa = Number(fighter.pa) || 99;
    const age = Number(fighter.age) || 26;

    // Mode weight, cap, and context multiplier
    let modeWeight = 1.00;
    let statCap = pa;
    let contextMult = 1.00;
    if (normMode === "BB_LIVE") {
      modeWeight = 1.00;
      statCap = pa;
      if (opts.isTitle || opts.isRival) contextMult *= 1.30;
    } else if (normMode === "BB_SPARRING") {
      modeWeight = 0.26;
      statCap = getSparringCapV117(pa);
      const fightIdx = Math.max(0, Math.min(2, Number(opts.fightIndexToday ?? opts.usedToday ?? 0)));
      contextMult *= (DAILY_BB_SPARRING_DECAY[fightIdx] ?? 0.40);
    } else if (normMode === "CASUAL_SPARRING") {
      modeWeight = 0.10;
      statCap = getCasualCapV117(pa);
      const myTier = TIER_ORDER_V117[String(fighter.gradeCode || fighter.grade || "UNDERCARD").toUpperCase()] ?? 2;
      const aiTier = typeof opts.aiTier === "number"
        ? opts.aiTier
        : (TIER_ORDER_V117[String(opts.aiTier || fighter.gradeCode || "UNDERCARD").toUpperCase()] ?? myTier);
      const diff = (typeof opts.aiTierDiff === "number") ? opts.aiTierDiff : (aiTier - myTier);
      if (diff >= 1) contextMult *= 1.10;
      else if (diff === 0) contextMult *= 1.00;
      else if (diff === -1) contextMult *= 0.70;
      else contextMult *= 0.05;
    }

    const tierTempo = getTierTempoMultV117(fighter, normMode);
    const campStats = FOCUS_CAMP_STATS_V117[fighter.focusCamp] || [];
    const baseResultMult = isWin ? 1.00 : (normMode === "BB_SPARRING" ? 0.55 : 0.60);

    const coreDeltas = {};
    const appliedInt = {};
    const extDeltas = {};
    const cappedStats = [];

    const coreRaw = [
      ["STR", 0.11 + Math.min(0.08, sigLanded * 0.0025)],
      ["SPD", 0.08 + Math.min(0.06, visionCounters * 0.015)],
      ["CRD", 0.09 + (isFinish ? 0.03 : 0.04)],
      ["WR",  0.07 + Math.min(0.08, (tdLanded + tdDefended) * 0.018)],
      ["BJJ", 0.06 + Math.min(0.07, (subAttempts + subDefended) * 0.020)],
      ["POW", 0.07 + (isFinish ? 0.06 : 0)],
      ["CHN", isWin ? 0.05 : 0.09],
      ["MNT", isWin ? 0.07 : 0.10]
    ];

    if (!fighter.sparringAccum || typeof fighter.sparringAccum !== "object") fighter.sparringAccum = {};

    for (const [k, raw] of coreRaw) {
      const cur = Number((fighter.stats && fighter.stats[k]) || 50);
      if (cur >= statCap) {
        if (normMode === "BB_SPARRING") cappedStats.push({ stat: k, reason: "CAPPED_BY_SPARRING", cap: statCap, current: cur });
        else if (normMode === "CASUAL_SPARRING") cappedStats.push({ stat: k, reason: "CAPPED_BY_CASUAL", cap: statCap, current: cur });
        else cappedStats.push({ stat: k, reason: "CAPPED_BY_PA", cap: statCap, current: cur });
        continue;
      }
      let highDecay = 1.00;
      if (cur >= pa - 5) highDecay *= 0.45;
      if (cur >= 84) highDecay *= 0.40;

      let lossResilience = 1.00;
      if (!isWin && normMode === "BB_SPARRING" && (k === "CHN" || k === "MNT")) lossResilience = 1.35;

      const campMult = campStats.includes(k) ? 1.25 : 1.00;
      const ageMult = getAgeGrowthMultV117(age, k);
      const persMult = getPersonalityGrowthMultV117(fighter.personality, k, isWin, isFinish, p);

      const gain = Math.round(raw * modeWeight * contextMult * tierTempo * baseResultMult * lossResilience * campMult * ageMult * persMult * highDecay * 1000) / 1000;
      if (gain <= 0) continue;

      const prevProg = Number(fighter.statProgress[k]) || 0;
      let nextProg = prevProg + gain;
      coreDeltas[k] = Math.round(gain * 1000) / 1000;

      if (nextProg >= 1.0) {
        const whole = Math.floor(nextProg);
        const nextVal = Math.min(statCap, cur + whole);
        const deltaInt = nextVal - cur;
        fighter.stats[k] = nextVal;
        appliedInt[k] = deltaInt;
        nextProg = nextProg - whole;
        if (k === "MNT") {
          fighter.mental = nextVal;
          if (fighter.extStats && typeof fighter.extStats === "object") fighter.extStats.MENTAL = nextVal;
        }
        if (nextVal >= statCap && normMode === "BB_SPARRING") {
          cappedStats.push({ stat: k, reason: "CAPPED_BY_SPARRING", cap: statCap, current: nextVal });
        }
      }
      fighter.statProgress[k] = clamp(round2(nextProg), 0, 0.99);
      fighter.sparringAccum[k] = fighter.statProgress[k];
    }

    if (!fighter.extStats || typeof fighter.extStats !== "object") fighter.extStats = {};
    const extRaw = [
      ["TDD",        0.16 + Math.min(0.32, tdDefended * 0.14)],
      ["SUB_DEF",    0.14 + Math.min(0.28, (subDefended + subAttempts) * 0.08)],
      ["SUB_OFF",    0.12 + Math.min(0.26, subAttempts * 0.09)],
      ["PWR",        0.14 + (isFinish ? 0.16 : 0)],
      ["R_HAND",     0.10 + Math.min(0.16, sigLanded * 0.005)],
      ["L_HAND",     0.10 + Math.min(0.16, sigLanded * 0.005)],
      ["R_KICK",     0.08 + Math.min(0.14, sigLanded * 0.004)],
      ["L_KICK",     0.08 + Math.min(0.14, sigLanded * 0.004)],
      ["VISION",     0.16 + Math.min(0.32, (visionSaves + visionCounters) * 0.08)],
      ["UNORTHODOX", 0.08 + Math.min(0.28, unorthodoxUsed * 0.09)]
    ];
    for (const [k, raw] of extRaw) {
      const cur = Number(fighter.extStats[k] || 55);
      if (cur >= statCap) continue;
      let highDecay = 1.00;
      if (cur >= pa - 5) highDecay *= 0.45;
      if (cur >= 84) highDecay *= 0.40;
      const lossResilience = (!isWin && normMode === "BB_SPARRING" && (k === "TDD" || k === "SUB_DEF")) ? 1.35 : 1.00;
      const gain = Math.round(raw * modeWeight * contextMult * tierTempo * baseResultMult * lossResilience * highDecay * 100) / 100;
      if (gain <= 0) continue;
      const next = Math.min(statCap, round2(cur + gain));
      const applied = round2(next - cur);
      if (applied > 0) {
        fighter.extStats[k] = next;
        extDeltas[k] = applied;
      }
    }

    // Exp / training gain
    let expGain = 0;
    let trainingGain = 0;
    if (normMode === "BB_LIVE") {
      expGain = (isWin ? 42 : 26) + (isFinish ? 14 : 0);
      trainingGain = isWin ? 5 : 3;
    } else if (normMode === "BB_SPARRING") {
      expGain = (isWin ? BB_SPARRING_CONFIG.EXP_WIN : BB_SPARRING_CONFIG.EXP_LOSS)
        + (isFinish ? 10 : 0) + Math.min(8, Math.floor(sigLanded / 10))
        + Math.min(4, tdLanded + tdDefended) + Math.min(4, visionSaves + visionCounters);
      trainingGain = isWin ? 3 : 2;
    } else {
      expGain = isWin ? 8 : 5;
      trainingGain = isWin ? 2 : 1;
    }
    fighter.training = Math.min(100, (Number(fighter.training) || 0) + trainingGain);
    fighter.sparringExp = (Number(fighter.sparringExp) || 0) + expGain;
    if (normMode === "BB_SPARRING") {
      fighter.sparringFights = (Number(fighter.sparringFights) || 0) + 1;
      if (isWin) fighter.sparringWins = (Number(fighter.sparringWins) || 0) + 1;
    }

    // Milestones accumulation & auto-unlock
    fighter.milestones.sigHits += sigLanded;
    fighter.milestones.tdLanded += tdLanded;
    fighter.milestones.subDefended += subDefended;
    if (isWin && foulsCommitted === 0) fighter.milestones.cleanWins += 1;
    const newlyUnlocked = [];
    for (const rule of MILESTONE_RULES_V117) {
      if (!fighter.milestones.unlocked.includes(rule.id) && fighter.milestones[rule.key] >= rule.target) {
        fighter.milestones.unlocked.push(rule.id);
        newlyUnlocked.push(rule);
      }
    }

    return {
      mode: normMode,
      expGain,
      trainingGain,
      totalExp: fighter.sparringExp,
      coreDeltas,
      extDeltas,
      appliedInt,
      cappedStats,
      sparringCap: normMode === "BB_SPARRING" ? statCap : null,
      milestonesUnlocked: newlyUnlocked,
      limitReached: false,
      isWin: Boolean(isWin)
    };
  }

  function computeBbSparringGrowth(fighter, isWin, perf, opts) {
    return applyUnifiedMatchGrowth(fighter, "BB_SPARRING", isWin, perf, opts || {});
  }

  return {
    applyUpsetDefeatPenaltyV178, applyUnifiedMatchGrowth,
    FORCED_SPARRING_COST_V177, checkAndConsumeDailySparLimitV177, refundDailySparLimitV221, canUseForcedSparringV177, consumeForcedSparringV177,
    PVP_CONFIG, GYMS, GYM_MOVE_COSTS_V140, GYM_ROOMS_V140, SPONSORS_V143, TIER_FALLBACK_SPONSOR_V147, getSponsorDefV143, getFallbackSponsorByTierV147, getAvailableSponsorsForTierV147, accountHasChampionBeltV143, enforceGlobalSponsorEligibilityV143, enforceGymTierSponsorCompatibilityV147, applySponsorPenaltyV143, getFighterOwnedMovesV142, getGymRoomUsageV140, useGymFacilityRoomV140, createLeagueState, ensureFighterPvpFields,
    ensureFighterModeRecords: ensureFighterModeRecordsPvp,
    resolveMatchModeKey, ensureAccountPvpFields,
    calculateEloDelta, computeWeightClassRankings, computeGymRankings,
    issueGrudgeToken, declareGrudgeChallenge, respondGrudgeChallenge,
    METHOD_WEIGHTS_V157, AI_ROOKIE_MATCH_WEIGHT_V157, computeStreakBonusV170, classifyFinishMethodV157, computeTitlePriorityMetrics, rankTitleContenders, getFighterUnavailableReason,
    findHealthyReplacementInWeightClass, resolveAutoReplacementForUser,
    BB_SPARRING_CONFIG, CASUAL_SPARRING_CONFIG, FOCUS_CAMP_STATS_V117, getSparringCapV117, getCasualCapV117, applyUnifiedMatchGrowth, getKstDateKey, getKstDayOfWeek, getBbSparringStatus, getCasualSparringStatus, isWednesdayEveningBlockedKstV156, computeBoutInjuryChanceV156, rollBoutInjuryV156, computeBbSparringGrowth,
    validateAndNormalizeRegistrations, buildAiRookieFighter, buildBbLiveMatchups,
    buildWeeklyMatchups, runFightNight, runSundaySettlement, wakeFromDormancy, getKstSeasonSchedule
  };
});
