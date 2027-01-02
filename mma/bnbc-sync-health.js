/* ============================================================================
 * BNBC v218 · 실시간 연동·자동화 상태 새로고침 헬퍼 (`✓ 픽 제출 · 규칙` 탭)
 * 4개 상태 칩:
 *   1) Supabase DB (v218 RPC: get_bnbc_automation_health)
 *   2) UFC 대진 자동화 (./data/events.json)
 *   3) 뉴스 배너 자동화 (./data/news.json)
 *   4) 결과 수집 자동화 (./data/trial_results.json)
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BNBC_SYNC_HEALTH = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STALE_MS = 24 * 60 * 60 * 1000;
  var _lastReport = null;
  var _inFlight = false;

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtShortTime(iso) {
    if (!iso) return '시각 미상';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '시각 미상';
    var kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
    var mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
    var dd = String(kst.getUTCDate()).padStart(2, '0');
    var hh = String(kst.getUTCHours()).padStart(2, '0');
    var mi = String(kst.getUTCMinutes()).padStart(2, '0');
    return mm + '/' + dd + ' ' + hh + ':' + mi + ' KST';
  }

  function evaluateRpcHealth(rpcResult, legacyOk) {
    if (rpcResult && rpcResult.ok && rpcResult.sql_version === 'v218') {
      var rev = Number(rpcResult.override_revision || 0);
      var lockTxt = rpcResult.override_locked ? '🔒 잠금' : '잠금 해제';
      return {
        key: 'supabase',
        title: 'Supabase DB',
        level: 'ok',
        icon: '🟢',
        text: '정상 (v218 · rev ' + rev + ' · ' + lockTxt + ')',
        detail: rpcResult
      };
    }
    if (legacyOk) {
      return {
        key: 'supabase',
        title: 'Supabase DB',
        level: 'warn',
        icon: '🟡',
        text: 'v197 구버전 (v218 SQL 권장)',
        detail: null
      };
    }
    return {
      key: 'supabase',
      title: 'Supabase DB',
      level: 'error',
      icon: '🔴',
      text: '미연결 · SQL 미실행',
      detail: (rpcResult && rpcResult.error) || null
    };
  }

  function evaluateJsonFeedHealth(feedKey, title, data, ok, nowMs) {
    var refNow = typeof nowMs === 'number' ? nowMs : Date.now();
    if (!ok || !data || typeof data !== 'object') {
      return {
        key: feedKey,
        title: title,
        level: 'error',
        icon: '🔴',
        text: '미응답',
        itemCount: 0,
        updatedAt: ''
      };
    }

    var updatedAt = data.updated_at || data.updatedAt || data.generated_at || data.checked_at || '';
    var ts = updatedAt ? Date.parse(updatedAt) : NaN;
    var isStale = isNaN(ts) ? false : (refNow - ts > STALE_MS);

    if (feedKey === 'events') {
      var evList = Array.isArray(data.events) ? data.events : (Array.isArray(data.items) ? data.items : (Array.isArray(data.bouts) ? data.bouts : []));
      var evCount = evList.length;
      if (isStale) {
        return { key: feedKey, title: title, level: 'warn', icon: '🟡', text: '지연 (>24h · ' + evCount + '건)', itemCount: evCount, updatedAt: updatedAt };
      }
      return { key: feedKey, title: title, level: 'ok', icon: '🟢', text: '정상 (' + evCount + '건 · ' + fmtShortTime(updatedAt) + ')', itemCount: evCount, updatedAt: updatedAt };
    }

    if (feedKey === 'news') {
      var nList = Array.isArray(data.items) ? data.items : [];
      var nCount = nList.length;
      if (isStale) {
        return { key: feedKey, title: title, level: 'warn', icon: '🟡', text: '지연 (>24h · ' + nCount + '건)', itemCount: nCount, updatedAt: updatedAt };
      }
      return { key: feedKey, title: title, level: 'ok', icon: '🟢', text: '정상 (' + nCount + '건 · ' + fmtShortTime(updatedAt) + ')', itemCount: nCount, updatedAt: updatedAt };
    }

    // trial_results.json
    var resMap = (data.results && typeof data.results === 'object') ? data.results : null;
    var resArr = Array.isArray(data.items) ? data.items : (resMap ? Object.values(resMap) : []);
    var confirmed = 0;
    var locked = 0;
    for (var i = 0; i < resArr.length; i++) {
      var it = resArr[i];
      if (!it || typeof it !== 'object') continue;
      if (it.confirmed || it.status === 'confirmed' || it.winner) confirmed += 1;
      if (it.locked || it.is_locked) locked += 1;
    }
    if (resArr.length === 0) {
      return { key: feedKey, title: title, level: 'warn', icon: '🟡', text: '미확인 (0건)', itemCount: 0, confirmed: 0, locked: 0, updatedAt: updatedAt };
    }
    return { key: feedKey, title: title, level: isStale ? 'warn' : 'ok', icon: isStale ? '🟡' : '🟢', text: (isStale ? '지연 (>24h · ' : '정상 (') + '확정 ' + confirmed + '건 · 잠금 ' + locked + '건)', itemCount: resArr.length, confirmed: confirmed, locked: locked, updatedAt: updatedAt };
  }

  async function fetchJsonSafe(url, fetchImpl) {
    try {
      var res = await fetchImpl(url + '?t=' + Date.now(), { cache: 'no-store' });
      if (!res || !res.ok) return { ok: false, data: null };
      var data = await res.json();
      return { ok: true, data: data };
    } catch (_e) {
      return { ok: false, data: null };
    }
  }

  async function checkSupabaseRpc(supabaseClient) {
    var client = supabaseClient;
    if (!client && typeof window !== 'undefined') {
      if (window.BNBC_SUPABASE_LIVE && typeof window.BNBC_SUPABASE_LIVE.getClient === 'function') {
        try { client = window.BNBC_SUPABASE_LIVE.getClient(); } catch (_e) {}
      }
      if (!client && window.__BNBC_SUPABASE_CLIENT) {
        client = window.__BNBC_SUPABASE_CLIENT;
      }
    }
    if (!client || typeof client.rpc !== 'function') {
      return evaluateRpcHealth(null, false);
    }
    try {
      var res = await client.rpc('get_bnbc_automation_health', { p_event_key: 'current' });
      if (res && !res.error && res.data && res.data.ok) {
        return evaluateRpcHealth(res.data, false);
      }
      // Fallback probe for v197 RPC
      var leg = await client.rpc('get_bnbc_event_card_override', { p_event_id: 'default-2027-event' });
      if (leg && !leg.error && leg.data && leg.data.ok) {
        return evaluateRpcHealth(null, true);
      }
      return evaluateRpcHealth({ error: (res && res.error && res.error.message) || 'rpc_error' }, false);
    } catch (_err) {
      return evaluateRpcHealth({ error: String(_err && _err.message || _err) }, false);
    }
  }

  async function checkAll(opts) {
    var o = opts || {};
    var fetchImpl = o.fetchImpl || (typeof fetch === 'function' ? fetch : null);
    var nowMs = typeof o.nowMs === 'number' ? o.nowMs : Date.now();
    if (_inFlight && !o.force) return _lastReport;
    _inFlight = true;
    try {
      var supaPromise = checkSupabaseRpc(o.supabaseClient);
      var evPromise = fetchImpl ? fetchJsonSafe('./data/events.json', fetchImpl) : Promise.resolve({ ok: false, data: null });
      var newsPromise = fetchImpl ? fetchJsonSafe('./data/news.json', fetchImpl) : Promise.resolve({ ok: false, data: null });
      var trPromise = fetchImpl ? fetchJsonSafe('./data/trial_results.json', fetchImpl) : Promise.resolve({ ok: false, data: null });

      var results = await Promise.all([supaPromise, evPromise, newsPromise, trPromise]);
      var report = {
        version: 'v218',
        checkedAt: new Date(nowMs).toISOString(),
        chips: [
          results[0],
          evaluateJsonFeedHealth('events', 'UFC 대진 자동화', results[1].data, results[1].ok, nowMs),
          evaluateJsonFeedHealth('news', '뉴스 배너 자동화', results[2].data, results[2].ok, nowMs),
          evaluateJsonFeedHealth('trial_results', '결과 수집 자동화', results[3].data, results[3].ok, nowMs)
        ]
      };
      _lastReport = report;
      if (typeof window !== 'undefined') {
        window.__BNBC_AUTOMATION_HEALTH = report;
      }
      renderPanel();
      return report;
    } finally {
      _inFlight = false;
    }
  }

  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById('bnbc-sync-health-style-v218')) return;
    var st = document.createElement('style');
    st.id = 'bnbc-sync-health-style-v218';
    st.textContent = [
      '.bnbc-sh-wrap{margin:10px 0 12px;padding:10px 12px;border-radius:12px;background:#f8fafc;border:1px solid #cbd5e1;display:flex;flex-direction:column;gap:8px;}',
      '.bnbc-sh-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
      '.bnbc-sh-title{font-size:12px;font-weight:800;color:#0f172a;display:inline-flex;align-items:center;gap:6px;}',
      '.bnbc-sh-btn{padding:5px 10px;border-radius:8px;border:1px solid #2563eb;background:#eff6ff;color:#1d4ed8;font-size:11.5px;font-weight:800;cursor:pointer;white-space:nowrap;}',
      '.bnbc-sh-btn:hover{background:#dbeafe;}',
      '.bnbc-sh-btn:disabled{opacity:0.6;cursor:wait;}',
      '.bnbc-sh-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:6px;}',
      '.bnbc-sh-chip{padding:6px 10px;border-radius:9px;font-size:11.5px;line-height:1.35;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;display:flex;flex-direction:column;gap:2px;}',
      '.bnbc-sh-chip .k{font-size:10.5px;font-weight:700;color:#475569;}',
      '.bnbc-sh-chip .v{font-weight:800;word-break:keep-all;}',
      '.bnbc-sh-chip.ok{border-color:#86efac;background:#f0fdf4;color:#14532d;}',
      '.bnbc-sh-chip.warn{border-color:#fcd34d;background:#fffbeb;color:#78350f;}',
      '.bnbc-sh-chip.error{border-color:#fca5a5;background:#fef2f2;color:#7f1d1d;}',
      'html[data-theme="dark"] .bnbc-sh-wrap{background:#0f172a;border-color:#334155;}',
      'html[data-theme="dark"] .bnbc-sh-title{color:#f1f5f9;}',
      'html[data-theme="dark"] .bnbc-sh-btn{background:#1e3a8a;color:#dbeafe;border-color:#3b82f6;}',
      'html[data-theme="dark"] .bnbc-sh-btn:hover{background:#1d4ed8;}',
      'html[data-theme="dark"] .bnbc-sh-chip{background:#1e293b;border-color:#475569;color:#f1f5f9;}',
      'html[data-theme="dark"] .bnbc-sh-chip .k{color:#cbd5e1;}',
      'html[data-theme="dark"] .bnbc-sh-chip.ok{background:rgba(20,83,45,0.45);border-color:#22c55e;color:#dcfce7;}',
      'html[data-theme="dark"] .bnbc-sh-chip.warn{background:rgba(120,53,15,0.45);border-color:#f59e0b;color:#fef3c7;}',
      'html[data-theme="dark"] .bnbc-sh-chip.error{background:rgba(127,29,29,0.48);border-color:#ef4444;color:#fee2e2;}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function renderPanel() {
    if (typeof document === 'undefined') return;
    var mount = document.getElementById('bnbc-sync-health-mount');
    if (!mount) return;
    injectStyles();
    var chips = (_lastReport && _lastReport.chips) || [
      { key: 'supabase', title: 'Supabase DB', level: 'warn', icon: '🟡', text: '확인 대기 중' },
      { key: 'events', title: 'UFC 대진 자동화', level: 'warn', icon: '🟡', text: '확인 대기 중' },
      { key: 'news', title: '뉴스 배너 자동화', level: 'warn', icon: '🟡', text: '확인 대기 중' },
      { key: 'trial_results', title: '결과 수집 자동화', level: 'warn', icon: '🟡', text: '확인 대기 중' }
    ];
    var checkedLabel = _lastReport ? fmtShortTime(_lastReport.checkedAt) : '미확인';
    var html = '<div class="bnbc-sh-wrap" role="region" aria-label="실시간 연동 및 자동화 상태">'
      + '<div class="bnbc-sh-head">'
      + '<div class="bnbc-sh-title">실시간 연동·자동화 상태 <span style="font-weight:600;opacity:0.72;">(v218 · ' + escHtml(checkedLabel) + ')</span></div>'
      + '<button type="button" class="bnbc-sh-btn" id="bnbc-sync-health-refresh-btn"' + (_inFlight ? ' disabled' : '') + '>'
      + (_inFlight ? '확인 중…' : '🔄 연동·자동화 상태 확인')
      + '</button></div>'
      + '<div class="bnbc-sh-grid">'
      + chips.map(function (c) {
        return '<div class="bnbc-sh-chip ' + escHtml(c.level) + '" data-sh-key="' + escHtml(c.key) + '">'
          + '<span class="k">' + escHtml(c.title) + '</span>'
          + '<span class="v">' + escHtml(c.icon + ' ' + c.text) + '</span>'
          + '</div>';
      }).join('')
      + '</div></div>';
    mount.innerHTML = html;
    var btn = document.getElementById('bnbc-sync-health-refresh-btn');
    if (btn) {
      btn.addEventListener('click', function () {
        checkAll({ force: true });
      });
    }
  }

  function mount() {
    if (typeof document === 'undefined') return;
    renderPanel();
    if (!_lastReport) {
      checkAll({ force: true });
    }
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', mount);
    } else {
      setTimeout(mount, 0);
    }
  }

  return {
    checkAll: checkAll,
    renderPanel: renderPanel,
    mount: mount,
    getLastReport: function () { return _lastReport; },
    evaluateRpcHealth: evaluateRpcHealth,
    evaluateJsonFeedHealth: evaluateJsonFeedHealth
  };
});
