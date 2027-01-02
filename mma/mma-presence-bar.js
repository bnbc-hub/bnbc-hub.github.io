/*! BNBC MMA PIN User Presence Bar v210
 * No extra SQL or Realtime required — reads existing hubAccounts timestamps & sync status.
 * Strictly NEVER renders, stores, or logs any 4-digit PIN, password, or token.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BNBC_MMA_PRESENCE = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STYLE_ID = 'bnbc-mma-presence-style-v210';
  var ONLINE_MS = 5 * 60 * 1000;      // 5분 내: 온라인 (초록)
  var RECENT_MS = 60 * 60 * 1000;     // 1시간 내: 방금 전 (앰버)
  var DEFAULT_TOTAL_MEMBERS = 10;
  var _expanded = false;
  var _pollTimer = null;
  var _visBound = false;
  var _lastRenderSig = '';

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function normKey(s) {
    return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function parseTsMs(raw) {
    if (!raw) return 0;
    if (typeof raw === 'number' && isFinite(raw) && raw > 0) return raw;
    var parsed = Date.parse(String(raw));
    return (isFinite(parsed) && parsed > 0) ? parsed : 0;
  }

  function classifyPresence(tsMs, nowMs) {
    nowMs = nowMs || Date.now();
    if (!tsMs || tsMs <= 0) {
      return { tier: 'offline', label: '미접속', dotCls: 'is-offline', relText: '미접속' };
    }
    var diff = Math.max(0, nowMs - tsMs);
    var relText = '방금';
    if (diff < 60000) relText = '방금';
    else if (diff < 3600000) relText = Math.floor(diff / 60000) + '분 전';
    else if (diff < 86400000) relText = Math.floor(diff / 3600000) + '시간 전';
    else relText = Math.floor(diff / 86400000) + '일 전';

    if (diff <= ONLINE_MS) return { tier: 'online', label: '온라인', dotCls: 'is-online', relText: relText };
    if (diff <= RECENT_MS) return { tier: 'recent', label: '방금 전', dotCls: 'is-recent', relText: relText };
    return { tier: 'offline', label: '오프라인', dotCls: 'is-offline', relText: relText };
  }

  function buildRosterList(hubAccounts, knownMembers, currentNick, nowMs) {
    nowMs = nowMs || Date.now();
    var map = {};
    var addOrUpdate = function (nick, tsMs, isMe) {
      var clean = String(nick || '').trim();
      if (!clean) return;
      if (/^(ai_sparring_npc|ai_rookie|npc|rival_)/i.test(clean)) return;
      var k = normKey(clean);
      if (!map[k]) {
        map[k] = { nickname: clean, lastTsMs: 0, isMe: false };
      }
      if (tsMs > map[k].lastTsMs) map[k].lastTsMs = tsMs;
      if (isMe) map[k].isMe = true;
    };

    var defaults = Array.isArray(knownMembers) && knownMembers.length
      ? knownMembers
      : ['Pado', '루피', '검은 수염', '은제츠쿠', '격잘알수스타', '격읽녀', '냥냥펀치', 'IRON TURTLE', '눈떵이', '상훈'];
    defaults.forEach(function (n) { addOrUpdate(n, 0, false); });

    if (hubAccounts && typeof hubAccounts === 'object') {
      Object.keys(hubAccounts).forEach(function (uid) {
        var acc = hubAccounts[uid];
        if (!acc || acc.status === 'DORMANT') return;
        var nick = String(acc.nickname || acc.gymName || uid).trim();
        var ts = Math.max(
          parseTsMs(acc.lastActiveAt),
          parseTsMs(acc.lastSyncAt),
          parseTsMs(acc.updatedAt),
          parseTsMs(acc.updated_at)
        );
        addOrUpdate(nick, ts, false);
      });
    }

    if (currentNick) {
      addOrUpdate(currentNick, nowMs, true);
    }

    var list = Object.keys(map).map(function (k) {
      var row = map[k];
      var cls = classifyPresence(row.lastTsMs, nowMs);
      return {
        nickname: row.nickname,
        isMe: row.isMe,
        lastTsMs: row.lastTsMs,
        tier: cls.tier,
        dotCls: cls.dotCls,
        label: cls.label,
        relText: row.isMe ? '접속 중' : cls.relText
      };
    });

    var order = { online: 0, recent: 1, offline: 2 };
    list.sort(function (a, b) {
      if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
      if (order[a.tier] !== order[b.tier]) return order[a.tier] - order[b.tier];
      return (b.lastTsMs - a.lastTsMs) || a.nickname.localeCompare(b.nickname, 'ko');
    });

    var onlineCount = list.filter(function (x) { return x.tier === 'online'; }).length;
    var recentCount = list.filter(function (x) { return x.tier === 'recent'; }).length;
    return {
      list: list,
      total: Math.max(DEFAULT_TOTAL_MEMBERS, list.length),
      onlineCount: onlineCount,
      recentCount: recentCount
    };
  }

  function ensureStyle() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent =
      '#tab-mma-gym .bnbc-pres-bar-v210{margin:8px 0 10px;padding:8px 12px;border-radius:10px;background:rgba(15,23,42,0.92);border:1px solid rgba(148,163,184,0.28);color:#f8fafc;font-size:0.78rem;line-height:1.4;}' +
      '#tab-mma-gym .bnbc-pres-head-v210{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;}' +
      '#tab-mma-gym .bnbc-pres-left-v210,#tab-mma-gym .bnbc-pres-right-v210{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0;}' +
      '#tab-mma-gym .bnbc-pres-dot-v210{display:inline-block;width:8px;height:8px;border-radius:50%;flex-shrink:0;}' +
      '#tab-mma-gym .bnbc-pres-dot-v210.is-online{background:#22c55e;box-shadow:0 0 6px rgba(34,197,94,0.75);}' +
      '#tab-mma-gym .bnbc-pres-dot-v210.is-recent{background:#f59e0b;box-shadow:0 0 5px rgba(245,158,11,0.6);}' +
      '#tab-mma-gym .bnbc-pres-dot-v210.is-offline{background:#64748b;}' +
      '#tab-mma-gym .bnbc-pres-sync-v210{display:inline-block;padding:1px 7px;border-radius:999px;font-size:0.66rem;font-weight:800;}' +
      '#tab-mma-gym .bnbc-pres-sync-v210.ok{background:rgba(16,185,129,0.2);color:#6ee7b7;border:1px solid rgba(16,185,129,0.45);}' +
      '#tab-mma-gym .bnbc-pres-sync-v210.delay{background:rgba(245,158,11,0.2);color:#fde68a;border:1px solid rgba(245,158,11,0.45);}' +
      '#tab-mma-gym .bnbc-pres-sync-v210.off{background:rgba(100,116,139,0.25);color:#cbd5e1;border:1px solid rgba(148,163,184,0.35);}' +
      '#tab-mma-gym .bnbc-pres-btn-v210{padding:2px 8px;border-radius:999px;border:1px solid rgba(148,163,184,0.38);background:rgba(30,41,59,0.85);color:#e2e8f0;font-size:0.7rem;font-weight:700;cursor:pointer;}' +
      '#tab-mma-gym .bnbc-pres-btn-v210:hover{border-color:#38bdf8;color:#7dd3fc;}' +
      '#tab-mma-gym .bnbc-pres-login-v210{padding:2px 8px;border-radius:999px;border:1px solid rgba(56,189,248,0.55);background:rgba(12,74,110,0.65);color:#bae6fd;font-size:0.7rem;font-weight:800;cursor:pointer;}' +
      '#tab-mma-gym .bnbc-pres-grid-v210{margin-top:8px;padding-top:8px;border-top:1px dashed rgba(148,163,184,0.24);display:flex;flex-wrap:wrap;gap:6px;}' +
      '#tab-mma-gym .bnbc-pres-chip-v210{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;background:rgba(30,41,59,0.75);border:1px solid rgba(148,163,184,0.25);font-size:0.72rem;color:#f8fafc;}' +
      '#tab-mma-gym .bnbc-pres-chip-v210 .time{color:#cbd5e1;font-size:0.66rem;}' +
      '#tab-mma-gym .bnbc-pres-ver-v230{display:inline-block;padding:1px 7px;border-radius:999px;font-size:0.66rem;font-weight:900;letter-spacing:0.03em;background:linear-gradient(135deg,#0ea5e9,#6366f1);color:#fff;border:1px solid rgba(186,230,253,0.45);}' +
      '@media (max-width:600px){#tab-mma-gym .bnbc-pres-bar-v210{padding:8px 9px;font-size:0.74rem;}}';
    document.head.appendChild(st);
  }

  function renderHtml(opts) {
    opts = opts || {};
    ensureStyle();
    var nowMs = opts.nowMs || Date.now();
    var currentNick = String(opts.currentNick || '').trim();
    var syncStatus = opts.syncStatus || {};
    var syncState = syncStatus.ok ? 'ok' : (syncStatus.usingFallbackCache ? 'delay' : 'off');
    var syncLabel = syncState === 'ok' ? '서버 연동됨' : (syncState === 'delay' ? '지연' : '오프라인');
    var summary = buildRosterList(opts.hubAccounts || {}, opts.knownMembers || null, currentNick, nowMs);
    var isExp = Boolean(opts.expanded !== undefined ? opts.expanded : _expanded);

    var meHtml = currentNick
      ? '<span class="bnbc-pres-dot-v210 is-online"></span><strong style="color:#f8fafc;">' + escHtml(currentNick) + ' 접속 중</strong><span class="bnbc-pres-sync-v210 ' + syncState + '">' + syncLabel + '</span>'
      : '<span class="bnbc-pres-dot-v210 is-offline"></span><strong style="color:#cbd5e1;">미로그인</strong><button type="button" class="bnbc-pres-login-v210" data-act="openPinLoginV210">빠른 로그인</button><span class="bnbc-pres-sync-v210 ' + syncState + '">' + syncLabel + '</span>';

    var gridHtml = '';
    if (isExp) {
      gridHtml = '<div class="bnbc-pres-grid-v210">' + summary.list.map(function (m) {
        return '<span class="bnbc-pres-chip-v210">' +
          '<span class="bnbc-pres-dot-v210 ' + m.dotCls + '"></span>' +
          '<strong style="color:#f8fafc;">' + escHtml(m.nickname) + '</strong>' +
          '<span class="time">' + escHtml(m.relText) + '</span>' +
        '</span>';
      }).join('') + '</div>';
    }

    return '<div id="bnbc-mma-presence-bar-v210" class="bnbc-pres-bar-v210" data-presence="v210">' +
      '<div class="bnbc-pres-head-v210">' +
        '<div class="bnbc-pres-left-v210">' + meHtml + '</div>' +
        '<div class="bnbc-pres-right-v210">' +
          '<span style="color:#cbd5e1;">온라인 <strong style="color:#6ee7b7;">' + summary.onlineCount + '/' + summary.total + '명</strong>' +
          (summary.recentCount > 0 ? ' · 방금 전 <strong style="color:#fde68a;">' + summary.recentCount + '명</strong>' : '') + '</span>' +
          '<button type="button" class="bnbc-pres-btn-v210" data-act="togglePresenceV210">' + (isExp ? '접속 현황 ▲' : '접속 현황 ▼') + '</button>' + '<span class="bnbc-pres-ver-v230" title="BNBC 통합 빌드 v230">v230</span>' +
        '</div>' +
      '</div>' +
      gridHtml +
    '</div>';
  }

  function toggleExpanded() {
    _expanded = !_expanded;
    return _expanded;
  }

  function isExpanded() {
    return _expanded;
  }

  function startVisibilityAwarePolling(onRefresh, intervalMs) {
    if (_pollTimer || typeof setInterval === 'undefined') return;
    var ms = Math.max(15000, Number(intervalMs) || 30000);
    _pollTimer = setInterval(function () {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (typeof onRefresh === 'function') onRefresh();
    }, ms);
    if (!_visBound && typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      _visBound = true;
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && typeof onRefresh === 'function') onRefresh();
      });
    }
  }

  function shouldRerender(sig) {
    var next = String(sig || '');
    if (next && next === _lastRenderSig) return false;
    _lastRenderSig = next;
    return true;
  }

  return {
    ONLINE_MS: ONLINE_MS,
    shouldRerender: shouldRerender,
    RECENT_MS: RECENT_MS,
    classifyPresence: classifyPresence,
    buildRosterList: buildRosterList,
    renderHtml: renderHtml,
    toggleExpanded: toggleExpanded,
    isExpanded: isExpanded,
    startVisibilityAwarePolling: startVisibilityAwarePolling,
    ensureStyle: ensureStyle
  };
});
