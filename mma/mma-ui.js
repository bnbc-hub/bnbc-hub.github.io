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

  function buildViewerTimeline(match) {
    const logs = (match && match.result && Array.isArray(match.result.logs) && match.result.logs.length)
      ? match.result.logs
      : [
          "=== R1 시작 ===",
          "양 선수가 중앙을 점유하며 날카롭게 거리를 잽니다.",
          "잽과 레그킥 교환으로 긴장감이 높아집니다!",
          "강력한 원투 콤비네이션! 가드 위로 묵직한 충격!",
          "테이크다운 시도! 케이지 쪽으로 몰아붙이는 클린치 공방!",
          "=== R2 시작 ===",
          "카프킥이 적중하며 상대 스텝이 살짝 흔들립니다!",
          "바디 샷 이후 왼손 체크 훅 카운터 적중!",
          "그라운드 전환 성공! 탑 포지션에서 파운딩 압박!",
          "=== R3 시작 ===",
          "체력이 떨어진 양 선수가 난타전에 돌입합니다!",
          "서브미션 그립 시도! 치열한 스크램블 공방!",
          "경기 종료 벨이 울립니다!"
        ];

    const step = 900 / Math.max(1, logs.length);
    return logs.map((text, idx) => {
      let action = "CIRCLE";
      let pos = "스탠딩 거리전";
      let callout = "";
      if (text.includes("클린치") || text.includes("케이지")) { action = "CLINCH"; pos = "클린치"; callout = "CLINCH!"; }
      else if (text.includes("테이크다운") || text.includes("TD")) { action = "TD"; pos = "테이크다운 시도"; callout = "TAKEDOWN!"; }
      else if (text.includes("그라운드") || text.includes("파운딩") || text.includes("탑")) { action = "GROUND"; pos = "그라운드"; callout = "GROUND!"; }
      else if (text.includes("서브미션") || text.includes("초크") || text.includes("암바")) { action = "SUB"; pos = "서브미션 공방"; callout = "SUBMISSION!"; }
      else if (text.includes("카프킥") || text.includes("킥")) { action = "KICK"; pos = "스탠딩 킥 공방"; callout = "KICK!"; }
      else if (text.includes("훅") || text.includes("스트레이트") || text.includes("잽") || text.includes("콤비네이션") || text.includes("시그니처")) { action = "STRIKE"; pos = "스탠딩 타격전"; callout = text.includes("시그니처") ? "SIGNATURE!" : "HIT!"; }
      else if (text.includes("중단") || text.includes("경기 종료")) { action = "FINISH"; pos = "경기 종료"; callout = "FINISH!"; }

      const actor = (idx % 2 === 0) ? "A" : "B";
      const progress = (idx + 1) / logs.length;
      return {
        tSec: idx * step,
        text,
        action,
        pos,
        callout,
        actor,
        hpA: Math.max(12, Math.round(100 - progress * (match && match.result && match.result.winner === "B" ? 76 : 42) - (actor === "B" ? 6 : 0))),
        hpB: Math.max(12, Math.round(100 - progress * (match && match.result && match.result.winner === "A" ? 76 : 42) - (actor === "A" ? 6 : 0))),
        stA: Math.max(22, Math.round(100 - progress * 58)),
        stB: Math.max(22, Math.round(100 - progress * 61))
      };
    });
  }

  function getActiveViewerFrame(elapsedSec) {
    const tl = viewerState.timeline;
    if (!tl || !tl.length) {
      return { text: "대진 확정 후 2D 옥타곤 라이브 시뮬레이션이 재생됩니다.", action: "CIRCLE", pos: "대기 중", callout: "", actor: "A", hpA: 100, hpB: 100, stA: 100, stB: 100 };
    }
    let frame = tl[0];
    for (let i = 0; i < tl.length; i++) {
      if (tl[i].tSec <= elapsedSec) frame = tl[i];
      else break;
    }
    return frame;
  }

  function drawOctagonFrame(canvas, frame, elapsedSec, match) {
    if (!canvas || !canvas.getContext) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) * 0.43;

    ctx.clearRect(0, 0, w, h);

    // 배경 조명
    const bgGrad = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 1.45);
    bgGrad.addColorStop(0, "#172235");
    bgGrad.addColorStop(1, "#06090e");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // 옥타곤 8각형 매트
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (Math.PI / 8) + i * (Math.PI / 4);
      const px = cx + Math.cos(ang) * R;
      const py = cy + Math.sin(ang) * R;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = "#161d29";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#344763";
    ctx.stroke();

    // 내부 케이지 링 & 중앙 서클
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.32, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(46, 229, 181, 0.2)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.font = "bold 18px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("MMA MANAGER", cx, cy);

    // 두 파이터 좌표 (액션 & 시간에 따라 역동적 이동)
    const t = elapsedSec * 1.4;
    const fA = (match && match.sideA && match.sideA.fighter) || { name: "BLUE", flag: "🇰🇷", countryColor: "#3b82f6" };
    const fB = (match && match.sideB && match.sideB.fighter) || { name: "RED",  flag: "🇺🇸", countryColor: "#ef4444" };
    const colA = fA.countryColor || "#3b82f6";
    const colB = fB.countryColor || "#ef4444";

    let dist = 82 + Math.sin(t * 1.1) * 14;
    if (frame.action === "STRIKE" || frame.action === "KICK") dist = 46;
    else if (frame.action === "CLINCH" || frame.action === "TD") dist = 26;
    else if (frame.action === "GROUND" || frame.action === "SUB") dist = 16;

    const orbit = Math.sin(t * 0.45) * 0.35;
    const ax = cx - Math.cos(orbit) * dist + (frame.actor === "A" && frame.action === "STRIKE" ? 12 : 0);
    const ay = cy - Math.sin(orbit) * dist;
    const bx = cx + Math.cos(orbit) * dist - (frame.actor === "B" && frame.action === "STRIKE" ? 12 : 0);
    const by = cy + Math.sin(orbit) * dist;

    // 타격/임팩트 링
    if (frame.action === "STRIKE" || frame.action === "KICK" || frame.action === "FINISH") {
      const ix = frame.actor === "A" ? bx : ax;
      const iy = frame.actor === "A" ? by : ay;
      const pulse = 18 + Math.abs(Math.sin(elapsedSec * 7)) * 18;
      ctx.beginPath();
      ctx.arc(ix, iy, pulse, 0, Math.PI * 2);
      ctx.strokeStyle = frame.action === "FINISH" ? "rgba(255,92,114,0.85)" : "rgba(245,185,66,0.75)";
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // 파이터 그리기 (FM 2D 도트/실루엣 스타일)
    function drawFighter(x, y, col, label, isActor, dir) {
      // 그림자
      ctx.beginPath();
      ctx.ellipse(x, y + 18, 22, 7, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fill();

      // 몸통 원
      ctx.beginPath();
      ctx.arc(x, y, 16, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.lineWidth = isActor ? 3 : 2;
      ctx.strokeStyle = isActor ? "#2ee5b5" : "#e8eef8";
      ctx.stroke();

      // 글러브(스탠스 포인트)
      ctx.beginPath();
      ctx.arc(x + dir * (isActor && frame.action === "STRIKE" ? 26 : 16), y - 5, 6, 0, Math.PI * 2);
      ctx.arc(x + dir * 13, y + 9, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = "#111827";
      ctx.fill();
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // 이름 라벨
      ctx.fillStyle = "#e8eef8";
      ctx.font = "bold 12px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(label, x, y - 28);
    }

    drawFighter(ax, ay, colA, `${fA.flag || ""} ${fA.name || "A"}`.trim(), frame.actor === "A", 1);
    drawFighter(bx, by, colB, `${fB.flag || ""} ${fB.name || "B"}`.trim(), frame.actor === "B", -1);

    // 콜아웃 텍스트
    if (frame.callout) {
      ctx.fillStyle = frame.action === "FINISH" ? "#ff5c72" : "#f5b942";
      ctx.font = "900 20px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(frame.callout, cx, 36);
    }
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

    if (roundEl) roundEl.textContent = (viewerState.mode === "LIVE" && wed.isLive ? "● LIVE · " : "미리보기 · ") + rInfo.label;
    if (clockEl) clockEl.textContent = rInfo.clockText;
    if (posEl) posEl.textContent = frame.pos;
    if (tickerEl) tickerEl.textContent = frame.text;
    if (hpAEl) hpAEl.style.width = `${frame.hpA}%`;
    if (hpBEl) hpBEl.style.width = `${frame.hpB}%`;
    if (stAEl) stAEl.style.width = `${frame.stA}%`;
    if (stBEl) stBEl.style.width = `${frame.stB}%`;
    if (canvas) drawOctagonFrame(canvas, frame, viewerState.elapsedSec, viewerState.match);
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

      const simRes = combat.simulateBout ? combat.simulateBout(myF, opp.fighter, { movesDb: moves, totalRounds: 3 }) : null;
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

      viewerState.match = mockMatch;
      viewerState.timeline = buildViewerTimeline(mockMatch);
      viewerState.mode = "REPLAY";
      viewerState.elapsedSec = 0;
      viewerState.paused = false;
      playbackLogs = mockMatch.result.logs || [];
      playbackIdx = 0;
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
        viewerState.mode = "REPLAY";
        viewerState.elapsedSec = 0;
        viewerState.paused = false;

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
    const box = containerEl && containerEl.querySelector("#mma-live-log");
    if (!box) return;
    box.innerHTML = "";
    const step = () => {
      if (playbackIdx >= playbackLogs.length) return;
      const line = playbackLogs[playbackIdx++];
      const div = document.createElement("div");
      div.className = `mma-log-line ${classifyLogLine(line)}`;
      div.textContent = line;
      box.appendChild(div);
      box.scrollTop = box.scrollHeight;
      playbackTimer = setTimeout(step, 180);
    };
    step();
  }

  function skipLogPlayback() {
    clearTimeout(playbackTimer);
    const box = containerEl && containerEl.querySelector("#mma-live-log");
    if (!box) return;
    while (playbackIdx < playbackLogs.length) {
      const line = playbackLogs[playbackIdx++];
      const div = document.createElement("div");
      div.className = `mma-log-line ${classifyLogLine(line)}`;
      div.textContent = line;
      box.appendChild(div);
    }
    box.scrollTop = box.scrollHeight;
    if (viewerState.timeline.length) {
      viewerState.elapsedSec = viewerState.durationSec;
      updateViewerDom();
    }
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
          <div class="mma-kpi"><div class="k">시즌 / 주차</div><div class="v c-blue">S${store.league.season} · ${store.league.currentWeek}주차</div></div>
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
    const { content } = getEngines();
    const me = getMe();
    const f = findMyFighter(store.uiWeekly.selectedFighterId);
    const em = content.EMERGENCY_MATCH_MISSIONS.find(x => x.id === store.uiWeekly.emergencyMissionId);
    const ev = content.DRAMA_EVENTS.find(x => x.id === store.uiWeekly.dramaEventId);
    const myMatch = viewerState.match || (store.weeklyMatchups || []).find(m => m.sideA.userId === store.currentUserId || m.sideB.userId === store.currentUserId);
    const locked = store.uiWeekly.phase !== "CAMP";
    const wed = getWedLiveClockState();

    const sideAName = myMatch && myMatch.sideA && myMatch.sideA.fighter ? `${myMatch.sideA.fighter.flag || ""} ${myMatch.sideA.fighter.name}` : (f ? `${f.flag || ""} ${f.name}` : "출전자 대기");
    const sideBName = myMatch && myMatch.sideB && myMatch.sideB.fighter ? `${myMatch.sideB.fighter.flag || ""} ${myMatch.sideB.fighter.name}` : "상대 매칭 대기";

    const matchCardHtml = myMatch
      ? `<div class="mma-fcard" style="margin-bottom:10px;"><div class="mma-row"><span class="mma-badge ${myMatch.weightClass === "LIGHT" ? "light" : "heavy"}">${myMatch.weightClass === "LIGHT" ? "경량급" : "중량급"} ${myMatch.totalRounds || 3}R</span>${myMatch.isTitle ? `<span class="mma-badge gold">★ 타이틀전 (1.5배)</span>` : ""}${myMatch.isRival ? `<span class="mma-badge red">도장 라이벌전 (1.5배)</span>` : ""}${myMatch.isAiSparring ? `<span class="mma-badge">AI 스파링</span>` : `<span class="mma-badge mint">실전 유저 PvP</span>`}</div><strong style="font-size:1.05rem;">${esc(myMatch.sideA.gymName)} vs ${esc(myMatch.sideB.gymName)}</strong>${myMatch.result ? `<div class="c-mint">결과: ${esc(myMatch.result.winnerName || "무승부")} (${myMatch.result.method}${myMatch.result.finishMove ? " · " + myMatch.result.finishMove : ""}) ${myMatch.result.beltEvent ? " | " + esc(myMatch.result.beltEvent) : ""}</div>` : ""}</div>`
      : (f ? `<div class="c-muted" style="margin-bottom:10px;">출전 지정: <strong style="color:var(--mma-mint)">${esc(f.flag || "")} ${esc(f.name)}</strong> (${f.weightClass === "LIGHT" ? "경량급" : "중량급"} · 스카우팅 +${store.uiWeekly.scoutingBonus})</div>` : `<div class="c-red">출전 선수를 지정하세요.</div>`);

    const tacticHtml = f ? `<div class="mma-grid-3" style="margin-bottom:10px;"><select data-tactic-field="focus" ${locked ? "disabled" : ""}><option value="BALANCE" ${(f.tactic && f.tactic.focus) === "BALANCE" ? "selected" : ""}>전술: 밸런스</option><option value="STRIKE" ${(f.tactic && f.tactic.focus) === "STRIKE" ? "selected" : ""}>타격 집중</option><option value="GRAPPLE" ${(f.tactic && f.tactic.focus) === "GRAPPLE" ? "selected" : ""}>그래플링 집중</option></select><select data-tactic-field="pace" ${locked ? "disabled" : ""}><option value="NORMAL" ${(f.tactic && f.tactic.pace) === "NORMAL" ? "selected" : ""}>페이싱: 표준</option><option value="FINISH" ${(f.tactic && f.tactic.pace) === "FINISH" ? "selected" : ""}>피니시 집착</option><option value="DECISION" ${(f.tactic && f.tactic.pace) === "DECISION" ? "selected" : ""}>안전 판정</option></select><select data-tactic-field="style" ${locked ? "disabled" : ""}><option value="BALANCED" ${(f.tactic && f.tactic.style) === "BALANCED" ? "selected" : ""}>상성: 무상성</option><option value="PRESSURE_WRESTLE" ${(f.tactic && f.tactic.style) === "PRESSURE_WRESTLE" ? "selected" : ""}>압박 레슬링</option><option value="OUTFIGHT" ${(f.tactic && f.tactic.style) === "OUTFIGHT" ? "selected" : ""}>아웃파이팅</option><option value="COUNTER_FINISH" ${(f.tactic && f.tactic.style) === "COUNTER_FINISH" ? "selected" : ""}>카운터/피니시</option></select></div>` : "";

    const existingLogs = (myMatch && myMatch.result && myMatch.result.logs)
      ? myMatch.result.logs.map(l => `<div class="mma-log-line ${classifyLogLine(l)}">${esc(l)}</div>`).join("")
      : `<div class="c-muted">대진 확정 또는 랜덤 스파링 매칭을 실행하면 2D 옥타곤 라이브 뷰어와 문자 중계가 동시에 재생됩니다.</div>`;

    return `
      <div class="mma-title-placeholder">
        <div>
          <span class="mma-badge gold">★ 타이틀전</span>
          <strong style="margin-left:6px;">추후 오픈 (미정 · 다음 주 수요일 예정)</strong>
        </div>
        <span class="c-muted" id="mma-wed-countdown">${esc(wed.countdownLabel)}</span>
      </div>

      <div class="mma-oct-wrap">
        <div class="mma-card-head" style="margin-bottom:8px;">
          <div class="mma-row">
            <span class="mma-badge ${wed.isLive && viewerState.mode === "LIVE" ? "live" : "mint"}">${wed.isLive && viewerState.mode === "LIVE" ? "● LIVE 방송" : "2D 옥타곤 뷰어"}</span>
            <strong>수요일 20:00 KST 자동 매치 (실시간 15분 · R1→R2→R3)</strong>
          </div>
          <div class="mma-row">
            <button class="mma-btn sm ${viewerState.mode === "REPLAY" && viewerState.speed === 1 ? "primary" : ""}" data-act="viewerSpeed" data-spd="1">다시보기 1x</button>
            <button class="mma-btn sm ${viewerState.mode === "REPLAY" && viewerState.speed === 5 ? "primary" : ""}" data-act="viewerSpeed" data-spd="5">5x</button>
            <button class="mma-btn sm ${viewerState.mode === "REPLAY" && viewerState.speed === 15 ? "primary" : ""}" data-act="viewerSpeed" data-spd="15">15x</button>
            <button class="mma-btn sm" data-act="viewerPause">${viewerState.paused ? "재생" : "정지"}</button>
            <button class="mma-btn sm gold" data-act="randomSparring">랜덤 스파링 매칭</button>
          </div>
        </div>
        <div class="mma-oct-hud">
          <div class="mma-oct-side">
            <div class="mma-oct-name">${esc(sideAName)}</div>
            <div class="mma-oct-bar hp"><i id="mma-hp-a" style="width:100%;"></i></div>
            <div class="mma-oct-bar st"><i id="mma-st-a" style="width:100%;"></i></div>
          </div>
          <div class="mma-oct-clock">
            <div class="r" id="mma-oct-round">${wed.isLive ? "● LIVE · R1" : "미리보기 · R1"}</div>
            <div class="t" id="mma-oct-clock-txt">00:00 / 04:50</div>
            <div class="p" id="mma-oct-pos">스탠딩 거리전</div>
          </div>
          <div class="mma-oct-side right">
            <div class="mma-oct-name">${esc(sideBName)}</div>
            <div class="mma-oct-bar hp"><i id="mma-hp-b" style="width:100%; margin-left:auto;"></i></div>
            <div class="mma-oct-bar st"><i id="mma-st-b" style="width:100%; margin-left:auto;"></i></div>
          </div>
        </div>
        <div class="mma-oct-canvas-box">
          <canvas id="mma-octagon-canvas" class="mma-oct-canvas" width="760" height="420"></canvas>
        </div>
        <div class="mma-oct-ticker" id="mma-oct-ticker">대기 중 · 수요일 20:00 KST 정규 매치 시 접속 즉시 현재 라운드 경과 시점으로 자동 동기화됩니다.</div>
      </div>

      <div class="mma-grid-2">
        <div>
          <div class="mma-card">
            <div class="mma-card-head"><h2>주간 PvP 파이트 나이트</h2><span class="mma-badge gold">긴급 미션: ${esc(em.title)} (+${em.rewardCash}만 / +1권)</span></div>
            ${matchCardHtml}${tacticHtml}
            <div class="mma-row">
              <button class="mma-btn primary" data-act="fridayMatch" ${store.uiWeekly.phase !== "CAMP" ? "disabled" : ""}>1. 대진 확정</button>
              <button class="mma-btn gold" data-act="saturdayFight" ${store.uiWeekly.phase !== "MATCHED" ? "disabled" : ""}>2. 파이트 나이트 시작</button>
              <button class="mma-btn danger" data-act="sundaySettle" ${store.uiWeekly.phase !== "FOUGHT" ? "disabled" : ""}>3. 정산 & 다음 주</button>
            </div>
          </div>
          <div class="mma-card">
            <div class="mma-card-head"><h3>실시간 문자 중계</h3><button class="mma-btn sm" data-act="skipLog">즉시 끝까지 보기</button></div>
            <div class="mma-logbox" id="mma-live-log">${existingLogs}</div>
          </div>
        </div>
        <div>
          <div class="mma-card">
            <div class="mma-card-head"><h3>미디어 데이 · ${esc(ev.title)}</h3><span class="mma-badge ${store.uiWeekly.dramaDone ? "mint" : "gold"}">${store.uiWeekly.dramaDone ? "완료 (+1권)" : "보상: 뽑기권 +1"}</span></div>
            <div class="c-muted" style="margin-bottom:8px;">${esc(ev.desc)}</div>
            ${store.uiWeekly.dramaDone ? `<div style="background:var(--mma-sub); padding:9px; border-radius:8px; color:var(--mma-mint); font-size:0.84rem;">${esc(store.uiWeekly.dramaResultText)}</div>` : ev.choices.map((ch, idx) => `<button class="mma-btn mma-choice-btn" data-act="drama" data-idx="${idx}" ${locked ? "disabled" : ""}><span>${esc(ch.label)}</span><small>${esc(ch.hint)}</small></button>`).join("")}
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
      else if (act === "fridayMatch") actions.runFridayMatching();
      else if (act === "saturdayFight") actions.runSaturdayFightNight();
      else if (act === "sundaySettle") actions.runSundaySettle();
      else if (act === "skipLog") skipLogPlayback();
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
    bindEvents();
    render();
    ensureViewerLoop();
    return { render, getStore: () => store, getWedLiveClockState };
  }

  return { mount, getWedLiveClockState, mapElapsedToRound };
});
