/* ============================================================================
 * BNBC v220 · 선수 개별 프로필 + 고도화된 상대전적(H2H) 모달
 * - 랭킹 / 타이틀전 우선권 / BB LIVE 관전 카드 / BB 스파링 목록 등에서 선수 이름 클릭 시 오픈
 * - 기본 정보, 통합/BB LIVE/BB 스파링 분리 전적, KO/TKO/SUB/DEC 피니시 분포 바,
 *   주요 스탯, 최근 경기 히스토리, H2H 상대별 비교 뷰
 * - 라이트/다크 모드 모두 고대비 대응
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BNBC_FIGHTER_PROFILE = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var _activeTab = 'overview'; // 'overview' | 'h2h'
  var _selectedOppKey = '';
  var _currentFighter = null;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normName(s) {
    return String(s || '').replace(/^\[(?:NPC|AI\s*루키)\]\s*/gi, '').trim().toLowerCase();
  }

  function calcPct(part, total) {
    var t = Number(total) || 0;
    if (t <= 0) return 0;
    return Math.round(((Number(part) || 0) / t) * 100);
  }

  function getBreakdown(f) {
    var lr = (f && f.bbLiveRecord) || {};
    var sr = (f && f.bbSparRecord) || {};
    var lw = Number(lr.w ?? lr.wins ?? 0) || 0;
    var ll = Number(lr.l ?? lr.losses ?? 0) || 0;
    var ld = Number(lr.d ?? lr.draws ?? 0) || 0;
    var lko = Number(lr.ko ?? lr.koWins ?? 0) || 0;
    var ltko = Number(lr.tko ?? 0) || 0;
    var lsub = Number(lr.sub ?? lr.subWins ?? 0) || 0;
    var ldec = Number(lr.dec ?? Math.max(0, lw - lko - ltko - lsub)) || 0;

    var sw = Number(sr.w ?? sr.wins ?? 0) || 0;
    var sl = Number(sr.l ?? sr.losses ?? 0) || 0;
    var sd = Number(sr.d ?? sr.draws ?? 0) || 0;
    var sko = Number(sr.ko ?? sr.koWins ?? 0) || 0;
    var stko = Number(sr.tko ?? 0) || 0;
    var ssub = Number(sr.sub ?? sr.subWins ?? 0) || 0;
    var sdec = Number(sr.dec ?? Math.max(0, sw - sko - stko - ssub)) || 0;

    var tw = lw + sw, tl = ll + sl, td = ld + sd;
    var totKo = lko + sko, totTko = ltko + stko, totSub = lsub + ssub, totDec = ldec + sdec;
    return {
      total: { w: tw, l: tl, d: td, rate: calcPct(tw, tw + tl + td) },
      live: { w: lw, l: ll, d: ld, rate: calcPct(lw, lw + ll + ld), streak: Number(lr.streak) || 0 },
      spar: { w: sw, l: sl, d: sd, rate: calcPct(sw, sw + sl + sd), streak: Number(sr.streak) || 0 },
      methods: { ko: totKo, tko: totTko, sub: totSub, dec: totDec, totalWins: Math.max(0, tw) }
    };
  }

  function findAllFightersFromWindow() {
    var out = [];
    var seen = new Set();
    if (typeof window === 'undefined') return out;
    var pools = [];
    if (window.BNBC_MMA_BRIDGE && typeof window.BNBC_MMA_BRIDGE.getHubAccounts === 'function') {
      try {
        var h = window.BNBC_MMA_BRIDGE.getHubAccounts();
        if (h) pools.push(h);
      } catch (_e) {}
    }
    if (window.__BNBC_MMA_STORE && window.__BNBC_MMA_STORE.accounts) {
      pools.push(window.__BNBC_MMA_STORE.accounts);
    }
    for (var p = 0; p < pools.length; p++) {
      var accMap = pools[p];
      Object.keys(accMap || {}).forEach(function (uid) {
        var acc = accMap[uid];
        if (!acc || typeof acc !== 'object') return;
        var gym = acc.gymName || acc.nickname || uid;
        var arr = [].concat(
          (acc.roster && Array.isArray(acc.roster.LIGHT)) ? acc.roster.LIGHT : [],
          (acc.roster && Array.isArray(acc.roster.HEAVY)) ? acc.roster.HEAVY : [],
          Array.isArray(acc.fighters) ? acc.fighters : []
        );
        arr.forEach(function (f) {
          if (!f || !f.name) return;
          var key = String(f.id || normName(f.name));
          if (seen.has(key)) return;
          seen.add(key);
          out.push(Object.assign({}, f, { _gymName: gym, _ownerId: uid }));
        });
      });
    }
    return out;
  }

  function buildH2HMap(fighter) {
    var map = {};
    var hist = Array.isArray(fighter && fighter.finishHistory) ? fighter.finishHistory : [];
    for (var i = 0; i < hist.length; i++) {
      var h = hist[i];
      if (!h) continue;
      var opp = String(h.opponentName || h.opponent || '상대 미상');
      var k = normName(opp) || 'unknown';
      if (!map[k]) {
        map[k] = { key: k, name: opp, w: 0, l: 0, d: 0, bouts: [] };
      }
      if (h.isWin === true) map[k].w += 1;
      else if (h.isWin === false) map[k].l += 1;
      else map[k].d += 1;
      map[k].bouts.push(h);
    }
    return Object.values(map).sort(function (a, b) {
      return (b.w + b.l + b.d) - (a.w + a.l + a.d);
    });
  }

  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById('bnbc-fp-modal-style-v220')) return;
    var st = document.createElement('style');
    st.id = 'bnbc-fp-modal-style-v220';
    st.textContent = [
      '.bnbc-fp-backdrop{position:fixed;inset:0;z-index:100050;background:rgba(2,6,23,0.72);display:flex;align-items:center;justify-content:center;padding:14px;backdrop-filter:blur(4px);}',
      '.bnbc-fp-modal{width:100%;max-width:620px;max-height:88vh;overflow-y:auto;border-radius:16px;background:#0f172a;color:#f8fafc;border:1px solid #334155;box-shadow:0 24px 60px rgba(0,0,0,0.55);padding:18px;font-family:inherit;}',
      'html[data-theme="light"] .bnbc-fp-modal{background:#ffffff;color:#0f172a;border-color:#cbd5e1;}',
      '.bnbc-fp-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:12px;}',
      '.bnbc-fp-name{font-size:1.25rem;font-weight:900;line-height:1.2;}',
      '.bnbc-fp-sub{font-size:0.8rem;color:#cbd5e1;margin-top:3px;}',
      'html[data-theme="light"] .bnbc-fp-sub{color:#475569;}',
      '.bnbc-fp-close{background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:8px;padding:4px 10px;font-weight:800;cursor:pointer;}',
      'html[data-theme="light"] .bnbc-fp-close{background:#f1f5f9;color:#0f172a;border-color:#cbd5e1;}',
      '.bnbc-fp-tabs{display:flex;gap:6px;margin-bottom:12px;}',
      '.bnbc-fp-tab{flex:1;padding:7px 10px;border-radius:9px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-weight:800;font-size:0.8rem;cursor:pointer;}',
      '.bnbc-fp-tab.active{background:linear-gradient(135deg,#f59e0b,#dc2626);color:#ffffff;border-color:#fbbf24;}',
      'html[data-theme="light"] .bnbc-fp-tab{background:#f1f5f9;color:#334155;border-color:#cbd5e1;}',
      'html[data-theme="light"] .bnbc-fp-tab.active{background:linear-gradient(135deg,#f59e0b,#dc2626);color:#ffffff;border-color:#d97706;}',
      '.bnbc-fp-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px;}',
      '.bnbc-fp-kpi{padding:9px;border-radius:10px;background:#1e293b;border:1px solid #334155;}',
      'html[data-theme="light"] .bnbc-fp-kpi{background:#f8fafc;border-color:#cbd5e1;}',
      '.bnbc-fp-kpi .k{font-size:0.7rem;color:#cbd5e1;font-weight:700;}',
      'html[data-theme="light"] .bnbc-fp-kpi .k{color:#475569;}',
      '.bnbc-fp-kpi .v{font-size:0.95rem;font-weight:900;margin-top:2px;}',
      '.bnbc-fp-bars{display:flex;flex-direction:column;gap:5px;margin:10px 0 14px;}',
      '.bnbc-fp-bar-row{display:grid;grid-template-columns:46px 1fr 48px;gap:8px;align-items:center;font-size:0.76rem;font-weight:700;}',
      '.bnbc-fp-bar-bg{height:8px;border-radius:999px;background:#1e293b;overflow:hidden;}',
      'html[data-theme="light"] .bnbc-fp-bar-bg{background:#e2e8f0;}',
      '.bnbc-fp-bar-fill{height:100%;border-radius:999px;}',
      '.bnbc-fp-hist-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px;border-radius:8px;background:#1e293b;border:1px solid #334155;font-size:0.78rem;margin-bottom:5px;}',
      'html[data-theme="light"] .bnbc-fp-hist-item{background:#f8fafc;border-color:#cbd5e1;}',
      '.bnbc-fp-badge-live{background:#dc2626;color:#fff;padding:1px 6px;border-radius:999px;font-size:0.66rem;font-weight:800;}',
      '.bnbc-fp-badge-spar{background:#059669;color:#fff;padding:1px 6px;border-radius:999px;font-size:0.66rem;font-weight:800;}',
      '.bnbc-fp-h2h-row{width:100%;text-align:left;padding:8px 10px;border-radius:9px;border:1px solid #334155;background:#1e293b;color:#f8fafc;display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;cursor:pointer;font-size:0.8rem;}',
      '.bnbc-fp-h2h-row.active{border-color:#fbbf24;box-shadow:0 0 0 1px #fbbf24;}',
      'html[data-theme="light"] .bnbc-fp-h2h-row{background:#f8fafc;color:#0f172a;border-color:#cbd5e1;}',
      '.bnbc-fp-stat-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:12px;}',
      '.bnbc-fp-stat{padding:6px;border-radius:8px;background:#1e293b;border:1px solid #334155;text-align:center;font-size:0.72rem;}',
      'html[data-theme="light"] .bnbc-fp-stat{background:#f8fafc;border-color:#cbd5e1;}',
      '.bnbc-fp-clickable{cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px;}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function closeModal() {
    var el = (typeof document !== 'undefined') ? document.getElementById('bnbc-fp-modal-backdrop') : null;
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  function renderModal() {
    if (typeof document === 'undefined' || !_currentFighter) return;
    injectStyles();
    closeModal();
    var f = _currentFighter;
    var bd = getBreakdown(f);
    var wc = /HEAVY/i.test(String(f.weightClass || f.wc || '')) ? '중량급' : '경량급';
    var ovr = Number(f.ovr || f.effectiveOvr || 0) || '-';
    var elo = Math.round(Number(f.elo) || 1000);
    var grade = f.effectiveGrade || f.grade || '-';
    var sponsor = f.sponsor || '';
    var h2hList = buildH2HMap(f);
    var stats = f.stats || {};
    var statKeys = [['STR', '타격'], ['POW', '파워'], ['SPD', '스피드'], ['WR', '레슬링'], ['BJJ', '주짓수'], ['DEF', '방어'], ['CHN', '맷집'], ['CRD', '체력']];

    var bodyHtml = '';
    if (_activeTab === 'overview') {
      var m = bd.methods;
      var wDen = Math.max(1, m.totalWins);
      var bar = function (lbl, cnt, color) {
        var pct = m.totalWins > 0 ? Math.round((cnt / wDen) * 100) : 0;
        return '<div class="bnbc-fp-bar-row"><span>' + lbl + '</span><div class="bnbc-fp-bar-bg"><div class="bnbc-fp-bar-fill" style="width:' + pct + '%;background:' + color + ';"></div></div><span style="text-align:right;">' + cnt + ' (' + pct + '%)</span></div>';
      };
      var hist = Array.isArray(f.finishHistory) ? f.finishHistory.slice(0, 8) : [];
      bodyHtml = '<div class="bnbc-fp-kpis">'
        + '<div class="bnbc-fp-kpi"><div class="k">통합 전적</div><div class="v">' + bd.total.w + '승 ' + bd.total.l + '패 <span style="font-size:0.75rem;">(' + bd.total.rate + '%)</span></div></div>'
        + '<div class="bnbc-fp-kpi"><div class="k">BB LIVE 전용</div><div class="v">' + bd.live.w + '승 ' + bd.live.l + '패 <span style="font-size:0.75rem;">(' + bd.live.streak + '연승)</span></div></div>'
        + '<div class="bnbc-fp-kpi"><div class="k">BB 스파링 전용</div><div class="v">' + bd.spar.w + '승 ' + bd.spar.l + '패 <span style="font-size:0.75rem;">(' + bd.spar.streak + '연승)</span></div></div>'
        + '</div>'
        + '<div style="font-size:0.78rem;font-weight:800;margin-bottom:4px;">피니시 분포 (승리 기준)</div>'
        + '<div class="bnbc-fp-bars">'
        + bar('KO', m.ko, '#ef4444')
        + bar('TKO', m.tko, '#f97316')
        + bar('SUB', m.sub, '#3b82f6')
        + bar('DEC', m.dec, '#10b981')
        + '</div>'
        + '<div style="font-size:0.78rem;font-weight:800;margin-bottom:6px;">주요 스탯</div>'
        + '<div class="bnbc-fp-stat-grid">'
        + statKeys.map(function (sk) {
          return '<div class="bnbc-fp-stat"><div style="opacity:0.75;">' + sk[1] + '</div><div style="font-weight:900;font-size:0.9rem;">' + esc(stats[sk[0]] != null ? Math.round(stats[sk[0]]) : '-') + '</div></div>';
        }).join('')
        + '</div>'
        + '<div style="font-size:0.78rem;font-weight:800;margin-bottom:6px;">최근 경기 히스토리</div>'
        + (hist.length
          ? hist.map(function (h) {
            var isSpar = h.source === 'BB_SPARRING';
            return '<div class="bnbc-fp-hist-item"><div><span class="' + (isSpar ? 'bnbc-fp-badge-spar' : 'bnbc-fp-badge-live') + '">' + (isSpar ? 'BB 스파링' : 'BB LIVE') + '</span> <strong>' + (h.isWin ? '승' : '패') + '</strong> · ' + esc(h.opponentName || h.opponent || '공식 매치') + '</div><div>' + esc(h.method || '-') + (h.round ? (' · ' + h.round + 'R') : '') + (h.weekKey ? (' · ' + h.weekKey) : '') + '</div></div>';
          }).join('')
          : '<div style="font-size:0.78rem;opacity:0.75;padding:8px;">아직 집계된 경기 기록이 없습니다.</div>');
    } else {
      var sel = h2hList.find(function (x) { return x.key === _selectedOppKey; }) || h2hList[0] || null;
      bodyHtml = h2hList.length
        ? '<div style="font-size:0.78rem;font-weight:800;margin-bottom:6px;">상대별 맞대결 목록 (' + h2hList.length + '명)</div>'
          + h2hList.map(function (row) {
            var total = row.w + row.l + row.d;
            var isRival = total >= 2;
            return '<button type="button" class="bnbc-fp-h2h-row' + (sel && sel.key === row.key ? ' active' : '') + '" data-h2h-opp="' + esc(row.key) + '"><span><strong>' + esc(row.name) + '</strong>' + (isRival ? ' <span class="bnbc-fp-badge-live">라이벌전</span>' : '') + '</span><span>' + row.w + '승 ' + row.l + '패</span></button>';
          }).join('')
          + (sel ? ('<div class="bnbc-fp-kpi" style="margin-top:10px;"><div class="k">맞대결 상세 · ' + esc(sel.name) + '</div><div class="v">' + sel.w + '승 ' + sel.l + '패' + (sel.d ? (' ' + sel.d + '무') : '') + '</div><div style="margin-top:6px;font-size:0.76rem;">' + sel.bouts.map(function (b) { return (b.isWin ? '승' : '패') + ' (' + esc(b.method || '-') + (b.round ? (' ' + b.round + 'R') : '') + ')'; }).join(' / ') + '</div></div>') : '')
        : '<div style="font-size:0.8rem;opacity:0.8;padding:12px;">아직 기록된 상대전적(H2H) 데이터가 없습니다.</div>';
    }

    var wrap = document.createElement('div');
    wrap.id = 'bnbc-fp-modal-backdrop';
    wrap.className = 'bnbc-fp-backdrop';
    wrap.innerHTML = '<div class="bnbc-fp-modal" role="dialog" aria-modal="true" aria-label="선수 개별 프로필">'
      + '<div class="bnbc-fp-head"><div><div class="bnbc-fp-name">' + esc(f.name) + '</div>'
      + '<div class="bnbc-fp-sub">' + esc(f._gymName || '소속 짐') + ' · ' + wc + ' · OVR ' + esc(ovr) + ' · ELO ' + elo + ' · ' + esc(grade) + (sponsor ? (' · ' + esc(sponsor)) : '') + '</div></div>'
      + '<button type="button" class="bnbc-fp-close" id="bnbc-fp-close-btn">✕ 닫기</button></div>'
      + '<div class="bnbc-fp-tabs">'
      + '<button type="button" class="bnbc-fp-tab' + (_activeTab === 'overview' ? ' active' : '') + '" data-fp-tab="overview">프로필 · 전적</button>'
      + '<button type="button" class="bnbc-fp-tab' + (_activeTab === 'h2h' ? ' active' : '') + '" data-fp-tab="h2h">상대전적 (H2H)</button>'
      + '</div>'
      + bodyHtml
      + '</div>';
    document.body.appendChild(wrap);

    wrap.addEventListener('click', function (ev) {
      if (ev.target === wrap) closeModal();
    });
    var closeBtn = document.getElementById('bnbc-fp-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    wrap.querySelectorAll('[data-fp-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        _activeTab = btn.getAttribute('data-fp-tab') || 'overview';
        renderModal();
      });
    });
    wrap.querySelectorAll('[data-h2h-opp]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        _selectedOppKey = btn.getAttribute('data-h2h-opp') || '';
        renderModal();
      });
    });
  }

  function openByFighterObject(f) {
    if (!f) return;
    _currentFighter = f;
    _activeTab = 'overview';
    _selectedOppKey = '';
    renderModal();
  }

  function openByName(name) {
    var tgt = normName(name);
    if (!tgt) return false;
    var all = findAllFightersFromWindow();
    var found = all.find(function (f) { return normName(f.name) === tgt; });
    if (!found) {
      found = { name: name, _gymName: 'BNBC 리그', weightClass: 'LIGHT', elo: 1000, bbLiveRecord: { w: 0, l: 0, d: 0 }, bbSparRecord: { w: 0, l: 0, d: 0 }, stats: {}, finishHistory: [] };
    }
    openByFighterObject(found);
    return true;
  }

  function bindGlobalClicks() {
    if (typeof document === 'undefined' || window.__BNBC_FP_BOUND_V220) return;
    window.__BNBC_FP_BOUND_V220 = true;
    document.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('[data-fp-name]') : null;
      if (!t) return;
      ev.stopPropagation();
      openByName(t.getAttribute('data-fp-name'));
    });
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindGlobalClicks);
    else bindGlobalClicks();
  }

  return {
    openByName: openByName,
    openByFighterObject: openByFighterObject,
    closeModal: closeModal,
    getBreakdown: getBreakdown,
    buildH2HMap: buildH2HMap
  };
});
