/* ============================================================================
 * BNBC v228 · 실시간 연동·자동화 상태 새로고침 헬퍼 (`✓ 픽 제출 · 규칙` 탭)
 * 핵심 수정 (v228):
 *   1) PostgREST 직결 호출: window.BNBC_SUPABASE_LIVE.{url, key, getHeaders} 직접 지원
 *      (배열/객체 응답 모두 파싱, PGRST202 / HTTP 상태 / 네트워크 오류 투명 표시)
 *   2) 버튼 '확인 중…' 영구 정지 수정: finally { _inFlight = false; renderPanel(); } + 6초 타임아웃
 *   3) data/trial_results.json 스키마 호환: data.events[].bouts 평탄화 파싱 지원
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
  var FETCH_TIMEOUT_MS = 6000;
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

  function unwrapRpcData(raw) {
    if (Array.isArray(raw)) return raw.length > 0 ? raw[0] : null;
    return raw;
  }

  function evaluateRpcHealth(rpcResult, legacyOk, errorReason) {
    var payload = unwrapRpcData(rpcResult);
    if (payload && payload.ok && payload.sql_version === 'v218') {
      var rev = Number(payload.override_revision || 0);
      var lockTxt = payload.override_locked ? '🔒 잠금' : '잠금 해제';
      return {
        key: 'supabase',
        title: 'Supabase DB',
        level: 'ok',
        icon: '🟢',
        text: '정상 (v218 · rev ' + rev + ' · ' + lockTxt + ')',
        detail: payload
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
    var reason = errorReason || (payload && payload.error) || '연결 확인 실패';
    return {
      key: 'supabase',
      title: 'Supabase DB',
      level: 'error',
      icon: '🔴',
      text: reason,
      detail: reason
    };
  }

  function extractTrialBouts(data) {
    if (Array.isArray(data.events)) {
      var flat = [];
      for (var i = 0; i < data.events.length; i++) {
        var ev = data.events[i];
        if (ev && Array.isArray(ev.bouts)) {
          for (var j = 0; j < ev.bouts.length; j++) flat.push(ev.bouts[j]);
        }
      }
      if (flat.length > 0) return flat;
    }
    if (Array.isArray(data.items)) return data.items;
    if (data.results && typeof data.results === 'object') return Object.values(data.results);
    return [];
  }

  function evaluateJsonFeedHealth(feedKey, title, data, ok, nowMs, errorText) {
    var refNow = typeof nowMs === 'number' ? nowMs : Date.now();
    if (!ok || !data || typeof data !== 'object') {
      return {
        key: feedKey,
        title: title,
        level: 'error',
        icon: '🔴',
        text: errorText || '미응답',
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

    // trial_results.json (supports events[].bouts, items[], results{})
    var resArr = extractTrialBouts(data);
    var confirmed = 0;
    var locked = 0;
    for (var i = 0; i < resArr.length; i++) {
      var it = resArr[i];
      if (!it || typeof it !== 'object') continue;
      if (it.confirmed || it.verified || it.status === 'confirmed' || it.status === 'final' || it.winner) confirmed += 1;
      if (it.locked || it.is_locked) locked += 1;
    }
    if (resArr.length === 0) {
      return { key: feedKey, title: title, level: 'warn', icon: '🟡', text: '미확인 (0건)', itemCount: 0, confirmed: 0, locked: 0, updatedAt: updatedAt };
    }
    return {
      key: feedKey,
      title: title,
      level: isStale ? 'warn' : 'ok',
      icon: isStale ? '🟡' : '🟢',
      text: (isStale ? '지연 (>24h · ' : '정상 (') + '확정 ' + confirmed + '건 · 잠금 ' + locked + '건)',
      itemCount: resArr.length,
      confirmed: confirmed,
      locked: locked,
      updatedAt: updatedAt
    };
  }

  function fetchWithTimeout(fetchImpl, url, options, timeoutMs) {
    var ms = typeof timeoutMs === 'number' ? timeoutMs : FETCH_TIMEOUT_MS;
    if (typeof AbortController === 'function') {
      var ac = new AbortController();
      var timer = setTimeout(function () {
        try { ac.abort(); } catch (_e) {}
      }, ms);
      var opts = Object.assign({}, options || {}, { signal: ac.signal });
      return Promise.resolve()
        .then(function () { return fetchImpl(url, opts); })
        .finally(function () { clearTimeout(timer); });
    }
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (!done) { done = true; reject(new Error('timeout')); }
      }, ms);
      Promise.resolve()
        .then(function () { return fetchImpl(url, options || {}); })
        .then(function (v) { if (!done) { done = true; clearTimeout(timer); resolve(v); } })
        .catch(function (err) { if (!done) { done = true; clearTimeout(timer); reject(err); } });
    });
  }

  async function fetchJsonSafe(url, fetchImpl, timeoutMs) {
    try {
      var res = await fetchWithTimeout(fetchImpl, url + '?t=' + Date.now(), { cache: 'no-store' }, timeoutMs);
      if (!res || !res.ok) return { ok: false, data: null, error: res ? ('HTTP ' + res.status) : '미응답' };
      var data = await res.json();
      return { ok: true, data: data, error: null };
    } catch (e) {
      var msg = (e && (e.name === 'AbortError' || e.message === 'timeout')) ? '시간 초과(6s)' : '네트워크 오류';
      return { ok: false, data: null, error: msg };
    }
  }

  function resolveSupabaseConfig(explicitClient) {
    var live = (typeof window !== 'undefined') ? window.BNBC_SUPABASE_LIVE : null;
    if (explicitClient && typeof explicitClient.rpc === 'function') {
      return { mode: 'sdk', client: explicitClient };
    }
    if (live && typeof live.getClient === 'function') {
      try {
        var sdk = null; /* routed via BNBC_CORE.rpc */
        if (sdk && typeof sdk.rpc === 'function') return { mode: 'sdk', client: sdk };
      } catch (_e) {}
    }
    if (typeof window !== 'undefined' && window.__BNBC_SUPABASE_CLIENT && typeof window.__BNBC_SUPABASE_CLIENT.rpc === 'function') {
      return { mode: 'sdk', client: window.__BNBC_SUPABASE_CLIENT };
    }
    // v228: Direct PostgREST via window.BNBC_SUPABASE_LIVE.{url, key, getHeaders}
    var url = (live && live.url) || (typeof window !== 'undefined' && window.SUPABASE_URL) || '';
    var key = (live && live.key) || (typeof window !== 'undefined' && window.SUPABASE_KEY) || '';
    if (url && key) {
      var headers;
      if (live && typeof live.getHeaders === 'function') {
        try { headers = live.getHeaders(); } catch (_e) {}
      }
      if (!headers || typeof headers !== 'object') {
        headers = {
          'Content-Type': 'application/json',
          'apikey': key,
          'Authorization': 'Bearer ' + key
        };
      }
      return {
        mode: 'rest',
        url: String(url).replace(/\/+$/, ''),
        headers: headers,
        eventId: (live && live.eventId) || 'default-2027-event'
      };
    }
    return { mode: 'none' };
  }

  async function callPostgrestRpc(fetchImpl, cfg, rpcName, argsObj, timeoutMs) {
    var endpoint = cfg.url + '/rest/v1/rpc/' + rpcName;
    var res = await fetchWithTimeout(fetchImpl, endpoint, {
      method: 'POST',
      headers: cfg.headers,
      body: JSON.stringify(argsObj || {}),
      cache: 'no-store'
    }, timeoutMs);
    var text = '';
    try { text = await res.text(); } catch (_e) {}
    var json = null;
    try { json = text ? JSON.parse(text) : null; } catch (_e) {}
    if (!res.ok) {
      var code = (json && (json.code || json.error_code)) || '';
      var msg = (json && (json.message || json.hint || json.error)) || '';
      if (code === 'PGRST202') {
        return { ok: false, status: res.status, code: code, error: 'PGRST202 · 스키마 캐시 갱신 필요' };
      }
      return {
        ok: false,
        status: res.status,
        code: code,
        error: 'HTTP ' + res.status + (code ? (' ' + code) : '') + (msg ? (' · ' + String(msg).slice(0, 28)) : '')
      };
    }
    return { ok: true, status: res.status, data: json };
  }

  async function checkSupabaseRpc(supabaseClient, fetchImpl, timeoutMs) {
    var cfg = resolveSupabaseConfig(supabaseClient);
    if (cfg.mode === 'none') {
      return evaluateRpcHealth(null, false, '클라이언트 미초기화');
    }
    if (cfg.mode === 'sdk') {
      try {
        var res = await cfg.client.rpc('get_bnbc_automation_health', { p_event_key: 'current' });
        if (res && !res.error && unwrapRpcData(res.data)) {
          var unwrapped = unwrapRpcData(res.data);
          if (unwrapped.ok) return evaluateRpcHealth(unwrapped, false);
        }
        var errCode = res && res.error && res.error.code;
        var errMsg = res && res.error && res.error.message;
        if (errCode === 'PGRST202') {
          return evaluateRpcHealth(null, false, 'PGRST202 · 스키마 캐시 갱신 필요');
        }
        var leg = await cfg.client.rpc('get_bnbc_event_card_override', { p_event_id: 'default-2027-event' });
        var legData = leg && !leg.error ? unwrapRpcData(leg.data) : null;
        if (legData && legData.ok) return evaluateRpcHealth(null, true);
        return evaluateRpcHealth(null, false, errCode ? (errCode + ' · ' + (errMsg || 'RPC 오류')) : (errMsg || 'RPC 호출 실패'));
      } catch (_err) {
        return evaluateRpcHealth(null, false, '네트워크 오류');
      }
    }
    // Direct PostgREST mode
    if (!fetchImpl) {
      return evaluateRpcHealth(null, false, 'fetch 미지원 환경');
    }
    try {
      var r218 = await callPostgrestRpc(fetchImpl, cfg, 'get_bnbc_automation_health', { p_event_key: 'current' }, timeoutMs);
      if (r218.ok) {
        var p = unwrapRpcData(r218.data);
        if (p && p.ok) return evaluateRpcHealth(p, false);
      }
      if (r218.code === 'PGRST202' || r218.status === 404) {
        // Fallback probe for v197 RPC
        var r197 = await callPostgrestRpc(fetchImpl, cfg, 'get_bnbc_event_card_override', { p_event_id: cfg.eventId }, timeoutMs);
        if (r197.ok) {
          var lp = unwrapRpcData(r197.data);
          if (lp && lp.ok) return evaluateRpcHealth(null, true);
        }
      }
      return evaluateRpcHealth(null, false, r218.error || 'RPC 응답 오류');
    } catch (e) {
      var m = (e && (e.name === 'AbortError' || e.message === 'timeout')) ? '시간 초과(6s)' : '네트워크 오류';
      return evaluateRpcHealth(null, false, m);
    }
  }

  async function checkAll(opts) {
    var o = opts || {};
    var fetchImpl = o.fetchImpl || (typeof fetch === 'function' ? fetch : null);
    var nowMs = typeof o.nowMs === 'number' ? o.nowMs : Date.now();
    var timeoutMs = typeof o.timeoutMs === 'number' ? o.timeoutMs : FETCH_TIMEOUT_MS;
    if (_inFlight && !o.force) return _lastReport;
    _inFlight = true;
    renderPanel();
    try {
      var supaPromise = checkSupabaseRpc(o.supabaseClient, fetchImpl, timeoutMs);
      var evPromise = fetchImpl ? fetchJsonSafe('./data/events.json', fetchImpl, timeoutMs) : Promise.resolve({ ok: false, data: null, error: '미응답' });
      var newsPromise = fetchImpl ? fetchJsonSafe('./data/news.json', fetchImpl, timeoutMs) : Promise.resolve({ ok: false, data: null, error: '미응답' });
      var trPromise = fetchImpl ? fetchJsonSafe('./data/trial_results.json', fetchImpl, timeoutMs) : Promise.resolve({ ok: false, data: null, error: '미응답' });

      var results = await Promise.all([supaPromise, evPromise, newsPromise, trPromise]);
      var report = {
        version: 'v228',
        checkedAt: new Date(nowMs).toISOString(),
        chips: [
          results[0],
          evaluateJsonFeedHealth('events', 'UFC 대진 자동화', results[1].data, results[1].ok, nowMs, results[1].error),
          evaluateJsonFeedHealth('news', '뉴스 배너 자동화', results[2].data, results[2].ok, nowMs, results[2].error),
          evaluateJsonFeedHealth('trial_results', '결과 수집 자동화', results[3].data, results[3].ok, nowMs, results[3].error)
        ]
      };
      _lastReport = report;
      if (typeof window !== 'undefined') {
        window.__BNBC_AUTOMATION_HEALTH = report;
      }
      return report;
    } catch (unexpected) {
      var failReport = {
        version: 'v228',
        checkedAt: new Date(nowMs).toISOString(),
        error: String(unexpected && unexpected.message || unexpected),
        chips: [
          evaluateRpcHealth(null, false, '예외 발생'),
          evaluateJsonFeedHealth('events', 'UFC 대진 자동화', null, false, nowMs, '예외 발생'),
          evaluateJsonFeedHealth('news', '뉴스 배너 자동화', null, false, nowMs, '예외 발생'),
          evaluateJsonFeedHealth('trial_results', '결과 수집 자동화', null, false, nowMs, '예외 발생')
        ]
      };
      _lastReport = failReport;
      return failReport;
    } finally {
      // v228: ALWAYS clear lock BEFORE re-rendering so button NEVER gets stuck on '확인 중…'
      _inFlight = false;
      renderPanel();
    }
  }

  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById('bnbc-sync-health-style-v228')) return;
    var st = document.createElement('style');
    st.id = 'bnbc-sync-health-style-v228';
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
      + '<div class="bnbc-sh-title">실시간 연동·자동화 상태 <span style="font-weight:600;opacity:0.72;">(v228 · ' + escHtml(checkedLabel) + ')</span></div>'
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
    isChecking: function () { return _inFlight; },
    evaluateRpcHealth: evaluateRpcHealth,
    evaluateJsonFeedHealth: evaluateJsonFeedHealth
  };
});
