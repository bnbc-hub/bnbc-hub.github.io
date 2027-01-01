/* ============================================================================
 * BNBC v207 · 공통 실시간 진행 경기 빨간 LIVE 게이지 모듈
 * 적용: 초 RIZIN.6 시험예측 + 향후 모든 승부예측 대회(픽 제출 / 2027 시즌)
 * - 3단계 연동:
 *   1) UFC: ESPN Scoreboard state(pre/in/post, period, displayClock) 자동 반영
 *   2) 비-UFC: data/trial_results.json (status, currentBoutId, source, updatedAt)
 *   3) 전 PIN 유저 1클릭 LIVE 지정 (Supabase bnbc_trial_results JSON 내 __live 저장, 스키마 변경 0건)
 * - 시간 추정 기본값 (전 대회 공통):
 *   - cardOrder: 'bottom_to_top' (#8 → #7 → ... → #1 역순 상향 진행)
 *   - prelimCount / mainCardStartIso 지원 (오프닝·언더카드 진행 중에는 메인 예측 경기 전부 대기 표시)
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BNBC_LIVE_TRACKER = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LIVE_META_KEY = '__live';
  var DEFAULT_EST_MINUTES_PER_BOUT = 22;
  var DEFAULT_PRELIM_MINUTES_PER_BOUT = 20;
  var DEFAULT_CARD_ORDER = 'bottom_to_top';
  var STYLE_ID = 'bnbc-live-bout-tracker-css-v207';

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normStatus(raw) {
    var v = String(raw || '').trim().toLowerCase();
    if (v === 'live' || v === 'in' || v === 'in_progress' || v === 'active') return 'live';
    if (v === 'final' || v === 'post' || v === 'completed' || v === 'finished' || v === 'done') return 'final';
    if (v === 'estimated' || v === 'est') return 'estimated';
    if (v === 'prelim' || v === 'opening') return 'prelim';
    return 'upcoming';
  }

  function injectStyles() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '@keyframes bnbcLivePulse{0%,100%{opacity:1;transform:scale(1);box-shadow:0 0 0 0 rgba(220,38,38,.55)}50%{opacity:.82;transform:scale(1.06);box-shadow:0 0 0 6px rgba(220,38,38,0)}}',
      '@keyframes bnbcLiveStripe{0%{background-position:0 0}100%{background-position:28px 0}}',
      '@keyframes bnbcLiveSweep{0%{transform:translateX(-100%)}100%{transform:translateX(260%)}}',
      '.bnbc-live-summary{margin:8px 0 12px;padding:10px 12px;border-radius:12px;border:1px solid #cbd5e1;background:#f8fafc;}',
      '.bnbc-live-summary.has-live{border-color:#ef4444;background:linear-gradient(180deg,#fef2f2 0%,#fff 100%);}',
      '.bnbc-live-summary.has-est{border:1.5px dashed #f59e0b;background:linear-gradient(180deg,#fffbeb 0%,#fff 100%);}',
      '.bnbc-live-summary-top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:7px;font-size:.81rem;color:#0f172a;}',
      '.bnbc-live-summary-text{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-weight:800;}',
      '.bnbc-live-summary-meta{font-size:.72rem;font-weight:700;color:#64748b;}',
      '.bnbc-live-track{position:relative;height:12px;border-radius:999px;background:#e2e8f0;overflow:hidden;display:flex;}',
      '.bnbc-live-seg-final{height:100%;background:linear-gradient(90deg,#059669,#10b981);transition:width .35s ease;}',
      '.bnbc-live-seg-live{position:relative;height:100%;background-color:#dc2626;background-image:linear-gradient(45deg,rgba(255,255,255,.28) 25%,transparent 25%,transparent 50%,rgba(255,255,255,.28) 50%,rgba(255,255,255,.28) 75%,transparent 75%,transparent);background-size:28px 28px;animation:bnbcLiveStripe .9s linear infinite;transition:width .35s ease;}',
      '.bnbc-live-seg-est{height:100%;background:repeating-linear-gradient(45deg,#fbbf24,#fbbf24 5px,#fef3c7 5px,#fef3c7 10px);transition:width .35s ease;}',
      '.bnbc-live-badge{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:.69rem;font-weight:900;letter-spacing:.02em;white-space:nowrap;vertical-align:middle;}',
      '.bnbc-live-badge.is-live{background:#dc2626;color:#fff;box-shadow:0 0 0 1px rgba(220,38,38,.35);}',
      '.bnbc-live-badge.is-live .bnbc-live-dot{width:6px;height:6px;border-radius:999px;background:#fff;animation:bnbcLivePulse 1.1s ease-in-out infinite;}',
      '.bnbc-live-badge.is-final{background:#dcfce7;color:#166534;border:1px solid #86efac;}',
      '.bnbc-live-badge.is-upcoming{background:#f1f5f9;color:#475569;border:1px solid #cbd5e1;}',
      '.bnbc-live-badge.is-estimated,.bnbc-live-badge.is-prelim{background:#fffbeb;color:#b45309;border:1px dashed #f59e0b;}',
      'tr.bnbc-bout-is-live{background:rgba(254,226,226,.42) !important;box-shadow:inset 4px 0 0 #dc2626,inset 0 1px 0 rgba(220,38,38,.45),inset 0 -1px 0 rgba(220,38,38,.45);}',
      'tr.bnbc-bout-is-live>td:first-child{border-left:4px solid #dc2626 !important;}',
      'tr.bnbc-bout-is-estimated{background:rgba(254,243,199,.32) !important;box-shadow:inset 3px 0 0 #f59e0b;}',
      'tr.bnbc-bout-is-final{background:rgba(240,253,244,.38);}',
      '.bnbc-bout-live-bar{position:relative;height:4px;border-radius:999px;background:#fee2e2;overflow:hidden;margin-top:5px;width:100%;max-width:220px;}',
      '.bnbc-bout-live-bar>span{display:block;position:absolute;top:0;left:0;height:100%;width:42%;border-radius:999px;background:linear-gradient(90deg,#ef4444,#dc2626,#b91c1c);animation:bnbcLiveSweep 1.35s ease-in-out infinite;}',
      '.bnbc-bout-est-bar{height:3px;border-radius:999px;border-top:2px dashed #f59e0b;margin-top:5px;width:100%;max-width:180px;opacity:.85;}',
      '.bnbc-live-toggle-btn{padding:4px 9px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-size:.72rem;font-weight:800;cursor:pointer;white-space:nowrap;}',
      '.bnbc-live-toggle-btn:hover{border-color:#dc2626;color:#dc2626;}',
      '.bnbc-live-toggle-btn.is-active{background:#dc2626;border-color:#b91c1c;color:#fff;}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function extractLiveMeta(resultsObj) {
    var raw = (resultsObj && typeof resultsObj === 'object') ? resultsObj[LIVE_META_KEY] : null;
    if (!raw || typeof raw !== 'object') {
      return { liveBoutId: '', boutStatuses: {}, updatedAt: '', updatedBy: '', source: '', period: null, clock: '' };
    }
    var bs = (raw.boutStatuses && typeof raw.boutStatuses === 'object') ? raw.boutStatuses : {};
    return {
      liveBoutId: raw.liveBoutId ? String(raw.liveBoutId) : '',
      boutStatuses: bs,
      updatedAt: raw.updatedAt ? String(raw.updatedAt) : '',
      updatedBy: raw.updatedBy ? String(raw.updatedBy) : '',
      source: raw.source ? String(raw.source) : 'manual',
      period: raw.period != null ? raw.period : null,
      clock: raw.clock ? String(raw.clock) : ''
    };
  }

  function indexAutoBouts(autoBouts) {
    var map = {};
    if (!Array.isArray(autoBouts)) return map;
    for (var i = 0; i < autoBouts.length; i++) {
      var ab = autoBouts[i];
      if (!ab || typeof ab !== 'object') continue;
      if (ab.boutId) map[String(ab.boutId)] = ab;
    }
    return map;
  }

  function resolveMainCardStartMs(opts) {
    var explicitMs = NaN;
    if (opts.mainCardStartMs != null && isFinite(Number(opts.mainCardStartMs))) {
      explicitMs = Number(opts.mainCardStartMs);
    } else if (opts.mainCardStartIso) {
      explicitMs = Date.parse(String(opts.mainCardStartIso));
    }
    if (isFinite(explicitMs)) return explicitMs;

    var startMs = (opts.eventStartMs != null) ? Number(opts.eventStartMs) : NaN;
    var prelimCount = Math.max(0, Number(opts.prelimCount) || 0);
    var prelimMin = Number(opts.prelimMinutesPerBout) > 0 ? Number(opts.prelimMinutesPerBout) : DEFAULT_PRELIM_MINUTES_PER_BOUT;
    if (isFinite(startMs)) {
      return startMs + (prelimCount * prelimMin * 60000);
    }
    return NaN;
  }

  /*
   * 전 대회 공통 시간 추정 엔진 (기본: bottom_to_top = #8 → #7 → ... → #1)
   * prelimCount 또는 mainCardStartIso가 지정된 경우,
   * 메인카드 시작 시각 전에는 예측 대상 경기를 모두 'upcoming'(대기)으로 유지하고
   * isPrelimInProgress: true 반환.
   */
  function estimateBoutState(bouts, opts) {
    opts = opts || {};
    var list = Array.isArray(bouts) ? bouts : [];
    var nowMs = (opts.nowMs != null) ? Number(opts.nowMs) : Date.now();
    var startMs = (opts.eventStartMs != null) ? Number(opts.eventStartMs) : NaN;
    var mainStartMs = resolveMainCardStartMs(opts);
    var prelimCount = Math.max(0, Number(opts.prelimCount) || 0);
    var prelimMin = Number(opts.prelimMinutesPerBout) > 0 ? Number(opts.prelimMinutesPerBout) : DEFAULT_PRELIM_MINUTES_PER_BOUT;
    var estMin = Number(opts.estMinutesPerBout) > 0 ? Number(opts.estMinutesPerBout) : DEFAULT_EST_MINUTES_PER_BOUT;
    var cardOrder = opts.cardOrder === 'top_to_bottom' ? 'top_to_bottom' : DEFAULT_CARD_ORDER;

    if (!list.length) {
      return { isPrelimInProgress: false, isEstimated: false, estimatedBoutId: '', estimatedOrder: null, estimatedPrelimOrder: null, cardOrder: cardOrder, mainCardStartMs: mainStartMs };
    }

    // Event hasn't started yet
    if (isFinite(startMs) && nowMs < startMs) {
      return { isPrelimInProgress: false, isEstimated: false, estimatedBoutId: '', estimatedOrder: null, estimatedPrelimOrder: null, cardOrder: cardOrder, mainCardStartMs: mainStartMs };
    }

    // Opening/prelim card is in progress (before main card starts)
    if (isFinite(mainStartMs) && nowMs < mainStartMs) {
      var prelimElapsedMin = isFinite(startMs) ? Math.max(0, (nowMs - startMs) / 60000) : 0;
      var estPrelimOrder = prelimCount > 0 ? Math.min(prelimCount, Math.floor(prelimElapsedMin / prelimMin) + 1) : null;
      return {
        isPrelimInProgress: true,
        isEstimated: false,
        estimatedBoutId: '',
        estimatedOrder: null,
        estimatedPrelimOrder: estPrelimOrder,
        cardOrder: cardOrder,
        mainCardStartMs: mainStartMs
      };
    }

    if (!isFinite(mainStartMs)) {
      return { isPrelimInProgress: false, isEstimated: false, estimatedBoutId: '', estimatedOrder: null, estimatedPrelimOrder: null, cardOrder: cardOrder, mainCardStartMs: NaN };
    }

    // Main card elapsed: bottom_to_top (#8 -> #7 -> ... -> #1) by default
    var elapsedMin = Math.max(0, (nowMs - mainStartMs) / 60000);
    var step = Math.min(list.length - 1, Math.floor(elapsedMin / estMin));
    var estIdx = (cardOrder === 'bottom_to_top') ? (list.length - 1 - step) : step;
    var estBout = list[estIdx];
    var estId = String(estBout.id || estBout.boutId || ('bout_' + (estIdx + 1)));
    var estOrder = estBout.order != null ? estBout.order : (estIdx + 1);

    return {
      isPrelimInProgress: false,
      isEstimated: true,
      estimatedBoutId: estId,
      estimatedOrder: estOrder,
      estimatedPrelimOrder: null,
      cardOrder: cardOrder,
      mainCardStartMs: mainStartMs
    };
  }

  function getNextBoutId(bouts, currentBoutId, opts) {
    opts = opts || {};
    var list = Array.isArray(bouts) ? bouts : [];
    if (!list.length) return '';
    var cardOrder = opts.cardOrder === 'top_to_bottom' ? 'top_to_bottom' : DEFAULT_CARD_ORDER;
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      var bid = String(list[i].id || list[i].boutId || ('bout_' + (i + 1)));
      if (bid === String(currentBoutId)) { idx = i; break; }
    }
    if (idx < 0) return '';
    var nextIdx = (cardOrder === 'bottom_to_top') ? (idx - 1) : (idx + 1);
    if (nextIdx < 0 || nextIdx >= list.length) return '';
    return String(list[nextIdx].id || list[nextIdx].boutId || ('bout_' + (nextIdx + 1)));
  }

  function resolveBoutStatuses(bouts, opts) {
    opts = opts || {};
    var list = Array.isArray(bouts) ? bouts : [];
    var results = (opts.results && typeof opts.results === 'object') ? opts.results : {};
    var meta = extractLiveMeta(results);
    var autoMap = indexAutoBouts(opts.autoBouts);
    var statuses = {};
    var detailById = {};
    var liveBoutId = '';
    var finalCount = 0;
    var liveCount = 0;
    var confirmedAny = false;
    var activeSource = '';
    var cardOrder = opts.cardOrder === 'top_to_bottom' ? 'top_to_bottom' : DEFAULT_CARD_ORDER;

    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var bid = String(b.id || b.boutId || ('bout_' + (i + 1)));
      var saved = results[bid] || null;
      var autoB = autoMap[bid] || null;
      var st = 'upcoming';
      var src = '';
      var period = null;
      var clock = '';

      // 1) Official saved winner => always final
      if (saved && saved.winner) {
        st = 'final';
        src = saved.sourceType || 'manual';
        confirmedAny = true;
      } else if (meta.liveBoutId && meta.liveBoutId === bid) {
        // 2) Shared 1-click liveBoutId from Supabase __live
        st = 'live';
        src = meta.source || 'manual';
        period = meta.period;
        clock = meta.clock;
        confirmedAny = true;
      } else if (meta.boutStatuses && meta.boutStatuses[bid]) {
        st = normStatus(meta.boutStatuses[bid]);
        src = meta.source || 'manual';
        if (st === 'live' || st === 'final') confirmedAny = true;
      } else if (autoB && autoB.status) {
        // 3) Auto-fetched ESPN / Sherdog JSON status
        st = normStatus(autoB.status);
        src = autoB.source || 'auto';
        period = autoB.period != null ? autoB.period : null;
        clock = autoB.displayClock || autoB.clock || '';
        if (st === 'live' || st === 'final') confirmedAny = true;
      } else if (saved && saved.status) {
        st = normStatus(saved.status);
        src = saved.sourceType || 'manual';
        if (st === 'live' || st === 'final') confirmedAny = true;
      }

      statuses[bid] = st;
      detailById[bid] = { status: st, source: src, period: period, clock: clock, order: b.order != null ? b.order : (i + 1) };
      if (st === 'final') finalCount++;
      if (st === 'live') {
        liveCount++;
        if (!liveBoutId) {
          liveBoutId = bid;
          activeSource = src || 'manual';
        }
      }
    }

    // 4) Time-based estimation fallback ONLY when zero bouts are confirmed live/final
    var estimatedBoutId = '';
    var isEstimated = false;
    var isPrelimInProgress = false;
    var estimatedPrelimOrder = null;
    var mainCardStartMs = resolveMainCardStartMs(opts);

    if (!confirmedAny && list.length > 0) {
      var est = estimateBoutState(list, opts);
      isPrelimInProgress = est.isPrelimInProgress;
      estimatedPrelimOrder = est.estimatedPrelimOrder;
      isEstimated = est.isEstimated;
      estimatedBoutId = est.estimatedBoutId;
      if (isEstimated && estimatedBoutId) {
        statuses[estimatedBoutId] = 'estimated';
        detailById[estimatedBoutId] = {
          status: 'estimated',
          source: 'time_estimate',
          period: null,
          clock: '',
          order: est.estimatedOrder
        };
      }
    }

    var currentId = liveBoutId || estimatedBoutId || '';
    var currentOrder = currentId && detailById[currentId] ? detailById[currentId].order : null;
    var mode = confirmedAny
      ? (activeSource || meta.source || 'confirmed')
      : (isPrelimInProgress ? 'prelim' : (isEstimated ? 'estimated' : 'upcoming'));

    return {
      statuses: statuses,
      detailById: detailById,
      liveBoutId: liveBoutId,
      estimatedBoutId: estimatedBoutId,
      isEstimated: isEstimated,
      isPrelimInProgress: isPrelimInProgress,
      estimatedPrelimOrder: estimatedPrelimOrder,
      prelimCount: Math.max(0, Number(opts.prelimCount) || 0),
      cardOrder: cardOrder,
      mainCardStartMs: mainCardStartMs,
      confirmedAny: confirmedAny,
      finalCount: finalCount,
      liveCount: liveCount,
      totalCount: list.length,
      currentOrder: currentOrder,
      mode: mode,
      updatedAt: meta.updatedAt || '',
      updatedBy: meta.updatedBy || '',
      source: activeSource || meta.source || ''
    };
  }

  function applyLiveToggle(resultsObj, boutId, opts) {
    opts = opts || {};
    var next = JSON.parse(JSON.stringify((resultsObj && typeof resultsObj === 'object') ? resultsObj : {}));
    var prevMeta = extractLiveMeta(next);
    var targetId = String(boutId || '');
    var prevLiveId = prevMeta.liveBoutId;
    var nextStatuses = JSON.parse(JSON.stringify(prevMeta.boutStatuses || {}));
    var markPrevFinal = opts.markPreviousFinal !== false;

    if (prevLiveId && prevLiveId === targetId) {
      delete nextStatuses[targetId];
      next[LIVE_META_KEY] = {
        liveBoutId: '',
        boutStatuses: nextStatuses,
        updatedAt: opts.updatedAt || new Date().toISOString(),
        updatedBy: opts.updatedBy || '',
        source: opts.source || 'manual'
      };
      return next;
    }

    if (prevLiveId && prevLiveId !== targetId && markPrevFinal) {
      nextStatuses[prevLiveId] = 'final';
    }
    if (targetId) {
      nextStatuses[targetId] = 'live';
    }
    next[LIVE_META_KEY] = {
      liveBoutId: targetId,
      boutStatuses: nextStatuses,
      updatedAt: opts.updatedAt || new Date().toISOString(),
      updatedBy: opts.updatedBy || '',
      source: opts.source || 'manual'
    };
    return next;
  }

  function getBoutLiveBadgeHtml(status, detail) {
    detail = detail || {};
    var st = normStatus(status);
    if (st === 'live') {
      var extra = '';
      if (detail.period) extra += ' ' + detail.period + 'R';
      if (detail.clock) extra += ' ' + detail.clock;
      return '<span class="bnbc-live-badge is-live"><span class="bnbc-live-dot"></span>LIVE' + escHtml(extra) + '</span>';
    }
    if (st === 'final') {
      return '<span class="bnbc-live-badge is-final">종료</span>';
    }
    if (st === 'prelim') {
      return '<span class="bnbc-live-badge is-prelim">오프닝·언더카드 진행 중</span>';
    }
    if (st === 'estimated') {
      return '<span class="bnbc-live-badge is-estimated">진행 추정' + (detail.order ? ' 약 #' + escHtml(detail.order) : '') + '</span>';
    }
    return '<span class="bnbc-live-badge is-upcoming">대기</span>';
  }

  function renderBoutGaugeHtml(status) {
    var st = normStatus(status);
    if (st === 'live') {
      return '<div class="bnbc-bout-live-bar" aria-label="실시간 진행 게이지"><span></span></div>';
    }
    if (st === 'estimated') {
      return '<div class="bnbc-bout-est-bar" aria-label="시간 기준 진행 추정"></div>';
    }
    return '';
  }

  function renderEventProgressBar(opts) {
    opts = opts || {};
    var bouts = Array.isArray(opts.bouts) ? opts.bouts : [];
    var snap = opts.snapshot || resolveBoutStatuses(bouts, opts);
    var total = Math.max(0, snap.totalCount || bouts.length);
    var finalPct = total > 0 ? Math.round((snap.finalCount / total) * 100) : 0;
    var livePct = (total > 0 && snap.liveBoutId) ? Math.max(8, Math.round((1 / total) * 100)) : 0;
    if (finalPct + livePct > 100) livePct = Math.max(0, 100 - finalPct);
    var estPct = (total > 0 && !snap.confirmedAny && snap.isEstimated) ? Math.max(8, Math.round((1 / total) * 100)) : 0;
    var prelimPct = (!snap.confirmedAny && snap.isPrelimInProgress) ? 12 : 0;

    var wrapCls = 'bnbc-live-summary' + (snap.liveBoutId ? ' has-live' : ((snap.isEstimated || snap.isPrelimInProgress) ? ' has-est' : ''));
    var statusLabel = '';
    if (snap.liveBoutId) {
      statusLabel = getBoutLiveBadgeHtml('live', snap.detailById[snap.liveBoutId]) +
        ' <span>' + snap.finalCount + ' / ' + total + '경기 종료 · 현재 <strong>#' + escHtml(snap.currentOrder || '?') + '</strong> 진행 중</span>';
    } else if (snap.finalCount > 0 && snap.finalCount >= total && total > 0) {
      statusLabel = getBoutLiveBadgeHtml('final') + ' <span>전체 ' + total + ' / ' + total + '경기 종료</span>';
    } else if (snap.finalCount > 0) {
      statusLabel = getBoutLiveBadgeHtml('final') + ' <span>' + snap.finalCount + ' / ' + total + '경기 종료 · 다음 경기 대기 중</span>';
    } else if (snap.isPrelimInProgress) {
      var prelimTxt = '오프닝·언더카드 진행 중 (메인 ' + total + '경기 시작 전)';
      statusLabel = getBoutLiveBadgeHtml('prelim') + ' <span>' + prelimTxt + '</span>';
    } else if (snap.isEstimated) {
      statusLabel = getBoutLiveBadgeHtml('estimated', { order: snap.currentOrder }) +
        ' <span>메인카드 진행 추정 (약 <strong>#' + escHtml(snap.currentOrder || total) + '</strong> · 확정 LIVE 미지정)</span>';
    } else {
      statusLabel = getBoutLiveBadgeHtml('upcoming') + ' <span>0 / ' + total + '경기 종료 · 대회 시작 대기</span>';
    }

    var metaTxt = '';
    if (snap.updatedBy) {
      metaTxt = '전 PIN 동기화 · ' + escHtml(snap.updatedBy);
    } else if (snap.mode === 'prelim' || snap.mode === 'estimated') {
      metaTxt = '결과 입력 패널에서 1클릭 LIVE 지정 가능';
    } else if (snap.source && snap.source.indexOf('espn') >= 0) {
      metaTxt = 'ESPN 자동 연동';
    } else if (snap.confirmedAny) {
      metaTxt = '확정 진행 상태';
    } else if (opts.emptyNote) {
      metaTxt = escHtml(opts.emptyNote);
    }

    return (
      '<div class="' + wrapCls + '" data-bnbc-live-bar="v207">' +
        '<div class="bnbc-live-summary-top">' +
          '<div class="bnbc-live-summary-text">' + statusLabel + '</div>' +
          (metaTxt ? '<span class="bnbc-live-summary-meta">' + metaTxt + '</span>' : '') +
        '</div>' +
        '<div class="bnbc-live-track" role="progressbar" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + snap.finalCount + '">' +
          '<div class="bnbc-live-seg-final" style="width:' + finalPct + '%"></div>' +
          (livePct > 0 ? '<div class="bnbc-live-seg-live" style="width:' + livePct + '%"></div>' : '') +
          (estPct > 0 ? '<div class="bnbc-live-seg-est" style="width:' + estPct + '%"></div>' : '') +
          (prelimPct > 0 ? '<div class="bnbc-live-seg-est" style="width:' + prelimPct + '%"></div>' : '') +
        '</div>' +
      '</div>'
    );
  }

  injectStyles();

  return {
    VERSION: '201',
    LIVE_META_KEY: LIVE_META_KEY,
    DEFAULT_CARD_ORDER: DEFAULT_CARD_ORDER,
    DEFAULT_EST_MINUTES_PER_BOUT: DEFAULT_EST_MINUTES_PER_BOUT,
    DEFAULT_PRELIM_MINUTES_PER_BOUT: DEFAULT_PRELIM_MINUTES_PER_BOUT,
    normStatus: normStatus,
    injectStyles: injectStyles,
    extractLiveMeta: extractLiveMeta,
    resolveMainCardStartMs: resolveMainCardStartMs,
    estimateBoutState: estimateBoutState,
    getNextBoutId: getNextBoutId,
    resolveBoutStatuses: resolveBoutStatuses,
    applyLiveToggle: applyLiveToggle,
    getBoutLiveBadgeHtml: getBoutLiveBadgeHtml,
    renderBoutGaugeHtml: renderBoutGaugeHtml,
    renderEventProgressBar: renderEventProgressBar
  };
});
