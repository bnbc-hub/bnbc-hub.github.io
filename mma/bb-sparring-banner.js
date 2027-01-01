/**
 * BNBC v207 · BB 스파링 도전 수신 시 첫 페이지 빛나는 경고성 수락 배너
 * - 금·토·일요일(KST) 윈도우 가드 준수
 * - 기존 v174/v189 Supabase RPC (list_bnbc_sparring_rooms / respond_bnbc_sparring_invite) 재사용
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

  var BANNER_ID = 'bnbc-bb-spar-invite-banner-v207';
  var STYLE_ID = 'bnbc-bb-spar-invite-css-v207';
  var state = {
    invites: [],
    outgoingInvites: [],
    activeIdx: 0,
    busy: false,
    pollId: null,
    dismissedIds: {}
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

  // 금(5) · 토(6) · 일(0) KST 체크
  function isBbSparringWindowKst(nowMs) {
    var ms = typeof nowMs === 'number' ? nowMs : Date.now();
    var kstDate = new Date(ms + 9 * 3600 * 1000);
    var dow = kstDate.getUTCDay();
    return dow === 5 || dow === 6 || dow === 0;
  }

  function wcLabelKo(wc) {
    var u = String(wc || '').toUpperCase();
    return (u === 'HEAVY' || u === '중량급') ? '중량급' : '경량급';
  }

  function formatChallengeMessage(inv) {
    if (!inv) return '';
    var chNick = String(inv.challengerNick || inv.challenger_nick || inv.hostNick || '상대 유저');
    var chFighter = String(inv.challengerFighterName || (inv.challengerFighter && inv.challengerFighter.name) || '파이터');
    var wc = wcLabelKo(inv.weightClass || inv.weight_class || 'LIGHT');
    var myFighter = String(inv.targetFighterName || inv.guestFighterName || (inv.guestFighter && inv.guestFighter.name) || '내 파이터');
    return '⚠️ ' + chNick + '님이 ' + chFighter + '(' + wc + ')로 당신의 ' + myFighter + '에게 BB 스파링을 신청했습니다. 수락하시겠습니까?';
  }

  function filterIncomingInvites(rooms, myNick, myId, dismissedMap) {
    var list = Array.isArray(rooms) ? rooms : [];
    var meN = norm(myNick);
    var meI = norm(myId);
    var dis = dismissedMap || {};
    return list.filter(function (r) {
      if (!r) return false;
      var rid = String(r.roomId || r.room_id || r.id || '');
      if (!rid || dis[rid]) return false;
      var st = norm(r.status || 'pending');
      if (st !== 'pending' && st !== 'invited' && st !== 'waiting') return false;
      var chN = norm(r.challengerNick || r.challenger_nick || r.hostNick || '');
      var chI = norm(r.challengerId || r.challenger_id || r.hostId || '');
      if ((meN && chN === meN) || (meI && chI === meI)) return false;
      var tgN = norm(r.targetNick || r.target_nick || r.guestNick || r.guest_nick || '');
      var tgI = norm(r.targetId || r.target_id || r.guestId || r.guest_id || '');
      if (!tgN && !tgI) return false;
      return (meN && tgN === meN) || (meI && tgI === meI);
    });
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
        'animation:bnbcSparGlowV206 1.8s ease-in-out infinite;border:1px solid #fbbf24;}' +
      '.bnbc-spar-msg-v207{font-size:0.86rem;font-weight:800;line-height:1.4;flex:1;min-width:220px;}' +
      '.bnbc-spar-cnt-v207{display:inline-block;margin-right:6px;padding:2px 7px;border-radius:999px;background:#f59e0b;color:#111827;font-size:0.7rem;font-weight:900;}' +
      '.bnbc-spar-btns-v207{display:flex;align-items:center;gap:8px;}' +
      '.bnbc-spar-btn-v207{border:none;border-radius:10px;padding:7px 14px;font-size:0.8rem;font-weight:900;cursor:pointer;}' +
      '.bnbc-spar-btn-v207.yes{background:#22c55e;color:#052e16;}' +
      '.bnbc-spar-btn-v207.no{background:#ef4444;color:#fff;}' +
      '.bnbc-spar-banner-out-v209{margin:8px 0 12px;padding:11px 14px;border-radius:12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;background:linear-gradient(135deg,rgba(8,47,73,0.92),rgba(15,23,42,0.92));border:1px solid rgba(56,189,248,0.55);color:#e0f2fe;font-size:0.86rem;line-height:1.4;}' +
      '.bnbc-spar-btn-v209-cancel{border:1px solid rgba(251,191,36,0.5);background:rgba(120,53,15,0.45);color:#fde68a;border-radius:8px;padding:6px 11px;font-weight:800;font-size:0.8rem;cursor:pointer;}' +
      '.bnbc-spar-btn-v209-go{border:1px solid rgba(56,189,248,0.55);background:rgba(12,74,110,0.65);color:#bae6fd;border-radius:8px;padding:6px 11px;font-weight:800;font-size:0.8rem;cursor:pointer;}' +
      '.bnbc-spar-btn-v207:disabled{opacity:0.55;cursor:not-allowed;}';
    document.head.appendChild(st);
  }

  function renderBannerHtml(invites, idx) {
    if (!Array.isArray(invites) || !invites.length) return '';
    var i = Math.min(Math.max(0, Number(idx) || 0), invites.length - 1);
    var inv = invites[i];
    var rid = String(inv.roomId || inv.room_id || inv.id || '');
    var cntHtml = invites.length > 1 ? '<span class="bnbc-spar-cnt-v207">' + (i + 1) + ' / ' + invites.length + '건</span>' : '';
    var rawTaunt = inv.taunt || inv.tauntText || (inv.payloadJson && inv.payloadJson.taunt) || (inv.challengerFighter && inv.challengerFighter.taunt) || '';
    var flairMod = (typeof window !== 'undefined' && window.BNBC_MMA_FLAIR) ? window.BNBC_MMA_FLAIR : null;
    var cleanTaunt = flairMod ? flairMod.sanitizeTauntText(rawTaunt) : String(rawTaunt || '').replace(/<[^>]*>/g, '').trim().slice(0, 30);
    var tauntHtml = cleanTaunt ? '<div style="margin-top:3px;font-size:0.78rem;color:#fde68a;font-weight:700;">💬 &quot;' + escHtml(cleanTaunt) + '&quot;</div>' : '';
    return '<div id="' + BANNER_ID + '" class="bnbc-spar-banner-v207" data-room-id="' + escHtml(rid) + '">' +
      '<div class="bnbc-spar-msg-v207">' + cntHtml + escHtml(formatChallengeMessage(inv)) + tauntHtml + '</div>' +
      '<div class="bnbc-spar-btns-v207">' +
        '<button type="button" class="bnbc-spar-btn-v207 yes" data-spar-act="accept">예</button>' +
        '<button type="button" class="bnbc-spar-btn-v207 no" data-spar-act="decline">아니오</button>' +
      '</div>' +
    '</div>';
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
    var of = inv.opponentFighter || inv.opponent_fighter || (inv.payloadJson && inv.payloadJson.opponentFighter) || {};
    var wcA = normalizeWeightClass(cf.weightClass || cf.wc || inv.challengerWeightClass || inv.weightClass || inv.weight_class);
    var wcB = normalizeWeightClass(of.weightClass || of.wc || inv.opponentWeightClass || inv.weightClass || inv.weight_class);
    if (!wcA || !wcB) return true; // 레거시 단일 체급 필드는 허용
    return wcA === wcB;
  }

  function filterOutgoingInvites(rooms, myNick, myId, dismissed) {
    if (!Array.isArray(rooms)) return [];
    var nMy = norm(myNick);
    var nId = norm(myId);
    dismissed = dismissed || {};
    return rooms.filter(function (r) {
      if (!r) return false;
      var rid = String(r.roomId || r.room_id || r.id || '');
      if (rid && dismissed[rid]) return false;
      var st = String(r.status || 'pending').toLowerCase();
      if (st !== 'pending' && st !== 'waiting' && st !== 'open' && st !== 'invited') return false;
      var chNick = norm(r.challengerNick || r.challenger_nick || r.hostNick || '');
      var chId = norm(r.challengerId || r.challenger_id || r.hostId || '');
      return (nMy && chNick === nMy) || (nId && chId === nId);
    });
  }

  function formatOutgoingMessage(inv) {
    var oppNick = String(inv.opponentNick || inv.opponent_nick || inv.guestNick || '상대').trim();
    var of = inv.opponentFighter || inv.opponent_fighter || (inv.payloadJson && inv.payloadJson.opponentFighter) || {};
    var oppFighter = String(of.name || inv.opponentFighterName || '파이터').trim();
    var wcNorm = normalizeWeightClass(of.weightClass || of.wc || inv.opponentWeightClass || inv.weightClass || inv.weight_class);
    var wcLabel = wcNorm === 'HEAVY' ? '중량급' : (wcNorm === 'LIGHT' ? '경량급' : '체급 미지정');
    return '⏳ ' + oppNick + '님의 ' + oppFighter + '(' + wcLabel + ')에게 보낸 BB 스파링 신청이 수락 대기 중입니다.';
  }

  function renderOutgoingBannerHtml(outgoing, activeIdx) {
    if (!Array.isArray(outgoing) || !outgoing.length) return '';
    var idx = Math.max(0, Math.min(activeIdx || 0, outgoing.length - 1));
    var inv = outgoing[idx];
    var flairMod = (typeof window !== 'undefined') ? window.BNBC_MMA_FLAIR : null;
    var rawTaunt = inv.taunt || inv.tauntText || (inv.payloadJson && inv.payloadJson.taunt) || (inv.challengerFighter && inv.challengerFighter.taunt) || '';
    var cleanTaunt = flairMod ? flairMod.sanitizeTauntText(rawTaunt) : String(rawTaunt || '').replace(/<[^>]*>/g, '').trim().slice(0, 30);
    var tauntHtml = cleanTaunt ? '<div style="margin-top:3px;font-size:0.78rem;color:#fde68a;font-weight:700;">💬 &quot;' + escHtml(cleanTaunt) + '&quot;</div>' : '';
    var cntHtml = outgoing.length > 1 ? '<span style="margin-right:6px;background:rgba(56,189,248,0.22);border:1px solid rgba(56,189,248,0.5);padding:1px 6px;border-radius:999px;font-size:0.72rem;font-weight:800;">대기 ' + outgoing.length + '건</span>' : '';
    return '<div id="bnbc-bb-sparring-out-banner-v209" class="bnbc-spar-banner-out-v209" role="status" aria-live="polite">' +
      '<div class="bnbc-spar-msg-out-v209">' + cntHtml + escHtml(formatOutgoingMessage(inv)) + tauntHtml + '</div>' +
      '<div class="bnbc-spar-actions-v207">' +
        '<button type="button" class="bnbc-spar-btn-v209-cancel" data-spar-out-act="cancel">신청 취소</button>' +
        '<button type="button" class="bnbc-spar-btn-v209-go" data-spar-out-act="goto">스파링 탭 이동</button>' +
      '</div>' +
    '</div>';
  }

  function getAuth() {
    var live = (typeof window !== 'undefined') ? window.BNBC_SUPABASE_LIVE : null;
    if (!live || typeof live.getAuthenticatedMember !== 'function') return null;
    try { return live.getAuthenticatedMember(); } catch (e) { return null; }
  }

  function mount() {
    if (typeof document === 'undefined') return;
    var existing = document.getElementById(BANNER_ID);
    var existingOut = document.getElementById('bnbc-bb-sparring-out-banner-v209');
    var inWindow = isBbSparringWindowKst(Date.now());
    if (!inWindow || (!state.invites.length && !state.outgoingInvites.length)) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      if (existingOut && existingOut.parentNode) existingOut.parentNode.removeChild(existingOut);
      return;
    }
    if (!state.invites.length && existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
      existing = null;
    }
    if (!state.outgoingInvites.length && existingOut && existingOut.parentNode) {
      existingOut.parentNode.removeChild(existingOut);
      existingOut = null;
    }
    ensureStyle();
    var html = renderBannerHtml(state.invites, state.activeIdx);
    if (existing) {
      existing.outerHTML = html;
    } else {
      var hero = document.getElementById('v73-hero-carousel');
      var host = (hero && hero.parentNode) || document.querySelector('.wrap') || document.body;
      var temp = document.createElement('div');
      temp.innerHTML = html;
      if (hero && hero.parentNode) hero.parentNode.insertBefore(temp.firstChild, hero);
      else host.insertBefore(temp.firstChild, host.firstChild);
    }
    var el = document.getElementById(BANNER_ID);
    if (!el) return;
    el.querySelectorAll('[data-spar-act]').forEach(function (btn) {
      btn.onclick = function () {
        if (state.busy) return;
        var act = btn.getAttribute('data-spar-act');
        var inv = state.invites[state.activeIdx];
        if (!inv) return;
        var rid = String(inv.roomId || inv.room_id || inv.id || '');
        if (act === 'accept' && !isSameWeightClassInvite(inv)) {
          var warnMsg = 'BB 스파링은 같은 체급끼리만 대결할 수 있습니다.';
          var msgEl = el.querySelector('.bnbc-spar-msg-v207');
          if (msgEl) msgEl.innerHTML += '<div style="margin-top:4px;color:#fda4af;font-weight:800;">⚠️ ' + warnMsg + '</div>';
          if (typeof window !== 'undefined' && typeof window.alert === 'function') window.alert(warnMsg);
          return;
        }
        var bridge = window.BNBC_MMA_BRIDGE;
        var auth = getAuth();
        state.busy = true;
        btn.disabled = true;
        var done = function () {
          state.busy = false;
          state.dismissedIds[rid] = true;
          state.invites = state.invites.filter(function (x) {
            return String(x.roomId || x.room_id || x.id || '') !== rid;
          });
          state.activeIdx = 0;
          mount();
          if (act === 'accept') {
            var mmaTab = document.querySelector('[data-tab="mma"], #tab-mma');
            if (mmaTab && typeof mmaTab.click === 'function') mmaTab.click();
          }
        };
        if (bridge && typeof bridge.respondSparringInviteV174 === 'function' && auth) {
          Promise.resolve(bridge.respondSparringInviteV174(rid, auth.nickname || auth.name || auth.id, auth.pin || '', act === 'accept'))
            .then(done)
            .catch(done);
        } else {
          done();
        }
      };
    });
    // v209: 발신자 대기 배너 (수신 배너 바로 아래 또는 단독 표시)
    if (state.outgoingInvites.length) {
      var outHtml = renderOutgoingBannerHtml(state.outgoingInvites, 0);
      var outElOld = document.getElementById('bnbc-bb-sparring-out-banner-v209');
      if (outElOld) {
        outElOld.outerHTML = outHtml;
      } else {
        var inEl = document.getElementById(BANNER_ID);
        var hero2 = document.getElementById('v73-hero-carousel');
        var host2 = (inEl && inEl.parentNode) || (hero2 && hero2.parentNode) || document.querySelector('.wrap') || document.body;
        var tmp2 = document.createElement('div');
        tmp2.innerHTML = outHtml;
        if (inEl && inEl.nextSibling) host2.insertBefore(tmp2.firstChild, inEl.nextSibling);
        else if (inEl) host2.appendChild(tmp2.firstChild);
        else if (hero2 && hero2.parentNode) hero2.parentNode.insertBefore(tmp2.firstChild, hero2);
        else host2.insertBefore(tmp2.firstChild, host2.firstChild);
      }
      var outEl = document.getElementById('bnbc-bb-sparring-out-banner-v209');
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
            var rid = String(inv.roomId || inv.room_id || inv.id || '');
            var bridge = window.BNBC_MMA_BRIDGE;
            var auth = getAuth();
            var doneOut = function () {
              state.dismissedIds[rid] = true;
              state.outgoingInvites = state.outgoingInvites.filter(function (x) {
                return String(x.roomId || x.room_id || x.id || '') !== rid;
              });
              mount();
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
  }

  function pollOnce() {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!isBbSparringWindowKst(Date.now())) {
      state.invites = [];
      mount();
      return;
    }
    var auth = getAuth();
    var bridge = (typeof window !== 'undefined') ? window.BNBC_MMA_BRIDGE : null;
    if (!auth || !bridge || typeof bridge.listSparringRoomsV174 !== 'function') return;
    Promise.resolve(bridge.listSparringRoomsV174(auth.nickname || auth.name || auth.id))
      .then(function (rooms) {
        state.invites = filterIncomingInvites(rooms, auth.nickname || auth.name, auth.id || auth.memberId, state.dismissedIds);
        state.outgoingInvites = filterOutgoingInvites(rooms, auth.nickname || auth.name, auth.id || auth.memberId, state.dismissedIds);
        state.activeIdx = 0;
        mount();
      })
      .catch(function () {});
  }

  function init() {
    if (typeof document === 'undefined' || state.pollId) return;
    pollOnce();
    state.pollId = setInterval(pollOnce, 6000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) pollOnce();
    });
  }

  if (typeof window !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  return {
    isBbSparringWindowKst: isBbSparringWindowKst,
    formatChallengeMessage: formatChallengeMessage,
    canStartFightFromStatus: function (st) { var s = String(st || '').trim().toLowerCase(); return s === 'accepted' || s === 'active' || s === 'live'; },
    pollOnce: pollOnce,
    normalizeWeightClass: normalizeWeightClass,
    isSameWeightClassInvite: isSameWeightClassInvite,
    filterIncomingInvites: filterIncomingInvites,
    filterOutgoingInvites: filterOutgoingInvites,
    formatOutgoingMessage: formatOutgoingMessage,
    renderOutgoingBannerHtml: renderOutgoingBannerHtml,
    renderBannerHtml: renderBannerHtml,
    pollOnce: pollOnce
  };
});
