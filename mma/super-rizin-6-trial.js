/* ============================================================================
 * BNBC v207 · 일회성 시험 승부예측: 초 RIZIN.6 (Super RIZIN 6)
 * 대회: 2026-12-31 (목) 13:00 KST · 나고야 반테린 돔
 * 마감: 2026-12-31T04:00:00Z (13:00 KST) 자동 잠금
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BNBC_SUPER_RIZIN_6_TRIAL = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var EVENT_ID = 'super-rizin-6-20261231';
  var EVENT_TITLE = '초 RIZIN.6 (Super RIZIN 6 · 師走の尾張名古屋下剋上祭り)';
  var EVENT_VENUE = '일본 나고야 반테린 돔';
  var DEADLINE_ISO = '2026-12-31T04:00:00Z'; // 2026-12-31 13:00 KST
  var DEADLINE_MS = Date.parse(DEADLINE_ISO);
  var PRELIM_COUNT = 10; // 총 18경기 중 오프닝·언더카드 10경기
  var MAIN_CARD_START_ISO = '2026-12-31T16:30:00+09:00'; // 메인 8경기 시작 추정 시각
  var CARD_ORDER = 'bottom_to_top'; // #8 → #7 → ... → #1 역순 상향 진행
  var LOCAL_KEY = 'bnbc_sr6_trial_v190_state';

  var MEMBERS = [
    'Pado', '루피', '검은 수염', '은제츠쿠', '격잘알수스타',
    '격읽녀', '냥냥펀치', 'IRON TURTLE', '눈떵이', '상훈'
  ];

  var METHODS = ['DEC', 'T/KO', 'SUB'];

  // 공개 배당 검증 완료 (Stake.com, TonyBet, Oddschecker — 팬투표 배당 제외)
  var BOUTS = [
    {
      id: 'sr6_1',
      order: 1,
      cardLabel: '메인이벤트 · 페더급 타이틀전',
      fighterA: { name: '라자발리 샤이둘라예프', odds: 1.18 },
      fighterB: { name: '아키모토 쿄마', odds: 4.40 },
      oddsSource: 'Stake.com',
      oddsUrl: 'https://stake.com/sports/mma/rizin-ff',
      isMainEvent: true,
      bottomExclude: false,
      note: ''
    },
    {
      id: 'sr6_2',
      order: 2,
      cardLabel: '코메인이벤트 · 밴텀급 타이틀전',
      fighterA: { name: '대니 사바텔로', odds: 1.66 },
      fighterB: { name: '이리스벡 틸레노프', odds: 2.14 },
      oddsSource: 'TonyBet',
      oddsUrl: 'https://tonybet.lv/en/prematch/mma',
      isMainEvent: false,
      bottomExclude: false,
      note: ''
    },
    {
      id: 'sr6_3',
      order: 3,
      cardLabel: '페더급',
      fighterA: { name: '스즈키 치히로', odds: 1.34 },
      fighterB: { name: 'YA-MAN (스기야마 렌)', odds: 3.00 },
      oddsSource: 'Stake.com',
      oddsUrl: 'https://stake.com/sports/mma/rizin-ff',
      isMainEvent: false,
      bottomExclude: false,
      note: ''
    },
    {
      id: 'sr6_4',
      order: 4,
      cardLabel: '아오키 은퇴전',
      fighterA: { name: '아오키 신야', odds: 2.09 },
      fighterB: { name: '사쿠라바 타이세이', odds: 1.66 },
      oddsSource: 'Stake.com',
      oddsUrl: 'https://stake.com/sports/mma/rizin-ff',
      isMainEvent: false,
      bottomExclude: false,
      note: ''
    },
    {
      id: 'sr6_5',
      order: 5,
      cardLabel: '헤비급 GP 결승',
      fighterA: { name: '스다리오 츠요시', odds: 3.25 },
      fighterB: { name: '킹 에도크폴로', odds: 1.32 },
      oddsSource: 'Oddschecker (25+ 북메이커)',
      oddsUrl: 'https://www.oddschecker.com/ufc-mma/rizin',
      isMainEvent: false,
      bottomExclude: false,
      note: ''
    },
    {
      id: 'sr6_6',
      order: 6,
      cardLabel: '여자 슈퍼아톰급 · 하단 3번 (올탑독 제외)',
      fighterA: { name: '오시마 사오리', odds: 5.80 },
      fighterB: { name: '나탈리아 쿠지우티나', odds: 1.10 },
      oddsSource: 'Stake.com',
      oddsUrl: 'https://stake.com/sports/mma/rizin-ff',
      isMainEvent: false,
      bottomExclude: true,
      note: '올탑독 시 상세결과 보너스 제외'
    },
    {
      id: 'sr6_7',
      order: 7,
      cardLabel: '페더급 · 하단 2번 (올탑독 제외)',
      fighterA: { name: '클레베르 코이케', odds: 1.32 },
      fighterB: { name: '야스이 휴마', odds: 3.10 },
      oddsSource: 'Stake.com',
      oddsUrl: 'https://stake.com/sports/mma/rizin-ff',
      isMainEvent: false,
      bottomExclude: true,
      note: '올탑독 시 상세결과 보너스 제외'
    },
    {
      id: 'sr6_8',
      order: 8,
      cardLabel: '페더급 · 하단 1번 (올탑독 제외)',
      fighterA: { name: '부가르 카라모프', odds: 1.32 },
      fighterB: { name: '미츠이 슌키', odds: 3.20 },
      oddsSource: 'TonyBet',
      oddsUrl: 'https://tonybet.lv/en/prematch/mma',
      isMainEvent: false,
      bottomExclude: true,
      note: '카라모프 계체 실패 150.0lb · 올탑독 시 상세결과 보너스 제외'
    }
  ];

  function normKey(v) {
    return String(v || '').toLowerCase().replace(/[\s_]+/g, '').trim();
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // 공식 규칙(v193): 배당 3.0배 이상 차이 나는 경기 중 대회당 최다 배당 격차 딱 1경기만 슈퍼언더독/슈퍼업셋 지정
  function getEventSuperUpsetBoutId(oddsOverrides) {
    var bestId = null;
    var bestRatio = -1;
    var bestOrder = 999999;
    for (var i = 0; i < BOUTS.length; i++) {
      var b = BOUTS[i];
      var ov = (oddsOverrides && oddsOverrides[b.id]) || null;
      if (ov && ov.mode === 'neutral') continue;
      var eligible = false;
      var ratio = 1;
      if (ov && (ov.fav === 'A' || ov.fav === 'B')) {
        if (ov.superdog) {
          eligible = true;
          var oaOv = ov.oddsA != null ? Number(ov.oddsA) : b.fighterA.odds;
          var obOv = ov.oddsB != null ? Number(ov.oddsB) : b.fighterB.odds;
          if (oaOv > 0 && obOv > 0 && Math.abs(oaOv - obOv) >= 1e-6) {
            ratio = Math.max(oaOv, obOv) / Math.min(oaOv, obOv);
          } else {
            ratio = 3.0;
          }
        }
      } else {
        var oA = b.fighterA.odds;
        var oB = b.fighterB.odds;
        if (oA != null && oB != null && oA > 0 && oB > 0 && Math.abs(oA - oB) >= 1e-6) {
          ratio = Math.max(oA, oB) / Math.min(oA, oB);
          if (ratio >= 3.0) eligible = true;
        }
      }
      if (!eligible) continue;
      var rFixed = Number(ratio.toFixed(6));
      if (rFixed > bestRatio || (rFixed === bestRatio && b.order < bestOrder)) {
        bestRatio = rFixed;
        bestOrder = b.order;
        bestId = b.id;
      }
    }
    return bestId;
  }

  function getBoutOddsInfo(bout, oddsOverrides) {
    var ov = (oddsOverrides && oddsOverrides[bout.id]) || null;
    var superBoutId = getEventSuperUpsetBoutId(oddsOverrides);
    var isThisBoutSuper = (bout.id === superBoutId);
    if (ov && ov.mode === 'neutral') {
      return { roleA: 'neutral', roleB: 'neutral', ratio: 1, oddsA: null, oddsB: null, labelA: '중립', labelB: '중립', isOverride: true, isSuperBout: false };
    }
    if (ov && (ov.fav === 'A' || ov.fav === 'B')) {
      var oAov = ov.oddsA != null ? Number(ov.oddsA) : bout.fighterA.odds;
      var oBov = ov.oddsB != null ? Number(ov.oddsB) : bout.fighterB.odds;
      var ratioOv = (oAov > 0 && oBov > 0 && Math.abs(oAov - oBov) >= 1e-6)
        ? Number((Math.max(oAov, oBov) / Math.min(oAov, oBov)).toFixed(2))
        : (ov.superdog ? 3.0 : 1.5);
      var isASuper = isThisBoutSuper && !!ov.superdog && ov.fav === 'B';
      var isBSuper = isThisBoutSuper && !!ov.superdog && ov.fav === 'A';
      return {
        roleA: ov.fav === 'A' ? 'top' : (isASuper ? 'super' : 'dog'),
        roleB: ov.fav === 'B' ? 'top' : (isBSuper ? 'super' : 'dog'),
        ratio: ratioOv,
        oddsA: oAov,
        oddsB: oBov,
        labelA: ov.fav === 'A' ? '탑독' : (isASuper ? '슈퍼언더독' : '언더독'),
        labelB: ov.fav === 'B' ? '탑독' : (isBSuper ? '슈퍼언더독' : '언더독'),
        isOverride: true,
        isSuperBout: isASuper || isBSuper
      };
    }

    var oA = bout.fighterA.odds;
    var oB = bout.fighterB.odds;
    if (oA == null || oB == null || oA <= 0 || oB <= 0) {
      return { roleA: 'neutral', roleB: 'neutral', ratio: 1, oddsA: oA, oddsB: oB, labelA: '배당 미확인(중립)', labelB: '배당 미확인(중립)', isOverride: false, isSuperBout: false };
    }
    if (Math.abs(oA - oB) < 1e-6) {
      return { roleA: 'neutral', roleB: 'neutral', ratio: 1, oddsA: oA, oddsB: oB, labelA: '중립', labelB: '중립', isOverride: false, isSuperBout: false };
    }
    var fav = oA < oB ? 'A' : 'B';
    var ratio = fav === 'A' ? (oB / oA) : (oA / oB);
    var isSuper = isThisBoutSuper && ratio >= 3.0;
    return {
      roleA: fav === 'A' ? 'top' : (isSuper ? 'super' : 'dog'),
      roleB: fav === 'B' ? 'top' : (isSuper ? 'super' : 'dog'),
      ratio: Number(ratio.toFixed(2)),
      oddsA: oA,
      oddsB: oB,
      labelA: fav === 'A' ? '탑독' : (isSuper ? '슈퍼언더독' : '언더독'),
      labelB: fav === 'B' ? '탑독' : (isSuper ? '슈퍼언더독' : '언더독'),
      isOverride: false,
      isSuperBout: isSuper
    };
  }

  function isLockedAt(nowMs) {
    return (typeof nowMs === 'number' ? nowMs : Date.now()) >= DEADLINE_MS;
  }

  function formatCountdown(nowMs) {
    var diff = DEADLINE_MS - (typeof nowMs === 'number' ? nowMs : Date.now());
    if (diff <= 0) return '마감 완료 (13:00 KST 잠금)';
    var totalSec = Math.floor(diff / 1000);
    var h = Math.floor(totalSec / 3600);
    var m = Math.floor((totalSec % 3600) / 60);
    var s = totalSec % 60;
    function pad(n) { return n < 10 ? '0' + n : String(n); }
    return pad(h) + ':' + pad(m) + ':' + pad(s) + ' 남음';
  }

  function computeEditDiff(initialPicks, candidatePicks) {
    var winnerEdits = 0;
    var methodEdits = 0;
    var winnerChangedBouts = [];
    var methodChangedBouts = [];
    for (var i = 0; i < BOUTS.length; i++) {
      var bid = BOUTS[i].id;
      var init = (initialPicks && initialPicks[bid]) || {};
      var cand = (candidatePicks && candidatePicks[bid]) || {};
      if (init.winner !== cand.winner) {
        winnerEdits++;
        winnerChangedBouts.push(bid);
      }
      if (init.method !== cand.method) {
        methodEdits++;
        methodChangedBouts.push(bid);
      }
    }
    return {
      winnerEdits: winnerEdits,
      methodEdits: methodEdits,
      winnerChangedBouts: winnerChangedBouts,
      methodChangedBouts: methodChangedBouts,
      allowed: winnerEdits <= 1 && methodEdits <= 1
    };
  }

  // 블라인드 마스킹 (마감 전 타 유저 픽 숨김, 본인 픽만 공개 / 마감 후 전체 공개)
  function maskSubmissionsForViewer(submissions, viewerNickname, nowMs) {
    var locked = isLockedAt(nowMs);
    var vKey = normKey(viewerNickname);
    return (Array.isArray(submissions) ? submissions : []).map(function (s) {
      var sKey = normKey(s.member_id || s.nickname);
      var isSelf = !!(vKey && sKey === vKey);
      return {
        member_id: s.member_id || sKey,
        nickname: s.nickname || s.member_id,
        submitted: !!s.submitted || !!s.picks,
        submitted_at: s.submitted_at || s.updated_at || null,
        updated_at: s.updated_at || null,
        winner_edits: Number(s.winner_edits || 0),
        method_edits: Number(s.method_edits || 0),
        is_self: isSelf,
        picks: (locked || isSelf) ? (s.picks || null) : null,
        initial_picks: isSelf ? (s.initial_picks || s.picks || null) : null
      };
    });
  }

  function methodBonus(method) {
    if (method === 'DEC') return 1;
    if (method === 'T/KO') return 2;
    if (method === 'SUB') return 3;
    return 0;
  }

  function scoreMemberPick(picks, results, oddsOverrides) {
    var resMap = results || {};
    var settledCount = 0;
    var hits = 0;
    var methodHits = 0;
    var excludedMethodHits = 0;
    var underdogPicks = 0;
    var underdogHits = 0;
    var superUpsetHits = 0;
    var mainHit = false;
    var finishHits = 0;
    var hitMethods = { DEC: 0, 'T/KO': 0, SUB: 0 };

    // 1) 올탑독 판정: 8경기 모두 탑독(fav) 선택 시 하단 1·2·3경기(6·7·8번) 상세 보너스 제외
    var anyDogPick = false;
    var allKnownSides = true;
    for (var i = 0; i < BOUTS.length; i++) {
      var b = BOUTS[i];
      var pk = picks && picks[b.id];
      var oi = getBoutOddsInfo(b, oddsOverrides);
      var role = pk && pk.winner === 'A' ? oi.roleA : (pk && pk.winner === 'B' ? oi.roleB : 'neutral');
      if (role === 'dog' || role === 'super') {
        anyDogPick = true;
        underdogPicks++;
      } else if (role === 'neutral') {
        allKnownSides = false;
      }
    }
    var isAllTopdog = allKnownSides && !anyDogPick;

    var basePoints = 0;
    var methodPoints = 0;
    var boutDetails = {};

    for (var j = 0; j < BOUTS.length; j++) {
      var bout = BOUTS[j];
      var pick = picks && picks[bout.id];
      var res = resMap[bout.id];
      var odds = getBoutOddsInfo(bout, oddsOverrides);
      var detail = {
        boutId: bout.id,
        settled: false,
        winnerHit: false,
        methodHit: false,
        methodExcludedByTopdog: false,
        role: pick && pick.winner === 'A' ? odds.roleA : (pick && pick.winner === 'B' ? odds.roleB : 'neutral'),
        points: 0,
        superUpset: false
      };

      if (res && (res.winner === 'A' || res.winner === 'B') && pick && (pick.winner === 'A' || pick.winner === 'B')) {
        settledCount++;
        detail.settled = true;
        if (pick.winner === res.winner) {
          hits++;
          detail.winnerHit = true;
          basePoints += 3;
          detail.points += 3;
          if (bout.isMainEvent) mainHit = true;
          if (detail.role === 'dog' || detail.role === 'super') {
            underdogHits++;
          }
          if (detail.role === 'super') {
            superUpsetHits++;
            detail.superUpset = true;
          }
          if (res.method && METHODS.indexOf(res.method) >= 0 && pick.method === res.method) {
            methodHits++;
            detail.methodHit = true;
            if (isAllTopdog && bout.bottomExclude) {
              detail.methodExcludedByTopdog = true;
              excludedMethodHits++;
            } else {
              var mb = methodBonus(res.method);
              methodPoints += mb;
              detail.points += mb;
              hitMethods[res.method] = (hitMethods[res.method] || 0) + 1;
              if (res.method === 'T/KO' || res.method === 'SUB') finishHits++;
            }
          }
        }
      }
      boutDetails[bout.id] = detail;
    }

    // 2) 언더독 적중 보너스 (2개 2점, 3개 3점, ...)
    var underdogBonus = underdogHits >= 2 ? underdogHits : 0;

    // 3) 슈퍼업셋 보너스 (배당 3.0배+ 최다 격차 대회당 최대 1경기 적중 시 +3점)
    var superUpsetBonus = Math.min(1, superUpsetHits) * 3;

    // 4) 올킬 / 하이퍼 올킬
    var allKillBonus = (settledCount === BOUTS.length && hits === BOUTS.length) ? 3 : 0;
    var hyperAllKillBonus = (allKillBonus > 0 && methodHits === BOUTS.length && finishHits >= 1) ? 5 : 0;

    // 5) 상세 결과 콤보 보너스 (5·6 판정: 업적 X / 7 판정: 업적 O)
    var comboBonus = 0;
    var comboBadges = [];
    var dCnt = hitMethods.DEC || 0;
    var kCnt = hitMethods['T/KO'] || 0;
    var sCnt = hitMethods.SUB || 0;
    var totalValidMethod = dCnt + kCnt + sCnt;

    if (kCnt === 0 && sCnt === 0) {
      if (dCnt >= 7) { comboBonus = 4; comboBadges.push({ label: '클린 탭 (7 판정)', ach: true, pts: 4 }); }
      else if (dCnt === 6) { comboBonus = 3; comboBadges.push({ label: '미드 탭 (6 판정 · 업적 X)', ach: false, pts: 3 }); }
      else if (dCnt === 5) { comboBonus = 2; comboBadges.push({ label: '탭 (5 판정 · 업적 X)', ach: false, pts: 2 }); }
    } else if (dCnt > 0 && kCnt > 0 && sCnt > 0) {
      if (totalValidMethod >= 7) { comboBonus = 7; comboBadges.push({ label: '갓 뱅 (7 트리플)', ach: true, pts: 7 }); }
      else if (totalValidMethod === 6) { comboBonus = 5; comboBadges.push({ label: '킬 뱅 (6 트리플)', ach: true, pts: 5 }); }
      else if (totalValidMethod === 5) { comboBonus = 3; comboBadges.push({ label: '핫 뱅 (5 트리플)', ach: true, pts: 3 }); }
    } else if (dCnt > 0 && kCnt > 0) {
      if (totalValidMethod >= 7) { comboBonus = 4; comboBadges.push({ label: '엘리트 콜 (7 더블)', ach: true, pts: 4 }); }
      else if (totalValidMethod === 6) { comboBonus = 3; comboBadges.push({ label: '베테랑 콜 (6 더블)', ach: true, pts: 3 }); }
      else if (totalValidMethod === 5) { comboBonus = 2; comboBadges.push({ label: '에이스 콜 (5 더블)', ach: true, pts: 2 }); }
    } else if (dCnt > 0 && sCnt > 0) {
      if (totalValidMethod >= 7) { comboBonus = 4; comboBadges.push({ label: '오메가 붐 (7 더블)', ach: true, pts: 4 }); }
      else if (totalValidMethod === 6) { comboBonus = 3; comboBadges.push({ label: '이모탈 붐 (6 더블)', ach: true, pts: 3 }); }
      else if (totalValidMethod === 5) { comboBonus = 2; comboBadges.push({ label: '레귤러 붐 (5 더블)', ach: true, pts: 2 }); }
    }

    var totalPoints = basePoints + methodPoints + underdogBonus + superUpsetBonus + allKillBonus + hyperAllKillBonus + comboBonus;

    return {
      totalPoints: totalPoints,
      basePoints: basePoints,
      methodPoints: methodPoints,
      underdogBonus: underdogBonus,
      superUpsetBonus: superUpsetBonus,
      allKillBonus: allKillBonus,
      hyperAllKillBonus: hyperAllKillBonus,
      comboBonus: comboBonus,
      comboBadges: comboBadges,
      settledCount: settledCount,
      hits: hits,
      methodHits: methodHits,
      excludedMethodHits: excludedMethodHits,
      underdogPicks: underdogPicks,
      underdogHits: underdogHits,
      superUpsetHits: superUpsetHits,
      mainHit: mainHit,
      isAllTopdog: isAllTopdog,
      boutDetails: boutDetails
    };
  }

  // 5단계 타이브레이커: 총점 → 적중 수 → 언더독 적중 수 → 상세 적중 수 → 메인 이벤트 적중 → 무승부
  function compareScored(a, b) {
    if (b.score.totalPoints !== a.score.totalPoints) return b.score.totalPoints - a.score.totalPoints;
    if (b.score.hits !== a.score.hits) return b.score.hits - a.score.hits;
    if (b.score.underdogHits !== a.score.underdogHits) return b.score.underdogHits - a.score.underdogHits;
    if (b.score.methodHits !== a.score.methodHits) return b.score.methodHits - a.score.methodHits;
    if ((b.score.mainHit ? 1 : 0) !== (a.score.mainHit ? 1 : 0)) return (b.score.mainHit ? 1 : 0) - (a.score.mainHit ? 1 : 0);
    return 0;
  }

  function scoreAllMembers(submissions, results, oddsOverrides) {
    var rows = (Array.isArray(submissions) ? submissions : [])
      .filter(function (s) { return !!s.picks; })
      .map(function (s) {
        return {
          member_id: s.member_id,
          nickname: s.nickname,
          picks: s.picks,
          score: scoreMemberPick(s.picks, results, oddsOverrides)
        };
      });
    rows.sort(compareScored);
    for (var i = 0; i < rows.length; i++) {
      if (i > 0 && compareScored(rows[i - 1], rows[i]) === 0) {
        rows[i].rank = rows[i - 1].rank;
        rows[i].isTie = true;
        rows[i - 1].isTie = true;
      } else {
        rows[i].rank = i + 1;
        rows[i].isTie = false;
      }
    }
    return rows;
  }

  /* ========================================================================
   * 브라우저 UI · Supabase RPC 연동 (미배포 시 localStorage 폴백)
   * ======================================================================== */
  var state = {
    sourceMode: 'loading', // 'supabase' | 'local'
    submissions: [],
    results: {},
    oddsOverrides: {},
    draft: {},
    adminOpen: false,
    adminDraftResults: {},
    adminDraftOdds: {},
    timerId: null,
    statusMsg: '',
    statusType: 'info',
    loaded: false,
    livePollId: null,
    autoBouts: []
  };

  function getLiveTracker() {
    if (typeof window !== 'undefined' && window.BNBC_LIVE_TRACKER) return window.BNBC_LIVE_TRACKER;
    return null;
  }

  function getAutoBoutsForEvent() {
    try {
      var storeAuto = (typeof window !== 'undefined' && window.BNBC_TRIAL_AUTO_RESULTS) ? window.BNBC_TRIAL_AUTO_RESULTS : null;
      if (!storeAuto) return [];
      var ev = storeAuto[EVENT_ID] || (Array.isArray(storeAuto.events) ? storeAuto.events.find(function (e) { return e && e.eventId === EVENT_ID; }) : null);
      return (ev && Array.isArray(ev.bouts)) ? ev.bouts : [];
    } catch (e) {
      return [];
    }
  }

  function getLiveSnapshot(nowMs) {
    var lt = getLiveTracker();
    if (!lt) {
      return { statuses: {}, detailById: {}, liveBoutId: '', estimatedBoutId: '', isEstimated: false, confirmedAny: false, finalCount: 0, liveCount: 0, totalCount: BOUTS.length, currentOrder: null, mode: 'upcoming' };
    }
    return lt.resolveBoutStatuses(BOUTS, {
      results: state.results || {},
      autoBouts: (state.autoBouts && state.autoBouts.length) ? state.autoBouts : getAutoBoutsForEvent(),
      eventStartMs: DEADLINE_MS,
      prelimCount: PRELIM_COUNT,
      mainCardStartIso: MAIN_CARD_START_ISO,
      cardOrder: CARD_ORDER,
      nowMs: nowMs != null ? nowMs : Date.now()
    });
  }

  function toggleLiveBout(boutId) {
    var auth = getAuth();
    if (!auth) {
      setStatus('LIVE 지정은 PIN 인증 후 사용할 수 있습니다.', 'warn');
      renderAll();
      return;
    }
    var lt = getLiveTracker();
    if (!lt) return;
    var nextResults = lt.applyLiveToggle(state.results || {}, boutId, {
      updatedBy: auth.name || auth.nickname || '',
      updatedAt: new Date().toISOString(),
      source: 'manual',
      markPreviousFinal: true
    });
    var nextOdds = JSON.parse(JSON.stringify(state.oddsOverrides || {}));
    var nextMeta = lt.extractLiveMeta(nextResults);
    var toggledLabel = nextMeta.liveBoutId
      ? ('#' + (BOUTS.findIndex(function (x) { return x.id === nextMeta.liveBoutId; }) + 1) + ' LIVE 지정 완료! (전 PIN 유저 실시간 동기화)')
      : 'LIVE 지정 해제 완료';

    // v207: sanitize non-score outcomes (NC/DRAW/OFF) & ensure manualOverride/locked flags
    for (var bi = 0; bi < BOUTS.length; bi++) {
      var bidKey = BOUTS[bi].id;
      var entry = nextResults[bidKey];
      if (!entry || !entry.winner) continue;
      if (isNonScoreWinner(entry.winner)) {
        entry.method = '';
      }
      if (entry.manualOverride === true || entry.locked === true) {
        entry.manualOverride = true;
        entry.locked = true;
        entry.sourceType = 'manual';
      }
    }

    if (state.sourceMode === 'supabase') {
      var live = window.BNBC_SUPABASE_LIVE;
      fetch(live.url + '/rest/v1/rpc/set_bnbc_manual_results_v200', {
        method: 'POST',
        headers: live.getHeaders(),
        body: JSON.stringify({
          p_event_id: EVENT_ID,
          p_nickname: auth.name || auth.nickname,
          p_pin: auth.pin,
          p_results: nextResults,
          p_odds_overrides: nextOdds
        })
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (!res || !res.ok) {
            setStatus((res && res.error) || 'LIVE 상태 저장 실패', 'err');
            renderAll();
            return;
          }
          state.results = nextResults;
          state.adminDraftResults = JSON.parse(JSON.stringify(nextResults));
          setStatus(toggledLabel, 'ok');
          fetchStatusFromServer();
        })
        .catch(function (e) {
          setStatus('LIVE 상태 저장 오류: ' + e.message, 'err');
          renderAll();
        });
      return;
    }

    var local = readLocalStore();
    local.results = nextResults;
    local.oddsOverrides = nextOdds;
    writeLocalStore(local);
    state.results = nextResults;
    state.adminDraftResults = JSON.parse(JSON.stringify(nextResults));
    setStatus(toggledLabel + ' (로컬 임시 모드)', 'ok');
    renderAll();
  }

  function getAuth() {
    var live = (typeof window !== 'undefined') ? window.BNBC_SUPABASE_LIVE : null;
    if (live && typeof live.getAuthenticatedMember === 'function') {
      return live.getAuthenticatedMember();
    }
    return null;
  }

  function isPadoAuth(auth) {
    if (!auth) return false;
    var nick = String(auth.name || auth.nickname || '').trim().toLowerCase().replace(/[\s_]+/g, '');
    return nick === 'pado';
  }

  function isNonScoreWinner(w) {
    return w === 'NC' || w === 'DRAW' || w === 'OFF';
  }

  function formatResultBadgeText(res, bout) {
    if (!res || !res.winner) return '';
    if (res.winner === 'NC') return 'NC (무효 · 채점 제외)';
    if (res.winner === 'DRAW') return '무승부 (채점 제외)';
    if (res.winner === 'OFF') return '취소/OFF (채점 제외)';
    var wName = res.winner === 'A' ? bout.fighterA.name : bout.fighterB.name;
    return wName + (res.method ? ' (' + res.method + ')' : '');
  }

  function ensureMatrixStyle() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById('sr6-matrix-css-v207')) return;
    var st = document.createElement('style');
    st.id = 'sr6-matrix-css-v207';
    st.textContent =
      '.sr6-matrix-table{min-width:940px;border-collapse:separate;border-spacing:0;}' +
      '.sr6-matrix-table td.sr6-bout-col{font-weight:800;white-space:nowrap;vertical-align:top;min-width:210px;}' +
      '.sr6-res-sub{margin-top:4px;font-size:0.68rem;font-weight:700;line-height:1.3;color:#334155;white-space:normal;max-width:255px;}' +
      '.sr6-res-sub.is-void{color:#64748b;}' +
      '.sr6-res-sub .sr6-lock-ico{margin-left:3px;font-size:0.66rem;vertical-align:middle;}' +
      '.sr6-dog-tag{display:inline-block;margin-left:4px;padding:1px 5px;border-radius:999px;background:#dbeafe;color:#1d4ed8;font-size:0.61rem;font-weight:800;vertical-align:middle;}' +
      '.sr6-dog-tag.is-super{background:#f3e8ff;color:#7e22ce;}' +
      '.pb-cell-chip.is-void{background:#f1f5f9 !important;border:1px dashed #cbd5e1 !important;color:#64748b !important;box-shadow:none !important;}' +
      '.pb-cell-chip.is-void span{color:#64748b !important;}' +
      '.pb-cell-chip.is-miss{opacity:0.78;}' +
      '.sr6-cell-pts{margin-top:3px;font-size:0.67rem;font-weight:900;line-height:1.15;display:inline-flex;align-items:center;gap:3px;padding:1px 6px;border-radius:999px;}' +
      '.sr6-cell-pts.is-hit{background:#dcfce7;color:#15803d;}' +
      '.sr6-cell-pts.is-zero{background:#f1f5f9;color:#94a3b8;}' +
      '.sr6-cell-pts.is-void{background:#e2e8f0;color:#475569;}' +
      '.sr6-cell-pts-sub{font-size:0.57rem;font-weight:700;color:#475569;line-height:1.1;margin-top:1px;letter-spacing:-0.01em;}' +
      '.sr6-matrix-foot td{background:#f8fafc;border-top:2px solid #cbd5e1;padding:8px 6px;font-size:0.76rem;font-weight:800;vertical-align:middle;}' +
      '.sr6-matrix-foot .sr6-tot-pts{font-size:0.86rem;font-weight:900;color:#1d4ed8;line-height:1.15;}' +
      '.sr6-matrix-foot .sr6-tot-sub{font-size:0.61rem;font-weight:700;color:#64748b;margin-top:2px;line-height:1.15;white-space:nowrap;}' +
      '@media (max-width:640px){' +
        '.sr6-matrix-table{min-width:860px;}' +
        '.sr6-matrix-table td.sr6-bout-col{min-width:185px;}' +
        '.sr6-res-sub{font-size:0.64rem;max-width:200px;}' +
      '}';
    document.head.appendChild(st);
  }

  function cleanNoteForDisplay(note, winner) {
    var s = String(note || '').trim();
    if (!s) return '';
    if (winner === 'NC') {
      s = s.replace(/^NC\s*(?:\(무효\)|무효)\s*/i, '');
      s = s.replace(/^\((.*)\)$/, '$1').trim();
    }
    return s;
  }

  function formatMatrixResultMeta(res, bout, oddsOverrides) {
    if (!res || !res.winner) {
      return { hasResult: false, isVoid: false, isLocked: false, isUnderdogWin: false, isSuperWin: false, text: '', note: '', winnerShort: '', method: '' };
    }
    var isLocked = (res.manualOverride === true || res.locked === true);
    var w = res.winner;
    if (isNonScoreWinner(w)) {
      var n = cleanNoteForDisplay(res.note, w);
      var txt = '';
      if (w === 'NC') txt = '결과: NC · 무효' + (n ? ' (' + n + ')' : '');
      else if (w === 'DRAW') txt = '결과: 무승부' + (n ? ' · ' + n : '');
      else txt = '결과: 취소(OFF)' + (n ? ' · ' + n : '');
      return { hasResult: true, isVoid: true, isLocked: isLocked, isUnderdogWin: false, isSuperWin: false, text: txt, note: n, winnerShort: w, method: '' };
    }
    var oi = getBoutOddsInfo(bout, oddsOverrides);
    var wRole = w === 'A' ? oi.roleA : (w === 'B' ? oi.roleB : 'neutral');
    var isUnderdogWin = (wRole === 'dog' || wRole === 'super');
    var isSuperWin = (wRole === 'super');
    var wFull = w === 'A' ? bout.fighterA.name : bout.fighterB.name;
    var wShort = wFull.split(' ')[0];
    var method = res.method ? String(res.method).trim() : '';
    var noteClean = String(res.note || '').trim();
    if (isUnderdogWin && noteClean) {
      noteClean = noteClean.replace(/\s*[·•]\s*언더독/g, '').replace(/\s*\(언더독\)/g, '').trim();
    }
    var parts = ['결과: ' + wShort + (method ? ' ' + method : '')];
    if (noteClean) parts.push(noteClean);
    return {
      hasResult: true,
      isVoid: false,
      isLocked: isLocked,
      isUnderdogWin: isUnderdogWin,
      isSuperWin: isSuperWin,
      text: parts.join(' · '),
      note: noteClean,
      winnerShort: wShort,
      method: method
    };
  }

  function getMatrixCellScoreInfo(pick, res, detail) {
    if (!res || !res.winner) {
      return { stateCls: '', badgeCls: '', badgeText: '', subText: '', points: 0 };
    }
    if (isNonScoreWinner(res.winner)) {
      return { stateCls: ' is-void', badgeCls: 'is-void', badgeText: '제외', subText: '', points: 0 };
    }
    if (detail && detail.winnerHit) {
      if (detail.methodHit && !detail.methodExcludedByTopdog) {
        var mb = methodBonus(res.method);
        var pts = 3 + mb;
        return {
          stateCls: ' is-hit',
          badgeCls: 'is-hit',
          badgeText: '+' + pts,
          subText: '승3+' + res.method + mb,
          points: pts
        };
      }
      if (detail.methodHit && detail.methodExcludedByTopdog) {
        return {
          stateCls: ' is-hit',
          badgeCls: 'is-hit',
          badgeText: '+3',
          subText: '승3·상세제외',
          points: 3
        };
      }
      return {
        stateCls: ' is-hit',
        badgeCls: 'is-hit',
        badgeText: '+3',
        subText: '승3',
        points: 3
      };
    }
    return { stateCls: ' is-miss', badgeCls: 'is-zero', badgeText: '0', subText: '', points: 0 };
  }

  function buildMatrixViewModel(submissions, results, oddsOverrides) {
    var scored = scoreAllMembers(submissions, results, oddsOverrides);
    var scoreByNick = {};
    scored.forEach(function (row) {
      scoreByNick[normKey(row.nickname)] = row;
    });
    var rows = BOUTS.map(function (b) {
      var oi = getBoutOddsInfo(b, oddsOverrides);
      var res = (results && results[b.id]) || null;
      var resMeta = formatMatrixResultMeta(res, b, oddsOverrides);
      var cells = MEMBERS.map(function (m) {
        var s = (Array.isArray(submissions) ? submissions : []).find(function (x) { return normKey(x.nickname) === normKey(m); });
        if (!s) return { nickname: m, kind: 'empty' };
        if (!s.picks) return { nickname: m, kind: 'blind' };
        var pk = s.picks[b.id];
        if (!pk) return { nickname: m, kind: 'empty' };
        var scRow = scoreByNick[normKey(m)];
        var det = scRow && scRow.score && scRow.score.boutDetails ? scRow.score.boutDetails[b.id] : null;
        var scoreInfo = getMatrixCellScoreInfo(pk, res, det);
        var role = pk.winner === 'A' ? oi.roleA : oi.roleB;
        var name = pk.winner === 'A' ? b.fighterA.name : b.fighterB.name;
        return {
          nickname: m,
          kind: 'pick',
          role: role,
          fighterShort: name.split(' ')[0],
          method: pk.method,
          scoreInfo: scoreInfo
        };
      });
      return { bout: b, resMeta: resMeta, cells: cells };
    });
    var hasAnyResult = BOUTS.some(function (b) { return !!(results && results[b.id] && results[b.id].winner); });
    var totals = MEMBERS.map(function (m) {
      var scRow = scoreByNick[normKey(m)];
      if (!scRow || !scRow.score) return { nickname: m, hasScore: false };
      var sc = scRow.score;
      var boutSum = sc.basePoints + sc.methodPoints;
      var bonusSum = sc.underdogBonus + sc.superUpsetBonus + sc.allKillBonus + sc.hyperAllKillBonus + sc.comboBonus;
      return {
        nickname: m,
        hasScore: true,
        rank: scRow.rank,
        totalPoints: sc.totalPoints,
        boutSum: boutSum,
        bonusSum: bonusSum,
        hits: sc.hits,
        settledCount: sc.settledCount,
        isAllTopdog: sc.isAllTopdog
      };
    });
    return { rows: rows, totals: totals, hasAnyResult: hasAnyResult };
  }

  function readLocalStore() {
    try {
      var raw = localStorage.getItem(LOCAL_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { if (typeof console !== 'undefined' && console.warn) console.warn('[BNBC] sr6 localStorage read failed:', e); }
    return { submissions: [], results: {}, oddsOverrides: {} };
  }

  function writeLocalStore(obj) {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(obj)); } catch (e) { if (typeof console !== 'undefined' && console.warn) console.warn('[BNBC] sr6 localStorage write failed:', e); }
  }

  function getDraftForAuth(auth) {
    var out = {};
    var mine = auth ? state.submissions.find(function (s) { return normKey(s.nickname) === normKey(auth.name || auth.nickname); }) : null;
    for (var i = 0; i < BOUTS.length; i++) {
      var bid = BOUTS[i].id;
      var saved = mine && mine.picks && mine.picks[bid];
      var cur = state.draft[bid];
      out[bid] = {
        winner: (cur && cur.winner) || (saved && saved.winner) || '',
        method: (cur && cur.method) || (saved && saved.method) || ''
      };
    }
    return out;
  }

  function setStatus(msg, type) {
    state.statusMsg = msg || '';
    state.statusType = type || 'info';
  }

  function fetchStatusFromServer() {
    var live = (typeof window !== 'undefined') ? window.BNBC_SUPABASE_LIVE : null;
    var auth = getAuth();
    if (!live || !live.url || typeof live.getHeaders !== 'function') {
      var local = readLocalStore();
      state.sourceMode = 'local';
      state.results = local.results || {};
      state.oddsOverrides = local.oddsOverrides || {};
      state.submissions = maskSubmissionsForViewer(local.submissions || [], auth ? auth.name : '', Date.now());
      state.loaded = true;
      renderAll();
      return Promise.resolve();
    }

    return fetch(live.url + '/rest/v1/rpc/list_bnbc_trial_status', {
      method: 'POST',
      headers: live.getHeaders(),
      body: JSON.stringify({
        p_event_id: EVENT_ID,
        p_viewer_nickname: auth ? (auth.name || auth.nickname) : null,
        p_viewer_pin: auth ? auth.pin : null
      })
    })
      .then(function (r) {
        if (!r.ok) throw new Error('RPC HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        if (!data || !data.ok) throw new Error((data && data.error) || 'RPC error');
        state.sourceMode = 'supabase';
        state.results = data.results || {};
        state.oddsOverrides = data.odds_overrides || {};
        state.submissions = Array.isArray(data.submissions) ? data.submissions : [];
        state.loaded = true;
        renderAll();
      })
      .catch(function () {
        var local = readLocalStore();
        state.sourceMode = 'local';
        state.results = local.results || {};
        state.oddsOverrides = local.oddsOverrides || {};
        state.submissions = maskSubmissionsForViewer(local.submissions || [], auth ? auth.name : '', Date.now());
        state.loaded = true;
        renderAll();
      });
  }

  function submitMyPicks() {
    var auth = getAuth();
    if (!auth) {
      setStatus('먼저 상단 또는 픽 제출 탭에서 4자리 PIN으로 로그인해 주세요.', 'warn');
      renderAll();
      return;
    }
    if (isLockedAt(Date.now())) {
      setStatus('제출 마감(2026-12-31 13:00 KST)이 지나 신규 제출 및 수정이 잠겼습니다.', 'err');
      renderAll();
      return;
    }
    var draft = getDraftForAuth(auth);
    for (var i = 0; i < BOUTS.length; i++) {
      var b = BOUTS[i];
      var d = draft[b.id];
      if (!d || (d.winner !== 'A' && d.winner !== 'B') || METHODS.indexOf(d.method) < 0) {
        setStatus((i + 1) + '경기 승자와 상세 결과(DEC/T/KO/SUB)를 모두 선택해 주세요.', 'warn');
        renderAll();
        return;
      }
    }

    var mine = state.submissions.find(function (s) { return normKey(s.nickname) === normKey(auth.name || auth.nickname); });
    if (mine && mine.initial_picks) {
      var diff = computeEditDiff(mine.initial_picks, draft);
      if (!diff.allowed) {
        setStatus('확정 후 수정은 승자 1개 · 상세결과 1개까지만 가능합니다. (현재 변경: 승자 ' + diff.winnerEdits + '개 / 상세 ' + diff.methodEdits + '개)', 'err');
        renderAll();
        return;
      }
    }

    if (state.sourceMode === 'supabase') {
      var live = window.BNBC_SUPABASE_LIVE;
      fetch(live.url + '/rest/v1/rpc/upsert_bnbc_trial_pick', {
        method: 'POST',
        headers: live.getHeaders(),
        body: JSON.stringify({
          p_event_id: EVENT_ID,
          p_nickname: auth.name || auth.nickname,
          p_pin: auth.pin,
          p_picks: draft
        })
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (!res || !res.ok) {
            setStatus((res && res.error) || '제출 저장에 실패했습니다.', 'err');
            renderAll();
            return;
          }
          state.draft = {};
          setStatus('서버 제출 완료! (승자 수정 ' + res.winner_edits + '/1 · 상세 수정 ' + res.method_edits + '/1)', 'ok');
          fetchStatusFromServer();
        })
        .catch(function (e) {
          setStatus('통신 오류로 저장하지 못했습니다: ' + e.message, 'err');
          renderAll();
        });
      return;
    }

    // localStorage fallback
    var local = readLocalStore();
    var mKey = normKey(auth.name || auth.nickname);
    var idx = -1;
    for (var k = 0; k < (local.submissions || []).length; k++) {
      if (normKey(local.submissions[k].member_id || local.submissions[k].nickname) === mKey) { idx = k; break; }
    }
    var nowIso = new Date().toISOString();
    var wEd = 0, mEd = 0;
    if (idx >= 0) {
      var prev = local.submissions[idx];
      var ed = computeEditDiff(prev.initial_picks || prev.picks, draft);
      if (!ed.allowed) {
        setStatus('확정 후 수정은 승자 1개 · 상세결과 1개까지만 가능합니다.', 'err');
        renderAll();
        return;
      }
      wEd = ed.winnerEdits;
      mEd = ed.methodEdits;
      prev.picks = draft;
      prev.winner_edits = wEd;
      prev.method_edits = mEd;
      prev.updated_at = nowIso;
    } else {
      local.submissions.push({
        member_id: mKey,
        nickname: auth.name || auth.nickname,
        submitted: true,
        picks: draft,
        initial_picks: JSON.parse(JSON.stringify(draft)),
        winner_edits: 0,
        method_edits: 0,
        submitted_at: nowIso,
        updated_at: nowIso
      });
    }
    writeLocalStore(local);
    state.draft = {};
    state.submissions = maskSubmissionsForViewer(local.submissions, auth.name || auth.nickname, Date.now());
    setStatus('로컬 임시 저장 완료 (SQL 실행 후 실시간 서버 동기화 활성화) · 승자 수정 ' + wEd + '/1 · 상세 수정 ' + mEd + '/1', 'ok');
    renderAll();
  }

  function saveAdminResults() {
    var auth = getAuth();
    if (!isPadoAuth(auth)) {
      setStatus('Pado 전용 기능입니다. 다른 계정은 수동 결과를 저장할 수 없습니다.', 'err');
      renderAll();
      return;
    }
    var nextResults = JSON.parse(JSON.stringify(state.adminDraftResults || {}));
    // v199 P1: Preserve latest __live metadata so saving bout results never overwrites another user's 1-click LIVE toggle
    var latestLive = (state.results && typeof state.results.__live === 'object') ? state.results.__live : null;
    if (latestLive) {
      var draftLive = (nextResults.__live && typeof nextResults.__live === 'object') ? nextResults.__live : {};
      var latestTs = Date.parse(latestLive.updatedAt || '') || 0;
      var draftTs = Date.parse(draftLive.updatedAt || '') || 0;
      if (!nextResults.__live || latestTs >= draftTs) {
        nextResults.__live = JSON.parse(JSON.stringify(latestLive));
      }
    }
    var nextOdds = JSON.parse(JSON.stringify(state.adminDraftOdds || {}));

    if (state.sourceMode === 'supabase') {
      var live = window.BNBC_SUPABASE_LIVE;
      fetch(live.url + '/rest/v1/rpc/set_bnbc_trial_results', {
        method: 'POST',
        headers: live.getHeaders(),
        body: JSON.stringify({
          p_event_id: EVENT_ID,
          p_nickname: auth.name || auth.nickname,
          p_pin: auth.pin,
          p_results: nextResults,
          p_odds_overrides: nextOdds
        })
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (!res || !res.ok) {
            setStatus((res && res.error) || '결과 저장 실패', 'err');
            renderAll();
            return;
          }
          state.adminOpen = false;
          setStatus('공식 결과 · 배당 오버라이드 저장 완료! 전 유저 점수가 자동 정산되었습니다.', 'ok');
          fetchStatusFromServer();
        })
        .catch(function (e) {
          setStatus('결과 저장 오류: ' + e.message, 'err');
          renderAll();
        });
      return;
    }

    var local = readLocalStore();
    local.results = nextResults;
    local.oddsOverrides = nextOdds;
    writeLocalStore(local);
    state.results = nextResults;
    state.oddsOverrides = nextOdds;
    state.adminOpen = false;
    setStatus('로컬 결과 저장 및 자동 정산 완료! (SQL 배포 후 전 유저 실시간 반영)', 'ok');
    renderAll();
  }

  function roleBadgeHtml(role, label, odds) {
    var cls = role === 'top' ? 'oc-pill topdog' : (role === 'super' ? 'oc-pill superdog' : (role === 'dog' ? 'oc-pill underdog' : 'oc-pill'));
    var extra = role === 'neutral' ? ' style="background:#f1f5f9;color:#475569;border:1px solid #cbd5e1;"' : '';
    var oTxt = odds != null ? ' ' + Number(odds).toFixed(2) : '';
    return '<span class="' + cls + '"' + extra + '>' + escHtml(label + oTxt) + '</span>';
  }

  function renderBanner() {
    var el = document.getElementById('bnbc-sr6-trial-banner');
    if (!el) return;
    var locked = isLockedAt(Date.now());
    var count = state.submissions.length;
    var snap = getLiveSnapshot(Date.now());
    var lt = getLiveTracker();
    var bannerLiveBadge = (lt && snap.liveBoutId)
      ? lt.getBoutLiveBadgeHtml('live', snap.detailById[snap.liveBoutId])
      : ((lt && snap.isPrelimInProgress) ? lt.getBoutLiveBadgeHtml('prelim')
        : ((lt && snap.isEstimated) ? lt.getBoutLiveBadgeHtml('estimated', { order: snap.currentOrder }) : ''));
    el.innerHTML =
      '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0;">' +
        '<span style="font-size:0.74rem;font-weight:900;padding:3px 9px;border-radius:999px;background:' + (locked ? '#475569' : '#dc2626') + ';color:#fff;letter-spacing:0.02em;">' +
          (locked ? '마감 · 공개' : '오늘 13:00 마감') +
        '</span>' +
        '<div style="display:flex;flex-direction:column;gap:2px;">' +
          '<strong style="font-size:0.95rem;color:#fff;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">🔥 일회성 시험 예측 · 초 RIZIN.6 (8경기) ' + bannerLiveBadge + '</strong>' +
          '<span style="font-size:0.77rem;color:#e2e8f0;">나고야 반테린 돔 · ' + count + '/10명 제출 · <span id="sr6-banner-cd" style="color:#fde047;font-weight:800;">' + escHtml(formatCountdown(Date.now())) + '</span></span>' +
        '</div>' +
      '</div>' +
      '<button type="button" id="sr6-banner-goto" style="padding:8px 14px;border-radius:10px;border:1px solid rgba(254,240,138,0.65);background:#f59e0b;color:#111827;font-size:0.81rem;font-weight:900;cursor:pointer;white-space:nowrap;">' +
        (locked ? '결과 · 10인 픽보드 보기 →' : '8경기 픽 제출하기 →') +
      '</button>';
    var btn = document.getElementById('sr6-banner-goto');
    if (btn) {
      btn.onclick = function () {
        var tab = document.querySelector('#main-tabs .tab-btn[data-tab="sr6trial"]');
        if (tab) tab.click();
        var panel = document.getElementById('panel-sr6trial');
        if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    }
  }

  function renderPanel() {
    var root = document.getElementById('panel-sr6trial');
    if (!root) return;
    var auth = getAuth();
    var locked = isLockedAt(Date.now());
    var draft = getDraftForAuth(auth);
    var mine = auth ? state.submissions.find(function (s) { return normKey(s.nickname) === normKey(auth.name || auth.nickname); }) : null;
    var diff = (mine && mine.initial_picks) ? computeEditDiff(mine.initial_picks, draft) : { winnerEdits: 0, methodEdits: 0, allowed: true };
    var scored = scoreAllMembers(state.submissions, state.results, state.oddsOverrides);
    var lt = getLiveTracker();
    var liveSnap = getLiveSnapshot(Date.now());
    var liveProgressBarHtml = lt ? lt.renderEventProgressBar({ bouts: BOUTS, snapshot: liveSnap }) : '';

    var memberChips = MEMBERS.map(function (name) {
      var s = state.submissions.find(function (x) { return normKey(x.nickname) === normKey(name); });
      var submitted = !!s;
      var isSelf = auth && normKey(auth.name || auth.nickname) === normKey(name);
      return '<div style="padding:8px 10px;border-radius:10px;border:1px solid ' + (submitted ? '#86efac' : '#e2e8f0') + ';background:' + (submitted ? '#f0fdf4' : '#ffffff') + ';display:flex;flex-direction:column;gap:2px;">' +
        '<span style="font-size:0.78rem;font-weight:800;color:#0f172a;">' + escHtml(name) + (isSelf ? ' (나)' : '') + '</span>' +
        '<span style="font-size:0.71rem;font-weight:700;color:' + (submitted ? '#15803d' : '#64748b') + ';">' + (submitted ? '제출 완료 ✅' : '미제출') + '</span>' +
      '</div>';
    }).join('');

    var boutRows = BOUTS.map(function (b) {
      var oi = getBoutOddsInfo(b, state.oddsOverrides);
      var d = draft[b.id] || { winner: '', method: '' };
      var res = state.results[b.id] || null;
      var resTxt = (res && res.winner)
        ? '<div style="margin-top:4px;font-size:0.72rem;font-weight:800;color:' + (isNonScoreWinner(res.winner) ? '#b45309' : '#047857') + ';">' +
            (res.manualOverride ? '🔒 수동 확정: ' : '공식 결과: ') + escHtml(formatResultBadgeText(res, b)) +
            (res.note ? ' · ' + escHtml(res.note) : '') +
          '</div>'
        : '';

      function pickBtn(side, fighter, role, label, odds) {
        var sel = d.winner === side;
        var cls = 'qp-btn' + (sel ? ' selected' : '') + (role === 'top' ? ' role-fav' : (role === 'super' ? ' role-super' : (role === 'dog' ? ' role-dog' : '')));
        var ratioNote = (role === 'super') ? ' · ' + oi.ratio + 'x' : '';
        return '<button type="button" class="' + cls + '" data-sr6-win="' + b.id + ':' + side + '"' + (locked ? ' disabled' : '') + ' style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">' +
          '<strong>' + escHtml(fighter.name) + '</strong>' +
          '<span style="font-size:0.68rem;font-weight:700;">' + escHtml(label + (odds != null ? ' ' + Number(odds).toFixed(2) : '') + ratioNote) + '</span>' +
        '</button>';
      }

      var methodBtns = METHODS.map(function (m) {
        var sel = d.method === m;
        return '<button type="button" class="seg-btn' + (sel ? ' active' : '') + '" data-sr6-m="' + b.id + ':' + m + '"' + (locked ? ' disabled' : '') + '>' + escHtml(m) + '</button>';
      }).join('');

      var bStatus = (liveSnap.statuses && liveSnap.statuses[b.id]) || 'upcoming';
      var bDetail = (liveSnap.detailById && liveSnap.detailById[b.id]) || { order: b.order };
      var rowLiveCls = bStatus === 'live' ? 'bnbc-bout-is-live' : (bStatus === 'estimated' ? 'bnbc-bout-is-estimated' : (bStatus === 'final' ? 'bnbc-bout-is-final' : ''));
      var bStatusBadge = lt ? (' ' + lt.getBoutLiveBadgeHtml(bStatus, bDetail)) : '';
      var bGauge = lt ? lt.renderBoutGaugeHtml(bStatus) : '';
      return '<tr class="' + rowLiveCls + '" data-bout-id="' + escHtml(b.id) + '" data-fighter-a="' + escHtml(b.fighterA.name) + '" data-fighter-b="' + escHtml(b.fighterB.name) + '">' +
        '<td class="center" style="font-weight:900;">' + b.order + '</td>' +
        '<td>' +
          '<div style="font-size:0.74rem;font-weight:800;color:#475569;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">' + escHtml(b.cardLabel) + (b.isMainEvent ? ' <span class="tag-pill rose">MAIN</span>' : '') + (b.bottomExclude ? ' <span class="tag-pill amber">올탑독 제외</span>' : '') + bStatusBadge + '</div>' +
          '<div style="font-weight:800;color:#0f172a;margin-top:2px;">' + escHtml(b.fighterA.name) + ' <span class="muted">vs</span> ' + escHtml(b.fighterB.name) + '</div>' +
          (b.note ? '<div style="font-size:0.71rem;color:#b45309;font-weight:700;margin-top:2px;">※ ' + escHtml(b.note) + '</div>' : '') +
          resTxt +
          bGauge +
        '</td>' +
        '<td><div style="display:flex;flex-wrap:wrap;gap:6px;">' +
          pickBtn('A', b.fighterA, oi.roleA, oi.labelA, oi.oddsA) +
          pickBtn('B', b.fighterB, oi.roleB, oi.labelB, oi.oddsB) +
        '</div></td>' +
        '<td><div style="display:flex;flex-wrap:wrap;gap:4px;">' + methodBtns + '</div></td>' +
        '<td style="font-size:0.72rem;color:#475569;">' +
          '<div>' + roleBadgeHtml(oi.roleA, oi.labelA, oi.oddsA) + ' ' + roleBadgeHtml(oi.roleB, oi.labelB, oi.oddsB) + '</div>' +
          '<div style="margin-top:3px;"><a href="' + escHtml(b.oddsUrl) + '" target="_blank" rel="noopener noreferrer">' + escHtml(b.oddsSource) + ' ↗</a>' + (oi.isOverride ? ' <span class="tag-pill">운영자 지정</span>' : '') + '</div>' +
        '</td>' +
      '</tr>';
    }).join('');

    // 공개 매트릭스 (마감 후 자동 공개, 마감 전에는 본인 픽만 표시) · v207 가독성 업그레이드
    var matrixHtml = '';
    if (locked || state.submissions.some(function (s) { return !!s.picks; })) {
      ensureMatrixStyle();
      var vm = buildMatrixViewModel(state.submissions, state.results, state.oddsOverrides);
      var headCols = MEMBERS.map(function (m) { return '<th class="center">' + escHtml(m) + '</th>'; }).join('');
      var bodyRows = vm.rows.map(function (mr) {
        var b = mr.bout;
        var rm = mr.resMeta;
        var cells = mr.cells.map(function (c) {
          if (c.kind === 'empty') return '<td class="center muted">—</td>';
          if (c.kind === 'blind') return '<td class="center"><span class="tag-pill emerald">제출 ✅</span></td>';
          var roleCls = c.role === 'top' ? 'role-top' : (c.role === 'super' ? 'role-super' : (c.role === 'dog' ? 'role-dog' : 'role-neutral'));
          var si = c.scoreInfo;
          var scoreHtml = '';
          if (si && si.badgeText) {
            scoreHtml = '<span class="sr6-cell-pts ' + si.badgeCls + '">' + escHtml(si.badgeText) + '</span>' +
              (si.subText ? '<span class="sr6-cell-pts-sub">' + escHtml(si.subText) + '</span>' : '');
          }
          return '<td><div class="pb-cell-chip ' + roleCls + (si ? si.stateCls : '') + '">' +
            '<span>' + escHtml(c.fighterShort) + '</span>' +
            '<span style="font-size:0.62rem;">' + escHtml(c.method) + '</span>' +
            scoreHtml +
          '</div></td>';
        }).join('');
        var mSt = (liveSnap.statuses && liveSnap.statuses[b.id]) || 'upcoming';
        var mDet = (liveSnap.detailById && liveSnap.detailById[b.id]) || { order: b.order };
        var mRowCls = mSt === 'live' ? 'bnbc-bout-is-live' : (mSt === 'estimated' ? 'bnbc-bout-is-estimated' : (mSt === 'final' ? 'bnbc-bout-is-final' : ''));
        var mBadge = lt ? (' ' + lt.getBoutLiveBadgeHtml(mSt, mDet)) : '';
        var mGauge = (lt && (mSt === 'live' || mSt === 'estimated')) ? lt.renderBoutGaugeHtml(mSt) : '';
        var resSubHtml = '';
        if (rm.hasResult) {
          var dogBadge = rm.isUnderdogWin ? '<span class="sr6-dog-tag' + (rm.isSuperWin ? ' is-super' : '') + '">' + (rm.isSuperWin ? '슈퍼업셋' : '언더독') + '</span>' : '';
          var lockIco = rm.isLocked ? '<span class="sr6-lock-ico" title="수동 확정 잠금">🔒</span>' : '';
          resSubHtml = '<div class="sr6-res-sub' + (rm.isVoid ? ' is-void' : '') + '">' + escHtml(rm.text) + dogBadge + lockIco + '</div>';
        }
        return '<tr class="' + mRowCls + '"><td class="sr6-bout-col"><div>#' + b.order + ' ' + escHtml(b.fighterA.name.split(' ')[0]) + ' vs ' + escHtml(b.fighterB.name.split(' ')[0]) + mBadge + '</div>' + mGauge + resSubHtml + '</td>' + cells + '</tr>';
      }).join('');
      var footHtml = '';
      if (vm.hasAnyResult) {
        var footCells = vm.totals.map(function (t) {
          if (!t.hasScore) return '<td class="center muted">—</td>';
          var sub = t.bonusSum > 0 ? ('경기' + t.boutSum + '+보' + t.bonusSum) : ('적중 ' + t.hits + '/' + t.settledCount);
          return '<td class="center"><div class="sr6-tot-pts">' + t.totalPoints + '점</div><div class="sr6-tot-sub">' + escHtml(sub) + '</div></td>';
        }).join('');
        footHtml = '<tfoot class="sr6-matrix-foot"><tr><td class="sr6-bout-col"><div>합계 (보너스 포함)</div><div class="sr6-tot-sub">보너스는 대회 합산 기준</div></td>' + footCells + '</tr></tfoot>';
      }
      matrixHtml =
        '<div class="card">' +
          '<div class="card-head"><div><h2>' + (locked ? '10인 전체 픽보드 매트릭스 (자동 공개 완료)' : '내 픽 미리보기 · 블라인드 현황') + '</h2>' +
          '<p>' + (locked ? '13:00 KST 마감 이후 10인 전체 픽과 공식 결과·획득 점수가 공개되었습니다. (언더독·올킬·콤보 보너스는 대회 합산)' : '마감(13:00 KST) 전에는 본인 픽만 보이며, 타 멤버는 제출 완료 상태만 표시됩니다.') + '</p></div></div>' +
          '<div class="table-scroll"><table class="sr6-matrix-table"><thead><tr><th>대진</th>' + headCols + '</tr></thead><tbody>' + bodyRows + '</tbody>' + footHtml + '</table></div>' +
        '</div>';
    }

    // 실시간 정산 순위표 (결과 입력 시 자동 계산)
    var leaderboardHtml = '';
    if (BOUTS.some(function (b) { return state.results && state.results[b.id] && state.results[b.id].winner; }) && scored.length > 0) {
      var lbRows = scored.map(function (row) {
        var sc = row.score;
        var badges = [];
        if (sc.isAllTopdog) badges.push('<span class="tag-pill amber">올탑독(하단3 제외)</span>');
        if (sc.superUpsetHits > 0) badges.push('<span class="super-upset-badge">슈퍼업셋 ×' + sc.superUpsetHits + '</span>');
        if (sc.allKillBonus > 0) badges.push('<span class="tag-pill emerald">올킬 +3</span>');
        if (sc.hyperAllKillBonus > 0) badges.push('<span class="tag-pill rose">하이퍼올킬 +5</span>');
        sc.comboBadges.forEach(function (cb) { badges.push('<span class="tag-pill">' + escHtml(cb.label) + ' +' + cb.pts + '</span>'); });
        return '<tr>' +
          '<td class="center" style="font-weight:900;">' + row.rank + (row.isTie ? ' (동률)' : '') + '</td>' +
          '<td style="font-weight:800;">' + escHtml(row.nickname) + '</td>' +
          '<td class="num" style="font-weight:900;color:#1d4ed8;">' + sc.totalPoints + '점</td>' +
          '<td class="num">' + sc.hits + '/' + sc.settledCount + '</td>' +
          '<td class="num">' + sc.underdogHits + ' (+' + sc.underdogBonus + ')</td>' +
          '<td class="num">' + sc.methodHits + (sc.excludedMethodHits ? ' (제외 ' + sc.excludedMethodHits + ')' : '') + '</td>' +
          '<td>' + (badges.join(' ') || '<span class="muted">—</span>') + '</td>' +
        '</tr>';
      }).join('');
      leaderboardHtml =
        '<div class="card">' +
          '<div class="card-head"><div><h2>실시간 정산 순위표 (공식 BNBC 채점)</h2><p>동점 타이브레이커: 적중 수 → 언더독 적중 수 → 상세 적중 수 → 메인 이벤트 적중 → 무승부</p></div></div>' +
          '<div class="table-scroll"><table><thead><tr><th class="center">순위</th><th>멤버</th><th class="num">총점</th><th class="num">적중</th><th class="num">언더독</th><th class="num">상세</th><th>보너스 / 비고</th></tr></thead><tbody>' + lbRows + '</tbody></table></div>' +
        '</div>';
    }

    // 운영자 결과 입력 / 배당 지정 모달 인라인 섹션
    var adminHtml = '';
    if (state.adminOpen && isPadoAuth(auth)) {
      var adminRows = BOUTS.map(function (b) {
        var r = state.adminDraftResults[b.id] || {};
        var o = state.adminDraftOdds[b.id] || {};
        var isCurLive = (liveSnap.liveBoutId === b.id);
        var hasWinnerSide = (r.winner === 'A' || r.winner === 'B');
        var isLockedManual = (r.manualOverride === true || r.locked === true);
        return '<tr>' +
          '<td style="font-weight:800;">#' + b.order + ' ' + escHtml(b.fighterA.name) + ' vs ' + escHtml(b.fighterB.name) + '</td>' +
          '<td class="center"><button type="button" class="bnbc-live-toggle-btn' + (isCurLive ? ' is-active' : '') + '" data-sr6-live-toggle="' + b.id + '">' + (isCurLive ? '● LIVE 해제' : 'LIVE 지정') + '</button></td>' +
          '<td><select class="pick-select" data-sr6-res-w="' + b.id + '">' +
            '<option value=""' + (!r.winner ? ' selected' : '') + '>대기</option>' +
            '<option value="A"' + (r.winner === 'A' ? ' selected' : '') + '>A승 (' + escHtml(b.fighterA.name) + ')</option>' +
            '<option value="B"' + (r.winner === 'B' ? ' selected' : '') + '>B승 (' + escHtml(b.fighterB.name) + ')</option>' +
            '<option value="NC"' + (r.winner === 'NC' ? ' selected' : '') + '>NC (무효)</option>' +
            '<option value="DRAW"' + (r.winner === 'DRAW' ? ' selected' : '') + '>무승부</option>' +
            '<option value="OFF"' + (r.winner === 'OFF' ? ' selected' : '') + '>취소 (OFF)</option>' +
          '</select></td>' +
          '<td><select class="pick-select" data-sr6-res-m="' + b.id + '"' + (hasWinnerSide ? '' : ' disabled') + '>' +
            '<option value=""' + (!r.method ? ' selected' : '') + '>해당없음</option>' +
            '<option value="DEC"' + (r.method === 'DEC' ? ' selected' : '') + '>DEC</option>' +
            '<option value="T/KO"' + (r.method === 'T/KO' ? ' selected' : '') + '>T/KO</option>' +
            '<option value="SUB"' + (r.method === 'SUB' ? ' selected' : '') + '>SUB</option>' +
          '</select></td>' +
          '<td><input type="text" class="pick-select" style="width:120px;" data-sr6-res-note="' + b.id + '" value="' + escHtml(r.note || '') + '" placeholder="예: 1R 2:14" /></td>' +
          '<td class="center"><label style="font-size:0.72rem;font-weight:800;white-space:nowrap;"><input type="checkbox" data-sr6-res-lock="' + b.id + '"' + (isLockedManual ? ' checked' : '') + ' /> 잠금</label></td>' +
          '<td><select class="pick-select" data-sr6-ov="' + b.id + '"><option value="">기본 배당</option><option value="A"' + (o.fav === 'A' && !o.superdog ? ' selected' : '') + '>' + escHtml(b.fighterA.name) + ' 탑독</option><option value="B"' + (o.fav === 'B' && !o.superdog ? ' selected' : '') + '>' + escHtml(b.fighterB.name) + ' 탑독</option><option value="A_SUPER"' + (o.fav === 'A' && o.superdog ? ' selected' : '') + '>' + escHtml(b.fighterA.name) + ' 탑독(3x+)</option><option value="B_SUPER"' + (o.fav === 'B' && o.superdog ? ' selected' : '') + '>' + escHtml(b.fighterB.name) + ' 탑독(3x+)</option><option value="NEUTRAL"' + (o.mode === 'neutral' ? ' selected' : '') + '>중립</option></select></td>' +
        '</tr>';
      }).join('');
      adminHtml =
        '<div class="card" style="border:2px solid #f59e0b;background:#fffbeb;">' +
          '<div class="card-head"><div><h2>🔒 Pado 전용 수동 결과 입력 · 정산 / 자동 덮어쓰기 잠금</h2><p><strong>NC(무효) · 무승부 · 취소(OFF)</strong>는 채점에서 자동 제외됩니다. <strong>잠금</strong> 체크 시 <code>manualOverride: true</code> / <code>locked: true</code>가 저장되어 자동 크롤러가 덮어쓰지 않습니다. (기존 <code>__live</code> 게이지 상태 자동 보존)</p></div><button type="button" class="seg-btn" id="sr6-admin-close">닫기</button></div>' +
          '<div class="table-scroll"><table><thead><tr><th>경기</th><th class="center">LIVE</th><th>결과</th><th>상세 방식</th><th>메모(선택)</th><th class="center">수동 확정</th><th>배당 오버라이드</th></tr></thead><tbody>' + adminRows + '</tbody></table></div>' +
          '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px;"><button type="button" class="action-btn emerald" id="sr6-admin-save">결과 저장 &amp; 순위 재계산</button></div>' +
        '</div>';
    }

    var statusBanner = state.statusMsg
      ? '<div class="callout-note' + (state.statusType === 'err' ? ' warn' : '') + '" style="margin-bottom:10px;font-weight:700;">' + escHtml(state.statusMsg) + '</div>'
      : '';

    root.innerHTML =
      '<div class="card">' +
        '<div class="card-head">' +
          '<div>' +
            '<h2>🔥 일회성 시험 승부예측 · ' + escHtml(EVENT_TITLE) + '</h2>' +
            '<p>' + escHtml(EVENT_VENUE) + ' · 마감 <strong>2026-12-31 13:00 KST</strong> · 일괄 제출 후 <strong>승자 1개 / 상세결과 1개 수정</strong> 가능 · 마감 전 블라인드</p>' +
          '</div>' +
          '<div class="ctrl-group">' +
            '<span class="status-pill ' + (locked ? 'err' : 'warn') + '" id="sr6-panel-cd">' + escHtml(formatCountdown(Date.now())) + '</span>' +
            '<span class="status-pill ' + (state.sourceMode === 'supabase' ? 'ok' : 'muted') + '">' + (state.sourceMode === 'supabase' ? '실시간 서버 연동' : '로컬 임시 모드') + '</span>' +
            '<button type="button" class="seg-btn" id="sr6-refresh-btn">새로고침</button>' +
            (isPadoAuth(auth) ? '<button type="button" class="seg-btn" id="sr6-admin-btn" style="border-color:#f59e0b;color:#92400e;font-weight:900;">🔒 Pado 수동 결과 입력</button>' : '') +
          '</div>' +
        '</div>' +
        '<div class="odds-color-legend" style="margin:6px 0 10px;">' +
          '<span style="font-weight:800;">배당 색상:</span>' +
          '<span class="oc-pill topdog">빨강 · 탑독(정배)</span>' +
          '<span class="oc-pill underdog">파랑 · 언더독(역배)</span>' +
          '<span class="oc-pill superdog">보라 · 슈퍼언더독(3배+ · 대회당 최대 1경기)</span>' +
          '<span class="oc-pill superupset">적중 시 슈퍼업셋 +3점</span>' +
        '</div>' +
        liveProgressBarHtml +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(108px,1fr));gap:6px;margin-bottom:12px;">' + memberChips + '</div>' +
        statusBanner +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px;padding:10px 12px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;">' +
          '<div style="font-size:0.82rem;font-weight:700;color:#0f172a;">' +
            (auth ? ('인증 멤버: <strong>' + escHtml(auth.name || auth.nickname) + '</strong>' + (mine ? (' · 수정 사용: 승자 ' + diff.winnerEdits + '/1 · 상세 ' + diff.methodEdits + '/1') : ' · 아직 미제출')) : '제출하려면 먼저 <strong>전체 요약 · 랭킹</strong> 또는 <strong>픽 제출</strong> 탭에서 4자리 PIN 인증을 완료해 주세요.') +
          '</div>' +
          '<button type="button" class="action-btn emerald" id="sr6-submit-btn"' + (locked || !auth ? ' disabled' : '') + '>' +
            (locked ? '마감 완료 (잠금)' : (mine ? '수정 내용 저장 · 제출' : '8경기 일괄 제출')) +
          '</button>' +
        '</div>' +
        '<div class="table-scroll"><table><thead><tr><th class="center">#</th><th>대진 · 특이사항</th><th>승자 선택 (배당 색상 자동)</th><th>상세 결과</th><th>공개 배당 / 출처</th></tr></thead><tbody>' + boutRows + '</tbody></table></div>' +
        '<div class="note" style="margin-top:10px;"><strong>채점 규칙 요약:</strong> 적중 <code>3점</code> · <code>DEC +1</code> · <code>T/KO +2</code> · <code>SUB +3</code> · 언더독 적중 보너스(2개 2점, 3개 3점…) · 올킬 <code>+3</code> · 하이퍼 올킬 <code>+5</code> · 슈퍼업셋 <code>+3</code>(배당 3배+ 최다 격차 <strong>대회당 1경기</strong>: 초 RIZIN.6은 6번 오시마 사오리만 적용, 1번 아키모토 쿄마는 일반 언더독) · <strong>올탑독 시 하단 1·2·3번(6·7·8경기) 상세결과 보너스 제외</strong> · 5·6 판정(업적 X) / 7 판정(업적 O).</div>' +
      '</div>' +
      adminHtml +
      leaderboardHtml +
      matrixHtml;

    // Bind events
    root.querySelectorAll('[data-sr6-win]').forEach(function (btn) {
      btn.onclick = function () {
        var parts = btn.getAttribute('data-sr6-win').split(':');
        if (!state.draft[parts[0]]) state.draft[parts[0]] = {};
        state.draft[parts[0]].winner = parts[1];
        renderPanel();
      };
    });
    root.querySelectorAll('[data-sr6-m]').forEach(function (btn) {
      btn.onclick = function () {
        var parts = btn.getAttribute('data-sr6-m').split(':');
        if (!state.draft[parts[0]]) state.draft[parts[0]] = {};
        state.draft[parts[0]].method = parts[1];
        renderPanel();
      };
    });

    var submitBtn = document.getElementById('sr6-submit-btn');
    if (submitBtn) submitBtn.onclick = submitMyPicks;
    var refBtn = document.getElementById('sr6-refresh-btn');
    if (refBtn) refBtn.onclick = fetchStatusFromServer;
    var admBtn = document.getElementById('sr6-admin-btn');
    if (admBtn) {
      admBtn.onclick = function () {
        state.adminOpen = !state.adminOpen;
        state.adminDraftResults = JSON.parse(JSON.stringify(state.results || {}));
        state.adminDraftOdds = JSON.parse(JSON.stringify(state.oddsOverrides || {}));
        renderPanel();
      };
    }
    var admClose = document.getElementById('sr6-admin-close');
    if (admClose) admClose.onclick = function () { state.adminOpen = false; renderPanel(); };
    var admSave = document.getElementById('sr6-admin-save');
    if (admSave) admSave.onclick = saveAdminResults;

    root.querySelectorAll('[data-sr6-res-w]').forEach(function (sel) {
      sel.onchange = function () {
        var id = sel.getAttribute('data-sr6-res-w');
        if (!state.adminDraftResults[id]) state.adminDraftResults[id] = {};
        state.adminDraftResults[id].winner = sel.value;
        if (sel.value !== 'A' && sel.value !== 'B') {
          state.adminDraftResults[id].method = '';
        }
        renderPanel();
      };
    });
    root.querySelectorAll('[data-sr6-res-note]').forEach(function (inp) {
      inp.onchange = function () {
        var id = inp.getAttribute('data-sr6-res-note');
        if (!state.adminDraftResults[id]) state.adminDraftResults[id] = {};
        state.adminDraftResults[id].note = inp.value.trim();
      };
    });
    root.querySelectorAll('[data-sr6-res-lock]').forEach(function (cb) {
      cb.onchange = function () {
        var id = cb.getAttribute('data-sr6-res-lock');
        if (!state.adminDraftResults[id]) state.adminDraftResults[id] = {};
        state.adminDraftResults[id].manualOverride = Boolean(cb.checked);
        state.adminDraftResults[id].locked = Boolean(cb.checked);
      };
    });
    root.querySelectorAll('[data-sr6-res-m]').forEach(function (sel) {
      sel.onchange = function () {
        var id = sel.getAttribute('data-sr6-res-m');
        if (!state.adminDraftResults[id]) state.adminDraftResults[id] = {};
        state.adminDraftResults[id].method = sel.value;
      };
    });
    root.querySelectorAll('[data-sr6-live-toggle]').forEach(function (btn) {
      btn.onclick = function () {
        toggleLiveBout(btn.getAttribute('data-sr6-live-toggle'));
      };
    });
    root.querySelectorAll('[data-sr6-ov]').forEach(function (sel) {
      sel.onchange = function () {
        var id = sel.getAttribute('data-sr6-ov');
        if (!sel.value) delete state.adminDraftOdds[id];
        else if (sel.value === 'NEUTRAL') state.adminDraftOdds[id] = { mode: 'neutral' };
        else if (sel.value === 'A_SUPER') state.adminDraftOdds[id] = { fav: 'A', superdog: true };
        else if (sel.value === 'B_SUPER') state.adminDraftOdds[id] = { fav: 'B', superdog: true };
        else state.adminDraftOdds[id] = { fav: sel.value, superdog: false };
      };
    });
  }

  function renderAll() {
    renderBanner();
    renderPanel();
  }

  function init() {
    if (typeof document === 'undefined') return;
    renderAll();
    fetchStatusFromServer();
    function isSr6TabActive() {
      var panel = document.getElementById('panel-sr6trial');
      if (!panel) return false;
      if (panel.classList && typeof panel.classList.contains === 'function') {
        if (panel.classList.contains('active')) return true;
      }
      var btn = document.querySelector('#main-tabs .tab-btn[data-tab="sr6trial"]');
      return Boolean(btn && btn.classList && btn.classList.contains('active'));
    }
    if (!state.timerId) {
      state.timerId = setInterval(function () {
        if (typeof document !== 'undefined' && document.hidden) return;
        var nowMs = Date.now();
        var cdTxt = formatCountdown(nowMs);
        var bCd = document.getElementById('sr6-banner-cd');
        var pCd = document.getElementById('sr6-panel-cd');
        if (bCd) bCd.textContent = cdTxt;
        if (pCd) pCd.textContent = cdTxt;
        if (isLockedAt(nowMs) && state.timerId) {
          clearInterval(state.timerId);
          state.timerId = null;
        }
      }, 1000);
    }
    if (!state.livePollId) {
      state.livePollId = setInterval(function () {
        if (typeof document !== 'undefined' && (document.hidden || (document.visibilityState && document.visibilityState !== 'visible'))) return;
        if (!isSr6TabActive()) return;
        if (isLockedAt(Date.now()) && state.sourceMode === 'supabase') {
          fetchStatusFromServer();
        }
      }, 30000);
    }
    if (!state._visBound && typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      state._visBound = true;
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && isSr6TabActive() && isLockedAt(Date.now()) && state.sourceMode === 'supabase') {
          fetchStatusFromServer();
        }
      });
    }
    if (!state._resBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      state._resBound = true;
      window.addEventListener('bnbc:trial-results-updated', function () {
        state.autoBouts = getAutoBoutsForEvent();
        renderAll();
      });
    }
    var tabBtn = document.querySelector('#main-tabs .tab-btn[data-tab="sr6trial"]');
    if (tabBtn) {
      tabBtn.addEventListener('click', function () {
        fetchStatusFromServer();
      });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  return {
    EVENT_ID: EVENT_ID,
    EVENT_TITLE: EVENT_TITLE,
    DEADLINE_ISO: DEADLINE_ISO,
    DEADLINE_MS: DEADLINE_MS,
    PRELIM_COUNT: PRELIM_COUNT,
    MAIN_CARD_START_ISO: MAIN_CARD_START_ISO,
    CARD_ORDER: CARD_ORDER,
    MEMBERS: MEMBERS,
    BOUTS: BOUTS,
    getEventSuperUpsetBoutId: getEventSuperUpsetBoutId,
    getBoutOddsInfo: getBoutOddsInfo,
    isLockedAt: isLockedAt,
    formatCountdown: formatCountdown,
    computeEditDiff: computeEditDiff,
    maskSubmissionsForViewer: maskSubmissionsForViewer,
    scoreMemberPick: scoreMemberPick,
    scoreAllMembers: scoreAllMembers,
    mergeLatestLiveMeta: function (draftResults, latestResults) {
      var out = JSON.parse(JSON.stringify(draftResults || {}));
      var latestLive = (latestResults && typeof latestResults.__live === 'object') ? latestResults.__live : null;
      if (latestLive) {
        var draftLive = (out.__live && typeof out.__live === 'object') ? out.__live : {};
        var latestTs = Date.parse(latestLive.updatedAt || '') || 0;
        var draftTs = Date.parse(draftLive.updatedAt || '') || 0;
        if (!out.__live || latestTs >= draftTs) {
          out.__live = JSON.parse(JSON.stringify(latestLive));
        }
      }
      return out;
    },
    isPadoAuth: isPadoAuth,
    formatResultBadgeText: formatResultBadgeText,
    formatMatrixResultMeta: formatMatrixResultMeta,
    getMatrixCellScoreInfo: getMatrixCellScoreInfo,
    buildMatrixViewModel: buildMatrixViewModel,
    getLiveSnapshot: getLiveSnapshot,
    toggleLiveBout: toggleLiveBout,
    refresh: fetchStatusFromServer,
    renderAll: renderAll
  };
});
