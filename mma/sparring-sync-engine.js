/**
 * ============================================================================
 * BNBC SPARRING SYNC ENGINE v241 (mma/sparring-sync-engine.js)
 * ============================================================================
 * 공용 실시간 경기 상태 머신 (BB 스파링 / BB LIVE / 2027 시즌 토너먼트 공용):
 *  - 5단계 FSM: IDLE -> PENDING -> ACCEPTED_LAUNCHING -> RUNNING -> FINISHED
 *  - 동일 roomId 중복 기동 원천 차단
 *  - 적응형 폴링: pending/active 시 2초 고속, 평시 8초 절전, 탭 복귀 시 즉시 1회
 *  - 오류 시 지수 백오프 + inFlight 가드
 *  - 새로고침/모바일 복귀 시 startedAt 기반 라운드/경과시간 자동 합류
 *  - 실시간 연동·실행 상태 모니터 UI + 최근 5줄 검증 로그
 * ============================================================================
 */
(function (root) {
  "use strict";

  var VERSION = "v241";
  var PHASES = ["IDLE", "PENDING", "ACCEPTED_LAUNCHING", "RUNNING", "FINISHED"];
  var FAST_POLL_MS = 2000;
  var IDLE_POLL_MS = 8000;
  var MAX_BACKOFF_MS = 30000;
  var ROUND_SEC = 300;
  var TOTAL_ROUNDS = 3;

  var ALLOWED_TRANSITIONS = {
    IDLE: ["PENDING", "ACCEPTED_LAUNCHING", "RUNNING"],
    PENDING: ["IDLE", "ACCEPTED_LAUNCHING", "RUNNING", "FINISHED"],
    ACCEPTED_LAUNCHING: ["RUNNING", "FINISHED", "IDLE"],
    RUNNING: ["FINISHED", "IDLE"],
    FINISHED: ["IDLE", "PENDING", "ACCEPTED_LAUNCHING"]
  };

  var _phase = "IDLE";
  var _roomId = "";
  var _winner = "";
  var _startedAtMs = 0;
  var _pendingCount = 0;
  var _connStatus = "OK"; // OK | RECONNECTING | ERROR
  var _lastError = "";
  var _lastSyncAt = 0;
  var _consecutiveErrs = 0;
  var _inFlight = false;
  var _pollTimer = null;
  var _pollHandler = null;
  var _startedRoomIds = {};
  var _finishedRoomIds = {};
  var _FINISHED_LS_KEY = "bnbc_finished_spar_rooms_v241";
  var ACTIVE_MAX_MS = 18 * 60 * 1000; // 5min x 3R (15m) + 3m buffer
  var PENDING_MAX_MS = 30 * 60 * 1000; // 30m unanswered invite expiry
  var TERMINAL_STATUSES = { finished: 1, completed: 1, ended: 1, declined: 1, cancelled: 1, canceled: 1, expired: 1 };
  var _logs = [];
  var _visBound = false;

  function _loadFinishedRoomIds() {
    try {
      if (typeof localStorage !== "undefined") {
        var raw = localStorage.getItem(_FINISHED_LS_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") _finishedRoomIds = parsed;
        }
      }
    } catch (_e) {}
  }
  function _saveFinishedRoomIds() {
    try {
      if (typeof localStorage !== "undefined") {
        var keys = Object.keys(_finishedRoomIds);
        if (keys.length > 200) {
          keys.sort(function (a, b) { return (_finishedRoomIds[b] || 0) - (_finishedRoomIds[a] || 0); });
          var trimmed = {};
          keys.slice(0, 200).forEach(function (k) { trimmed[k] = _finishedRoomIds[k]; });
          _finishedRoomIds = trimmed;
        }
        localStorage.setItem(_FINISHED_LS_KEY, JSON.stringify(_finishedRoomIds));
      }
    } catch (_e) {}
  }
  function markRoomFinished(rid) {
    var s = String(rid || "").trim();
    if (!s) return false;
    _finishedRoomIds[s] = Date.now();
    _saveFinishedRoomIds();
    return true;
  }
  function isRoomFinished(rid) {
    var s = String(rid || "").trim();
    if (!s) return false;
    return Boolean(_finishedRoomIds[s]);
  }
  function isTerminalRoomObj(r) {
    if (!r || typeof r !== "object") return false;
    var st = String(r.status || "").trim().toLowerCase();
    if (TERMINAL_STATUSES[st]) return true;
    if (r.winner || r.result || r.result_json || r.resultJson) return true;
    var rid = String(r.roomId || r.room_id || r.id || "").trim();
    if (rid && isRoomFinished(rid)) return true;
    return false;
  }
  _loadFinishedRoomIds();

  function shortRoomId(rid) {
    var s = String(rid || "").trim();
    if (!s) return "";
    return s.length > 10 ? ("#" + s.slice(-6)) : ("#" + s);
  }

  function fmtTimeKst(ms) {
    var d = new Date((Number(ms) || Date.now()) + 9 * 3600 * 1000);
    var hh = String(d.getUTCHours()).padStart(2, "0");
    var mm = String(d.getUTCMinutes()).padStart(2, "0");
    var ss = String(d.getUTCSeconds()).padStart(2, "0");
    return hh + ":" + mm + ":" + ss;
  }

  function pushLog(msg, nowMs) {
    var ts = fmtTimeKst(nowMs || Date.now());
    var clean = String(msg || "").replace(/(pin["']?\s*[:=]\s*["']?)\d{4,8}/gi, "$1****");
    _logs.unshift("[" + ts + "] " + clean);
    if (_logs.length > 5) _logs.length = 5;
  }

  function emitState() {
    var snap = getSnapshot();
    if (root.BNBC_CORE && root.BNBC_CORE.bus && typeof root.BNBC_CORE.bus.emit === "function") {
      root.BNBC_CORE.bus.emit("sparring:state", snap);
    }
    return snap;
  }

  function transition(nextPhase, meta) {
    var target = String(nextPhase || "").toUpperCase();
    if (PHASES.indexOf(target) === -1) return { ok: false, reason: "INVALID_PHASE" };
    var m = (meta && typeof meta === "object") ? meta : {};
    var rid = String(m.roomId || _roomId || "");

    // Prevent zombie resurrection of already-finished roomIds
    if ((target === "ACCEPTED_LAUNCHING" || target === "RUNNING") && rid && isRoomFinished(rid)) {
      return { ok: false, reason: "ALREADY_FINISHED", roomId: rid, phase: _phase };
    }
    // Prevent duplicate launch for same roomId
    if (target === "ACCEPTED_LAUNCHING" && rid && _startedRoomIds[rid]) {
      return { ok: false, reason: "DUPLICATE_ROOM_LAUNCH", roomId: rid, phase: _phase };
    }
    if (target !== _phase) {
      var allowed = ALLOWED_TRANSITIONS[_phase] || [];
      if (allowed.indexOf(target) === -1) {
        return { ok: false, reason: "ILLEGAL_TRANSITION", from: _phase, to: target };
      }
    }

    var prev = _phase;
    _phase = target;
    if (rid) _roomId = rid;
    if (typeof m.pendingCount === "number") _pendingCount = Math.max(0, m.pendingCount);
    if (m.startedAtMs) _startedAtMs = Number(m.startedAtMs) || Date.now();
    if (m.winner) _winner = String(m.winner);
    if (target === "FINISHED" && rid) {
      markRoomFinished(rid);
    }
    if (target === "IDLE") {
      _roomId = "";
      _winner = "";
      _startedAtMs = 0;
    }
    if (target === "ACCEPTED_LAUNCHING" && rid) {
      _startedRoomIds[rid] = true;
      pushLog("수락 수신 → 경기 기동 (" + shortRoomId(rid) + ")", m.nowMs);
    } else if (target === "RUNNING" && prev !== "RUNNING") {
      pushLog("LIVE 진행 시작 (" + shortRoomId(_roomId) + ")", m.nowMs);
    } else if (target === "FINISHED" && prev !== "FINISHED") {
      pushLog("경기 종료" + (_winner ? " (승: " + _winner + ")" : "") + " (" + shortRoomId(_roomId) + ")", m.nowMs);
    } else if (target === "PENDING" && prev !== "PENDING") {
      pushLog("수락 대기 중 (" + _pendingCount + "건)", m.nowMs);
    }
    if (m.log) pushLog(m.log, m.nowMs);
    return { ok: true, from: prev, to: _phase, snapshot: emitState() };
  }

  function computeElapsedState(room, nowMs) {
    var r = (room && typeof room === "object") ? room : {};
    var started = Number(r.startedAtMs || r.started_at_ms || 0);
    if (!started && r.started_at) {
      var parsed = Date.parse(r.started_at);
      if (!isNaN(parsed)) started = parsed;
    }
    if (!started) started = _startedAtMs || Number(nowMs) || Date.now();
    var totalSec = TOTAL_ROUNDS * ROUND_SEC;
    var elapsed = Math.max(0, Math.floor(((Number(nowMs) || Date.now()) - started) / 1000));
    if (elapsed >= totalSec) {
      return { startedAtMs: started, elapsedSec: totalSec, round: TOTAL_ROUNDS, clockStr: "05:00", isFinished: true };
    }
    var round = Math.min(TOTAL_ROUNDS, Math.floor(elapsed / ROUND_SEC) + 1);
    var inRound = elapsed % ROUND_SEC;
    var mm = String(Math.floor(inRound / 60)).padStart(2, "0");
    var ss = String(inRound % 60).padStart(2, "0");
    return { startedAtMs: started, elapsedSec: elapsed, round: round, clockStr: mm + ":" + ss, isFinished: false };
  }

  function isFastMode() {
    return _pendingCount > 0 || _phase === "PENDING" || _phase === "ACCEPTED_LAUNCHING" || _phase === "RUNNING";
  }

  function getPollIntervalMs() {
    var base = isFastMode() ? FAST_POLL_MS : IDLE_POLL_MS;
    if (_consecutiveErrs <= 0) return base;
    return Math.min(MAX_BACKOFF_MS, base * Math.pow(2, _consecutiveErrs));
  }

  function markSyncOk(info) {
    _connStatus = "OK";
    _lastError = "";
    _consecutiveErrs = 0;
    _lastSyncAt = Date.now();
    if (info && typeof info.pendingCount === "number") _pendingCount = Math.max(0, info.pendingCount);
    emitState();
  }

  function markSyncError(err) {
    _consecutiveErrs = Math.min(6, _consecutiveErrs + 1);
    _connStatus = _consecutiveErrs >= 3 ? "ERROR" : "RECONNECTING";
    _lastError = String((err && (err.code || err.message)) || err || "NETWORK_ERROR")
      .replace(/(pin["']?\s*[:=]\s*["']?)\d{4,8}/gi, "$1****")
      .slice(0, 120);
    pushLog("동기화 오류: " + _lastError);
    emitState();
  }

  function scheduleNextPoll() {
    if (_pollTimer) { clearTimeout(_pollTimer); _pollTimer = null; }
    if (!_pollHandler) return;
    _pollTimer = setTimeout(function () {
      runPollOnce();
    }, getPollIntervalMs());
  }

  function runPollOnce() {
    if (!_pollHandler || _inFlight) return Promise.resolve({ ok: false, skipped: true });
    _inFlight = true;
    return Promise.resolve()
      .then(function () { return _pollHandler(); })
      .then(function (res) {
        markSyncOk(res && typeof res === "object" ? res : null);
        return { ok: true, res: res };
      })
      .catch(function (err) {
        markSyncError(err);
        return { ok: false, error: _lastError };
      })
      .finally(function () {
        _inFlight = false;
        scheduleNextPoll();
      });
  }

  function startAdaptivePolling(handlerFn) {
    _pollHandler = handlerFn;
    if (!_visBound && typeof document !== "undefined" && typeof document.addEventListener === "function") {
      _visBound = true;
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden && _pollHandler) {
          pushLog("탭 복귀 → 즉시 동기화");
          runPollOnce();
        }
      });
    }
    scheduleNextPoll();
  }

  function stopPolling() {
    _pollHandler = null;
    if (_pollTimer) { clearTimeout(_pollTimer); _pollTimer = null; }
  }

  function tryAutoResumeFromRooms(rooms, launchCb, nowMs) {
    var list = Array.isArray(rooms) ? rooms : [];
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r) continue;
      var st = String(r.status || "").toLowerCase();
      if (st !== "active" && st !== "accepted") continue;
      var rid = String(r.roomId || r.room_id || r.id || "");
      if (!rid) continue;
      var el = computeElapsedState(r, nowMs);
      if (el.isFinished) continue;
      if (_startedRoomIds[rid]) return { resumed: false, alreadyRunning: true, roomId: rid, elapsed: el };
      transition("ACCEPTED_LAUNCHING", { roomId: rid, startedAtMs: el.startedAtMs, log: "진행 중 방 자동 합류 (" + shortRoomId(rid) + " · R" + el.round + " " + el.clockStr + ")", nowMs: nowMs });
      if (typeof launchCb === "function") launchCb(r, el);
      transition("RUNNING", { roomId: rid, startedAtMs: el.startedAtMs, nowMs: nowMs });
      return { resumed: true, roomId: rid, elapsed: el };
    }
    return { resumed: false };
  }

  function getSnapshot(nowMs) {
    var el = (_phase === "RUNNING" && _startedAtMs) ? computeElapsedState({ startedAtMs: _startedAtMs }, nowMs) : null;
    return {
      version: VERSION,
      phase: _phase,
      roomId: _roomId,
      shortRoomId: shortRoomId(_roomId),
      winner: _winner,
      pendingCount: _pendingCount,
      fastMode: isFastMode(),
      pollIntervalMs: getPollIntervalMs(),
      connStatus: _connStatus,
      lastError: _lastError,
      lastSyncAt: _lastSyncAt,
      inFlight: _inFlight,
      elapsed: el,
      logs: _logs.slice()
    };
  }

  function getDiagnostics() {
    var s = getSnapshot();
    return {
      version: s.version,
      phase: s.phase,
      shortRoomId: s.shortRoomId,
      fastMode: s.fastMode,
      pollIntervalMs: s.pollIntervalMs,
      connStatus: s.connStatus,
      lastSyncAt: s.lastSyncAt,
      lastError: s.lastError,
      pendingCount: s.pendingCount,
      logCount: s.logs.length
    };
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function renderStatusBarHtml(nowMs) {
    var s = getSnapshot(nowMs);
    var connTxt = s.connStatus === "OK"
      ? "🟢 서버 실시간 연동 정상"
      : (s.connStatus === "RECONNECTING" ? "🟡 재연결 시도 중" : ("🔴 오류 (" + esc(s.lastError || "SYNC") + ")"));
    var phaseTxt = "대기 없음";
    if (s.phase === "PENDING") phaseTxt = "수락 대기 중 (" + s.pendingCount + "건)";
    else if (s.phase === "ACCEPTED_LAUNCHING") phaseTxt = "수락됨 · 경기 시작 중";
    else if (s.phase === "RUNNING") phaseTxt = "LIVE 진행 중 (R" + (s.elapsed ? s.elapsed.round : 1) + " " + (s.elapsed ? s.elapsed.clockStr : "00:00") + ")";
    else if (s.phase === "FINISHED") phaseTxt = "경기 종료" + (s.winner ? " (" + esc(s.winner) + ")" : "");
    var syncTxt = s.lastSyncAt ? fmtTimeKst(s.lastSyncAt) : "미동기화";
    var logsHtml = s.logs.length
      ? s.logs.map(function (l) { return "<div style='font-family:monospace;font-size:0.72rem;opacity:0.9;'>" + esc(l) + "</div>"; }).join("")
      : "<div style='font-size:0.72rem;opacity:0.7;'>아직 기록된 실행 로그가 없습니다.</div>";

    return '<div class="bnbc-spar-sync-bar-v241" style="margin:8px 0;padding:8px 12px;border-radius:10px;background:rgba(15,23,42,0.88);border:1px solid rgba(56,189,248,0.4);color:#e2e8f0;font-size:0.78rem;">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">'
      + '<span style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;">'
      + '<strong>' + connTxt + '</strong>'
      + '<span style="padding:2px 8px;border-radius:999px;background:rgba(56,189,248,0.18);border:1px solid rgba(56,189,248,0.45);color:#bae6fd;">' + phaseTxt + '</span>'
      + (s.shortRoomId ? '<span style="opacity:0.8;">' + esc(s.shortRoomId) + '</span>' : '')
      + '</span>'
      + '<span style="display:inline-flex;align-items:center;gap:8px;">'
      + '<span style="opacity:0.75;font-size:0.73rem;">동기화 ' + esc(syncTxt) + (s.fastMode ? ' · 2s' : ' · 8s') + '</span>'
      + '<button type="button" class="mma-btn sm" data-act="jumpOctagonV241" style="padding:3px 9px;font-size:0.73rem;border-radius:6px;background:#064e3b;border:1px solid #34d399;color:#d1fae5;">📺 경기 바로 보기</button>'
      + '<button type="button" class="mma-btn sm" data-act="syncSparEngineV241" ' + (s.inFlight ? 'disabled ' : '') + 'style="padding:3px 9px;font-size:0.73rem;border-radius:6px;background:#0f172a;border:1px solid #38bdf8;color:#bae6fd;">' + (s.inFlight ? '동기화 중...' : '🔄 즉시 동기화') + '</button>'
      + '</span></div>'
      + '<details style="margin-top:6px;"><summary style="cursor:pointer;font-size:0.72rem;color:#93c5fd;">실행 검증 로그 (최근 ' + s.logs.length + '줄)</summary>'
      + '<div style="margin-top:4px;display:flex;flex-direction:column;gap:2px;">' + logsHtml + '</div></details>'
      + '</div>';
  }


  var _busyUsers = {}; // normNick -> roomId

  function _normN(v) {
    if (root.BNBC_CORE && typeof root.BNBC_CORE.normNick === "function") return root.BNBC_CORE.normNick(v);
    return String(v || "").trim().toLowerCase().replace(/[\s_]+/g, "");
  }

  function updateBusyFromRooms(rooms, extraFinishedSet) {
    var next = {};
    (Array.isArray(rooms) ? rooms : []).forEach(function (r) {
      if (!r) return;
      if (isTerminalRoomObj(r)) return;
      var st = String(r.status || "").toLowerCase();
      if (st !== "active" && st !== "accepted") return;
      var rid = String(r.roomId || r.room_id || r.id || "ACTIVE");
      if (extraFinishedSet && typeof extraFinishedSet.has === "function" && extraFinishedSet.has(rid)) return;
      var _rTs241 = Number(r.startedAtMs || r.started_at_ms || (r.updated_at ? new Date(r.updated_at).getTime() : 0) || (r.created_at ? new Date(r.created_at).getTime() : 0) || 0);
      if (_rTs241 > 0 && (Date.now() - _rTs241) > ACTIVE_MAX_MS) return;
      var c = _normN(r.challengerNick || r.challenger_nick || r.hostNick || "");
      var o = _normN(r.opponentNick || r.opponent_nick || r.targetNick || "");
      if (c) next[c] = rid;
      if (o) next[o] = rid;
    });
    _busyUsers = next;
  }

  function isSelfBusy(ctx) {
    var c = (ctx && typeof ctx === "object") ? ctx : {};
    // 1. If result screen is already revealed, bout is FINISHED regardless of stale UI/server state
    if (c.lastSpoilerRevealed === true || c.revealed === true) {
      if (_phase === "ACCEPTED_LAUNCHING" || _phase === "RUNNING") {
        try { forceClearStuckRoom("RESULT_REVEALED_AUTO_UNLOCK"); } catch (_e) {}
      }
      return false;
    }
    // 2. Terminal room status / winner / result present
    var cst = String(c.roomStatus || "").trim().toLowerCase();
    if (TERMINAL_STATUSES[cst] || c.winner || c.result) {
      if (_phase === "ACCEPTED_LAUNCHING" || _phase === "RUNNING") {
        try { forceClearStuckRoom("TERMINAL_ROOM_AUTO_UNLOCK"); } catch (_e) {}
      }
      return false;
    }
    // 3. Not in an active phase
    if (_phase !== "ACCEPTED_LAUNCHING" && _phase !== "RUNNING") return false;
    // 4. Already recorded in persistent finishedRoomIds or passed ledger
    var checkRid = String(c.roomId || _roomId || "").trim();
    if (checkRid && (isRoomFinished(checkRid) || (c.recorded === true))) {
      try { forceClearStuckRoom("RECORDED_ROOM_AUTO_UNLOCK"); } catch (_e) {}
      return false;
    }
    // 5. Realistic 18-minute expiry (5min x 3R + 3m buffer)
    var _ts241 = Number((typeof _startedAtMs !== "undefined" ? _startedAtMs : 0) || 0);
    if (_ts241 > 0 && (Date.now() - _ts241) > ACTIVE_MAX_MS) {
      try { forceClearStuckRoom("ZOMBIE_AUTO_EXPIRED_18M"); } catch (_e) {}
      return false;
    }
    return true;
  }
  function forceClearStuckRoom(reason) {
    if (_roomId) markRoomFinished(_roomId);
    _phase = "IDLE";
    _roomId = "";
    _winner = "";
    if (typeof _startedAtMs !== "undefined") _startedAtMs = 0;
    try { pushLog("IDLE 복구: " + (reason || "MANUAL_CLEAR")); } catch (_e) {}
    return { ok: true, phase: _phase, reason: reason || "MANUAL_CLEAR" };
  }

  function isUserBusy(nick, rooms) {
    if (Array.isArray(rooms)) updateBusyFromRooms(rooms);
    var n = _normN(nick);
    if (!n) return false;
    return Boolean(_busyUsers[n]);
  }

  function reset() {
    stopPolling();
    _phase = "IDLE";
    _roomId = "";
    _winner = "";
    _startedAtMs = 0;
    _pendingCount = 0;
    _connStatus = "OK";
    _lastError = "";
    _lastSyncAt = 0;
    _consecutiveErrs = 0;
    _inFlight = false;
    _startedRoomIds = {};
    _busyUsers = {};
    _logs = [];
    emitState();
  }

  root.BNBC_SPARRING_ENGINE = {
    VERSION: VERSION,
    PHASES: PHASES,
    FAST_POLL_MS: FAST_POLL_MS,
    IDLE_POLL_MS: IDLE_POLL_MS,
    transition: transition,
    computeElapsedState: computeElapsedState,
    isFastMode: isFastMode,
    getPollIntervalMs: getPollIntervalMs,
    markSyncOk: markSyncOk,
    markSyncError: markSyncError,
    runPollOnce: runPollOnce,
    startAdaptivePolling: startAdaptivePolling,
    stopPolling: stopPolling,
    tryAutoResumeFromRooms: tryAutoResumeFromRooms,
    getSnapshot: getSnapshot,
    getDiagnostics: getDiagnostics,
    renderStatusBarHtml: renderStatusBarHtml,
    updateBusyFromRooms: updateBusyFromRooms,
    isSelfBusy: isSelfBusy,
    forceClearStuckRoom: forceClearStuckRoom,
    isUserBusy: isUserBusy,
    markRoomFinished: markRoomFinished,
    isRoomFinished: isRoomFinished,
    isTerminalRoomObj: isTerminalRoomObj,
    ACTIVE_MAX_MS: ACTIVE_MAX_MS,
    PENDING_MAX_MS: PENDING_MAX_MS,
    pushLog: pushLog,
    reset: reset
  };
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
