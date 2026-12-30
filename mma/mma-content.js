/**
 * ============================================================================
 * MMA GYM MANAGER - MISSIONS, DRAMA EVENTS & SKILL LAB (mma/mma-content.js)
 * ============================================================================
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MMAContentEngine = factory(root);
  }
})(typeof self !== "undefined" ? self : this, function (root) {
  "use strict";

  const POCKETS = ["P1_ULTRA_CLOSE", "P2_CLOSE", "P3_MID_SHORT", "P4_MID_LONG"];
  const STAT_KEYS = ["STR", "SPD", "CRD", "BJJ", "WR", "POW", "CHN", "MNT"];

  const SKILL_LAB_CONFIG = {
    MAX_MOVES_PER_FIGHTER: 36,
    LEARN_COST_MANUAL_EXP: 12,
    LEARN_COST_CASH: 350,
    SIG_UPGRADE_MAX_LV: 5,
    SIG_UPGRADE_BASE_EXP: 10,
    SIG_UPGRADE_BASE_CASH: 300,
    SIG_SLOT2_TRAINING_REQ: 50,
    SIG_SLOT3_TRAINING_REQ: 75,
    POCKET_SHIFT_EXP: 20,
    POCKET_SHIFT_CASH: 600
  };

  // v165: 주간 퀴즈 미션 및 레벨별 1등 유지 보상 단일 기준 상수 (이곳만 수정하면 전체 반영)
  const QUIZ_WEEKLY_MISSION_REQ = {
    WM_QUIZ_PART1: 3,
    WM_QUIZ_PART2: 10
  };
  const QUIZ_LEVEL_CHAMP_MIN_SCORES_V167 = {
    1: 20000,
    2: 25000,
    3: 36000,
    4: 42000,
    5: 60000
  };
  const QUIZ_LEVEL_CHAMP_MIN_SCORE = 20000;
  function getQuizLevelChampMinScoreV167(level) {
    return Number(QUIZ_LEVEL_CHAMP_MIN_SCORES_V167[Number(level)] || QUIZ_LEVEL_CHAMP_MIN_SCORE);
  }
  const QUIZ_LEVEL_CHAMP_REWARDS = {
    1: { level: 1, tickets: 1, cashMan: 20,  label: "20만 원" },
    2: { level: 2, tickets: 1, cashMan: 30,  label: "30만 원" },
    3: { level: 3, tickets: 1, cashMan: 100, label: "100만 원" },
    4: { level: 4, tickets: 1, cashMan: 200, label: "200만 원" },
    5: { level: 5, tickets: 1, cashMan: 300, label: "300만 원" }
  };

  function claimQuizLevelChampionReward(account, prevWeekKey, level, levelStatus) {
    const lv = Number(level);
    const reward = QUIZ_LEVEL_CHAMP_REWARDS[lv];
    if (!reward) return { ok: false, message: "존재하지 않는 퀴즈 레벨입니다." };
    const wk = String(prevWeekKey || "").trim();
    if (!wk) return { ok: false, message: "정산 주차 정보가 없습니다." };

    account.claimedRewards = account.claimedRewards || {};
    const cKey = `QUIZ_LV1ST_${wk}_LV${lv}`;
    if (account.claimedRewards[cKey]) {
      return { ok: false, alreadyClaimed: true, grantedTickets: 0, grantedCashMan: 0, message: `이미 ${wk} 주 LV.${lv} 1등 보상을 수령했습니다.` };
    }

    const st = levelStatus || null;
    if (!st || st.ok !== true || st.state !== "ok") {
      return { ok: false, unverified: true, grantedTickets: 0, grantedCashMan: 0, message: "DB 확인 중 / 재연동 필요 — 서버 검증 후 다시 시도해 주세요." };
    }

    const minScore = Number(st.minScore != null ? st.minScore : getQuizLevelChampMinScoreV167(lv));
    const userBest = Math.max(0, Number(st.userBestScore || 0));
    if (!st.userIsFirst) {
      return { ok: false, notFirst: true, grantedTickets: 0, grantedCashMan: 0, message: `직전 주(${wk}) LV.${lv} 1등 기록이 아닙니다.` };
    }
    if (userBest < minScore) {
      return {
        ok: false,
        belowMinScore: true,
        minScore,
        userBestScore: userBest,
        grantedTickets: 0,
        grantedCashMan: 0,
        message: `최소 기준 점수(${minScore.toLocaleString()}점) 미달입니다 (내 기록 ${userBest.toLocaleString()}점).`
      };
    }

    account.tickets = (Number(account.tickets) || 0) + reward.tickets;
    account.cash = (Number(account.cash) || 0) + reward.cashMan;
    account.claimedRewards[cKey] = {
      type: "QUIZ_LV1ST",
      prevWeekKey: wk,
      level: lv,
      score: userBest,
      minScore,
      grantedTickets: reward.tickets,
      grantedCashMan: reward.cashMan,
      claimedAt: new Date().toISOString()
    };
    return {
      ok: true,
      level: lv,
      prevWeekKey: wk,
      grantedTickets: reward.tickets,
      grantedCashMan: reward.cashMan,
      totalTickets: account.tickets,
      totalCash: account.cash,
      reward
    };
  }

  const WEEKLY_TICKET_MISSIONS = [
    { id: "WM_QUIZ_PART1",   title: "격투 퀴즈 3문제 풀기 (1차)",       rewardTickets: 1, category: "QUIZ" },
    { id: "WM_QUIZ_PART2",   title: "격투 퀴즈 10문제 풀기 (2차)",      rewardTickets: 1, category: "QUIZ" },
    { id: "WM_CAMP_FULL",    title: "미출전 선수 전원 단련/재활 배정",  rewardTickets: 1, category: "CAMP" },
    { id: "WM_MEDIA_DONE",   title: "수요일 BB LIVE 사전 참가 신청 완료", rewardTickets: 1, category: "BB_LIVE" },
    { id: "WM_MATCH_FINISH", title: "수요일 BB LIVE 공식전 완주",          rewardTickets: 1, category: "MATCH" },
    { id: "WM_MATCH_WIN",    title: "수요일 BB LIVE 공식전 승리 달성",     rewardTickets: 1, category: "MATCH" },
    { id: "WM_MATCH_STOP",   title: "KO/TKO 또는 서브미션 피니시 승리", rewardTickets: 1, category: "MATCH" },
    { id: "WM_BONUS_CLEAR",  title: "관장 긴급 보너스 미션 성공",       rewardTickets: 2, category: "MATCH" }
  ];

  function claimWeeklyTicketMission(account, weekKey, missionId, gachaEngine, quizProgress) {
    const engine = gachaEngine || root.MMAGachaEngine;
    const def = WEEKLY_TICKET_MISSIONS.find(m => m.id === missionId);
    if (!def) return { ok: false, message: "존재하지 않는 미션입니다." };

    const uniqueKey = `${weekKey}_${missionId}`;
    const cKey = `MIS_${uniqueKey}`;
    account.claimedRewards = account.claimedRewards || {};
    if (account.claimedRewards[cKey]) {
      return { ok: false, alreadyClaimed: true, grantedTickets: 0, message: "이미 이번 주에 수령한 미션입니다.", mission: def };
    }

    // v165: QUIZ 미션은 반드시 서버 퀴즈 DB 검증 결과로만 수령 허용
    if (def.category === "QUIZ") {
      const req = QUIZ_WEEKLY_MISSION_REQ[missionId] || 3;
      const qp = quizProgress || null;
      if (!qp || qp.ok !== true || qp.state !== "ok") {
        return {
          ok: false,
          unverified: true,
          grantedTickets: 0,
          message: "DB 확인 중 / 재연동 필요 — 서버 퀴즈 기록 확인 후 다시 시도해 주세요.",
          mission: def
        };
      }
      const answered = Math.max(0, Number(qp.questionsAnswered || 0));
      if (answered < req) {
        return {
          ok: false,
          incomplete: true,
          required: req,
          current: answered,
          grantedTickets: 0,
          message: `이번 주 서버 퀴즈 기록이 부족합니다 (${answered}/${req}문제).`,
          mission: def
        };
      }
    }

    if (engine && typeof engine.grantMissionTicket === "function") {
      const res = engine.grantMissionTicket(account, uniqueKey, def.rewardTickets);
      return Object.assign(res, { mission: def });
    }

    account.tickets = (account.tickets || 0) + def.rewardTickets;
    account.claimedRewards[cKey] = { type: "MISSION", missionKey: uniqueKey, grantedTickets: def.rewardTickets };
    return { ok: true, grantedTickets: def.rewardTickets, totalTickets: account.tickets, mission: def };
  }

  const EMERGENCY_MATCH_MISSIONS = [
    { id: "EM_01_R1_FINISH",  title: "1라운드 번개 피니시",  desc: "1라운드 안에 KO/TKO 또는 서브미션으로 승리", rewardCash: 350, rewardTickets: 2, check: (res, side) => res.winner === side && (res.method === "KO/TKO" || res.method === "SUB") && res.finishRound === 1 },
    { id: "EM_02_KO_WIN",     title: "화끈한 넉아웃 승리",   desc: "KO/TKO로 경기 종료", rewardCash: 280, rewardTickets: 2, check: (res, side) => res.winner === side && res.method === "KO/TKO" },
    { id: "EM_03_SUB_WIN",    title: "완벽한 탭아웃",        desc: "서브미션으로 상대 탭 받아내기", rewardCash: 300, rewardTickets: 2, check: (res, side) => res.winner === side && res.method === "SUB" },
    { id: "EM_04_CLEAN_WIN",  title: "무결점 승리 (결장 0주)", desc: "부상 및 의무 결장 없이 승리", rewardCash: 260, rewardTickets: 2, check: (res, side) => res.winner === side && res.fighters[side].totalSuspensionWeeks === 0 },
    { id: "EM_05_CALF_HUNTER",title: "카프킥 해체 작업",     desc: "상대 종아리(CALF)에 누적 피해 20 이상 기록", rewardCash: 240, rewardTickets: 2, check: (res, side) => (res.fighters[side === "A" ? "B" : "A"].damageTaken.CALF || 0) >= 20 },
    { id: "EM_06_BODY_BREAKER",title: "바디 샷 집중 공략",   desc: "상대 복부(BODY)에 누적 피해 25 이상 기록", rewardCash: 240, rewardTickets: 2, check: (res, side) => (res.fighters[side === "A" ? "B" : "A"].damageTaken.BODY || 0) >= 25 },
    { id: "EM_07_TD_MASTER",  title: "레슬링 지배자",        desc: "경기 중 테이크다운 2회 이상 성공", rewardCash: 250, rewardTickets: 2, check: (res, side) => (res.fighters[side].statsLog.takedownsLanded || 0) >= 2 },
    { id: "EM_08_KNOCKDOWN",  title: "다운을 빼앗아라",      desc: "경기 중 유효 녹다운 1회 이상 기록 또는 KO 승리", rewardCash: 260, rewardTickets: 2, check: (res, side) => (res.fighters[side].statsLog.knockdowns || 0) >= 1 || (res.winner === side && res.method === "KO/TKO") },
    { id: "EM_09_SIG_SHOW",   title: "필살기 쇼케이스",      desc: "시그니처 기술을 경기 중 2회 이상 적중", rewardCash: 270, rewardTickets: 2, check: (res, side) => (res.fighters[side].statsLog.sigUsed || 0) >= 2 },
    { id: "EM_10_BLOOD_CUT",  title: "엘보우 출혈 유발",     desc: "상대 안면에 출혈(열상) 발생시키기", rewardCash: 300, rewardTickets: 2, check: (res, side) => Boolean(res.fighters[side === "A" ? "B" : "A"].bleeding) },
    { id: "EM_11_VOLUME_STORM",title: "볼륨 타격 폭풍",      desc: "경기 중 유효타 8회 이상 적중", rewardCash: 230, rewardTickets: 2, check: (res, side) => (res.fighters[side].statsLog.strikesLanded || 0) >= 8 },
    { id: "EM_12_FULL_SURVIVE",title: "강철 투혼 완주",      desc: "피니시당하지 않고 판정까지 완주", rewardCash: 180, rewardTickets: 2, check: (res) => res.method === "DEC" || res.method === "DRAW" }
  ];

  function evaluateEmergencyMission(missionId, matchResult, side = "A") {
    const m = EMERGENCY_MATCH_MISSIONS.find(x => x.id === missionId);
    if (!m || !matchResult) return { cleared: false, rewardCash: 0, rewardTickets: 0 };
    const cleared = Boolean(m.check(matchResult, side));
    return { mission: m, cleared, rewardCash: cleared ? m.rewardCash : 0, rewardTickets: cleared ? m.rewardTickets : 0 };
  }

  const TIER_PROMOTION = {
    ROOKIE:    { next: "CONTENDER", training: 25, wins: 2, finishes: 0, minElo: 1000, statBonus: 2, ticketReward: 5, label: "컨텐더 승급전" },
    CONTENDER: { next: "RANKER",    training: 50, wins: 5, finishes: 1, minElo: 1060, statBonus: 2, ticketReward: 5, label: "랭커 승급전" },
    RANKER:    { next: "WORLD",     training: 75, wins: 9, finishes: 3, minElo: 1140, statBonus: 3, ticketReward: 5, label: "월드클래스 돌파" },
    WORLD:     null
  };

  function checkPromotionEligible(fighter) {
    const req = TIER_PROMOTION[fighter.tier];
    if (!req) return { eligible: false, reason: "최고 티어입니다." };
    const okTrain = (fighter.training || 0) >= req.training;
    const okWins = (fighter.wins || 0) >= req.wins;
    const okFin = (fighter.finishes || 0) >= req.finishes;
    const okElo = (fighter.elo || 1000) >= req.minElo;
    return {
      eligible: okTrain && okWins && okFin && okElo, req,
      progress: {
        training: `${fighter.training || 0}/${req.training}`,
        wins: `${fighter.wins || 0}/${req.wins}`,
        finishes: `${fighter.finishes || 0}/${req.finishes}`,
        elo: `${fighter.elo || 1000}/${req.minElo}`
      }
    };
  }

  function executeTierPromotion(account, fighter) {
    const check = checkPromotionEligible(fighter);
    if (!check.eligible) return { ok: false, message: "승급 조건을 아직 충족하지 못했습니다.", progress: check.progress };
    const req = check.req;
    fighter.tier = req.next;
    const paCap = fighter.pa || 99;
    for (const k of STAT_KEYS) fighter.stats[k] = Math.min(paCap, (fighter.stats[k] || 50) + req.statBonus);
    if (typeof fighter.stats.MNT === "number") {
      fighter.mental = fighter.stats.MNT;
      if (fighter.extStats && typeof fighter.extStats === "object") fighter.extStats.MENTAL = fighter.stats.MNT;
    }
    account.tickets = (account.tickets || 0) + req.ticketReward;
    return {
      ok: true, newTier: req.next, statBonus: req.statBonus, ticketReward: req.ticketReward,
      message: `${fighter.name} 한계 돌파! [${req.next}] 승급 (전 스탯 +${req.statBonus}, 뽑기권 +${req.ticketReward})`
    };
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round2(v) { return Math.round(v * 100) / 100; }

  function applyCashDelta(ctx, delta) {
    const f = ctx.fighter;
    const hasInfluencer = f && Array.isArray(f.traits) && f.traits.includes("T_M13");
    let finalDelta = delta;
    if (hasInfluencer && delta > 0) finalDelta = Math.round(delta * 1.5);
    if (hasInfluencer && delta < 0 && ctx.isFine) finalDelta = 0;
    ctx.account.cash = (ctx.account.cash || 0) + finalDelta;
    return finalDelta;
  }

  function applyCondition(fighter, delta) {
    if (!fighter) return;
    fighter.condition = clamp(round2((fighter.condition || 1.0) + delta), 0.72, 1.05);
  }

  function applyTraining(fighter, delta) {
    if (!fighter) return;
    const bonus = (Array.isArray(fighter.traits) && fighter.traits.includes("T_M15")) ? 2 : 0;
    fighter.training = clamp((fighter.training || 0) + delta + (delta > 0 ? bonus : 0), 0, 100);
  }

  const DRAMA_EVENTS = [
    { id: "EV01", category: "MEDIA", title: "기자회견 테이블 난투", desc: "상대 관장이 마이크를 잡고 우리 체육관을 '동네 헬스장 수준'이라며 공개 도발했습니다.", choices: [
      { label: "테이블을 엎으며 맞도발", hint: "악역 +15 · 라이벌전(1.5배) · 벌금 -80만", apply: c => { c.account.alignment = clamp((c.account.alignment || 0) - 15, -100, 100); c.weekly.isRivalMatch = true; const d = applyCashDelta(Object.assign({ isFine: true }, c), -80); return `기자회견 난투극! 수당 1.5배 라이벌전 성사 (벌금 ${d}만)`; } },
      { label: "여유롭게 웃으며 케이지로 답하겠다 선언", hint: "선역 +12 · 컨디션 +0.03", apply: c => { c.account.alignment = clamp((c.account.alignment || 0) + 12, -100, 100); applyCondition(c.fighter, 0.03); return "품격 있는 응수로 스폰서 호감도와 선수 멘탈이 상승했습니다."; } },
      { label: "발언 무시하고 전술 분석 집중", hint: "스카우팅 +1", apply: c => { c.weekly.scoutingBonus = Math.min(3, (c.weekly.scoutingBonus || 0) + 1); return "불필요한 감정 소모를 막고 스카우팅 +1을 확보했습니다."; } }
    ]},
    { id: "EV02", category: "MEDIA", title: "페이스오프 모자 뺏기 사건", desc: "계체 전날 촬영에서 상대 선수가 우리 선수의 모자를 낚아채 바닥에 던졌습니다.", choices: [
      { label: "즉시 밀치며 몸싸움 연출", hint: "악역 +12 · 라이벌전(1.5배) · 벌금 -50만", apply: c => { c.account.alignment = clamp((c.account.alignment || 0) - 12, -100, 100); c.weekly.isRivalMatch = true; const d = applyCashDelta(Object.assign({ isFine: true }, c), -50); return `화제 영상 폭발! 라이벌전 성사 (벌금 ${d}만)`; } },
      { label: "차분히 모자를 주워 쓰며 시선 제압", hint: "선역 +8 · 스카우팅 +1", apply: c => { c.account.alignment = clamp((c.account.alignment || 0) + 8, -100, 100); c.weekly.scoutingBonus = Math.min(3, (c.weekly.scoutingBonus || 0) + 1); return "냉정한 기싸움 승리로 경기 집중력이 올라갑니다."; } }
    ]},
    { id: "EV03", category: "MEDIA", title: "유명 격투 유튜브 채널 합방 제안", desc: "구독자 100만 격투 유튜버가 경기 직전 체육관 탐방 촬영을 요청했습니다.", choices: [
      { label: "촬영 수락 및 스파링 일부 공개", hint: "출연료 +120만 · 컨디션 -0.02", apply: c => { const d = applyCashDelta(c, 120); applyCondition(c.fighter, -0.02); return `홍보 성공! 출연료 +${d}만 원을 벌었습니다.`; } },
      { label: "훈련 비공개 조건으로 관장 단독 인터뷰", hint: "출연료 +60만 · 선역 +6", apply: c => { const d = applyCashDelta(c, 60); c.account.alignment = clamp((c.account.alignment || 0) + 6, -100, 100); return `전력을 숨기면서도 출연료 +${d}만 원을 챙겼습니다.`; } },
      { label: "촬영 정중히 거절하고 비공개 캠프", hint: "단련도 +3 · 스카우팅 +1", apply: c => { applyTraining(c.fighter, 3); c.weekly.scoutingBonus = Math.min(3, (c.weekly.scoutingBonus || 0) + 1); return "외부 소음을 차단해 훈련 완성도를 끌어올렸습니다."; } }
    ]},
    { id: "EV04", category: "LOCKER", title: "경량급 vs 중량급 라커룸 기싸움", desc: "소속 선수들끼리 체육관 메인 매트 사용 시간을 두고 날 선 신경전이 벌어졌습니다.", choices: [
      { label: "스파링으로 서열 정리 시키기", hint: "전원 단련도 +3 · 전원 컨디션 -0.04", apply: c => { (c.allFighters || []).forEach(f => { applyTraining(f, 3); applyCondition(f, -0.04); }); return "거친 스파링으로 실전 감각이 올랐지만 피로가 쌓였습니다."; } },
      { label: "관장이 회식 쏘며 팀워크 다지기 (-100만)", hint: "전원 컨디션 +0.05 · 선역 +8", apply: c => { applyCashDelta(c, -100); (c.allFighters || []).forEach(f => applyCondition(f, 0.05)); c.account.alignment = clamp((c.account.alignment || 0) + 8, -100, 100); return "고기 회식으로 팀 분위기가 최상으로 올라왔습니다!"; } },
      { label: "출전 선수 우선 배정 원칙 선언", hint: "출전 선수 컨디션 +0.04", apply: c => { applyCondition(c.fighter, 0.04); return "출전 선수가 방해 없이 마무리 컨디셔닝을 마쳤습니다."; } }
    ]},
    { id: "EV05", category: "PROMOTER", title: "프로모터의 화끈한 난타전 요청", desc: "이번 주 대진 흥행이 저조하다며 프로모터가 보너스 계약을 은밀히 제안합니다.", choices: [
      { label: "피니시 약속 계약 체결", hint: "이번 주 라이벌 수당 1.5배 · 악역 +8", apply: c => { c.weekly.isRivalMatch = true; c.account.alignment = clamp((c.account.alignment || 0) - 8, -100, 100); return "프로모터 특별 흥행 보너스(1.5배)가 활성화되었습니다!"; } },
      { label: "승리가 우선이라며 정석 운영 고수", hint: "스카우팅 +1 · 선역 +6", apply: c => { c.weekly.scoutingBonus = Math.min(3, (c.weekly.scoutingBonus || 0) + 1); c.account.alignment = clamp((c.account.alignment || 0) + 6, -100, 100); return "안전한 전략으로 승률을 끌어올립니다."; } }
    ]},
    { id: "EV06", category: "MEDIA", title: "SNS 어그로 밈 확산", desc: "우리 선수가 상대의 약점을 찌른 한 줄 댓글이 격투 커뮤니티 실시간 1위에 올랐습니다.", choices: [
      { label: "기세를 몰아 도발 숏폼 영상 투하", hint: "악역 +10 · 현금 +90만 · 스카우팅 -1", apply: c => { c.account.alignment = clamp((c.account.alignment || 0) - 10, -100, 100); const d = applyCashDelta(c, 90); c.weekly.scoutingBonus = Math.max(0, (c.weekly.scoutingBonus || 0) - 1); return `영상 조회수 폭발로 광고 수익 +${d}만 원을 얻었습니다.`; } },
      { label: "SNS 앱 삭제하고 감량·회복 집중", hint: "출전 선수 컨디션 +0.04", apply: c => { applyCondition(c.fighter, 0.04); return "멘탈을 비우고 최상의 컨디션을 만들었습니다."; } }
    ]},
    { id: "EV07", category: "LOCKER", title: "낡은 샌드백과 매트 파손", desc: "집중 타격 훈련 중 메인 샌드백이 터지고 매트 이음새가 벌어졌습니다.", choices: [
      { label: "최고급 신형 장비 즉시 교체 (-180만)", hint: "전원 단련도 +3 · 전원 컨디션 +0.03", apply: c => { applyCashDelta(c, -180); (c.allFighters || []).forEach(f => { applyTraining(f, 3); applyCondition(f, 0.03); }); return "새 장비 덕에 체육관 훈련 효율이 급상승했습니다."; } },
      { label: "청테이프로 응급 수선", hint: "비용 0원 · 선역 +5", apply: c => { c.account.alignment = clamp((c.account.alignment || 0) + 5, -100, 100); return "헝그리 정신으로 버팁니다. 지출을 막았습니다."; } }
    ]},
    { id: "EV08", category: "MEDIA", title: "지역 방송국 휴먼 다큐 섭외", desc: "지하 체육관에서 땀 흘리는 관장과 선수들의 사연을 취재하고 싶다고 연락이 왔습니다.", choices: [
      { label: "진솔한 인터뷰 응하기", hint: "선역 +15 · 지역 후원금 +100만", apply: c => { c.account.alignment = clamp((c.account.alignment || 0) + 15, -100, 100); const d = applyCashDelta(c, 100); return `방송 이후 지역 후원금 +${d}만 원이 입금되었습니다.`; } },
      { label: "카메라 앞에서 악역 캐릭터 극대화", hint: "악역 +15 · 흥행 보너스 +80만", apply: c => { c.account.alignment = clamp((c.account.alignment || 0) - 15, -100, 100); const d = applyCashDelta(c, 80); return `논란의 인터뷰로 화제성과 +${d}만 원을 챙겼습니다.`; } }
    ]},
    { id: "EV09", category: "LOCKER", title: "은퇴한 전설의 파이터 깜짝 방문", desc: "관장의 옛 인연인 베테랑 레전드가 체육관에 들러 원포인트 레슨을 자청했습니다.", choices: [
      { label: "출전 선수 1:1 집중 전술 코칭", hint: "스카우팅 +2 · 단련도 +2", apply: c => { c.weekly.scoutingBonus = Math.min(3, (c.weekly.scoutingBonus || 0) + 2); applyTraining(c.fighter, 2); return "레전드의 노하우로 상대 공략법을 완벽히 꿰뚫었습니다!"; } },
      { label: "소속 선수 전원 합동 세미나 진행", hint: "전원 단련도 +3 · 단련 교재 +5", apply: c => { (c.allFighters || []).forEach(f => applyTraining(f, 3)); c.account.trainingManualExp = (c.account.trainingManualExp || 0) + 5; return "전원 기량이 성장하고 단련 교재 +5를 얻었습니다."; } }
    ]},
    { id: "EV10", category: "LOCKER", title: "출전 선수의 식단·영양 특식 요청", desc: "경기 이틀 전, 선수가 전문 스포츠 영양사의 회복 식단을 원하고 있습니다.", choices: [
      { label: "최고급 회복 식단 전액 지원 (-70만)", hint: "출전 선수 컨디션 1.05 최상 고정", apply: c => { applyCashDelta(c, -70); if (c.fighter && (c.fighter.suspensionWeeks || 0) === 0) c.fighter.condition = 1.05; return "출전 선수가 최상 컨디션(1.05)에 도달했습니다!"; } },
      { label: "관장표 저염·고단백 집밥 제공", hint: "비용 0원 · 컨디션 +0.02", apply: c => { applyCondition(c.fighter, 0.02); return "정성 어린 식단으로 무리 없이 컨디션을 올렸습니다."; } }
    ]},
    { id: "EV11", category: "MEDIA", title: "상대 팀의 내부 스파링 영상 유출", desc: "익명의 제보자가 상대 선수의 최근 스파링 영상을 우리에게 팔겠다고 연락했습니다.", choices: [
      { label: "비밀리에 구매해 약점 분석 (-120만)", hint: "악역 +12 · 스카우팅 +3(최대치)", apply: c => { applyCashDelta(c, -120); c.account.alignment = clamp((c.account.alignment || 0) - 12, -100, 100); c.weekly.scoutingBonus = 3; return "상대 습관을 완전히 해독했습니다! (스카우팅 +3)"; } },
      { label: "정정당당하게 거절하고 공개 고발", hint: "선역 +16 · 스폰서 격려금 +80만", apply: c => { c.account.alignment = clamp((c.account.alignment || 0) + 16, -100, 100); const d = applyCashDelta(c, 80); return `페어플레이 미담으로 스폰서 격려금 +${d}만 원을 받았습니다.`; } }
    ]},
    { id: "EV12", category: "PROMOTER", title: "의류 브랜드 화보 긴급 대타", desc: "타 체육관 선수가 펑크를 내면서 스포츠 의류 화보 촬영 자리가 비었습니다.", choices: [
      { label: "출전 선수를 보내 모델료 확보", hint: "현금 +160만 · 출전 선수 컨디션 -0.05", apply: c => { const d = applyCashDelta(c, 160); applyCondition(c.fighter, -0.05); return `모델료 +${d}만 원을 확보했지만 촬영 피로가 남았습니다.`; } },
      { label: "미출전 동료 선수를 대신 파견", hint: "현금 +90만 · 출전 선수 피해 없음", apply: c => { const d = applyCashDelta(c, 90); return `동료 선수가 깔끔하게 촬영을 마쳐 +${d}만 원을 벌었습니다.`; } }
    ]},
    { id: "EV13", category: "LOCKER", title: "신인 선수의 오버트레이닝 경고", desc: "열정이 넘치는 선수가 밤늦게까지 홀로 샌드백을 치다 무릎에 미세 통증을 호소합니다.", choices: [
      { label: "즉시 훈련 중단 및 물리치료 (-50만)", hint: "컨디션 +0.05 · 부상 방지", apply: c => { applyCashDelta(c, -50); applyCondition(c.fighter, 0.05); return "빠른 대처로 부상 없이 컨디션을 끌어올렸습니다."; } },
      { label: "정신력으로 밀어붙이게 두기", hint: "단련도 +4 · 컨디션 -0.08", apply: c => { applyTraining(c.fighter, 4); applyCondition(c.fighter, -0.08); return "단련도는 크게 올랐지만 피로가 누적되었습니다."; } }
    ]},
    { id: "EV14", category: "MEDIA", title: "경쟁 도장과의 자선 그래플링 이벤트", desc: "지역 어린이 병원 기금 마련을 위한 공개 그래플링 시범 행사 초청이 왔습니다.", choices: [
      { label: "적극 참여해 도장 이미지 제고 (-40만)", hint: "선역 +18 · 단련 교재 +4", apply: c => { applyCashDelta(c, -40); c.account.alignment = clamp((c.account.alignment || 0) + 18, -100, 100); c.account.trainingManualExp = (c.account.trainingManualExp || 0) + 4; return "선한 영향력으로 명문 도장 평판과 교재 +4를 얻었습니다."; } },
      { label: "일정상 불참하고 실전 캠프 집중", hint: "스카우팅 +1", apply: c => { c.weekly.scoutingBonus = Math.min(3, (c.weekly.scoutingBonus || 0) + 1); return "캠프 일정을 지켜 스카우팅 +1을 챙겼습니다."; } }
    ]},
    { id: "EV15", category: "PROMOTER", title: "암시장 스파링 내기 제안", desc: "어두운 경로로 비공개 스파링에 선수를 내보내면 현금을 두둑이 주겠다는 연락이 왔습니다.", choices: [
      { label: "급전을 위해 위험한 제안 수락", hint: "악역 +18 · 현금 +240만 · 컨디션 -0.10", apply: c => { c.account.alignment = clamp((c.account.alignment || 0) - 18, -100, 100); const d = applyCashDelta(c, 240); applyCondition(c.fighter, -0.10); return `위험한 스파링으로 +${d}만 원을 챙겼지만 컨디션이 크게 떨어졌습니다.`; } },
      { label: "단칼에 거절하고 선을 긋기", hint: "선역 +10 · 컨디션 +0.02", apply: c => { c.account.alignment = clamp((c.account.alignment || 0) + 10, -100, 100); applyCondition(c.fighter, 0.02); return "관장의 원칙을 지켜 선수들의 신뢰를 얻었습니다."; } }
    ]},
    { id: "EV16", category: "LOCKER", title: "전문 레슬링 코치 단기 초빙", desc: "국가대표 출신 레슬링 코치가 일주일간 특강을 열 수 있다고 합니다.", choices: [
      { label: "특강 정식 초빙 (-110만)", hint: "출전 선수 WR +1 (PA 내) · 단련도 +3", apply: c => { applyCashDelta(c, -110); if (c.fighter) { c.fighter.stats.WR = Math.min(c.fighter.pa || 99, (c.fighter.stats.WR || 50) + 1); applyTraining(c.fighter, 3); } return "레슬링 특강으로 WR +1과 단련도 +3을 얻었습니다!"; } },
      { label: "기본기 영상만 받아 자체 연구", hint: "비용 0원 · 단련 교재 +3", apply: c => { c.account.trainingManualExp = (c.account.trainingManualExp || 0) + 3; return "비용 없이 단련 교재 +3을 확보했습니다."; } }
    ]},
    { id: "EV17", category: "LOCKER", title: "무에타이 킥 스페셜리스트 합동 훈련", desc: "태국 전지훈련에서 막 귀국한 타격가가 스파링 파트너를 구하고 있습니다.", choices: [
      { label: "합동 타격 캠프 진행 (-110만)", hint: "출전 선수 STR +1 (PA 내) · 단련도 +3", apply: c => { applyCashDelta(c, -110); if (c.fighter) { c.fighter.stats.STR = Math.min(c.fighter.pa || 99, (c.fighter.stats.STR || 50) + 1); applyTraining(c.fighter, 3); } return "날카로운 타격 감각으로 STR +1과 단련도 +3을 얻었습니다!"; } },
      { label: "가벼운 기술 교류만 진행", hint: "스카우팅 +1", apply: c => { c.weekly.scoutingBonus = Math.min(3, (c.weekly.scoutingBonus || 0) + 1); return "부상 위험 없이 타격 대응 노하우(스카우팅 +1)를 익혔습니다."; } }
    ]},
    { id: "EV18", category: "MEDIA", title: "악동 선수의 SNS 돌발 발언 수습", desc: "팀 내 선수가 새벽에 논란의 여지가 있는 SNS 글을 올려 기자들의 전화가 빗발칩니다.", choices: [
      { label: "사과문 발표 후 내부 징계", hint: "선역 +10 · 벌금 -40만", apply: c => { c.account.alignment = clamp((c.account.alignment || 0) + 10, -100, 100); const d = applyCashDelta(Object.assign({ isFine: true }, c), -40); return `빠른 진화로 스폰서 이탈을 막았습니다. (처리비 ${d}만)`; } },
      { label: "'할 말 했을 뿐' 관장이 역공", hint: "악역 +14 · 라이벌전(1.5배) · 벌금 -90만", apply: c => { c.account.alignment = clamp((c.account.alignment || 0) - 14, -100, 100); c.weekly.isRivalMatch = true; const d = applyCashDelta(Object.assign({ isFine: true }, c), -90); return `완벽한 악역 도장 노선! 수당 1.5배 라이벌전 발동 (벌금 ${d}만)`; } }
    ]},
    { id: "EV19", category: "PROMOTER", title: "격투기 장비사 체험단 스폰서 제안", desc: "신생 글러브·정강이 보호대 브랜드가 이번 주 경기 착용 테스트를 요청했습니다.", choices: [
      { label: "테스트 착용 수락", hint: "현금 +110만 · 단련 교재 +3", apply: c => { const d = applyCashDelta(c, 110); c.account.trainingManualExp = (c.account.trainingManualExp || 0) + 3; return `장비 테스트 협찬으로 +${d}만 원과 교재 +3을 받았습니다.`; } },
      { label: "익숙한 개인 장비 고수", hint: "출전 선수 컨디션 +0.03", apply: c => { applyCondition(c.fighter, 0.03); return "손에 익은 장비를 지켜 경기 안정감을 높였습니다."; } }
    ]},
    { id: "EV20", category: "LOCKER", title: "관장의 심야 비디오 분석 마라톤", desc: "상대의 과거 5경기 영상을 밤새 돌려보며 습관을 파헤칠 수 있는 시간입니다.", choices: [
      { label: "밤새워 완벽한 게임플랜 작성", hint: "스카우팅 +2 · 출전 선수 단련도 +2", apply: c => { c.weekly.scoutingBonus = Math.min(3, (c.weekly.scoutingBonus || 0) + 2); applyTraining(c.fighter, 2); return "상대의 가드 빈틈과 스텝 패턴을 완벽히 파악했습니다!"; } },
      { label: "충분한 수면으로 컨디션 관리", hint: "전원 컨디션 +0.04", apply: c => { (c.allFighters || []).forEach(f => applyCondition(f, 0.04)); return "규칙적인 회복으로 팀 컨디션을 최상으로 맞췄습니다."; } }
    ]}
  ];

  function pickWeeklyDramaEvent(weekSeed, allFighters) {
    const hasTroublemaker = (allFighters || []).some(f => Array.isArray(f.traits) && f.traits.includes("T_F07"));
    let h = 2166136261 >>> 0;
    const s = String(weekSeed);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    if (hasTroublemaker && (h % 4 === 0)) return DRAMA_EVENTS.find(e => e.id === "EV18");
    return DRAMA_EVENTS[h % DRAMA_EVENTS.length];
  }

  function getDiscountMultiplier(fighter) {
    return (Array.isArray(fighter.traits) && fighter.traits.includes("T_M15")) ? 0.70 : 1.00;
  }

  function learnNewMove(account, fighter, moveId, movesDb, options = {}) {
    const payMode = options.payMode === "CASH" ? "CASH" : "MANUAL_EXP";
    const replaceMoveId = options.replaceMoveId || null;
    const db = Array.isArray(movesDb) ? movesDb : (root.MMA_MOVES_150 || []);
    const targetMove = db.find(m => m.id === moveId);
    if (!targetMove) return { ok: false, message: "해당 기술을 150기술 DB에서 찾을 수 없습니다." };

    fighter.moves = Array.isArray(fighter.moves) ? fighter.moves : [];
    if (fighter.moves.includes(moveId)) return { ok: false, message: "이미 보유 중인 기술입니다." };

    const isFull = fighter.moves.length >= SKILL_LAB_CONFIG.MAX_MOVES_PER_FIGHTER;
    if (isFull && !replaceMoveId) {
      return { ok: false, reason: "MOVE_SLOTS_FULL", message: `기술 슬롯(${SKILL_LAB_CONFIG.MAX_MOVES_PER_FIGHTER})이 가득 찼습니다. 교체할 기존 기술을 지정하세요.` };
    }
    if (isFull && replaceMoveId) {
      const oldMove = db.find(m => m.id === replaceMoveId);
      if (oldMove && oldMove.isBasic) return { ok: false, message: "공용 기본기(10종)는 교체할 수 없습니다." };
      if (!fighter.moves.includes(replaceMoveId)) return { ok: false, message: "교체할 기존 기술을 보유하고 있지 않습니다." };
    }

    const disc = getDiscountMultiplier(fighter);
    if (payMode === "MANUAL_EXP") {
      const cost = Math.max(1, Math.round(SKILL_LAB_CONFIG.LEARN_COST_MANUAL_EXP * disc));
      if ((account.trainingManualExp || 0) < cost) return { ok: false, message: `단련 교재가 부족합니다. (필요: ${cost}, 보유: ${account.trainingManualExp || 0})` };
      account.trainingManualExp -= cost;
    } else {
      const cost = Math.round(SKILL_LAB_CONFIG.LEARN_COST_CASH * disc);
      if ((account.cash || 0) < cost) return { ok: false, message: `자금이 부족합니다. (필요: ${cost}만 원)` };
      account.cash -= cost;
    }

    if (isFull && replaceMoveId) {
      fighter.moves = fighter.moves.filter(id => id !== replaceMoveId);
      if (fighter.signatureMove === replaceMoveId) fighter.signatureMove = moveId;
    }
    fighter.moves.push(moveId);
    return { ok: true, move: targetMove, totalMoves: fighter.moves.length, message: `${fighter.name}가 [${targetMove.name}] 기술을 습득했습니다!` };
  }

  function upgradeSignatureMove(account, fighter, payMode = "MANUAL_EXP") {
    const curLv = fighter.signatureLevel || 1;
    if (curLv >= SKILL_LAB_CONFIG.SIG_UPGRADE_MAX_LV) return { ok: false, message: "이미 시그니처 최고 레벨(Lv.5)입니다." };
    const disc = getDiscountMultiplier(fighter);
    if (payMode === "MANUAL_EXP") {
      const cost = Math.max(1, Math.round(SKILL_LAB_CONFIG.SIG_UPGRADE_BASE_EXP * curLv * disc));
      if ((account.trainingManualExp || 0) < cost) return { ok: false, message: `단련 교재가 부족합니다. (필요: ${cost})` };
      account.trainingManualExp -= cost;
    } else {
      const cost = Math.round(SKILL_LAB_CONFIG.SIG_UPGRADE_BASE_CASH * curLv * disc);
      if ((account.cash || 0) < cost) return { ok: false, message: `자금이 부족합니다. (필요: ${cost}만 원)` };
      account.cash -= cost;
    }
    fighter.signatureLevel = curLv + 1;
    return { ok: true, newLevel: fighter.signatureLevel, message: `${fighter.name}의 시그니처 기술이 Lv.${fighter.signatureLevel}로 강화되었습니다!` };
  }

  function setExtraSignatureSlot(fighter, moveId) {
    const train = fighter.training || 0;
    const maxSlots = train >= SKILL_LAB_CONFIG.SIG_SLOT3_TRAINING_REQ ? 3 : train >= SKILL_LAB_CONFIG.SIG_SLOT2_TRAINING_REQ ? 2 : 1;
    fighter.signatureMoves = Array.isArray(fighter.signatureMoves)
      ? fighter.signatureMoves : (fighter.signatureMove ? [fighter.signatureMove] : []);

    if (!fighter.moves || !fighter.moves.includes(moveId)) return { ok: false, message: "보유 중인 기술만 시그니처로 지정할 수 있습니다." };
    if (fighter.signatureMoves.includes(moveId)) return { ok: false, message: "이미 시그니처로 등록된 기술입니다." };
    if (fighter.signatureMoves.length >= maxSlots) {
      return { ok: false, message: `현재 단련도(${train}) 기준 최대 시그니처 슬롯(${maxSlots}개)을 모두 사용 중입니다.` };
    }
    fighter.signatureMoves.push(moveId);
    if (!fighter.signatureMove) fighter.signatureMove = moveId;
    return { ok: true, signatureMoves: fighter.signatureMoves, maxSlots };
  }

  function shiftSpecialtyPocket(account, fighter, targetPocket, payMode = "MANUAL_EXP") {
    const curIdx = POCKETS.indexOf(fighter.specialtyPocket);
    const nextIdx = POCKETS.indexOf(targetPocket);
    if (curIdx === -1 || nextIdx === -1) return { ok: false, message: "올바르지 않은 포켓 코드입니다." };
    if (Math.abs(curIdx - nextIdx) !== 1) return { ok: false, message: "주특기 포켓은 인접한 1단계 거리로만 교정할 수 있습니다." };

    const disc = getDiscountMultiplier(fighter);
    if (payMode === "MANUAL_EXP") {
      const cost = Math.max(1, Math.round(SKILL_LAB_CONFIG.POCKET_SHIFT_EXP * disc));
      if ((account.trainingManualExp || 0) < cost) return { ok: false, message: `단련 교재가 부족합니다. (필요: ${cost})` };
      account.trainingManualExp -= cost;
    } else {
      const cost = Math.round(SKILL_LAB_CONFIG.POCKET_SHIFT_CASH * disc);
      if ((account.cash || 0) < cost) return { ok: false, message: `자금이 부족합니다. (필요: ${cost}만 원)` };
      account.cash -= cost;
    }

    const prev = fighter.specialtyPocket;
    fighter.specialtyPocket = targetPocket;
    if (fighter.subPocket === targetPocket) fighter.subPocket = prev;
    return { ok: true, prevPocket: prev, newPocket: targetPocket, message: `${fighter.name}의 주특기 거리가 [${targetPocket}]으로 교정되었습니다!` };
  }

    // v118: 6종 성격별 파이터 실제 대화 & 상대 관장/코치(PIN 유저) 언급 풀
  const V118_FIGHTER_DIALOGUE_POOL = {
    COLD_BLOOD: {
      label: "냉혈 승부사",
      self: [
        "\"감정 빼. 거리만 보면 끝나.\"",
        "\"움직임이 다 읽힌다.\"",
        "\"호흡 고르고… 지금이다.\""
      ],
      coachCall: [
        "\"{coach} 관장님, 저 선수 리듬이 무너졌네요.\"",
        "\"{coach} 코치님, 다음 라운드 작전 새로 짜셔야겠습니다.\""
      ]
    },
    PASSIONATE: {
      label: "열혈 파이터",
      self: [
        "\"이 정도론 안 쓰러져! 더 들어와!!\"",
        "\"끝까지 간다! 한 방이면 뒤집는다!\"",
        "\"저희 관장님 작전 그대로 들어갔습니다!\""
      ],
      coachCall: [
        "\"{coach} 관장님! 보고 계십니까? 아직 안 끝났습니다!\"",
        "\"{coach} 코치님, 물러설 생각 없습니다!\""
      ]
    },
    SHOWMAN: {
      label: "쇼맨",
      self: [
        "\"관중들 소리 질러! 이제 쇼타임이야!\"",
        "\"어때, 방금 각도 예술이지 않았어?\"",
        "\"카메라 여기 잡아! 하이라이트 뽑아줄게!\""
      ],
      coachCall: [
        "\"{coach} 관장님, 지금 표정 굳으셨는데요?\"",
        "\"{coach} 관장님, 저희 팬들한테 박수 한번 치시죠!\""
      ]
    },
    TRASH_TALKER: {
      label: "트래쉬토커",
      self: [
        "\"그게 펀치냐? 아침 스트레칭보다 약한데?\"",
        "\"눈빛 흔들렸다. 이미 멘탈 나갔지?\"",
        "\"턱 자꾸 열리는데 고맙게 잘 받을게.\""
      ],
      coachCall: [
        "\"{coach} 관장님, 선수 가드 내려간 거 안 보이세요?\"",
        "\"{coach} 관장님, 수건 준비하셔야 될 것 같은데요!\""
      ]
    },
    RESPECTFUL: {
      label: "리스펙트형",
      self: [
        "\"좋은 펀치입니다. 끝까지 멋지게 붙어봅시다.\"",
        "\"역시 준비 많이 해오셨네요. 집중하겠습니다.\"",
        "\"코너 지시 잘 지키면서 정정당당하게 가겠습니다.\""
      ],
      coachCall: [
        "\"{coach} 관장님, 훌륭한 선수와 붙게 돼서 영광입니다.\"",
        "\"{coach} 코치님 지도력이 대단하시네요. 많이 배웁니다.\""
      ]
    },
    DIRTY_VETERAN: {
      label: "더티 베테랑",
      self: [
        "\"에이~ 심판님, 그건 그냥 실수지 고의가 아니라니까요.\"",
        "\"노련함이 뭔지 오늘 제대로 보여줄게.\"",
        "\"규칙 안에서 최대한 얄밉게 가는 게 프로야.\""
      ],
      coachCall: [
        "\"{coach} 관장님, 너무 항의하지 마세요. 원래 격투기가 이런 거죠.\"",
        "\"{coach} 관장님, 베테랑한테 심리전 걸리면 손해예요~\""
      ]
    }
  };

  // v117-Step1: 더티 베테랑 & 반칙 상황 중계/드라마 스니펫 (비파괴 추가)
  const V117_FOUL_DRAMA_SNIPPETS = {
    DIRTY_VETERAN_INTRO: [
      "심판이 경기 전 특별 주의를 건네지만, 베테랑은 미소만 짓습니다.",
      "룰의 경계선을 타고 노는 노회한 운영으로 유명한 선수입니다."
    ],
    HIGH_GRIEVANCE: [
      "피해 선수가 심판에게 강하게 어필하며 충분한 회복 시간을 가집니다.",
      "관중 야유가 커지는 가운데, 심판의 감점 압박이 거세집니다."
    ],
    LOW_GRIEVANCE: [
      "고개를 절레절레 젓고는 곧장 재개를 선언합니다! 투혼이 대단합니다.",
      "시야가 완전히 돌아오지 않았지만 오기와 투지로 옥타곤 중앙으로 걸어 나옵니다!"
    ]
  };

  return {
    QUIZ_WEEKLY_MISSION_REQ, QUIZ_LEVEL_CHAMP_MIN_SCORES_V167, QUIZ_LEVEL_CHAMP_MIN_SCORE, getQuizLevelChampMinScoreV167, QUIZ_LEVEL_CHAMP_REWARDS, claimQuizLevelChampionReward,
    SKILL_LAB_CONFIG, WEEKLY_TICKET_MISSIONS, EMERGENCY_MATCH_MISSIONS, TIER_PROMOTION, DRAMA_EVENTS,
    claimWeeklyTicketMission, evaluateEmergencyMission, checkPromotionEligible, executeTierPromotion,
    pickWeeklyDramaEvent, learnNewMove, upgradeSignatureMove, setExtraSignatureSlot, shiftSpecialtyPocket,
    V117_FOUL_DRAMA_SNIPPETS, V118_FIGHTER_DIALOGUE_POOL
  };
});