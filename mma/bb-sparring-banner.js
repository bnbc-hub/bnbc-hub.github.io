/**
 * BNBC v240 · BB 스파링 상시 알림 버튼 + 수신/발신 상단 배너 + 중앙 허브 모달 팝업 + 상태 토스트
 * - 메인 페이지(전체 요약 · 랭킹 탭) 포함 모든 탭에서 로그인 시 상시 `⚔ BB 스파링 알림` 버튼 표시
 * - 배지 카운트 N 표시 (수신 대기: 레드·골드 펄스 / 발신 대기: 앰버 / 0건: 클릭 가능 기본 상태)
 * - 새 수신 도전(pending) 감지 시 어느 탭에서든 1회 자동 중앙 팝업 오픈 (닫아도 버튼 배지 유지)
 * - 기존 v174/v189 Supabase RPC 재사용 + window.BNBC_SUPABASE_LIVE PostgREST 직결 폴백
 * - 발신 신청 취소 시 1회 선차감(2/3) -> 자동 환불(3/3) 연동
 * - 추가 SQL 없음 · PIN 원문 저장/로그 출력 금지
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BNBC_BB_SPARRING_BANNER = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var BANNER_ID = 'bnbc-bb-spar-invite-banner-v240';
  var OUT_BANNER_ID = 'bnbc-bb-sparring-out-banner-v240';
  var MODAL_ID = 'bnbc-bb-spar-modal-backdrop-v240';
  var TOAST_ID = 'bnbc-bb-spar-toast-v240';
  var STYLE_ID = 'bnbc-bb-spar-invite-css-v240';
  var HUB_BTN_ID = 'bnbc-spar-hub-btn-v240';
  var HUB_SLOT_ID = 'bnbc-spar-hub-btn-slot';

  var state = {
    invites: [],
    outgoingInvites: [],
    activeRooms: [],
    recentRooms: [],
    activeIdx: 0,
    busy: false,
    inFlight: false,
    pollId: null,
    visBound: false,
    keyBound: false,
    toastTimer: null,
    hubModalOpen: false,
    dismissedIds: {},
    modalDismissedIds: {},
    prevOutgoingMap: {},
    seenOutgoingInitialized: false,
    lastBannerSig: '',
    lastOutSig: '',
    lastModalSig: '',
    lastHubBtnSig: '',
    lastSyncAt: 0,
    lastSyncError: '',
    localRefundOffset: 0
  };

  function getRoomDedupeKey(r) {
    if (!r) return '';
    var rid = getRoomId(r);
    if (rid) return 'id:' + rid;
    var opp = norm(r.opponentNick || r.opponent_nick || r.targetNick || r.guestNick || '');
    var fn = norm((r.opponentFighter && r.opponentFighter.name) || r.opponentFighterName || '');
    return (opp || fn) ? ('pair:' + opp + '::' + fn) : '';
  }

  function getMergedOutgoingInvites() {
    var combined = [];
    var seen = {};
    var addList = function (arr) {
      if (!Array.isArray(arr)) return;
      arr.forEach(function (r) {
        if (!r || r.refunded) return;
        var st = norm(r.status || 'pending');
        if (st !== 'pending' && st !== 'waiting' && st !== 'open' && st !== 'invited') return;
        var rid = getRoomId(r);
        if (rid && state.dismissedIds[rid]) return;
        var k = getRoomDedupeKey(r);
        if (!k || seen[k]) return;
        seen[k] = true;
        combined.push(r);
      });
    };
    addList(state.outgoingInvites);
    if (typeof window !== 'undefined' && typeof window.BNBC_GET_PENDING_OUTGOING_SSOT === 'function') {
      try { addList(window.BNBC_GET_PENDING_OUTGOING_SSOT()); } catch (e) {}
    }
    return combined;
  }

  function norm(s) {
    if (typeof window !== 'undefined' && window.BNBC_CORE && typeof window.BNBC_CORE.normNick === 'function') {
      return window.BNBC_CORE.normNick(s);
    }
    return String(s || '').trim().toLowerCase().replace(/[\s_]+/g, '');
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeTaunt(inv) {
    if (!inv) return '';
    var rawTaunt = inv.taunt || inv.tauntText || (inv.payloadJson && inv.payloadJson.taunt) || (inv.challengerFighter && inv.challengerFighter.taunt) || '';
    var flairMod = (typeof window !== 'undefined' && window.BNBC_MMA_FLAIR) ? window.BNBC_MMA_FLAIR : null;
    if (flairMod && typeof flairMod.sanitizeTauntText === 'function') {
      return flairMod.sanitizeTauntText(rawTaunt);
    }
    return String(rawTaunt || '').replace(/<[^>]*>/g, '').trim().slice(0, 30);
  }

  function getRoomId(r) {
    return r ? String(r.roomId || r.room_id || r.id || '') : '';
  }

  // 금(5) · 토(6) · 일(0) KST 체크
  function isBbSparringWindowKst(nowMs) {
    var ms = typeof nowMs === 'number' ? nowMs : Date.now();
    var kstDate = new Date(ms + 9 * 3600 * 1000);
    var dow = kstDate.getUTCDay();
    return dow === 5 || dow === 6 || dow === 0;
  }

  function getKstDateKey(nowMs) {
    var ms = typeof nowMs === 'number' ? nowMs : Date.now();
    var d = new Date(ms + 9 * 3600 * 1000);
    var y = d.getUTCFullYear();
    var m = String(d.getUTCMonth() + 1).padStart(2, '0');
    var day = String(d.getUTCDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function wcLabelKo(wc) {
    var u = String(wc || '').trim().toUpperCase();
    return (u === 'HEAVY' || u === 'HW' || u === 'HEAVYWEIGHT' || u === '중량급') ? '중량급' : '경량급';
  }

  function normalizeWeightClass(wc) {
    var s = String(wc || '').trim().toUpperCase();
    if (s === 'HEAVY' || s === 'HW' || s === '중량급' || s === 'HEAVYWEIGHT') return 'HEAVY';
    if (s === 'LIGHT' || s === 'LW' || s === '경량급' || s === 'LIGHTWEIGHT') return 'LIGHT';
    return s;
  }

  function isSameWeightClassInvite(inv) {
    if (!inv) return false;
    var cf = inv.challengerFighter || inv.challenger_fighter || (inv.payloadJson && inv.payloadJson.challengerFighter) || {};
    var of = inv.opponentFighter || inv.opponent_fighter || inv.guestFighter || (inv.payloadJson && inv.payloadJson.opponentFighter) || {};
    var wcA = normalizeWeightClass(cf.weightClass || cf.wc || inv.challengerWeightClass || inv.weightClass || inv.weight_class);
    var wcB = normalizeWeightClass(of.weightClass || of.wc || inv.opponentWeightClass || inv.weightClass || inv.weight_class);
    if (!wcA || !wcB) return true;
    return wcA === wcB;
  }

  function formatChallengeMessage(inv) {
    if (!inv) return '';
    var chNick = String(inv.challengerNick || inv.challenger_nick || inv.hostNick || '상대 유저').trim();
    var chFighter = String(inv.challengerFighterName || (inv.challengerFighter && inv.challengerFighter.name) || '파이터').trim();
    var wc = wcLabelKo(inv.weightClass || inv.weight_class || (inv.challengerFighter && inv.challengerFighter.weightClass) || 'LIGHT');
    var myFighter = String(inv.targetFighterName || inv.guestFighterName || (inv.opponentFighter && inv.opponentFighter.name) || (inv.guestFighter && inv.guestFighter.name) || '내 파이터').trim();
    return '⚠️ ' + chNick + '님이 ' + chFighter + '(' + wc + ')로 당신의 ' + myFighter + '에게 BB 스파링을 신청했습니다. 수락하시겠습니까?';
  }

  function formatOutgoingMessage(inv, remInfo) {
    var oppNick = String(inv.opponentNick || inv.opponent_nick || inv.targetNick || inv.target_nick || inv.guestNick || '상대').trim();
    var of = inv.opponentFighter || inv.opponent_fighter || inv.guestFighter || (inv.payloadJson && inv.payloadJson.opponentFighter) || {};
    var oppFighter = String(of.name || inv.opponentFighterName || inv.targetFighterName || inv.guestFighterName || '파이터').trim();
    var wcNorm = normalizeWeightClass(of.weightClass || of.wc || inv.opponentWeightClass || inv.weightClass || inv.weight_class);
    var wcLabel = wcNorm === 'HEAVY' ? '중량급' : (wcNorm === 'LIGHT' ? '경량급' : '체급 미지정');
    var q = remInfo || getDailyQuota();
    var nextRem = Math.min(q.limit, q.remaining + 1);
    return '⏳ ' + oppNick + '님의 ' + oppFighter + '(' + wcLabel + ') · 대기 중 · ' + q.remaining + '/' + q.limit + ' 선차감 · 취소 시 ' + nextRem + '/' + q.limit + ' 환불';
  }

  function filterIncomingInvites(rooms, myNick, myId, dismissedMap) {
    var list = Array.isArray(rooms) ? rooms : [];
    var meN = norm(myNick);
    var meI = norm(myId);
    var dis = dismissedMap || {};
    return list.filter(function (r) {
      if (!r) return false;
      var rid = getRoomId(r);
      if (!rid || dis[rid]) return false;
      var st = norm(r.status || 'pending');
      if (st !== 'pending' && st !== 'invited' && st !== 'waiting') return false;
      var chN = norm(r.challengerNick || r.challenger_nick || r.hostNick || r.host_nick || r.host_nickname || r.sender_nick || r.sender || '');
      var chI = norm(r.challengerId || r.challenger_id || r.hostId || r.host_id || '');
      if ((meN && chN === meN) || (meI && chI === meI)) return false;
      var tgN = norm(r.targetNick || r.target_nick || r.guestNick || r.guest_nick || r.guest_nickname || r.opponentNick || r.opponent_nick || r.receiver_nick || r.receiver || '');
      var tgI = norm(r.targetId || r.target_id || r.guestId || r.guest_id || r.opponentId || r.opponent_id || '');
      if (!tgN && !tgI) return false;
      return (meN && tgN === meN) || (meI && tgI === meI);
    });
  }

  function filterOutgoingInvites(rooms, myNick, myId, dismissed) {
    if (!Array.isArray(rooms)) return [];
    var nMy = norm(myNick);
    var nId = norm(myId);
    dismissed = dismissed || {};
    return rooms.filter(function (r) {
      if (!r) return false;
      var rid = getRoomId(r);
      if (rid && dismissed[rid]) return false;
      var st = norm(r.status || 'pending');
      if (st !== 'pending' && st !== 'waiting' && st !== 'open' && st !== 'invited') return false;
      var chNick = norm(r.challengerNick || r.challenger_nick || r.hostNick || r.host_nick || r.host_nickname || r.sender_nick || r.sender || '');
      var chId = norm(r.challengerId || r.challenger_id || r.hostId || r.host_id || '');
      return (nMy && chNick === nMy) || (nId && chId === nId);
    });
  }

  function partitionStatusRooms(rooms, myNick, myId) {
    var list = Array.isArray(rooms) ? rooms : [];
    var nMy = norm(myNick);
    var nId = norm(myId);
    var active = [];
    var recent = [];
    list.forEach(function (r) {
      if (!r) return;
      var chN = norm(r.challengerNick || r.challenger_nick || r.hostNick || '');
      var chI = norm(r.challengerId || r.challenger_id || r.hostId || '');
      var tgN = norm(r.targetNick || r.target_nick || r.guestNick || r.guest_nick || r.opponentNick || r.opponent_nick || '');
      var tgI = norm(r.targetId || r.target_id || r.guestId || r.guest_id || r.opponentId || r.opponent_id || '');
      var mine = (nMy && (chN === nMy || tgN === nMy)) || (nId && (chI === nId || tgI === nId));
      if (!mine) return;
      var st = norm(r.status || '');
      if (st === 'accepted' || st === 'active' || st === 'live') active.push(r);
      else if (st === 'finished' || st === 'completed' || st === 'declined' || st === 'rejected' || st === 'cancelled' || st === 'expired') recent.push(r);
    });
    return { active: active.slice(0, 5), recent: recent.slice(0, 5) };
  }

  function canStartFightFromStatus(st) {
    var s = norm(st);
    return s === 'accepted' || s === 'active' || s === 'live';
  }

  function getAuth() {
    var live = (typeof window !== 'undefined') ? window.BNBC_SUPABASE_LIVE : null;
    if (live && typeof live.getAuthenticatedMember === 'function') {
      try {
        var m = live.getAuthenticatedMember();
        if (m) return m;
      } catch (e) {}
    }
    if (typeof window !== 'undefined' && typeof window.getActiveSessionMember === 'function') {
      try {
        var a = window.getActiveSessionMember();
        if (a) return a;
      } catch (e) {}
    }
    return null;
  }

  function getDailyQuota(auth) {
    if (typeof window !== 'undefined' && typeof window.BNBC_GET_SPARRING_QUOTA_SSOT === 'function') {
      try {
        var ssot = window.BNBC_GET_SPARRING_QUOTA_SSOT(auth);
        if (ssot && typeof ssot.remaining === 'number' && typeof ssot.limit === 'number') {
          return {
            used: Math.max(0, Number(ssot.used) || 0),
            remaining: Math.max(0, Number(ssot.remaining) || 0),
            limit: Math.max(1, Number(ssot.limit) || 3),
            dateKey: ssot.dateKey || getKstDateKey(Date.now()),
            source: ssot.source || 'ssot'
          };
        }
      } catch (e) {}
    }
    var limit = 3;
    var used = 0;
    var dk = getKstDateKey(Date.now());
    try {
      var ui = (typeof window !== 'undefined') ? window.BNBC_MMA_UI_V117 : null;
      var pvp = (typeof window !== 'undefined') ? window.MMAGymPvp : null;
      if (pvp && pvp.BB_SPARRING_CONFIG && Number(pvp.BB_SPARRING_CONFIG.DAILY_LIMIT) > 0) {
        limit = Number(pvp.BB_SPARRING_CONFIG.DAILY_LIMIT);
      }
      var acc = null;
      if (ui && typeof ui.getCurrentAccount === 'function') acc = ui.getCurrentAccount();
      else if (ui && ui._state && ui._state.account) acc = ui._state.account;
      if (acc && acc.sparDailyCount && typeof acc.sparDailyCount === 'object') {
        used = Math.max(0, Number(acc.sparDailyCount[dk]) || 0);
      } else if (state.outgoingInvites && state.outgoingInvites.length) {
        used = Math.min(limit, state.outgoingInvites.length);
      }
    } catch (e) {}
    used = Math.max(0, Math.min(limit, used - state.localRefundOffset));
    return { used: used, remaining: Math.max(0, limit - used), limit: limit, dateKey: dk, source: 'fallback' };
  }

  function triggerDailyRefund(dateKey) {
    var dk = dateKey || getKstDateKey(Date.now());
    if (typeof window !== 'undefined' && typeof window.BNBC_SET_SPARRING_QUOTA_SSOT === 'function' && typeof window.BNBC_GET_SPARRING_QUOTA_SSOT === 'function') {
      try {
        var cur = window.BNBC_GET_SPARRING_QUOTA_SSOT();
        var nextUsed = Math.max(0, (Number(cur && cur.used) || 0) - 1);
        window.BNBC_SET_SPARRING_QUOTA_SSOT(nextUsed, dk);
        if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
          window.dispatchEvent(new CustomEvent('bnbc:sparring-refund', { detail: { dateKey: dk, viaSsot: true } }));
        }
        return true;
      } catch (e) {}
    }
    var refundedViaPvp = false;
    try {
      var ui = (typeof window !== 'undefined') ? window.BNBC_MMA_UI_V117 : null;
      var pvp = (typeof window !== 'undefined') ? window.MMAGymPvp : null;
      var acc = null;
      if (ui && typeof ui.getCurrentAccount === 'function') acc = ui.getCurrentAccount();
      else if (ui && ui._state && ui._state.account) acc = ui._state.account;
      if (acc && pvp && typeof pvp.refundDailySparLimitV221 === 'function') {
        var r = pvp.refundDailySparLimitV221(acc, dateKey || getKstDateKey(Date.now()));
        if (r && r.ok) {
          refundedViaPvp = true;
          if (typeof ui.persist === 'function') ui.persist();
          if (typeof ui.render === 'function') ui.render();
        }
      }
    } catch (e) {}
    if (!refundedViaPvp) {
      state.localRefundOffset = Math.min(3, state.localRefundOffset + 1);
    }
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('bnbc:sparring-refund', { detail: { dateKey: dateKey || getKstDateKey(Date.now()), viaPvp: refundedViaPvp } }));
      }
    } catch (e) {}
    return refundedViaPvp;
  }

  function callPostgrestRpc(fnName, payload) {
    var live = (typeof window !== 'undefined') ? window.BNBC_SUPABASE_LIVE : null;
    if (!live || !live.url || typeof fetch !== 'function') {
      return Promise.reject(new Error('PostgREST 미연결'));
    }
    var headers = (typeof live.getHeaders === 'function')
      ? live.getHeaders()
      : { 'Content-Type': 'application/json', 'apikey': live.key || '', 'Authorization': 'Bearer ' + (live.key || '') };
    return fetch(String(live.url).replace(/\/+$/, '') + '/rest/v1/rpc/' + fnName, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(payload || {})
    }).then(function (res) {
      return res.text().then(function (raw) {
        var data = null;
        try { data = raw ? JSON.parse(raw) : null; } catch (e) { data = null; }
        if (!res.ok) {
          throw new Error((data && (data.message || data.error)) || ('HTTP ' + res.status));
        }
        return data;
      });
    });
  }

  function fetchRoomsCompat(nick) {
    var bridge = (typeof window !== 'undefined') ? (window.BNBC_MMA_BRIDGE || window.BNBCMmaBridge || null) : null;
    if (bridge && typeof bridge.listSparringRoomsV174 === 'function') {
      return Promise.resolve(bridge.listSparringRoomsV174(nick)).then(function (rooms) {
        if (Array.isArray(rooms)) return rooms;
        return [];
      }).catch(function () {
        return callPostgrestRpc('list_bnbc_sparring_rooms', { p_nickname: nick }).then(function (res) {
          return (res && Array.isArray(res.rooms)) ? res.rooms : (Array.isArray(res) ? res : []);
        });
      });
    }
    return callPostgrestRpc('list_bnbc_sparring_rooms', { p_nickname: nick }).then(function (res) {
      return (res && Array.isArray(res.rooms)) ? res.rooms : (Array.isArray(res) ? res : []);
    });
  }

  function respondRoomCompat(roomId, nick, pin, acceptOrAction) {
    var pAction = (typeof acceptOrAction === 'string' && (acceptOrAction === 'accept' || acceptOrAction === 'decline' || acceptOrAction === 'cancel'))
      ? acceptOrAction
      : (acceptOrAction ? 'accept' : 'decline');
    var bridge = (typeof window !== 'undefined') ? (window.BNBC_MMA_BRIDGE || window.BNBCMmaBridge || null) : null;
    if (bridge && typeof bridge.respondSparringInviteV174 === 'function') {
      return Promise.resolve(bridge.respondSparringInviteV174(roomId, nick, pin, pAction));
    }
    return callPostgrestRpc('respond_bnbc_sparring_invite', {
      p_room_id: String(roomId),
      p_nickname: String(nick || ''),
      p_pin: String(pin || ''),
      p_action: pAction
    });
  }

  function ensureStyle() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent =
      '@keyframes bnbcSparGlowV240{' +
        '0%,100%{box-shadow:0 0 0 1px rgba(245,158,11,0.75),0 0 16px rgba(239,68,68,0.45);}' +
        '50%{box-shadow:0 0 0 2px rgba(251,191,36,1),0 0 24px rgba(245,158,11,0.85);}' +
      '}' +
      '@keyframes bnbcSparBtnPulseV240{' +
        '0%,100%{box-shadow:0 0 0 0 rgba(239,68,68,0.55);}' +
        '50%{box-shadow:0 0 0 6px rgba(239,68,68,0);}' +
      '}' +
      /* 상시 노출 헤더 버튼 (라이트/다크 모두 선명한 고대비) */
      '.bnbc-spar-hub-btn-slot{display:inline-flex;align-items:center;vertical-align:middle;}' +
      '.bnbc-spar-hub-btn-v240{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;' +
        'font-size:0.78rem;font-weight:900;cursor:pointer;line-height:1.2;white-space:nowrap;' +
        'background:linear-gradient(135deg,#0f172a,#1e293b);color:#f8fafc;border:1px solid rgba(148,163,184,0.55);' +
        'transition:transform .12s ease,box-shadow .12s ease;}' +
      '.bnbc-spar-hub-btn-v240:hover{transform:translateY(-1px);border-color:#fbbf24;}' +
      '.bnbc-spar-hub-btn-v240.is-incoming{background:linear-gradient(135deg,#7f1d1d,#b45309);color:#fef3c7;border-color:#fbbf24;animation:bnbcSparBtnPulseV240 1.5s infinite;}' +
      '.bnbc-spar-hub-btn-v240.is-outgoing{background:linear-gradient(135deg,#78350f,#92400e);color:#fde68a;border-color:#f59e0b;}' +
      '.bnbc-spar-hub-badge-v240{display:inline-flex;align-items:center;justify-content:center;min-width:19px;height:19px;padding:0 5px;border-radius:999px;' +
        'font-size:0.7rem;font-weight:900;background:#334155;color:#e2e8f0;}' +
      '.bnbc-spar-hub-btn-v240.is-incoming .bnbc-spar-hub-badge-v240{background:#ef4444;color:#fff;}' +
      '.bnbc-spar-hub-btn-v240.is-outgoing .bnbc-spar-hub-badge-v240{background:#f59e0b;color:#111827;}' +
      /* 상단 수신/발신 배너 */
      '.bnbc-spar-banner-v240{margin:10px 0;padding:12px 14px;border-radius:14px;' +
        'background:linear-gradient(135deg,#450a0a 0%,#7c2d12 52%,#78350f 100%);' +
        'color:#fef3c7;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;' +
        'animation:bnbcSparGlowV240 1.8s ease-in-out infinite;border:1px solid #fbbf24;box-sizing:border-box;max-width:100%;}' +
      '.bnbc-spar-msg-v240{font-size:0.86rem;font-weight:800;line-height:1.4;flex:1;min-width:200px;word-break:keep-all;}' +
      '.bnbc-spar-cnt-v240{display:inline-block;margin-right:6px;padding:2px 7px;border-radius:999px;background:#f59e0b;color:#111827;font-size:0.7rem;font-weight:900;}' +
      '.bnbc-spar-btns-v240{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}' +
      '.bnbc-spar-btn-v240{border:none;border-radius:10px;padding:7px 14px;font-size:0.8rem;font-weight:900;cursor:pointer;}' +
      '.bnbc-spar-btn-v240.yes{background:#22c55e;color:#052e16;}' +
      '.bnbc-spar-btn-v240.no{background:#ef4444;color:#fff;}' +
      '.bnbc-spar-btn-v240.go{background:#0284c7;color:#f0f9ff;}' +
      '.bnbc-spar-btn-v240.later{background:rgba(148,163,184,0.22);color:#e2e8f0;border:1px solid rgba(148,163,184,0.45);}' +
      '.bnbc-spar-btn-v240:disabled{opacity:0.55;cursor:not-allowed;}' +
      '.bnbc-spar-banner-out-v240{margin:8px 0 12px;padding:11px 14px;border-radius:12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;background:linear-gradient(135deg,rgba(8,47,73,0.92),rgba(15,23,42,0.92));border:1px solid rgba(56,189,248,0.55);color:#e0f2fe;font-size:0.86rem;line-height:1.4;box-sizing:border-box;max-width:100%;}' +
      '.bnbc-spar-btn-v240-cancel{border:1px solid rgba(251,191,36,0.55);background:rgba(120,53,15,0.65);color:#fde68a;border-radius:8px;padding:6px 11px;font-weight:800;font-size:0.8rem;cursor:pointer;}' +
      '.bnbc-spar-btn-v240-go{border:1px solid rgba(56,189,248,0.55);background:rgba(12,74,110,0.75);color:#bae6fd;border-radius:8px;padding:6px 11px;font-weight:800;font-size:0.8rem;cursor:pointer;}' +
      /* 중앙 알림 허브 모달 (z-index: 100010, 항상 딥 다크 고대비) */
      '.bnbc-spar-modal-backdrop-v240{position:fixed;inset:0;z-index:100010;background:rgba(2,6,23,0.74);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;}' +
      '.bnbc-spar-modal-card-v240{width:100%;max-width:480px;max-height:85vh;overflow-y:auto;background:linear-gradient(145deg,#0f172a 0%,#1e1b4b 55%,#1f2937 100%);border:2px solid #fbbf24;border-radius:18px;padding:20px 20px 18px;color:#f8fafc;box-shadow:0 20px 60px rgba(0,0,0,0.7),0 0 28px rgba(245,158,11,0.3);box-sizing:border-box;}' +
      '.bnbc-spar-modal-card-v240.is-incoming{background:linear-gradient(145deg,#1e1b4b 0%,#450a0a 55%,#0f172a 100%);animation:bnbcSparGlowV240 2s ease-in-out infinite;}' +
      '.bnbc-spar-modal-title-v240{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:1.02rem;font-weight:900;color:#fde68a;margin-bottom:12px;}' +
      '.bnbc-spar-sec-v240{margin-bottom:12px;padding:10px 12px;border-radius:12px;background:rgba(15,23,42,0.68);border:1px solid rgba(148,163,184,0.28);}' +
      '.bnbc-spar-sec-title-v240{font-size:0.78rem;font-weight:900;color:#93c5fd;margin-bottom:6px;letter-spacing:0.02em;}' +
      '.bnbc-spar-sec-title-v240.in{color:#fca5a5;}' +
      '.bnbc-spar-sec-title-v240.out{color:#fde68a;}' +
      '.bnbc-spar-item-v240{padding:8px 0;border-top:1px solid rgba(148,163,184,0.18);font-size:0.86rem;line-height:1.45;color:#f8fafc;word-break:keep-all;}' +
      '.bnbc-spar-item-v240:first-of-type{border-top:none;padding-top:2px;}' +
      '.bnbc-spar-item-acts-v240{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;}' +
      '.bnbc-spar-modal-taunt-v240{margin-top:6px;padding:6px 9px;border-radius:8px;background:rgba(15,23,42,0.65);border:1px solid rgba(251,191,36,0.35);color:#fde68a;font-size:0.8rem;font-weight:700;}' +
      '.bnbc-spar-modal-warn-v240{margin-top:8px;color:#fda4af;font-size:0.8rem;font-weight:800;}' +
      '.bnbc-spar-empty-v240{padding:14px 12px;border-radius:12px;background:rgba(15,23,42,0.55);border:1px dashed rgba(148,163,184,0.38);color:#cbd5e1;font-size:0.86rem;line-height:1.5;text-align:center;}' +
      '.bnbc-spar-modal-actions-v240{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:14px;}' +
      '.bnbc-spar-toast-v240{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:100020;max-width:min(92vw,420px);padding:11px 16px;border-radius:12px;font-size:0.84rem;font-weight:800;line-height:1.4;color:#f8fafc;box-shadow:0 12px 32px rgba(0,0,0,0.48);border:1px solid rgba(56,189,248,0.55);background:rgba(15,23,42,0.96);text-align:center;box-sizing:border-box;}' +
      '.bnbc-spar-toast-v240.ok{border-color:#22c55e;background:rgba(6,78,59,0.96);color:#dcfce7;}' +
      '.bnbc-spar-toast-v240.warn{border-color:#f59e0b;background:rgba(120,53,15,0.96);color:#fef3c7;}' +
      '.bnbc-spar-toast-v240.err{border-color:#ef4444;background:rgba(127,29,29,0.96);color:#fee2e2;}';
    document.head.appendChild(st);
  }

  function showToast(msg, tone) {
    if (typeof document === 'undefined' || !document.body) return;
    ensureStyle();
    var old = document.getElementById(TOAST_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    var el = document.createElement('div');
    el.id = TOAST_ID;
    el.className = 'bnbc-spar-toast-v240' + (tone ? ' ' + tone : '');
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.textContent = String(msg || '');
    document.body.appendChild(el);
    state.toastTimer = setTimeout(function () {
      var cur = document.getElementById(TOAST_ID);
      if (cur && cur.parentNode) cur.parentNode.removeChild(cur);
      state.toastTimer = null;
    }, 4500);
  }

  function renderHubButtonHtml() {
    var inCnt = state.invites.length;
    var outCnt = getMergedOutgoingInvites().length;
    var total = inCnt + outCnt;
    var cls = 'bnbc-spar-hub-btn-v240';
    var tip = 'BB 스파링 도전 알림 열기';
    if (inCnt > 0) {
      cls += ' is-incoming';
      tip = '수신 대기 ' + inCnt + '건 · 클릭하여 수락/거절';
    } else if (outCnt > 0) {
      cls += ' is-outgoing';
      tip = '발신 대기 ' + outCnt + '건 · 클릭하여 상태 확인/취소';
    }
    return '<button type="button" id="' + HUB_BTN_ID + '" class="' + cls + '" title="' + escHtml(tip) + '" aria-label="' + escHtml(tip) + '">' +
      '<span>⚔ BB 스파링 알림</span>' +
      '<span class="bnbc-spar-hub-badge-v240">' + total + '</span>' +
    '</button>';
  }

  function mountHubButton() {
    if (typeof document === 'undefined') return;
    var auth = getAuth();
    var slot = document.getElementById(HUB_SLOT_ID);
    var existing = document.getElementById(HUB_BTN_ID);
    if (!auth) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      state.lastHubBtnSig = '';
      return;
    }
    ensureStyle();
    var sig = state.invites.length + ':' + getMergedOutgoingInvites().length;
    if (sig === state.lastHubBtnSig && existing) return;
    var html = renderHubButtonHtml();
    if (slot) {
      slot.innerHTML = html;
    } else if (existing && existing.parentNode) {
      existing.outerHTML = html;
    } else {
      var authBar = document.getElementById('bnbc-top-auth-bar');
      var wrap = document.createElement('span');
      wrap.id = HUB_SLOT_ID;
      wrap.className = 'bnbc-spar-hub-btn-slot';
      wrap.innerHTML = html;
      if (authBar && authBar.parentNode) {
        if (authBar.nextSibling) authBar.parentNode.insertBefore(wrap, authBar.nextSibling);
        else authBar.parentNode.appendChild(wrap);
      } else if (document.body) {
        wrap.style.position = 'fixed';
        wrap.style.right = '16px';
        wrap.style.bottom = '16px';
        wrap.style.zIndex = '99990';
        document.body.appendChild(wrap);
      }
    }
    state.lastHubBtnSig = sig;
    var btn = document.getElementById(HUB_BTN_ID);
    if (btn) {
      btn.onclick = function (ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        openHubModal();
      };
    }
  }

  function renderBannerHtml(invites, idx) {
    if (!Array.isArray(invites) || !invites.length) return '';
    var i = Math.min(Math.max(0, Number(idx) || 0), invites.length - 1);
    var inv = invites[i];
    var rid = getRoomId(inv);
    var cntHtml = invites.length > 1 ? '<span class="bnbc-spar-cnt-v240">' + (i + 1) + ' / ' + invites.length + '건</span>' : '';
    var cleanTaunt = sanitizeTaunt(inv);
    var tauntHtml = cleanTaunt ? '<div style="margin-top:3px;font-size:0.78rem;color:#fde68a;font-weight:700;">💬 &quot;' + escHtml(cleanTaunt) + '&quot;</div>' : '';
    return '<div id="' + BANNER_ID + '" class="bnbc-spar-banner-v240" data-room-id="' + escHtml(rid) + '">' +
      '<div class="bnbc-spar-msg-v240">' + cntHtml + escHtml(formatChallengeMessage(inv)) + tauntHtml + '</div>' +
      '<div class="bnbc-spar-btns-v240">' +
        '<button type="button" class="bnbc-spar-btn-v240 yes" data-spar-act="accept">예</button>' +
        '<button type="button" class="bnbc-spar-btn-v240 no" data-spar-act="decline">아니오</button>' +
      '</div>' +
    '</div>';
  }

  function renderOutgoingBannerHtml(outgoing, activeIdx) {
    if (!Array.isArray(outgoing) || !outgoing.length) return '';
    var idx = Math.max(0, Math.min(activeIdx || 0, outgoing.length - 1));
    var inv = outgoing[idx];
    var cleanTaunt = sanitizeTaunt(inv);
    var tauntHtml = cleanTaunt ? '<div style="margin-top:3px;font-size:0.78rem;color:#fde68a;font-weight:700;">💬 &quot;' + escHtml(cleanTaunt) + '&quot;</div>' : '';
    var cntHtml = outgoing.length > 1 ? '<span style="margin-right:6px;background:rgba(56,189,248,0.22);border:1px solid rgba(56,189,248,0.5);padding:1px 6px;border-radius:999px;font-size:0.72rem;font-weight:800;">대기 ' + outgoing.length + '건</span>' : '';
    return '<div id="' + OUT_BANNER_ID + '" class="bnbc-spar-banner-out-v240" role="status" aria-live="polite">' +
      '<div>' + cntHtml + escHtml(formatOutgoingMessage(inv)) + tauntHtml + '</div>' +
      '<div class="bnbc-spar-btns-v240">' +
        '<button type="button" class="bnbc-spar-btn-v240-cancel" data-spar-out-act="cancel">신청 취소</button>' +
        '<button type="button" class="bnbc-spar-btn-v240-go" data-spar-out-act="goto">스파링 탭 이동</button>' +
      '</div>' +
    '</div>';
  }

  function getModalEligibleInvites(invites) {
    var list = Array.isArray(invites) ? invites : [];
    return list.filter(function (inv) {
      var rid = getRoomId(inv);
      return rid && !state.modalDismissedIds[rid] && !state.dismissedIds[rid];
    });
  }

  function renderModalHtml(invites, idx, forceHub) {
    var isHub = !!forceHub || state.hubModalOpen;
    var eligible = isHub ? (Array.isArray(invites) ? invites : []) : getModalEligibleInvites(invites);
    var outList = isHub ? getMergedOutgoingInvites() : [];
    if (!isHub && !eligible.length) return '';

    var q = getDailyQuota();
    var inWindow = isBbSparringWindowKst(Date.now());
    var hasIncoming = eligible.length > 0;
    var firstRid = hasIncoming ? getRoomId(eligible[0]) : (outList.length ? getRoomId(outList[0]) : '');

    var bodyHtml = '';
    if (eligible.length > 0) {
      bodyHtml += '<div class="bnbc-spar-sec-v240">' +
        '<div class="bnbc-spar-sec-title-v240 in">📥 받은 도전 (' + eligible.length + '건)</div>' +
        eligible.map(function (inv) {
          var rid = getRoomId(inv);
          var cleanTaunt = sanitizeTaunt(inv);
          var tHtml = cleanTaunt ? '<div class="bnbc-spar-modal-taunt-v240">💬 &quot;' + escHtml(cleanTaunt) + '&quot;</div>' : '';
          return '<div class="bnbc-spar-item-v240" data-in-room-id="' + escHtml(rid) + '">' +
            '<div>' + escHtml(formatChallengeMessage(inv)) + '</div>' + tHtml +
            '<div class="bnbc-spar-item-acts-v240">' +
              '<button type="button" class="bnbc-spar-btn-v240 yes" data-spar-modal-act="accept" data-room-id="' + escHtml(rid) + '">예 (수락)</button>' +
              '<button type="button" class="bnbc-spar-btn-v240 no" data-spar-modal-act="decline" data-room-id="' + escHtml(rid) + '">아니오 (거절)</button>' +
            '</div>' +
          '</div>';
        }).join('') +
      '</div>';
    }

    if (outList.length > 0) {
      bodyHtml += '<div class="bnbc-spar-sec-v240">' +
        '<div class="bnbc-spar-sec-title-v240 out">📤 보낸 도전 (' + outList.length + '건)</div>' +
        outList.map(function (inv) {
          var rid = getRoomId(inv);
          var cleanTaunt = sanitizeTaunt(inv);
          var tHtml = cleanTaunt ? '<div class="bnbc-spar-modal-taunt-v240">💬 &quot;' + escHtml(cleanTaunt) + '&quot;</div>' : '';
          return '<div class="bnbc-spar-item-v240" data-out-room-id="' + escHtml(rid) + '">' +
            '<div>' + escHtml(formatOutgoingMessage(inv, q)) + '</div>' + tHtml +
            '<div class="bnbc-spar-item-acts-v240">' +
              '<button type="button" class="bnbc-spar-btn-v240-cancel" data-spar-modal-act="cancel-out" data-room-id="' + escHtml(rid) + '">취소 (횟수 환불)</button>' +
            '</div>' +
          '</div>';
        }).join('') +
      '</div>';
    }

    if (isHub && (state.activeRooms.length > 0 || state.recentRooms.length > 0)) {
      var statItems = [];
      state.activeRooms.forEach(function (r) {
        var opp = String(r.opponentNick || r.targetNick || r.challengerNick || '상대').trim();
        statItems.push('<div class="bnbc-spar-item-v240">🟢 <strong>진행 중</strong> · ' + escHtml(opp) + '</div>');
      });
      state.recentRooms.forEach(function (r) {
        var opp = String(r.opponentNick || r.targetNick || r.challengerNick || '상대').trim();
        var stKo = norm(r.status) === 'finished' || norm(r.status) === 'completed' ? '완료' : '종료';
        statItems.push('<div class="bnbc-spar-item-v240">⚪ <strong>' + stKo + '</strong> · ' + escHtml(opp) + ' (' + escHtml(r.status || '') + ')</div>');
      });
      bodyHtml += '<div class="bnbc-spar-sec-v240">' +
        '<div class="bnbc-spar-sec-title-v240">📋 진행 중 · 최근 상태</div>' +
        statItems.join('') +
      '</div>';
    }

    if (!eligible.length && !outList.length) {
      var winNote = inWindow ? '금~일 운영 중' : '금~일 운영';
      bodyHtml += '<div class="bnbc-spar-empty-v240">' +
        '현재 대기 중인 BB 스파링 도전이 없습니다.<br>' +
        '(' + winNote + ' · 오늘 남은 횟수 <strong>' + q.remaining + '/' + q.limit + '</strong>)' +
      '</div>';
    }

    return '<div id="' + MODAL_ID + '" class="bnbc-spar-modal-backdrop-v240" role="dialog" aria-modal="true" aria-label="BB 스파링 알림" data-room-id="' + escHtml(firstRid) + '">' +
      '<div class="bnbc-spar-modal-card-v240' + (hasIncoming ? ' is-incoming' : '') + '">' +
        '<div class="bnbc-spar-modal-title-v240">' +
          '<span>' + (hasIncoming ? '⚔️ BB 스파링 도전 도착' : '⚔️ BB 스파링 알림') + '</span>' +
          '<span class="bnbc-spar-cnt-v240">오늘 ' + q.remaining + '/' + q.limit + '</span>' +
        '</div>' +
        '<div>' + bodyHtml + '</div>' +
        '<div class="bnbc-spar-modal-actions-v240">' +
          '<button type="button" class="bnbc-spar-btn-v240 go" data-spar-modal-act="goto">BB 스파링 탭으로 바로 가기</button>' +
          '<button type="button" class="bnbc-spar-btn-v240 later" data-spar-modal-act="later">' + (hasIncoming ? '나중에 보기' : '닫기') + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function closeModalLater(roomId) {
    var rid = String(roomId || '');
    if (!state.hubModalOpen) {
      if (!rid) {
        var eligible = getModalEligibleInvites(state.invites);
        if (eligible.length) rid = getRoomId(eligible[0]);
      }
      if (rid) state.modalDismissedIds[rid] = true;
    } else {
      state.invites.forEach(function (inv) {
        var ir = getRoomId(inv);
        if (ir) state.modalDismissedIds[ir] = true;
      });
    }
    state.hubModalOpen = false;
    state.lastModalSig = '';
    if (typeof document !== 'undefined') {
      var m = document.getElementById(MODAL_ID);
      if (m && m.parentNode) m.parentNode.removeChild(m);
    }
    mountHubButton();
    return rid;
  }

  function activateBbSparringSubtabAndScroll() {
    if (typeof document === 'undefined') return false;
    var subBtn = document.querySelector('#tab-mma-gym .mma-nav-btn[data-act="tab"][data-tab="bbsparring"], .mma-nav-btn[data-act="tab"][data-tab="bbsparring"]');
    if (subBtn && typeof subBtn.click === 'function') {
      subBtn.click();
    }
    var arena = document.querySelector('#tab-mma-gym .mma-mode-hero-v118.bbsparring, .mma-mode-hero-v118.bbsparring');
    if (arena) {
      if (typeof arena.scrollIntoView === 'function') {
        arena.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      if (arena.style) {
        arena.style.outline = '2px solid #fbbf24';
        arena.style.boxShadow = '0 0 24px rgba(251,191,36,0.55)';
        setTimeout(function () {
          try { arena.style.outline = ''; arena.style.boxShadow = ''; } catch (e) {}
        }, 2000);
      }
      return true;
    }
    return Boolean(subBtn);
  }


  function triggerLiveSparringLaunch(room, role) {
    if (!room) return false;
    var rid = getRoomId(room);
    if (typeof window !== 'undefined' && window.BNBC_CORE && window.BNBC_CORE.bus && typeof window.BNBC_CORE.bus.emit === 'function') {
      try {
        window.BNBC_CORE.bus.emit('sparring:changed', { action: 'accept', roomId: rid, room: room, role: role || 'receiver' });
      } catch (e) {}
    }
    var launchFn = function () {
      if (typeof window !== 'undefined' && typeof window.BNBC_START_SPARRING_BOUT === 'function') {
        try {
          var res = window.BNBC_START_SPARRING_BOUT(room, { role: role || 'receiver', roomId: rid });
          return Boolean(res && res.ok !== false);
        } catch (e) {}
      }
      return false;
    };
    if (launchFn()) return true;
    setTimeout(launchFn, 120);
    setTimeout(launchFn, 320);
    return false;
  }

  function gotoSparringTab() {
    closeModalLater('');
    if (typeof document === 'undefined') return;
    var mmaTab = document.querySelector('#main-tabs .tab-btn[data-tab="mma"], .tab-btn[data-tab="mma"], [data-tab="mma"], #tab-mma');
    if (mmaTab && typeof mmaTab.click === 'function') mmaTab.click();
    var ok = activateBbSparringSubtabAndScroll();
    if (!ok) {
      setTimeout(activateBbSparringSubtabAndScroll, 80);
      setTimeout(activateBbSparringSubtabAndScroll, 220);
    }
  }

  function openHubModal() {
    if (typeof document === 'undefined') return;
    state.hubModalOpen = true;
    state.lastModalSig = '';
    mount();
  }

  function respondToInvite(inv, accept, sourceEl) {
    if (!inv || state.busy) return;
    var rid = getRoomId(inv);
    if (accept && typeof window !== 'undefined' && window.BNBC_SPARRING_ENGINE && typeof window.BNBC_SPARRING_ENGINE.isSelfBusy === 'function' && window.BNBC_SPARRING_ENGINE.isSelfBusy()) {
      var busyMsg = '현재 다른 BB 스파링 진행 중입니다. 종료 후 수락해 주세요.';
      showToast('⚠️ ' + busyMsg, 'err');
      return;
    }
    if (accept && !isSameWeightClassInvite(inv)) {
      var warnMsg = 'BB 스파링은 같은 체급끼리만 대결할 수 있습니다.';
      if (sourceEl) {
        var target = sourceEl.querySelector('.bnbc-spar-item-v240, .bnbc-spar-msg-v240');
        if (target && target.innerHTML.indexOf(warnMsg) === -1) {
          target.innerHTML += '<div class="bnbc-spar-modal-warn-v240">⚠️ ' + escHtml(warnMsg) + '</div>';
        }
      }
      showToast('⚠️ ' + warnMsg, 'err');
      if (typeof window !== 'undefined' && typeof window.alert === 'function') window.alert(warnMsg);
      return;
    }
    var auth = getAuth();
    state.busy = true;
    if (sourceEl) {
      sourceEl.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    }
    var done = function () {
      state.busy = false;
      state.dismissedIds[rid] = true;
      state.modalDismissedIds[rid] = true;
      state.invites = state.invites.filter(function (x) { return getRoomId(x) !== rid; });
      state.activeIdx = 0;
      state.lastBannerSig = '';
      state.lastModalSig = '';
      state.lastHubBtnSig = '';
      mount();
      if (accept) {
        showToast('✅ BB 스파링 도전을 수락했습니다! 경기를 즉시 시작합니다.', 'ok');
        gotoSparringTab();
        triggerLiveSparringLaunch(inv, 'receiver');
      } else {
        showToast('도전을 거절했습니다. (전적 변동 없음)', 'warn');
      }
    };
    if (auth) {
      respondRoomCompat(rid, auth.nickname || auth.name || auth.id, auth.pin || '', !!accept)
        .then(done)
        .catch(done);
    } else {
      done();
    }
  }

  function cancelOutgoingInvite(inv, sourceEl) {
    if (!inv || state.busy) return;
    var rid = getRoomId(inv);
    var auth = getAuth();
    var beforeQ = getDailyQuota(auth);
    state.busy = true;
    if (sourceEl) {
      sourceEl.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    }
    var doneOut = function () {
      state.busy = false;
      state.dismissedIds[rid] = true;
      state.outgoingInvites = state.outgoingInvites.filter(function (x) { return getRoomId(x) !== rid; });
      if (typeof window !== 'undefined' && typeof window.BNBC_CANCEL_PENDING_SPARRING_SSOT === 'function') {
        try { window.BNBC_CANCEL_PENDING_SPARRING_SSOT(rid); } catch (e) {}
      } else {
        triggerDailyRefund(inv.reservedDateKey || getKstDateKey(Date.now()));
      }
      var afterQ = getDailyQuota(auth);
      state.lastOutSig = '';
      state.lastModalSig = '';
      state.lastHubBtnSig = '';
      mount();
      showToast('신청을 취소했습니다. (' + beforeQ.remaining + '/' + beforeQ.limit + ' → ' + afterQ.remaining + '/' + afterQ.limit + ' 환불 완료)', 'warn');
    };
    if (auth) {
      respondRoomCompat(rid, auth.nickname || auth.name || auth.id, auth.pin || '', 'cancel')
        .then(doneOut)
        .catch(doneOut);
    } else {
      doneOut();
    }
  }

  function detectOutgoingTransitions(allRooms, myNick, myId) {
    var list = Array.isArray(allRooms) ? allRooms : [];
    var nMy = norm(myNick);
    var nId = norm(myId);
    var nextMap = {};

    list.forEach(function (r) {
      if (!r) return;
      var chNick = norm(r.challengerNick || r.challenger_nick || r.hostNick || '');
      var chId = norm(r.challengerId || r.challenger_id || r.hostId || '');
      if (!((nMy && chNick === nMy) || (nId && chId === nId))) return;
      var rid = getRoomId(r);
      if (!rid) return;
      var st = norm(r.status || 'pending');
      var oppNick = String(r.opponentNick || r.opponent_nick || r.targetNick || r.target_nick || r.guestNick || '상대').trim();
      nextMap[rid] = { status: st, oppNick: oppNick };

      var prev = state.prevOutgoingMap[rid];
      if (state.seenOutgoingInitialized && prev) {
        var wasPending = (prev.status === 'pending' || prev.status === 'waiting' || prev.status === 'open' || prev.status === 'invited');
        if (wasPending && canStartFightFromStatus(st)) {
          showToast('🔥 ' + oppNick + '님이 수락했습니다! BB 스파링 경기 시작!', 'ok');
          gotoSparringTab();
          triggerLiveSparringLaunch(r, 'sender');
        } else if (wasPending && (st === 'declined' || st === 'rejected' || st === 'cancelled' || st === 'expired')) {
          if (typeof window !== 'undefined' && typeof window.BNBC_CANCEL_PENDING_SPARRING_SSOT === 'function') {
            try { window.BNBC_CANCEL_PENDING_SPARRING_SSOT(rid, { skipRemote: true, reason: st, silentToast: true }); } catch (e) {}
          } else {
            triggerDailyRefund(r.reservedDateKey || getKstDateKey(Date.now()));
          }
          state.outgoingInvites = state.outgoingInvites.filter(function (x) { return getRoomId(x) !== rid; });
          state.lastOutSig = '';
          state.lastModalSig = '';
          state.lastHubBtnSig = '';
          showToast('❌ ' + oppNick + '님이 BB 스파링 신청을 거절/취소했습니다. (차감 횟수 자동 환불)', 'warn');
        }
      } else if (state.seenOutgoingInitialized && !prev && (st === 'pending' || st === 'waiting' || st === 'open' || st === 'invited')) {
        showToast('⏳ ' + oppNick + '님에게 보낸 신청이 수락 대기 중입니다. (1회 선차감 · 거절/취소/만료 시 자동 환불)', '');
      }
    });

    state.prevOutgoingMap = nextMap;
    state.seenOutgoingInitialized = true;
  }

  function bindGlobalKeys() {
    if (typeof document === 'undefined' || state.keyBound) return;
    if (typeof document.addEventListener !== 'function') return;
    state.keyBound = true;
    if (typeof window !== 'undefined' && window.BNBC_CORE && window.BNBC_CORE.bus) {
      window.BNBC_CORE.bus.on('sparring:changed', function () {
        state.lastOutSig = ''; state.lastModalSig = ''; state.lastHubBtnSig = '';
        mount();
      });
      window.BNBC_CORE.bus.on('session:changed', function () {
        if (typeof onAuthChanged === 'function') onAuthChanged();
      });
    }
    document.addEventListener('keydown', function (e) {
      if (!e || e.key !== 'Escape') return;
      var m = document.getElementById(MODAL_ID);
      if (m) closeModalLater(m.getAttribute('data-room-id') || '');
    });
  }

  function computeBannerSig(invites, activeIdx) {
    if (!invites || !invites.length) return '';
    return invites.map(function (x) {
      return getRoomId(x) + ':' + norm(x.status || 'pending') + ':' + sanitizeTaunt(x);
    }).join('|') + '#' + activeIdx;
  }

  function mount() {
    if (typeof document === 'undefined') return;
    ensureStyle();
    bindGlobalKeys();
    // 상단 알림 버튼은 로그인 상태면 요일·건수와 무관하게 항상 표시
    mountHubButton();

    var existing = document.getElementById(BANNER_ID);
    var existingOut = document.getElementById(OUT_BANNER_ID);
    var existingModal = document.getElementById(MODAL_ID);
    var inWindow = isBbSparringWindowKst(Date.now());

    // 1) 수신 상단 배너
    if (!inWindow || !state.invites.length) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      state.lastBannerSig = '';
    } else {
      var inSig = computeBannerSig(state.invites, state.activeIdx);
      if (inSig !== state.lastBannerSig || !existing) {
        var html = renderBannerHtml(state.invites, state.activeIdx);
        if (existing) {
          existing.outerHTML = html;
        } else {
          var hero = document.getElementById('v73-hero-carousel');
          var host = (hero && hero.parentNode) || document.querySelector('.wrap') || document.body;
          var temp = document.createElement('div');
          temp.innerHTML = html;
          if (hero && hero.parentNode) hero.parentNode.insertBefore(temp.firstChild, hero);
          else if (host && host.insertBefore) host.insertBefore(temp.firstChild, host.firstChild);
        }
        state.lastBannerSig = inSig;
        var el = document.getElementById(BANNER_ID);
        if (el) {
          el.querySelectorAll('[data-spar-act]').forEach(function (btn) {
            btn.onclick = function () {
              var act = btn.getAttribute('data-spar-act');
              var inv = state.invites[state.activeIdx];
              respondToInvite(inv, act === 'accept', el);
            };
          });
        }
      }
    }

    // 2) 발신 상단 대기 배너
    if (!inWindow || !state.outgoingInvites.length) {
      if (existingOut && existingOut.parentNode) existingOut.parentNode.removeChild(existingOut);
      state.lastOutSig = '';
    } else {
      var outSig = computeBannerSig(state.outgoingInvites, 0);
      if (outSig !== state.lastOutSig || !existingOut) {
        var outHtml = renderOutgoingBannerHtml(state.outgoingInvites, 0);
        if (existingOut) {
          existingOut.outerHTML = outHtml;
        } else {
          var inEl = document.getElementById(BANNER_ID);
          var hero2 = document.getElementById('v73-hero-carousel');
          var host2 = (inEl && inEl.parentNode) || (hero2 && hero2.parentNode) || document.querySelector('.wrap') || document.body;
          var tmp2 = document.createElement('div');
          tmp2.innerHTML = outHtml;
          if (inEl && inEl.nextSibling) host2.insertBefore(tmp2.firstChild, inEl.nextSibling);
          else if (inEl) host2.appendChild(tmp2.firstChild);
          else if (hero2 && hero2.parentNode) hero2.parentNode.insertBefore(tmp2.firstChild, hero2);
          else if (host2 && host2.insertBefore) host2.insertBefore(tmp2.firstChild, host2.firstChild);
        }
        state.lastOutSig = outSig;
        var outEl = document.getElementById(OUT_BANNER_ID);
        if (outEl) {
          outEl.querySelectorAll('[data-spar-out-act]').forEach(function (btn) {
            btn.onclick = function () {
              var act = btn.getAttribute('data-spar-out-act');
              if (act === 'goto') { gotoSparringTab(); return; }
              cancelOutgoingInvite(state.outgoingInvites[0], outEl);
            };
          });
        }
      }
    }

    // 3) 중앙 모달 팝업 (버튼 클릭으로 연 허브 모달 OR 새 수신 도전 1회 자동 팝업)
    var modalEligible = state.hubModalOpen ? state.invites : (inWindow ? getModalEligibleInvites(state.invites) : []);
    var shouldShowModal = state.hubModalOpen || modalEligible.length > 0;
    if (!shouldShowModal) {
      if (existingModal && existingModal.parentNode) existingModal.parentNode.removeChild(existingModal);
      state.lastModalSig = '';
    } else {
      var modalSig = (state.hubModalOpen ? 'HUB:' : 'AUTO:') + computeBannerSig(modalEligible, 0) + '|' + computeBannerSig(state.outgoingInvites, 0);
      if (modalSig !== state.lastModalSig || !existingModal) {
        var modalHtml = renderModalHtml(modalEligible, 0, state.hubModalOpen);
        if (existingModal) {
          existingModal.outerHTML = modalHtml;
        } else if (document.body) {
          var tmpM = document.createElement('div');
          tmpM.innerHTML = modalHtml;
          if (tmpM.firstChild) document.body.appendChild(tmpM.firstChild);
        }
        state.lastModalSig = modalSig;
        var mEl = document.getElementById(MODAL_ID);
        if (mEl) {
          var mRid = mEl.getAttribute('data-room-id') || '';
          mEl.onclick = function (e) {
            if (e && e.target === mEl) closeModalLater(mRid);
          };
          mEl.querySelectorAll('[data-spar-modal-act]').forEach(function (btn) {
            btn.onclick = function () {
              var act = btn.getAttribute('data-spar-modal-act');
              var btnRid = btn.getAttribute('data-room-id') || mRid;
              if (act === 'later') { closeModalLater(btnRid); return; }
              if (act === 'goto') { gotoSparringTab(); return; }
              if (act === 'cancel-out') {
                var targetOut = state.outgoingInvites.filter(function (x) { return getRoomId(x) === btnRid; })[0] || state.outgoingInvites[0];
                cancelOutgoingInvite(targetOut, mEl);
                return;
              }
              var targetIn = state.invites.filter(function (x) { return getRoomId(x) === btnRid; })[0] || modalEligible[0];
              respondToInvite(targetIn, act === 'accept', mEl);
            };
          });
        }
      }
    }
  }

  function pollOnce() {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (state.inFlight) return;
    var auth = getAuth();
    mountHubButton();
    if (!auth) {
      state.invites = [];
      state.outgoingInvites = [];
      state.activeRooms = [];
      state.recentRooms = [];
      mount();
      return;
    }
    var nick = auth.nickname || auth.name || auth.id;
    if (!nick) return;
    state.inFlight = true;
    fetchRoomsCompat(nick)
      .then(function (rooms) {
        var myNick = auth.nickname || auth.name;
        var myId = auth.id || auth.memberId;
        state.lastSyncAt = Date.now();
        state.lastSyncError = '';
        if (typeof window !== 'undefined' && window.BNBC_SPARRING_ENGINE) {
          window.BNBC_SPARRING_ENGINE.updateBusyFromRooms(rooms);
          window.BNBC_SPARRING_ENGINE.markSyncOk({ pendingCount: (state.invites.length + state.outgoingInvites.length) });
          window.BNBC_SPARRING_ENGINE.tryAutoResumeFromRooms(rooms, function (rm) { triggerLiveSparringLaunch(rm, 'resume'); });
        }
        detectOutgoingTransitions(rooms, myNick, myId);
        state.invites = filterIncomingInvites(rooms, myNick, myId, state.dismissedIds);
        var serverOut = filterOutgoingInvites(rooms, myNick, myId, state.dismissedIds);
        var serverById = {};
        serverOut.forEach(function (sr) { serverById[getRoomId(sr)] = true; });
        var serverAllIds = {};
        (Array.isArray(rooms) ? rooms : []).forEach(function (sr) {
          var srid = getRoomId(sr);
          if (srid) serverAllIds[srid] = norm(sr.status || '');
        });
        var nowMs = Date.now();
        var candidateLocal = getMergedOutgoingInvites();
        var keptLocal = candidateLocal.filter(function (lo) {
          var lrid = getRoomId(lo);
          if (!lrid || state.dismissedIds[lrid] || serverById[lrid]) return false;
          if (serverAllIds[lrid] && serverAllIds[lrid] !== 'pending' && serverAllIds[lrid] !== 'waiting' && serverAllIds[lrid] !== 'open' && serverAllIds[lrid] !== 'invited') {
            return false;
          }
          return true;
        });
        state.outgoingInvites = serverOut.concat(keptLocal);
        var parts = partitionStatusRooms(rooms, myNick, myId);
        state.activeRooms = parts.active;
        state.recentRooms = parts.recent;
        state.activeIdx = 0;
        mount();
      })
      .catch(function (err) {
        state.lastSyncError = String((err && err.message) || err || 'sync_error');
        mountHubButton();
      })
      .then(function () {
        state.inFlight = false;
      });
  }

  function onAuthChanged() {
    state.lastHubBtnSig = '';
    mountHubButton();
    pollOnce();
  }

  function registerLocalOutgoing(inv) {
    if (!inv) return;
    var rid = getRoomId(inv);
    if (!rid) return;
    if (!inv.createdAt) inv.createdAt = Date.now();
    state.outgoingInvites = (state.outgoingInvites || []).filter(function (x) { return getRoomId(x) !== rid; });
    state.outgoingInvites.unshift(inv);
    state.lastOutSig = '';
    state.lastHubBtnSig = '';
    state.lastModalSig = '';
    mount();
  }

  function removeLocalOutgoing(roomId) {
    var rid = String(roomId || '');
    if (!rid) return;
    state.outgoingInvites = (state.outgoingInvites || []).filter(function (x) { return getRoomId(x) !== rid; });
    state.lastOutSig = '';
    state.lastHubBtnSig = '';
    state.lastModalSig = '';
    mount();
  }

  function notifySent(inv) {
    registerLocalOutgoing(inv);
    var oppNick = String((inv && (inv.opponentNick || inv.targetNick || inv.guestNick)) || '상대').trim();
    showToast('⏳ ' + oppNick + '님에게 보낸 신청이 수락 대기 중입니다. (1회 선차감 · 거절/취소/만료 시 자동 환불)', '');
    pollOnce();
  }

  function init() {
    if (typeof document === 'undefined' || state.pollId) return;
    bindGlobalKeys();
    mountHubButton();
    pollOnce();
    state.pollId = setInterval(pollOnce, 6000);
    if (!state.visBound && typeof document.addEventListener === 'function') {
      state.visBound = true;
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) pollOnce();
      });
    }
  }

  if (typeof window !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  return {
    BANNER_ID: BANNER_ID,
    OUT_BANNER_ID: OUT_BANNER_ID,
    MODAL_ID: MODAL_ID,
    TOAST_ID: TOAST_ID,
    HUB_BTN_ID: HUB_BTN_ID,
    HUB_SLOT_ID: HUB_SLOT_ID,
    isBbSparringWindowKst: isBbSparringWindowKst,
    getDailyQuota: getDailyQuota,
    formatChallengeMessage: formatChallengeMessage,
    formatOutgoingMessage: formatOutgoingMessage,
    canStartFightFromStatus: canStartFightFromStatus,
    normalizeWeightClass: normalizeWeightClass,
    isSameWeightClassInvite: isSameWeightClassInvite,
    filterIncomingInvites: filterIncomingInvites,
    filterOutgoingInvites: filterOutgoingInvites,
    getMergedOutgoingInvites: getMergedOutgoingInvites,
    getModalEligibleInvites: getModalEligibleInvites,
    renderHubButtonHtml: renderHubButtonHtml,
    renderBannerHtml: renderBannerHtml,
    renderOutgoingBannerHtml: renderOutgoingBannerHtml,
    renderModalHtml: renderModalHtml,
    openHubModal: openHubModal,
    closeModalLater: closeModalLater,
    cancelOutgoingInvite: cancelOutgoingInvite,
    respondToInvite: respondToInvite,
    showToast: showToast,
    registerLocalOutgoing: registerLocalOutgoing,
    removeLocalOutgoing: removeLocalOutgoing,
    gotoSparringTab: gotoSparringTab,
    notifySent: notifySent,
    detectOutgoingTransitions: detectOutgoingTransitions,
    onAuthChanged: onAuthChanged,
    mountHubButton: mountHubButton,
    mount: mount,
    pollOnce: pollOnce,
    _state: state
  };
});
