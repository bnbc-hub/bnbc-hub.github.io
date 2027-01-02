/**
 * BNBC v213 · BB 스파링 도전 수신/발신 상단 배너 + 중앙 모달 팝업 + 상태 토스트
 * - 금·토·일요일(KST) 윈도우 가드 준수
 * - 기존 v174/v189 Supabase RPC (list_bnbc_sparring_rooms / respond_bnbc_sparring_invite) 재사용
 * - 추가 SQL 없음 · PIN 원문 저장/로그 출력 금지
 * - v213: 중앙 모달 팝업([예 (수락)] / [아니오 (거절)] / [나중에 보기]), ESC/배경 닫기,
 *         동일 방 ID 재팝업 방지, 발신자 수락/거절 전환 토스트, in-flight 가드, lastRenderSignature 최적화
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BNBC_BB_SPARRING_BANNER = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var BANNER_ID = 'bnbc-bb-spar-invite-banner-v207';
  var OUT_BANNER_ID = 'bnbc-bb-sparring-out-banner-v209';
  var MODAL_ID = 'bnbc-bb-spar-modal-backdrop-v213';
  var TOAST_ID = 'bnbc-bb-spar-toast-v213';
  var STYLE_ID = 'bnbc-bb-spar-invite-css-v213';

  var state = {
    invites: [],
    outgoingInvites: [],
    activeIdx: 0,
    busy: false,
    inFlight: false,
    pollId: null,
    visBound: false,
    keyBound: false,
    toastTimer: null,
    dismissedIds: {},
    modalDismissedIds: {},
    prevOutgoingMap: {},
    seenOutgoingInitialized: false,
    lastBannerSig: '',
    lastOutSig: '',
    lastModalSig: ''
  };

  function norm(s) {
    return String(s || '').trim().toLowerCase();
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
    if (!wcA || !wcB) return true; // 레거시 단일 체급 필드는 허용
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

  function formatOutgoingMessage(inv) {
    var oppNick = String(inv.opponentNick || inv.opponent_nick || inv.targetNick || inv.target_nick || inv.guestNick || '상대').trim();
    var of = inv.opponentFighter || inv.opponent_fighter || inv.guestFighter || (inv.payloadJson && inv.payloadJson.opponentFighter) || {};
    var oppFighter = String(of.name || inv.opponentFighterName || inv.targetFighterName || inv.guestFighterName || '파이터').trim();
    var wcNorm = normalizeWeightClass(of.weightClass || of.wc || inv.opponentWeightClass || inv.weightClass || inv.weight_class);
    var wcLabel = wcNorm === 'HEAVY' ? '중량급' : (wcNorm === 'LIGHT' ? '경량급' : '체급 미지정');
    return '⏳ ' + oppNick + '님의 ' + oppFighter + '(' + wcLabel + ')에게 보낸 BB 스파링 신청이 수락 대기 중입니다. (1회 선차감 · 거절/취소/만료 시 자동 환불)';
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
      var chN = norm(r.challengerNick || r.challenger_nick || r.hostNick || '');
      var chI = norm(r.challengerId || r.challenger_id || r.hostId || '');
      if ((meN && chN === meN) || (meI && chI === meI)) return false;
      var tgN = norm(r.targetNick || r.target_nick || r.guestNick || r.guest_nick || r.opponentNick || r.opponent_nick || '');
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
      var chNick = norm(r.challengerNick || r.challenger_nick || r.hostNick || '');
      var chId = norm(r.challengerId || r.challenger_id || r.hostId || '');
      return (nMy && chNick === nMy) || (nId && chId === nId);
    });
  }

  function canStartFightFromStatus(st) {
    var s = norm(st);
    return s === 'accepted' || s === 'active' || s === 'live';
  }

  function ensureStyle() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent =
      '@keyframes bnbcSparGlowV206{' +
        '0%,100%{box-shadow:0 0 0 1px rgba(245,158,11,0.75),0 0 18px rgba(239,68,68,0.45);}' +
        '50%{box-shadow:0 0 0 2px rgba(251,191,36,1),0 0 28px rgba(245,158,11,0.85);}' +
      '}' +
      '.bnbc-spar-banner-v207{margin:10px 0;padding:12px 14px;border-radius:14px;' +
        'background:linear-gradient(135deg,#450a0a 0%,#7c2d12 52%,#78350f 100%);' +
        'color:#fef3c7;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;' +
        'animation:bnbcSparGlowV206 1.8s ease-in-out infinite;border:1px solid #fbbf24;box-sizing:border-box;max-width:100%;}' +
      '.bnbc-spar-msg-v207{font-size:0.86rem;font-weight:800;line-height:1.4;flex:1;min-width:200px;word-break:keep-all;}' +
      '.bnbc-spar-cnt-v207{display:inline-block;margin-right:6px;padding:2px 7px;border-radius:999px;background:#f59e0b;color:#111827;font-size:0.7rem;font-weight:900;}' +
      '.bnbc-spar-btns-v207{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}' +
      '.bnbc-spar-btn-v207{border:none;border-radius:10px;padding:7px 14px;font-size:0.8rem;font-weight:900;cursor:pointer;}' +
      '.bnbc-spar-btn-v207.yes{background:#22c55e;color:#052e16;}' +
      '.bnbc-spar-btn-v207.no{background:#ef4444;color:#fff;}' +
      '.bnbc-spar-btn-v207.later{background:rgba(148,163,184,0.22);color:#e2e8f0;border:1px solid rgba(148,163,184,0.45);}' +
      '.bnbc-spar-btn-v207:disabled{opacity:0.55;cursor:not-allowed;}' +
      '.bnbc-spar-banner-out-v209{margin:8px 0 12px;padding:11px 14px;border-radius:12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;background:linear-gradient(135deg,rgba(8,47,73,0.92),rgba(15,23,42,0.92));border:1px solid rgba(56,189,248,0.55);color:#e0f2fe;font-size:0.86rem;line-height:1.4;box-sizing:border-box;max-width:100%;}' +
      '.bnbc-spar-btn-v209-cancel{border:1px solid rgba(251,191,36,0.5);background:rgba(120,53,15,0.45);color:#fde68a;border-radius:8px;padding:6px 11px;font-weight:800;font-size:0.8rem;cursor:pointer;}' +
      '.bnbc-spar-btn-v209-go{border:1px solid rgba(56,189,248,0.55);background:rgba(12,74,110,0.65);color:#bae6fd;border-radius:8px;padding:6px 11px;font-weight:800;font-size:0.8rem;cursor:pointer;}' +
      /* v213 중앙 모달 팝업 (버전 배지/접속 상태바/세부▼ 위 z-index: 100010) */
      '.bnbc-spar-modal-backdrop-v213{position:fixed;inset:0;z-index:100010;background:rgba(2,6,23,0.72);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;}' +
      '.bnbc-spar-modal-card-v213{width:100%;max-width:440px;background:linear-gradient(145deg,#1e1b4b 0%,#450a0a 55%,#0f172a 100%);border:2px solid #fbbf24;border-radius:18px;padding:20px 20px 18px;color:#fef3c7;box-shadow:0 20px 60px rgba(0,0,0,0.65),0 0 32px rgba(245,158,11,0.35);animation:bnbcSparGlowV206 2s ease-in-out infinite;box-sizing:border-box;}' +
      '.bnbc-spar-modal-title-v213{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:1rem;font-weight:900;color:#fde68a;margin-bottom:10px;}' +
      '.bnbc-spar-modal-body-v213{font-size:0.9rem;font-weight:700;line-height:1.5;color:#f8fafc;word-break:keep-all;margin-bottom:12px;}' +
      '.bnbc-spar-modal-taunt-v213{margin-top:8px;padding:8px 10px;border-radius:10px;background:rgba(15,23,42,0.55);border:1px solid rgba(251,191,36,0.4);color:#fde68a;font-size:0.82rem;font-weight:700;}' +
      '.bnbc-spar-modal-warn-v213{margin-top:8px;color:#fda4af;font-size:0.8rem;font-weight:800;}' +
      '.bnbc-spar-modal-actions-v213{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:14px;}' +
      /* v213 상태 토스트 (z-index: 100020) */
      '.bnbc-spar-toast-v213{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:100020;max-width:min(92vw,420px);padding:11px 16px;border-radius:12px;font-size:0.84rem;font-weight:800;line-height:1.4;color:#f8fafc;box-shadow:0 12px 32px rgba(0,0,0,0.48);border:1px solid rgba(56,189,248,0.55);background:rgba(15,23,42,0.96);text-align:center;box-sizing:border-box;}' +
      '.bnbc-spar-toast-v213.ok{border-color:#22c55e;background:rgba(6,78,59,0.96);color:#dcfce7;}' +
      '.bnbc-spar-toast-v213.warn{border-color:#f59e0b;background:rgba(120,53,15,0.96);color:#fef3c7;}' +
      '.bnbc-spar-toast-v213.err{border-color:#ef4444;background:rgba(127,29,29,0.96);color:#fee2e2;}';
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
    el.className = 'bnbc-spar-toast-v213' + (tone ? ' ' + tone : '');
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

  function renderBannerHtml(invites, idx) {
    if (!Array.isArray(invites) || !invites.length) return '';
    var i = Math.min(Math.max(0, Number(idx) || 0), invites.length - 1);
    var inv = invites[i];
    var rid = getRoomId(inv);
    var cntHtml = invites.length > 1 ? '<span class="bnbc-spar-cnt-v207">' + (i + 1) + ' / ' + invites.length + '건</span>' : '';
    var cleanTaunt = sanitizeTaunt(inv);
    var tauntHtml = cleanTaunt ? '<div style="margin-top:3px;font-size:0.78rem;color:#fde68a;font-weight:700;">💬 &quot;' + escHtml(cleanTaunt) + '&quot;</div>' : '';
    return '<div id="' + BANNER_ID + '" class="bnbc-spar-banner-v207" data-room-id="' + escHtml(rid) + '">' +
      '<div class="bnbc-spar-msg-v207">' + cntHtml + escHtml(formatChallengeMessage(inv)) + tauntHtml + '</div>' +
      '<div class="bnbc-spar-btns-v207">' +
        '<button type="button" class="bnbc-spar-btn-v207 yes" data-spar-act="accept">예</button>' +
        '<button type="button" class="bnbc-spar-btn-v207 no" data-spar-act="decline">아니오</button>' +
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
    return '<div id="' + OUT_BANNER_ID + '" class="bnbc-spar-banner-out-v209" role="status" aria-live="polite">' +
      '<div class="bnbc-spar-msg-out-v209">' + cntHtml + escHtml(formatOutgoingMessage(inv)) + tauntHtml + '</div>' +
      '<div class="bnbc-spar-actions-v207">' +
        '<button type="button" class="bnbc-spar-btn-v209-cancel" data-spar-out-act="cancel">신청 취소</button>' +
        '<button type="button" class="bnbc-spar-btn-v209-go" data-spar-out-act="goto">스파링 탭 이동</button>' +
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

  function renderModalHtml(invites, idx) {
    var eligible = getModalEligibleInvites(invites);
    if (!eligible.length) return '';
    var i = Math.min(Math.max(0, Number(idx) || 0), eligible.length - 1);
    var inv = eligible[i];
    var rid = getRoomId(inv);
    var cntHtml = eligible.length > 1 ? '<span class="bnbc-spar-cnt-v207">' + (i + 1) + ' / ' + eligible.length + '건</span>' : '';
    var cleanTaunt = sanitizeTaunt(inv);
    var tauntHtml = cleanTaunt ? '<div class="bnbc-spar-modal-taunt-v213">💬 &quot;' + escHtml(cleanTaunt) + '&quot;</div>' : '';
    return '<div id="' + MODAL_ID + '" class="bnbc-spar-modal-backdrop-v213" role="dialog" aria-modal="true" aria-label="BB 스파링 도전 알림" data-room-id="' + escHtml(rid) + '">' +
      '<div class="bnbc-spar-modal-card-v213">' +
        '<div class="bnbc-spar-modal-title-v213">' +
          '<span>⚔️ BB 스파링 도전 도착</span>' + cntHtml +
        '</div>' +
        '<div class="bnbc-spar-modal-body-v213">' + escHtml(formatChallengeMessage(inv)) + tauntHtml + '</div>' +
        '<div class="bnbc-spar-modal-actions-v213">' +
          '<button type="button" class="bnbc-spar-btn-v207 later" data-spar-modal-act="later">나중에 보기</button>' +
          '<button type="button" class="bnbc-spar-btn-v207 no" data-spar-modal-act="decline">아니오 (거절)</button>' +
          '<button type="button" class="bnbc-spar-btn-v207 yes" data-spar-modal-act="accept">예 (수락)</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function closeModalLater(roomId) {
    var rid = String(roomId || '');
    if (!rid) {
      var eligible = getModalEligibleInvites(state.invites);
      if (eligible.length) rid = getRoomId(eligible[0]);
    }
    if (rid) state.modalDismissedIds[rid] = true;
    state.lastModalSig = '';
    if (typeof document !== 'undefined') {
      var m = document.getElementById(MODAL_ID);
      if (m && m.parentNode) m.parentNode.removeChild(m);
    }
    return rid;
  }

  function getAuth() {
    var live = (typeof window !== 'undefined') ? window.BNBC_SUPABASE_LIVE : null;
    if (!live || typeof live.getAuthenticatedMember !== 'function') return null;
    try { return live.getAuthenticatedMember(); } catch (e) { return null; }
  }

  function respondToInvite(inv, accept, sourceEl) {
    if (!inv || state.busy) return;
    var rid = getRoomId(inv);
    if (accept && !isSameWeightClassInvite(inv)) {
      var warnMsg = 'BB 스파링은 같은 체급끼리만 대결할 수 있습니다.';
      if (sourceEl) {
        var target = sourceEl.querySelector('.bnbc-spar-modal-body-v213, .bnbc-spar-msg-v207');
        if (target && target.innerHTML.indexOf(warnMsg) === -1) {
          target.innerHTML += '<div class="bnbc-spar-modal-warn-v213">⚠️ ' + escHtml(warnMsg) + '</div>';
        }
      }
      showToast('⚠️ ' + warnMsg, 'err');
      if (typeof window !== 'undefined' && typeof window.alert === 'function') window.alert(warnMsg);
      return;
    }
    var bridge = (typeof window !== 'undefined') ? window.BNBC_MMA_BRIDGE : null;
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
      mount();
      if (accept) {
        showToast('✅ BB 스파링 도전을 수락했습니다! 매치로 이동합니다.', 'ok');
        var mmaTab = document.querySelector('[data-tab="mma"], #tab-mma');
        if (mmaTab && typeof mmaTab.click === 'function') mmaTab.click();
      } else {
        showToast('도전을 거절했습니다. (전적 변동 없음)', 'warn');
      }
    };
    if (bridge && typeof bridge.respondSparringInviteV174 === 'function' && auth) {
      Promise.resolve(bridge.respondSparringInviteV174(rid, auth.nickname || auth.name || auth.id, auth.pin || '', !!accept))
        .then(done)
        .catch(done);
    } else {
      done();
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
          showToast('✅ ' + oppNick + '님이 BB 스파링 신청을 수락했습니다!', 'ok');
          var mmaTab = document.querySelector('[data-tab="mma"], #tab-mma');
          if (mmaTab && typeof mmaTab.click === 'function') mmaTab.click();
        } else if (wasPending && (st === 'declined' || st === 'rejected' || st === 'cancelled' || st === 'expired')) {
          showToast('❌ ' + oppNick + '님이 BB 스파링 신청을 거절/취소했습니다.', 'warn');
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
    document.addEventListener('keydown', function (e) {
      if (!e || e.key !== 'Escape') return;
      var m = document.getElementById(MODAL_ID);
      if (m) {
        closeModalLater(m.getAttribute('data-room-id') || '');
      }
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
    var existing = document.getElementById(BANNER_ID);
    var existingOut = document.getElementById(OUT_BANNER_ID);
    var existingModal = document.getElementById(MODAL_ID);
    var inWindow = isBbSparringWindowKst(Date.now());

    if (!inWindow || (!state.invites.length && !state.outgoingInvites.length)) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      if (existingOut && existingOut.parentNode) existingOut.parentNode.removeChild(existingOut);
      if (existingModal && existingModal.parentNode) existingModal.parentNode.removeChild(existingModal);
      state.lastBannerSig = '';
      state.lastOutSig = '';
      state.lastModalSig = '';
      return;
    }

    ensureStyle();
    bindGlobalKeys();

    // 1) 수신 상단 배너 (lastRenderSignature 비교로 불필요한 리렌더 차단)
    var inSig = computeBannerSig(state.invites, state.activeIdx);
    if (!state.invites.length) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      state.lastBannerSig = '';
    } else if (inSig !== state.lastBannerSig || !existing) {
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

    // 2) 발신 상단 대기 배너 (lastRenderSignature 비교)
    var outSig = computeBannerSig(state.outgoingInvites, 0);
    if (!state.outgoingInvites.length) {
      if (existingOut && existingOut.parentNode) existingOut.parentNode.removeChild(existingOut);
      state.lastOutSig = '';
    } else if (outSig !== state.lastOutSig || !existingOut) {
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
            if (act === 'goto') {
              var mmaTab = document.querySelector('[data-tab="mma"], #tab-mma');
              if (mmaTab && typeof mmaTab.click === 'function') mmaTab.click();
              return;
            }
            var inv = state.outgoingInvites[0];
            if (!inv) return;
            var rid = getRoomId(inv);
            var bridge = (typeof window !== 'undefined') ? window.BNBC_MMA_BRIDGE : null;
            var auth = getAuth();
            var doneOut = function () {
              state.dismissedIds[rid] = true;
              state.outgoingInvites = state.outgoingInvites.filter(function (x) { return getRoomId(x) !== rid; });
              state.lastOutSig = '';
              mount();
              showToast('신청을 취소했습니다.', 'warn');
            };
            if (bridge && typeof bridge.respondSparringInviteV174 === 'function' && auth) {
              Promise.resolve(bridge.respondSparringInviteV174(rid, auth.nickname || auth.name || auth.id, auth.pin || '', false))
                .then(doneOut).catch(doneOut);
            } else {
              doneOut();
            }
          };
        });
      }
    }

    // 3) 수신 중앙 모달 팝업 (어느 탭에 있든 표시, [나중에 보기] 시 같은 방 재팝업 차단)
    var modalEligible = getModalEligibleInvites(state.invites);
    var modalSig = computeBannerSig(modalEligible, 0);
    if (!modalEligible.length) {
      if (existingModal && existingModal.parentNode) existingModal.parentNode.removeChild(existingModal);
      state.lastModalSig = '';
    } else if (modalSig !== state.lastModalSig || !existingModal) {
      var modalHtml = renderModalHtml(modalEligible, 0);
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
            if (act === 'later') {
              closeModalLater(mRid);
              return;
            }
            var inv = modalEligible[0];
            respondToInvite(inv, act === 'accept', mEl);
          };
        });
      }
    }
  }

  function pollOnce() {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (state.inFlight) return; // in-flight 가드: 이전 요청 완료 전 중복 fetch 방지
    if (!isBbSparringWindowKst(Date.now())) {
      state.invites = [];
      state.outgoingInvites = [];
      mount();
      return;
    }
    var auth = getAuth();
    var bridge = (typeof window !== 'undefined') ? window.BNBC_MMA_BRIDGE : null;
    if (!auth || !bridge || typeof bridge.listSparringRoomsV174 !== 'function') return;
    state.inFlight = true;
    Promise.resolve(bridge.listSparringRoomsV174(auth.nickname || auth.name || auth.id))
      .then(function (rooms) {
        var myNick = auth.nickname || auth.name;
        var myId = auth.id || auth.memberId;
        detectOutgoingTransitions(rooms, myNick, myId);
        state.invites = filterIncomingInvites(rooms, myNick, myId, state.dismissedIds);
        state.outgoingInvites = filterOutgoingInvites(rooms, myNick, myId, state.dismissedIds);
        state.activeIdx = 0;
        mount();
      })
      .catch(function () {})
      .then(function () {
        state.inFlight = false;
      });
  }

  function notifySent(inv) {
    var oppNick = String((inv && (inv.opponentNick || inv.targetNick || inv.guestNick)) || '상대').trim();
    showToast('⏳ ' + oppNick + '님에게 보낸 신청이 수락 대기 중입니다. (1회 선차감 · 거절/취소/만료 시 자동 환불)', '');
  }

  function init() {
    if (typeof document === 'undefined' || state.pollId) return;
    bindGlobalKeys();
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
    isBbSparringWindowKst: isBbSparringWindowKst,
    formatChallengeMessage: formatChallengeMessage,
    formatOutgoingMessage: formatOutgoingMessage,
    canStartFightFromStatus: canStartFightFromStatus,
    normalizeWeightClass: normalizeWeightClass,
    isSameWeightClassInvite: isSameWeightClassInvite,
    filterIncomingInvites: filterIncomingInvites,
    filterOutgoingInvites: filterOutgoingInvites,
    getModalEligibleInvites: getModalEligibleInvites,
    renderBannerHtml: renderBannerHtml,
    renderOutgoingBannerHtml: renderOutgoingBannerHtml,
    renderModalHtml: renderModalHtml,
    closeModalLater: closeModalLater,
    showToast: showToast,
    notifySent: notifySent,
    detectOutgoingTransitions: detectOutgoingTransitions,
    mount: mount,
    pollOnce: pollOnce,
    _state: state
  };
});
