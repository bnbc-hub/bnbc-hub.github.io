/* ============================================================================
 * BNBC v240 · Pado 전용 전체 대진 중 8경기 체크 선택 & 동기화 시스템
 * 핵심 UX:
 *  - 해당 대회 전 경기(fullCardBouts: 메인 + 언더/프릴림)를 한눈에 리스트 표시
 *  - 각 경기 체크박스/토글로 원하는 딱 8경기를 선택 (선택됨: X / 8경기)
 *  - 8경기 미만/초과 시 [저장 & 10인 전원 배포] 버튼 비활성화 + 서버 RPC 이중 검증
 *  - 아래 [선택된 8경기 미리보기 & 순서/배당 조정]에서 ▲/▼ 순서, 배당 A/B 수정,
 *    하단 6·7·8경기 올탑독 제외 자동 표시, 최다 격차(3.0x+) 단 1경기 슈퍼업셋 자동 재계산
 *  - 기존 sql/bnbc_event_card_override_v197.sql 스키마/RPC 그대로 재사용
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BNBC_PADO_CARD_EDITOR = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var REQUIRED_BOUT_COUNT = 8;
  var SUPER_UPSET_MIN_RATIO = 3.0;
  var LOCAL_KEY = 'bnbc_event_card_override_v197'; // v197 저장본 100% 호환
  var DEFAULT_EVENT_ID = 'bnbc-2027-official-card';

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normNick(s) {
    return String(s || '').trim().toLowerCase().replace(/[\s_]+/g, '');
  }

  function isPadoAuth(auth) {
    if (!auth) return false;
    var nick = auth.name || auth.nickname || '';
    return normNick(nick) === 'pado';
  }

  function getAuth() {
    var live = (typeof window !== 'undefined') ? window.BNBC_SUPABASE_LIVE : null;
    if (live && typeof live.getAuthenticatedMember === 'function') {
      return live.getAuthenticatedMember();
    }
    return null;
  }

  function getDefaultCard() {
    return {
      eventId: DEFAULT_EVENT_ID,
      eventTitle: '2027 시즌 공식 승부예측 (8경기)',
      prelimCount: 0,
      mainCardStartIso: '',
      cardOrder: 'bottom_to_top',
      bouts: [
        { id: 'c1', weightClass: '메인이벤트', isTitle: true,  section: '메인', fighterA: '선수 A1', fighterB: '선수 B1', oddsA: 1.55, oddsB: 2.45 },
        { id: 'c2', weightClass: '코메인이벤트', isTitle: false, section: '메인', fighterA: '선수 A2', fighterB: '선수 B2', oddsA: 1.80, oddsB: 2.00 },
        { id: 'c3', weightClass: '메인카드', isTitle: false, section: '메인', fighterA: '선수 A3', fighterB: '선수 B3', oddsA: 1.35, oddsB: 3.10 },
        { id: 'c4', weightClass: '메인카드', isTitle: false, section: '메인', fighterA: '선수 A4', fighterB: '선수 B4', oddsA: 1.90, oddsB: 1.90 },
        { id: 'c5', weightClass: '메인카드', isTitle: false, section: '메인', fighterA: '선수 A5', fighterB: '선수 B5', oddsA: 1.60, oddsB: 2.30 },
        { id: 'c6', weightClass: '메인카드', isTitle: false, section: '언더', fighterA: '선수 A6', fighterB: '선수 B6', oddsA: 1.20, oddsB: 4.50 },
        { id: 'c7', weightClass: '메인카드', isTitle: false, section: '언더', fighterA: '선수 A7', fighterB: '선수 B7', oddsA: 1.70, oddsB: 2.15 },
        { id: 'c8', weightClass: '메인카드', isTitle: false, section: '언더', fighterA: '선수 A8', fighterB: '선수 B8', oddsA: 1.45, oddsB: 2.75 }
      ]
    };
  }

  function validateSelectedCount(selectedIds) {
    var count = Array.isArray(selectedIds) ? selectedIds.length : 0;
    if (count < REQUIRED_BOUT_COUNT) {
      return { ok: false, count: count, error: (REQUIRED_BOUT_COUNT - count) + '경기를 더 선택해 주세요. (딱 8경기 필요)' };
    }
    if (count > REQUIRED_BOUT_COUNT) {
      return { ok: false, count: count, error: (count - REQUIRED_BOUT_COUNT) + '경기를 해제해 주세요. (딱 8경기 필요)' };
    }
    return { ok: true, count: count, error: '' };
  }

  function validateCardBouts(bouts) {
    if (!Array.isArray(bouts) || bouts.length !== REQUIRED_BOUT_COUNT) {
      return { ok: false, error: '예측 경기는 반드시 정확히 ' + REQUIRED_BOUT_COUNT + '경기여야 합니다. (현재 ' + (Array.isArray(bouts) ? bouts.length : 0) + '경기)' };
    }
    for (var i = 0; i < bouts.length; i++) {
      var b = bouts[i] || {};
      if (!String(b.fighterA || '').trim() || !String(b.fighterB || '').trim()) {
        return { ok: false, error: (i + 1) + '경기 선수 A/B 이름을 모두 입력해 주세요.' };
      }
    }
    return { ok: true, error: '' };
  }

  function toggleBoutSelection(selectedIds, boutId) {
    var list = Array.isArray(selectedIds) ? selectedIds.slice() : [];
    var id = String(boutId || '');
    var idx = list.indexOf(id);
    if (idx >= 0) {
      list.splice(idx, 1);
    } else if (id) {
      list.push(id);
    }
    return list;
  }

  function getSelectedBouts(fullCardBouts, selectedIds) {
    var map = {};
    var pool = Array.isArray(fullCardBouts) ? fullCardBouts : [];
    for (var i = 0; i < pool.length; i++) {
      map[String(pool[i].id)] = pool[i];
    }
    var out = [];
    var ids = Array.isArray(selectedIds) ? selectedIds : [];
    for (var j = 0; j < ids.length; j++) {
      var found = map[String(ids[j])];
      if (found) out.push(JSON.parse(JSON.stringify(found)));
    }
    return out;
  }

  function sanitizePositiveOdds(raw) {
    var v = typeof raw === 'number' ? raw : parseFloat(raw);
    return (isFinite(v) && v > 0) ? v : null;
  }

  function mergeFullCardPool(existingPool, extraBouts) {
    var out = [];
    var seen = {};
    function add(b) {
      if (!b || !b.fighterA || !b.fighterB) return;
      var id = String(b.id || (b.fighterA + '__' + b.fighterB));
      if (seen[id]) return;
      seen[id] = true;
      out.push(b);
    }
    (existingPool || []).forEach(add);
    (extraBouts || []).forEach(add);
    return out;
  }

  function swapBoutOrder(selectedIds, idx, dir) {
    var list = Array.isArray(selectedIds) ? selectedIds.slice() : [];
    var target = idx + dir;
    if (idx < 0 || idx >= list.length || target < 0 || target >= list.length) return list;
    var tmp = list[idx];
    list[idx] = list[target];
    list[target] = tmp;
    return list;
  }

  // 대회당 배당 차이 3.0배 이상 최다 격차 단 1경기만 슈퍼업셋 지정
  function getEventSuperUpsetIndex(bouts) {
    var list = Array.isArray(bouts) ? bouts : [];
    var bestIdx = -1;
    var bestRatio = 0;
    for (var i = 0; i < list.length; i++) {
      var a = Number(list[i].oddsA);
      var b = Number(list[i].oddsB);
      if (!(a > 0 && b > 0)) continue;
      var ratio = Math.max(a, b) / Math.min(a, b);
      if (ratio >= SUPER_UPSET_MIN_RATIO && ratio > bestRatio) {
        bestRatio = ratio;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function classifyBoutOdds(bout, isSuperBout) {
    var a = Number(bout && bout.oddsA);
    var b = Number(bout && bout.oddsB);
    if (!(a > 0 && b > 0) || Math.abs(a - b) < 0.01) {
      return { roleA: 'neutral', roleB: 'neutral', labelA: '동률', labelB: '동률', ratio: 1 };
    }
    var ratio = Math.round((Math.max(a, b) / Math.min(a, b)) * 100) / 100;
    var aFav = a < b;
    return {
      roleA: aFav ? 'top' : (isSuperBout ? 'super' : 'dog'),
      roleB: aFav ? (isSuperBout ? 'super' : 'dog') : 'top',
      labelA: aFav ? '탑독' : (isSuperBout ? '슈퍼언더독' : '언더독'),
      labelB: aFav ? (isSuperBout ? '슈퍼언더독' : '언더독') : '탑독',
      ratio: ratio
    };
  }

  function readLocalOverride() {
    try {
      var raw = localStorage.getItem(LOCAL_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {
      if (typeof console !== 'undefined' && console.warn) console.warn('[BNBC] pado-card-editor read failed:', e);
    }
    return null;
  }

  function writeLocalOverride(obj) {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(obj));
    } catch (e) {
      if (typeof console !== 'undefined' && console.warn) console.warn('[BNBC] pado-card-editor write failed:', e);
    }
  }

  function buildFullCardPool(currentCard, extraEventsBouts) {
    var seen = {};
    var pool = [];
    function pushUnique(b, fallbackSection) {
      if (!b || !b.fighterA || !b.fighterB) return;
      var id = String(b.id || (b.fighterA + '__' + b.fighterB));
      if (seen[id]) return;
      seen[id] = true;
      pool.push({
        id: id,
        section: b.section || fallbackSection || '메인',
        weightClass: b.weightClass || b.cardLabel || '경기',
        isTitle: Boolean(b.isTitle || /타이틀/.test(b.weightClass || b.cardLabel || '')),
        fighterA: typeof b.fighterA === 'object' ? b.fighterA.name : String(b.fighterA),
        fighterB: typeof b.fighterB === 'object' ? b.fighterB.name : String(b.fighterB),
        oddsA: b.oddsA != null ? Number(b.oddsA) : (typeof b.fighterA === 'object' && b.fighterA.odds != null ? Number(b.fighterA.odds) : null),
        oddsB: b.oddsB != null ? Number(b.oddsB) : (typeof b.fighterB === 'object' && b.fighterB.odds != null ? Number(b.fighterB.odds) : null)
      });
    }
    ((currentCard && currentCard.bouts) || []).forEach(function (b) { pushUnique(b, b.section || '현재'); });
    (extraEventsBouts || []).forEach(function (b) { pushUnique(b, b.section || '후보'); });
    if (typeof window !== 'undefined' && window.BNBC_SUPER_RIZIN_6_TRIAL && Array.isArray(window.BNBC_SUPER_RIZIN_6_TRIAL.BOUTS)) {
      window.BNBC_SUPER_RIZIN_6_TRIAL.BOUTS.forEach(function (b) {
        pushUnique({
          id: 'sr6pool_' + b.id,
          section: '초 RIZIN.6',
          weightClass: b.cardLabel || '경기',
          isTitle: /타이틀/.test(b.cardLabel || ''),
          fighterA: b.fighterA.name,
          fighterB: b.fighterB.name,
          oddsA: b.fighterA.odds,
          oddsB: b.fighterB.odds
        });
      });
    }
    return pool;
  }

  var state = {
    open: false,
    sourceMode: 'local',
    card: getDefaultCard(),
    fullCardBouts: [],
    selectedIds: [],
    draftMeta: { eventTitle: '', prelimCount: 0, mainCardStartIso: '', cardOrder: 'bottom_to_top' },
    customCounter: 1,
    statusMsg: '',
    statusType: 'info'
  };

  function loadEventsJsonPool() {
    if (typeof fetch !== 'function' || typeof window === 'undefined') return Promise.resolve([]);
    return fetch('./data/events.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r && r.ok ? r.json() : null; })
      .then(function (data) {
        var out = [];
        var events = (data && Array.isArray(data.events)) ? data.events : (Array.isArray(data) ? data : []);
        var ev = events[0];
        var fights = (ev && (ev.bouts || ev.fights || ev.matches)) || [];
        for (var i = 0; i < fights.length; i++) {
          var f = fights[i];
          var fa = f.fighterA || f.a || f.red || '';
          var fb = f.fighterB || f.b || f.blue || '';
          if (!fa || !fb) continue;
          out.push({
            id: String(f.id || f.boutId || ('ev_b_' + (i + 1))),
            section: f.section || (i < 5 ? '메인' : '언더/프릴림'),
            weightClass: f.weightClass || f.cardLabel || f.division || '경기',
            isTitle: Boolean(f.isTitle || /타이틀|title/i.test(f.weightClass || f.cardLabel || '')),
            fighterA: typeof fa === 'object' ? (fa.name || '') : String(fa),
            fighterB: typeof fb === 'object' ? (fb.name || '') : String(fb),
            oddsA: f.oddsA != null ? Number(f.oddsA) : null,
            oddsB: f.oddsB != null ? Number(f.oddsB) : null
          });
        }
        return out;
      })
      .catch(function (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[BNBC] events.json pool optional load skipped:', e);
        return [];
      });
  }

  function publishActiveCardToLiveTracker() {
    if (typeof window === 'undefined') return;
    window.BNBC_ACTIVE_EVENT_CARD = JSON.parse(JSON.stringify(state.card));
    if (typeof window.BNBC_RENDER_PICKS_LIVE_BAR === 'function') {
      try { window.BNBC_RENDER_PICKS_LIVE_BAR(); } catch (e) {}
    }
  }

  function fetchOverride() {
    var live = (typeof window !== 'undefined') ? window.BNBC_SUPABASE_LIVE : null;
    if (!live || !live.url || typeof live.getHeaders !== 'function') {
      var loc = readLocalOverride();
      if (loc && Array.isArray(loc.bouts) && loc.bouts.length === REQUIRED_BOUT_COUNT) {
        state.card = loc;
      }
      state.sourceMode = 'local';
      publishActiveCardToLiveTracker();
      render();
      return Promise.resolve();
    }
    return fetch(live.url + '/rest/v1/rpc/get_bnbc_event_card_override', {
      method: 'POST',
      headers: live.getHeaders(),
      body: JSON.stringify({ p_event_id: state.card.eventId || DEFAULT_EVENT_ID })
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.ok && res.found && Array.isArray(res.bouts) && res.bouts.length === REQUIRED_BOUT_COUNT) {
          state.card = {
            eventId: res.event_id,
            eventTitle: res.event_title || state.card.eventTitle,
            prelimCount: Number(res.prelim_count) || 0,
            mainCardStartIso: res.main_card_start_iso || '',
            cardOrder: res.card_order || 'bottom_to_top',
            bouts: res.bouts
          };
          writeLocalOverride(state.card);
        }
        state.sourceMode = 'supabase';
        publishActiveCardToLiveTracker();
        render();
      })
      .catch(function (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[BNBC] card override fetch fallback to local:', e);
        var loc = readLocalOverride();
        if (loc && Array.isArray(loc.bouts) && loc.bouts.length === REQUIRED_BOUT_COUNT) {
          state.card = loc;
        }
        state.sourceMode = 'local';
        publishActiveCardToLiveTracker();
        render();
      });
  }

  function openEditor() {
    state.open = true;
    state.statusMsg = '';
    state.draftMeta = {
      eventTitle: state.card.eventTitle || '',
      prelimCount: Number(state.card.prelimCount) || 0,
      mainCardStartIso: state.card.mainCardStartIso || '',
      cardOrder: state.card.cardOrder || 'bottom_to_top'
    };
    state.selectedIds = (state.card.bouts || []).map(function (b) { return String(b.id); });
    state.fullCardBouts = buildFullCardPool(state.card, []);
    render();
    loadEventsJsonPool().then(function (extra) {
      if (extra && extra.length) {
        state.fullCardBouts = mergeFullCardPool(state.fullCardBouts, buildFullCardPool(state.card, extra));
        render();
      }
    });
  }

  function saveDraft() {
    var auth = getAuth();
    if (!isPadoAuth(auth)) {
      state.statusMsg = 'Pado PIN 인증 계정만 저장·배포할 수 있습니다.';
      state.statusType = 'err';
      render();
      return;
    }
    var cntCheck = validateSelectedCount(state.selectedIds);
    if (!cntCheck.ok) {
      state.statusMsg = cntCheck.error;
      state.statusType = 'err';
      render();
      return;
    }
    var chosen = getSelectedBouts(state.fullCardBouts, state.selectedIds);
    var check = validateCardBouts(chosen);
    if (!check.ok) {
      state.statusMsg = check.error;
      state.statusType = 'err';
      render();
      return;
    }
    var payload = {
      eventId: state.card.eventId || DEFAULT_EVENT_ID,
      eventTitle: state.draftMeta.eventTitle || state.card.eventTitle,
      prelimCount: Number(state.draftMeta.prelimCount) || 0,
      mainCardStartIso: state.draftMeta.mainCardStartIso || '',
      cardOrder: state.draftMeta.cardOrder || 'bottom_to_top',
      bouts: chosen
    };

    var live = (typeof window !== 'undefined') ? window.BNBC_SUPABASE_LIVE : null;
    if (state.sourceMode === 'supabase' && live && live.url && typeof live.getHeaders === 'function') {
      fetch(live.url + '/rest/v1/rpc/upsert_bnbc_event_card_override', {
        method: 'POST',
        headers: live.getHeaders(),
        body: JSON.stringify({
          p_event_id: payload.eventId,
          p_nickname: auth.name || auth.nickname,
          p_pin: auth.pin,
          p_event_title: payload.eventTitle || '',
          p_bouts: payload.bouts,
          p_prelim_count: payload.prelimCount,
          p_main_card_start_iso: payload.mainCardStartIso,
          p_card_order: payload.cardOrder
        })
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (!res || !res.ok) {
            state.statusMsg = (res && res.error) || '서버 저장 실패';
            state.statusType = 'err';
            render();
            return;
          }
          state.card = payload;
          writeLocalOverride(payload);
          state.open = false;
          state.statusMsg = '선택한 8경기 공식 대진 저장 & 10인 전원 배포 완료!';
          state.statusType = 'ok';
          publishActiveCardToLiveTracker();
          render();
        })
        .catch(function (e) {
          state.statusMsg = '저장 오류: ' + e.message;
          state.statusType = 'err';
          render();
        });
      return;
    }

    state.card = payload;
    writeLocalOverride(payload);
    state.open = false;
    state.statusMsg = '로컬 저장 완료! (SQL 실행 시 10인 전원 실시간 동기화 활성화)';
    state.statusType = 'ok';
    publishActiveCardToLiveTracker();
    render();
  }

  function render() {
    if (typeof document === 'undefined') return;
    var mount = document.getElementById('bnbc-pado-card-editor-mount');
    if (!mount) return;
    var auth = getAuth();
    if (!isPadoAuth(auth)) {
      mount.innerHTML = '';
      return;
    }

    var msgHtml = state.statusMsg
      ? '<div class="callout-note' + (state.statusType === 'err' ? ' warn' : '') + '" style="margin:8px 0;font-weight:700;">' + escHtml(state.statusMsg) + '</div>'
      : '';

    var triggerHtml =
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:8px 0;">' +
        '<button type="button" class="action-btn" id="bnbc-pado-edit-toggle" style="background:#1e293b;color:#fde047;border:1px solid #f59e0b;font-weight:900;">🛠 Pado 전용: 대진 8경기 선택</button>' +
        '<span style="font-size:0.75rem;color:#475569;font-weight:700;">전체 카드에서 <strong>딱 8경기 체크</strong> → 10인 전원 동기화</span>' +
      '</div>' + msgHtml;

    // Save scrollTop & active odds input focus before DOM replace
    var prevPoolEl = mount.querySelector('.pado-card-pool-list');
    var prevScrollTop = prevPoolEl ? prevPoolEl.scrollTop : 0;
    var activeEl = (typeof document !== 'undefined') ? document.activeElement : null;
    var prevOddsAttr = (activeEl && activeEl.getAttribute) ? activeEl.getAttribute('data-pado-odds') : null;
    var prevSelStart = (prevOddsAttr && typeof activeEl.selectionStart === 'number') ? activeEl.selectionStart : null;

    if (!state.open) {
      mount.innerHTML = triggerHtml;
      var tBtn = document.getElementById('bnbc-pado-edit-toggle');
      if (tBtn) tBtn.onclick = openEditor;
      return;
    }

    var cntCheck = validateSelectedCount(state.selectedIds);
    var selectedBouts = getSelectedBouts(state.fullCardBouts, state.selectedIds);
    var validBouts = validateCardBouts(selectedBouts);
    var canSave = cntCheck.ok && validBouts.ok;
    var superIdx = getEventSuperUpsetIndex(selectedBouts);

    var roleColor = function (r) {
      return r === 'top' ? '#dc2626' : (r === 'super' ? '#7c3aed' : (r === 'dog' ? '#2563eb' : '#475569'));
    };

    // 1) 전체 카드 체크박스 선택 리스트
    var poolRows = state.fullCardBouts.map(function (b, pi) {
      var selOrder = state.selectedIds.indexOf(String(b.id));
      var checked = selOrder >= 0;
      return '<tr style="' + (checked ? 'background:#f0fdf4;' : '') + '">' +
        '<td class="center"><input type="checkbox" data-pado-chk="' + escHtml(b.id) + '"' + (checked ? ' checked' : '') + ' style="width:17px;height:17px;cursor:pointer;" /></td>' +
        '<td class="center" style="font-size:0.74rem;font-weight:900;color:' + (checked ? '#15803d' : '#94a3b8') + ';">' + (checked ? ('#' + (selOrder + 1)) : '—') + '</td>' +
        '<td><span class="tag-pill" style="font-size:0.68rem;">' + escHtml(b.section || '경기') + '</span> <strong>' + escHtml(b.weightClass || '') + '</strong>' + (b.isTitle ? ' <span class="tag-pill rose">타이틀</span>' : '') + '</td>' +
        '<td style="font-weight:800;">' + escHtml(b.fighterA) + ' <span class="muted">vs</span> ' + escHtml(b.fighterB) + '</td>' +
        '<td style="font-size:0.74rem;color:#475569;">' + (b.oddsA != null ? Number(b.oddsA).toFixed(2) : '—') + ' / ' + (b.oddsB != null ? Number(b.oddsB).toFixed(2) : '—') + '</td>' +
      '</tr>';
    }).join('');

    // 2) 선택된 8경기 미리보기 & 순서/배당 조정 영역
    var previewRows = selectedBouts.map(function (b, idx) {
      var isSuper = (idx === superIdx);
      var oi = classifyBoutOdds(b, isSuper);
      var isBottomExclude = (idx >= selectedBouts.length - 3 && selectedBouts.length >= 3);
      return '<tr>' +
        '<td class="center" style="font-weight:900;white-space:nowrap;">#' + (idx + 1) +
          (isBottomExclude ? '<div style="font-size:0.62rem;color:#b45309;font-weight:800;">올탑독 제외</div>' : '') +
          '<div style="display:flex;gap:3px;justify-content:center;margin-top:3px;">' +
            '<button type="button" class="seg-btn" data-pado-mv="' + idx + ':-1"' + (idx === 0 ? ' disabled' : '') + '>▲</button>' +
            '<button type="button" class="seg-btn" data-pado-mv="' + idx + ':1"' + (idx === selectedBouts.length - 1 ? ' disabled' : '') + '>▼</button>' +
          '</div>' +
        '</td>' +
        '<td><strong>' + escHtml(b.fighterA) + '</strong> <span class="muted">vs</span> <strong>' + escHtml(b.fighterB) + '</strong><div style="font-size:0.7rem;color:#64748b;">' + escHtml(b.weightClass || '') + '</div></td>' +
        '<td>' +
          '<input type="number" step="0.01" class="pick-select" style="width:70px;" data-pado-odds="' + escHtml(b.id) + ':oddsA" value="' + escHtml(b.oddsA != null ? b.oddsA : '') + '" placeholder="A" />' +
          '<div style="font-size:0.68rem;font-weight:800;color:' + roleColor(oi.roleA) + ';">' + escHtml(oi.labelA) + (isSuper && oi.roleA === 'super' ? ' (' + oi.ratio + 'x ★)' : '') + '</div>' +
        '</td>' +
        '<td>' +
          '<input type="number" step="0.01" class="pick-select" style="width:70px;" data-pado-odds="' + escHtml(b.id) + ':oddsB" value="' + escHtml(b.oddsB != null ? b.oddsB : '') + '" placeholder="B" />' +
          '<div style="font-size:0.68rem;font-weight:800;color:' + roleColor(oi.roleB) + ';">' + escHtml(oi.labelB) + (isSuper && oi.roleB === 'super' ? ' (' + oi.ratio + 'x ★)' : '') + '</div>' +
        '</td>' +
      '</tr>';
    }).join('');

    mount.innerHTML =
      triggerHtml +
      '<div class="card" style="border:2px solid #f59e0b;background:#fffbeb;margin-top:8px;">' +
        '<div class="card-head">' +
          '<div><h3>🛠 Pado 전용 · 전체 대진에서 8경기 체크 선택</h3>' +
          '<p>아래 전체 카드(' + state.fullCardBouts.length + '경기)에서 원하는 경기를 체크해 주세요. <strong style="color:' + (cntCheck.ok ? '#15803d' : '#dc2626') + ';">선택됨: ' + cntCheck.count + ' / ' + REQUIRED_BOUT_COUNT + '경기</strong></p></div>' +
          '<button type="button" class="seg-btn" id="bnbc-pado-close">닫기</button>' +
        '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 10px;font-size:0.76rem;align-items:center;">' +
          '<label><strong>오프닝·언더카드 수</strong> <input type="number" min="0" max="30" id="bnbc-pado-prelim" class="pick-select" style="width:64px;" value="' + escHtml(state.draftMeta.prelimCount || 0) + '" /></label>' +
          '<label><strong>메인카드 시작(ISO)</strong> <input type="text" id="bnbc-pado-mainstart" class="pick-select" style="width:210px;" value="' + escHtml(state.draftMeta.mainCardStartIso || '') + '" placeholder="2027-01-24T12:00:00+09:00" /></label>' +
          '<button type="button" class="seg-btn" id="bnbc-pado-add-cand">+ 후보 경기 추가</button>' +
        '</div>' +
        '<div class="table-scroll pado-card-pool-list" style="max-height:290px;overflow:auto;"><table><thead><tr><th class="center">선택</th><th class="center">순번</th><th>구분 / 체급</th><th>대진</th><th>배당(A/B)</th></tr></thead><tbody>' + poolRows + '</tbody></table></div>' +
        '<div style="margin-top:14px;">' +
          '<h4 style="margin:0 0 6px;font-size:0.86rem;">선택된 ' + selectedBouts.length + '경기 미리보기 & 순서/배당 조정 <span style="font-size:0.72rem;color:#64748b;">(하단 6·7·8경기 올탑독 제외 자동 · 3배+ 최다 격차 1경기 슈퍼업셋 자동)</span></h4>' +
          '<div class="table-scroll"><table><thead><tr><th class="center">순서</th><th>대진</th><th>배당 A</th><th>배당 B</th></tr></thead><tbody>' + (previewRows || '<tr><td colspan="4" class="center muted">위 전체 대진에서 경기를 선택해 주세요.</td></tr>') + '</tbody></table></div>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px;">' +
          '<button type="button" class="seg-btn" id="bnbc-pado-reset">자동 기본 8경기 복원</button>' +
          '<div style="display:flex;gap:8px;align-items:center;">' +
            '<span style="font-size:0.76rem;font-weight:800;color:' + (canSave ? '#15803d' : '#dc2626') + ';">' + (canSave ? '선택됨: 8 / 8경기 · 배포 가능 ✅' : escHtml(cntCheck.ok ? validBouts.error : cntCheck.error)) + '</span>' +
            '<button type="button" class="action-btn emerald" id="bnbc-pado-save"' + (canSave ? '' : ' disabled') + '>저장 & 10인 전원 배포</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    document.getElementById('bnbc-pado-edit-toggle').onclick = function () { state.open = false; render(); };
    document.getElementById('bnbc-pado-close').onclick = function () { state.open = false; render(); };
    document.getElementById('bnbc-pado-save').onclick = saveDraft;
    document.getElementById('bnbc-pado-reset').onclick = function () {
      var def = getDefaultCard();
      state.fullCardBouts = buildFullCardPool(def, []);
      state.selectedIds = def.bouts.map(function (b) { return String(b.id); });
      state.statusMsg = '자동 기본 8경기로 복원했습니다. 적용하려면 [저장 & 10인 전원 배포]를 눌러주세요.';
      state.statusType = 'info';
      render();
    };
    document.getElementById('bnbc-pado-add-cand').onclick = function () {
      var fa = (typeof prompt === 'function') ? (prompt('선수 A 이름을 입력하세요:') || '').trim() : '';
      var fb = (typeof prompt === 'function' && fa) ? (prompt('선수 B 이름을 입력하세요:') || '').trim() : '';
      if (!fa || !fb) return;
      var newId = 'cand_' + Date.now() + '_' + (state.customCounter++);
      state.fullCardBouts.push({ id: newId, section: '추가 후보', weightClass: '추가 경기', isTitle: false, fighterA: fa, fighterB: fb, oddsA: null, oddsB: null });
      state.statusMsg = '후보 경기 추가 완료: ' + fa + ' vs ' + fb + ' (체크박스로 선택 가능)';
      state.statusType = 'ok';
      render();
    };

    var prelimEl = document.getElementById('bnbc-pado-prelim');
    if (prelimEl) prelimEl.onchange = function () { state.draftMeta.prelimCount = Math.max(0, Math.min(30, parseInt(prelimEl.value, 10) || 0)); };
    var mainEl = document.getElementById('bnbc-pado-mainstart');
    if (mainEl) mainEl.onchange = function () { state.draftMeta.mainCardStartIso = mainEl.value.trim(); };

    mount.querySelectorAll('[data-pado-chk]').forEach(function (chk) {
      chk.onchange = function () {
        state.selectedIds = toggleBoutSelection(state.selectedIds, chk.getAttribute('data-pado-chk'));
        render();
      };
    });
    mount.querySelectorAll('[data-pado-mv]').forEach(function (btn) {
      btn.onclick = function () {
        var p = btn.getAttribute('data-pado-mv').split(':');
        state.selectedIds = swapBoutOrder(state.selectedIds, parseInt(p[0], 10), parseInt(p[1], 10));
        render();
      };
    });
    mount.querySelectorAll('[data-pado-odds]').forEach(function (inp) {
      inp.onchange = function () {
        var p = inp.getAttribute('data-pado-odds').split(':');
        var id = p[0], field = p[1];
        var sanitized = sanitizePositiveOdds(inp.value);
        for (var i = 0; i < state.fullCardBouts.length; i++) {
          if (String(state.fullCardBouts[i].id) === id) {
            state.fullCardBouts[i][field] = sanitized;
            break;
          }
        }
        render();
      };
    });

    // Restore scrollTop & active odds input focus/caret after DOM replace
    var nextPoolEl = mount.querySelector('.pado-card-pool-list');
    if (nextPoolEl && prevScrollTop > 0) {
      nextPoolEl.scrollTop = prevScrollTop;
    }
    if (prevOddsAttr) {
      var nextOddsEl = mount.querySelector('[data-pado-odds="' + prevOddsAttr.replace(/"/g, '') + '"]');
      if (nextOddsEl && typeof nextOddsEl.focus === 'function') {
        try {
          nextOddsEl.focus();
          if (prevSelStart != null && typeof nextOddsEl.setSelectionRange === 'function') {
            nextOddsEl.setSelectionRange(prevSelStart, prevSelStart);
          }
        } catch (e) {}
      }
    }
  }

  function init() {
    if (typeof document === 'undefined') return;
    fetchOverride();
    var pickTab = document.querySelector('#main-tabs .tab-btn[data-tab="picks"]');
    if (pickTab) pickTab.addEventListener('click', fetchOverride);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  return {
    VERSION: '201',
    REQUIRED_BOUT_COUNT: REQUIRED_BOUT_COUNT,
    SUPER_UPSET_MIN_RATIO: SUPER_UPSET_MIN_RATIO,
    isPadoAuth: isPadoAuth,
    validateSelectedCount: validateSelectedCount,
    validateCardBouts: validateCardBouts,
    toggleBoutSelection: toggleBoutSelection,
    getSelectedBouts: getSelectedBouts,
    swapBoutOrder: swapBoutOrder,
    getEventSuperUpsetIndex: getEventSuperUpsetIndex,
    classifyBoutOdds: classifyBoutOdds,
    sanitizePositiveOdds: sanitizePositiveOdds,
    mergeFullCardPool: mergeFullCardPool,
    buildFullCardPool: buildFullCardPool,
    getDefaultCard: getDefaultCard,
    fetchOverride: fetchOverride,
    render: render
  };
});
