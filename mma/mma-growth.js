// mma/mma-growth.js — v179 성장·업셋 재미 요소 4종 모듈
// 1. 전담 카운터 특화 (styleMastery)
// 2. 기술 조합 시너지 콤보 (moveMastery 연동)
// 3. 라이벌전 각성 버프 (리벤지 보정)
// 4. 피크 폼 / 반등 투지 컨디션 파동
(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.MMAGrowthV179 = api;
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this), function () {
  "use strict";

  const STYLE_LABELS = {
    BOXING: "복서",
    MUAY_THAI: "무에타이",
    KICKBOXING: "킥복서",
    WRESTLER: "레슬러",
    BJJ: "주짓수",
    BRAWLER: "브롤러",
    OUTFIGHTER: "아웃파이터",
    ALLROUNDER: "올라운더"
  };

  function normalizeStyleKey(raw) {
    const s = String(raw || "").trim().toUpperCase();
    if (!s) return "ALLROUNDER";
    if (/WRESTL|레슬|그래플|GRAPP|SAMBO|삼보|JUDO|유도/.test(s)) return "WRESTLER";
    if (/BJJ|주짓수|SUB|서브/.test(s)) return "BJJ";
    if (/MUAY|무에타이|클린치|CLINCH/.test(s)) return "MUAY_THAI";
    if (/KICK|킥복|카프|CALF/.test(s)) return "KICKBOXING";
    if (/BOX|복싱|복서|펀치|PUNCH/.test(s)) return "BOXING";
    if (/BRAWL|브롤|난타|TANK|탱크/.test(s)) return "BRAWLER";
    if (/OUT|아웃|카운터|COUNTER|SNIPER/.test(s)) return "OUTFIGHTER";
    return "ALLROUNDER";
  }

  function recordStyleMastery(fighter, oppFighter, mode) {
    if (!fighter || !oppFighter) return { ok: false };
    const key = normalizeStyleKey(oppFighter.style || oppFighter.archetypeName || oppFighter.archetype);
    if (!fighter.styleMastery || typeof fighter.styleMastery !== "object") fighter.styleMastery = {};
    const m = String(mode || "").toUpperCase();
    const gain = (m === "BB_LIVE" || m === "BB_SPARRING") ? 4 : 2;
    const before = Math.max(0, Number(fighter.styleMastery[key]) || 0);
    const after = Math.min(100, before + gain);
    fighter.styleMastery[key] = after;
    return { ok: true, styleKey: key, label: STYLE_LABELS[key] || key, gain, before, after };
  }

  function getStyleCounterBonus(fighter, oppFighter) {
    if (!fighter || !oppFighter || !fighter.styleMastery) {
      return { styleKey: "", level: 0, mastery: 0, bonus: 0, active: false, badgeText: "" };
    }
    const key = normalizeStyleKey(oppFighter.style || oppFighter.archetypeName || oppFighter.archetype);
    const mastery = Math.max(0, Number(fighter.styleMastery[key]) || 0);
    let level = 0;
    let bonus = 0;
    if (mastery >= 90) { level = 3; bonus = 0.06; }
    else if (mastery >= 50) { level = 2; bonus = 0.04; }
    else if (mastery >= 20) { level = 1; bonus = 0.02; }
    const label = STYLE_LABELS[key] || key;
    return {
      styleKey: key,
      label,
      level,
      mastery,
      bonus,
      active: level > 0,
      badgeText: level > 0 ? `${label} 카운터 Lv.${level}` : ""
    };
  }

  function getTopStyleMasteryBadge(fighter) {
    if (!fighter || !fighter.styleMastery) return null;
    let best = null;
    for (const [k, v] of Object.entries(fighter.styleMastery)) {
      const val = Number(v) || 0;
      if (!best || val > best.mastery) {
        let level = 0;
        if (val >= 90) level = 3;
        else if (val >= 50) level = 2;
        else if (val >= 20) level = 1;
        best = { styleKey: k, label: STYLE_LABELS[k] || k, mastery: val, level, badgeText: level > 0 ? `${STYLE_LABELS[k] || k} 카운터 Lv.${level}` : "" };
      }
    }
    return (best && best.level > 0) ? best : null;
  }

  const SYNERGY_COMBOS_V179 = [
    { id: "BODY_HEAD_LEVEL", name: "바디-헤드 레벨 체인지", tags: ["BODY", "HEAD"], minLv: 3, bonus: 0.03, line: "바디 샷으로 가드를 내린 뒤 안면 강타 콤보를 꽂습니다!" },
    { id: "LEG_KICK_DOUBLE_LEG", name: "레그킥 → 더블렉", tags: ["KICK", "TD"], minLv: 3, bonus: 0.035, line: "레그킥으로 스텝을 묶은 직후 타이밍 더블렉을 연결합니다!" },
    { id: "FEINT_OVERHAND", name: "페인트 → 오버핸드", tags: ["FEINT", "PUNCH"], minLv: 3, bonus: 0.03, line: "날카로운 페인트에 속인 틈으로 오버핸드가 폭발합니다!" },
    { id: "CAGE_UNDERHOOK_KNEE", name: "케이지 언더훅 → 니킥", tags: ["CLINCH", "KNEE"], minLv: 3, bonus: 0.035, line: "케이지 압박 언더훅을 확보한 뒤 복부 니킥을 꽂습니다!" },
    { id: "GUARD_SUB_TRAP", name: "가드 리커버리 → 서브미션 트랩", tags: ["GUARD", "SUB"], minLv: 3, bonus: 0.04, line: "하위 가드에서 골반을 빼며 기습 서브미션 트랩을 잠급니다!" },
    { id: "JAB_CROSS_KICK", name: "잽-크로스 → 카운터 킥", tags: ["JAB", "KICK"], minLv: 3, bonus: 0.03, line: "원투 콤비네이션 직후 빈 공간을 파고드는 카운터 킥이 적중합니다!" },
    { id: "CALF_KICK_HOOK", name: "카프킥 → 체크 훅", tags: ["CALF", "HOOK"], minLv: 3, bonus: 0.035, line: "카프킥으로 밸런스를 무너뜨리고 체크 훅으로 마무리합니다!" },
    { id: "SPRAWL_DIRTY_BOX", name: "스프롤 → 더티 복싱", tags: ["SPRAWL", "BOX"], minLv: 3, bonus: 0.035, line: "테이크다운을 완벽히 스프롤한 뒤 근거리 더티 복싱을 몰아칩니다!" }
  ];

  function _getMoveMasteryMap(fighter) {
    if (!fighter) return {};
    if (fighter.moveMastery && typeof fighter.moveMastery === "object") return fighter.moveMastery;
    return {};
  }

  function _tagLevel(masteryMap, tag) {
    const t = String(tag || "").toUpperCase();
    let best = 0;
    for (const [k, v] of Object.entries(masteryMap)) {
      const lv = (v && typeof v === "object") ? (Number(v.level || v.lv) || 0) : (Number(v) || 0);
      if (String(k).toUpperCase().includes(t) && lv > best) best = lv;
    }
    return best;
  }

  function getUnlockedSynergyCombos(fighter) {
    const mm = _getMoveMasteryMap(fighter);
    const unlocked = [];
    const upcoming = [];
    for (const c of SYNERGY_COMBOS_V179) {
      const lvs = c.tags.map(t => _tagLevel(mm, t));
      const metCount = lvs.filter(lv => lv >= c.minLv).length;
      if (metCount === c.tags.length) {
        unlocked.push(Object.assign({}, c, { levels: lvs }));
      } else if (metCount >= 1 || lvs.some(lv => lv >= c.minLv - 1)) {
        upcoming.push(Object.assign({}, c, { levels: lvs, progress: `${metCount}/${c.tags.length}` }));
      }
    }
    return { unlocked, upcoming };
  }

  function getSynergyCombatBonus(fighter) {
    const { unlocked } = getUnlockedSynergyCombos(fighter);
    if (!unlocked.length) return { bonus: 0, active: false, combos: [], line: "" };
    const bonus = Math.min(0.05, Number((0.02 + unlocked.length * 0.01).toFixed(3)));
    return { bonus, active: true, combos: unlocked, line: unlocked[0].line };
  }

  function recordRivalryOutcome(fighter, oppKey, isWin) {
    if (!fighter || !oppKey) return { ok: false, streakLosses: 0 };
    const key = String(oppKey).trim().toLowerCase();
    if (!fighter.rivalryLosses || typeof fighter.rivalryLosses !== "object") fighter.rivalryLosses = {};
    if (isWin) {
      fighter.rivalryLosses[key] = 0;
      return { ok: true, key, streakLosses: 0, cleared: true };
    }
    const next = (Number(fighter.rivalryLosses[key]) || 0) + 1;
    fighter.rivalryLosses[key] = next;
    return { ok: true, key, streakLosses: next, cleared: false };
  }

  function getRevengeBuff(fighter, oppKey) {
    if (!fighter || !oppKey || !fighter.rivalryLosses) {
      return { active: false, streakLosses: 0, mntBonus: 0, focusBonus: 0, badgeText: "" };
    }
    const key = String(oppKey).trim().toLowerCase();
    const losses = Math.max(0, Number(fighter.rivalryLosses[key]) || 0);
    if (losses >= 2) {
      return { active: true, streakLosses: losses, mntBonus: 3, focusBonus: 0.03, badgeText: `리벤지 각성 (${losses}연패)` };
    }
    return { active: false, streakLosses: losses, mntBonus: 0, focusBonus: 0, badgeText: "" };
  }

  function grantReboundBoost(fighter, currentWeekNumber) {
    if (!fighter) return null;
    const wk = Math.max(1, Number(currentWeekNumber) || 1);
    fighter.reboundBoostUntilWeek = wk + 1;
    return fighter.reboundBoostUntilWeek;
  }

  function getFormWaveStatus(fighter, currentWeekNumber) {
    const streak = Number((fighter && fighter.winStreak) || 0);
    const curWk = Math.max(1, Number(currentWeekNumber) || 1);
    const reboundUntil = Number((fighter && fighter.reboundBoostUntilWeek) || 0);
    const peakForm = streak >= 3;
    const reboundActive = reboundUntil >= curWk && reboundUntil > 0;
    const badges = [];
    if (peakForm) badges.push("피크 폼");
    if (reboundActive) badges.push("반등 투지 (+25%)");
    return {
      peakForm,
      peakBonus: peakForm ? 0.02 : 0,
      reboundActive,
      reboundBoostUntilWeek: reboundUntil,
      trainMultBonus: reboundActive ? 0.25 : 0,
      badges
    };
  }

  function computeGrowthCombatModsV179(actor, target, opts) {
    opts = opts || {};
    const counter = getStyleCounterBonus(actor, target);
    const synergy = getSynergyCombatBonus(actor);
    const oppKey = (target && (target.id || target.name)) || "";
    const revenge = getRevengeBuff(actor, oppKey);
    const wave = getFormWaveStatus(actor, opts.currentWeekNumber || 1);
    const rawAtk = synergy.bonus + revenge.focusBonus + wave.peakBonus;
    const rawDef = counter.bonus + (revenge.active ? 0.015 : 0);
    return {
      atkBonus: Math.min(0.12, Number(rawAtk.toFixed(3))),
      defBonus: Math.min(0.10, Number(rawDef.toFixed(3))),
      mntBonus: Math.min(3, revenge.mntBonus),
      counter,
      synergy,
      revenge,
      wave
    };
  }

  return {
    STYLE_LABELS,
    SYNERGY_COMBOS_V179,
    normalizeStyleKey,
    recordStyleMastery,
    getStyleCounterBonus,
    getTopStyleMasteryBadge,
    getUnlockedSynergyCombos,
    getSynergyCombatBonus,
    recordRivalryOutcome,
    getRevengeBuff,
    grantReboundBoost,
    getFormWaveStatus,
    computeGrowthCombatModsV179
  };
});
