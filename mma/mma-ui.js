/**
 * ============================================================================
 * MMA MANAGER v95 - ISOLATED UI CONTROLLER (mma/mma-ui.js)
 * ============================================================================
 * - 명칭 전면 통일: MMA MANAGER
 * - PIN 로그인 기반 영구 DB 저장/보호 (비로그인 시 조회·미리보기 안내)
 * - 16개국 국적 배지 + 에이징(18~45세) + 노쇠화(35세+) + 조기 은퇴(1% 전승) + 은퇴식/HOF(+5장/7일)
 * - FM 매니저 감성 2D 옥타곤 라이브 뷰어 + 수요일 20:00 KST 15분 결정론적 자동 진행/중계 동기화
 * - 타이틀전 플레이스홀더 카드("추후 오픈 (미정 · 다음 주 수요일 예정)")
 * - 체급군 호환 랜덤 매칭(타 PIN 소유자 풀, 부족 시 "AI 스파링" 자동 생성)
 * ============================================================================
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MMAGymUI = factory(root);
  }
})(typeof self !== "undefined" ? self : this, function (root) {
  "use strict";

  const LOCAL_STORE_KEY = "bnbc_mma_v95_store";
  const STAT_KEYS = ["STR", "SPD", "CRD", "BJJ", "WR", "POW", "CHN"];
  const STAT_NAMES = { STR: "타격", SPD: "스피드", CRD: "체력", BJJ: "주짓수", WR: "레슬링", POW: "파워", CHN: "턱" };
  const TIER_LABEL = { ROOKIE: "루키", CONTENDER: "컨텐더", RANKER: "랭커", WORLD: "월드클래스" };
  const MOVE_CAT_LABEL = {
    ALL: "전체(150)", PUNCH: "펀치(24)", ELBOW_KNEE: "엘보우/니킥(16)", KICK: "킥(28)",
    CLINCH_TD: "클린치/TD(24)", GROUND_STRIKE: "그라운드 타격(8)", GROUND_TRANSITION: "그라운드 전환(20)", SUBMISSION: "서브미션(30)"
  };
  const POTENTIAL_BADGE = {
    BLACK_POTENTIAL:  { text: "잠재력: 블랙급 ★★★", cls: "black" },
    AWAKENED_BLACK:   { text: "블랙 개화 완료 ★",   cls: "black" },
    LOST_POTENTIAL:   { text: "잠재력 소실",          cls: "heavy" },
    FALLEN_UNDERCARD: { text: "추락: 언더카드급",     cls: "red" },
    FALLEN_LOCAL:     { text: "추락: 로컬급",         cls: "red" }
  };

  let containerEl = null;
  let bridge = null;
  let store = null;
  let activeSubTab = "roster";
  let gachaBannerWeight = "LIGHT";
  let skillLabFighterId = null;
  let skillLabCategory = "ALL";
  let skillLabSearch = "";
  let retiringPreviewFighterId = null;
  let retiringTargetFighterId = null;
  let playbackTimer = null;
  let playbackLogs = [];
  let playbackIdx = 0;
  let renderedLogCount = -1;
  let lastSpoilerRevealed = false;
  let viewerRaf = null;
  let viewerTimer = null;
  let viewerState = {
    mode: "LIVE",     // "LIVE" | "REPLAY"
    speed: 1,         // 1 | 5 | 15
    paused: false,
    elapsedSec: 0,    // 0 ~ 900 (15분)
    durationSec: 900,
    lastTickMs: 0,
    match: null,
    timeline: []
  };
  let eventsBound = false;
  let soundEnabled = false;
  let lastBellKey = "";
  let bellBannerText = "";
  let bellBannerUntilMs = 0;

  // === v98: Owner-namespaced localStorage keys ===
  function getOwnerKeyV98() {
    const u = bridge && typeof bridge.getCurrentUser === "function" ? bridge.getCurrentUser() : null;
    const raw = (u && (u.nickname || u.userId)) || (store && store.currentUserId) || "local_guest";
    return String(raw).trim().toLowerCase().replace(/[^a-z0-9가-힣_-]/g, "_") || "local_guest";
  }
  function getPullStorageKeyV98(ownerKey) { return `bnbc_mma_v98_pulls_${ownerKey || getOwnerKeyV98()}`; }
  function getActiveMatchKeyV98(ownerKey) { return `bnbc_mma_v98_active_${ownerKey || getOwnerKeyV98()}`; }
  function getHistoryStorageKeyV98(ownerKey) { return `bnbc_mma_v98_history_${ownerKey || getOwnerKeyV98()}`; }

  // === v98: Real KST calendar anchor (2026-12-28(월) 00:00 KST = 시즌 1 · 1주차) ===
  function getKstScheduleV98(nowMs = Date.now()) {
    const { pvp } = getEngines();
    if (pvp && typeof pvp.getKstSeasonSchedule === "function") return pvp.getKstSeasonSchedule(nowMs);
    const KST_OFFSET = 9 * 60 * 60 * 1000;
    const weekMs = 7 * 24 * 60 * 60 * 1000;
    const anchorMs = Date.UTC(2026, 11, 28, 0, 0, 0) - KST_OFFSET;
    const weekIndex = nowMs < anchorMs ? 0 : Math.floor((nowMs - anchorMs) / weekMs);
    const weekNumber = weekIndex + 1;
    const isNumbered = weekNumber % 2 === 0;
    const weekStartMs = anchorMs + weekIndex * weekMs;
    const weekEndMs = weekStartMs + weekMs;
    const wedStartMs = weekStartMs + 2 * 86400000 + 20 * 3600000;
    const wedEndMs = wedStartMs + 15 * 60 * 1000;
    const kst = new Date(nowMs + KST_OFFSET);
    const isWednesdayKst = kst.getUTCDay() === 3;
    const nextWedStartMs = nowMs < wedEndMs ? wedStartMs : (wedStartMs + weekMs);
    const nextNumberedWeek = isNumbered ? weekNumber + 2 : weekNumber + 1;
    const nextNumberedStartMs = anchorMs + (nextNumberedWeek - 1) * weekMs + 2 * 86400000 + 20 * 3600000;
    return {
      season: 1, weekNumber, weekKey: `S1W${String(weekNumber).padStart(2, "0")}`,
      isNumbered, hasTitleBout: isNumbered,
      eventType: isNumbered ? "NUMBERED_TITLE" : "FIGHT_NIGHT",
      eventTitle: isNumbered ? "BB LIVE · 넘버링 (BB 타이틀전)" : "BB LIVE · 파이트 나이트",
      shortType: isNumbered ? "넘버링 (BB 타이틀전)" : "파이트 나이트",
      weekStartMs, weekEndMs, wedStartMs, wedEndMs,
      isWednesdayKst, isLiveNow: nowMs >= wedStartMs && nowMs < wedEndMs,
      nextWedStartMs, nextNumberedWeek, nextNumberedStartMs
    };
  }

  function formatCountdownV98(targetMs, nowMs = Date.now()) {
    const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
    const d = Math.floor(diffSec / 86400);
    const h = Math.floor((diffSec % 86400) / 3600);
    const m = Math.floor((diffSec % 3600) / 60);
    const s = diffSec % 60;
    return `${d}일 ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  // === v98: Weekly 20-pull persistent ledger (never resets on reload/tab/relogin) ===
  function syncWeeklyPullLedgerV98(acc, ownerKey) {
    if (!acc) return 0;
    const sched = getKstScheduleV98();
    const wk = sched.weekKey;
    const ok = ownerKey || getOwnerKeyV98();
    let storedUsed = 0;
    try {
      const raw = localStorage.getItem(getPullStorageKeyV98(ok));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.weekKey === wk && typeof parsed.weeklyPullUsed === "number" && !Number.isNaN(parsed.weeklyPullUsed)) {
          storedUsed = Math.max(0, Math.min(20, Math.floor(parsed.weeklyPullUsed)));
        }
      }
    } catch (e) {}
    const accSameWeek = acc.weeklyPullWeekKey === wk;
    const accUsed = accSameWeek && typeof acc.weeklyPullUsed === "number" && !Number.isNaN(acc.weeklyPullUsed)
      ? Math.max(0, Math.min(20, Math.floor(acc.weeklyPullUsed)))
      : 0;
    const finalUsed = Math.max(storedUsed, accUsed);
    acc.weeklyPullWeekKey = wk;
    acc.weeklyPullUsed = finalUsed;
    saveWeeklyPullLedgerV98(acc, ok);
    return finalUsed;
  }

  function saveWeeklyPullLedgerV98(acc, ownerKey) {
    if (!acc) return;
    const sched = getKstScheduleV98();
    const ok = ownerKey || getOwnerKeyV98();
    const used = Math.max(0, Math.min(20, Math.floor(Number(acc.weeklyPullUsed) || 0)));
    acc.weeklyPullWeekKey = sched.weekKey;
    acc.weeklyPullUsed = used;
    try {
      localStorage.setItem(getPullStorageKeyV98(ok), JSON.stringify({
        weekKey: sched.weekKey,
        owner: ok,
        weeklyPullUsed: used,
        updatedAtMs: Date.now()
      }));
    } catch (e) {}
  }

  // === v98: Match History persistence ===
  function loadMatchHistoryV98(ownerKey) {
    const ok = ownerKey || getOwnerKeyV98();
    try {
      const raw = localStorage.getItem(getHistoryStorageKeyV98(ok));
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      }
    } catch (e) {}
    return [];
  }

  function saveMatchToHistoryV98(match, ownerKey) {
    if (!match || !match.result || !match.sideA || !match.sideB) return;
    const ok = ownerKey || getOwnerKeyV98();
    const list = loadMatchHistoryV98(ok);
    const id = match.matchId || `M_${match.seed || Date.now()}`;
    if (list.some(x => x.matchId === id)) return;
    const mySide = match.sideA.userId === (store && store.currentUserId) ? "A" : (match.sideB.userId === (store && store.currentUserId) ? "B" : "A");
    const winSide = match.result.winner || "DRAW";
    const outcome = winSide === "DRAW" ? "DRAW" : (winSide === mySide ? "WIN" : "LOSS");
    const entry = {
      matchId: id,
      mode: match.mode || (match.isAiSparring ? "sparring" : (match.isTitle ? "numbered_title" : "fight_night")),
      seed: match.seed || hashStrV96(`${id}|${match.sideA.fighter.name}|${match.sideB.fighter.name}`),
      playedAtMs: match.startedAtMs || Date.now(),
      weightClass: match.weightClass || "LIGHT",
      totalRounds: match.totalRounds || 3,
      isTitle: Boolean(match.isTitle),
      outcome,
      winner: winSide,
      winnerName: match.result.winnerName || (winSide === "DRAW" ? "무승부" : (winSide === "A" ? match.sideA.fighter.name : match.sideB.fighter.name)),
      method: match.result.method || "DEC",
      finishRound: match.result.finishRound || match.totalRounds || 3,
      finishMove: match.result.finishMove || "",
      score: match.result.score || "",
      redFighterSnapshot: JSON.parse(JSON.stringify(match.sideA.fighter)),
      blueFighterSnapshot: JSON.parse(JSON.stringify(match.sideB.fighter)),
      redGymName: match.sideA.gymName || "레드 코너",
      blueGymName: match.sideB.gymName || "블루 코너",
      redUserId: match.sideA.userId || "A",
      blueUserId: match.sideB.userId || "B",
      resultSnapshot: JSON.parse(JSON.stringify(match.result))
    };
    list.unshift(entry);
    while (list.length > 40) list.pop();
    try { localStorage.setItem(getHistoryStorageKeyV98(ok), JSON.stringify(list)); } catch (e) {}
    if (store && store.accounts && store.accounts[store.currentUserId]) {
      store.accounts[store.currentUserId].matchHistory = list;
    }
  }

  // === v98: Active Match Persistence (refresh-safe real-time resume) ===
  function saveActiveMatchStateV98(match, opts = {}) {
    if (!match || !match.sideA || !match.sideB) return;
    const ok = getOwnerKeyV98();
    const payload = {
      matchId: match.matchId || `ACT_${match.seed || Date.now()}`,
      mode: match.mode || (match.isAiSparring ? "sparring" : (match.isTitle ? "numbered_title" : "fight_night")),
      seed: match.seed || hashStrV96(`${match.sideA.fighter.name}|${match.sideB.fighter.name}|${match.startedAtMs || 0}`),
      startedAtMs: Number(match.startedAtMs) || Date.now(),
      durationSec: Number(viewerState.durationSec) || 900,
      weightClass: match.weightClass || "LIGHT",
      totalRounds: match.totalRounds || 3,
      isTitle: Boolean(match.isTitle),
      isAiSparring: Boolean(match.isAiSparring),
      isOfficial: Boolean(match.isOfficial),
      redUserId: match.sideA.userId || "A",
      blueUserId: match.sideB.userId || "B",
      redGymName: match.sideA.gymName || "레드 코너",
      blueGymName: match.sideB.gymName || "블루 코너",
      redFighterSnapshot: JSON.parse(JSON.stringify(match.sideA.fighter)),
      blueFighterSnapshot: JSON.parse(JSON.stringify(match.sideB.fighter)),
      resultSnapshot: match.result ? JSON.parse(JSON.stringify(match.result)) : null,
      isCompleted: Boolean(opts.isCompleted),
      lastSpeed: Number(opts.lastSpeed || viewerState.speed) || 1
    };
    try { localStorage.setItem(getActiveMatchKeyV98(ok), JSON.stringify(payload)); } catch (e) {}
  }

  function loadActiveMatchStateV98() {
    const ok = getOwnerKeyV98();
    try {
      const raw = localStorage.getItem(getActiveMatchKeyV98(ok));
      if (!raw) return null;
      const p = JSON.parse(raw);
      if (!p || !p.redFighterSnapshot || !p.blueFighterSnapshot || !p.startedAtMs) return null;
      return p;
    } catch (e) { return null; }
  }

  function hydrateMatchFromSnapshotV98(snap) {
    return {
      matchId: snap.matchId,
      mode: snap.mode || "sparring",
      seed: snap.seed,
      startedAtMs: snap.startedAtMs,
      weightClass: snap.weightClass || "LIGHT",
      totalRounds: snap.totalRounds || 3,
      isTitle: Boolean(snap.isTitle),
      isAiSparring: Boolean(snap.isAiSparring),
      isOfficial: Boolean(snap.isOfficial),
      sideA: { userId: snap.redUserId || "A", gymName: snap.redGymName || "레드 코너", fighter: snap.redFighterSnapshot },
      sideB: { userId: snap.blueUserId || "B", gymName: snap.blueGymName || "블루 코너", fighter: snap.blueFighterSnapshot },
      result: snap.resultSnapshot || null
    };
  }

  function resumeActiveMatchIfPresentV98() {
    const nowMs = Date.now();
    const sched = getKstScheduleV98(nowMs);
    const saved = loadActiveMatchStateV98();

    // If official BB LIVE is happening right now, prioritize deterministic live broadcast
    if (sched.isLiveNow) {
      if (!saved || !saved.isOfficial || saved.matchId !== `BBLIVE_${sched.weekKey}`) {
        launchOfficialBbLiveV98(sched);
        return true;
      }
    }

    if (saved) {
      const m = hydrateMatchFromSnapshotV98(saved);
      const speed = saved.isOfficial ? 1 : (Number(saved.lastSpeed) || 1);
      const dur = Number(saved.durationSec) || 900;
      const elapsed = saved.isCompleted ? dur : Math.min(dur, Math.max(0, ((nowMs - saved.startedAtMs) / 1000) * speed));
      viewerState.match = m;
      viewerState.timeline = buildViewerTimeline(m);
      viewerState.durationSec = dur;
      viewerState.mode = saved.isOfficial ? "LIVE" : "REPLAY";
      viewerState.speed = speed;
      viewerState.paused = false;
      viewerState.elapsedSec = elapsed;
      viewerState.revealed = elapsed >= dur - 0.05;
      lastSpoilerRevealed = viewerState.revealed;
      renderedLogCount = -1;
      if (viewerState.revealed && !saved.isCompleted) {
        saveActiveMatchStateV98(m, { isCompleted: true, lastSpeed: speed });
        saveMatchToHistoryV98(m);
      }
      return true;
    }
    return false;
  }

  // Deterministic official BB LIVE match generator
  function launchOfficialBbLiveV98(sched) {
    const { moves, gacha, combat } = getEngines();
    const myF = findMyFighter(store.uiWeekly.selectedFighterId) || getMyFighters()[0];
    if (!myF) return null;
    const oppSeed = `BBLIVE_${sched.weekKey}_OPP_${myF.weightClass}`;
    const aiF = gacha.generateFighter({
      weightClass: myF.weightClass,
      gradeCode: sched.isNumbered ? "MAINCARD" : "UNDERCARD",
      movesDb: moves,
      seed: oppSeed
    });
    const simRes = combat.simulateMatchV2
      ? combat.simulateMatchV2(myF, aiF, { movesDb: moves, totalRounds: sched.isNumbered ? 5 : 3, seed: hashStrV96(oppSeed) })
      : { winner: "A", winnerName: myF.name, method: "DEC", logs: [] };
    const officialMatch = {
      matchId: `BBLIVE_${sched.weekKey}`,
      mode: sched.isNumbered ? "numbered_title" : "fight_night",
      seed: hashStrV96(oppSeed),
      startedAtMs: sched.wedStartMs,
      weightClass: myF.weightClass,
      totalRounds: sched.isNumbered ? 5 : 3,
      isTitle: sched.isNumbered,
      isAiSparring: false,
      isOfficial: true,
      sideA: { userId: store.currentUserId, gymName: getMe().gymName, fighter: JSON.parse(JSON.stringify(myF)) },
      sideB: { userId: "bb_official_opp", gymName: sched.isNumbered ? "BB 타이틀 컨텐더" : "BB 파이트 나이트", fighter: JSON.parse(JSON.stringify(aiF)) },
      result: simRes
    };
    const elapsed = Math.min(900, Math.max(0, (Date.now() - sched.wedStartMs) / 1000));
    viewerState.match = officialMatch;
    viewerState.timeline = buildViewerTimeline(officialMatch);
    viewerState.durationSec = 900;
    viewerState.mode = "LIVE";
    viewerState.speed = 1;
    viewerState.paused = false;
    viewerState.elapsedSec = elapsed;
    viewerState.revealed = elapsed >= 899.95;
    lastSpoilerRevealed = viewerState.revealed;
    renderedLogCount = -1;
    saveActiveMatchStateV98(officialMatch, { isCompleted: viewerState.revealed, lastSpeed: 1 });
    if (viewerState.revealed) saveMatchToHistoryV98(officialMatch);
    return officialMatch;
  }

  // === v98: Optional Bell Sound (Web Audio API, default OFF) ===
  function playBellSoundV98(kind = "start") {
    if (!soundEnabled) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const rings = kind === "end" ? 2 : 1;
      for (let i = 0; i < rings; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(880, ctx.currentTime + i * 0.25);
        gain.gain.setValueAtTime(0.18, ctx.currentTime + i * 0.25);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.25 + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.25);
        osc.stop(ctx.currentTime + i * 0.25 + 0.58);
      }
    } catch (e) {}
  }

  function triggerBellBannerV98(key, label, kind = "start") {
    if (lastBellKey === key) return;
    lastBellKey = key;
    bellBannerText = label;
    bellBannerUntilMs = Date.now() + 2600;
    playBellSoundV98(kind);
  }


  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    }[c]));
  }

  function getEngines() {
    return {
      moves: root.MMA_MOVES_150 || [],
      gacha: root.MMAGachaEngine,
      combat: root.MMACombatEngine,
      pvp: root.MMAPvpEngine,
      content: root.MMAContentEngine
    };
  }

  function getTraitMap(gacha) {
    const map = {};
    if (!gacha || !gacha.TRAITS) return map;
    ["COMBAT_PRO", "MGMT_PRO", "FLAW"].forEach(group => {
      (gacha.TRAITS[group] || []).forEach(t => { map[t.code] = Object.assign({ group }, t); });
    });
    return map;
  }

  function getMe() {
    const { gacha } = getEngines();
    const acc = store.accounts[store.currentUserId];
    if (gacha && gacha.ensureAccountV95Fields) gacha.ensureAccountV95Fields(acc);
    return acc;
  }

  function getMyFighters(acc = getMe()) { return [...(acc.roster.LIGHT || []), ...(acc.roster.HEAVY || [])]; }
  function findMyFighter(id) { return getMyFighters().find(f => f.id === id) || null; }

  function checkAuthForMutation() {
    if (bridge && typeof bridge.requireAuth === "function") {
      const res = bridge.requireAuth();
      if (!res.ok) {
        showToast(res.message);
        return false;
      }
    }
    return true;
  }

  function showToast(msg) {
    const el = containerEl && containerEl.querySelector(".mma-toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("show"), 2800);
  }

  // ==========================================================================
  // 수요일 오후 8시(KST) 15분 결정론적 라이브 매치 클록 동기화
  // - R1: 0~290s | 인터벌: 290~300s | R2: 300~590s | 인터벌: 590~600s | R3: 600~900s
  // ==========================================================================
  function getWedLiveClockState(nowMs = Date.now()) {
    const KST_OFFSET = 9 * 60 * 60 * 1000;
    const kst = new Date(nowMs + KST_OFFSET);
    const day = kst.getUTCDay(); // 0=일, 3=수
    const secOfDay = kst.getUTCHours() * 3600 + kst.getUTCMinutes() * 60 + kst.getUTCSeconds();
    const startSec = 20 * 3600;       // 20:00:00 KST
    const durationSec = 15 * 60;      // 900초 (15분)
    const endSec = startSec + durationSec;

    if (day === 3 && secOfDay >= startSec && secOfDay < endSec) {
      const elapsedSec = secOfDay - startSec;
      return {
        isLive: true,
        elapsedSec,
        durationSec,
        remainingSec: durationSec - elapsedSec,
        countdownLabel: "LIVE 방송 중",
        roundInfo: mapElapsedToRound(elapsedSec)
      };
    }

    // 다음 수요일 20:00 KST 까지 남은 초 계산
    let daysUntilWed = (3 - day + 7) % 7;
    if (daysUntilWed === 0 && secOfDay >= endSec) daysUntilWed = 7;
    const nextStartMs = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + daysUntilWed, 20, 0, 0) - KST_OFFSET;
    const diffSec = Math.max(0, Math.floor((nextStartMs - nowMs) / 1000));
    const d = Math.floor(diffSec / 86400);
    const h = Math.floor((diffSec % 86400) / 3600);
    const m = Math.floor((diffSec % 3600) / 60);
    const s = diffSec % 60;

    return {
      isLive: false,
      elapsedSec: 0,
      durationSec,
      remainingSec: diffSec,
      countdownLabel: `다음 정규 매치(수 20:00 KST)까지 ${d}일 ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`,
      roundInfo: mapElapsedToRound(0)
    };
  }

  function mapElapsedToRound(elapsedSec) {
    const e = Math.max(0, Math.min(900, Math.floor(elapsedSec)));
    if (e < 290) return { round: 1, isBreak: false, clockSec: e, label: "R1", clockText: fmtMMSS(e) + " / 04:50" };
    if (e < 300) return { round: 1, isBreak: true,  clockSec: e - 290, label: "R1 휴식", clockText: "00:" + String(300 - e).padStart(2, "0") };
    if (e < 590) return { round: 2, isBreak: false, clockSec: e - 300, label: "R2", clockText: fmtMMSS(e - 300) + " / 04:50" };
    if (e < 600) return { round: 2, isBreak: true,  clockSec: e - 590, label: "R2 휴식", clockText: "00:" + String(600 - e).padStart(2, "0") };
    return { round: 3, isBreak: false, clockSec: e - 600, label: "R3", clockText: fmtMMSS(Math.min(300, e - 600)) + " / 05:00" };
  }

  function fmtMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  // =========================================================================
  // v96: PIXEL ART OCTAGON FIGHTER ENGINE + 15-MIN DETAILED COMMENTARY (1200자+)
  // =========================================================================
  const VALID_PIXEL_POSES = [
    "IDLE", "STEP", "JAB", "CROSS", "HOOK", "UPPERCUT",
    "LOW_KICK", "HIGH_KICK", "KNEE", "ELBOW",
    "GUARD", "DODGE", "TAKEDOWN", "CLINCH",
    "GROUND_TOP", "GROUND_BOT", "GNP", "SUB",
    "KO_DOWN", "WIN_CELEBRATE"
  ];

  function hashStrV96(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || "bnbc_mma");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function makeRngV96(seedVal) {
    let a = (seedVal >>> 0) || 0x9e3779b9;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pickV96(arr, rng) {
    if (!arr || !arr.length) return "";
    return arr[Math.floor(rng() * arr.length)];
  }

  function hexToRgbV96(hex) {
    const clean = String(hex || "").replace("#", "");
    if (clean.length !== 6) return { r: 59, g: 130, b: 246 };
    const n = parseInt(clean, 16);
    if (Number.isNaN(n)) return { r: 59, g: 130, b: 246 };
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function shadeHexV96(hex, amt) {
    const { r, g, b } = hexToRgbV96(hex);
    const cl = v => Math.max(0, Math.min(255, Math.round(v)));
    return `rgb(${cl(r + amt)},${cl(g + amt)},${cl(b + amt)})`;
  }

  // 8단계 피부톤 팔레트 (다양한 인종/국적 표현)
  const SKIN_TONES_8 = [
    { base: "#fae0cc", shade: "#dbb599", hi: "#fff0e3" }, // 0: fair
    { base: "#f2cba9", shade: "#d1a17b", hi: "#fce0c7" }, // 1: peach
    { base: "#e6b892", shade: "#c08e67", hi: "#f5ceb0" }, // 2: warm beige (East Asian / light olive)
    { base: "#d6a173", shade: "#ae794e", hi: "#e8b990" }, // 3: olive / golden tan
    { base: "#be865a", shade: "#946039", hi: "#d49f74" }, // 4: tan
    { base: "#a16a43", shade: "#784a2b", hi: "#b8825a" }, // 5: caramel / medium brown
    { base: "#7c4e32", shade: "#57321d", hi: "#946345" }, // 6: rich brown
    { base: "#4e2e1e", shade: "#331c11", hi: "#68412d" }  // 7: deep espresso
  ];

  // 13개국+ 국적별 자연스러운 외형 프로필
  const COUNTRY_PROFILES_V96 = {
    KR: { skins: [1,2,3], hairs: ["TWOBLOCK","SHORT","FADE","BUZZ","SPIKY","LONG_BUN"], hairCols: [0,0,1,1,2], beards: ["NONE","NONE","NONE","STUBBLE","MUSTACHE"], shorts: ["#1e3a8a","#dc2626","#f8fafc","#111827","#2563eb"], accents: ["#ef4444","#3b82f6","#f59e0b"], tatProb: 0.25 },
    CN: { skins: [1,2,3], hairs: ["BUZZ","SHORT","TWOBLOCK","FADE","BALD"], hairCols: [0,0,0,1], beards: ["NONE","NONE","NONE","STUBBLE"], shorts: ["#dc2626","#b91c1c","#111827","#f59e0b"], accents: ["#facc15","#ffffff","#ef4444"], tatProb: 0.22 },
    JP: { skins: [1,2,3], hairs: ["TWOBLOCK","LONG_BUN","SPIKY","SHORT","FADE","BUZZ"], hairCols: [0,0,1,2,4], beards: ["NONE","NONE","STUBBLE","GOATEE","MUSTACHE"], shorts: ["#f8fafc","#dc2626","#1e293b","#1e3a8a"], accents: ["#ef4444","#e5e7eb","#f59e0b"], tatProb: 0.28 },
    MN: { skins: [2,3,4], hairs: ["BUZZ","BALD","SHORT","LONG_BUN","FADE"], hairCols: [0,0,1], beards: ["NONE","STUBBLE","MUSTACHE","FULL"], shorts: ["#0284c7","#dc2626","#1e3a8a","#f59e0b"], accents: ["#facc15","#ef4444","#ffffff"], tatProb: 0.20 },
    RU: { skins: [0,1,2,3], hairs: ["BUZZ","FADE","SHORT","BALD","PAPAKHA"], hairCols: [0,1,2,3,5], beards: ["FULL","FULL","STUBBLE","GOATEE","NONE"], shorts: ["#f8fafc","#1d4ed8","#dc2626","#3f4d36","#111827"], accents: ["#dc2626","#3b82f6","#f8fafc"], tatProb: 0.30 },
    GE: { skins: [1,2,3,4], hairs: ["CURLY","FADE","BUZZ","SHORT","PAPAKHA"], hairCols: [0,0,1,1,2], beards: ["FULL","FULL","GOATEE","STUBBLE"], shorts: ["#f8fafc","#b91c1c","#111827","#f59e0b"], accents: ["#dc2626","#facc15","#e5e7eb"], tatProb: 0.26 },
    BR: { skins: [2,3,4,5,6,7], hairs: ["BALD","FADE","BUZZ","AFRO","CURLY","LONG_BUN","SHORT"], hairCols: [0,0,1,2,3], beards: ["NONE","STUBBLE","FULL","GOATEE","CHINSTRAP","MUSTACHE"], shorts: ["#16a34a","#eab308","#111827","#3f4d36","#0284c7"], accents: ["#facc15","#22c55e","#ffffff"], tatProb: 0.58 },
    PT: { skins: [1,2,3,4], hairs: ["FADE","SHORT","TWOBLOCK","CURLY","BUZZ"], hairCols: [0,1,1,2], beards: ["STUBBLE","FULL","GOATEE","NONE","MUSTACHE"], shorts: ["#b91c1c","#15803d","#111827","#f59e0b"], accents: ["#facc15","#22c55e","#ffffff"], tatProb: 0.40 },
    US: { skins: [0,1,2,3,4,5,6,7], hairs: ["FADE","BUZZ","BALD","AFRO","CURLY","SPIKY","SHORT","LONG_BUN","TWOBLOCK"], hairCols: [0,1,2,3,4,5], beards: ["NONE","STUBBLE","FULL","GOATEE","CHINSTRAP","MUSTACHE"], shorts: ["#1e3a8a","#dc2626","#f8fafc","#3f4d36","#111827","#b45309"], accents: ["#ef4444","#3b82f6","#facc15"], tatProb: 0.62 },
    CA: { skins: [0,1,2,3,4,5,6], hairs: ["FADE","SHORT","CURLY","BUZZ","BALD","SPIKY","LONG_BUN"], hairCols: [0,1,2,3,4], beards: ["NONE","STUBBLE","FULL","GOATEE","CHINSTRAP","MUSTACHE"], shorts: ["#dc2626","#f8fafc","#111827","#3f4d36"], accents: ["#ef4444","#ffffff","#f59e0b"], tatProb: 0.48 },
    GB: { skins: [0,1,2,5,6,7], hairs: ["FADE","BUZZ","BALD","SHORT","TWOBLOCK","CURLY","AFRO"], hairCols: [0,1,2,3,4,5], beards: ["NONE","STUBBLE","FULL","GOATEE","CHINSTRAP","MUSTACHE"], shorts: ["#1d4ed8","#dc2626","#f8fafc","#111827"], accents: ["#ef4444","#f8fafc","#3b82f6"], tatProb: 0.50 },
    FR: { skins: [0,1,2,4,5,6,7], hairs: ["AFRO","CURLY","FADE","BUZZ","BALD","SHORT"], hairCols: [0,0,1,2,3], beards: ["NONE","STUBBLE","FULL","GOATEE","CHINSTRAP","MUSTACHE"], shorts: ["#1d4ed8","#f8fafc","#dc2626","#111827"], accents: ["#ef4444","#ffffff","#3b82f6"], tatProb: 0.42 },
    AU: { skins: [0,1,2,3,4,5], hairs: ["FADE","LONG_BUN","SPIKY","BUZZ","BALD","CURLY","SHORT"], hairCols: [1,2,3,4,0], beards: ["STUBBLE","FULL","MUSTACHE","NONE","GOATEE"], shorts: ["#15803d","#eab308","#1e3a8a","#111827","#3f4d36"], accents: ["#facc15","#22c55e","#ffffff"], tatProb: 0.65 }
  };

  function colorDistV96(hexA, hexB) {
    const a = hexToRgbV96(hexA), b = hexToRgbV96(hexB);
    return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
  }

  function generatePixelAppearance(fighter, side, oppApp) {
    const f = fighter || {};
    const cc = String(f.countryCode || "").toUpperCase();
    const prof = COUNTRY_PROFILES_V96[cc] || {
      skins: [0,1,2,3,4,5,6,7],
      hairs: ["BALD","BUZZ","FADE","CROP","SLICKBACK","TWOBLOCK","SHORT","CURLY","AFRO","SPIKY","LONG_BUN"],
      hairCols: [0,1,2,3,4,5],
      beards: ["NONE","STUBBLE","FULL","GOATEE","CHINSTRAP","MUSTACHE"],
      shorts: [f.countryColor || (side === "A" ? "#dc2626" : "#2563eb"), "#111827", "#f8fafc", "#16a34a", "#f59e0b"],
      accents: [side === "A" ? "#ef4444" : "#3b82f6", "#ffffff"],
      tatProb: 0.40
    };

    const seed = hashStrV96(`${f.id || ""}|${f.name || ""}|${cc}|${f.weightClass || ""}|${side || "A"}`);
    const rng = makeRngV96(seed);

    const hairColors = [
      { base: "#1a1820", hi: "#3a3545" }, // 0: black
      { base: "#3a2518", hi: "#5c3c28" }, // 1: dark brown
      { base: "#684125", hi: "#915f3a" }, // 2: chestnut
      { base: "#c99b44", hi: "#f0cf78" }, // 3: blonde
      { base: "#9b3822", hi: "#cb583c" }, // 4: auburn/red
      { base: "#7e8490", hi: "#b4bcc8" }  // 5: silver-gray
    ];

    const skinIdx = pickV96(prof.skins, rng);
    const skin = SKIN_TONES_8[skinIdx];
    let hairStyle = pickV96(prof.hairs, rng);
    // PAPAKHA는 특수 포인트(러시아/조지아에서 ~18% 이하 확률 유지)
    if (hairStyle === "PAPAKHA" && rng() > 0.35) hairStyle = pickV96(["BUZZ","FADE","SHORT"], rng);
    const hairCol = hairColors[pickV96(prof.hairCols, rng)];
    let beard = pickV96(prof.beards, rng);

    const patterns = ["SOLID", "STRIPE", "CAMO", "FLAG_BAND"];
    let shortsPattern = pickV96(patterns, rng);
    let shortsBase = pickV96(prof.shorts, rng);
    let shortsAccent = pickV96(prof.accents, rng);

    const glovePalette = [
      { name: "BLACK", base: "#1f2430" },
      { name: "RED",   base: "#b91c1c" },
      { name: "BLUE",  base: "#1d4ed8" },
      { name: "GOLD",  base: "#ca8a04" }
    ];
    let gloveChoice = pickV96(glovePalette, rng);
    let gloveBase = gloveChoice.base;
    const gloveTape = side === "A" ? "#ef4444" : "#3b82f6";

    const tattooRoll = rng();
    const tattoo = tattooRoll < prof.tatProb
      ? pickV96(["CHEST", "ARMS", "BOTH"], rng)
      : "NONE";

    const browStyle = pickV96(["THICK", "SHARP", "NEUTRAL", "ARCHED"], rng);
    const isHeavy = String(f.weightClass || "").toUpperCase() === "HEAVY";
    const build = isHeavy ? "HEAVY" : "LIGHT";

    // 같은 매칭 상대와 외형·쇼츠 컬러 중복 방지!
    if (oppApp) {
      if (colorDistV96(shortsBase, oppApp.shortsBase) < 90) {
        const altShorts = ["#e11d48", "#2563eb", "#16a34a", "#f59e0b", "#f8fafc", "#111827", "#7c3aed"];
        const best = altShorts.find(c => colorDistV96(c, oppApp.shortsBase) >= 115) || (side === "B" ? "#dc2626" : "#2563eb");
        shortsBase = best;
      }
      if (shortsPattern === oppApp.shortsPattern && colorDistV96(shortsAccent, oppApp.shortsAccent) < 70) {
        shortsPattern = patterns[(patterns.indexOf(shortsPattern) + 1) % patterns.length];
      }
      if (gloveBase === oppApp.gloveBase) {
        const altG = glovePalette.find(g => g.base !== oppApp.gloveBase);
        if (altG) gloveBase = altG.base;
      }
      if (hairStyle === oppApp.hairStyle && beard === oppApp.beard) {
        const altH = prof.hairs.find(h => h !== oppApp.hairStyle);
        if (altH) hairStyle = altH;
      }
    }

    return {
      countryCode: cc || "XX",
      skin, skinIdx, hairCol, hairStyle, beard, browStyle,
      shortsBase, shortsAccent, shortsPattern,
      gloveBase, gloveTape, tattoo, build, seed
    };
  }

  function mapMoveToPoseV96(move, fallbackIdx) {
    if (!move) {
      const defaults = ["JAB", "CROSS", "LOW_KICK", "HOOK", "UPPERCUT", "KNEE"];
      return { actionType: defaults[fallbackIdx % defaults.length], zone: "안면", pos: "스탠딩 타격전", callout: "HIT!" };
    }
    const cat = String(move.category || "").toUpperCase();
    const nm = String(move.name || "");
    const target = String(move.targetPart || "");
    let zone = "안면";
    if (target.includes("BODY") || nm.includes("바디") || nm.includes("복부") || nm.includes("리버")) zone = "바디";
    else if (target.includes("LEG") || nm.includes("로우") || nm.includes("카프") || nm.includes("오블릭")) zone = "하체";
    else if (target.includes("NECK") || nm.includes("초크") || nm.includes("길로틴")) zone = "목";
    else if (target.includes("ARM") || nm.includes("암바") || nm.includes("기무라")) zone = "팔";

    if (cat === "SUBMISSION" || /초크|암바|트라이앵글|기무라|힐훅|니바|아메리카나|오모플라타/.test(nm)) {
      return { actionType: "SUB", zone: zone || "관절", pos: "서브미션 공방", callout: "SUBMISSION!" };
    }
    if (cat === "GROUND" || /파운딩|그라운드|엘보우 그라운드|마운트/.test(nm)) {
      return { actionType: "GNP", zone: "안면", pos: "그라운드 파운딩", callout: "GnP!" };
    }
    if (cat === "TAKEDOWN" || /테이크다운|태클|더블렉|싱글렉|쓰로우|슬램|트립|스윕/.test(nm)) {
      return { actionType: "TAKEDOWN", zone: "하체", pos: "테이크다운 시도", callout: "TAKEDOWN!" };
    }
    if (cat === "CLINCH" || /클린치|더티 복싱|케이지/.test(nm)) {
      return { actionType: "CLINCH", zone: "몸통", pos: "클린치 공방", callout: "CLINCH!" };
    }
    if (cat === "ELBOW" || /엘보우|엘보/.test(nm)) {
      return { actionType: "ELBOW", zone: "안면", pos: "근거리 타격전", callout: "ELBOW!" };
    }
    if (cat === "KNEE" || /니킥|플라잉 니|니 /.test(nm)) {
      if (/플라잉/.test(nm)) return { actionType: "FLYING_KNEE", zone: "안면", pos: "플라잉 니 공방", callout: "FLYING KNEE!" };
      return { actionType: "KNEE", zone: zone === "하체" ? "바디" : zone, pos: "근거리 타격전", callout: "KNEE!" };
    }
    if (/스피닝 백피스트|백피스트/.test(nm)) {
      return { actionType: "SPIN_BACKFIST", zone: "안면", pos: "회전 타격전", callout: "BACKFIST!" };
    }
    if (cat === "KICK" || /킥/.test(nm)) {
      if (/하이|헤드|스피닝|힐|스위치/.test(nm) && zone !== "하체") {
        return { actionType: "HIGH_KICK", zone: "안면", pos: "스탠딩 킥 공방", callout: "HIGH KICK!" };
      }
      if (/미들|바디|리버|프론트|티프/.test(nm) || zone === "바디") {
        return { actionType: "MIDDLE_KICK", zone: "바디", pos: "스탠딩 킥 공방", callout: "BODY KICK!" };
      }
      return { actionType: "LOW_KICK", zone: zone === "안면" ? "하체" : zone, pos: "스탠딩 킥 공방", callout: "LOW KICK!" };
    }
    if (/어퍼/.test(nm)) return { actionType: "UPPERCUT", zone: "턱", pos: "근거리 타격전", callout: "UPPERCUT!" };
    if (/훅|오버핸드|스윙/.test(nm)) return { actionType: "HOOK", zone, pos: "스탠딩 타격전", callout: "HOOK!" };
    if (/스트레이트|크로스|원투/.test(nm)) return { actionType: "CROSS", zone, pos: "스탠딩 타격전", callout: "CLEAN HIT!" };
    return { actionType: "JAB", zone, pos: "스탠딩 거리전", callout: "JAB!" };
  }

  function getFighterMoveListV96(fighter, movesDb) {
    const db = Array.isArray(movesDb) ? movesDb : (window.MMA_MOVES_150 || []);
    const byId = new Map(db.map(m => [m.id, m]));
    const equipped = [];
    if (fighter && Array.isArray(fighter.moves)) {
      for (const id of fighter.moves) {
        const m = byId.get(id);
        if (m) equipped.push(m);
      }
    }
    if (fighter && Array.isArray(fighter.signatureMoves)) {
      for (const s of fighter.signatureMoves) {
        const id = typeof s === "string" ? s : (s && s.moveId);
        const m = byId.get(id);
        if (m && !equipped.some(x => x.id === m.id)) equipped.push(m);
      }
    }
    return equipped.length ? equipped : db;
  }


  // === v97: 한국어 조사 자동 판별 헬퍼 (받침 유무 기반 이/가, 을/를, 은/는, 으로/로) ===
  function hasBatchimV97(word) {
    const clean = String(word || "")
      .replace(/\([^)]*\)/g, "")
      .replace(/['"`"''\[\]{}!?.…·,~\s]+$/g, "")
      .trim();
    if (!clean) return false;
    const ch = clean.charCodeAt(clean.length - 1);
    if (ch >= 0xAC00 && ch <= 0xD7A3) {
      return ((ch - 0xAC00) % 28) !== 0;
    }
    const last = clean[clean.length - 1];
    // 영문/숫자 간이 받침 판별
    if ("013678".includes(last)) return true;
    return false;
  }
  function josaV97(word, type) {
    const w = String(word || "");
    const b = hasBatchimV97(w);
    if (type === "이/가") return b ? "이" : "가";
    if (type === "을/를") return b ? "을" : "를";
    if (type === "은/는") return b ? "은" : "는";
    if (type === "으로/로") return b ? "으로" : "로";
    return "";
  }
  function escapeHtmlV97(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  const REACT_BY_ZONE_V97 = {
    "안면": [
      "상대 고개가 뒤로 젖혀지며 관중석이 술렁입니다!",
      "안면에 붉은 자국이 올라오며 데미지가 누적됩니다.",
      "시야가 흔들린 듯 가드를 바짝 올려 재정비합니다.",
      "턱을 당긴 채 한 걸음 물러나 호흡을 고릅니다."
    ],
    "턱": [
      "턱 끝에 충격이 실리며 다리가 살짝 휘청입니다!",
      "고개가 크게 돌아가며 관중석에서 탄성이 터져 나옵니다!",
      "즉시 클린치를 노리며 위기를 모면하려 합니다.",
      "코너에서 '턱 붙여! 손 올려!'라는 다급한 지시가 들립니다."
    ],
    "바디": [
      "복부에 묵직한 충격이 꽂히며 호흡이 크게 흔들립니다!",
      "가드가 자연스럽게 내려가며 스텝이 둔해지고 있습니다.",
      "옆구리를 감싸듯 움츠렸다가 빠르게 거리를 벌립니다.",
      "바디 데미지가 쌓이며 페이스가 조금씩 느려집니다."
    ],
    "몸통": [
      "몸통 압박이 거세지며 케이지 벽면으로 밀려납니다.",
      "허리 힘이 빠지지 않도록 버티며 언더훅을 다시 파고듭니다.",
      "거친 숨소리와 함께 균형을 잡기 위해 발을 넓게 디딥니다."
    ],
    "하체": [
      "앞다리 스텝이 반 박자 무거워지며 중심이 흔들립니다!",
      "종아리·허벅지에 충격을 입고 자세를 급히 바꿉니다.",
      "하체에 붉은 멍이 올라오며 디딤발이 조금씩 느려집니다.",
      "코너에서 '다리 체크해! 스텝 밟아!'라는 외침이 울립니다."
    ],
    "다리": [
      "앞다리 스텝이 무거워지며 중심이 흔들립니다!",
      "다리에 묵직한 충격이 쌓이며 자세를 고쳐 잡습니다.",
      "디딤발 움직임이 둔해지며 거리 조절이 흔들립니다."
    ],
    "목": [
      "목 압박이 점점 깊어지며 빠져나올 각도를 필사적으로 찾습니다!",
      "호흡이 거칠어지는 가운데 손목 그립을 뜯어내려 버팁니다.",
      "관중석이 숨을 죽인 채 서브미션 방어를 지켜봅니다!"
    ],
    "팔": [
      "팔 관절에 강한 토크가 걸리며 표정이 일그러집니다!",
      "부상 위험을 피하기 위해 반대 손으로 그립을 필사적으로 방어합니다.",
      "팔을 가슴 쪽으로 끌어당기며 회전 탈출을 시도합니다!"
    ],
    "목/관절": [
      "그립이 단단히 잠기며 탈출 공간이 점점 좁아집니다!",
      "관절 압박을 견디며 버티지만 체력 소모가 극심합니다.",
      "관중석이 숨을 죽이며 결정적인 공방을 지켜봅니다!"
    ],
    "default": [
      "충격이 고스란히 전해지며 스텝이 반 박자 밀립니다.",
      "코너에서 '거리 유지! 손 올려!'라는 다급한 지시가 터져 나옵니다.",
      "호흡이 살짝 흐트러졌지만 침착하게 백스텝으로 위기를 넘깁니다."
    ]
  };
  function pickZoneReactV97(zone, rng) {
    const list = REACT_BY_ZONE_V97[zone] || REACT_BY_ZONE_V97["default"];
    return pickV96(list, rng);
  }

  function buildRichTimelineV96(match, movesDb) {
    const fA = (match && match.sideA && match.sideA.fighter) || { id: "A", name: "블루 코너", flag: "🇰🇷", stats: { STR: 70, SPD: 70, CRD: 70, WR: 65, BJJ: 65 } };
    const fB = (match && match.sideB && match.sideB.fighter) || { id: "B", name: "레드 코너", flag: "🇺🇸", stats: { STR: 70, SPD: 70, CRD: 70, WR: 65, BJJ: 65 } };
    const res = (match && match.result) || {};
    const winner = res.winner === "B" ? "B" : (res.winner === "A" ? "A" : "DRAW");
    const method = String(res.method || "DEC").toUpperCase();
    const isFinish = method.includes("KO") || method.includes("TKO") || method.includes("SUB");
    const totalRounds = Number(match && match.totalRounds) || 3;
    const finishRound = isFinish ? Math.max(1, Math.min(totalRounds, Number(res.finishRound) || totalRounds)) : totalRounds;
    const finishMoveName = res.finishMove || (method.includes("SUB") ? "리어 네이키드 초크" : "오른손 훅");
    const scoreStr = res.score || (winner === "DRAW" ? "29-29 / 28-28 / 28-29" : "30-27 / 29-28 / 29-28");

    const seed = hashStrV96(`${fA.id}|${fB.id}|${fA.name}|${fB.name}|${winner}|${method}|${finishRound}`);
    const rng = makeRngV96(seed);

    const movesA = getFighterMoveListV96(fA, movesDb);
    const movesB = getFighterMoveListV96(fB, movesDb);
    const sigIdsA = new Set(((fA.signatureMoves || []).map(s => typeof s === "string" ? s : s && s.moveId)).filter(Boolean));
    const sigIdsB = new Set(((fB.signatureMoves || []).map(s => typeof s === "string" ? s : s && s.moveId)).filter(Boolean));

    const nameA = `${fA.flag ? fA.flag + " " : ""}${fA.name}`;
    const nameB = `${fB.flag ? fB.flag + " " : ""}${fB.name}`;

    const events = [];
    let hpA = 100, hpB = 100, stA = 100, stB = 100;
    let sigA = 0, sigB = 0, tdA = 0, tdB = 0, tdAttA = 0, tdAttB = 0, ctrlSecA = 0, ctrlSecB = 0, kdA = 0, kdB = 0;
    const snapStats = () => ({ sigA, sigB, tdA, tdB, tdAttA, tdAttB, ctrlSecA, ctrlSecB, kdA, kdB });
    const groundPositions = ["ground", "guard", "half_guard", "mount", "back"];
    const cageZones = ["left", "right", "top"];

    // 1. 경기 시작 전 분위기 세팅 (2개)
    const gymA = (match && match.sideA && match.sideA.gymName) || "블루 코너";
    const gymB = (match && match.sideB && match.sideB.gymName) || "레드 코너";
    events.push({
      tSec: 0, round: 1, clockSec: 0, actor: "A", target: "B",
      actionType: "STEP", moveName: "오프닝 스텝", zone: "중앙", damage: 0, staminaCost: 0,
      hpA, hpB, stA, stB, position: "standing", cageZone: "center", isCritical: false, statsSnap: snapStats(), pos: "경기 시작 전", callout: "", kind: "round",
      text: `=== [${match && match.isAiSparring ? "스파링" : "공식전"}] ${nameA} (${gymA}) vs ${nameB} (${gymB}) ===\n옥타곤 조명이 내려오고 양 선수가 중앙에서 글러브를 맞댑니다. 심판의 '파이트!' 사인과 함께 ${totalRounds}라운드 승부가 막을 올립니다.`
    });

    const roundExchanges = isFinish
      ? (finishRound === 1 ? 26 : (finishRound === 2 ? 20 : 17))
      : 16;

    let clockCursor = 0;
    const totalDuration = 900; // 항상 15분 타임라인 기준(1x = 실시간 15분)
    const activeRounds = isFinish ? finishRound : totalRounds;

    const feintLines = [
      "어깨 페인트로 상단 가드를 끌어올린 뒤 빈틈을 노립니다.",
      "스텝을 좌우로 밟으며 옥타곤 중앙 지배력을 다투고 있습니다.",
      "사우스포·오소독스 간격을 재며 상대의 카운터 타이밍을 탐색합니다.",
      "가드를 바짝 올린 채 거친 호흡을 고르며 반격 각을 봅니다.",
      "케이지 압박을 서서히 높이며 상대의 퇴로를 좁혀갑니다."
    ];
    const hitAdjs = ["날카롭게", "묵직하게", "정확히", "폭발적으로", "기습적으로", "전광석화처럼"];
    const reactLines = [
      "상대 고개가 뒤로 젖혀지며 관중석이 술렁입니다!",
      "가드 위로 충격이 고스란히 전해지며 스텝이 반 박자 밀립니다.",
      "코너에서 '거리 유지! 손 올려!'라는 다급한 지시가 터져 나옵니다.",
      "호흡이 살짝 흐트러졌지만 침착하게 백스텝으로 위기를 넘깁니다.",
      "안면에 붉은 자국이 올라오며 데미지가 조금씩 누적되고 있습니다."
    ];
    const dodgeLines = [
      "하지만 한 끗 차이 슬립으로 피해내며 오히려 카운터 각을 엽니다!",
      "철벽 하이 가드로 충격을 흘려내고 빠르게 거리를 벌립니다.",
      "상체를 유연하게 빼내며 헛스윙을 유도합니다! 관중 탄성!",
      "체크 스텝으로 반격 타이밍을 끊어버리는 노련한 디펜스입니다."
    ];
    const cornerTips = [
      "\"앞손 잽 비중 높이고, 들어올 때 카프킥으로 리듬 끊어!\"",
      "\"호흡 크게 세 번 쉬고, 지금 템포가 좋다. 케이지 중앙 놓치지 마!\"",
      "\"오른손 가드 내려온다! 턱 붙이고 원투 이후에 반드시 사이드 스텝!\"",
      "\"상대 다리가 무거워졌어. 이번 라운드에 압박 걸고 테이크다운 섞어보자!\""
    ];

    for (let r = 1; r <= activeRounds; r++) {
      const rStartSec = (r - 1) * 300;
      const rEndSec = r === activeRounds && isFinish ? Math.min(r * 300 - 10, (r - 1) * 300 + 270) : (r * 300);

      if (r > 1) {
        // 코너 휴식 멘트 (중간 분석 + 전술 지시)
        const leadStr = hpA > hpB + 4
          ? `${fA.name} 쪽이 유효타와 옥타곤 컨트롤에서 근소하게 앞선 흐름입니다.`
          : (hpB > hpA + 4
            ? `${fB.name} 쪽이 묵직한 타격과 압박으로 점수를 챙긴 분위기입니다.`
            : "양 선수 모두 양보 없는 공방으로 채점표가 매우 팽팽합니다.");
        events.push({
          tSec: rStartSec, round: r, clockSec: 0, actor: "A", target: "B",
          actionType: "IDLE", moveName: "코너 휴식", zone: "코너", damage: 0, staminaCost: 0,
          hpA, hpB, stA: Math.min(100, stA + 10), stB: Math.min(100, stB + 10),
          position: "standing", cageZone: "center", isCritical: false, statsSnap: snapStats(), pos: `${r}R 시작`, callout: `ROUND ${r}`, kind: "round",
          text: `=== [${r}R 시작] ===\n코너 휴식 시간: ${leadStr} 세컨드 지시: ${pickV96(cornerTips, rng)}`
        });
        stA = Math.min(100, stA + 10);
        stB = Math.min(100, stB + 10);
      } else {
        events.push({
          tSec: 6, round: 1, clockSec: 6, actor: "A", target: "B",
          actionType: "STEP", moveName: "거리 탐색", zone: "중앙", damage: 0, staminaCost: 1,
          hpA, hpB, stA, stB, position: "standing", cageZone: "center", isCritical: false, statsSnap: snapStats(), pos: "스탠딩 거리전", callout: "ROUND 1", kind: "round",
          text: `=== [1R 시작] ===\n[00:06] 해설위원: 초반 탐색전입니다. ${nameA} 선수는 높은 가드로 중앙을 선점하려 하고, ${nameB} 선수는 가벼운 바운스로 측면 각도를 계속 바꿉니다.`
        });
      }

      const nEx = r === activeRounds && isFinish ? roundExchanges - 2 : roundExchanges;
      for (let i = 0; i < nEx; i++) {
        const frac = (i + 1) / (nEx + 1);
        const rClock = Math.round(12 + frac * ((rEndSec - rStartSec) - 24));
        const tSec = Math.min(totalDuration - 20, rStartSec + rClock);
        const clockTxt = `${String(Math.floor(rClock / 60)).padStart(2, "0")}:${String(rClock % 60).padStart(2, "0")}`;

        // 승자 우세 가중치 (피니시 직전일수록 승자 비중↑)
        let actorProbA = 0.5;
        if (winner === "A") actorProbA = isFinish && r === activeRounds ? 0.68 : 0.58;
        else if (winner === "B") actorProbA = isFinish && r === activeRounds ? 0.32 : 0.42;
        const actor = rng() < actorProbA ? "A" : "B";
        const target = actor === "A" ? "B" : "A";
        const actF = actor === "A" ? fA : fB;
        const tgtF = actor === "A" ? fB : fA;
        const actName = actor === "A" ? nameA : nameB;
        const tgtName = actor === "A" ? nameB : nameA;
        const pool = actor === "A" ? movesA : movesB;
        const sigSet = actor === "A" ? sigIdsA : sigIdsB;

        const mv = pickV96(pool, rng);
        const mapped = mapMoveToPoseV96(mv, i);
        const isSig = mv && sigSet.has(mv.id);
        const moveName = (mv && mv.name) ? mv.name : "원투 콤비네이션";
        const isDodged = rng() < 0.22;
        const dmg = isDodged ? 0 : Math.max(1, Math.min(9, Math.round((isSig ? 5.5 : 3.2) + rng() * 3.5)));
        const stCost = Math.round(1.5 + rng() * 2.5);

        if (actor === "A") {
          hpB = Math.max(isFinish && r === activeRounds ? 14 : 26, hpB - dmg);
          stA = Math.max(18, stA - stCost);
        } else {
          hpA = Math.max(isFinish && r === activeRounds ? 14 : 26, hpA - dmg);
          stB = Math.max(18, stB - stCost);
        }

        let actionType = mapped.actionType;
        let lineText = "";
        let kind = "hit";
        if (isDodged) {
          actionType = rng() < 0.5 ? "GUARD" : "DODGE";
          lineText = `[${r}R ${clockTxt}] ${actName} 선수의 '${moveName}' 시도! ${pickV96(dodgeLines, rng)}`;
          kind = "hit";
        } else if (mapped.actionType === "SUB") {
          lineText = `[${r}R ${clockTxt}] ★ ${actName} 선수가 ${tgtName} 선수의 ${mapped.zone} 부위를 노려 '${moveName}' 그립을 깊숙이 잠급니다! ${pickZoneReactV97(mapped.zone, rng)}`;
          kind = "sub";
        } else if (mapped.actionType === "TAKEDOWN") {
          lineText = `[${r}R ${clockTxt}] ${actName} 선수가 타이밍을 포착해 '${moveName}' 테이크다운으로 ${pickV96(hitAdjs, rng)} 파고듭니다! 케이지 벽면으로 밀고 들어가며 하체를 공략합니다.`;
          kind = "hit";
        } else if (mapped.actionType === "GNP") {
          lineText = `[${r}R ${clockTxt}] 그라운드 탑 포지션! ${actName} 선수가 압박을 유지하며 '${moveName}' 파운딩을 쏟아붓습니다! ${pickZoneReactV97("안면", rng)}`;
          kind = "hit";
        } else if (mapped.actionType === "CLINCH") {
          lineText = `[${r}R ${clockTxt}] 케이지 클린치 공방! ${actName} 선수가 언더훅 싸움에서 우위를 점하며 '${moveName}'${josaV97(moveName, "을/를")} 꽂아 넣습니다. ${pickV96(feintLines, rng)}`;
          kind = "hit";
        } else {
          const sigPrefix = isSig ? "★[시그니처] " : "";
          lineText = `[${r}R ${clockTxt}] ${sigPrefix}${actName} 선수, '${moveName}'${josaV97(moveName, "이/가")} ${tgtName} 선수의 ${mapped.zone}에 ${pickV96(hitAdjs, rng)} 적중합니다! ${pickZoneReactV97(mapped.zone, rng)}`;
          kind = isSig ? "sig" : "hit";
        }

        // v98: Explicit position / cageZone / isCritical / cumulative stats
        let position = "standing";
        let cageZone = "center";
        let isCritical = false;
        if (!isDodged) {
          if (actionType === "SUB") {
            position = "submission";
            cageZone = "center";
            if (actor === "A") ctrlSecA += 14; else ctrlSecB += 14;
          } else if (actionType === "GNP") {
            position = pickV96(["gnp", "mount", "half_guard", "guard", "back"], rng);
            cageZone = "center";
            if (actor === "A") { sigA += 1; ctrlSecA += 12; } else { sigB += 1; ctrlSecB += 12; }
          } else if (actionType === "TAKEDOWN") {
            position = rng() < 0.6 ? "ground" : "wall_wrestle";
            cageZone = position === "wall_wrestle" ? pickV96(cageZones, rng) : "center";
            if (actor === "A") { tdAttA += 1; tdA += 1; ctrlSecA += 10; } else { tdAttB += 1; tdB += 1; ctrlSecB += 10; }
          } else if (actionType === "CLINCH") {
            position = rng() < 0.65 ? "clinch_cage" : "cage";
            cageZone = pickV96(cageZones, rng);
            if (actor === "A") ctrlSecA += 8; else ctrlSecB += 8;
          } else {
            // Standing strikes may land near cage occasionally
            if (rng() < 0.22) {
              position = "cage";
              cageZone = pickV96(cageZones, rng);
            }
            if (actor === "A") sigA += 1; else sigB += 1;
            isCritical = dmg >= 7 || (isSig && dmg >= 6);
            if (isCritical && rng() < 0.45) {
              if (actor === "A") kdA += 1; else kdB += 1;
            }
          }
        } else if (actionType === "TAKEDOWN") {
          if (actor === "A") tdAttA += 1; else tdAttB += 1;
        }
        const finalCallout = isDodged
          ? (actionType === "GUARD" ? "GUARD!" : "SLIP!")
          : (isCritical ? (dmg >= 8 ? "CRITICAL!" : "STUNNED!") : (isSig ? "SIGNATURE!" : mapped.callout));

        events.push({
          tSec, round: r, clockSec: rClock, actor, target,
          actionType: isCritical ? (dmg >= 8 ? "CRITICAL" : "ROCKED") : actionType,
          moveName, zone: mapped.zone, damage: dmg, staminaCost: stCost,
          hpA, hpB, stA, stB,
          position, cageZone, isCritical,
          statsSnap: snapStats(),
          pos: isDodged ? "방어 · 회피" : (position === "clinch_cage" || position === "wall_wrestle" || position === "cage" ? `케이지 (${cageZone === "left" ? "좌측" : cageZone === "right" ? "우측" : "상단"} 벽면)` : mapped.pos),
          callout: finalCallout,
          kind: isCritical ? "finish" : kind,
          text: isCritical ? `${lineText} (결정적 충격!!)` : lineText
        });
      }
    }

    // 마지막 라운드 피니시 / 판정 시퀀스 (스포일러 없는 재생을 위해 마지막 tSec에만 최종 결과!)
    if (isFinish) {
      const winActor = winner === "B" ? "B" : "A";
      const loseTarget = winActor === "A" ? "B" : "A";
      const winName = winActor === "A" ? nameA : nameB;
      const loseName = winActor === "A" ? nameB : nameA;
      const finishBaseT = Math.min(totalDuration - 24, activeRounds * 300 - 24);
      const finClock = Math.max(20, Math.min(285, finishBaseT % 300));
      const finClockTxt = `${String(Math.floor(finClock / 60)).padStart(2, "0")}:${String(finClock % 60).padStart(2, "0")}`;

      if (winActor === "A") hpB = 0; else hpA = 0;

      const isSub = method.includes("SUB");
      events.push({
        tSec: totalDuration - 12, round: activeRounds, clockSec: finClock,
        actor: winActor, target: loseTarget,
        actionType: isSub ? "SUB" : "HOOK",
        moveName: finishMoveName, zone: isSub ? "목/관절" : "턱",
        damage: 25, staminaCost: 8, hpA, hpB, stA, stB,
        position: isSub ? "submission" : "standing",
        cageZone: "center",
        isCritical: true,
        statsSnap: (() => { if (winActor === "A") { sigA += 1; if (!isSub) kdA += 1; } else { sigB += 1; if (!isSub) kdB += 1; } return snapStats(); })(),
        pos: isSub ? "서브미션 결정타!" : "결정적 피니시!",
        callout: isSub ? "TAP OUT!" : "KNOCKDOWN!",
        kind: "finish",
        text: isSub
          ? `[${activeRounds}R ${finClockTxt}] 결정적 순간! ${winName} 선수가 '${finishMoveName}'${josaV97(finishMoveName, "을/를")} 완벽하게 잠갔습니다! ${loseName} 선수가 빠져나오려 몸부림치지만 각도가 너무 깊습니다... 결국 탭아웃!! 심판이 다급히 경기를 중단시킵니다!`
          : `[${activeRounds}R ${finClockTxt}] 결정적 순간! ${winName} 선수의 회심의 '${finishMoveName}'${josaV97(finishMoveName, "이/가")} ${loseName} 선수의 턱 끝에 정통으로 꽂힙니다!! 다리가 풀리며 매트로 무너지는 순간, 심판이 몸을 던져 경기를 중단시킵니다!`
      });

      events.push({
        tSec: totalDuration, round: activeRounds, clockSec: finClock,
        actor: winActor, target: loseTarget,
        actionType: "WIN_CELEBRATE",
        moveName: "경기 종료", zone: "중앙", damage: 0, staminaCost: 0,
        hpA, hpB, stA, stB,
        position: isSub ? "submission" : "standing",
        cageZone: "center",
        isCritical: false,
        statsSnap: snapStats(),
        pos: "경기 종료", callout: isSub ? "SUB WIN!" : "KO / TKO!",
        kind: "result",
        text: `=== 경기 종료: ${winName} 승리 (${method} · ${activeRounds}R ${finClockTxt} · ${finishMoveName}) ===\n옥타곤에 뜨거운 함성이 울려 퍼집니다. ${winName} 선수가 손을 번쩍 들어 승리를 만끽합니다!`
      });
    } else {
      const winActor = winner === "B" ? "B" : "A";
      const winName = winner === "DRAW" ? "무승부" : (winActor === "A" ? nameA : nameB);
      events.push({
        tSec: totalDuration - 10, round: totalRounds, clockSec: 295,
        actor: "A", target: "B",
        actionType: "CROSS", moveName: "종료 직전 난타전", zone: "안면",
        damage: 3, staminaCost: 4, hpA, hpB, stA, stB,
        position: "standing", cageZone: "center", isCritical: false, statsSnap: snapStats(),
        pos: "종료 10초 전 난타전", callout: "10 SECONDS!",
        kind: "hit",
        text: `[${totalRounds}R 04:55] 10초 박자가 울립니다! ${nameA} 선수와 ${nameB} 선수 모두 마지막 힘을 쥐어짜 내며 화끈한 펀치 교환으로 관중들을 기립시킵니다! 공이 울리며 모든 라운드가 종료됩니다!`
      });
      events.push({
        tSec: totalDuration, round: totalRounds, clockSec: 300,
        actor: winActor, target: winActor === "A" ? "B" : "A",
        actionType: "WIN_CELEBRATE", moveName: "공식 채점 발표", zone: "중앙",
        damage: 0, staminaCost: 0, hpA, hpB, stA, stB,
        position: "standing", cageZone: "center", isCritical: false, statsSnap: snapStats(),
        pos: "경기 종료", callout: "DECISION!",
        kind: "result",
        text: `=== 경기 종료: ${winner === "DRAW" ? "무승부 (DRAW)" : `${winName} 판정승 (${method})`} [채점: ${scoreStr}] ===\n세 명의 저지가 채점표를 전달했습니다. ${winner === "DRAW" ? "우열을 가릴 수 없는 명승부로 무승부가 선언됩니다!" : `최종 발표! 승자는 ${winName} 선수입니다!`}`
      });
    }

    // 타임라인을 시간순으로 재정렬하고 정확히 durationSec=900 보장
    events.sort((a, b) => a.tSec - b.tSec);
    if (events.length) events[events.length - 1].tSec = totalDuration;
    return events;
  }

  function buildViewerTimeline(match) {
    const movesDb = (typeof window !== "undefined" && window.MMA_MOVES_150) ? window.MMA_MOVES_150 : [];
    return buildRichTimelineV96(match, movesDb);
  }

  function isPlaybackComplete() {
    if (viewerState.revealed) return true;
    const dur = viewerState.durationSec || 900;
    return viewerState.elapsedSec >= dur - 0.05;
  }

  function getActiveViewerFrame(elapsedSec) {
    const tl = viewerState.timeline;
    if (!tl || !tl.length) {
      return {
        text: "대진 확정 후 2D 픽셀 옥타곤 라이브 시뮬레이션이 재생됩니다.",
        actionType: "IDLE", pos: "대기 중", callout: "", actor: "A", target: "B",
        hpA: 100, hpB: 100, stA: 100, stB: 100, round: 1, clockSec: 0, tSec: 0
      };
    }
    let frame = tl[0];
    for (let i = 0; i < tl.length; i++) {
      if (tl[i].tSec <= elapsedSec) frame = tl[i];
      else break;
    }
    return frame;
  }

  // === v97: image_00b481.jpg 스타일 2.2등신 치비 픽셀 파이터 + 역동적 MMA 키포즈 ===
  function drawPixelFighter(ctx, px, py, app, pose, facing, animPhase, hitFlash, isWinnerCelebrate) {
    const s = facing >= 0 ? 1 : -1;
    const isHeavy = app.build === "HEAVY";
    const torsoW = isHeavy ? 20 : 16;
    const torsoX = -Math.round(torsoW / 2);
    const legW = isHeavy ? 7 : 5;
    const OL = "#09090b";

    const pxRect = (x, y, w, h, col) => {
      ctx.fillStyle = hitFlash ? "#ffffff" : col;
      ctx.fillRect(Math.round(px + (s === 1 ? x : -(x + w))), Math.round(py + y), Math.round(w), Math.round(h));
    };
    const pxBox = (x, y, w, h, col, ol) => {
      const o = ol || OL;
      ctx.fillStyle = hitFlash ? "#ffffff" : o;
      ctx.fillRect(Math.round(px + (s === 1 ? x - 1 : -(x + w + 1))), Math.round(py + y - 1), Math.round(w + 2), Math.round(h + 2));
      ctx.fillStyle = hitFlash ? "#ffffff" : col;
      ctx.fillRect(Math.round(px + (s === 1 ? x : -(x + w))), Math.round(py + y), Math.round(w), Math.round(h));
    };
    const pxRoundedHead = (x, y, w, h, col) => {
      // 둥근 모서리의 굵은 #09090b 아웃라인 치비 헤드
      ctx.fillStyle = hitFlash ? "#ffffff" : OL;
      ctx.fillRect(Math.round(px + (s === 1 ? x : -(x + w))), Math.round(py + y - 1), Math.round(w), Math.round(h + 2));
      ctx.fillRect(Math.round(px + (s === 1 ? x - 1 : -(x + w + 1))), Math.round(py + y + 1), Math.round(w + 2), Math.round(h - 2));
      ctx.fillStyle = hitFlash ? "#ffffff" : col;
      ctx.fillRect(Math.round(px + (s === 1 ? x : -(x + w))), Math.round(py + y), Math.round(w), Math.round(h));
    };

    // v98: 그라운드 하단 누운 포즈 (GROUND_BOT — 수평 매트 밀착)
    if (pose === "GROUND_BOT") {
      ctx.fillStyle = "rgba(15,23,42,0.32)";
      ctx.fillRect(Math.round(px - 28), Math.round(py + 12), 56, 6);
      pxBox(-22, 6, 16, 7, app.shortsBase);
      pxBox(-28, 8, 7, 4, app.skin.shade);
      pxBox(-6, 4, 18, 9, app.skin.base);
      pxRect(-4, 10, 12, 2, app.shortsAccent);
      pxRoundedHead(12, -2, 15, 13, app.skin.base);
      if (app.hairStyle !== "BALD") pxRect(13, -3, 13, 4, app.hairCol.base);
      // 방어 가드 팔
      pxBox(0, -1, 12, 4, app.skin.hi);
      pxBox(10, -3, 6, 6, "#18181b");
      pxRect(10, 1, 6, 2, app.gloveTape || "#ef4444");
      return;
    }

    // v98: 그라운드 상단 파운딩/압박 포즈 (GROUND_TOP)
    if (pose === "GROUND_TOP" || pose === "GNP") {
      const punchDown = Math.sin(animPhase * 12) > 0 ? 5 : -3;
      ctx.fillStyle = "rgba(15,23,42,0.26)";
      ctx.fillRect(Math.round(px - 18), Math.round(py + 9), 36, 5);
      // 무릎 꿇은 하체
      pxBox(-14, 1, 14, 8, app.shortsBase);
      pxBox(-18, 5, 10, 6, app.skin.shade);
      pxBox(-2, 5, 10, 6, app.skin.base);
      // 숙인 상체
      pxBox(-6, -11, 16, 12, app.skin.base);
      pxRoundedHead(2, -25, 16, 15, app.skin.base);
      if (app.hairStyle !== "BALD") pxRect(2, -26, 16, 4, app.hairCol.base);
      // 내리찍는 파운딩 팔
      pxBox(6, -8 + punchDown, 9, 10, app.skin.base);
      pxBox(9, 1 + punchDown, 6, 6, "#18181b");
      pxRect(9, 5 + punchDown, 6, 2, app.gloveTape || "#ef4444");
      return;
    }

    // KO 다운 포즈 (매트 위)
    if (pose === "KO_DOWN") {
      ctx.fillStyle = "rgba(15,23,42,0.32)";
      ctx.fillRect(Math.round(px - 30), Math.round(py + 12), 60, 7);
      pxBox(-22, 5, 16, 8, app.shortsBase);
      pxBox(-28, 7, 7, 5, app.skin.shade);
      pxBox(-6, 3, 18, 10, app.skin.base);
      pxRect(-4, 10, 12, 3, app.shortsAccent);
      pxRoundedHead(12, -4, 16, 15, app.skin.base);
      if (app.hairStyle === "PAPAKHA") {
        pxBox(10, -8, 20, 8, "#e5d5b5");
        pxRect(12, -6, 6, 3, "#f5ecd8");
      } else if (app.hairStyle !== "BALD") {
        pxRect(13, -5, 14, 5, app.hairCol.base);
      }
      // X 눈
      pxRect(18, 2, 2, 1, OL); pxRect(19, 3, 2, 1, OL);
      pxRect(22, 2, 2, 1, OL); pxRect(23, 3, 2, 1, OL);
      return;
    }

    const bob = Math.round(Math.sin(animPhase * 6) * (pose === "STEP" || pose === "IDLE" || pose === "CORNER_WALK" ? 1.5 : 0.7));
    const lean = (pose === "JAB" || pose === "CROSS" || pose === "HOOK" || pose === "TAKEDOWN" || pose === "SPIN_BACKFIST") ? 3
      : (pose === "DODGE" || pose === "SPRAWL" ? -4 : (pose === "GROUND_TOP" || pose === "GNP" ? 4 : 0));
    const crouchY = (pose === "TAKEDOWN" || pose === "GROUND_TOP" || pose === "GNP" || pose === "SUB" || pose === "DODGE" || pose === "SPRAWL") ? 5 : (pose === "FLYING_KNEE" ? -6 : 0);
    const baseY = bob + crouchY;

    // 밝은 옥타곤 매트 위 부드러운 그림자
    const shW = isHeavy ? 34 : 28;
    ctx.fillStyle = "rgba(15,23,42,0.28)";
    ctx.fillRect(Math.round(px - shW / 2), Math.round(py + 19), shW, 4);
    ctx.fillRect(Math.round(px - (shW - 8) / 2), Math.round(py + 22), shW - 8, 2);

    // 1. 짧고 튼튼한 다리 + 검은 발끝
    if (pose === "LOW_KICK") {
      pxBox(torsoX + 1, 9 + baseY, legW, 10, app.skin.shade);
      pxRect(torsoX + 1, 17 + baseY, legW, 2, OL);
      pxBox(2, 7 + baseY, 20, 6, app.skin.base);
      pxRect(17, 7 + baseY, 5, 5, app.skin.hi);
    } else if (pose === "MIDDLE_KICK") {
      pxBox(torsoX + 1, 9 + baseY, legW, 10, app.skin.shade);
      pxRect(torsoX + 1, 17 + baseY, legW, 2, OL);
      pxBox(2, 1 + baseY, 21, 6, app.skin.base);
      pxRect(18, 1 + baseY, 5, 5, app.skin.hi);
    } else if (pose === "HIGH_KICK") {
      pxBox(torsoX + 1, 9 + baseY, legW, 10, app.skin.shade);
      pxRect(torsoX + 1, 17 + baseY, legW, 2, OL);
      pxBox(2, -7 + baseY, 22, 6, app.skin.base);
      pxRect(19, -8 + baseY, 5, 5, app.skin.hi);
    } else if (pose === "KNEE" || pose === "FLYING_KNEE") {
      pxBox(torsoX + 2, 9 + baseY, legW, 10, app.skin.shade);
      pxBox(3, -1 + baseY, 10, 9, app.skin.base);
      pxRect(9, 1 + baseY, 4, 4, app.skin.hi);
    } else {
      const stepOsc = (pose === "STEP" || pose === "CORNER_WALK") ? Math.round(Math.sin(animPhase * 9) * 3) : 0;
      pxBox(torsoX + 1 - stepOsc, 10 + baseY, legW, 9, app.skin.shade);
      pxRect(torsoX + 1 - stepOsc, 17 + baseY, legW, 2, OL);
      pxBox(torsoX + torsoW - legW - 1 + stepOsc, 10 + baseY, legW, 9, app.skin.base);
      pxRect(torsoX + torsoW - legW - 1 + stepOsc, 17 + baseY, legW, 2, OL);
    }

    // 2. 파이트 쇼츠 (굵은 아웃라인 + 국기 밴드/스트라이프/카모)
    pxBox(torsoX + lean, 3 + baseY, torsoW, 8, app.shortsBase);
    pxRect(torsoX + lean, 3 + baseY, torsoW, 2, "#111827");
    if (app.shortsPattern === "STRIPE") {
      pxRect(torsoX + lean + 1, 5 + baseY, 3, 6, app.shortsAccent);
      pxRect(torsoX + lean + torsoW - 4, 5 + baseY, 3, 6, app.shortsAccent);
    } else if (app.shortsPattern === "CAMO") {
      pxRect(torsoX + lean + 2, 6 + baseY, 4, 2, shadeHexV96(app.shortsBase, -38));
      pxRect(torsoX + lean + 8, 7 + baseY, 5, 2, shadeHexV96(app.shortsBase, 30));
      pxRect(torsoX + lean + 3, 8 + baseY, 3, 2, "#1f2937");
    } else if (app.shortsPattern === "FLAG_BAND") {
      pxRect(torsoX + lean, 3 + baseY, torsoW, 2, app.shortsAccent);
      pxRect(torsoX + lean, 9 + baseY, torsoW, 2, app.shortsAccent);
    } else {
      pxRect(torsoX + lean + 2, 6 + baseY, 3, 3, app.shortsAccent);
    }

    // 3. 짧고 다부진 상체 (3톤 근육 셰이딩 + 가슴 타투)
    pxBox(torsoX + lean, -9 + baseY, torsoW, 12, app.skin.base);
    pxRect(torsoX + lean, -9 + baseY, 4, 12, app.skin.shade);
    pxRect(torsoX + lean + torsoW - 5, -7 + baseY, 4, 5, app.skin.hi);
    pxRect(torsoX + lean + 4, -2 + baseY, torsoW - 8, 1, app.skin.shade); // 흉근 라인
    if (app.tattoo === "CHEST" || app.tattoo === "BOTH") {
      pxRect(torsoX + lean + 4, -7 + baseY, 5, 2, "rgba(18,22,30,0.58)");
      pxRect(torsoX + lean + 6, -5 + baseY, 4, 2, "rgba(18,22,30,0.48)");
    }

    // 4. 치비 빅 헤드 (image_00b481.jpg 비율: 약 20x19px + 귀 + 굵은 아웃라인)
    const hw = 20, hh = 19;
    const hx = -10 + lean;
    const hy = -29 + baseY;
    // 귀 (뒤쪽/옆쪽)
    pxBox(hx - 3, hy + 7, 4, 6, app.skin.base);
    pxRect(hx - 2, hy + 9, 2, 2, app.skin.shade);
    pxRoundedHead(hx, hy, hw, hh, app.skin.base);
    // 얼굴 3톤 음영 (왼쪽 섀도, 이마/볼 하이라이트)
    pxRect(hx, hy + 1, 3, hh - 2, app.skin.shade);
    pxRect(hx + 6, hy + 2, 7, 2, app.skin.hi);

    // 헤어스타일 (11종 + 푹신한 베이지 양털 파파카!)
    if (app.hairStyle === "PAPAKHA") {
      pxBox(hx - 4, hy - 9, 28, 12, "#e5d5b5");
      pxBox(hx - 2, hy - 12, 24, 5, "#efe3ca");
      // 푹신한 양털 텍스처 픽셀
      pxRect(hx - 3, hy - 5, 4, 5, "#ccb894");
      pxRect(hx + 2, hy - 9, 4, 3, "#f7efe0");
      pxRect(hx + 9, hy - 8, 5, 3, "#d4c19e");
      pxRect(hx + 16, hy - 10, 4, 3, "#f7efe0");
      pxRect(hx + 20, hy - 4, 3, 5, "#bfa984");
      pxRect(hx + 5, hy - 4, 3, 3, "#bfa984");
      pxRect(hx + 13, hy - 3, 3, 2, "#f7efe0");
    } else if (app.hairStyle === "AFRO") {
      pxBox(hx - 4, hy - 9, 28, 13, app.hairCol.base);
      pxRect(hx - 1, hy - 7, 8, 3, app.hairCol.hi);
      pxRect(hx + 12, hy - 6, 5, 3, app.hairCol.hi);
    } else if (app.hairStyle === "CURLY") {
      pxBox(hx - 1, hy - 6, 22, 8, app.hairCol.base);
      pxRect(hx + 1, hy - 5, 5, 3, app.hairCol.hi);
      pxRect(hx + 10, hy - 4, 5, 3, app.hairCol.hi);
    } else if (app.hairStyle === "LONG_BUN") {
      pxBox(hx - 2, hy - 4, 23, 7, app.hairCol.base);
      pxBox(hx - 7, hy + 1, 6, 6, app.hairCol.base);
      pxRect(hx + 3, hy - 3, 7, 2, app.hairCol.hi);
    } else if (app.hairStyle === "TWOBLOCK" || app.hairStyle === "CROP") {
      pxBox(hx - 1, hy - 4, 22, 8, app.hairCol.base);
      pxRect(hx + 4, hy + 3, 6, 2, app.hairCol.base);
      pxRect(hx + 11, hy + 3, 6, 2, app.hairCol.hi);
    } else if (app.hairStyle === "SLICKBACK") {
      pxBox(hx - 2, hy - 4, 22, 7, app.hairCol.base);
      pxRect(hx + 4, hy - 3, 10, 2, app.hairCol.hi);
    } else if (app.hairStyle === "SPIKY") {
      pxBox(hx - 1, hy - 3, 22, 6, app.hairCol.base);
      pxRect(hx + 2, hy - 7, 4, 4, app.hairCol.base);
      pxRect(hx + 10, hy - 8, 4, 5, app.hairCol.hi);
    } else if (app.hairStyle === "FADE") {
      // image_00b481.jpg 스타일 페이드 헤어
      pxBox(hx, hy - 3, 20, 6, app.hairCol.base);
      pxRect(hx + 1, hy + 3, 3, 4, "rgba(25,22,20,0.62)");
      pxRect(hx + 1, hy + 7, 2, 3, "rgba(25,22,20,0.35)");
      pxRect(hx + 4, hy - 2, 6, 2, app.hairCol.hi);
    } else if (app.hairStyle === "SHORT" || app.hairStyle === "BUZZ") {
      pxBox(hx, hy - 2, 20, app.hairStyle === "BUZZ" ? 4 : 6, app.hairCol.base);
      pxRect(hx + 3, hy - 1, 7, 2, app.hairCol.hi);
    } else {
      // BALD 광택 포인트
      pxRect(hx + 6, hy + 1, 6, 2, app.skin.hi);
    }

    // 눈 / 날카로운 눈썹 / 흰자 광택 (image_00b481.jpg 시그니처 표정)
    const isAngry = ["JAB","CROSS","HOOK","UPPERCUT","SPIN_BACKFIST","LOW_KICK","MIDDLE_KICK","HIGH_KICK","KNEE","FLYING_KNEE","ELBOW","TAKEDOWN","GNP","SUB"].includes(pose);
    const eyeY = hy + 8;
    if (hitFlash) {
      pxRect(hx + 6, eyeY + 1, 4, 2, OL);
      pxRect(hx + 13, eyeY + 1, 4, 2, OL);
    } else {
      // 흰자 + 진한 눈동자 + 1px 하이라이트
      pxRect(hx + 6, eyeY, 4, 4, "#ffffff");
      pxRect(hx + 13, eyeY, 4, 4, "#ffffff");
      pxRect(hx + 8, eyeY + 1, 2, 3, "#0b0d12");
      pxRect(hx + 15, eyeY + 1, 2, 3, "#0b0d12");
      pxRect(hx + 7, eyeY + 1, 1, 1, "#f8fafc");
      pxRect(hx + 14, eyeY + 1, 1, 1, "#f8fafc");
      // 날카로운 눈썹
      const bH = app.browStyle === "THICK" ? 2 : 2;
      pxRect(hx + 5, isAngry ? eyeY - 2 : eyeY - 3, 5, bH, "#0f0e13");
      pxRect(hx + 12, isAngry ? eyeY - 2 : eyeY - 3, 5, bH, "#0f0e13");
      if (isAngry) {
        pxRect(hx + 9, eyeY - 1, 2, 1, "#0f0e13");
        pxRect(hx + 12, eyeY - 1, 2, 1, "#0f0e13");
      }
    }

    // 6종 수염 (NONE / STUBBLE / FULL / CHINSTRAP / GOATEE / MUSTACHE)
    if (app.beard === "FULL") {
      pxRect(hx + 2, hy + 13, 17, 6, app.hairCol.base);
      pxRect(hx + 1, hy + 10, 3, 5, app.hairCol.base);
      pxRect(hx + 7, hy + 14, 6, 2, app.skin.base); // 입 주변 살결
      pxRect(hx + 8, hy + 15, 4, 1, "#1f1410");
    } else if (app.beard === "CHINSTRAP") {
      pxRect(hx + 1, hy + 10, 3, 7, "#111015");
      pxRect(hx + 3, hy + 16, 15, 3, "#111015");
      pxRect(hx + 16, hy + 13, 3, 5, "#111015");
      pxRect(hx + 8, hy + 15, 5, 1, "#1f1410");
    } else if (app.beard === "GOATEE") {
      pxRect(hx + 7, hy + 14, 7, 5, app.hairCol.base);
      pxRect(hx + 9, hy + 15, 3, 1, app.skin.base);
    } else if (app.beard === "MUSTACHE") {
      pxRect(hx + 6, hy + 13, 9, 2, app.hairCol.base);
    } else if (app.beard === "STUBBLE") {
      pxRect(hx + 3, hy + 14, 15, 4, "rgba(25,20,18,0.42)");
      pxRect(hx + 8, hy + 15, 4, 1, "#2a1f1a");
    } else {
      // 기본 입매
      pxRect(hx + 9, hy + 15, 4, 1, "#5c3322");
    }

    // 5. 청키 블랙/컬러 MMA 글러브 + 흰/코너 손목 테이핑
    const drawGlove = (gx, gy) => {
      pxBox(gx, gy, 7, 7, "#18181b");
      pxRect(gx + 1, gy + 1, 2, 2, "#52525b"); // 너클 광택
      pxRect(gx, gy + 5, 7, 2, app.gloveTape || "#f8fafc");
    };
    const armInk = (ax, ay, aw, ah) => {
      if (app.tattoo === "ARMS" || app.tattoo === "BOTH") {
        pxRect(ax + 1, ay + 1, Math.max(2, aw - 3), Math.max(2, ah - 2), "rgba(20,24,34,0.55)");
      }
    };

    if (pose === "WIN_CELEBRATE" || isWinnerCelebrate) {
      pxBox(-14 + lean, -25 + baseY, 5, 16, app.skin.shade);
      armInk(-14 + lean, -23 + baseY, 5, 10);
      drawGlove(-15 + lean, -31 + baseY);
      pxBox(9 + lean, -26 + baseY, 5, 17, app.skin.base);
      armInk(9 + lean, -24 + baseY, 5, 10);
      drawGlove(8 + lean, -32 + baseY);
    } else if (pose === "JAB") {
      pxBox(7 + lean, -10 + baseY, 17, 5, app.skin.base);
      armInk(9 + lean, -10 + baseY, 9, 5);
      drawGlove(22 + lean, -11 + baseY);
      drawGlove(0 + lean, -6 + baseY);
    } else if (pose === "CROSS" || pose === "HOOK" || pose === "SPIN_BACKFIST") {
      pxBox(5 + lean, -12 + baseY, 21, 6, app.skin.base);
      armInk(7 + lean, -12 + baseY, 11, 6);
      drawGlove(23 + lean, -13 + baseY);
      drawGlove(-3 + lean, -7 + baseY);
    } else if (pose === "UPPERCUT") {
      pxBox(6 + lean, -20 + baseY, 7, 15, app.skin.base);
      drawGlove(9 + lean, -26 + baseY);
      drawGlove(-3 + lean, -6 + baseY);
    } else if (pose === "ELBOW") {
      pxBox(7 + lean, -13 + baseY, 13, 6, app.skin.base);
      pxRect(17 + lean, -12 + baseY, 4, 4, app.skin.hi);
      drawGlove(1 + lean, -7 + baseY);
    } else if (pose === "GUARD") {
      pxBox(4 + lean, -19 + baseY, 6, 12, app.skin.base);
      drawGlove(6 + lean, -23 + baseY);
      drawGlove(0 + lean, -20 + baseY);
    } else if (pose === "TAKEDOWN" || pose === "CLINCH" || pose === "SUB" || pose === "SPRAWL") {
      pxBox(6 + lean, -8 + baseY, 14, 5, app.skin.base);
      drawGlove(18 + lean, -9 + baseY);
      pxBox(4 + lean, -2 + baseY, 13, 5, app.skin.shade);
      drawGlove(16 + lean, -3 + baseY);
    } else if (pose === "GNP") {
      const punchDown = Math.sin(animPhase * 12) > 0 ? 4 : -4;
      pxBox(6 + lean, -8 + baseY + punchDown, 10, 10, app.skin.base);
      drawGlove(11 + lean, 1 + baseY + punchDown);
      drawGlove(-1 + lean, -8 + baseY);
    } else {
      const gBob = Math.round(Math.sin(animPhase * 5) * 1.2);
      drawGlove(8 + lean, -10 + baseY + gBob);
      drawGlove(-2 + lean, -6 + baseY - gBob);
    }
  }

  function drawPixelOctagonArena(ctx, w, h, elapsedSec) {
    // image_00b481.jpg 스타일: 어두운 아레나 + 상단 스포트라이트 + 짙은 철조망 + 밝은 라이트 그레이 옥타곤 매트!
    ctx.fillStyle = "#0b0f19";
    ctx.fillRect(0, 0, w, h);

    // 상단 스포트라이트 블록들
    for (let x = 28; x < w - 20; x += 64) {
      const pulse = 0.72 + Math.sin(elapsedSec * 1.5 + x) * 0.14;
      ctx.fillStyle = `rgba(226, 232, 240, ${0.14 * pulse})`;
      ctx.fillRect(x - 10, 4, 24, 14);
      ctx.fillStyle = `rgba(248, 250, 252, ${0.65 * pulse})`;
      ctx.fillRect(x - 3, 7, 8, 6);
    }

    const cx = w / 2;
    const matTopY = 66;
    const matBotY = h - 14;

    // 짙은 철조망(케이지 메쉬) 배경
    ctx.fillStyle = "#111622";
    ctx.fillRect(0, 22, w, matTopY - 22 + 12);
    ctx.fillStyle = "#1e273a";
    for (let y = 26; y < matTopY + 10; y += 6) {
      for (let x = ((y / 6) % 2 === 0 ? 0 : 4); x < w; x += 8) {
        ctx.fillRect(x, y, 4, 3);
      }
    }
    // 상단 스틸 레일
    ctx.fillStyle = "#334155";
    ctx.fillRect(0, 22, w, 4);
    ctx.fillStyle = "#475569";
    ctx.fillRect(0, 22, w, 1);

    // 코너 패드 (v98 통일: 왼쪽 = RED #dc2626, 오른쪽 = BLUE #2563eb)
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(14, 26, 10, matTopY - 12);
    ctx.fillStyle = "#2563eb";
    ctx.fillRect(w - 24, 26, 10, matTopY - 12);

    // 밝은 라이트 그레이 옥타곤 매트 (캐릭터 시인성 극대화!)
    ctx.beginPath();
    ctx.moveTo(0, matTopY + 14);
    ctx.lineTo(cx - 118, matTopY);
    ctx.lineTo(cx + 118, matTopY);
    ctx.lineTo(w, matTopY + 14);
    ctx.lineTo(w, matBotY - 14);
    ctx.lineTo(cx + 124, matBotY);
    ctx.lineTo(cx - 124, matBotY);
    ctx.lineTo(0, matBotY - 14);
    ctx.closePath();
    ctx.fillStyle = "#d9dee6";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#1e293b";
    ctx.stroke();

    // 매트 중앙 조명 하이라이트 타원
    ctx.fillStyle = "#e8edf3";
    ctx.beginPath();
    ctx.ellipse(cx, (matTopY + matBotY) / 2 + 4, 130, 38, 0, 0, Math.PI * 2);
    ctx.fill();

    // 은은한 옥타곤 로고 링
    ctx.strokeStyle = "rgba(15,23,42,0.14)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, (matTopY + matBotY) / 2 + 6, 56, 20, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(15,23,42,0.16)";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "center";
    ctx.fillText("BNBC OCTAGON", cx, (matTopY + matBotY) / 2 + 9);

    // 하단 케이지 프론트 테두리
    ctx.fillStyle = "#090d16";
    ctx.fillRect(0, matBotY, w, h - matBotY);
  }

  function drawOctagonFrame(canvas, frame, elapsedSec, match) {
    if (!canvas || !canvas.getContext) return;
    const ctx = canvas.getContext("2d");
    const cw = canvas.width;
    const ch = canvas.height;
    const lw = 380, lh = 210;
    if (!drawOctagonFrame._buf) {
      drawOctagonFrame._buf = document.createElement("canvas");
      drawOctagonFrame._buf.width = lw;
      drawOctagonFrame._buf.height = lh;
    }
    const buf = drawOctagonFrame._buf;
    const bctx = buf.getContext("2d");
    bctx.imageSmoothingEnabled = false;

    const action = (frame && frame.actionType) || "IDLE";
    const actor = (frame && frame.actor) || "A";
    const position = (frame && frame.position) || "standing";
    const cageZone = (frame && frame.cageZone) || "center";
    const isCritical = Boolean(frame && (frame.isCritical || action === "CRITICAL" || action === "ROCKED" || action === "KNOCKDOWN"));
    const isGroundState = ["ground", "guard", "half_guard", "mount", "back", "submission", "gnp"].includes(position) || action === "GNP" || action === "SUB";
    const isCageState = ["cage", "clinch_cage", "wall_wrestle"].includes(position) || cageZone !== "center";
    const isStrike = ["JAB","CROSS","HOOK","UPPERCUT","SPIN_BACKFIST","LOW_KICK","MIDDLE_KICK","HIGH_KICK","KNEE","FLYING_KNEE","ELBOW","GNP","CRITICAL","ROCKED"].includes(action);
    const isHeavyHit = isCritical || (isStrike && ((frame && frame.damage) || 0) >= 6);
    const tickAge = Math.max(0, elapsedSec - ((frame && frame.tSec) || 0));

    // 카메라 쉐이크 (강타/치명타/케이지 충돌 순간!)
    let shakeX = 0, shakeY = 0;
    if (isHeavyHit && tickAge < 0.55) {
      const mag = (1 - tickAge / 0.55) * (isCritical ? 6 : 3.5);
      shakeX = Math.round(Math.sin(elapsedSec * 95) * mag);
      shakeY = Math.round(Math.cos(elapsedSec * 115) * mag);
    } else if (isCageState && tickAge < 0.45) {
      shakeX = Math.round(Math.sin(elapsedSec * 70) * 2);
    }

    bctx.save();
    bctx.translate(shakeX, shakeY);
    drawPixelOctagonArena(bctx, lw, lh, elapsedSec);

    // v98: LEFT = RED (#ef4444), RIGHT = BLUE (#3b82f6)
    const fA = (match && match.sideA && match.sideA.fighter) || { id: "A", name: "RED", flag: "🇰🇷", countryColor: "#dc2626" };
    const fB = (match && match.sideB && match.sideB.fighter) || { id: "B", name: "BLUE", flag: "🇺🇸", countryColor: "#2563eb" };
    const appA = generatePixelAppearance(fA, "A");
    const appB = generatePixelAppearance(fB, "B", appA);

    let cx = lw / 2;
    let baseY = 148;
    // 케이지 벽면 상태: 실제 좌/우/상단 벽면으로 이동
    if (isCageState) {
      if (cageZone === "left") cx = 86;
      else if (cageZone === "right") cx = lw - 86;
      else if (cageZone === "top") baseY = 112;
      // 철조망 진동 하이라이트
      bctx.fillStyle = "rgba(255,255,255,0.08)";
      if (cageZone === "left") bctx.fillRect(0, 24, 18, lh - 40);
      else if (cageZone === "right") bctx.fillRect(lw - 18, 24, 18, lh - 40);
      else bctx.fillRect(0, 24, lw, 46);
    }

    const complete = isPlaybackComplete();
    const winnerSide = (match && match.result && match.result.winner) || "DRAW";
    const methodStr = String((match && match.result && match.result.method) || "").toUpperCase();
    const isFinish = methodStr.includes("KO") || methodStr.includes("TKO") || methodStr.includes("SUB");
    const isClose = isGroundState || ["CLINCH", "TAKEDOWN", "SUB", "GNP", "SPRAWL"].includes(action);

    const phase = isCritical && tickAge < 0.08 ? Math.floor(elapsedSec) : elapsedSec * 1.6;
    let dist = 54 + Math.sin(phase * 1.3) * 10;
    if (isGroundState) dist = 4;
    else if (isStrike) dist = 25;
    else if (isClose) dist = 16;
    if (complete && isFinish) dist = 42;

    const lunge = isStrike && !isGroundState ? 6 : 0;
    const ax = cx - dist + (actor === "A" ? lunge : 0);
    const bx = cx + dist - (actor === "B" ? lunge : 0);
    const ay = isGroundState ? baseY + (actor === "A" ? -2 : 10) : baseY;
    const by = isGroundState ? baseY + (actor === "B" ? -2 : 10) : baseY;

    let poseA = "IDLE", poseB = "IDLE";
    let flashA = false, flashB = false;

    if (complete) {
      if (isFinish && winnerSide === "A") { poseA = "WIN_CELEBRATE"; poseB = "KO_DOWN"; }
      else if (isFinish && winnerSide === "B") { poseA = "KO_DOWN"; poseB = "WIN_CELEBRATE"; }
      else if (winnerSide === "A") { poseA = "WIN_CELEBRATE"; poseB = "IDLE"; }
      else if (winnerSide === "B") { poseA = "IDLE"; poseB = "WIN_CELEBRATE"; }
    } else if (isGroundState) {
      // 그라운드: 하단 수평 누움(GROUND_BOT) + 상단 파운딩/서브미션(GROUND_TOP/SUB)
      if (actor === "A") {
        poseA = action === "SUB" ? "SUB" : "GROUND_TOP";
        poseB = "GROUND_BOT";
        flashB = tickAge < 0.16 && (frame.damage || 0) > 0;
      } else {
        poseB = action === "SUB" ? "SUB" : "GROUND_TOP";
        poseA = "GROUND_BOT";
        flashA = tickAge < 0.16 && (frame.damage || 0) > 0;
      }
    } else {
      const strikePose = action === "CRITICAL" ? "HOOK" : (action === "ROCKED" ? "CROSS" : action);
      if (actor === "A") {
        poseA = strikePose;
        poseB = isCritical ? "KO_DOWN" : (isStrike ? "GUARD" : (action === "TAKEDOWN" ? "SPRAWL" : "STEP"));
        flashB = isStrike && tickAge < 0.18 && (frame.damage || 0) > 0;
      } else {
        poseB = strikePose;
        poseA = isCritical ? "KO_DOWN" : (isStrike ? "GUARD" : (action === "TAKEDOWN" ? "SPRAWL" : "STEP"));
        flashA = isStrike && tickAge < 0.18 && (frame.damage || 0) > 0;
      }
    }

    // 치명타 배경 플래시
    if (!complete && isCritical && tickAge < 0.18) {
      bctx.fillStyle = "rgba(239, 68, 68, 0.22)";
      bctx.fillRect(0, 0, lw, lh);
    }

    if (actor === "A") {
      drawPixelFighter(bctx, bx, by, appB, poseB, -1, phase + 1.2, flashB, false);
      drawPixelFighter(bctx, ax, ay, appA, poseA, 1, phase, flashA, false);
    } else {
      drawPixelFighter(bctx, ax, ay, appA, poseA, 1, phase, flashA, false);
      drawPixelFighter(bctx, bx, by, appB, poseB, -1, phase + 1.2, flashB, false);
    }

    // 임팩트 픽셀 스타 / 스파크 / 충격파 링 / 땀방울
    if (!complete && isStrike && (frame.damage || 0) > 0 && tickAge < 0.85) {
      const ix = actor === "A" ? bx - 5 : ax + 5;
      const iy = baseY - 20;
      // 충격파 링
      const ringR = Math.round(4 + tickAge * 18);
      bctx.strokeStyle = `rgba(251,191,36,${Math.max(0, 0.85 - tickAge)})`;
      bctx.lineWidth = 2;
      bctx.beginPath();
      bctx.arc(ix, iy, ringR, 0, Math.PI * 2);
      bctx.stroke();
      // 스파크 & 땀방울
      for (let i = 0; i < 8; i++) {
        const ang = (Math.PI * 2 * i) / 8 + elapsedSec * 3;
        const rad = 5 + (tickAge * 20) % 14;
        bctx.fillStyle = i % 3 === 0 ? "#fbbf24" : (i % 3 === 1 ? "#38bdf8" : "#ffffff");
        bctx.fillRect(Math.round(ix + Math.cos(ang) * rad), Math.round(iy + Math.sin(ang) * rad), 2, 2);
      }
    }

    bctx.restore();

    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(buf, 0, 0, cw, ch);

    // Return normalized overlay coordinates (0~100%) for crisp HTML DOM tags
    drawOctagonFrame._lastOverlay = {
      axPct: (ax / lw) * 100,
      ayPct: ((ay - 44) / lh) * 100,
      bxPct: (bx / lw) * 100,
      byPct: ((by - 44) / lh) * 100,
      nameA: `${fA.flag ? fA.flag + " " : ""}${fA.name || "RED"}`,
      nameB: `${fB.flag ? fB.flag + " " : ""}${fB.name || "BLUE"}`,
      callout: (frame && frame.callout) || "",
      isCritical: Boolean(frame && frame.isCritical),
      position: (frame && frame.position) || "standing",
      cageZone: (frame && frame.cageZone) || "center",
      posLabel: (frame && frame.pos) || "스탠딩 거리전"
    };
  }

  function formatLogHtmlV97(text, match) {
    let html = escapeHtmlV97(text || "");
    // 타임스탬프 강조
    html = html.replace(/\[(\d+R\s+\d{2}:\d{2}|\d{2}:\d{2})\]/g, '<span class="log-ts">[$1]</span>');
    // 코너 A/B 이름 하이라이트
    const nameA = (match && match.sideA && match.sideA.fighter && match.sideA.fighter.name) || "";
    const nameB = (match && match.sideB && match.sideB.fighter && match.sideB.fighter.name) || "";
    if (nameA) {
      const escA = escapeHtmlV97(nameA).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      html = html.replace(new RegExp(escA, "g"), `<span class="log-corner-a">${escapeHtmlV97(nameA)}</span>`);
    }
    if (nameB) {
      const escB = escapeHtmlV97(nameB).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      html = html.replace(new RegExp(escB, "g"), `<span class="log-corner-b">${escapeHtmlV97(nameB)}</span>`);
    }
    // KO / 서브미션 / 시그니처 하이라이트
    html = html.replace(/(KO\s*\/\s*TKO|TKO|KO|결정적 순간!|폭발적으로|정통으로 꽂힙니다!!)/g, '<span class="log-hl-ko">$1</span>');
    html = html.replace(/(탭아웃!!|서브미션|그립을 깊숙이 잠급니다!|승리)/g, '<span class="log-hl-sub">$1</span>');
    return html.replace(/\n/g, "<br>");
  }

  function syncLogToElapsed(elapsedSec) {
    if (!containerEl || activeSubTab !== "fight") return;
    const box = containerEl.querySelector("#mma-live-log");
    const metaEl = containerEl.querySelector("#mma-log-meta");
    if (!box) return;
    const tl = viewerState.timeline || [];
    if (!tl.length) return;

    let visibleCount = 0;
    let totalChars = 0;
    for (let i = 0; i < tl.length; i++) {
      if (tl[i].tSec <= elapsedSec + 0.01) {
        visibleCount = i + 1;
        totalChars += (tl[i].text || "").length;
      } else break;
    }
    if (metaEl) {
      const pct = Math.min(100, Math.round((elapsedSec / (viewerState.durationSec || 900)) * 100));
      metaEl.textContent = isPlaybackComplete()
        ? `중계 완료 · ${visibleCount}/${tl.length} 이벤트 · 총 ${totalChars.toLocaleString()}자`
        : `LIVE ${pct}% · ${visibleCount}/${tl.length} 이벤트 · 누적 ${totalChars.toLocaleString()}자 (결과 비공개)`;
    }
    if (visibleCount === renderedLogCount) return;
    if (renderedLogCount < 0 || visibleCount < renderedLogCount) {
      box.innerHTML = "";
      renderedLogCount = 0;
    }
    const match = viewerState.match;
    for (let i = renderedLogCount; i < visibleCount; i++) {
      const ev = tl[i];
      const div = document.createElement("div");
      const cls = ev.kind || classifyLogLine(ev.text || "");
      div.className = `mma-log-line ${cls}`;
      div.innerHTML = formatLogHtmlV97(ev.text || "", match);
      box.appendChild(div);
    }
    renderedLogCount = visibleCount;
    box.scrollTop = box.scrollHeight;
  }

  function updateViewerDom() {
    if (!containerEl || activeSubTab !== "fight") return;
    const canvas = containerEl.querySelector("#mma-octagon-canvas");
    const roundEl = containerEl.querySelector("#mma-oct-round");
    const clockEl = containerEl.querySelector("#mma-oct-clock-txt");
    const posEl = containerEl.querySelector("#mma-oct-pos");
    const tickerEl = containerEl.querySelector("#mma-oct-ticker");
    const hpAEl = containerEl.querySelector("#mma-hp-a");
    const hpBEl = containerEl.querySelector("#mma-hp-b");
    const stAEl = containerEl.querySelector("#mma-st-a");
    const stBEl = containerEl.querySelector("#mma-st-b");
    const wedEl = containerEl.querySelector("#mma-wed-countdown");

    const wed = getWedLiveClockState();
    if (wedEl) wedEl.textContent = wed.countdownLabel;

    if (viewerState.mode === "LIVE" && wed.isLive) {
      viewerState.elapsedSec = wed.elapsedSec;
    }

    const rInfo = mapElapsedToRound(viewerState.elapsedSec);
    const frame = getActiveViewerFrame(viewerState.elapsedSec);
    const complete = isPlaybackComplete();

    if (roundEl) roundEl.textContent = complete ? "경기 종료 · FINAL" : ((viewerState.mode === "LIVE" && wed.isLive ? "● LIVE · " : "● LIVE 재생 · ") + rInfo.label);
    if (clockEl) clockEl.textContent = rInfo.clockText;
    if (posEl) posEl.textContent = frame.pos || "스탠딩 거리전";
    if (tickerEl) tickerEl.textContent = (frame.text || "").split("\n")[0];
    if (hpAEl) hpAEl.style.width = `${frame.hpA}%`;
    if (hpBEl) hpBEl.style.width = `${frame.hpB}%`;
    if (stAEl) stAEl.style.width = `${frame.stA}%`;
    if (stBEl) stBEl.style.width = `${frame.stB}%`;
    if (canvas) {
      drawOctagonFrame(canvas, frame, viewerState.elapsedSec, viewerState.match);
      const ov = drawOctagonFrame._lastOverlay;
      if (ov) {
        const tagA = containerEl.querySelector("#mma-tag-a");
        const tagB = containerEl.querySelector("#mma-tag-b");
        const callEl = containerEl.querySelector("#mma-oct-callout");
        const posChipEl = containerEl.querySelector("#mma-oct-pos-chip");
        if (tagA) {
          tagA.textContent = ov.nameA;
          tagA.style.left = `${Math.max(10, Math.min(90, ov.axPct))}%`;
          tagA.style.top = `${Math.max(14, Math.min(82, ov.ayPct))}%`;
        }
        if (tagB) {
          tagB.textContent = ov.nameB;
          tagB.style.left = `${Math.max(10, Math.min(90, ov.bxPct))}%`;
          tagB.style.top = `${Math.max(14, Math.min(82, ov.byPct))}%`;
        }
        if (callEl) {
          callEl.textContent = ov.callout || "";
          const isFin = /KO|TAP|SUB|DECISION/.test(ov.callout || "");
          callEl.className = `mma-oct-callout${ov.callout ? " show" : ""}${ov.isCritical ? " critical" : (isFin ? " finish" : "")}`;
        }
        if (posChipEl) {
          const isGr = ["ground","guard","half_guard","mount","back","submission","gnp"].includes(ov.position);
          const isCg = ["cage","clinch_cage","wall_wrestle"].includes(ov.position) || ov.cageZone !== "center";
          posChipEl.textContent = ov.posLabel;
          posChipEl.className = `mma-oct-pos-chip${isGr ? " ground" : (isCg ? " cage" : "")}`;
        }
      }
    }

    // v98: Live Stats Sync (zero spoiler — cumulative up to active frame)
    const st = (frame && frame.statsSnap) || { sigA: 0, sigB: 0, tdA: 0, tdB: 0, tdAttA: 0, tdAttB: 0, ctrlSecA: 0, ctrlSecB: 0, kdA: 0, kdB: 0 };
    const setTxt = (id, val) => { const el = containerEl.querySelector(id); if (el) el.textContent = val; };
    setTxt("#mma-ls-sig-a", String(st.sigA || 0));
    setTxt("#mma-ls-sig-b", String(st.sigB || 0));
    setTxt("#mma-ls-td-a", `${st.tdA || 0}/${st.tdAttA || 0}`);
    setTxt("#mma-ls-td-b", `${st.tdB || 0}/${st.tdAttB || 0}`);
    setTxt("#mma-ls-ctrl-a", fmtMMSS(st.ctrlSecA || 0));
    setTxt("#mma-ls-ctrl-b", fmtMMSS(st.ctrlSecB || 0));
    setTxt("#mma-ls-kd-a", String(st.kdA || 0));
    setTxt("#mma-ls-kd-b", String(st.kdB || 0));

    // v98: Round Bell Banner
    const totalR = (viewerState.match && viewerState.match.totalRounds) || 3;
    if (viewerState.timeline && viewerState.timeline.length && !complete) {
      if (rInfo.isBreak) {
        triggerBellBannerV98(`brk_${rInfo.round}`, `🔔 ${rInfo.round}R 종료!`, "end");
      } else if (rInfo.clockSec <= 4) {
        const isFinal = rInfo.round === totalR;
        triggerBellBannerV98(`rnd_${rInfo.round}`, isFinal ? `🔔 FINAL ROUND! (${rInfo.round}R)` : `🔔 ${rInfo.round}R 시작!`, "start");
      }
    }
    const bellEl = containerEl.querySelector("#mma-bell-banner");
    if (bellEl) {
      const showBell = Date.now() < bellBannerUntilMs && bellBannerText;
      bellEl.textContent = showBell ? bellBannerText : "";
      bellEl.className = `mma-bell-banner${showBell ? " show" : ""}`;
    }

    syncLogToElapsed(viewerState.elapsedSec);

    // 스포일러 해제는 정확히 최종 시점 도달 시 1회만 DOM 갱신
    if (complete && !lastSpoilerRevealed && viewerState.match && viewerState.match.result) {
      lastSpoilerRevealed = true;
      viewerState.revealed = true;
      saveActiveMatchStateV98(viewerState.match, { isCompleted: true, lastSpeed: viewerState.speed });
      saveMatchToHistoryV98(viewerState.match);
      render();
    }
  }

  function ensureViewerLoop() {
    clearInterval(viewerTimer);
    viewerState.lastTickMs = Date.now();
    viewerTimer = setInterval(() => {
      const now = Date.now();
      const dt = Math.max(0, (now - viewerState.lastTickMs) / 1000);
      viewerState.lastTickMs = now;
      if (activeSubTab !== "fight") return;
      if (viewerState.mode === "REPLAY" && !viewerState.paused && viewerState.timeline.length) {
        viewerState.elapsedSec = Math.min(viewerState.durationSec, viewerState.elapsedSec + dt * viewerState.speed);
      }
      updateViewerDom();
    }, 120);
  }

  function createDefaultStore(userInfo) {
    const { moves, gacha, pvp } = getEngines();
    const userId = (userInfo && userInfo.userId) || "user_local";
    const displayName = (userInfo && userInfo.displayName) || "내 옥타곤 짐";
    const weekKey = gacha.getIsoWeekKey(new Date());

    function makeGymAccount(name, starterLightGrade, starterHeavyGrade) {
      const acc = gacha.createAccountState();
      pvp.ensureAccountPvpFields(acc);
      acc.gymName = name;
      acc.sponsor = { name: "동네 정육점 후원", baseWeekly: 70, type: "safe" };
      const fL = gacha.generateFighter({ weightClass: "LIGHT", gradeCode: starterLightGrade, movesDb: moves });
      const fH = gacha.generateFighter({ weightClass: "HEAVY", gradeCode: starterHeavyGrade, movesDb: moves });
      pvp.ensureFighterPvpFields(fL);
      pvp.ensureFighterPvpFields(fH);
      acc.roster.LIGHT.push(fL);
      acc.roster.HEAVY.push(fH);
      return acc;
    }

    const accounts = {};
    accounts[userId] = makeGymAccount(displayName, "LOCAL", "LOCAL");
    accounts[userId].tickets = 10;
    accounts["rival_tiger"] = makeGymAccount("호랑이 탑팀", "UNDERCARD", "LOCAL");
    accounts["rival_viper"] = makeGymAccount("바이퍼 MMA", "LOCAL", "UNDERCARD");
    accounts["rival_iron"]  = makeGymAccount("아이언 케이지", "UNDERCARD", "UNDERCARD");

    const league = pvp.createLeagueState(1);
    const myFirst = accounts[userId].roster.LIGHT[0];

    return {
      currentUserId: userId, weekKey, league, accounts,
      weeklyEntries: [], weeklyMatchups: [],
      uiWeekly: createWeeklyUiState(league.currentWeek, myFirst ? myFirst.id : null, accounts[userId])
    };
  }

  function createWeeklyUiState(weekNum, selectedFighterId, acc) {
    const { content } = getEngines();
    const allF = getMyFighters(acc);
    const ev = content.pickWeeklyDramaEvent(`W${weekNum}_${acc.gymName}`, allF) || content.DRAMA_EVENTS[0];
    const emIdx = (weekNum * 7 + allF.length) % content.EMERGENCY_MATCH_MISSIONS.length;
    return {
      phase: "CAMP", selectedFighterId, scoutingBonus: 0, isRivalMatch: false,
      dramaEventId: ev.id, dramaDone: false, dramaResultText: "",
      emergencyMissionId: content.EMERGENCY_MATCH_MISSIONS[emIdx].id,
      emergencyCleared: false, lastSettlementReport: null
    };
  }

  function persist() {
    if (bridge && typeof bridge.saveState === "function") {
      try { bridge.saveState(store); } catch (e) { console.error("[MMAGymUI] bridge.saveState 오류:", e); }
    }
    try { localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(store)); } catch (e) {}
  }

  function loadInitialStore() {
    const userInfo = bridge && typeof bridge.getCurrentUser === "function" ? bridge.getCurrentUser() : null;
    if (bridge && typeof bridge.loadState === "function") {
      try {
        const loaded = bridge.loadState(userInfo && userInfo.userId);
        if (loaded && loaded.accounts && loaded.league) return loaded;
      } catch (e) { console.error("[MMAGymUI] bridge.loadState 오류:", e); }
    }
    try {
      const raw = localStorage.getItem(LOCAL_STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.accounts && parsed.league) return parsed;
      }
    } catch (e) {}
    return createDefaultStore(userInfo);
  }

  const actions = {
    switchTab(tab) {
      activeSubTab = tab;
      render();
      if (tab === "fight") ensureViewerLoop();
    },
    setGachaBanner(wc) { gachaBannerWeight = wc; render(); },

    runGacha(mode, payMode) {
      if (!checkAuthForMutation()) return;
      const { moves, gacha } = getEngines();
      const me = getMe();
      const res = gacha.pullFighters(me, me, { mode, payMode, weightClass: gachaBannerWeight, movesDb: moves });
      if (!res.ok) { showToast(res.message); return; }
      me.checkedInThisWeek = true;
      saveWeeklyPullLedgerV98(me);
      persist(); render();
      const top = res.pulled.some(f => f.grade === "BLACK") ? "★ BLACK(0.3%) 등장!!" :
                  res.pulled.some(f => f.potentialTag === "BLACK_POTENTIAL") ? "★ 메인카드 [블랙급 잠재력] 등장!" :
                  `${res.pulled.length}명 스카우트 완료!`;
      showToast(top);
    },

    trayToRoster(trayId, replaceId) {
      if (!checkAuthForMutation()) return;
      const { gacha, pvp } = getEngines();
      const me = getMe();
      const res = gacha.assignFromTrayToRoster(me, trayId, replaceId || null);
      if (!res.ok) { showToast(res.message); return; }
      pvp.ensureFighterPvpFields(res.fighter);
      if (!store.uiWeekly.selectedFighterId) store.uiWeekly.selectedFighterId = res.fighter.id;
      persist(); render();
      showToast(`${res.fighter.flag || ""} ${res.fighter.name} 로스터 편입 완료!`);
    },

    trayToBench(trayId) {
      if (!checkAuthForMutation()) return;
      const { gacha, pvp } = getEngines();
      const me = getMe();
      const res = gacha.moveTrayToBench(me, trayId);
      if (!res.ok) { showToast(res.message); return; }
      pvp.ensureFighterPvpFields(res.fighter);
      persist(); render();
      showToast(`${res.fighter.name} 보류함(유지비 0원)으로 이동!`);
    },

    dismantleTray() {
      if (!checkAuthForMutation()) return;
      const { gacha } = getEngines();
      const me = getMe();
      if (!me.pendingTray.length) return;
      const res = gacha.dismantleRemainingTray(me, []);
      persist(); render();
      showToast(`${res.dismantledCount}명 방출 → 단련 교재 +${res.gainedExp} 획득!`);
    },

    swapBenchToRoster(benchId, replaceId) {
      if (!checkAuthForMutation()) return;
      const me = getMe();
      const bIdx = me.bench.findIndex(f => f.id === benchId);
      if (bIdx === -1) return;
      const fBench = me.bench[bIdx];
      const slot = me.roster[fBench.weightClass];
      if (slot.length < 2) {
        me.bench.splice(bIdx, 1); slot.push(fBench);
        persist(); render(); showToast(`${fBench.name} 정식 로스터 승격!`); return;
      }
      const rIdx = slot.findIndex(f => f.id === replaceId);
      if (rIdx === -1) { showToast("교체할 동일 체급 선수를 선택하세요."); return; }
      const fOld = slot.splice(rIdx, 1)[0];
      me.bench.splice(bIdx, 1); slot.push(fBench); me.bench.push(fOld);
      persist(); render(); showToast(`${fBench.name} ↔ ${fOld.name} 교체 완료!`);
    },

    selectFighterForMatch(id) {
      if (store.uiWeekly.phase !== "CAMP") { showToast("이미 이번 주 대진이 확정되었습니다."); return; }
      store.uiWeekly.selectedFighterId = id;
      getMe().checkedInThisWeek = true;
      persist(); render();
    },

    updateFighterPlan(id, field, val) {
      const f = findMyFighter(id);
      if (!f) return;
      f[field] = val;
      getMe().checkedInThisWeek = true;
      persist(); render();
    },

    toggleForcedInjury(id) {
      if (store.uiWeekly.phase !== "CAMP") return;
      const f = findMyFighter(id);
      if (!f || (f.suspensionWeeks || 0) <= 0) return;
      if (f.forcedInjury === "NONE") {
        const isMajor = f.injury && (f.injury.severity === "SEVERE" || String(f.injury.part || "").match(/뇌진탕|안와|턱|갈비/));
        f.forcedInjury = isMajor ? "MAJOR_FORCED" : "MINOR_FORCED";
        showToast(`${f.name} 진통제 강행 출전 활성화 (재부상·PA 하락 위험 급증!)`);
      } else {
        f.forcedInjury = "NONE";
      }
      persist(); render();
    },

    payRehab(id) {
      const me = getMe();
      const f = findMyFighter(id);
      if (!f || (f.suspensionWeeks || 0) <= 1 || !f.injury || !f.injury.rehabCostPerWeek) return;
      const cost = f.injury.rehabCostPerWeek;
      if (!confirm(`${f.name} 집중 재활(-1주)에 ${cost}만 원을 지출할까요?`)) return;
      me.cash -= cost;
      f.suspensionWeeks = Math.max(1, f.suspensionWeeks - 1);
      persist(); render();
      showToast(`재활 단축 완료! 남은 결장 ${f.suspensionWeeks}주 (-${cost}만)`);
    },

    promoteFighter(id) {
      const { content } = getEngines();
      const f = findMyFighter(id);
      if (!f) return;
      const res = content.executeTierPromotion(getMe(), f);
      showToast(res.message);
      if (res.ok) { persist(); render(); }
    },

    openRetirePreview(id) {
      if (!checkAuthForMutation()) return;
      retiringPreviewFighterId = (retiringPreviewFighterId === id) ? null : id;
      const others = getMyFighters().filter(x => x.id !== id);
      retiringTargetFighterId = others[0] ? others[0].id : null;
      render();
    },

    confirmEarlyRetire(srcId) {
      if (!checkAuthForMutation()) return;
      if (!retiringTargetFighterId) { showToast("전승받을 현역 선수를 선택하세요."); return; }
      const { gacha } = getEngines();
      const me = getMe();
      const res = gacha.retireFighterEarly(me, srcId, retiringTargetFighterId);
      if (!res.ok) { showToast(res.message); return; }
      retiringPreviewFighterId = null;
      retiringTargetFighterId = null;
      if (store.uiWeekly.selectedFighterId === srcId) {
        const rest = getMyFighters(me);
        store.uiWeekly.selectedFighterId = rest[0] ? rest[0].id : null;
      }
      persist(); render();
      showToast(res.message);
    },

    runCeremonyRetire(id) {
      if (!checkAuthForMutation()) return;
      const f = findMyFighter(id);
      if (!f) return;
      if (!confirm(`${f.name} 선수의 은퇴식을 진행하고 명예의 전당(HOF)에 영구 헌액할까요?\n(헌액 후 7일마다 뽑기권 +5장 수령 가능)`)) return;
      const { gacha } = getEngines();
      const me = getMe();
      const res = gacha.retireFighterCeremony(me, id);
      if (!res.ok) { showToast(res.message); return; }
      if (store.uiWeekly.selectedFighterId === id) {
        const rest = getMyFighters(me);
        store.uiWeekly.selectedFighterId = rest[0] ? rest[0].id : null;
      }
      persist(); render();
      showToast(res.message);
    },

    claimHofTicket(hofId) {
      if (!checkAuthForMutation()) return;
      const { gacha } = getEngines();
      const me = getMe();
      const res = gacha.claimHofTickets(me, hofId);
      showToast(res.message);
      if (res.ok) { persist(); render(); }
    },

    releaseFighter(id) {
      if (!checkAuthForMutation()) return;
      const me = getMe();
      const f = findMyFighter(id);
      if (!f) return;
      if (!confirm(`${f.name} 선수를 방출하고 단련 교재로 환원할까요?`)) return;
      if ((f.suspensionWeeks || 0) > 0) me.alignment = Math.max(-100, (me.alignment || 0) - 15);
      me.roster[f.weightClass] = me.roster[f.weightClass].filter(x => x.id !== id);
      const { gacha } = getEngines();
      me.trainingManualExp = (me.trainingManualExp || 0) + (gacha.GRADES[f.grade] ? gacha.GRADES[f.grade].manualExp : 3);
      if (store.uiWeekly.selectedFighterId === id) {
        const rest = getMyFighters();
        store.uiWeekly.selectedFighterId = rest[0] ? rest[0].id : null;
      }
      persist(); render(); showToast(`${f.name} 방출 완료`);
    },

    runRandomSparring() {
      const sched = getKstScheduleV98();
      if (sched.isWednesdayKst) {
        showToast("수요일은 오후 8시 공식 자동 경기 날이라 랜덤 스파링이 열리지 않습니다.");
        return;
      }
      const { moves, gacha, combat } = getEngines();
      const myF = findMyFighter(store.uiWeekly.selectedFighterId) || getMyFighters()[0];
      if (!myF) { showToast("출전 선수를 먼저 영입하세요."); return; }

      let opp = null;
      if (bridge && typeof bridge.pickRandomOpponent === "function") {
        opp = bridge.pickRandomOpponent(myF.weightClass, store.currentUserId, gacha, moves);
      }
      if (!opp) {
        const aiF = gacha.generateFighter({ weightClass: myF.weightClass, gradeCode: "UNDERCARD", movesDb: moves, isAiSparring: true });
        opp = { userId: "ai_sparring_npc", gymName: "AI 스파링", fighter: aiF, isAiSparring: true };
      }

      const simRes = combat.simulateMatchV2 ? combat.simulateMatchV2(myF, opp.fighter, { movesDb: moves, totalRounds: 3 }) : null;
      const mockMatch = {
        weightClass: myF.weightClass,
        totalRounds: 3,
        isAiSparring: opp.isAiSparring,
        sideA: { userId: store.currentUserId, gymName: getMe().gymName, fighter: myF },
        sideB: { userId: opp.userId, gymName: opp.gymName, fighter: opp.fighter },
        result: simRes || {
          winner: "A",
          winnerName: myF.name,
          method: "DEC",
          logs: [
            `=== 랜덤 매칭: ${myF.name} vs ${opp.fighter.name} (${opp.isAiSparring ? "AI 스파링" : opp.gymName}) ===`,
            `1R: ${myF.flag || ""} ${myF.name} 선수가 활발한 스텝과 잽으로 거리를 장악합니다.`,
            `1R: ${opp.fighter.flag || ""} ${opp.fighter.name} 선수가 로우킥으로 반격합니다.`,
            `2R: 강력한 테이크다운 시도 후 케이지 클린치 공방이 이어집니다.`,
            `2R: 바디 킥 적중 후 펀치 콤비네이션 교환!`,
            `3R: 양 선수 모두 체력을 쏟아붓는 치열한 마지막 라운드!`,
            `=== 경기 종료: 스파링 시뮬레이션 완료 ===`
          ]
        }
      };

      mockMatch.matchId = `SPAR_${Date.now()}`;
      mockMatch.mode = "sparring";
      mockMatch.seed = hashStrV96(`${mockMatch.matchId}|${myF.name}|${opp.fighter.name}`);
      mockMatch.startedAtMs = Date.now();
      mockMatch.isOfficial = false;
      lastBellKey = "";
      viewerState.match = mockMatch;
      viewerState.timeline = buildViewerTimeline(mockMatch);
      viewerState.durationSec = 900;
      viewerState.mode = "REPLAY";
      viewerState.elapsedSec = 0;
      viewerState.speed = 1;
      viewerState.paused = false;
      viewerState.revealed = false;
      lastSpoilerRevealed = false;
      renderedLogCount = -1;
      playbackLogs = mockMatch.result.logs || [];
      playbackIdx = 0;
      saveActiveMatchStateV98(mockMatch, { isCompleted: false, lastSpeed: 1 });
      render();
      ensureViewerLoop();
      startLogPlayback();
      showToast(opp.isAiSparring ? `AI 스파링(${opp.fighter.flag} ${opp.fighter.name}) 매칭 완료!` : `${opp.gymName}(${opp.fighter.name}) 랜덤 매칭 완료!`);
    },

    learnMove(moveId, payMode, replaceMoveId) {
      const { moves, content } = getEngines();
      const f = findMyFighter(skillLabFighterId);
      if (!f) return;
      const res = content.learnNewMove(getMe(), f, moveId, moves, { payMode, replaceMoveId });
      showToast(res.message);
      if (res.ok) { persist(); render(); }
    },

    upgradeSig(payMode) {
      const { content } = getEngines();
      const f = findMyFighter(skillLabFighterId);
      if (!f) return;
      const res = content.upgradeSignatureMove(getMe(), f, payMode);
      showToast(res.message);
      if (res.ok) { persist(); render(); }
    },

    addExtraSig(moveId) {
      const { content } = getEngines();
      const f = findMyFighter(skillLabFighterId);
      if (!f) return;
      const res = content.setExtraSignatureSlot(f, moveId);
      showToast(res.ok ? `시그니처 슬롯 추가 완료 (${res.signatureMoves.length}/${res.maxSlots})` : res.message);
      if (res.ok) { persist(); render(); }
    },

    shiftPocket(targetPocket, payMode) {
      const { content } = getEngines();
      const f = findMyFighter(skillLabFighterId);
      if (!f) return;
      const res = content.shiftSpecialtyPocket(getMe(), f, targetPocket, payMode);
      showToast(res.message);
      if (res.ok) { persist(); render(); }
    },

    chooseDrama(idx) {
      if (store.uiWeekly.dramaDone) return;
      const { content, gacha } = getEngines();
      const ev = content.DRAMA_EVENTS.find(e => e.id === store.uiWeekly.dramaEventId);
      if (!ev || !ev.choices[idx]) return;
      const me = getMe();
      const msg = ev.choices[idx].apply({
        account: me, fighter: findMyFighter(store.uiWeekly.selectedFighterId),
        allFighters: getMyFighters(), weekly: store.uiWeekly
      });
      store.uiWeekly.dramaDone = true;
      store.uiWeekly.dramaResultText = msg;
      me.checkedInThisWeek = true;
      content.claimWeeklyTicketMission(me, store.weekKey, "WM_MEDIA_DONE", gacha);
      persist(); render();
      showToast("미디어 데이 완료! (뽑기권 +1장 획득)");
    },

    claimMission(missionId) {
      const { content, gacha } = getEngines();
      const res = content.claimWeeklyTicketMission(getMe(), store.weekKey, missionId, gacha);
      if (res.ok) { persist(); render(); showToast(`미션 달성! 뽑기권 +${res.grantedTickets}장`); }
      else showToast("이미 이번 주에 수령한 미션입니다.");
    },

    claimBnbcBridgeRewards() {
      if (!checkAuthForMutation()) return;
      if (!bridge) { showToast("BNBC 본 사이트 연결 시 자동 정산됩니다."); return; }
      const { gacha } = getEngines();
      const me = getMe();
      const msgs = [];
      if (typeof bridge.getPredictionResult === "function") {
        const pred = bridge.getPredictionResult();
        if (pred && pred.eventId && pred.standings) {
          const r = gacha.settlePredictionRankingRewards(me, pred.eventId, pred.standings, store.currentUserId);
          if (r.grantedTickets > 0) msgs.push(r.message);
        }
      }
      if (typeof bridge.getWeeklyQuizResult === "function") {
        const qz = bridge.getWeeklyQuizResult();
        if (qz && qz.weekKey && qz.standings) {
          const r = gacha.settleWeeklyQuizRankingRewards(me, qz.weekKey, Boolean(qz.isWeekClosed), qz.standings, store.currentUserId);
          if (r.message) msgs.push(r.message);
        }
      }
      persist(); render();
      showToast(msgs.length ? msgs.join(" / ") : "수령 가능한 BNBC 보상이 없습니다.");
    },

    runFridayMatching() {
      if (store.uiWeekly.phase !== "CAMP") return;
      const { moves, gacha, pvp } = getEngines();
      const me = getMe();
      const myF = findMyFighter(store.uiWeekly.selectedFighterId);
      if (!myF) { showToast("출전 선수를 지정하세요."); return; }
      if ((myF.suspensionWeeks || 0) > 0 && myF.forcedInjury === "NONE") {
        showToast("부상 결장 중입니다. 다른 선수를 지정하거나 진통제 강행을 켜세요.");
        return;
      }

      const entries = [{
        userId: store.currentUserId, fighterId: myF.id, weightClass: myF.weightClass,
        tactic: Object.assign({ focus: "BALANCE", pace: "NORMAL", style: "BALANCED" }, myF.tactic, { scoutingBonus: store.uiWeekly.scoutingBonus }),
        forcedInjury: myF.forcedInjury || "NONE"
      }];

      for (const [uid, acc] of Object.entries(store.accounts)) {
        if (uid === store.currentUserId || acc.status === "DORMANT") continue;
        const pool = [...(acc.roster.LIGHT || []), ...(acc.roster.HEAVY || [])].filter(f => (f.suspensionWeeks || 0) === 0);
        if (!pool.length) continue;
        const sameWc = pool.find(f => f.weightClass === myF.weightClass) || pool[0];
        entries.push({
          userId: uid, fighterId: sameWc.id, weightClass: sameWc.weightClass,
          tactic: sameWc.tactic || { focus: "BALANCE", pace: "NORMAL", style: "BALANCED", scoutingBonus: 0 },
          forcedInjury: "NONE"
        });
      }

      store.weeklyEntries = entries;
      store.weeklyMatchups = pvp.buildWeeklyMatchups(store.weekKey, store.league, store.accounts, entries, { gachaEngine: gacha, movesDb: moves });
      if (store.uiWeekly.isRivalMatch) {
        const myMatch = store.weeklyMatchups.find(m => m.sideA.userId === store.currentUserId || m.sideB.userId === store.currentUserId);
        if (myMatch) myMatch.isRival = true;
      }
      store.uiWeekly.phase = "MATCHED";
      me.checkedInThisWeek = true;
      persist(); render();
      showToast("대진표가 확정되었습니다!");
    },

    runSaturdayFightNight() {
      if (store.uiWeekly.phase !== "MATCHED") return;
      const { moves, gacha, combat, pvp, content } = getEngines();
      pvp.runFightNight(store.weeklyMatchups, store.league, store.accounts, { combatEngine: combat, gachaEngine: gacha, movesDb: moves });

      const me = getMe();
      const myMatch = store.weeklyMatchups.find(m => m.sideA.userId === store.currentUserId || m.sideB.userId === store.currentUserId);
      if (myMatch && myMatch.result) {
        const mySide = myMatch.sideA.userId === store.currentUserId ? "A" : "B";
        const isWin = myMatch.result.winner === mySide;
        const isStop = isWin && (myMatch.result.method === "KO/TKO" || myMatch.result.method === "SUB");

        content.claimWeeklyTicketMission(me, store.weekKey, "WM_MATCH_FINISH", gacha);
        if (isWin) content.claimWeeklyTicketMission(me, store.weekKey, "WM_MATCH_WIN", gacha);
        if (isStop) content.claimWeeklyTicketMission(me, store.weekKey, "WM_MATCH_STOP", gacha);

        const emEval = content.evaluateEmergencyMission(store.uiWeekly.emergencyMissionId, myMatch.result, mySide);
        if (emEval.cleared) {
          store.uiWeekly.emergencyCleared = true;
          me.cash += emEval.rewardCash;
          content.claimWeeklyTicketMission(me, store.weekKey, "WM_BONUS_CLEAR", gacha);
        }

        viewerState.match = myMatch;
        viewerState.timeline = buildViewerTimeline(myMatch);
        viewerState.durationSec = 900;
        viewerState.mode = "REPLAY";
        viewerState.elapsedSec = 0;
        viewerState.speed = 1;
        viewerState.paused = false;
        viewerState.revealed = false;
        lastSpoilerRevealed = false;
        renderedLogCount = -1;

        playbackLogs = myMatch.result.logs || [];
        playbackIdx = 0;
      }

      store.uiWeekly.phase = "FOUGHT";
      persist(); render();
      ensureViewerLoop();
      startLogPlayback();
    },

    runSundaySettle() {
      if (store.uiWeekly.phase !== "FOUGHT") return;
      const { gacha, pvp } = getEngines();
      for (const [uid, acc] of Object.entries(store.accounts)) {
        if (uid !== store.currentUserId) acc.checkedInThisWeek = true;
      }
      const out = pvp.runSundaySettlement(store.weekKey, store.weeklyMatchups, store.league, store.accounts, { gachaEngine: gacha });
      const myReport = out.reports[store.currentUserId];

      store.weekKey = `S${store.league.season}-W${String(store.league.currentWeek).padStart(2, "0")}`;
      store.weeklyEntries = [];
      store.weeklyMatchups = [];
      const me = getMe();
      const nextReady = getMyFighters(me).find(f => (f.suspensionWeeks || 0) === 0) || getMyFighters(me)[0] || null;
      store.uiWeekly = createWeeklyUiState(store.league.currentWeek, nextReady ? nextReady.id : null, me);
      store.uiWeekly.lastSettlementReport = myReport;

      persist(); render();
      if (myReport && myReport.bankruptcyState === "BANKRUPT") {
        showToast("체육관 파산 폐업! 관장 유산 +1 및 뽑기권·천장 보존 상태로 새 창업!");
      } else {
        showToast(`${store.league.currentWeek - 1}주차 일요일 정산 완료!`);
      }
    },

    declareGrudge(grudgeId, wc) {
      const { pvp } = getEngines();
      const res = pvp.declareGrudgeChallenge(store.league, grudgeId, store.currentUserId, wc);
      if (res.ok) {
        const g = res.grudge;
        if (g.targetUserId.startsWith("rival_")) pvp.respondGrudgeChallenge(store.league, store.accounts, g.id, g.targetUserId, true);
        persist(); render(); showToast("도장 복수전 선포 완료!");
      } else showToast(res.message);
    },

    respondGrudge(grudgeId, accept) {
      const { pvp } = getEngines();
      const res = pvp.respondGrudgeChallenge(store.league, store.accounts, grudgeId, store.currentUserId, accept);
      persist(); render(); showToast(res.message);
    },

    changeGymTier(tier) {
      const { pvp } = getEngines();
      const me = getMe();
      if (me.gymTier === tier) return;
      const moveCosts = { 1: 0, 2: 600, 3: 1800, 4: 4000 };
      const cost = tier > me.gymTier ? (moveCosts[tier] || 0) : 0;
      if (cost > 0 && me.cash < cost) { showToast(`이전 비용 부족 (${cost}만 원 필요)`); return; }
      me.cash -= cost;
      me.gymTier = tier;
      persist(); render();
      showToast(`${pvp.GYMS[tier - 1].name} 이전 완료!`);
    },

    setSideJob(job) { getMe().sideJob = job; persist(); render(); },
    signSponsor(name, baseWeekly) { getMe().sponsor = { name, baseWeekly }; persist(); render(); showToast(`[${name}] 스폰서 계약 체결!`); },
    wakeUp() { const { pvp } = getEngines(); const res = pvp.wakeFromDormancy(getMe()); persist(); render(); showToast(res.message || "복귀 완료"); },
    resetLocalSandbox() {
      if (!confirm("로컬 테스트 데이터를 완전히 초기화할까요?")) return;
      localStorage.removeItem(LOCAL_STORE_KEY);
      store = createDefaultStore(bridge && bridge.getCurrentUser ? bridge.getCurrentUser() : null);
      persist(); render(); showToast("초기화 완료");
    }
  };

  function classifyLogLine(line) {
    if (line.startsWith("=== 경기 종료")) return "result";
    if (line.startsWith("===") || line.startsWith("---")) return "head";
    if (line.includes("★[시그니처]") || line.includes("[스위치 기습]") || line.includes("[엘리트 스텝]")) return "sig";
    if (line.includes("심판이 경기를 중단") || line.includes("서브미션 완성!")) return "finish";
    return "";
  }

  function startLogPlayback() {
    clearTimeout(playbackTimer);
    renderedLogCount = -1;
    syncLogToElapsed(viewerState.elapsedSec);
  }

  function skipLogPlayback() {
    clearTimeout(playbackTimer);
    if (!viewerState.timeline || !viewerState.timeline.length) {
      if (viewerState.match) viewerState.timeline = buildViewerTimeline(viewerState.match);
    }
    viewerState.elapsedSec = viewerState.durationSec || 900;
    viewerState.revealed = true;
    lastSpoilerRevealed = true;
    renderedLogCount = -1;
    render();
    updateViewerDom();
  }

  function renderHud() {
    const { gacha, pvp } = getEngines();
    const me = getMe();
    const gym = pvp.GYMS.find(g => g.tier === me.gymTier) || pvp.GYMS[0];
    const alignText = me.alignment >= 20 ? `선역 (+${me.alignment})` : me.alignment <= -20 ? `악역 (${me.alignment})` : `중립 (${me.alignment})`;
    const user = bridge && bridge.getCurrentUser ? bridge.getCurrentUser() : { isAuthenticated: true, nickname: "로컬" };

    let banners = "";
    if (bridge && !user.isAuthenticated) {
      banners += `<div class="mma-banner lock"><span><strong>비로그인 미리보기 모드</strong> · 뽑기·로스터 등록·조기 은퇴·명예의 전당 수령은 상단 BNBC PIN 로그인 후 영구 저장됩니다.</span><span class="mma-badge purple">PIN 인증 필요</span></div>`;
    }
    if (me.status === "DORMANT") {
      banners += `<div class="mma-banner info"><span>현재 동면 상태입니다. 복귀 시 소속 선수 ELO -50 후 재개됩니다.</span><button class="mma-btn primary sm" data-act="wakeUp">동면 해제 및 복귀</button></div>`;
    }
    if (me.bankruptcyWarning) {
      banners += `<div class="mma-banner danger"><span>파산 유예 1주 경보! 이번 주 정산 후 잔고가 ${gym.debtLimit}만 원 미만이면 폐업합니다. (뽑기권·천장·유산은 영구 보존)</span></div>`;
    }
    if (store.uiWeekly.lastSettlementReport) {
      const r = store.uiWeekly.lastSettlementReport;
      banners += `<div class="mma-banner warn"><span>직전 주 정산 결과: 수입 +${r.totalIncome}만 / 지출 -${r.totalExpense}만 / 순손익 ${r.netChange >= 0 ? "+" : ""}${r.netChange}만 (잔고 ${r.cashAfter}만)</span></div>`;
    }

    return `
      <div class="mma-hud">
        <div class="mma-hud-top">
          <div class="mma-row">
            <h1 class="mma-title"><span>${esc(me.gymName)}</span> · MMA MANAGER</h1>
            <span class="mma-badge purple">관장 유산 Lv.${me.legacyLevel} (+${me.legacyLevel * 5}%)</span>
            <span class="mma-badge ${me.alignment >= 20 ? "mint" : me.alignment <= -20 ? "red" : ""}">${alignText}</span>
          </div>
          <div class="mma-row">
            ${bridge ? `<button class="mma-btn gold sm" data-act="claimBnbc">BNBC 예측·퀴즈 보상 수령</button>` : ""}
            <button class="mma-btn danger sm" data-act="resetSandbox">로컬 초기화</button>
          </div>
        </div>
        <div class="mma-hud-grid">
          <div class="mma-kpi"><div class="k">시즌 / 주차 (KST)</div><div class="v c-blue">시즌 ${getKstScheduleV98().season} · ${getKstScheduleV98().weekNumber}주차</div></div>
          <div class="mma-kpi"><div class="k">체육관 잔고 (한도 ${gym.debtLimit}만)</div><div class="v ${me.cash < 0 ? "c-red" : "c-mint"}">${me.cash.toLocaleString()}만 원</div></div>
          <div class="mma-kpi"><div class="k">뽑기권 / 주간 한도</div><div class="v c-gold">${me.tickets}장 (${me.weeklyPullUsed}/${gacha.CONFIG.WEEKLY_PULL_LIMIT})</div></div>
          <div class="mma-kpi"><div class="k">블랙 천장 (0.3% · 200회)</div><div class="v c-purple">${me.pityBlack} / ${gacha.CONFIG.PITY_BLACK_LIMIT}</div></div>
          <div class="mma-kpi"><div class="k">명예의 전당(HOF)</div><div class="v c-gold">${(me.hallOfFame || []).length} / ${gacha.CONFIG.HOF_MAX_SLOTS}명</div></div>
          <div class="mma-kpi"><div class="k">단련 교재</div><div class="v c-mint">${me.trainingManualExp || 0} EXP</div></div>
        </div>
      </div>
      ${banners}`;
  }

  function renderFighterCard(f, traitMap) {
    const { gacha, content } = getEngines();
    gacha.ensureFighterV95Fields(f);
    const eff = gacha.getEffectiveStats(f);
    const isSel = store.uiWeekly.selectedFighterId === f.id;
    const gradeMeta = gacha.GRADES[f.effectiveGrade || f.grade] || gacha.GRADES.LOCAL;
    const potBadge = f.potentialTag && POTENTIAL_BADGE[f.potentialTag] ? `<span class="mma-badge ${POTENTIAL_BADGE[f.potentialTag].cls}">${POTENTIAL_BADGE[f.potentialTag].text}</span>` : "";
    const perkBadge = f.blackPerk && gacha.BLACK_PERKS[f.blackPerk] ? `<span class="mma-badge black">★ ${gacha.BLACK_PERKS[f.blackPerk].name}</span>` : "";
    const promo = content.checkPromotionEligible(f);
    const ageCls = eff.curve.isRetireDue ? "red" : eff.curve.isDeclining ? "heavy" : eff.curve.phase === "PEAK" ? "mint" : "light";

    const statsHtml = STAT_KEYS.map(k => {
      const base = f.stats[k];
      const inh = (f.inheritedBonus && f.inheritedBonus[k]) || 0;
      const cur = eff.stats[k];
      const diff = cur - base;
      const diffTxt = diff > 0 ? `<small class="c-mint">+${diff}</small>` : diff < 0 ? `<small class="c-red">${diff}</small>` : "";
      return `<div class="mma-stat-cell" title="기본 ${base} / 전승 +${inh}"><span>${STAT_NAMES[k]}</span><span>${cur}${diffTxt}</span></div>`;
    }).join("");

    const traitsHtml = (f.traits || []).map(c => {
      const t = traitMap[c];
      if (!t) return "";
      const cls = t.group === "FLAW" ? "red" : t.group === "COMBAT_PRO" ? "mint" : "purple";
      return `<span class="mma-badge ${cls}" title="${esc(t.desc)}">${esc(t.name)}</span>`;
    }).join(" ");

    let injHtml = "";
    if ((f.suspensionWeeks || 0) > 0) {
      const canRehab = f.suspensionWeeks > 1 && f.injury && f.injury.rehabCostPerWeek > 0;
      injHtml = `
        <div style="background:var(--mma-red-dim); border:1px solid rgba(255,92,114,0.4); border-radius:8px; padding:7px 9px; font-size:0.78rem;">
          <strong>부상 결장 ${f.suspensionWeeks}주</strong> · ${esc(f.injury ? f.injury.part : "부상")}
          <div class="mma-row" style="margin-top:5px;">
            ${canRehab ? `<button class="mma-btn gold sm" data-act="payRehab" data-id="${f.id}">단축 치료 -1주 (${f.injury.rehabCostPerWeek}만)</button>` : ""}
            <button class="mma-btn ${f.forcedInjury !== "NONE" ? "danger" : ""} sm" data-act="toggleForced" data-id="${f.id}" ${store.uiWeekly.phase !== "CAMP" ? "disabled" : ""}>
              ${f.forcedInjury !== "NONE" ? "진통제 강행 ON" : "진통제 강행"}
            </button>
          </div>
        </div>`;
    }

    let retirePreviewHtml = "";
    if (retiringPreviewFighterId === f.id) {
      const candidates = getMyFighters().filter(x => x.id !== f.id);
      const tgt = candidates.find(x => x.id === retiringTargetFighterId) || candidates[0] || null;
      const pv = tgt ? gacha.previewEarlyRetirement(f, tgt) : null;
      retirePreviewHtml = `
        <div class="mma-retire-box">
          <strong>조기 은퇴 · 1% 능력치 전승 미리보기</strong>
          ${candidates.length ? `
            <div class="mma-row" style="margin:6px 0;">
              <select data-retire-target="${f.id}">
                ${candidates.map(c => `<option value="${c.id}" ${tgt && c.id === tgt.id ? "selected" : ""}>${esc(c.flag || "")} ${esc(c.name)} (전승 ${c.inheritCount || 0}/${gacha.CONFIG.INHERIT_MAX_COUNT})</option>`).join("")}
              </select>
              <button class="mma-btn gold sm" data-act="confirmEarlyRetire" data-id="${f.id}">전승 확정 은퇴</button>
            </div>
            ${pv ? `<div class="c-muted">전승량(1%): ${STAT_KEYS.map(k => `${STAT_NAMES[k]}+${pv.deltas[k]}`).join(" · ")} (누적 소수 보존, 스탯당 +${gacha.CONFIG.INHERIT_MAX_BONUS_PER_STAT} 상한)</div>` : ""}
          ` : `<div class="c-red" style="margin-top:4px;">전승받을 다른 현역 선수가 없습니다.</div>`}
        </div>`;
    }

    const lockPlan = isSel || (f.suspensionWeeks || 0) > 0;
    return `
      <div class="mma-fcard ${isSel ? "selected" : ""} ${(f.suspensionWeeks || 0) > 0 ? "injured" : ""} ${eff.curve.isRetireDue ? "retiring" : ""}">
        <div style="display:flex; justify-content:space-between; gap:8px;">
          <div>
            <strong style="font-size:1rem;">${esc(f.flag || "🏳️")} ${esc(f.name)}</strong>
            <div class="mma-row" style="margin-top:3px;">
              <span class="mma-badge country">${esc(f.nationality || "대한민국")} (${esc(f.countryCode || "KR")})</span>
              <span class="mma-badge ${ageCls}">${eff.age}세 · ${esc(eff.curve.label)}</span>
              <span class="mma-badge ${f.weightClass === "LIGHT" ? "light" : "heavy"}">${f.weightClass === "LIGHT" ? "경량급" : "중량급"}</span>
              <span class="mma-badge" style="color:${gradeMeta.color}">${gradeMeta.name}</span>
              <span class="mma-badge">${TIER_LABEL[f.tier] || f.tier}</span>
              ${potBadge} ${perkBadge}
            </div>
          </div>
          <div style="text-align:right; font-size:0.8rem;">
            <strong class="c-mint">ELO ${f.elo || 1000}</strong>
            <div class="c-muted">${f.wins || 0}승 ${f.losses || 0}패 (PA ${f.pa})</div>
          </div>
        </div>
        <div class="c-muted" style="font-size:0.76rem;">
          ${esc(f.archetypeName)} · 키 ${f.body.height}cm · 팔 ${f.body.armReach}cm(${f.body.armDelta >= 0 ? "+" : ""}${f.body.armDelta}) · ${f.body.stance}<br/>
          주특기: <strong style="color:var(--mma-text)">${gacha.POCKET_LABEL[f.specialtyPocket]}</strong>${f.subPocket ? ` / 보조: <strong>${gacha.POCKET_LABEL[f.subPocket]}</strong>` : ""} · 기술 ${(f.moves || []).length}개 (시그니처 Lv.${f.signatureLevel || 1})
        </div>
        <div>
          <div style="display:flex; justify-content:space-between; font-size:0.76rem;">
            <span>단련도 <strong>${f.training || 0}/100</strong></span>
            <span>컨디션 <strong>${(f.condition || 1).toFixed(2)}</strong>${eff.curve.isDeclining ? ` · <span class="c-gold">35세+ 노쇠화 진행 중</span>` : ""}</span>
          </div>
          <div class="mma-bar-bg"><div class="mma-bar-fill" style="width:${f.training || 0}%"></div></div>
          ${promo.eligible ? `<button class="mma-btn gold sm" style="width:100%; margin-top:6px;" data-act="promote" data-id="${f.id}">한계 돌파 승급 실행! (${TIER_LABEL[promo.req.next]})</button>` : ""}
        </div>
        <div class="mma-stat-mini">${statsHtml}</div>
        <div class="mma-row">${traitsHtml}</div>
        ${injHtml}
        <div style="margin-top:auto; padding-top:6px; border-top:1px solid rgba(255,255,255,0.06);">
          <div class="mma-row" style="margin-bottom:6px;">
            <button class="mma-btn ${isSel ? "primary" : ""} sm" style="flex:1;" data-act="selectMatch" data-id="${f.id}" ${store.uiWeekly.phase !== "CAMP" ? "disabled" : ""}>
              ${isSel ? "이번 주 출전 지정됨" : "이번 주 출전 지정"}
            </button>
            <button class="mma-btn gold sm" data-act="retirePreview" data-id="${f.id}">조기 은퇴(1%)</button>
            <button class="mma-btn purple sm" data-act="ceremonyRetire" data-id="${f.id}">은퇴식→HOF</button>
            <button class="mma-btn danger sm" data-act="release" data-id="${f.id}">방출</button>
          </div>
          ${retirePreviewHtml}
          ${!lockPlan ? `
            <div style="display:grid; grid-template-columns:1.3fr 1fr; gap:5px; margin-top:6px;">
              <select data-plan-id="${f.id}" data-plan-field="weeklyPlan">
                <option value="TRAIN_STR" ${f.weeklyPlan === "TRAIN_STR" ? "selected" : ""}>단련: 타격·스피드</option>
                <option value="TRAIN_GRP" ${f.weeklyPlan === "TRAIN_GRP" ? "selected" : ""}>단련: 레슬링·주짓수</option>
                <option value="TRAIN_PHY" ${f.weeklyPlan === "TRAIN_PHY" ? "selected" : ""}>단련: 체력·파워·턱</option>
                <option value="REST" ${f.weeklyPlan === "REST" ? "selected" : ""}>휴식 (+컨디션)</option>
              </select>
              <select data-plan-id="${f.id}" data-plan-field="trainIntensity" ${f.weeklyPlan === "REST" ? "disabled" : ""}>
                <option value="NORMAL" ${f.trainIntensity === "NORMAL" ? "selected" : ""}>보통(부상 5%)</option>
                <option value="HIGH" ${f.trainIntensity === "HIGH" ? "selected" : ""}>고강도(12%)</option>
              </select>
            </div>` : `<div class="c-muted" style="font-size:0.74rem; margin-top:4px;">${isSel ? "이번 주 공식전 출전 준비 중" : "부상 재활 자동 휴식"}</div>`}
        </div>
      </div>`;
  }

  function renderRosterTab() {
    const { gacha } = getEngines();
    const me = getMe();
    const traitMap = getTraitMap(gacha);
    const slotHtml = (wc, idx) => {
      const f = (me.roster[wc] || [])[idx];
      if (f) return renderFighterCard(f, traitMap);
      return `<div class="mma-fcard empty"><span class="mma-badge ${wc === "LIGHT" ? "light" : "heavy"}">${wc === "LIGHT" ? "경량급" : "중량급"} 빈 슬롯 (${idx + 1}/2)</span><div class="c-muted">파이터 뽑기 탭에서 ${wc === "LIGHT" ? "경량급" : "중량급"} 선수를 영입하세요.</div><button class="mma-btn primary sm" data-act="goGacha" data-wc="${wc}">스카우트 이동</button></div>`;
    };
    const benchHtml = (me.bench || []).length
      ? me.bench.map(bf => {
          gacha.ensureFighterV95Fields(bf);
          const sameSlots = me.roster[bf.weightClass] || [];
          const swapBtns = sameSlots.length < 2
            ? `<button class="mma-btn primary sm" data-act="benchSwap" data-bid="${bf.id}" data-rid="">로스터 빈자리 승격</button>`
            : sameSlots.map(sf => `<button class="mma-btn sm" data-act="benchSwap" data-bid="${bf.id}" data-rid="${sf.id}">${esc(sf.name)}와 교체</button>`).join("");
          return `<div class="mma-move-item"><div><strong>${esc(bf.flag || "")} ${esc(bf.name)}</strong> <span class="mma-badge country">${esc(bf.nationality || "")}</span> <span class="mma-badge ${bf.weightClass === "LIGHT" ? "light" : "heavy"}">${bf.weightClass === "LIGHT" ? "경량" : "중량"}</span> · ${esc(bf.archetypeName)} (PA ${bf.pa})</div><div class="mma-row">${swapBtns}</div></div>`;
        }).join("")
      : `<div class="c-muted">보류함이 비어 있습니다. (최대 2명 보관 가능 · 유지비 0원)</div>`;

    return `
      <div class="mma-card">
        <div class="mma-card-head">
          <div>
            <h2>4인 로스터 (경량급 2명 + 중량급 2명 고정)</h2>
            <div class="c-muted">영입 시 18세 시작 · 현실 시간 7일마다 +1세 · 35세+ 노쇠화 진행 · 45세 은퇴 대기</div>
          </div>
          <button class="mma-btn primary" data-act="tab" data-tab="fight">2D 라이브 파이트 →</button>
        </div>
        <div class="mma-grid-2">${slotHtml("LIGHT", 0)}${slotHtml("LIGHT", 1)}${slotHtml("HEAVY", 0)}${slotHtml("HEAVY", 1)}</div>
      </div>
      <div class="mma-card"><div class="mma-card-head"><h3>연습생 보류함 (${(me.bench || []).length}/2 · 유지비 0원)</h3></div>${benchHtml}</div>`;
  }

  function renderGachaTab() {
    const { gacha } = getEngines();
    const me = getMe();
    const remQuota = gacha.CONFIG.WEEKLY_PULL_LIMIT - me.weeklyPullUsed;
    const can10 = remQuota >= 10;
    const cashLocked = me.cash < 0;

    const trayHtml = (me.pendingTray || []).length
      ? `<div class="mma-card"><div class="mma-card-head"><h3>뽑기 임시 결과 트레이 (${me.pendingTray.length}명)</h3><button class="mma-btn danger sm" data-act="dismantleTray">남은 선수 일괄 방출 → 단련 교재 환원</button></div><div class="mma-grid-3">${me.pendingTray.map(f => {
          gacha.ensureFighterV95Fields(f);
          const gm = gacha.GRADES[f.grade];
          const sameSlots = me.roster[f.weightClass] || [];
          const assignBtns = sameSlots.length < 2
            ? `<button class="mma-btn primary sm" data-act="trayRoster" data-tid="${f.id}" data-rid="">로스터 즉시 편입</button>`
            : sameSlots.map(sf => `<button class="mma-btn gold sm" data-act="trayRoster" data-tid="${f.id}" data-rid="${sf.id}">${esc(sf.name)} 교체</button>`).join("");
          return `<div class="mma-fcard" style="border-color:${gm.color}"><div style="display:flex; justify-content:space-between;"><strong>${esc(f.flag || "")} ${esc(f.name)}</strong><span class="mma-badge" style="color:${gm.color}">${gm.name}${f.isBonusPull ? " (+1보너스)" : ""}</span></div><div class="mma-row"><span class="mma-badge country">${esc(f.nationality || "")}</span><span class="mma-badge ${f.weightClass === "LIGHT" ? "light" : "heavy"}">${f.weightClass === "LIGHT" ? "경량" : "중량"}</span>${f.potentialTag === "BLACK_POTENTIAL" ? `<span class="mma-badge black">블랙급 잠재력(PA ${f.pa})</span>` : `<span class="mma-badge">PA ${f.pa}</span>`}${f.blackPerk ? `<span class="mma-badge black">★ ${gacha.BLACK_PERKS[f.blackPerk].name}</span>` : ""}</div><div class="c-muted" style="font-size:0.75rem;">${esc(f.archetypeName)} · 팔 ${f.body.armReach} / 다리 ${f.body.legReach} / ${f.body.stance}<br/>포켓: ${gacha.POCKET_LABEL[f.specialtyPocket]}${f.subPocket ? " + " + gacha.POCKET_LABEL[f.subPocket] : ""}</div><div class="mma-row" style="margin-top:auto;">${assignBtns}<button class="mma-btn sm" data-act="trayBench" data-tid="${f.id}">보류함</button></div></div>`;
        }).join("")}</div></div>` : "";

    return `
      <div class="mma-card">
        <div class="mma-card-head">
          <div>
            <h2>글로벌 파이터 스카우트 (주간 최대 20회 · 16개국 인명 풀)</h2>
            <div class="c-muted">확률 합계 100.0%: 스트리트 36.7% · 로컬 30.0% · 언더카드 21.0% · 메인카드 8.0%(중 4% 블랙잠재력) · 타이틀 4.0% · <strong>블랙 0.3%</strong>(200회 천장)</div>
          </div>
          <div class="mma-row">
            <button class="mma-btn ${gachaBannerWeight === "LIGHT" ? "primary" : ""}" data-act="bannerWc" data-wc="LIGHT">경량급 배너</button>
            <button class="mma-btn ${gachaBannerWeight === "HEAVY" ? "gold" : ""}" data-act="bannerWc" data-wc="HEAVY">중량급 배너</button>
          </div>
        </div>
        <div class="mma-grid-4" style="margin-bottom:12px;">
          <div class="mma-kpi"><div class="k">이번 주 잔여 한도</div><div class="v c-mint">${remQuota} / 20회</div></div>
          <div class="mma-kpi"><div class="k">블랙 확정 천장 (0.3%)</div><div class="v c-purple">${me.pityBlack} / ${gacha.CONFIG.PITY_BLACK_LIMIT}</div></div>
          <div class="mma-kpi"><div class="k">10회 메인카드+ 보장</div><div class="v c-gold">${me.pityMaincard} / 10</div></div>
          <div class="mma-kpi"><div class="k">보유 뽑기권 / 현금</div><div class="v">${me.tickets}장 / ${me.cash.toLocaleString()}만</div></div>
        </div>
        <div class="mma-row">
          <button class="mma-btn primary" data-act="pull" data-mode="SINGLE" data-pay="TICKET" ${remQuota < 1 || me.tickets < 1 ? "disabled" : ""}>티켓 1회 뽑기 (1장)</button>
          <button class="mma-btn gold" data-act="pull" data-mode="TEN_PLUS_ONE" data-pay="TICKET" ${!can10 || me.tickets < 10 ? "disabled" : ""}>티켓 10+1 일괄 뽑기 (10장 → 11명)</button>
          <button class="mma-btn" data-act="pull" data-mode="SINGLE" data-pay="CASH" ${remQuota < 1 || cashLocked || me.cash < 800 ? "disabled" : ""}>현금 1회 (800만)</button>
          <button class="mma-btn" data-act="pull" data-mode="TEN_PLUS_ONE" data-pay="CASH" ${!can10 || cashLocked || me.cash < 8000 ? "disabled" : ""}>현금 10+1 (8,000만 → 11명)</button>
        </div>
      </div>${trayHtml}`;
  }

  function renderSkillsTab() {
    const { moves, gacha, content } = getEngines();
    const me = getMe();
    const myFighters = getMyFighters();
    if (!myFighters.length) return `<div class="mma-card c-muted">소속 선수가 없습니다.</div>`;
    if (!findMyFighter(skillLabFighterId)) skillLabFighterId = myFighters[0].id;
    const f = findMyFighter(skillLabFighterId);
    const ownedSet = new Set(f.moves || []);
    const movesMap = new Map(moves.map(m => [m.id, m]));

    const pIdx = gacha.POCKETS.indexOf(f.specialtyPocket);
    const adjPockets = [];
    if (pIdx > 0) adjPockets.push(gacha.POCKETS[pIdx - 1]);
    if (pIdx < gacha.POCKETS.length - 1) adjPockets.push(gacha.POCKETS[pIdx + 1]);

    const filtered = moves.filter(m => {
      if (skillLabCategory !== "ALL" && m.category !== skillLabCategory) return false;
      if (skillLabSearch && !m.name.includes(skillLabSearch) && !m.effect.includes(skillLabSearch)) return false;
      return true;
    });

    const replaceable = (f.moves || []).map(id => movesMap.get(id)).filter(m => m && !m.isBasic);
    const full = (f.moves || []).length >= content.SKILL_LAB_CONFIG.MAX_MOVES_PER_FIGHTER;

    return `
      <div class="mma-card">
        <div class="mma-card-head">
          <h2>150기술 연구소 & 주특기 포켓 교정</h2>
          <div class="mma-row">
            <select id="mma-lab-fighter">${myFighters.map(x => `<option value="${x.id}" ${x.id === f.id ? "selected" : ""}>${esc(x.flag || "")} ${esc(x.name)} (${x.weightClass === "LIGHT" ? "경량" : "중량"} · 보유 ${(x.moves || []).length}/36)</option>`).join("")}</select>
            <span class="mma-badge mint">단련 교재 ${me.trainingManualExp || 0} EXP</span>
          </div>
        </div>
        <div class="mma-grid-2" style="margin-bottom:12px;">
          <div class="mma-fcard">
            <strong>시그니처 강화 (현재 Lv.${f.signatureLevel || 1} / 5)</strong>
            <div class="c-muted">대표 시그니처: ${esc((movesMap.get(f.signatureMove) || { name: "미지정" }).name)} · 단련도 50/75에 2·3슬롯 해금</div>
            <div class="mma-row"><button class="mma-btn primary sm" data-act="upSig" data-pay="MANUAL_EXP">교재로 강화</button><button class="mma-btn sm" data-act="upSig" data-pay="CASH">현금 강화</button></div>
          </div>
          <div class="mma-fcard">
            <strong>주특기 거리 교정 (현재: ${gacha.POCKET_LABEL[f.specialtyPocket]})</strong>
            <div class="c-muted">인접 1단계 거리로만 교정 가능 (교재 20 EXP 또는 현금 600만)</div>
            <div class="mma-row">${adjPockets.map(pk => `<button class="mma-btn gold sm" data-act="shiftPocket" data-pk="${pk}" data-pay="MANUAL_EXP">${gacha.POCKET_LABEL[pk]} 교정 (교재)</button>`).join("")}</div>
          </div>
        </div>
        <div class="mma-row" style="margin-bottom:10px;">
          ${Object.entries(MOVE_CAT_LABEL).map(([k, lbl]) => `<button class="mma-btn sm ${skillLabCategory === k ? "primary" : ""}" data-act="labCat" data-cat="${k}">${lbl}</button>`).join("")}
          <input type="text" id="mma-lab-search" value="${esc(skillLabSearch)}" placeholder="기술명·카프킥·초크 검색..." style="margin-left:auto;" />
        </div>
        ${full ? `<div class="mma-banner warn"><span>기술 슬롯(36/36) 가득 참 — 교체 대상 선택 후 습득하세요.</span><select id="mma-lab-replace">${replaceable.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join("")}</select></div>` : ""}
        <div class="mma-move-list">
          ${filtered.map(m => {
            const owned = ownedSet.has(m.id);
            const isSig = f.signatureMove === m.id || (f.signatureMoves && f.signatureMoves.includes(m.id));
            return `<div class="mma-move-item"><div style="flex:1; min-width:240px;"><strong>${esc(m.name)}</strong> <span class="mma-badge">${m.targetPart}</span> <span class="mma-badge light">${m.limb}</span> ${m.isBasic ? `<span class="mma-badge">기본기</span>` : ""} ${isSig ? `<span class="mma-badge purple">★ 시그니처</span>` : ""}<div class="c-muted" style="font-size:0.75rem;">거리: ${(m.validPockets || []).map(p => gacha.POCKET_LABEL[p] || p).join(", ")} · 위력 ${m.baseDamage} · 명중 ${Math.round(m.baseAccuracy * 100)}% — ${esc(m.effect)}</div></div><div class="mma-row">${owned ? `<button class="mma-btn sm" data-act="addSig" data-mid="${m.id}" ${isSig ? "disabled" : ""}>시그니처 지정</button>` : `<button class="mma-btn primary sm" data-act="learnMove" data-mid="${m.id}" data-pay="MANUAL_EXP">습득(교재 12)</button><button class="mma-btn sm" data-act="learnMove" data-mid="${m.id}" data-pay="CASH">습득(350만)</button>`}</div></div>`;
          }).join("")}
        </div>
      </div>`;
  }

  function renderFightTab() {
    const { content, pvp } = getEngines();
    const me = getMe();
    const f = findMyFighter(store.uiWeekly.selectedFighterId);
    const em = content.EMERGENCY_MATCH_MISSIONS.find(x => x.id === store.uiWeekly.emergencyMissionId);
    const ev = content.DRAMA_EVENTS.find(x => x.id === store.uiWeekly.dramaEventId);
    const myMatch = viewerState.match || (store.weeklyMatchups || []).find(m => m.sideA.userId === store.currentUserId || m.sideB.userId === store.currentUserId);
    const sched = getKstScheduleV98();
    const wed = getWedLiveClockState();
    const lockedSparring = sched.isWednesdayKst;

    const sideAName = myMatch && myMatch.sideA && myMatch.sideA.fighter ? `${myMatch.sideA.fighter.flag || ""} ${myMatch.sideA.fighter.name}` : (f ? `${f.flag || ""} ${f.name}` : "출전자 대기");
    const sideBName = myMatch && myMatch.sideB && myMatch.sideB.fighter ? `${myMatch.sideB.fighter.flag || ""} ${myMatch.sideB.fighter.name}` : "상대 매칭 대기";

    // BB CHAMPION lookup
    const lightChamp = store.league && store.league.divisions && store.league.divisions.LIGHT && store.league.divisions.LIGHT.champion;
    const heavyChamp = store.league && store.league.divisions && store.league.divisions.HEAVY && store.league.divisions.HEAVY.champion;
    const champName = (heavyChamp && heavyChamp.fighterName) || (lightChamp && lightChamp.fighterName) || null;
    const nextNumCountdown = formatCountdownV98(sched.nextNumberedStartMs);

    const existingLogs = (viewerState.timeline && viewerState.timeline.length)
      ? viewerState.timeline.filter(ev => ev.tSec <= viewerState.elapsedSec + 0.01).map(ev => `<div class="mma-log-line ${ev.kind || classifyLogLine(ev.text || "")}">${formatLogHtmlV97(ev.text || "", myMatch)}</div>`).join("")
      : `<div class="c-muted">랜덤 스파링 매칭 또는 수요일 20:00 KST <strong>BB LIVE</strong> 자동 경기에서 2D 픽셀 옥타곤 뷰어와 15분 실시간 문자 중계(1,200자+)가 동시에 재생됩니다.</div>`;

    const history = loadMatchHistoryV98();
    const histHtml = history.length
      ? `<div class="mma-hist-list">${history.slice(0, 12).map(h => {
          const dt = new Date(h.playedAtMs || Date.now());
          const dtTxt = `${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
          const outCls = h.outcome === "WIN" ? "win" : (h.outcome === "LOSS" ? "loss" : "draw");
          const outLbl = h.outcome === "WIN" ? "승" : (h.outcome === "LOSS" ? "패" : "무");
          const modeLbl = h.isTitle ? "BB 타이틀전" : (h.mode === "sparring" ? "스파링" : "파이트 나이트");
          return `<div class="mma-hist-row">
            <div><span class="${outCls}">[${outLbl}]</span> <strong>${esc(h.redFighterSnapshot.name)}</strong> vs <strong>${esc(h.blueFighterSnapshot.name)}</strong> <span class="mma-badge ${h.isTitle ? "gold" : ""}">${modeLbl}</span></div>
            <div class="mma-row"><span class="c-muted" style="font-size:0.74rem;">${esc(h.method)} · ${dtTxt}</span><button class="mma-btn sm" data-act="replayHist" data-hid="${esc(h.matchId)}">다시보기</button></div>
          </div>`;
        }).join("")}</div>`
      : `<div class="c-muted" style="font-size:0.8rem;">아직 종료된 경기 기록이 없습니다. 경기가 100% 종료되면 자동으로 기록됩니다.</div>`;

    return `
      <div class="mma-champ-banner">
        <div class="mma-row">
          <span class="mma-badge champ">👑 BB CHAMPION</span>
          <strong>${champName ? esc(champName) : "공석 · 2주차 넘버링 결정전"}</strong>
        </div>
        <span class="c-muted" style="font-size:0.78rem;">다음 타이틀전(BB LIVE 넘버링 ${sched.nextNumberedWeek}주차)까지 <strong class="c-gold">${nextNumCountdown}</strong></span>
      </div>

      <div class="mma-auto-panel ${sched.isNumbered ? "numbered" : ""}">
        <div class="mma-card-head" style="margin-bottom:4px;">
          <div class="mma-row">
            <span class="mma-badge ${sched.isLiveNow ? "live" : (sched.isNumbered ? "gold" : "mint")}">${sched.isLiveNow ? "● BB LIVE 방송 중" : "무인 자동 스케줄"}</span>
            <strong>${esc(sched.eventTitle)}</strong>
          </div>
          <span class="c-muted" id="mma-wed-countdown">${esc(wed.countdownLabel)}</span>
        </div>
        <div class="mma-auto-grid">
          <div class="mma-auto-item"><div class="k">현재 주차 (KST 기준)</div><div class="v c-blue">시즌 ${sched.season} · ${sched.weekNumber}주차</div></div>
          <div class="mma-auto-item"><div class="k">이번 주 대회 종류</div><div class="v ${sched.isNumbered ? "c-gold" : "c-mint"}">${esc(sched.shortType)}</div></div>
          <div class="mma-auto-item"><div class="k">다음 자동 경기</div><div class="v">${sched.isLiveNow ? "지금 진행 중" : `수 20:00 (${formatCountdownV98(sched.nextWedStartMs)})`}</div></div>
          <div class="mma-auto-item"><div class="k">자동 정산 상태</div><div class="v c-mint">월 00:00 KST 자동 전환</div></div>
        </div>
      </div>

      <div class="mma-oct-wrap">
        <div class="mma-card-head" style="margin-bottom:8px;">
          <div class="mma-row">
            <span class="mma-badge ${sched.isLiveNow && viewerState.mode === "LIVE" ? "live" : "mint"}">${sched.isLiveNow && viewerState.mode === "LIVE" ? "● BB LIVE" : "2D 옥타곤 뷰어"}</span>
            <strong>BB LIVE · 매주 수 20:00 KST (실시간 15분)</strong>
          </div>
          <div class="mma-row">
            <button class="mma-btn sm ${soundEnabled ? "sound-on" : ""}" data-act="toggleSound">${soundEnabled ? "🔔 소리 ON" : "🔕 무음"}</button>
            <button class="mma-btn sm ${viewerState.mode === "REPLAY" && viewerState.speed === 1 ? "primary" : ""}" data-act="viewerSpeed" data-spd="1">1x</button>
            <button class="mma-btn sm ${viewerState.mode === "REPLAY" && viewerState.speed === 5 ? "primary" : ""}" data-act="viewerSpeed" data-spd="5">5x</button>
            <button class="mma-btn sm ${viewerState.mode === "REPLAY" && viewerState.speed === 15 ? "primary" : ""}" data-act="viewerSpeed" data-spd="15">15x</button>
            <button class="mma-btn sm" data-act="viewerPause">${viewerState.paused ? "재생" : "정지"}</button>
            <button class="mma-btn sm gold" data-act="randomSparring" ${lockedSparring ? "disabled" : ""}>랜덤 스파링 매칭</button>
          </div>
        </div>
        ${lockedSparring ? `<div class="mma-wed-lock-note">수요일은 오후 8시 공식 자동 경기 날이라 랜덤 스파링이 열리지 않습니다.</div>` : ""}
        <div class="mma-oct-hud" style="margin-top:8px;">
          <div class="mma-oct-side red-corner">
            <div class="mma-oct-name"><span class="mma-corner-chip red">RED</span> ${esc(sideAName)}</div>
            <div class="mma-oct-bar hp red-hp"><i id="mma-hp-a" style="width:100%;"></i></div>
            <div class="mma-oct-bar st"><i id="mma-st-a" style="width:100%;"></i></div>
          </div>
          <div class="mma-oct-clock">
            <div class="r" id="mma-oct-round">${sched.isLiveNow ? "● LIVE · R1" : "미리보기 · R1"}</div>
            <div class="t" id="mma-oct-clock-txt">00:00 / 04:50</div>
            <div class="p" id="mma-oct-pos">스탠딩 거리전</div>
          </div>
          <div class="mma-oct-side right blue-corner">
            <div class="mma-oct-name">${esc(sideBName)} <span class="mma-corner-chip blue">BLUE</span></div>
            <div class="mma-oct-bar hp blue-hp"><i id="mma-hp-b" style="width:100%; margin-left:auto;"></i></div>
            <div class="mma-oct-bar st"><i id="mma-st-b" style="width:100%; margin-left:auto;"></i></div>
          </div>
        </div>
        <div class="mma-oct-canvas-box">
          <canvas id="mma-octagon-canvas" class="mma-oct-canvas" width="760" height="420"></canvas>
          <div class="mma-oct-overlay">
            <div id="mma-tag-a" class="mma-oct-tag red" style="left:36%; top:46%;">${esc(sideAName)}</div>
            <div id="mma-tag-b" class="mma-oct-tag blue" style="left:64%; top:46%;">${esc(sideBName)}</div>
            <div id="mma-oct-callout" class="mma-oct-callout"></div>
            <div id="mma-oct-pos-chip" class="mma-oct-pos-chip">스탠딩 거리전</div>
            <div id="mma-bell-banner" class="mma-bell-banner"></div>
          </div>
        </div>
        <div class="mma-oct-ticker" id="mma-oct-ticker">대기 중 · BB LIVE (수요일 20:00 KST) 자동 경기 시 접속 즉시 현재 라운드 경과 시점으로 자동 동기화됩니다.</div>
        <div class="mma-live-stats" aria-label="실시간 누적 스탯">
          <div class="mma-ls-row"><div class="mma-ls-val-a" id="mma-ls-sig-a">0</div><div class="mma-ls-lbl">유효타 (SIG)</div><div class="mma-ls-val-b" id="mma-ls-sig-b">0</div></div>
          <div class="mma-ls-row"><div class="mma-ls-val-a" id="mma-ls-td-a">0/0</div><div class="mma-ls-lbl">테이크다운 (TD)</div><div class="mma-ls-val-b" id="mma-ls-td-b">0/0</div></div>
          <div class="mma-ls-row"><div class="mma-ls-val-a" id="mma-ls-ctrl-a">00:00</div><div class="mma-ls-lbl">컨트롤 (CTRL)</div><div class="mma-ls-val-b" id="mma-ls-ctrl-b">00:00</div></div>
          <div class="mma-ls-row"><div class="mma-ls-val-a" id="mma-ls-kd-a">0</div><div class="mma-ls-lbl">녹다운 (KD)</div><div class="mma-ls-val-b" id="mma-ls-kd-b">0</div></div>
        </div>
      </div>

      <div class="mma-grid-2">
        <div>
          <div class="mma-card">
            <div class="mma-card-head"><h3><i class="mma-live-dot"></i>실시간 문자 중계 (15분 · 1,200자+)</h3><span class="mma-badge mint">실시간 동기화</span></div>
            <div class="mma-log-meta" id="mma-log-meta">재생 대기 중</div>
            <div class="mma-logbox" id="mma-live-log">${existingLogs}</div>
          </div>
          <div class="mma-card">
            <div class="mma-card-head"><h3>경기 히스토리 & 다시보기</h3><span class="mma-badge">${history.length}경기</span></div>
            ${histHtml}
          </div>
        </div>
        <div>
          <div class="mma-card">
            <div class="mma-card-head"><h3>미디어 데이 · ${esc(ev.title)}</h3><span class="mma-badge ${store.uiWeekly.dramaDone ? "mint" : "gold"}">${store.uiWeekly.dramaDone ? "완료 (+1권)" : "보상: 뽑기권 +1"}</span></div>
            <div class="c-muted" style="margin-bottom:8px;">${esc(ev.desc)}</div>
            ${store.uiWeekly.dramaDone ? `<div style="background:var(--mma-sub); padding:9px; border-radius:8px; color:var(--mma-mint); font-size:0.84rem;">${esc(store.uiWeekly.dramaResultText)}</div>` : ev.choices.map((ch, idx) => `<button class="mma-btn mma-choice-btn" data-act="drama" data-idx="${idx}">${esc(ch.label)}<small>${esc(ch.hint)}</small></button>`).join("")}
          </div>
          <div class="mma-card">
            <div class="mma-card-head"><h3>주간 뽑기권 수급 미션 (미션당 +1회)</h3></div>
            ${content.WEEKLY_TICKET_MISSIONS.map(m => {
              const claimed = Boolean(me.claimedRewards && me.claimedRewards[`MIS_${store.weekKey}_${m.id}`]);
              return `<div class="mma-kv"><span>${esc(m.title)}</span>${claimed ? `<span class="mma-badge mint">수령 완료</span>` : (m.category === "QUIZ" || m.category === "CAMP" ? `<button class="mma-btn sm" data-act="claimMission" data-mid="${m.id}">달성 수령 (+1권)</button>` : `<span class="mma-badge">진행 시 자동 지급</span>`)}</div>`;
            }).join("")}
          </div>
        </div>
      </div>`;
  }

  function renderLeagueTab() {
    const { pvp } = getEngines();
    const lightRanks = pvp.computeWeightClassRankings(store.accounts, store.league, "LIGHT");
    const heavyRanks = pvp.computeWeightClassRankings(store.accounts, store.league, "HEAVY");
    const gymRanks = pvp.computeGymRankings(store.accounts, store.league);
    const myGrudges = (store.league.grudges || []).filter(g => g.fromUserId === store.currentUserId && g.status === "ISSUED");
    const incomingGrudges = (store.league.grudges || []).filter(g => g.targetUserId === store.currentUserId && g.status === "DECLARED");

    const rankTable = (title, rows) => `<div class="mma-card"><div class="mma-card-head"><h3>${title}</h3></div><table class="mma-table"><thead><tr><th>순위</th><th>파이터</th><th>체육관</th><th class="num">전적</th><th class="num">ELO</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r.isChampion ? `<span class="mma-badge gold">C</span>` : r.rank}</td><td><strong>${esc(r.name)}</strong> ${r.suspensionWeeks > 0 ? `<span class="mma-badge red">결장 ${r.suspensionWeeks}주</span>` : ""}</td><td class="c-muted">${esc(r.gymName)}</td><td class="num">${r.wins}승 ${r.losses}패</td><td class="num c-mint"><strong>${r.elo}</strong></td></tr>`).join("")}</tbody></table></div>`;

    return `
      <div class="mma-card">
        <div class="mma-card-head"><h3>도장 복수전 (수락 시 파이트머니 1.5배 + 승자 뽑기권 +1장)</h3></div>
        ${myGrudges.length ? myGrudges.map(g => `<div class="mma-move-item"><div><strong>${esc((store.accounts[g.targetUserId] || {}).gymName || g.targetUserId)}</strong> 대상 복수권 보유 (유효 ${g.expiresWeek}주차까지)</div><div class="mma-row"><button class="mma-btn primary sm" data-act="declareGrudge" data-gid="${g.id}" data-wc="LIGHT">경량급 복수전 선포</button><button class="mma-btn gold sm" data-act="declareGrudge" data-gid="${g.id}" data-wc="HEAVY">중량급 복수전 선포</button></div></div>`).join("") : `<div class="c-muted">보유 중인 복수권이 없습니다.</div>`}
        ${incomingGrudges.map(g => `<div class="mma-banner warn" style="margin-top:8px;"><span>${esc((store.accounts[g.fromUserId] || {}).gymName)}에서 [${g.weightClass === "LIGHT" ? "경량급" : "중량급"}] 도장 복수전을 선포했습니다!</span><div class="mma-row"><button class="mma-btn primary sm" data-act="respGrudge" data-gid="${g.id}" data-acc="1">수락 (1.5배)</button><button class="mma-btn danger sm" data-act="respGrudge" data-gid="${g.id}" data-acc="0">거절</button></div></div>`).join("")}
      </div>
      <div class="mma-grid-2">${rankTable("경량급 ELO 랭킹 & 챔피언", lightRanks)}${rankTable("중량급 ELO 랭킹 & 챔피언", heavyRanks)}</div>
      <div class="mma-card"><div class="mma-card-head"><h3>체육관 종합 랭킹 (4인 ELO 합계 + 벨트당 +150점)</h3></div><table class="mma-table"><thead><tr><th>순위</th><th>체육관</th><th class="num">보유 선수</th><th class="num">벨트</th><th class="num">종합 점수</th></tr></thead><tbody>${gymRanks.map(g => `<tr><td>${g.rank}</td><td><strong>${esc(g.gymName)}</strong></td><td class="num">${g.rosterCount}명</td><td class="num">${g.belts}개</td><td class="num c-gold"><strong>${g.totalScore}</strong></td></tr>`).join("")}</tbody></table></div>`;
  }

  function renderFinanceTab() {
    const { pvp } = getEngines();
    const me = getMe();
    const moveCosts = { 1: 0, 2: 600, 3: 1800, 4: 4000 };
    return `
      <div class="mma-card">
        <div class="mma-card-head"><h3>체육관 시설 등급 (하위 시설 무료 다운그레이드로 파산 방어)</h3></div>
        <div class="mma-grid-4">${pvp.GYMS.map(g => {
          const cur = g.tier === me.gymTier, up = g.tier > me.gymTier;
          return `<div class="mma-fcard ${cur ? "selected" : ""}"><strong>${g.tier}단계 · ${g.name}</strong><div class="c-muted">고정비 ${g.fixedWeekly}만 / 1인 ${g.perFighter}만 / 재활 ${g.rehabPerInjured}만</div><div class="c-muted">훈련 <strong class="c-mint">+${Math.round(g.trainBonus * 100)}%</strong> · 한도 ${g.debtLimit}만</div><button class="mma-btn sm ${cur ? "" : up ? "primary" : "gold"}" data-act="gymTier" data-tier="${g.tier}" ${cur ? "disabled" : ""}>${cur ? "현재 사용 중" : up ? `확장 이전 (-${moveCosts[g.tier]}만)` : "무료 다운그레이드"}</button></div>`;
        }).join("")}</div>
      </div>
      <div class="mma-grid-2">
        <div class="mma-card"><div class="mma-card-head"><h3>관장 부업 (이번 주 급전 확보)</h3></div><div class="mma-row"><button class="mma-btn sm ${me.sideJob === "NONE" ? "primary" : ""}" data-act="sideJob" data-job="NONE">부업 안 함</button><button class="mma-btn sm ${me.sideJob === "SEMINAR" ? "gold" : ""}" data-act="sideJob" data-job="SEMINAR">일일 세미나 (+120만 / 효율-30%)</button><button class="mma-btn sm ${me.sideJob === "COACHING" ? "gold" : ""}" data-act="sideJob" data-job="COACHING">원정 코칭 (+250만 / 효율-40%)</button></div></div>
        <div class="mma-card"><div class="mma-card-head"><h3>스폰서 계약</h3></div><div class="c-muted" style="margin-bottom:8px;">현재: <strong style="color:var(--mma-text)">${me.sponsor ? esc(me.sponsor.name) + " (" + me.sponsor.baseWeekly + "만/주)" : "없음"}</strong></div><div class="mma-row"><button class="mma-btn sm" data-act="sponsor" data-name="지역 피트니스 체인" data-val="160">피트니스 체인 (160만)</button><button class="mma-btn sm" data-act="sponsor" data-name="보충제 전문 기업" data-val="320">보충제 기업 (320만)</button></div></div>
      </div>
      <div class="mma-card"><div class="mma-card-head"><h3>최근 주간 정산 장부</h3></div><table class="mma-table"><thead><tr><th>주차</th><th class="num">수입</th><th class="num">지출</th><th class="num">순손익</th><th class="num">잔고</th><th>상태</th></tr></thead><tbody>${(me.ledger || []).length ? me.ledger.map(l => `<tr><td>${esc(l.weekKey)}</td><td class="num c-mint">+${l.income}</td><td class="num c-red">-${l.expense}</td><td class="num ${l.net >= 0 ? "c-mint" : "c-red"}">${l.net >= 0 ? "+" : ""}${l.net}</td><td class="num"><strong>${l.balance}만</strong></td><td>${l.bankruptcyState}</td></tr>`).join("") : `<tr><td colspan="6" class="c-muted" style="text-align:center;">아직 정산 기록이 없습니다.</td></tr>`}</tbody></table></div>`;
  }

  function renderHofTab() {
    const { gacha } = getEngines();
    const me = getMe();
    const hof = me.hallOfFame || [];
    const hist = me.retiredHistory || [];

    const hofCards = hof.length
      ? `<div class="mma-grid-3">${hof.map(hf => {
          const st = gacha.getHofClaimStatus(hf);
          const gm = gacha.GRADES[hf.grade] || gacha.GRADES.LOCAL;
          return `
            <div class="mma-fcard hof">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong>${esc(hf.flag || "")} ${esc(hf.name)}</strong>
                <span class="mma-badge gold">HOF 헌액</span>
              </div>
              <div class="mma-row">
                <span class="mma-badge country">${esc(hf.nationality || "")}</span>
                <span class="mma-badge" style="color:${gm.color}">${gm.name}</span>
                <span class="mma-badge">${hf.ageAtRetire || 45}세 은퇴</span>
              </div>
              <div class="c-muted" style="font-size:0.78rem;">통산 전적: <strong class="c-mint">${hf.wins || 0}승 ${hf.losses || 0}패</strong> · 누적 수령 ${hf.hofClaimCount || 0}회</div>
              <div style="margin-top:auto;">
                <div class="c-muted" style="font-size:0.74rem; margin-bottom:5px;">주기 보상: 7일마다 뽑기권 +${gacha.CONFIG.HOF_WEEKLY_TICKETS}장 (${esc(st.remainingLabel)})</div>
                <button class="mma-btn gold sm" style="width:100%;" data-act="claimHof" data-hid="${hf.id}" ${st.canClaim ? "" : "disabled"}>
                  ${st.canClaim ? `뽑기권 +${gacha.CONFIG.HOF_WEEKLY_TICKETS}장 수령하기` : `쿨다운 중 (${st.remainingLabel})`}
                </button>
              </div>
            </div>`;
        }).join("")}</div>`
      : `<div class="c-muted">아직 명예의 전당에 헌액된 선수가 없습니다. 로스터 카드에서 <strong>은퇴식→HOF</strong> 버튼을 누르면 영구 전시되며 7일마다 뽑기권 +5장을 수령할 수 있습니다.</div>`;

    const histRows = hist.length
      ? hist.map(r => `<tr><td>${esc(r.flag || "")} <strong>${esc(r.name)}</strong></td><td>${r.retireType === "CEREMONY" ? `<span class="mma-badge gold">은퇴식 (HOF)</span>` : `<span class="mma-badge light">조기 은퇴 (1% 전승)</span>`}</td><td>${r.ageAtRetire || "-"}세</td><td>${r.wins || 0}승 ${r.losses || 0}패</td><td class="c-muted">${r.targetFighterName ? `${esc(r.targetFighterName)}에게 1% 전승` : "영구 헌액"}</td></tr>`).join("")
      : `<tr><td colspan="5" class="c-muted" style="text-align:center;">은퇴 기록이 없습니다.</td></tr>`;

    return `
      <div class="mma-card">
        <div class="mma-card-head">
          <h2>명예의 전당 (HOF · ${hof.length} / ${gacha.CONFIG.HOF_MAX_SLOTS}명)</h2>
          <span class="mma-badge gold">7일마다 선수당 뽑기권 +5장 (중복 수령 방지)</span>
        </div>
        <div class="mma-banner info" style="margin-bottom:12px;">
          <span><strong>경제 밸런스 요약:</strong> 주간 한도 20회 · 승부예측 1위 +10 / 2위 +5 · 주간 퀴즈 1위 +5 · HOF 은퇴 선수당 +5/주 · 블랙 등급 기본 확률 <strong>0.3%</strong> (200회 천장)</span>
        </div>
        ${hofCards}
      </div>
      <div class="mma-card">
        <div class="mma-card-head"><h3>은퇴 & 능력치 1% 전승 기록</h3></div>
        <table class="mma-table"><thead><tr><th>선수</th><th>구분</th><th>은퇴 나이</th><th>전적</th><th>비고</th></tr></thead><tbody>${histRows}</tbody></table>
      </div>`;
  }

  function render() {
    if (!containerEl || !store) return;
    const me = getMe();
    const bodyHtml =
      activeSubTab === "roster" ? renderRosterTab() :
      activeSubTab === "gacha" ? renderGachaTab() :
      activeSubTab === "skills" ? renderSkillsTab() :
      activeSubTab === "fight" ? renderFightTab() :
      activeSubTab === "league" ? renderLeagueTab() :
      activeSubTab === "hof" ? renderHofTab() :
      renderFinanceTab();

    containerEl.innerHTML = `<div class="mma-wrap">${renderHud()}<div class="mma-nav"><button class="mma-nav-btn ${activeSubTab === "roster" ? "active" : ""}" data-act="tab" data-tab="roster">1. 로스터 (${getMyFighters().length}/4)</button><button class="mma-nav-btn ${activeSubTab === "gacha" ? "active" : ""}" data-act="tab" data-tab="gacha">2. 뽑기 ${me.pendingTray.length ? "(" + me.pendingTray.length + ")" : ""}</button><button class="mma-nav-btn ${activeSubTab === "skills" ? "active" : ""}" data-act="tab" data-tab="skills">3. 기술 연구소(150)</button><button class="mma-nav-btn ${activeSubTab === "fight" ? "active" : ""}" data-act="tab" data-tab="fight">4. 2D 라이브 & 매치</button><button class="mma-nav-btn ${activeSubTab === "league" ? "active" : ""}" data-act="tab" data-tab="league">5. 랭킹 & 복수전</button><button class="mma-nav-btn ${activeSubTab === "finance" ? "active" : ""}" data-act="tab" data-tab="finance">6. 시설 & 장부</button><button class="mma-nav-btn ${activeSubTab === "hof" ? "active" : ""}" data-act="tab" data-tab="hof">7. 명예의 전당 (${(me.hallOfFame || []).length})</button></div>${bodyHtml}<div class="mma-toast"></div></div>`;

    if (activeSubTab === "fight") updateViewerDom();
  }

  function bindEvents() {
    if (eventsBound) return;
    eventsBound = true;
    containerEl.addEventListener("click", e => {
      const btn = e.target.closest("[data-act]");
      if (!btn || btn.disabled) return;
      const act = btn.dataset.act;
      if (act === "tab") actions.switchTab(btn.dataset.tab);
      else if (act === "goGacha") { gachaBannerWeight = btn.dataset.wc; actions.switchTab("gacha"); }
      else if (act === "bannerWc") actions.setGachaBanner(btn.dataset.wc);
      else if (act === "pull") actions.runGacha(btn.dataset.mode, btn.dataset.pay);
      else if (act === "trayRoster") actions.trayToRoster(btn.dataset.tid, btn.dataset.rid);
      else if (act === "trayBench") actions.trayToBench(btn.dataset.tid);
      else if (act === "dismantleTray") actions.dismantleTray();
      else if (act === "benchSwap") actions.swapBenchToRoster(btn.dataset.bid, btn.dataset.rid);
      else if (act === "selectMatch") actions.selectFighterForMatch(btn.dataset.id);
      else if (act === "toggleForced") actions.toggleForcedInjury(btn.dataset.id);
      else if (act === "payRehab") actions.payRehab(btn.dataset.id);
      else if (act === "promote") actions.promoteFighter(btn.dataset.id);
      else if (act === "retirePreview") actions.openRetirePreview(btn.dataset.id);
      else if (act === "confirmEarlyRetire") actions.confirmEarlyRetire(btn.dataset.id);
      else if (act === "ceremonyRetire") actions.runCeremonyRetire(btn.dataset.id);
      else if (act === "claimHof") actions.claimHofTicket(btn.dataset.hid);
      else if (act === "release") actions.releaseFighter(btn.dataset.id);
      else if (act === "randomSparring") actions.runRandomSparring();
      else if (act === "viewerSpeed") {
        viewerState.mode = "REPLAY";
        viewerState.speed = Number(btn.dataset.spd) || 1;
        viewerState.paused = false;
        if (viewerState.match && !viewerState.match.isOfficial) {
          saveActiveMatchStateV98(viewerState.match, { isCompleted: isPlaybackComplete(), lastSpeed: viewerState.speed });
        }
        if (!viewerState.timeline.length) viewerState.timeline = buildViewerTimeline(viewerState.match);
        ensureViewerLoop();
        render();
      }
      else if (act === "viewerPause") {
        viewerState.paused = !viewerState.paused;
        render();
      }
      else if (act === "labCat") { skillLabCategory = btn.dataset.cat; render(); }
      else if (act === "learnMove") {
        const repSel = containerEl.querySelector("#mma-lab-replace");
        actions.learnMove(btn.dataset.mid, btn.dataset.pay, repSel ? repSel.value : null);
      }
      else if (act === "upSig") actions.upgradeSig(btn.dataset.pay);
      else if (act === "addSig") actions.addExtraSig(btn.dataset.mid);
      else if (act === "shiftPocket") actions.shiftPocket(btn.dataset.pk, btn.dataset.pay);
      else if (act === "drama") actions.chooseDrama(Number(btn.dataset.idx));
      else if (act === "claimMission") actions.claimMission(btn.dataset.mid);
      else if (act === "claimBnbc") actions.claimBnbcBridgeRewards();
      else if (act === "toggleSound") { soundEnabled = !soundEnabled; showToast(soundEnabled ? "라운드 벨 효과음 ON" : "효과음 무음(OFF)"); render(); }
      else if (act === "replayHist") {
        const h = loadMatchHistoryV98().find(x => x.matchId === btn.dataset.hid);
        if (h) {
          const m = hydrateMatchFromSnapshotV98(h);
          lastBellKey = "";
          viewerState.match = m;
          viewerState.timeline = buildViewerTimeline(m);
          viewerState.durationSec = 900;
          viewerState.mode = "REPLAY";
          viewerState.speed = 5;
          viewerState.elapsedSec = 0;
          viewerState.paused = false;
          viewerState.revealed = false;
          lastSpoilerRevealed = false;
          renderedLogCount = -1;
          render();
          ensureViewerLoop();
          showToast("과거 경기 결정론적 다시보기 시작 (5x)");
        }
      }
      else if (act === "declareGrudge") actions.declareGrudge(btn.dataset.gid, btn.dataset.wc);
      else if (act === "respGrudge") actions.respondGrudge(btn.dataset.gid, btn.dataset.acc === "1");
      else if (act === "gymTier") actions.changeGymTier(Number(btn.dataset.tier));
      else if (act === "sideJob") actions.setSideJob(btn.dataset.job);
      else if (act === "sponsor") actions.signSponsor(btn.dataset.name, Number(btn.dataset.val));
      else if (act === "wakeUp") actions.wakeUp();
      else if (act === "resetSandbox") actions.resetLocalSandbox();
    });

    containerEl.addEventListener("change", e => {
      const el = e.target;
      if (el.dataset.planId) actions.updateFighterPlan(el.dataset.planId, el.dataset.planField, el.value);
      else if (el.dataset.retireTarget) { retiringTargetFighterId = el.value; render(); }
      else if (el.dataset.tacticField) {
        const f = findMyFighter(store.uiWeekly.selectedFighterId);
        if (f) { f.tactic = f.tactic || {}; f.tactic[el.dataset.tacticField] = el.value; persist(); }
      } else if (el.id === "mma-lab-fighter") { skillLabFighterId = el.value; render(); }
    });

    containerEl.addEventListener("input", e => {
      if (e.target.id === "mma-lab-search") {
        skillLabSearch = e.target.value;
        render();
        const inp = containerEl.querySelector("#mma-lab-search");
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }
    });
  }

  function mount(target, customBridge) {
    containerEl = typeof target === "string" ? document.querySelector(target) : target;
    if (!containerEl) throw new Error("[MMAGymUI] 마운트 대상 요소를 찾을 수 없습니다.");
    bridge = customBridge || null;
    const eng = getEngines();
    if (!eng.gacha || !eng.combat || !eng.pvp || !eng.content || eng.moves.length === 0) {
      containerEl.innerHTML = `<div style="padding:20px; color:#ff5c72;">[MMAGymUI] 필수 모듈(mma-moves/gacha/combat/pvp/content)이 모두 로드되지 않았습니다.</div>`;
      return;
    }
    store = loadInitialStore();
    const meAcc = getMe();
    syncWeeklyPullLedgerV98(meAcc);
    meAcc.matchHistory = loadMatchHistoryV98();
    resumeActiveMatchIfPresentV98();
    bindEvents();
    render();
    ensureViewerLoop();
    return { render, getStore: () => store, getWedLiveClockState, getKstScheduleV98, syncWeeklyPullLedgerV98 };
  }

  return { mount, getWedLiveClockState, mapElapsedToRound, getKstScheduleV98, buildRichTimelineV96, syncWeeklyPullLedgerV98 };
});
