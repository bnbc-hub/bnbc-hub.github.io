/**
 * ============================================================================
 * BNBC CORE LAYER v240 (mma/bnbc-core.js)
 * ============================================================================
 * 단일 표준 레이어:
 *  - normNick(v)   : SQL regexp_replace(lower(trim(...)), '[\s_]+', '', 'g') 1:1 일치
 *  - getSession()  : 현재 PIN 유저 세션 단일 조회 (민감정보 PIN 비노출)
 *  - getBridge()   : BNBC_MMA_BRIDGE / BNBCMmaBridge 통합 조회
 *  - rpc(fn, p, o) : AbortController 타임아웃 + 표준 { ok, data, error, code, status }
 *  - bus           : 모듈 간 경량 이벤트 버스 (Split-Brain 차단)
 *  - getHealth()   : 민감정보 0건 원클릭 자가 진단 요약
 * ============================================================================
 */
(function (root) {
  "use strict";

  var VERSION = "v240";
  var FALLBACK_URL = "https://qvamlhpubjpzkqccnsor.supabase.co";
  var FALLBACK_ANON_KEY = "sb_publishable_V0XGipKZhQoHxv_Xh78afg_8y742U6l";

  var _listeners = {};
  var _lastRpcError = null;
  var _lastErrors = [];
  var _busEventCount = {};

  function normNick(v) {
    return String(v == null ? "" : v).trim().toLowerCase().replace(/[\s_]+/g, "");
  }

  function sanitizeErr(err) {
    var msg = "";
    if (!err) msg = "UNKNOWN_ERROR";
    else if (typeof err === "string") msg = err;
    else msg = String(err.message || err.error || err.code || "ERROR");
    // Strip any accidental 4-digit pin patterns following pin keys
    return msg.replace(/(pin["']?\s*[:=]\s*["']?)\d{4,8}/gi, "$1****").slice(0, 220);
  }

  function recordError(scope, err) {
    var entry = {
      scope: String(scope || "core"),
      message: sanitizeErr(err),
      at: new Date().toISOString()
    };
    _lastRpcError = entry;
    _lastErrors.push(entry);
    if (_lastErrors.length > 20) _lastErrors.shift();
    try {
      if (typeof console !== "undefined" && typeof console.warn === "function") {
        console.warn("[BNBC_CORE " + VERSION + "] " + entry.scope + ": " + entry.message);
      }
    } catch (e) {}
    emit("sync:health", { lastError: entry });
    return entry;
  }

  function getBridge() {
    if (root.BNBC_MMA_BRIDGE) return root.BNBC_MMA_BRIDGE;
    if (root.BNBCMmaBridge) {
      root.BNBC_MMA_BRIDGE = root.BNBCMmaBridge;
      return root.BNBCMmaBridge;
    }
    return null;
  }

  function _readRawAuthInternal() {
    var br = getBridge();
    if (br && typeof br.getCurrentUser === "function") {
      try {
        var u = br.getCurrentUser();
        if (u && (u.nickname || u.userId || u.id || u.name)) return u;
      } catch (e) {}
    }
    var live = root.BNBC_SUPABASE_LIVE;
    if (live && typeof live.getAuthenticatedMember === "function") {
      try {
        var m = live.getAuthenticatedMember();
        if (m && (m.nickname || m.userId || m.id || m.name)) return m;
      } catch (e) {}
    }
    if (root.BNBC_AUTH && typeof root.BNBC_AUTH.getSession === "function") {
      try {
        var s = root.BNBC_AUTH.getSession();
        if (s && (s.nickname || s.userId || s.id || s.name)) return s;
      } catch (e) {}
    }
    return null;
  }

  // Public session view: NEVER exposes raw PIN
  function getSession() {
    var raw = _readRawAuthInternal();
    if (!raw) {
      return { isLoggedIn: false, nickname: "", accountId: "", expiresAt: null };
    }
    var nick = String(raw.nickname || raw.name || raw.userId || raw.id || "").trim();
    var accId = String(raw.userId || raw.id || raw.memberId || nick).trim();
    return {
      isLoggedIn: Boolean(nick),
      nickname: nick,
      accountId: accId,
      expiresAt: raw.expiresAt || raw.expires_at || null
    };
  }

  function _getSupabaseConfig() {
    var live = root.BNBC_SUPABASE_LIVE;
    var cfg = (live && typeof live.getConfig === "function") ? live.getConfig() : null;
    var url = String((cfg && cfg.url) || (live && (live.url || live.supabaseUrl)) || FALLBACK_URL).replace(/\/+$/, "");
    var key = String((cfg && (cfg.anonKey || cfg.key)) || (live && (live.anonKey || live.key || live.supabaseKey)) || FALLBACK_ANON_KEY);
    return { url: url, key: key };
  }

  function rpc(fnName, params, opts) {
    var name = String(fnName || "").trim();
    if (!name) {
      return Promise.resolve({ ok: false, data: null, error: "MISSING_RPC_NAME", code: "CLIENT_ARG", status: 0 });
    }
    var o = (opts && typeof opts === "object") ? opts : {};
    var timeoutMs = (typeof o.timeoutMs === "number" && o.timeoutMs > 0) ? o.timeoutMs : 8000;
    var cfg = _getSupabaseConfig();
    var fetchFn = (typeof root.fetch === "function") ? root.fetch : (typeof fetch === "function" ? fetch : null);
    if (!cfg.url || !cfg.key || !fetchFn) {
      var initErr = recordError("rpc:" + name, "FETCH_OR_CONFIG_UNAVAILABLE");
      return Promise.resolve({ ok: false, data: null, error: initErr.message, code: "NO_FETCH", status: 0 });
    }

    var controller = (typeof AbortController === "function") ? new AbortController() : null;
    var timedOut = false;
    var timer = null;
    if (controller) {
      timer = setTimeout(function () {
        timedOut = true;
        try { controller.abort(); } catch (e) {}
      }, timeoutMs);
    }

    var bodyObj = (params && typeof params === "object") ? params : {};
    return fetchFn(cfg.url + "/rest/v1/rpc/" + encodeURIComponent(name), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": cfg.key,
        "Authorization": "Bearer " + cfg.key
      },
      body: JSON.stringify(bodyObj),
      signal: controller ? controller.signal : undefined
    }).then(function (resp) {
      if (timer) clearTimeout(timer);
      return resp.text().then(function (txt) {
        var parsed = null;
        try { parsed = txt ? JSON.parse(txt) : null; } catch (e) { parsed = txt; }
        if (!resp.ok) {
          var code = (parsed && typeof parsed === "object" && parsed.code) ? String(parsed.code) : "";
          var msg = (parsed && typeof parsed === "object" && (parsed.message || parsed.error)) || ("HTTP " + resp.status);
          recordError("rpc:" + name, "HTTP " + resp.status + (code ? " / " + code : "") + " " + msg);
          return { ok: false, data: parsed, error: sanitizeErr(msg), code: code, status: resp.status };
        }
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && parsed.ok === false) {
          var rErr = String(parsed.error || parsed.message || "RPC_REJECTED");
          recordError("rpc:" + name, rErr);
          return { ok: false, data: parsed, error: sanitizeErr(rErr), code: String(parsed.code || "RPC_REJECTED"), status: resp.status };
        }
        return { ok: true, data: parsed, error: "", code: "", status: resp.status };
      });
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      var msg = timedOut ? ("TIMEOUT_" + timeoutMs + "MS") : sanitizeErr(err);
      recordError("rpc:" + name, msg);
      return { ok: false, data: null, error: msg, code: timedOut ? "TIMEOUT" : "NETWORK", status: 0 };
    });
  }

  function on(evName, fn) {
    if (!evName || typeof fn !== "function") return function () {};
    if (!_listeners[evName]) _listeners[evName] = [];
    _listeners[evName].push(fn);
    return function () { off(evName, fn); };
  }

  function off(evName, fn) {
    if (!_listeners[evName]) return;
    _listeners[evName] = _listeners[evName].filter(function (x) { return x !== fn; });
  }

  function emit(evName, payload) {
    if (!evName) return;
    _busEventCount[evName] = (_busEventCount[evName] || 0) + 1;
    var list = _listeners[evName];
    if (!list || !list.length) return;
    list.slice().forEach(function (fn) {
      try { fn(payload); } catch (e) {
        if (typeof console !== "undefined" && typeof console.warn === "function") {
          console.warn("[BNBC_CORE] bus listener error (" + evName + "):", sanitizeErr(e));
        }
      }
    });
  }


  var ERROR_MESSAGES_KO = {
    SENDER_BUSY: "현재 다른 BB 스파링 진행 중입니다. 종료 후 이용해 주세요.",
    RECEIVER_BUSY: "상대방이 현재 다른 BB 스파링 진행 중입니다. 종료 후 이용해 주세요."
  };

  function formatErrorKo(err) {
    var raw = String((err && (err.error || err.code || err.message)) || err || "");
    if (/SENDER_BUSY/i.test(raw)) return ERROR_MESSAGES_KO.SENDER_BUSY;
    if (/RECEIVER_BUSY/i.test(raw)) return ERROR_MESSAGES_KO.RECEIVER_BUSY;
    return sanitizeErr(raw);
  }

  function getHealth() {
    var br = getBridge();
    var sess = getSession();
    return {
      coreVersion: VERSION,
      bridgeReady: Boolean(br && typeof br.createSparringInviteV174 === "function"),
      sessionReady: Boolean(sess.isLoggedIn),
      nicknameNorm: sess.isLoggedIn ? normNick(sess.nickname) : "",
      nickNormCheck: normNick("IRON TURTLE") === normNick("iron_turtle"),
      lastRpcError: _lastRpcError ? { scope: _lastRpcError.scope, message: _lastRpcError.message, at: _lastRpcError.at } : null,
      busEvents: Object.assign({}, _busEventCount),
      sparringEngine: (root.BNBC_SPARRING_ENGINE && typeof root.BNBC_SPARRING_ENGINE.getDiagnostics === 'function') ? root.BNBC_SPARRING_ENGINE.getDiagnostics() : null
    };
  }

  root.BNBC_CORE = {
    VERSION: VERSION,
    normNick: normNick,
    getSession: getSession,
    getBridge: getBridge,
    rpc: rpc,
    ERROR_MESSAGES_KO: ERROR_MESSAGES_KO,
    formatErrorKo: formatErrorKo,
    recordError: recordError,
    bus: { on: on, off: off, emit: emit },
    getHealth: getHealth
  };
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
