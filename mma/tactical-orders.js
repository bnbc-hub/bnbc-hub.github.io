/**
 * ============================================================================
 * BNBC TACTICAL ORDERS v237 (mma/tactical-orders.js)
 * ============================================================================
 * BB 스파링 & BB LIVE 공용 세컨드 작전 명령 모듈.
 * - 기존 combat 엔진 / SQL 스키마를 깨뜨리지 않는 경량 확장 레이어.
 * - BNBC_CORE.bus('tactical:order')로 실시간 중계·UI·모디파이어를 단일 동기화.
 * ============================================================================
 */
(function (root) {
  "use strict";

  var VERSION = "v237";
  var ORDERS = [
    {
      id: "PRESSURE",
      label: "🔥 타격 압박",
      shortDesc: "타격 빈도·데미지↑ / 스태미너 소모↑",
      cooldownSec: 12,
      minRound: 1,
      modifiers: { strikeFreq: 1.25, strikeDmg: 1.18, tdFreq: 0.90, dmgTaken: 1.10, staminaDrain: 1.22, staminaRec: 0.92, counterRate: 0.95, finishProb: 1.08 }
    },
    {
      id: "TAKEDOWN",
      label: "🤼 테이크다운",
      shortDesc: "TD·그라운드 전환↑",
      cooldownSec: 15,
      minRound: 1,
      modifiers: { strikeFreq: 0.92, strikeDmg: 0.95, tdFreq: 1.38, dmgTaken: 1.00, staminaDrain: 1.12, staminaRec: 0.98, counterRate: 0.95, finishProb: 1.05 }
    },
    {
      id: "GUARD",
      label: "🛡 가드·회피",
      shortDesc: "피격↓ / 스태미너 회복↑",
      cooldownSec: 10,
      minRound: 1,
      modifiers: { strikeFreq: 0.85, strikeDmg: 0.92, tdFreq: 0.92, dmgTaken: 0.72, staminaDrain: 0.78, staminaRec: 1.32, counterRate: 1.05, finishProb: 0.85 }
    },
    {
      id: "COUNTER",
      label: "🎯 카운터",
      shortDesc: "카운터 적중↑ / 클린치 억제",
      cooldownSec: 12,
      minRound: 1,
      modifiers: { strikeFreq: 0.98, strikeDmg: 1.10, tdFreq: 0.85, dmgTaken: 0.92, staminaDrain: 0.96, staminaRec: 1.05, counterRate: 1.35, finishProb: 1.10 }
    },
    {
      id: "ALL_IN",
      label: "⚡ 피니쉬 올인",
      shortDesc: "KO·SUB 확률↑ / 체력 소모 큼 (R2~3)",
      cooldownSec: 25,
      minRound: 2,
      modifiers: { strikeFreq: 1.35, strikeDmg: 1.28, tdFreq: 1.18, dmgTaken: 1.28, staminaDrain: 1.48, staminaRec: 0.75, counterRate: 1.00, finishProb: 1.45 }
    }
  ];

  var _roomState = {};

  function getOrderById(orderId) {
    var id = String(orderId || "").toUpperCase();
    for (var i = 0; i < ORDERS.length; i++) {
      if (ORDERS[i].id === id) return ORDERS[i];
    }
    return null;
  }

  function _ensureRoom(roomId) {
    var key = String(roomId || "DEFAULT");
    if (!_roomState[key]) {
      _roomState[key] = { active: { A: null, B: null }, cooldowns: { A: {}, B: {} }, logs: [] };
    }
    return _roomState[key];
  }

  function issueOrder(opts) {
    var o = (opts && typeof opts === "object") ? opts : {};
    var roomId = String(o.roomId || "DEFAULT");
    var corner = (String(o.corner || "A").toUpperCase() === "B") ? "B" : "A";
    var round = Math.max(1, Number(o.round) || 1);
    var nowMs = Number(o.nowMs) || Date.now();
    var gymName = String(o.gymName || "내 짐").trim();
    var mode = String(o.mode || "BB_SPARRING");
    var ord = getOrderById(o.orderId);
    if (!ord) return { ok: false, reason: "UNKNOWN_ORDER", error: "알 수 없는 작전 명령입니다." };
    if (round < ord.minRound && !o.ignoreRoundGate) {
      return { ok: false, reason: "ROUND_LOCKED", error: ord.label + " 명령은 " + ord.minRound + "라운드부터 사용할 수 있습니다." };
    }
    var st = _ensureRoom(roomId);
    var until = Number(st.cooldowns[corner][ord.id] || 0);
    if (nowMs < until) {
      var remainSec = Math.ceil((until - nowMs) / 1000);
      return { ok: false, reason: "COOLDOWN", remainSec: remainSec, error: ord.label + " 쿨다운 " + remainSec + "초 남았습니다." };
    }
    var cdUntil = nowMs + ord.cooldownSec * 1000;
    st.cooldowns[corner][ord.id] = cdUntil;
    st.active[corner] = { orderId: ord.id, label: ord.label, modifiers: Object.assign({}, ord.modifiers), at: nowMs, round: round, gymName: gymName };
    var logLine = "[세컨드 명령] " + gymName + ": " + ord.label + "!";
    st.logs.push({ roomId: roomId, mode: mode, corner: corner, gymName: gymName, orderId: ord.id, label: ord.label, round: round, at: nowMs, logLine: logLine });
    if (st.logs.length > 40) st.logs.shift();
    if (root.BNBC_CORE && root.BNBC_CORE.bus && typeof root.BNBC_CORE.bus.emit === "function") {
      root.BNBC_CORE.bus.emit("tactical:order", { roomId: roomId, mode: mode, corner: corner, gymName: gymName, orderId: ord.id, label: ord.label, modifiers: ord.modifiers, logLine: logLine, round: round });
    }
    if (root.BNBC_SPARRING_LIVE_CHAT && typeof root.BNBC_SPARRING_LIVE_CHAT.postEvent === "function") {
      root.BNBC_SPARRING_LIVE_CHAT.postEvent({ roomId: roomId, kind: "order", corner: corner === "B" ? "blue" : "red", senderNick: gymName, payload: { orderId: ord.id, label: ord.label, logLine: logLine } });
    }
    return { ok: true, order: ord, modifiers: Object.assign({}, ord.modifiers), logLine: logLine, cooldownUntil: cdUntil, corner: corner };
  }

  function getModifiers(roomId, corner) {
    var st = _roomState[String(roomId || "DEFAULT")];
    var c = (String(corner || "A").toUpperCase() === "B") ? "B" : "A";
    if (!st || !st.active[c]) {
      return { strikeFreq: 1, strikeDmg: 1, tdFreq: 1, dmgTaken: 1, staminaDrain: 1, staminaRec: 1, counterRate: 1, finishProb: 1 };
    }
    return Object.assign({}, st.active[c].modifiers);
  }

  function getLogs(roomId) {
    var st = _roomState[String(roomId || "DEFAULT")];
    return st ? st.logs.slice() : [];
  }

  function getActiveOrder(roomId, corner) {
    var st = _roomState[String(roomId || "DEFAULT")];
    var c = (String(corner || "A").toUpperCase() === "B") ? "B" : "A";
    return (st && st.active[c]) ? Object.assign({}, st.active[c]) : null;
  }

  function reset(roomId) {
    if (roomId) delete _roomState[String(roomId)];
    else _roomState = {};
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function renderBarHtml(opts) {
    var o = (opts && typeof opts === "object") ? opts : {};
    var roomId = String(o.roomId || "DEFAULT");
    var corner = (String(o.corner || "A").toUpperCase() === "B") ? "B" : "A";
    var mode = String(o.mode || "BB_SPARRING");
    var round = Math.max(1, Number(o.round) || 1);
    var nowMs = Number(o.nowMs) || Date.now();
    var st = _ensureRoom(roomId);
    var active = st.active[corner];

    var btns = ORDERS.map(function (ord) {
      var locked = round < ord.minRound;
      var cdLeft = Math.max(0, Math.ceil((Number(st.cooldowns[corner][ord.id] || 0) - nowMs) / 1000));
      var isActive = active && active.orderId === ord.id;
      var disabled = locked || cdLeft > 0;
      var badge = locked ? (" (R" + ord.minRound + "+)") : (cdLeft > 0 ? (" (" + cdLeft + "s)") : "");
      var bg = isActive ? "linear-gradient(135deg,#1e3a8a,#b45309)" : "rgba(15,23,42,0.92)";
      var bd = isActive ? "#fbbf24" : "rgba(148,163,184,0.35)";
      var op = disabled ? "0.52" : "1";
      return '<button type="button" class="mma-btn sm bnbc-tac-btn-v237" data-act="issueTacticalOrderV237" data-room-id="' + esc(roomId) + '" data-mode="' + esc(mode) + '" data-corner="' + esc(corner) + '" data-order-id="' + esc(ord.id) + '" title="' + esc(ord.shortDesc) + '" ' + (disabled ? 'disabled ' : '') + 'style="background:' + bg + ';border:1px solid ' + bd + ';color:#f8fafc;opacity:' + op + ';padding:6px 10px;border-radius:8px;font-size:0.78rem;cursor:' + (disabled ? 'not-allowed' : 'pointer') + ';">' + esc(ord.label + badge) + '</button>';
    }).join("");

    var activeTxt = active ? ('현재 작전: <strong>' + esc(active.label) + '</strong> · ' + esc(active.gymName || "")) : '작전 명령을 눌러 경기 흐름을 바꾸세요';
    return '<div class="bnbc-tactical-bar-v237" data-room-id="' + esc(roomId) + '" style="margin:10px 0;padding:10px 12px;border-radius:10px;background:rgba(15,23,42,0.88);border:1px solid rgba(251,191,36,0.45);color:#e2e8f0;">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;font-size:0.78rem;">'
      + '<span style="color:#fbbf24;font-weight:700;">🎮 실시간 세컨드 작전 명령</span>'
      + '<span style="color:#cbd5e1;">' + activeTxt + '</span>'
      + '</div>'
      + '<div style="display:flex;gap:6px;flex-wrap:wrap;">' + btns + '</div>'
      + '</div>';
  }

  root.BNBC_TACTICAL_ORDERS = {
    VERSION: VERSION,
    ORDERS: ORDERS,
    getOrderById: getOrderById,
    issueOrder: issueOrder,
    getModifiers: getModifiers,
    getLogs: getLogs,
    getActiveOrder: getActiveOrder,
    reset: reset,
    renderBarHtml: renderBarHtml
  };
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
