/* ============================================================================
 * BNBC MMA v167: BB LIVE 코치 관장 명령어(전략 10종) + 티어별 파이터 약점 시스템
 * - 티어별 약점 개수: 스트리트 20 / 로컬 20 / 언더카드 20 / 메인카드 15 /
 *                     타이틀 10 / 블랙 잠재력(골드 테두리) 10 / 블랙 5 / 레전드 3
 * - 호버 노출 개수: 일반 티어 2개 / 블랙·레전드 1개
 * - 명령어 10개 (언더독/직접 코칭 특권 2개 포함), 1회 입력 시 경기 시간 20초 유지
 * - 상대 코너 명령 여부만 비공개 표시 (어떤 명령어인지 절대 노출 금지)
 * ============================================================================ */
(function (root) {
  "use strict";

  const COACH_CMD_DURATION_SEC = 20;

  const TIER_RANK_ORDER_V167 = {
    STREET: 0,
    LOCAL: 1,
    UNDERCARD: 2,
    MAINCARD: 3,
    BLACK_POTENTIAL: 4,
    TITLE: 5,
    BLACK: 6,
    LEGEND: 7
  };

  const TIER_WEAKNESS_COUNT_V167 = {
    STREET: 20,
    LOCAL: 20,
    UNDERCARD: 20,
    MAINCARD: 15,
    TITLE: 10,
    BLACK_POTENTIAL: 10,
    BLACK: 5,
    LEGEND: 3
  };

  const TIER_LABEL_V167 = {
    STREET: "스트리트",
    LOCAL: "로컬",
    UNDERCARD: "언더카드",
    MAINCARD: "메인카드",
    TITLE: "타이틀",
    BLACK_POTENTIAL: "블랙 잠재력",
    BLACK: "블랙",
    LEGEND: "레전드"
  };

  // 전략 명령어 10종 (2종은 언더독/직접 코칭 특권)
  const COACH_COMMANDS_V167 = [
    {
      id: "CMD_TEMPO_DISRUPT",
      name: "리듬 파쇄 페인트",
      shortDesc: "템포 교란·회피/카운터 창 확대",
      isUnderdogPrivilege: true,
      effectSummary: "상대 박자 교란 · 열세(1티어+) 시 체감 보정 강화"
    },
    {
      id: "CMD_IRON_WALL",
      name: "밀착 방어선 압축",
      shortDesc: "클린치 탈출·가드/방어 보정",
      isUnderdogPrivilege: true,
      effectSummary: "수비 밀도 강화 · 열세(1티어+) 시 체감 보정 강화"
    },
    {
      id: "CMD_LOW_CHOP",
      name: "하단 시선 분배",
      shortDesc: "앞다리 리듬 차단·스텝 둔화",
      isUnderdogPrivilege: false,
      effectSummary: "전진 스텝 및 축발 안정성 흔들기"
    },
    {
      id: "CMD_CENTER_PRESS",
      name: "중앙선 점유 압박",
      shortDesc: "전진 압박으로 외곽 몰아넣기",
      isUnderdogPrivilege: false,
      effectSummary: "뒷걸음질 치는 상대 템포 봉쇄"
    },
    {
      id: "CMD_COUNTER_TRAP",
      name: "지연 카운터 유도",
      shortDesc: "반박자 늦은 받아치기 각도",
      isUnderdogPrivilege: false,
      effectSummary: "큰 동작 직후의 복귀 공백 노리기"
    },
    {
      id: "CMD_BODY_TAX",
      name: "복부 축적 타격",
      shortDesc: "중후반 숨통 조이기·가드 하향",
      isUnderdogPrivilege: false,
      effectSummary: "호흡 저하 및 상체 경직 유발"
    },
    {
      id: "CMD_CLINCH_DIRTY",
      name: "근거리 프레임 싸움",
      shortDesc: "초근접 밀착·짧은 타격 연타",
      isUnderdogPrivilege: false,
      effectSummary: "긴 거리 위주 상대의 공간 차단"
    },
    {
      id: "CMD_WRESTLE_CHAIN",
      name: "연계 레벨 체인지",
      shortDesc: "상하단 페인트 결합 하체 공략",
      isUnderdogPrivilege: false,
      effectSummary: "높은 시선과 중심 이동 흔들기"
    },
    {
      id: "CMD_SCRAMBLE_TOP",
      name: "스크램블 전환 가속",
      shortDesc: "포지션 틈새·하체 고립 공략",
      isUnderdogPrivilege: false,
      effectSummary: "전환 직후의 불안정한 균형 공략"
    },
    {
      id: "CMD_POKET_EXIT",
      name: "측면 이탈 리셋",
      shortDesc: "직선 압박 흘리기·각도 전환",
      isUnderdogPrivilege: false,
      effectSummary: "정면 화력전 회피 및 측면 확보"
    }
  ];

  // 기술적·전술적 뉘앙스로 작성된 20종 약점 카탈로그 (스타일/포켓/8대 스탯 가중치 매핑용)
  const WEAKNESS_CATALOG_V167 = [
    { id: "W01", text: "연타 후 뒷손 회수가 반박자 늦어지는 습관", counters: ["CMD_COUNTER_TRAP", "CMD_TEMPO_DISRUPT"], statKeys: ["SPD", "STR"], styles: ["STRIKER", "BOXER", "BRAWLER"] },
    { id: "W02", text: "전진 스텝 시 앞발 하중이 과하게 실리는 경향", counters: ["CMD_LOW_CHOP", "CMD_COUNTER_TRAP"], statKeys: ["SPD", "WR"], styles: ["BOXER", "PRESSURE", "KICKBOXER"] },
    { id: "W03", text: "등 뒤 공간이 좁아지면 시선이 아래로 떨어짐", counters: ["CMD_CENTER_PRESS", "CMD_BODY_TAX"], statKeys: ["MNT", "STR"], styles: ["OUTFIGHTER", "GRAPPLER", "BJJ"] },
    { id: "W04", text: "초근접 교차 시 팔꿈치 각도가 벌어지기 쉬움", counters: ["CMD_CLINCH_DIRTY", "CMD_IRON_WALL"], statKeys: ["CHN", "MNT"], styles: ["STRIKER", "BOXER", "OUTFIGHTER"] },
    { id: "W05", text: "상하단 시선 흔들림에 반응이 한 템포 늦음", counters: ["CMD_WRESTLE_CHAIN", "CMD_TEMPO_DISRUPT"], statKeys: ["WR", "MNT"], styles: ["STRIKER", "BOXER", "MUAYTHAI", "KICKBOXER"] },
    { id: "W06", text: "라운드 중반 이후 호흡 리듬이 짧아지는 구간", counters: ["CMD_BODY_TAX", "CMD_CENTER_PRESS"], statKeys: ["CRD"], styles: ["POWER", "BRAWLER", "WRESTLER", "GRAPPLER"] },
    { id: "W07", text: "포지션 전환 직후 중심이 순간적으로 들림", counters: ["CMD_SCRAMBLE_TOP", "CMD_WRESTLE_CHAIN"], statKeys: ["WR", "BJJ"], styles: ["STRIKER", "MUAYTHAI", "BOXER"] },
    { id: "W08", text: "정면 압박이 강할수록 직선 궤도에 집착함", counters: ["CMD_POKET_EXIT", "CMD_COUNTER_TRAP"], statKeys: ["STR", "SPD"], styles: ["WRESTLER", "GRAPPLER", "BRAWLER", "PRESSURE"] },
    { id: "W09", text: "단조로운 페인트에도 첫 반응으로 크게 움직임", counters: ["CMD_TEMPO_DISRUPT", "CMD_COUNTER_TRAP"], statKeys: ["MNT", "CHN"], styles: ["BRAWLER", "GRAPPLER", "WRESTLER"] },
    { id: "W10", text: "팔을 감겨 밀릴 때 골반이 벽에 먼저 붙는 버릇", counters: ["CMD_IRON_WALL", "CMD_CLINCH_DIRTY"], statKeys: ["WR", "POW"], styles: ["STRIKER", "BOXER", "OUTFIGHTER", "KICKBOXER"] },
    { id: "W11", text: "바깥쪽 각도를 내주면 옆걸음 정렬이 무너짐", counters: ["CMD_POKET_EXIT", "CMD_LOW_CHOP"], statKeys: ["SPD", "STR"], styles: ["WRESTLER", "GRAPPLER", "BJJ"] },
    { id: "W12", text: "큰 킥을 뻗은 직후 상체가 정면에 잠시 멈춤", counters: ["CMD_COUNTER_TRAP", "CMD_CENTER_PRESS"], statKeys: ["SPD", "WR"], styles: ["MUAYTHAI", "KICKBOXER", "STRIKER"] },
    { id: "W13", text: "복부 압박이 누적되면 가드가 자연스럽게 낮아짐", counters: ["CMD_BODY_TAX", "CMD_CLINCH_DIRTY"], statKeys: ["CRD", "CHN"], styles: ["BRAWLER", "BOXER", "GRAPPLER"] },
    { id: "W14", text: "하체 공방 뒤 일어설 때 목과 옆구리가 열림", counters: ["CMD_SCRAMBLE_TOP", "CMD_IRON_WALL"], statKeys: ["BJJ", "WR"], styles: ["STRIKER", "BRAWLER", "BOXER"] },
    { id: "W15", text: "높은 턱 위치를 고수해 낮은 궤도에 민감함", counters: ["CMD_WRESTLE_CHAIN", "CMD_BODY_TAX"], statKeys: ["WR", "CHN"], styles: ["MUAYTHAI", "KICKBOXER", "STRIKER"] },
    { id: "W16", text: "거리 조절이 끊기면 성급한 단발에 의존함", counters: ["CMD_TEMPO_DISRUPT", "CMD_POKET_EXIT"], statKeys: ["STR", "MNT"], styles: ["GRAPPLER", "WRESTLER", "BJJ"] },
    { id: "W17", text: "왼편으로 도는 상대에게 발목 교차가 잦음", counters: ["CMD_LOW_CHOP", "CMD_POKET_EXIT"], statKeys: ["SPD", "STR"], styles: ["BOXER", "OUTFIGHTER", "GRAPPLER"] },
    { id: "W18", text: "케이지 인접 시 어깨 프레임 유지가 흔들림", counters: ["CMD_CLINCH_DIRTY", "CMD_CENTER_PRESS"], statKeys: ["WR", "POW"], styles: ["OUTFIGHTER", "BOXER", "BJJ"] },
    { id: "W19", text: "첫 공세를 막아내면 후속 연결이 급격히 느려짐", counters: ["CMD_IRON_WALL", "CMD_TEMPO_DISRUPT"], statKeys: ["CRD", "MNT"], styles: ["POWER", "BRAWLER", "WRESTLER"] },
    { id: "W20", text: "그라운드 방어 중 다리 축 전환이 한 박자 지연됨", counters: ["CMD_SCRAMBLE_TOP", "CMD_WRESTLE_CHAIN"], statKeys: ["BJJ", "CRD"], styles: ["STRIKER", "BOXER", "MUAYTHAI", "KICKBOXER"] }
  ];

  function hashStringFNV1a(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || "bnbc_default");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function resolveTierKeyV167(fighter) {
    if (!fighter) return "LOCAL";
    const g = String(fighter.effectiveGrade || fighter.grade || "LOCAL").toUpperCase();
    if (g === "LEGEND") return "LEGEND";
    if (g === "BLACK") return "BLACK";
    if (g === "TITLE") return "TITLE";
    if (g === "MAINCARD") {
      if (fighter.potentialTag === "BLACK_POTENTIAL" || fighter.hasBlackPot === true) {
        return "BLACK_POTENTIAL";
      }
      return "MAINCARD";
    }
    if (g === "UNDERCARD") return "UNDERCARD";
    if (g === "LOCAL") return "LOCAL";
    if (g === "STREET") return "STREET";
    return "LOCAL";
  }

  function detectFighterProfileTagsV167(fighter) {
    const rawStyle = [
      fighter && fighter.archetypeName,
      fighter && fighter.archetype,
      fighter && fighter.style,
      fighter && fighter.specialtyPocket,
      fighter && fighter.subPocket
    ].filter(Boolean).join(" ").toUpperCase();
    const tags = new Set();
    if (/BOX|복싱|펀처|PUNCH/.test(rawStyle)) tags.add("BOXER");
    if (/MUAY|무에타이|타이|ELBOW|KNEE/.test(rawStyle)) tags.add("MUAYTHAI");
    if (/KICK|킥복싱|태권도|가라테/.test(rawStyle)) tags.add("KICKBOXER");
    if (/STRIK|타격|OUT|아웃/.test(rawStyle)) { tags.add("STRIKER"); if (/OUT|아웃/.test(rawStyle)) tags.add("OUTFIGHTER"); }
    if (/WRESTL|레슬|SAMBO|삼보/.test(rawStyle)) { tags.add("WRESTLER"); tags.add("GRAPPLER"); }
    if (/BJJ|주짓수|SUB|서브|그래플|GRAPPL/.test(rawStyle)) { tags.add("BJJ"); tags.add("GRAPPLER"); }
    if (/BRAWL|난타|슬러거|파워|POWER/.test(rawStyle)) { tags.add("BRAWLER"); tags.add("POWER"); }
    if (/PRESS|압박|인파이터/.test(rawStyle)) tags.add("PRESSURE");

    const st = (fighter && fighter.stats) || {};
    const strikeAvg = ((Number(st.STR) || 50) + (Number(st.SPD) || 50)) / 2;
    const grapAvg = ((Number(st.WR) || 50) + (Number(st.BJJ) || 50)) / 2;
    if (strikeAvg >= grapAvg + 6) tags.add("STRIKER");
    if (grapAvg >= strikeAvg + 6) tags.add("GRAPPLER");
    if ((Number(st.POW) || 50) >= 62) tags.add("POWER");
    return tags;
  }

  function scoreWeaknessForFighterV167(w, fighter, profileTags, statMap, avgStat, tieSeed) {
    let score = 0;
    // 1) 낮은 스탯 및 평균 대비 편차 패턴 가중치 (핵심!)
    const keys = Array.isArray(w.statKeys) ? w.statKeys : [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const val = Number(statMap[k]);
      if (!Number.isFinite(val)) continue;
      // 평균보다 낮을수록 큰 점수 (+최대 ~60)
      score += (avgStat - val) * 2.4;
      // 절대치 저점 추가 보너스
      if (val <= 45) score += 16;
      else if (val <= 52) score += 8;
    }
    // 2) 스타일/포켓 궁합 가중치
    const wStyles = Array.isArray(w.styles) ? w.styles : [];
    for (let j = 0; j < wStyles.length; j++) {
      if (profileTags.has(wStyles[j])) score += 11;
    }
    // 3) 스탠스(사우스포/오소독스) 미세 편향
    const stance = String((fighter && fighter.body && fighter.body.stance) || (fighter && fighter.stance) || "").toUpperCase();
    if (/SOUTH|사우스/.test(stance) && (w.id === "W17" || w.id === "W11")) score += 7;
    if (/ORTHO|오소/.test(stance) && (w.id === "W02" || w.id === "W12")) score += 4;
    // 4) 파이터 고유의 결정론적 미세 타이브레이커 (0 ~ 2.99)
    const tie = (hashStringFNV1a(tieSeed + "|" + w.id) % 300) / 100;
    return score + tie;
  }

  function getFighterWeaknessesV167(fighter) {
    const tierKey = resolveTierKeyV167(fighter);
    const count = TIER_WEAKNESS_COUNT_V167[tierKey] || 15;
    const rawStats = (fighter && fighter.stats) || {};
    const statKeys8 = ["STR", "POW", "SPD", "WR", "BJJ", "CRD", "CHN", "MNT"];
    const statMap = {};
    let sum = 0;
    let n = 0;
    for (let i = 0; i < statKeys8.length; i++) {
      const k = statKeys8[i];
      const v = Number(rawStats[k]);
      if (Number.isFinite(v)) {
        statMap[k] = v;
        sum += v;
        n++;
      } else {
        statMap[k] = 50;
        sum += 50;
        n++;
      }
    }
    const avgStat = n > 0 ? (sum / n) : 50;
    const profileTags = detectFighterProfileTagsV167(fighter);
    const tieSeed = ((fighter && (fighter.id || fighter.fighterId)) || "") + "|" + ((fighter && fighter.name) || "") + "|" + tierKey;

    const scored = WEAKNESS_CATALOG_V167.map(w => ({
      w,
      s: scoreWeaknessForFighterV167(w, fighter, profileTags, statMap, avgStat, tieSeed)
    }));
    scored.sort((a, b) => b.s - a.s);
    return scored.slice(0, Math.min(count, scored.length)).map(item => item.w);
  }

  function getHoverWeaknessesV167(fighter) {
    const tierKey = resolveTierKeyV167(fighter);
    const maxShow = (tierKey === "BLACK" || tierKey === "LEGEND") ? 1 : 2;
    return getFighterWeaknessesV167(fighter).slice(0, maxShow);
  }

  function getCommandById(commandId) {
    for (let i = 0; i < COACH_COMMANDS_V167.length; i++) {
      if (COACH_COMMANDS_V167[i].id === commandId) return COACH_COMMANDS_V167[i];
    }
    return null;
  }

  function getTierDiffAdvantageV167(myFighter, oppFighter) {
    const rMe = TIER_RANK_ORDER_V167[resolveTierKeyV167(myFighter)] || 1;
    const rOpp = TIER_RANK_ORDER_V167[resolveTierKeyV167(oppFighter)] || 1;
    return rOpp - rMe; // >= 1이면 내 파이터가 1티어 이상 낮은 언더독
  }

  function checkCommandExploitV167(commandId, opponentFighter) {
    if (!commandId || !opponentFighter) return { exploited: false, matchedWeakness: null };
    const ws = getFighterWeaknessesV167(opponentFighter);
    for (let i = 0; i < ws.length; i++) {
      if (ws[i].counters && ws[i].counters.indexOf(commandId) !== -1) {
        return { exploited: true, matchedWeakness: ws[i] };
      }
    }
    return { exploited: false, matchedWeakness: null };
  }

  // 경기별 코치 명령 상태 (메모리 저장, 20초 유지 후 자동 해제)
  const activeCommandsByMatch = {};
  const issuedHistoryByMatch = {};

  function ensureMatchEntry(matchId) {
    const k = String(matchId || "default");
    if (!activeCommandsByMatch[k]) {
      activeCommandsByMatch[k] = { A: null, B: null };
    }
    return activeCommandsByMatch[k];
  }

  function issueCommandV167(matchId, side, commandId, elapsedSec, myFighter, oppFighter) {
    const s = (side === "B") ? "B" : "A";
    const cmd = getCommandById(commandId);
    if (!cmd) return { ok: false, error: "INVALID_COMMAND" };
    const startSec = Math.max(0, Number(elapsedSec) || 0);
    const tierGap = getTierDiffAdvantageV167(myFighter, oppFighter);
    const exploit = checkCommandExploitV167(commandId, oppFighter);
    const isUnderdogBoost = Boolean(cmd.isUnderdogPrivilege && tierGap >= 1);
    const entry = ensureMatchEntry(matchId);
    const hk = String(matchId || "default");
    if (!issuedHistoryByMatch[hk]) issuedHistoryByMatch[hk] = { A: [], B: [] };
    if (issuedHistoryByMatch[hk][s].indexOf(cmd.id) === -1) {
      issuedHistoryByMatch[hk][s].push(cmd.id);
    }
    entry[s] = {
      commandId: cmd.id,
      commandName: cmd.name,
      startElapsedSec: startSec,
      endElapsedSec: startSec + COACH_CMD_DURATION_SEC,
      exploited: exploit.exploited,
      isUnderdogBoost: isUnderdogBoost
    };
    return { ok: true, state: Object.assign({}, entry[s]) };
  }

  function getCornerStateV167(matchId, side, elapsedSec) {
    const s = (side === "B") ? "B" : "A";
    const entry = activeCommandsByMatch[String(matchId || "default")];
    if (!entry || !entry[s]) return null;
    const nowSec = Math.max(0, Number(elapsedSec) || 0);
    const rec = entry[s];
    const remaining = rec.endElapsedSec - nowSec;
    if (remaining <= 0) {
      entry[s] = null;
      return null;
    }
    return {
      commandId: rec.commandId,
      commandName: rec.commandName,
      remainingSec: Math.min(COACH_CMD_DURATION_SEC, remaining),
      durationSec: COACH_CMD_DURATION_SEC,
      progressPct: Math.max(0, Math.min(100, (remaining / COACH_CMD_DURATION_SEC) * 100)),
      exploited: rec.exploited,
      isUnderdogBoost: rec.isUnderdogBoost
    };
  }

  // v168: 활성 20초 코치 명령어의 실제 수치 전술 보정 반환 (만료 시 1.0 neutral 복귀)
  function getCombatModifiersV167(matchId, side, elapsedSec) {
    const st = getCornerStateV167(matchId, side, elapsedSec);
    if (!st) {
      return {
        active: false,
        atkMult: 1.0,
        defMult: 1.0,
        evaBonus: 0,
        tdDefBonus: 0,
        exploitBonus: 0,
        underdogBonus: 0,
        pctLabel: ""
      };
    }
    let atk = 1.02;
    let def = 1.02;
    let eva = 0.02;
    let tdDef = 0.02;
    if (st.commandId === "CMD_TEMPO_DISRUPT") { atk += 0.03; eva += 0.05; }
    else if (st.commandId === "CMD_IRON_WALL") { def += 0.06; tdDef += 0.07; }
    else if (st.commandId === "CMD_LOW_CHOP") { atk += 0.04; eva += 0.02; }
    else if (st.commandId === "CMD_CENTER_PRESS") { atk += 0.05; }
    else if (st.commandId === "CMD_COUNTER_TRAP") { atk += 0.03; eva += 0.04; }
    else if (st.commandId === "CMD_BODY_TAX") { atk += 0.04; def += 0.01; }
    else if (st.commandId === "CMD_CLINCH_DIRTY") { atk += 0.03; tdDef += 0.04; }
    else if (st.commandId === "CMD_WRESTLE_CHAIN") { atk += 0.04; tdDef += 0.02; }
    else if (st.commandId === "CMD_SCRAMBLE_TOP") { def += 0.03; tdDef += 0.05; }
    else if (st.commandId === "CMD_POKET_EXIT") { eva += 0.06; def += 0.02; }

    let exploitBonus = 0;
    if (st.exploited) {
      exploitBonus = 0.08;
      atk += 0.08;
      def += 0.05;
      eva += 0.03;
    }
    let underdogBonus = 0;
    if (st.isUnderdogBoost) {
      underdogBonus = 0.09;
      atk += 0.09;
      def += 0.08;
      eva += 0.06;
      tdDef += 0.06;
    }
    atk = Math.min(1.26, Number(atk.toFixed(3)));
    def = Math.min(1.24, Number(def.toFixed(3)));
    const avgPct = Math.round((((atk - 1) + (def - 1)) / 2) * 100);
    return {
      active: true,
      commandId: st.commandId,
      remainingSec: st.remainingSec,
      atkMult: atk,
      defMult: def,
      evaBonus: Number(eva.toFixed(3)),
      tdDefBonus: Number(tdDef.toFixed(3)),
      exploitBonus: exploitBonus,
      underdogBonus: underdogBonus,
      pctLabel: `보정 +${avgPct}%`
    };
  }

  function clearMatchContextV167() {
    hideWeaknessTooltipV167();
    hideOwnWeaknessPopupV169();
  }

  // 상대 코너 명령 여부만 반환 (명령어 종류/ID는 절대 비공개)
  function getOpponentCornerStatusV167(matchId, mySide, elapsedSec) {
    const oppSide = (mySide === "B") ? "A" : "B";
    const oppState = getCornerStateV167(matchId, oppSide, elapsedSec);
    return {
      active: Boolean(oppState),
      label: oppState ? "상대 코너: 작전 지시 활성" : "상대 코너: 자율 전투"
    };
  }

  function renderCoachPanelHtmlV167(match, mySide, elapsedSec) {
    if (!match || !mySide) return "";
    const mid = match.matchId || "live";
    const mySt = getCornerStateV167(mid, mySide, elapsedSec);
    const oppSt = getOpponentCornerStatusV167(mid, mySide, elapsedSec);

    // v169: 경기 중 완전 블라인드 (보정 +XX%, 특권 발동, 틈 포착 텍스트 모두 비노출)
    const statusBadge = mySt
      ? `<span class="mma-coach-pill-v167 active" id="mma-coach-my-status">작전 적용 중 · ${escHtml(mySt.commandName)} · 남은 ${Math.ceil(mySt.remainingSec)}초</span>`
      : `<span class="mma-coach-pill-v167" id="mma-coach-my-status">내 코너: 자율 전투</span>`;
    const oppBadge = `<span class="mma-coach-pill-v167 ${oppSt.active ? "opp-active" : ""}" id="mma-coach-opp-status">${oppSt.label}</span>`;

    // v169: 10종 버튼 모두 동일한 톤으로 노출 (언더독 특권 사전 표시 제거)
    const btnsHtml = COACH_COMMANDS_V167.map(cmd => {
      const isAct = Boolean(mySt && mySt.commandId === cmd.id);
      return `<button type="button" class="mma-coach-btn-v167${isAct ? " active" : ""}" data-act="coachCmdV167" data-cmd="${cmd.id}" data-side="${mySide}" title="${escHtml(cmd.shortDesc)}">
        <span class="nm">${escHtml(cmd.name)}</span>
        <span class="ds">${escHtml(cmd.shortDesc)}</span>
      </button>`;
    }).join("");

    return `<div class="mma-coach-panel-v167" id="mma-coach-panel-v167" data-mid="${escHtml(mid)}" data-side="${mySide}">
      <div class="mma-coach-head-v167">
        <div class="mma-coach-title-v167">📋 코치 작전 지시 (전략 10종 · 20초 유지)</div>
        <div class="mma-coach-status-row-v167">${statusBadge}${oppBadge}</div>
      </div>
      <div class="mma-coach-prog-v167"><div class="mma-coach-prog-fill-v167" id="mma-coach-prog-fill" style="width:${mySt ? mySt.progressPct.toFixed(1) : 0}%"></div></div>
      <div class="mma-coach-grid-v167">${btnsHtml}</div>
      <div style="margin-top:6px; font-size:0.67rem; color:#94a3b8;">움직이는 상대 파이터에 마우스를 올리면(모바일 탭) 티어별 약점이 표시됩니다. 20초 후 자동으로 자율 전투로 복귀하며, 상세 전술 복기는 경기 종료 후 공개됩니다.</div>
    </div>`;
  }

  function updateCoachHudDomV167(matchId, mySide, elapsedSec) {
    const panel = document.getElementById("mma-coach-panel-v167");
    if (!panel || !mySide) return;
    const mySt = getCornerStateV167(matchId, mySide, elapsedSec);
    const oppSt = getOpponentCornerStatusV167(matchId, mySide, elapsedSec);
    const myEl = document.getElementById("mma-coach-my-status");
    const oppEl = document.getElementById("mma-coach-opp-status");
    const fillEl = document.getElementById("mma-coach-prog-fill");
    if (myEl) {
      myEl.className = "mma-coach-pill-v167" + (mySt ? " active" : "");
      // v169: 정확한 수치 보정 비공개, 남은 시간만 노출
      myEl.textContent = mySt
        ? `작전 적용 중 · ${mySt.commandName} · 남은 ${Math.ceil(mySt.remainingSec)}초`
        : "내 코너: 자율 전투";
    }
    if (oppEl) {
      oppEl.className = "mma-coach-pill-v167" + (oppSt.active ? " opp-active" : "");
      oppEl.textContent = oppSt.label;
    }
    if (fillEl) {
      fillEl.style.width = mySt ? `${mySt.progressPct.toFixed(1)}%` : "0%";
    }
    const btns = panel.querySelectorAll(".mma-coach-btn-v167");
    btns.forEach(b => {
      b.classList.toggle("active", Boolean(mySt && b.getAttribute("data-cmd") === mySt.commandId));
    });
  }

  // v169: 경기 종료(FINAL) 전용 사후 전술 복기 데이터 및 HTML
  function buildPostFightReportDataV169(match, mySide, isFinal) {
    if (!isFinal || !match || !mySide) return null;
    const myF = mySide === "A" ? (match.sideA && match.sideA.fighter) : (match.sideB && match.sideB.fighter);
    const oppF = mySide === "A" ? (match.sideB && match.sideB.fighter) : (match.sideA && match.sideA.fighter);
    if (!oppF) return null;
    const tierGap = getTierDiffAdvantageV167(myF, oppF);
    const mid = String(match.matchId || "default");
    const usedIds = (issuedHistoryByMatch[mid] && issuedHistoryByMatch[mid][mySide]) ? issuedHistoryByMatch[mid][mySide] : [];

    const underdogCmds = COACH_COMMANDS_V167.filter(c => c.isUnderdogPrivilege).map(c => ({
      id: c.id,
      name: c.name,
      effectSummary: c.effectSummary,
      applied: tierGap >= 1,
      used: usedIds.indexOf(c.id) !== -1
    }));

    const oppShownWeaknesses = getHoverWeaknessesV167(oppF).map(w => {
      const counterCmds = (w.counters || []).map(cid => getCommandById(cid)).filter(Boolean);
      const hitCmd = counterCmds.find(c => usedIds.indexOf(c.id) !== -1) || null;
      return {
        id: w.id,
        text: w.text,
        counterNames: counterCmds.map(c => c.name),
        hit: Boolean(hitCmd),
        hitCmdName: hitCmd ? hitCmd.name : ""
      };
    });

    return {
      matchId: mid,
      tierGap: tierGap,
      oppName: oppF.name || "상대 선수",
      underdogCmds: underdogCmds,
      oppShownWeaknesses: oppShownWeaknesses
    };
  }

  function renderPostFightReportHtmlV169(match, mySide, isFinal) {
    const data = buildPostFightReportDataV169(match, mySide, isFinal);
    if (!data) return "";
    const udHtml = data.underdogCmds.map(c => `
      <div class="mma-pf-item-v169">
        <strong>${escHtml(c.name)}</strong>${c.used ? `<span class="mma-pf-hit-v169">사용</span>` : ""}
        <div style="color:#94a3b8; font-size:0.71rem;">${escHtml(c.effectSummary)}</div>
      </div>`).join("");
    const wkHtml = data.oppShownWeaknesses.map(w => `
      <div class="mma-pf-item-v169">
        <div style="color:#e2e8f0;">${escHtml(w.text)}</div>
        <div style="color:#7dd3fc; font-size:0.71rem;">공략 명령어: <strong>${escHtml(w.counterNames.join(" / "))}</strong>${w.hit ? `<span class="mma-pf-hit-v169">적중!</span>` : ""}</div>
      </div>`).join("");
    return `<div class="mma-postfight-v169" id="mma-postfight-v169" data-mid="${escHtml(data.matchId)}">
      <div class="mma-postfight-head-v169">
        <span class="mma-postfight-title-v169">🔎 전술 복기 (POST-FIGHT)</span>
        <span class="mma-pf-tag-v169">${data.tierGap >= 1 ? `언더독 열세(${data.tierGap}티어) · 특권 적용됨` : "동등·우세 티어 (일반 보정)"}</span>
      </div>
      <div class="mma-postfight-grid-v169">
        <div class="mma-postfight-box-v169">
          <h4>이번 경기 언더독 특권 명령어 2종</h4>
          ${udHtml}
        </div>
        <div class="mma-postfight-box-v169">
          <h4>상대(${escHtml(data.oppName)}) 핵심 약점 · 공략 명령어</h4>
          ${wkHtml}
        </div>
      </div>
    </div>`;
  }

  // v169: 본인 파이터 전체 핵심 약점 그룹 리포트 (로스터 호버/탭 팝업용)
  const STAT_GROUP_LABEL_V169 = {
    WR: "레슬링·클린치 방어",
    BJJ: "그라운드·전환 대응",
    STR: "타격 거리·궤도",
    SPD: "스텝·반응 속도",
    CRD: "체력·후반 페이싱",
    CHN: "내구·압박 버팀",
    MNT: "멘탈·페인트 반응",
    POW: "프레임·물리 힘"
  };

  function getOwnFighterWeaknessReportV169(fighter) {
    if (!fighter) return null;
    const tierKey = resolveTierKeyV167(fighter);
    const tierName = TIER_LABEL_V167[tierKey] || tierKey;
    const list = getFighterWeaknessesV167(fighter);
    const rawStats = fighter.stats || {};
    const statKeys8 = ["STR", "POW", "SPD", "WR", "BJJ", "CRD", "CHN", "MNT"];
    const statPairs = statKeys8.map(k => ({ k, v: Number.isFinite(Number(rawStats[k])) ? Number(rawStats[k]) : 50 }));
    statPairs.sort((a, b) => a.v - b.v);
    const lowestSummary = statPairs.slice(0, 3).map(p => `${p.k} ${p.v}`).join(" · ");

    const groupsMap = {};
    list.forEach(w => {
      const pk = (w.statKeys && w.statKeys[0]) || "STR";
      const lbl = STAT_GROUP_LABEL_V169[pk] || pk;
      if (!groupsMap[lbl]) groupsMap[lbl] = [];
      groupsMap[lbl].push(w.text);
    });
    const groups = Object.keys(groupsMap).map(label => ({ label, items: groupsMap[label] }));

    return {
      name: fighter.name || "내 선수",
      tierKey,
      tierName,
      totalCount: list.length,
      styleLabel: fighter.archetypeName || fighter.style || "올라운더",
      lowestSummary,
      groups
    };
  }

  function ensureOwnWeakTipEl() {
    let el = document.getElementById("mma-myweak-tip-v169");
    if (!el && typeof document !== "undefined" && document.body) {
      el = document.createElement("div");
      el.id = "mma-myweak-tip-v169";
      el.className = "mma-myweak-tip-v169";
      document.body.appendChild(el);
    }
    return el;
  }

  function showOwnWeaknessPopupV169(fighter, clientX, clientY) {
    const el = ensureOwnWeakTipEl();
    const rep = getOwnFighterWeaknessReportV169(fighter);
    if (!el || !rep) return;
    el.innerHTML = `<div class="mw-head"><span>${escHtml(rep.name)}</span><span class="wt-tier">${escHtml(rep.tierName)} · 총 ${rep.totalCount}개</span></div>
      <div class="mw-sub">${escHtml(rep.styleLabel)} · 취약 스탯: ${escHtml(rep.lowestSummary)}</div>
      ${rep.groups.map(g => `<div class="mw-grp"><div class="mw-grp-title">▸ ${escHtml(g.label)} (${g.items.length})</div><ul>${g.items.map(t => `<li>${escHtml(t)}</li>`).join("")}</ul></div>`).join("")}`;
    el.style.display = "block";
    const pad = 12;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const rect = el.getBoundingClientRect();
    let left = clientX + 14;
    let top = clientY + 12;
    if (left + rect.width + pad > vw) left = clientX - rect.width - 14;
    if (left < pad) left = pad;
    if (top + rect.height + pad > vh) top = Math.max(pad, vh - rect.height - pad);
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  function hideOwnWeaknessPopupV169() {
    const el = document.getElementById("mma-myweak-tip-v169");
    if (el) el.style.display = "none";
  }

  // 은은한 약점 공략 VFX (캔버스 버퍼 좌표계)
  function drawExploitVfxV167(bctx, targetX, targetY, elapsedSec) {
    if (!bctx) return;
    // v169: 확정 문구("틈 포착") 제거 — 아주 희미하고 짧은 링/빛번짐(글린트)만 스쳐 지나감
    const cycle = elapsedSec % 2.4;
    if (cycle > 0.72) return;
    const t = cycle / 0.72; // 0 -> 1
    const alpha = Math.sin(t * Math.PI) * 0.22;
    bctx.save();
    bctx.strokeStyle = `rgba(186, 230, 253, ${alpha.toFixed(3)})`;
    bctx.lineWidth = 1.2;
    bctx.beginPath();
    bctx.ellipse(targetX, targetY + 14, 15 + t * 10, 8 + t * 4, 0, 0, Math.PI * 2);
    bctx.stroke();

    // 미세한 빛번짐 2점
    const gAlpha = (alpha * 1.1).toFixed(3);
    bctx.fillStyle = `rgba(253, 230, 138, ${gAlpha})`;
    bctx.fillRect(Math.round(targetX - 10 - t * 6), Math.round(targetY - 2 - t * 4), 2, 2);
    bctx.fillStyle = `rgba(186, 230, 253, ${gAlpha})`;
    bctx.fillRect(Math.round(targetX + 9 + t * 6), Math.round(targetY + 2 - t * 3), 2, 2);
    bctx.restore();
  }

  // 뷰포트 클램핑된 상대 약점 호버 툴팁
  function ensureWeakTipEl() {
    let el = document.getElementById("mma-weak-tip-v167");
    if (!el && typeof document !== "undefined" && document.body) {
      el = document.createElement("div");
      el.id = "mma-weak-tip-v167";
      el.className = "mma-weak-tip-v167";
      document.body.appendChild(el);
    }
    return el;
  }

  function showWeaknessTooltipV167(fighter, clientX, clientY) {
    const el = ensureWeakTipEl();
    if (!el || !fighter) return;
    const tierKey = resolveTierKeyV167(fighter);
    const tierName = TIER_LABEL_V167[tierKey] || tierKey;
    const shown = getHoverWeaknessesV167(fighter);
    const total = TIER_WEAKNESS_COUNT_V167[tierKey] || shown.length;
    el.innerHTML = `<div class="wt-head"><span>${escHtml(fighter.name || "상대 선수")}</span><span class="wt-tier">${escHtml(tierName)} · 노출 ${shown.length}/${total}</span></div>
      <ul class="wt-list">${shown.map(w => `<li>${escHtml(w.text)}</li>`).join("")}</ul>
      <div class="wt-hint">코치 명령어로 틈을 유추해 공략하세요</div>`;
    el.style.display = "block";
    const pad = 12;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const rect = el.getBoundingClientRect();
    let left = clientX + 14;
    let top = clientY - rect.height - 10;
    if (left + rect.width + pad > vw) left = clientX - rect.width - 14;
    if (left < pad) left = pad;
    if (top < pad) top = clientY + 14;
    if (top + rect.height + pad > vh) top = Math.max(pad, vh - rect.height - pad);
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  function hideWeaknessTooltipV167() {
    const el = document.getElementById("mma-weak-tip-v167");
    if (el) el.style.display = "none";
  }

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  root.MMACoachV167 = {
    COACH_CMD_DURATION_SEC,
    TIER_WEAKNESS_COUNT_V167,
    COACH_COMMANDS_V167,
    WEAKNESS_CATALOG_V167,
    resolveTierKeyV167,
    getFighterWeaknessesV167,
    getHoverWeaknessesV167,
    getTierDiffAdvantageV167,
    checkCommandExploitV167,
    issueCommandV167,
    getCornerStateV167,
    getCombatModifiersV167,
    clearMatchContextV167,
    getOpponentCornerStatusV167,
    renderCoachPanelHtmlV167,
    updateCoachHudDomV167,
    drawExploitVfxV167,
    showWeaknessTooltipV167,
    hideWeaknessTooltipV167,
    buildPostFightReportDataV169,
    renderPostFightReportHtmlV169,
    getOwnFighterWeaknessReportV169,
    showOwnWeaknessPopupV169,
    hideOwnWeaknessPopupV169
  };
})(typeof window !== "undefined" ? window : globalThis);
