/**
 * ============================================================================
 * BNBC SPARRING LIVE CHAT v239 (mma/sparring-live-chat.js)
 * ============================================================================
 * 좌(RED 코너 관장) / 우(BLUE 코너 관장) 실시간 코너 채팅 + 양방향 작전 명령 동기화.
 * - 클라이언트 + 서버 이중 욕설 필터 (sanitizeCornerChatV239)
 * - SQL 미실행/오프라인 시에도 에러 없이 로컬 반영 + graceful 안내
 * - PIN 원문 노출/저장 0건
 * ============================================================================
 */
(function (root) {
  "use strict";

  var VERSION = "v239";
  var MAX_LEN = 40;
  var PRESETS = ["화이팅!", "가드 올려!", "지금 압박!"];
  var BAD_RE = /(시발|씨발|ㅅㅂ|ㅂㅅ|병신|개새끼|존나|좆|미친놈|니애미|fuck|shit|bitch|asshole|nigger|faggot|retard)/i;

  var _roomChats = {};   // roomId -> [{ id, corner, sender, text, kind, at }]
  var _lastIdByRoom = {};
  var _offlineWarned = {};
  var _pollTimers = {};

  function normCornerNick(v) {
    return String(v == null ? "" : v).replace(/[\u200B-\u200D\uFEFF]/g, "").trim().toLowerCase().replace(/[\s_]+/g, "");
  }
  function sanitizeCornerChatV239(raw) {
    var txt = String(raw == null ? "" : raw).replace(/\s+/g, " ").trim();
    if (!txt) return { ok: false, reason: "EMPTY", error: "메시지를 입력해 주세요." };
    if (txt.length > MAX_LEN) txt = txt.slice(0, MAX_LEN);
    if (BAD_RE.test(txt)) {
      return { ok: false, reason: "PROFANITY_BLOCKED", error: "욕설·비방 표현은 전송할 수 없습니다." };
    }
    return { ok: true, text: txt };
  }

  function _ensureList(roomId) {
    var k = String(roomId || "DEFAULT");
    if (!_roomChats[k]) _roomChats[k] = [];
    return _roomChats[k];
  }

  function pushLocalEvent(roomId, ev) {
    var list = _ensureList(roomId);
    if (ev.id && list.some(function (x) { return x.id === ev.id; })) return false;
    list.push(ev);
    if (list.length > 30) list.shift();
    if (root.BNBC_CORE && root.BNBC_CORE.bus && typeof root.BNBC_CORE.bus.emit === "function") {
      root.BNBC_CORE.bus.emit("sparring:chat", { roomId: roomId, event: ev });
    }
    return true;
  }

  function getCornerEvents(roomId, corner) {
    var c = (String(corner || "red").toLowerCase() === "blue") ? "blue" : "red";
    return _ensureList(roomId).filter(function (x) { return x.corner === c; });
  }

  function postEvent(opts) {
    var o = (opts && typeof opts === "object") ? opts : {};
    var roomId = String(o.roomId || "DEFAULT");
    var corner = (String(o.corner || "red").toLowerCase() === "blue") ? "blue" : "red";
    var kind = (String(o.kind || "chat").toLowerCase() === "order") ? "order" : "chat";
    var sess = (root.BNBC_CORE && typeof root.BNBC_CORE.getSession === "function") ? root.BNBC_CORE.getSession() : { nickname: "관장" };
    var senderNick = String(o.senderNick || sess.nickname || "관장");
    var payload = (o.payload && typeof o.payload === "object") ? o.payload : {};

    if (kind === "chat") {
      var chk = sanitizeCornerChatV239(payload.text);
      if (!chk.ok) return Promise.resolve(chk);
      payload = { text: chk.text };
    }

    var localEv = {
      id: "LOCAL_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      roomId: roomId,
      kind: kind,
      corner: corner,
      sender: senderNick,
      text: kind === "chat" ? payload.text : String(payload.logLine || payload.label || ""),
      payload: payload,
      at: Date.now()
    };
    pushLocalEvent(roomId, localEv);

    if (!root.BNBC_CORE || typeof root.BNBC_CORE.rpc !== "function") {
      return Promise.resolve({ ok: true, localOnly: true, event: localEv });
    }

    var br = root.BNBC_CORE.getBridge();
    var rawUser = (br && typeof br.getCurrentUser === "function") ? br.getCurrentUser() : null;
    var pin = (rawUser && rawUser.pin) ? String(rawUser.pin) : "";
    if (!pin) {
      return Promise.resolve({ ok: true, localOnly: true, event: localEv });
    }

    return root.BNBC_CORE.rpc("post_bnbc_sparring_live_event", {
      p_room_id: roomId,
      p_nickname: senderNick,
      p_pin: pin,
      p_kind: kind,
      p_corner: corner,
      p_payload: payload
    }, { timeoutMs: 5000 }).then(function (res) {
      if (!res || !res.ok) {
        _offlineWarned[roomId] = true;
        return { ok: true, localOnly: true, syncError: (res && res.error) || "OFFLINE", event: localEv };
      }
      if (res.data && res.data.id) {
        localEv.id = res.data.id;
        _lastIdByRoom[roomId] = Math.max(_lastIdByRoom[roomId] || 0, Number(res.data.id) || 0);
      }
      return { ok: true, synced: true, event: localEv };
    }).catch(function () {
      _offlineWarned[roomId] = true;
      return { ok: true, localOnly: true, event: localEv };
    });
  }

  function pollEvents(roomId) {
    if (!roomId || !root.BNBC_CORE || typeof root.BNBC_CORE.rpc !== "function") {
      return Promise.resolve({ ok: false, skipped: true });
    }
    var afterId = Number(_lastIdByRoom[roomId] || 0);
    return root.BNBC_CORE.rpc("list_bnbc_sparring_live_events", {
      p_room_id: roomId,
      p_after_id: afterId
    }, { timeoutMs: 5000 }).then(function (res) {
      if (!res || !res.ok || !res.data || !Array.isArray(res.data.events)) {
        _offlineWarned[roomId] = true;
        return { ok: false, offline: true };
      }
      var added = 0;
      res.data.events.forEach(function (ev) {
        var idNum = Number(ev.id) || 0;
        if (idNum > (_lastIdByRoom[roomId] || 0)) _lastIdByRoom[roomId] = idNum;
        var p = ev.payload_json || {};
        var isNew = pushLocalEvent(roomId, {
          id: ev.id,
          roomId: ev.room_id || roomId,
          kind: ev.kind || "chat",
          corner: ev.corner || "red",
          sender: ev.sender_nick || "관장",
          text: ev.kind === "order" ? String(p.logLine || p.label || "") : String(p.text || ""),
          payload: p,
          at: Date.parse(ev.created_at) || Date.now()
        });
        if (isNew) added++;
      });
      return { ok: true, added: added };
    }).catch(function () {
      _offlineWarned[roomId] = true;
      return { ok: false, offline: true };
    });
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function renderCornerChatPairHtml(opts) {
    var o = (opts && typeof opts === "object") ? opts : {};
    var roomId = String(o.roomId || "DEFAULT");
    var redLabel = String(o.redLabel || "RED 코너");
    var blueLabel = String(o.blueLabel || "BLUE 코너");
    var myCorner = (String(o.myCorner || "red").toLowerCase() === "blue") ? "blue" : "red";

    function panel(corner, label, accent) {
      var evs = getCornerEvents(roomId, corner).slice(-4);
      var bubbles = evs.length
        ? evs.map(function (ev) {
            var badge = ev.kind === "order" ? "🎮 " : "💬 ";
            return '<div style="padding:4px 8px;border-radius:8px;background:rgba(15,23,42,0.75);border-left:2px solid ' + accent + ';font-size:0.75rem;line-height:1.35;color:#f1f5f9;">'
              + badge + '<strong>' + esc(ev.sender) + ':</strong> ' + esc(ev.text) + '</div>';
          }).join("")
        : '<div style="font-size:0.72rem;opacity:0.6;">대기 중...</div>';

      var inputHtml = "";
      if (corner === myCorner) {
        var presetBtns = PRESETS.map(function (p) {
          return '<button type="button" class="mma-btn sm" data-act="sendCornerPresetV239" data-room-id="' + esc(roomId) + '" data-corner="' + corner + '" data-text="' + esc(p) + '" style="padding:2px 6px;font-size:0.68rem;">' + esc(p) + '</button>';
        }).join("");
        inputHtml = '<div style="display:flex;gap:4px;margin-top:6px;">'
          + '<input type="text" maxlength="40" class="bnbc-corner-input-v239" data-room-id="' + esc(roomId) + '" data-corner="' + corner + '" placeholder="코너 응원/지시 (최대 40자 · 욕설 금지)" style="flex:1;min-width:0;padding:4px 8px;border-radius:6px;border:1px solid #475569;background:#0f172a;color:#f8fafc;font-size:0.74rem;">'
          + '<button type="button" class="mma-btn sm" data-act="sendCornerChatV239" data-room-id="' + esc(roomId) + '" data-corner="' + corner + '" style="padding:4px 10px;font-size:0.73rem;">전송</button>'
          + '</div>'
          + '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">' + presetBtns + '</div>';
      }

      return '<div class="bnbc-corner-panel-v239 ' + corner + '" style="flex:1;min-width:220px;padding:8px 10px;border-radius:10px;background:rgba(15,23,42,0.78);border:1px solid ' + accent + ';">'
        + '<div style="font-size:0.74rem;font-weight:700;color:' + accent + ';margin-bottom:5px;">' + esc(corner.toUpperCase()) + ' · ' + esc(label) + '</div>'
        + '<div style="display:flex;flex-direction:column;gap:4px;min-height:42px;">' + bubbles + '</div>'
        + inputHtml
        + '</div>';
    }

    return '<div class="bnbc-corner-chat-grid-v239" data-room-id="' + esc(roomId) + '" style="display:flex;gap:10px;flex-wrap:wrap;margin:8px 0;">'
      + panel("red", redLabel, "#f87171")
      + panel("blue", blueLabel, "#60a5fa")
      + '</div>';
  }

  function reset(roomId) {
    if (roomId) {
      delete _roomChats[roomId];
      delete _lastIdByRoom[roomId];
      delete _offlineWarned[roomId];
    } else {
      _roomChats = {};
      _lastIdByRoom = {};
      _offlineWarned = {};
    }
  }

  root.BNBC_SPARRING_LIVE_CHAT = {
    VERSION: VERSION,
    MAX_LEN: MAX_LEN,
    PRESETS: PRESETS,
    normCornerNick: normCornerNick,
    sanitizeCornerChatV239: sanitizeCornerChatV239,
    postEvent: postEvent,
    pollEvents: pollEvents,
    getCornerEvents: getCornerEvents,
    renderCornerChatPairHtml: renderCornerChatPairHtml,
    reset: reset
  };
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
