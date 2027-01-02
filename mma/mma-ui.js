/**
 * ============================================================================
 * MMA MANAGER v95 - ISOLATED UI CONTROLLER (mma/mma-ui.js)
 * ============================================================================
 * - 명칭 전면 통일: MMA MANAGER
 * - PIN 로그인 기반 영구 DB 저장/보호 (비로그인 시 조회·미리보기 안내)
 * - 16개국 국적 배지 + 에이징(18~45세) + 노쇠화(35세+) + 조기 은퇴(1% 전승) + 은퇴식/HOF(+5장/7일)
 * - FM 매니저 감성 2D 옥타곤 라이브 뷰어 + 수요일 20:00 KST 15분 결정론적 자동 진행/중계 동기화
 * - 타이틀전 플레이스홀더 카드("추후 오픈 (미정 · 다음 주 수요일 예정)")
 * - 체급군 호환 랜덤 매칭(타 PIN 소유자 풀, 부족 시 "AI 스파링" 자동 생성)
 * ============================================================================
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MMAGymUI = factory(root);
  }
})(typeof self !== "undefined" ? self : this, function (root) {
  "use strict";

  const LOCAL_STORE_KEY = "bnbc_mma_v95_store";
  const STAT_KEYS = ["STR", "SPD", "CRD", "BJJ", "WR", "POW", "CHN", "MNT"];
  const STAT_NAMES = { STR: "타격", SPD: "스피드", CRD: "체력", BJJ: "주짓수", WR: "레슬링", POW: "파워", CHN: "턱", MNT: "멘탈" };


  // v117-Step2: 성장·반칙·억울함 UI 헬퍼
  const FOCUS_CAMP_META_V117 = {
    STRIKE:   { code: "STRIKE",   label: "타격 (+25%)",   stats: "타격·스피드·파워" },
    WRESTLE:  { code: "WRESTLE",  label: "레슬링 (+25%)", stats: "레슬링·체력" },
    BJJ:      { code: "BJJ",      label: "주짓수 (+25%)", stats: "주짓수·멘탈" },
    PHYSICAL: { code: "PHYSICAL", label: "피지컬 (+25%)", stats: "체력·파워·턱" },
    MENTAL:   { code: "MENTAL",   label: "멘탈 (+25%)",   stats: "멘탈·턱" }
  };
  const GRIEVANCE_TOOLTIP_V117 = {
    HIGH: "회복 적극 활용형 · 반칙 피해 시 충분한 회복 시간(75~90%) 활용 및 심판 감점 압박(+15%p)",
    MID:  "냉정 체크형 · 보통 회복(52~68%) 후 침착하게 경기 재개",
    LOW:  "즉시 재개 투사형 · 미회복 상태(25~42%)로 즉시 전진, 시야 저하/어지럼증 위험"
  };
  function getSparringCapUiV117(pa) {
    const p = Number(pa) || 99;
    return p < 78 ? Math.max(p - 3, Math.floor(p * 0.92)) : Math.min(p - 6, 86);
  }
  function formatRoundScoreV117(rd) {
    if (!rd) return "-";
    const fmt = (s, d) => d > 0 ? `<span class="mma-score-deduct-v117">${s}(-${d})</span>` : `${s}`;
    return `R${rd.round}: ${fmt(rd.scoreA, rd.deductA || 0)} - ${fmt(rd.scoreB, rd.deductB || 0)}`;
  }
  function renderFoulBadgeV117(fighter) {
    const fp = (fighter && fighter.foulProfile) || { foulTendency: "CLEAN", grievanceLevel: "MID" };
    const t = String(fp.foulTendency || "CLEAN").toUpperCase();
    const g = String(fp.grievanceLevel || "MID").toUpperCase();
    const tLabel = t === "DIRTY" ? "⚠ 반칙형 DIRTY" : (t === "OPPORTUNISTIC" ? "기회주의" : "클린");
    const tCls = t === "DIRTY" ? "dirty" : (t === "OPPORTUNISTIC" ? "opportunistic" : "clean");
    const gTip = GRIEVANCE_TOOLTIP_V117[g] || GRIEVANCE_TOOLTIP_V117.MID;
    return `<span class="mma-foul-badge ${tCls}" title="${esc(gTip)}">${tLabel}</span>`;
  }
  function renderGrowthReportCardV117(gr, fighter, opts = {}) {
    if (!gr) return "";
    const modeLabel = gr.mode === "BB_LIVE"
      ? "BB LIVE (가중치 100%)"
      : gr.mode === "BB_SPARRING"
        ? `BB 스파링 (가중치 ${opts.fightIdx === 2 ? "40%" : (opts.fightIdx === 1 ? "65%" : "100%")} · 일 3회 체감)`
        : `평소 스파링 (오늘 ${gr.limitReached ? "1/1 완료" : "1/1 반영"} · AI 티어 ${opts.aiTierLabel || "+10%/5%"})`;
    const campMeta = FOCUS_CAMP_META_V117[(fighter && fighter.focusCamp) || "STRIKE"] || FOCUS_CAMP_META_V117.STRIKE;
    const cells = STAT_KEYS.map(k => {
      const d = Number((gr.coreDeltas && gr.coreDeltas[k]) || 0);
      const pct = Math.round(d * 100);
      const up = gr.appliedInt && gr.appliedInt[k] > 0;
      const curVal = fighter && fighter.stats ? fighter.stats[k] : 0;
      return `<div class="mma-stat-cell" style="padding:5px 7px;">
        <div class="mma-stat-top-line"><span>${STAT_NAMES[k]}</span><strong>+${pct}%</strong></div>
        ${up ? `<span class="mma-statup-badge">STAT UP! ${curVal - gr.appliedInt[k]} → ${curVal}</span>` : ""}
      </div>`;
    }).join("");
    const capWarn = (gr.mode === "BB_SPARRING" && gr.cappedStats && gr.cappedStats.length)
      ? `<div class="c-mint" style="margin-top:8px; font-weight:700;">스파링 성장 한계 도달 · 수요일 BB LIVE에서 추가 돌파 가능</div>`
      : "";
    const dailyWarn = (gr.mode === "CASUAL_SPARRING" && gr.limitReached)
      ? `<div class="c-gold" style="margin-top:8px; font-weight:700;">오늘 평소 스파링 성장 완료(1/1) · 추가 경기는 전술 연습 전용</div>`
      : "";
    const msHtml = (gr.milestonesUnlocked && gr.milestonesUnlocked.length)
      ? `<div class="c-gold" style="margin-top:8px; font-weight:800;">🏆 마일스톤 해금: ${gr.milestonesUnlocked.map(m => esc(m.label || m.id)).join(", ")}</div>`
      : "";
    return `<div class="mma-growth-report-v117">
      <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; align-items:center;">
        <strong>📈 경기 후 성장 리포트 · ${esc(modeLabel)}</strong>
        <span class="mma-badge light">집중 캠프: ${esc(campMeta.label)}</span>
      </div>
      <div class="mma-growth-grid-v117">${cells}</div>
      ${capWarn}${dailyWarn}${msHtml}
    </div>`;
  }

  // v116: 멘탈(MNT) 등급 배지 헬퍼
  function getMentalGradeBadgeV116(mntVal) {
    const v = Number.isFinite(Number(mntVal)) ? Number(mntVal) : 55;
    if (v >= 80) return { label: "강철 심장", cls: "iron", val: Math.round(v), tooltip: `MNT ${Math.round(v)} · 위기 상황에서 역전 집중력과 클러치 회복력 극대화` };
    if (v >= 65) return { label: "냉철", cls: "cool", val: Math.round(v), tooltip: `MNT ${Math.round(v)} · 압박과 도발에 흔들리지 않는 안정적인 경기 운영` };
    if (v >= 45) return { label: "평정", cls: "calm", val: Math.round(v), tooltip: `MNT ${Math.round(v)} · 평균적인 평정심과 위기 대응력` };
    return { label: "다혈질", cls: "hot", val: Math.round(v), tooltip: `MNT ${Math.round(v)} · 피격/도발 시 심리전 동요 및 무리한 난타 위험` };
  }

  function resolveFighterMentalV116(f) {
    if (!f) return 55;
    if (f.stats && Number.isFinite(Number(f.stats.MNT))) return Number(f.stats.MNT);
    if (Number.isFinite(Number(f.mental))) return Number(f.mental);
    if (f.extStats && Number.isFinite(Number(f.extStats.MENTAL))) return Number(f.extStats.MENTAL);
    return 55;
  }
  const TIER_LABEL = { ROOKIE: "루키", CONTENDER: "컨텐더", RANKER: "랭커", WORLD: "월드클래스" };
  const MOVE_CAT_LABEL = {
    ALL: "전체(150)", PUNCH: "펀치(24)", ELBOW_KNEE: "엘보우/니킥(16)", KICK: "킥(28)",
    CLINCH_TD: "클린치/TD(24)", GROUND_STRIKE: "그라운드 타격(8)", GROUND_TRANSITION: "그라운드 전환(20)", SUBMISSION: "서브미션(30)"
  };
  const POTENTIAL_BADGE = {
    BLACK_POTENTIAL:  { text: "잠재력: 블랙급 ★★★", cls: "black" },
    AWAKENED_BLACK:   { text: "블랙 개화 완료 ★",   cls: "black" },
    LOST_POTENTIAL:   { text: "잠재력 소실",          cls: "heavy" },
    FALLEN_UNDERCARD: { text: "추락: 언더카드급",     cls: "red" },
    FALLEN_LOCAL:     { text: "추락: 로컬급",         cls: "red" }
  };

  // v110: 전 화면 공통 스카우트 등급(티어) 색상 렌더링 헬퍼
  const TIER_ORDER_V110 = ["STREET", "LOCAL", "UNDERCARD", "MAINCARD", "TITLE", "BLACK", "LEGEND"];
  function getTierMetaV110(gradeCode) {
    const { gacha } = getEngines();
    if (gacha && typeof gacha.getTierMetaV110 === "function") return gacha.getTierMetaV110(gradeCode);
    const k = String(gradeCode || "LOCAL").toUpperCase();
    const fallback = {
      STREET:    { code: "STREET",    cssKey: "street",    name: "스트리트", color: "#64748b", rate: 0.47799 },
      LOCAL:     { code: "LOCAL",     cssKey: "local",     name: "로컬",     color: "#10b981", rate: 0.400 },
      UNDERCARD: { code: "UNDERCARD", cssKey: "undercard", name: "언더카드", color: "#3b82f6", rate: 0.080 },
      MAINCARD:  { code: "MAINCARD",  cssKey: "maincard",  name: "메인카드", color: "#a855f7", rate: 0.030 },
      TITLE:     { code: "TITLE",     cssKey: "title",     name: "타이틀",   color: "#f59e0b", rate: 0.010 },
      BLACK:     { code: "BLACK",     cssKey: "black",     name: "블랙",     color: "#fbbf24", rate: 0.002 },
      LEGEND:    { code: "LEGEND",    cssKey: "legend",    name: "레전드",   color: "#fde047", rate: 0.00001 }
    };
    return (gacha && gacha.GRADES && gacha.GRADES[k]) || fallback[k] || fallback.LOCAL;
  }
  function hasBlackPotV110(f) {
    return Boolean(f && (f.potentialTag === "BLACK_POTENTIAL" || f.hasBlackPotential));
  }
  function getTierCardClsV110(f) {
    const g = f ? (f.effectiveGrade || f.grade || "LOCAL") : "LOCAL";
    const meta = getTierMetaV110(g);
    const key = meta.cssKey || String(meta.code || "LOCAL").toLowerCase();
    const pot = (meta.code === "MAINCARD" && hasBlackPotV110(f)) ? " has-black-pot" : "";
    return `mma-tier-card tier-${key}${pot}`;
  }
  function renderTierDotV110(gradeCode, opts = {}) {
    const meta = getTierMetaV110(gradeCode);
    const key = meta.cssKey || String(meta.code || "LOCAL").toLowerCase();
    const pot = (meta.code === "MAINCARD" && opts.hasBlackPot) ? " has-black-pot" : "";
    const sm = opts.sm ? " sm" : "";
    const title = opts.title || meta.name;
    return `<span class="mma-tier-dot tier-${key}${pot}${sm}" title="${esc(title)}"></span>`;
  }
  function renderTierBadgeV110(gradeCode, opts = {}) {
    const meta = getTierMetaV110(gradeCode);
    const key = meta.cssKey || String(meta.code || "LOCAL").toLowerCase();
    const pot = (meta.code === "MAINCARD" && opts.hasBlackPot) ? " has-black-pot" : "";
    const sm = opts.sm ? " sm" : "";
    const lbl = opts.label || meta.name;
    const suffix = opts.suffix || "";
    const potMark = (meta.code === "MAINCARD" && opts.hasBlackPot && opts.showPotStar !== false) ? " ★" : "";
    return `<span class="mma-tier-badge tier-${key}${pot}${sm}" title="스카우트 등급: ${esc(meta.name)}">${renderTierDotV110(gradeCode, { hasBlackPot: opts.hasBlackPot, sm: true })}${esc(lbl)}${potMark}${suffix ? esc(suffix) : ""}</span>`;
  }
  function renderStageBadgeV110(stageCode) {
    const lbl = TIER_LABEL[stageCode] || stageCode || "루키";
    return `<span class="mma-stage-badge" title="경력·성장 단계 (스카우트 등급과 별개)">${esc(lbl)}</span>`;
  }
  function renderTierLegendV110() {
    const items = TIER_ORDER_V110.map(code => {
      const m = getTierMetaV110(code);
      return `<span class="lg-item">${renderTierDotV110(code, { sm: true })}<span>${esc(m.name)}</span></span>`;
    }).join("");
    return `<div class="mma-tier-legend" aria-label="스카우트 등급 색상 범례">
      <span class="lg-title">등급 색상</span>
      ${items}
      <span class="lg-item">${renderTierDotV110("MAINCARD", { hasBlackPot: true, sm: true })}<span>블랙 잠재력(골드 테두리)</span></span>
      <span class="lg-item">${renderStageBadgeV110("ROOKIE")}<span>단계 배지</span></span>
    </div>`;
  }

  let containerEl = null;
  let bridge = null;
  let store = null;
  let activeSubTab = "roster";
  let unifiedRankFilterV105 = "ALL";
  let showDummyInRankV122 = false;
  const CASH_RESET_EPOCH_V123 = "20261229_3000";
  const CASH_RESET_AMOUNT_V123 = 3000;
  let isSyncingRankV122 = false;
  const EN_SURNAME_KO_V122 = {
    "Sandhagen": "샌드하겐", "O'Malley": "오말리", "Pereira": "페레이라", "Volkanovski": "볼카노프스키",
    "Holloway": "할로웨이", "Oliveira": "올리베이라", "Poirier": "포이리에", "Gaethje": "게이치",
    "Tsarukyan": "사루키안", "Makhachev": "마카체프", "Topuria": "토푸리아", "Adesanya": "아데산야",
    "Strickland": "스트릭랜드", "Chimaev": "치마예프", "Edwards": "에드워즈", "Aspinall": "아스피날",
    "Jones": "존스", "Cooper": "쿠퍼", "Martinez": "마르티네스", "Johnson": "존슨", "Williams": "윌리엄스"
  };

  // ===== v139: 상대 PIN 유저 파이터 마우스 호버/포커스/터치 툴팁 =====
  const FTIP_STAT_META_V139 = [
    ["STR", "타격"], ["SPD", "스피드"], ["CRD", "체력"], ["BJJ", "주짓수"],
    ["WR", "레슬링"], ["POW", "파워"], ["CHN", "턱"], ["MNT", "멘탈"]
  ];
  let gymRoomSelectedFighterV142 = {};
  function getSponsorBadgeInfoV142(accOrSponsor) {
    const sp = (accOrSponsor && typeof accOrSponsor === "object" && "sponsor" in accOrSponsor)
      ? accOrSponsor.sponsor
      : accOrSponsor;
    const name = sp && typeof sp === "object" ? String(sp.name || "").trim() : "";
    if (!name) return { signed: false, name: "미계약", shortName: "미계약", label: "스폰서: 미계약", shortLabel: "미계약", cls: "none", baseWeekly: 0 };
    const shortName = name
      .replace(/^동네 정육점 후원$/, "동네 정육점")
      .replace(/^프리미엄 보충제 전문 기업$/, "프리미엄 보충제")
      .replace(/^스포츠 어패럴 파트너$/, "스포츠 어패럴")
      .replace(/^미디어 중계 파트너$/, "미디어 중계")
      .replace(/^지역\s+/, "")
      .replace(/\s+전문\s+/, " ");
    const baseWeekly = Number(sp.baseWeekly || 0);
    const cls = /글로벌/.test(name)
      ? "global"
      : (/미디어|중계/.test(name)
        ? "media"
        : (/어패럴/.test(name)
          ? "apparel"
          : (/프리미엄/.test(name) && /보충제/.test(name)
            ? "prem-supp"
            : (/보충제/.test(name)
              ? "supp"
              : (/피트니스/.test(name)
                ? "fit"
                : (/정육점/.test(name) ? "butcher" : "other"))))));
    return {
      signed: true,
      name,
      shortName,
      label: `스폰서: ${shortName}${baseWeekly > 0 ? ` (${baseWeekly}만/주)` : ""}`,
      shortLabel: shortName,
      cls,
      baseWeekly
    };
  }
  function renderSponsorBadgeV142(accOrSponsor, compact = false) {
    const info = getSponsorBadgeInfoV142(accOrSponsor);
    const txt = compact ? info.shortLabel : info.label;
    return `<span class="mma-sponsor-badge-v142 ${info.cls}" title="${esc(info.label)}">${esc(txt)}</span>`;
  }
  function buildFighterTipPayloadV139(fObj, gymLabel, wcLabel, sponsorObj) {
    const f = fObj && typeof fObj === "object" ? fObj : {};
    const statsSrc = f.stats && typeof f.stats === "object" ? f.stats : f;
    const grade = String(f.effectiveGrade || f.grade || "").toUpperCase();
    const ftipStatMax = Math.max(100, Math.min(120, Number(f.pa) || (grade === "LEGEND" ? 120 : (grade === "BLACK" ? 105 : 100))));
    const stats = {};
    let sum = 0, cnt = 0;
    FTIP_STAT_META_V139.forEach(([k]) => {
      const v = Number(statsSrc[k]);
      if (Number.isFinite(v)) {
        const cl = Math.max(0, Math.min(ftipStatMax, Math.round(v)));
        stats[k] = cl;
        sum += cl; cnt += 1;
      }
    });
    const ovr = Number.isFinite(Number(f.ovr)) ? Math.round(Number(f.ovr)) : (cnt > 0 ? Math.round(sum / cnt) : null);
    const rawName = f.name || gymLabel || "미상";
    return {
      gym: String(gymLabel || f.ownerNick || f.gymName || "").trim(),
      name: (typeof normalizeFighterNameV122 === "function" ? normalizeFighterNameV122(rawName) : String(rawName)),
      flag: String(f.flag || ""),
      nat: String(f.nationality || ""),
      grade,
      wc: String(wcLabel || (f.weightClass === "HEAVY" ? "중량급" : (f.weightClass === "LIGHT" ? "경량급" : ""))),
      age: Number.isFinite(Number(f.age)) ? Number(f.age) : null,
      elo: Number.isFinite(Number(f.elo)) ? Math.round(Number(f.elo)) : null,
      wins: Number.isFinite(Number(f.wins)) ? Number(f.wins) : 0,
      losses: Number.isFinite(Number(f.losses)) ? Number(f.losses) : 0,
      ovr,
      stats,
      heightCm: (() => {
        const b = f.body && typeof f.body === "object" ? f.body : {};
        const h = Number(b.height ?? f.heightCm ?? f.height);
        return Number.isFinite(h) && h > 0 ? Math.round(h) : null;
      })(),
      reachCm: (() => {
        const b = f.body && typeof f.body === "object" ? f.body : {};
        const r = Number(b.armReach ?? f.reachCm ?? f.armReach ?? f.reach);
        return Number.isFinite(r) && r > 0 ? Math.round(r) : null;
      })(),
      armDelta: (() => {
        const b = f.body && typeof f.body === "object" ? f.body : {};
        const d = Number(b.armDelta ?? f.armDelta);
        return Number.isFinite(d) ? Math.round(d * 10) / 10 : null;
      })(),
      stance: (() => {
        const b = f.body && typeof f.body === "object" ? f.body : {};
        const s = String(b.stance || f.stance || "").trim().toUpperCase();
        if (s === "ORT" || s === "ORTHODOX" || s === "오소독스") return "오소독스";
        if (s === "SOU" || s === "SOUTHPAW" || s === "사우스포") return "사우스포";
        if (s === "SWI" || s === "SWITCH" || s === "스위치") return "스위치";
        return s ? s : "";
      })(),
      bodyLabel: String(f.archetypeName || f.bodyTypeLabel || "").trim(),
      style: String(f.style || f.archetypeLabel || ""),
      sig: String(f.signatureLabel || (f.signature && f.signature.name) || ""),
      perk: String(f.perkLabel || f.perkCode || ""),
      pot: String(f.potentialTag || ""),
      sponsor: (sponsorObj && typeof sponsorObj === "object" && sponsorObj.name) ? { name: String(sponsorObj.name), baseWeekly: Number(sponsorObj.baseWeekly || 0) } : null
    };
  }

  // v165: 1:1 파이터 스탯 비교표 (BB LIVE 관전 호버 + 공식 중계석 상시 + BB 스파링 선택 매치업 공용)
  function renderFighterCompareTableV163(fA, fB, gymA, gymB, wcLabel, sponsorA, sponsorB, opts) {
    opts = opts || {};
    if (!fA && !fB) return "";
    const core = [
      { k: "STR", l: "타격" }, { k: "POW", l: "파워" }, { k: "SPD", l: "스피드" }, { k: "WR", l: "레슬링" },
      { k: "BJJ", l: "주짓수" }, { k: "CRD", l: "체력" }, { k: "CHN", l: "맷집" }, { k: "MNT", l: "멘탈" }
    ];
    const safeF = (f) => (f && typeof f === "object") ? f : {};
    const a = safeF(fA), b = safeF(fB);
    const getSt = (f, k) => Math.max(0, Math.round(Number((f.stats && f.stats[k]) || f[k] || 0)));
    const avgOf = (f) => {
      const vals = core.map(c => getSt(f, c.k)).filter(v => v > 0);
      if (!vals.length) return Number(f.ovr || f.overall || 0) || 0;
      return Math.round(vals.reduce((s, v) => s + v, 0) / vals.length);
    };
    const avgA = avgOf(a), avgB = avgOf(b);
    const nameA = esc(normalizeFighterNameV122(a.name || "RED 코너"));
    const nameB = esc(normalizeFighterNameV122(b.name || "BLUE 코너"));
    const styleA = esc(a.style || a.archetype || "-");
    const styleB = esc(b.style || b.archetype || "-");
    const stanceA = esc(a.stance || "-");
    const stanceB = esc(b.stance || "-");
    const recA = `${Number(a.wins || 0)}-${Number(a.losses || 0)}`;
    const recB = `${Number(b.wins || 0)}-${Number(b.losses || 0)}`;
    const phys = (f) => {
      const h = f.heightCm || f.height;
      const r = f.reachCm || f.reach;
      return (h || r) ? `${h ? h + "cm" : "-"} / ${r ? r + "cm" : "-"}` : "-";
    };
    const spA = sponsorA ? renderSponsorBadgeV142(sponsorA, true) : (a.sponsor ? renderSponsorBadgeV142(a.sponsor, true) : "");
    const spB = sponsorB ? renderSponsorBadgeV142(sponsorB, true) : (b.sponsor ? renderSponsorBadgeV142(b.sponsor, true) : "");
    const gA = a.effectiveGrade || a.grade;
    const gB = b.effectiveGrade || b.grade;
    const rowsHtml = core.map(c => {
      const va = getSt(a, c.k), vb = getSt(b, c.k);
      const tot = va + vb;
      const pa = tot > 0 ? Math.round((va / tot) * 100) : 50;
      const pb = 100 - pa;
      const winA = va > vb ? "lead" : "";
      const winB = vb > va ? "lead" : "";
      return `<div class="mma-cmp163-row">
        <div class="mma-cmp163-vals">
          <span class="a ${winA}">${va || "-"}</span>
          <span class="lbl">${c.l} (${c.k})</span>
          <span class="b ${winB}">${vb || "-"}</span>
        </div>
        <div class="mma-cmp163-bars">
          <div class="ba"><i class="${winA}" style="width:${pa}%"></i></div>
          <div class="bb"><i class="${winB}" style="width:${pb}%"></i></div>
        </div>
      </div>`;
    }).join("");
    const _gBadgesV180 = (meF, opF) => {
      const gr = (typeof window !== "undefined") ? window.MMAGrowthV179 : null;
      if (!gr || !meF) return "";
      const chips = [];
      try {
        const c = opF ? gr.getStyleCounterBonus(meF, opF) : null;
        if (c && c.active && c.badgeText) chips.push(`<span class="mma-gbadge-v180 counter">${esc(c.badgeText)}</span>`);
        const rev = opF ? gr.getRevengeBuff(meF, opF.id || opF.name) : null;
        if (rev && rev.active && rev.badgeText) chips.push(`<span class="mma-gbadge-v180 revenge">${esc(rev.badgeText)}</span>`);
        const wkNum = (typeof store !== "undefined" && store && store.league && store.league.currentWeek) || 1;
        const wv = gr.getFormWaveStatus(meF, wkNum);
        if (wv && wv.peakForm) chips.push(`<span class="mma-gbadge-v180 peak">피크 폼</span>`);
        if (wv && wv.reboundActive) chips.push(`<span class="mma-gbadge-v180 rebound">반등 투지 (+25%)</span>`);
        const syn = gr.getUnlockedSynergyCombos(meF);
        if (syn && syn.unlocked && syn.unlocked.length) chips.push(`<span class="mma-gbadge-v180 synergy">${esc(syn.unlocked[0].name)}</span>`);
      } catch (e) {}
      return chips.length ? `<div class="mma-gbadges-v180">${chips.join("")}</div>` : "";
    };
    const cls = opts.isPopover ? "mma-cmp163-card is-popover" : "mma-cmp163-card is-inline";
    const titleTxt = opts.title ? esc(opts.title) : `1:1 스탯 비교표 · ${esc(wcLabel || "")}`;
    return `<div class="${cls}">
      <div class="mma-cmp163-head">
        <div class="side a">
          <div class="nm">${gA ? renderTierDotV110(gA, { hasBlackPot: hasBlackPotV110(a), sm: true }) + " " : ""}${nameA}</div>
          <div class="sub">${esc(gymA || "-")} · OVR <b>${avgA || "-"}</b> · ${recA} ${spA}</div>
          <div class="meta">${styleA} · ${stanceA} · ${phys(a)}</div>${_gBadgesV180(a, b)}
        </div>
        <div class="mid">
          <span class="tag">${titleTxt}</span>
          <span class="vs">VS</span>
        </div>
        <div class="side b">
          <div class="nm">${nameB}${gB ? " " + renderTierDotV110(gB, { hasBlackPot: hasBlackPotV110(b), sm: true }) : ""}</div>
          <div class="sub">${spB} ${recB} · OVR <b>${avgB || "-"}</b> · ${esc(gymB || "-")}</div>
          <div class="meta">${phys(b)} · ${stanceB} · ${_gBadgesV180(b, a)}</div>
        </div>
      </div>
      <div class="mma-cmp163-grid">${rowsHtml}</div>
    </div>`;
  }



  // v167: 움직이는 상대 파이터 호버/탭 약점 툴팁 (getBoundingClientRect 캐싱으로 프레임 과호출 방지)
  (function bindWeakHoverV167() {
    if (typeof document === "undefined" || window.__bnbcWeakHoverV167Bound) return;
    window.__bnbcWeakHoverV167Bound = true;
    let cachedCanvas = null;
    let cachedRect = null;
    let cachedRectTs = 0;
    const RECT_TTL_MS = 250; // v168: 250ms TTL로 스크롤/레이아웃 변화 즉시 반영 & 60fps 리플로우 방지
    const refreshRect = (c) => {
      if (c) { cachedCanvas = c; cachedRect = c.getBoundingClientRect(); cachedRectTs = Date.now(); }
    };
    window.__bnbcWeakHoverResetRectV168 = () => { cachedRect = null; cachedRectTs = 0; };
    window.addEventListener("resize", () => { cachedRect = null; cachedRectTs = 0; }, { passive: true });
    window.addEventListener("scroll", () => { cachedRect = null; cachedRectTs = 0; }, { passive: true });
    const handlePointer = (ev, isTap) => {
      const c = document.getElementById("mma-octagon-canvas");
      if (!c || !window.MMACoachV167 || !drawOctagonFrame._lastHitboxes) return;
      if (c !== cachedCanvas || !cachedRect || isTap || (Date.now() - cachedRectTs) > RECT_TTL_MS) refreshRect(c);
      const r = cachedRect;
      if (!r || !r.width || !r.height) return;
      const px = ev.clientX;
      const py = ev.clientY;
      if (px < r.left || px > r.right || py < r.top || py > r.bottom) {
        window.MMACoachV167.hideWeaknessTooltipV167();
        return;
      }
      const hb = drawOctagonFrame._lastHitboxes;
      const lx = ((px - r.left) / r.width) * hb.lw;
      const ly = ((py - r.top) / r.height) * hb.lh;
      const inBox = (b) => b && lx >= b.x && lx <= b.x + b.w && ly >= b.y && ly <= b.y + b.h;
      const cp = document.getElementById("mma-coach-panel-v167");
      const mySide = cp ? cp.getAttribute("data-side") : null;
      let hit = null;
      if (mySide === "A" && inBox(hb.b)) hit = hb.b.fighter;
      else if (mySide === "B" && inBox(hb.a)) hit = hb.a.fighter;
      else if (!mySide) {
        if (inBox(hb.a)) hit = hb.a.fighter;
        else if (inBox(hb.b)) hit = hb.b.fighter;
      }
      if (hit) window.MMACoachV167.showWeaknessTooltipV167(hit, px, py);
      else window.MMACoachV167.hideWeaknessTooltipV167();
    };
    document.addEventListener("pointermove", (ev) => handlePointer(ev, false), { passive: true });
    // v169: 로스터 본인 파이터 약점 진단 호버/탭 팝업 (기존 스탯 툴팁과 완전 분리)
    document.addEventListener("pointerover", (ev) => {
      const trg = ev.target && ev.target.closest ? ev.target.closest("[data-myweak-fid]") : null;
      if (!trg || !window.MMACoachV167) return;
      const f = findMyFighter(trg.getAttribute("data-myweak-fid"));
      if (f) window.MMACoachV167.showOwnWeaknessPopupV169(f, ev.clientX || 0, ev.clientY || 0);
    }, { passive: true });
    document.addEventListener("pointerout", (ev) => {
      const trg = ev.target && ev.target.closest ? ev.target.closest("[data-myweak-fid]") : null;
      if (trg && window.MMACoachV167) window.MMACoachV167.hideOwnWeaknessPopupV169();
    }, { passive: true });
    document.addEventListener("click", (ev) => {
      const trg = ev.target && ev.target.closest ? ev.target.closest("[data-myweak-fid]") : null;
      if (!trg) {
        if (window.MMACoachV167 && !(ev.target && ev.target.closest && ev.target.closest("#mma-myweak-tip-v169"))) {
          window.MMACoachV167.hideOwnWeaknessPopupV169();
        }
        return;
      }
      const f = findMyFighter(trg.getAttribute("data-myweak-fid"));
      if (f && window.MMACoachV167) window.MMACoachV167.showOwnWeaknessPopupV169(f, ev.clientX || 40, ev.clientY || 40);
    });

    document.addEventListener("pointerdown", (ev) => {
      if (ev.target && ev.target.id === "mma-octagon-canvas") handlePointer(ev, true);
      else if (window.MMACoachV167) window.MMACoachV167.hideWeaknessTooltipV167();
    }, { passive: true });
  })();

  // v165: 관전 카드 호버 비교표 fixed 포털 (좌/우/상/하 잘림 0건)
  function ensureBoutVsPortalV164() {
    if (typeof document === "undefined") return null;
    let el = document.getElementById("mma-bout-vs-portal-v165");
    if (!el) {
      el = document.createElement("div");
      el.id = "mma-bout-vs-portal-v165";
      el.className = "mma-bout-vs-portal-v165";
      el.setAttribute("role", "tooltip");
      document.body.appendChild(el);
    }
    return el;
  }

  function showBoutVsPortalV164(wrapEl) {
    const portal = ensureBoutVsPortalV164();
    if (!portal || !wrapEl) return;
    const src = wrapEl.querySelector(".mma-bout-vs-pop-v165");
    if (!src) return;
    portal.innerHTML = src.innerHTML;
    portal.classList.add("is-visible");
    const rect = wrapEl.getBoundingClientRect();
    const popRect = portal.getBoundingClientRect();
    const pos = computePopoverPosV164(
      rect,
      popRect.width || Math.min(440, window.innerWidth - 24),
      popRect.height || 260,
      window.innerWidth || 1280,
      window.innerHeight || 720,
      12
    );
    portal.style.left = `${pos.left}px`;
    portal.style.top = `${pos.top}px`;
    portal.dataset.placement = pos.placement;
  }

  function hideBoutVsPortalV164() {
    if (typeof document === "undefined") return;
    const portal = document.getElementById("mma-bout-vs-portal-v165");
    if (portal) portal.classList.remove("is-visible");
  }

  if (typeof document !== "undefined" && !document.__mmaBoutVsPortalBoundV164) {
    document.__mmaBoutVsPortalBoundV164 = true;
    document.addEventListener("mouseover", (ev) => {
      const wrap = ev.target && ev.target.closest ? ev.target.closest(".mma-bout-card-wrap-v165") : null;
      if (wrap) showBoutVsPortalV164(wrap);
    });
    document.addEventListener("mouseout", (ev) => {
      const fromWrap = ev.target && ev.target.closest ? ev.target.closest(".mma-bout-card-wrap-v165") : null;
      if (!fromWrap) return;
      const toWrap = ev.relatedTarget && ev.relatedTarget.closest ? ev.relatedTarget.closest(".mma-bout-card-wrap-v165") : null;
      if (toWrap !== fromWrap) hideBoutVsPortalV164();
    });
    document.addEventListener("focusin", (ev) => {
      const wrap = ev.target && ev.target.closest ? ev.target.closest(".mma-bout-card-wrap-v165") : null;
      if (wrap) showBoutVsPortalV164(wrap);
    });
    document.addEventListener("focusout", (ev) => {
      const fromWrap = ev.target && ev.target.closest ? ev.target.closest(".mma-bout-card-wrap-v165") : null;
      if (fromWrap) hideBoutVsPortalV164();
    });
    window.addEventListener("scroll", hideBoutVsPortalV164, true);
    window.addEventListener("resize", hideBoutVsPortalV164);
  }

  function fighterTipAttrsV139(fObj, gymLabel, wcLabel, sponsorObj) {
    try {
      const payload = buildFighterTipPayloadV139(fObj, gymLabel, wcLabel, sponsorObj);
      return `tabindex="0" data-ftip-json="${esc(JSON.stringify(payload))}"`;
    } catch (e) {
      return "";
    }
  }
  function initFighterTooltipV139() {
    if (typeof document === "undefined" || window.__bnbcV139FtipBound) return;
    window.__bnbcV139FtipBound = true;
    let tipEl = document.getElementById("bnbc-v139-ftip");
    if (!tipEl) {
      tipEl = document.createElement("div");
      tipEl.id = "bnbc-v139-ftip";
      tipEl.setAttribute("role", "tooltip");
      document.body.appendChild(tipEl);
    }
    let activeTrg = null;
    function renderTipHtml(d) {
      const gKey = String(d.grade || "").toUpperCase();
      const gName = gKey === "LEGEND" ? "레전드" : gKey === "BLACK" ? "블랙" : gKey === "TITLE" ? "타이틀" : gKey === "MAINCARD" ? "메인카드" : gKey === "UNDERCARD" ? "언더카드" : gKey === "LOCAL" ? "로컬" : gKey === "STREET" ? "스트리트" : (gKey || "정보없음");
      const tierCls = gKey === "LEGEND" ? "tier-legend" : (gKey === "BLACK" ? "tier-black" : "");
      tipEl.className = tierCls ? `${tierCls}` : "";
      const statKeys = FTIP_STAT_META_V139.filter(([k]) => d.stats && d.stats[k] !== undefined);
      const statsHtml = statKeys.length
        ? `<div class="ftip-stats">${statKeys.map(([k, lbl]) => {
            const v = d.stats[k];
            const hi = v >= 70 ? "high" : "";
            return `<div class="ftip-stat-row"><span>${lbl}</span><div class="ftip-bar"><i class="${hi}" style="width:${Math.min(100, v)}%;"></i></div><strong>${v}</strong></div>`;
          }).join("")}</div>`
        : `<div class="c-muted" style="font-size:0.7rem;margin-bottom:6px;">세부 스탯 정보가 아직 동기화되지 않았습니다.</div>`;
      const traits = [];
      if (d.style) traits.push(`<div>⚔ <strong>스타일:</strong> ${esc(d.style)}</div>`);
      if (d.sig) traits.push(`<div>🔥 <strong>시그니처:</strong> ${esc(d.sig)}</div>`);
      if (d.perk) traits.push(`<div>★ <strong>특성:</strong> ${esc(d.perk)}</div>`);
      if (d.pot === "BLACK_POTENTIAL") traits.push(`<div style="color:#fde047;">✦ <strong>잠재력:</strong> 블랙급 잠재력</div>`);
      const spInfo = getSponsorBadgeInfoV142(d.sponsor);
      traits.push(`<div>🤝 <strong>스폰서:</strong> ${esc(spInfo.signed ? `${spInfo.shortName}${spInfo.baseWeekly ? ` (${spInfo.baseWeekly}만/주)` : ""}` : "미계약")}</div>`);
      const traitsHtml = traits.length ? `<div class="ftip-traits">${traits.join("")}</div>` : "";
      return `
        ${d.gym ? `<div class="ftip-gym">${esc(d.gym)}</div>` : ""}
        <div class="ftip-head">
          <div class="ftip-name">${d.flag ? esc(d.flag) + " " : ""}${esc(d.name)}</div>
          <span class="ftip-pill ${tierCls}">${esc(gName)}</span>
        </div>
        <div class="ftip-meta">
          ${d.wc ? `<span class="ftip-pill">${esc(d.wc)}</span>` : ""}
          ${d.age !== null ? `<span class="ftip-pill">${d.age}세</span>` : ""}
          <span class="ftip-pill">${d.wins}승 ${d.losses}패</span>
          ${d.elo !== null ? `<span class="ftip-pill" style="color:#5eead4;">ELO ${d.elo}</span>` : ""}
        </div>
        ${(d.heightCm !== null || d.reachCm !== null || d.stance || d.bodyLabel) ? `<div class="ftip-phys">
          ${(d.heightCm !== null || d.reachCm !== null) ? `<span class="ftip-pill">${d.heightCm !== null ? `${d.heightCm}cm` : ""}${d.heightCm !== null && d.reachCm !== null ? " · " : ""}${d.reachCm !== null ? `리치 ${d.reachCm}cm${d.armDelta !== null ? `(${d.armDelta >= 0 ? "+" : ""}${d.armDelta})` : ""}` : ""}</span>` : ""}
          ${d.stance ? `<span class="ftip-pill stance">${esc(d.stance)}</span>` : ""}
          ${d.bodyLabel ? `<span class="ftip-pill body">${esc(d.bodyLabel)}</span>` : ""}
        </div>` : ""}
        ${d.ovr !== null ? `<div class="ftip-ovr-row"><span>종합 OVR</span><span style="color:#fde047;font-size:0.9rem;">${d.ovr}</span></div>` : ""}
        ${(() => {
          try {
            const _meTip = typeof getMe === "function" ? getMe() : null;
            const _selF = _meTip && typeof findMyFighter === "function" ? (findMyFighter(store && store.uiWeekly && store.uiWeekly.selectedFighterId) || (typeof getMyFighters === "function" ? getMyFighters()[0] : null)) : null;
            if (_meTip && _selF && d.name && _h2hNormKeyV157(_selF.name) !== _h2hNormKeyV157(d.name)) {
              const _h = getH2hSummaryV157(_meTip, _selF.name, d.name);
              if (_h && _h.total > 0) {
                return `<div class="ftip-ovr-row" style="color:#fde68a;"><span>상대전적</span><span>${_h.winsA}승 ${_h.winsB}패</span></div>`;
              }
            }
          } catch (e) {}
          return "";
        })()}
        ${statsHtml}
        ${traitsHtml}`;
    }
    function positionTip(trg) {
      const rect = trg.getBoundingClientRect();
      const vw = window.innerWidth || 1024;
      const vh = window.innerHeight || 768;
      const tw = tipEl.offsetWidth || 282;
      const th = tipEl.offsetHeight || 220;
      let left = rect.left + Math.min(24, rect.width / 2);
      let top = rect.bottom + 8;
      if (left + tw > vw - 10) left = vw - tw - 10;
      if (left < 10) left = 10;
      if (top + th > vh - 10) top = Math.max(10, rect.top - th - 8);
      tipEl.style.left = `${Math.round(left)}px`;
      tipEl.style.top = `${Math.round(top)}px`;
    }
    function showTip(trg) {
      const raw = trg && trg.getAttribute && trg.getAttribute("data-ftip-json");
      if (!raw) return;
      try {
        const d = JSON.parse(raw);
        activeTrg = trg;
        tipEl.innerHTML = renderTipHtml(d);
        tipEl.classList.add("open");
        positionTip(trg);
      } catch (e) {}
    }
    function hideTip() {
      activeTrg = null;
      tipEl.classList.remove("open");
    }
    document.addEventListener("mouseenter", (e) => {
      const trg = e.target && e.target.closest ? e.target.closest("[data-ftip-json]") : null;
      if (trg) showTip(trg);
    }, true);
    document.addEventListener("mouseleave", (e) => {
      const trg = e.target && e.target.closest ? e.target.closest("[data-ftip-json]") : null;
      if (trg && trg === activeTrg) hideTip();
    }, true);
    document.addEventListener("focusin", (e) => {
      const trg = e.target && e.target.closest ? e.target.closest("[data-ftip-json]") : null;
      if (trg) showTip(trg);
    });
    document.addEventListener("focusout", (e) => {
      if (activeTrg && e.target === activeTrg) hideTip();
    });
    document.addEventListener("click", (e) => {
      const trg = e.target && e.target.closest ? e.target.closest("[data-ftip-json]") : null;
      if (!trg) { hideTip(); return; }
      if (activeTrg === trg && tipEl.classList.contains("open")) { hideTip(); }
      else { showTip(trg); }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") hideTip();
    });
  }
  initFighterTooltipV139();

  function normalizeFighterNameV122(name) {
    let s = String(name || "무명").trim();
    Object.keys(EN_SURNAME_KO_V122).forEach(en => {
      s = s.replace(new RegExp("\\b" + en + "\\b", "gi"), EN_SURNAME_KO_V122[en]);
    });
    return s;
  } // ALL | LIGHT | HEAVY
  let unifiedRankExpandedV105 = false;
  const isViewerTabV105 = (tab) => tab === "fight" || tab === "bbsparring" || tab === "casualsparring";
  let gachaBannerWeight = "LIGHT";
  let skillLabFighterId = null;
  let skillLabCategory = "ALL";
  let skillLabSearch = "";
  let retiringPreviewFighterId = null;
  let retiringTargetFighterId = null;
  let careerStatsModalFighterId = null;
  let playbackTimer = null;
  let playbackLogs = [];
  let playbackIdx = 0;
  let renderedLogCount = -1;
  let lastSpoilerRevealed = false;
  const _savedLiveResultIdsV174 = new Set();
  function shouldRevealAndSaveLiveResultV174(match, elapsedSec, durationSec) {
    if (!match || !match.result) return false;
    const dur = Math.max(0.1, Number(durationSec) || 900);
    const el = Math.max(0, Number(elapsedSec) || 0);
    return el >= dur - 0.05;
  }
  // v175: BB LIVE 완주 시 본인 계정 공식 전적/ELO/타이틀 벨트 1회 자동 반영 (멱등성 보장)
  function applyBbLiveResultToAccountV175(match, weekKey, league, accountsMap, opts) {
    opts = opts || {};
    if (!match || !match.result || !isRankedOfficialMatchV177(match)) return { applied: false, reason: "NOT_RANKED_MODE" };
    const wk = String(weekKey || match.weekKey || "W0");
    const bId = String(match.boutId || match.matchId || "");
    if (!bId) return { applied: false, reason: "NO_BOUT_ID" };
    const boutKey = `${wk}::${bId}`;
    const res = match.result;
    // v220: Normalize winner across "A"/"B", lowercase, winnerId, or winnerName (prevents win/loss inversion)
    const _normNm220 = (s) => String(s || "").replace(/^\[(?:NPC|AI\s*루키)\]\s*/gi, "").trim().toLowerCase();
    const resolveWinnerSideV220 = (rObj, mObj) => {
      if (!rObj) return "DRAW";
      const rawW = String(rObj.winner || "").trim();
      const upW = rawW.toUpperCase();
      if (upW === "A" || upW === "B" || upW === "DRAW") return upW;
      const aId = mObj && mObj.sideA && (mObj.sideA.fighterId || (mObj.sideA.fighter && mObj.sideA.fighter.id));
      const bId = mObj && mObj.sideB && (mObj.sideB.fighterId || (mObj.sideB.fighter && mObj.sideB.fighter.id));
      const wId = rObj.winnerId || rObj.winnerFighterId || "";
      if (wId && aId && String(wId) === String(aId)) return "A";
      if (wId && bId && String(wId) === String(bId)) return "B";
      const aNm = _normNm220(mObj && mObj.sideA && (mObj.sideA.fighterName || (mObj.sideA.fighter && mObj.sideA.fighter.name)));
      const bNm = _normNm220(mObj && mObj.sideB && (mObj.sideB.fighterName || (mObj.sideB.fighter && mObj.sideB.fighter.name)));
      const wNm = _normNm220(rObj.winnerName || rawW);
      if (wNm && aNm && wNm === aNm) return "A";
      if (wNm && bNm && wNm === bNm) return "B";
      return "DRAW";
    };
    const winner = resolveWinnerSideV220(res, match);
    const method = String(res.method || "DEC");
    const wc = match.weightClass || "LIGHT";
    const pvp = opts.pvpEngine || ((typeof getEngines === "function") ? getEngines().pvp : null);
    const results = [];

    function applySide(sideKey, otherKey) {
      const sObj = match[sideKey];
      const oObj = match[otherKey];
      if (!sObj || !sObj.userId || !accountsMap) return;
      let acc = accountsMap[sObj.userId];
      if (!acc) {
        const tgt = String(sObj.userId || "").trim().toLowerCase();
        const foundKey = Object.keys(accountsMap).find(k => {
          const a = accountsMap[k];
          return a && (String(k).toLowerCase() === tgt || String(a.nickname || "").toLowerCase() === tgt || String(a.memberId || "").toLowerCase() === tgt || String(a.userId || "").toLowerCase() === tgt);
        });
        if (foundKey) acc = accountsMap[foundKey];
      }
      if (!acc) return;
      if (!Array.isArray(acc.appliedBbLiveBoutIds)) acc.appliedBbLiveBoutIds = [];
      const fId = sObj.fighter && sObj.fighter.id;
      // v188 FIX: acc.roster.LIGHT/HEAVY are arrays — flatten properly instead of wrapping [array]
      const lightArr = acc.roster && acc.roster.LIGHT ? (Array.isArray(acc.roster.LIGHT) ? acc.roster.LIGHT : [acc.roster.LIGHT]) : [];
      const heavyArr = acc.roster && acc.roster.HEAVY ? (Array.isArray(acc.roster.HEAVY) ? acc.roster.HEAVY : [acc.roster.HEAVY]) : [];
      const flatRoster = [].concat(lightArr, heavyArr, Array.isArray(acc.fighters) ? acc.fighters : []);
      const normNameMatch = (a, b) => String(a || "").replace(/^\[(?:NPC|AI\s*루키)\]\s*/gi, "").trim().toLowerCase() === String(b || "").replace(/^\[(?:NPC|AI\s*루키)\]\s*/gi, "").trim().toLowerCase();
      const f = flatRoster.find(x => x && ((fId && x.id === fId) || (sObj.fighter && sObj.fighter.name && normNameMatch(x.name, sObj.fighter.name))));
      if (!f) return;
      const fighterSidePre220 = sideKey === "sideA" ? "A" : "B";
      const fighterBoutKey220 = `${boutKey}::${f.id || f.name || fighterSidePre220}`;
      if (acc.appliedBbLiveBoutIds.includes(fighterBoutKey220)) {
        results.push({ userId: sObj.userId, applied: false, reason: "ALREADY_APPLIED", boutKey: fighterBoutKey220 });
        return;
      }
      if (typeof f.elo !== "number") f.elo = 1000;
      if (typeof f.wins !== "number") f.wins = 0;
      if (typeof f.losses !== "number") f.losses = 0;
      if (typeof f.draws !== "number") f.draws = 0;
      if (typeof f.winStreak !== "number") f.winStreak = 0;
      if (typeof f.finishes !== "number") f.finishes = 0;
      if (typeof f.koWins !== "number") f.koWins = 0;
      if (typeof f.subWins !== "number") f.subWins = 0;
      if (!Array.isArray(f.finishHistory)) f.finishHistory = [];
      if (!f.bbLiveRecord || typeof f.bbLiveRecord !== "object") {
        f.bbLiveRecord = { w: 0, l: 0, d: 0, fin: 0, ko: 0, sub: 0, dec: 0, streak: 0 };
      }

      const mySideChar = sideKey === "sideA" ? "A" : "B";
      const isWin = winner === mySideChar;
      const isLoss = winner !== "DRAW" && !isWin;
      const oppElo = (oObj && oObj.fighter && typeof oObj.fighter.elo === "number") ? oObj.fighter.elo : 1000;
      const exp = 1 / (1 + Math.pow(10, (oppElo - f.elo) / 400));
      const actual = winner === "DRAW" ? 0.5 : (isWin ? 1 : 0);
      let eloDelta = Math.round(32 * (actual - exp));
      if (pvp && typeof pvp.calculateEloDelta === "function" && oObj && oObj.fighter) {
        try {
          const d = pvp.calculateEloDelta(sObj.fighter, oObj.fighter, winner, method, { isTitle: Boolean(match.isTitle), isNpcMatch: Boolean(match.isNpcMatch) });
          eloDelta = mySideChar === "A" ? d.deltaA : d.deltaB;
        } catch (e) {}
      }
      f.elo = Math.max(100, f.elo + eloDelta);
      if (match.isOfficial) {
        f.bbLiveEloDelta = (Number(f.bbLiveEloDelta) || 0) + eloDelta;
      }
      if (isWin) {
        f.wins += 1;
        f.winStreak += 1;
        const isKo = /KO|TKO/i.test(method);
        const isSub = /SUB/i.test(method);
        if (isKo) f.koWins += 1;
        if (isSub) f.subWins += 1;
        if (isKo || isSub) {
          f.finishes += 1;
        }
        if (match.isOfficial) {
          f.bbLiveRecord.w = (Number(f.bbLiveRecord.w) || 0) + 1;
          f.bbLiveRecord.streak = (Number(f.bbLiveRecord.streak) || 0) + 1;
          if (isKo) { f.bbLiveRecord.ko = (Number(f.bbLiveRecord.ko) || 0) + 1; f.bbLiveRecord.fin = (Number(f.bbLiveRecord.fin) || 0) + 1; }
          else if (isSub) { f.bbLiveRecord.sub = (Number(f.bbLiveRecord.sub) || 0) + 1; f.bbLiveRecord.fin = (Number(f.bbLiveRecord.fin) || 0) + 1; }
          else { f.bbLiveRecord.dec = (Number(f.bbLiveRecord.dec) || 0) + 1; }
        }
        f.finishHistory.unshift({ method, round: res.finishRound || 1, weekKey: wk, isWin: true, isAiRookie: Boolean(match.isAiRookieMatch || match.isNpcMatch) });
        if (f.finishHistory.length > 5) f.finishHistory.pop();
      } else if (isLoss) {
        f.losses += 1;
        f.winStreak = 0;
        if (match.isOfficial) {
          f.bbLiveRecord.l = (Number(f.bbLiveRecord.l) || 0) + 1;
          f.bbLiveRecord.streak = 0;
        }
      } else {
        f.draws += 1;
        if (match.isOfficial) {
          f.bbLiveRecord.d = (Number(f.bbLiveRecord.d) || 0) + 1;
        }
      }

      let beltEvent = null;
      // v177: 타이틀 벨트 이동/방어권은 BB LIVE 공식 타이틀전 전용 유지
      if (match.isOfficial && match.isTitle && !match.isNpcMatch && !match.isAiRookieMatch && winner !== "DRAW" && league && league.divisions && league.divisions[wc]) {
        const div = league.divisions[wc];
        if (isWin) {
          const wasChamp = div.champion && div.champion.fighterId === f.id;
          if (wasChamp) {
            div.champion.defenses = (Number(div.champion.defenses) || 0) + 1;
            const tkt = (pvp && pvp.PVP_CONFIG && pvp.PVP_CONFIG.CHAMP_DEFENSE_TICKET) ? pvp.PVP_CONFIG.CHAMP_DEFENSE_TICKET : 1;
            if (!opts.replayMode) acc.tickets = (Number(acc.tickets) || 0) + tkt;
            beltEvent = `${f.name} 타이틀 ${div.champion.defenses}차 방어 성공!`;
          } else {
            div.champion = {
              userId: sObj.userId, fighterId: f.id, fighterName: f.name,
              gymName: acc.gymName || sObj.gymName || sObj.userId,
              wonWeek: league.currentWeek || 1, wonWeekKey: wk, defenses: 0, healthyDodgeWeeks: 0
            };
            beltEvent = `신규 챔피언 등극: ${f.name}!`;
          }
        } else if (isLoss && pvp && typeof pvp.enforceGlobalSponsorEligibilityV143 === "function") {
          try { pvp.enforceGlobalSponsorEligibilityV143(acc, league, sObj.userId, "타이틀 벨트 상실"); } catch (e) {}
        }
      }

      // v178: BB_LIVE 실제 스탯/경험치 성장 1회 연동 (동일 boutKey 멱등성 공유)
      let growth = null;
      if (!opts.replayMode && match.isOfficial && pvp && typeof pvp.applyUnifiedMatchGrowth === "function") {
        try {
          const isFinishWin = isWin && /KO|TKO|SUB/i.test(method);
          growth = pvp.applyUnifiedMatchGrowth(f, "BB_LIVE", isWin, { isFinish: isFinishWin }, {
            matchMode: "BB_LIVE",
            isTitle: Boolean(match.isTitle)
          });
        } catch (e) {}
      }

      // v178: 메인카드 이상 업셋 패배 페널티 (BB LIVE & BB 스파링 전용, 평소 스파링 AI 완전 제외)
      let upsetPenalty = null;
      if (!opts.replayMode && isLoss && pvp && typeof pvp.applyUpsetDefeatPenaltyV178 === "function") {
        const oppF = (oObj && oObj.fighter) ? oObj.fighter : null;
        const _curWkForUpset180 = Number((league && league.currentWeek) || 1) || 1;
        upsetPenalty = pvp.applyUpsetDefeatPenaltyV178(f, oppF, boutKey, isRankedOfficialMatchV177(match), { currentWeekNumber: _curWkForUpset180 });
        if (upsetPenalty && upsetPenalty.applied && match.result) {
          match.result.upsetPenaltyText = upsetPenalty.summary;
        }
      }

      // v179: 상성 숙련도 & 라이벌전 리벤지 기록 갱신
      const _gr179Ui = (typeof window !== "undefined") ? window.MMAGrowthV179 : null;
      if (!opts.replayMode && _gr179Ui && oObj && oObj.fighter) {
        try {
          _gr179Ui.recordStyleMastery(f, oObj.fighter, match.isOfficial ? "BB_LIVE" : "BB_SPARRING");
          _gr179Ui.recordRivalryOutcome(f, oObj.fighter.id || oObj.fighter.name, isWin);
        } catch (e) {}
      }

      acc.appliedBbLiveBoutIds.push(fighterBoutKey220);
      if (acc.appliedBbLiveBoutIds.length > 200) acc.appliedBbLiveBoutIds.shift();
      results.push({ userId: sObj.userId, fighterName: f.name, applied: true, boutKey, isWin, isLoss, eloDelta, beltEvent, growth, upsetPenalty });
    }

    applySide("sideA", "sideB");
    if (!match.isNpcMatch) applySide("sideB", "sideA");
    const appliedAny = results.some(r => r.applied);
    return { applied: appliedAny, boutKey, results };
  }

  // v175: 일요일 22:00 KST 이후 weekKey당 1회 자동 주간 정산 가드
  function shouldRunAutoSundaySettlementV175(nowMs, lastSettledWeekKey, weekKey) {
    if (!weekKey || !nowMs) return false;
    if (String(lastSettledWeekKey || "") === String(weekKey)) return false;
    const KST_OFFSET = 9 * 60 * 60 * 1000;
    const kst = new Date(Number(nowMs) + KST_OFFSET);
    const day = kst.getUTCDay(); // 0 = 일요일
    const hour = kst.getUTCHours();
    return day === 0 && hour >= 22;
  }

  function runAutoSundaySettlementOnceV175(nowMs, stObj, deps) {
    deps = deps || {};
    if (!stObj || !stObj.weekKey) return { ran: false, reason: "NO_STORE" };
    if (!shouldRunAutoSundaySettlementV175(nowMs, stObj.lastSettledWeekKey, stObj.weekKey)) {
      return { ran: false, reason: "NOT_DUE_OR_ALREADY_SETTLED" };
    }
    const pvp = deps.pvpEngine || ((typeof getEngines === "function") ? getEngines().pvp : null);
    const gacha = deps.gachaEngine || ((typeof getEngines === "function") ? getEngines().gacha : null);
    if (!pvp || typeof pvp.runSundaySettlement !== "function") {
      return { ran: false, reason: "NO_PVP_ENGINE" };
    }
    const prevWeekKey = stObj.weekKey;
    const out = pvp.runSundaySettlement(prevWeekKey, stObj.weeklyMatchups || [], stObj.league, stObj.accounts || {}, { gachaEngine: gacha });
    stObj.lastSettledWeekKey = prevWeekKey;
    if (stObj.accounts && stObj.currentUserId && stObj.accounts[stObj.currentUserId]) {
      stObj.accounts[stObj.currentUserId].lastSettledWeekKey = prevWeekKey;
    }
    return { ran: true, weekKey: prevWeekKey, report: out };
  }

  let _lastAutoSunCheckMsV175 = 0;
  function checkAutoSundaySettlementV175() {
    const now = Date.now();
    if (now - _lastAutoSunCheckMsV175 < 60000) return;
    _lastAutoSunCheckMsV175 = now;
    try {
      if (!store || !store.weekKey) return;
      const res = runAutoSundaySettlementOnceV175(now, store, {});
      if (res && res.ran) {
        persist();
        showToast(`${res.weekKey} 일요일 22:00 KST 주간 자동 정산 완료!`);
      }
    } catch (e) {}
  }

  if (typeof window !== "undefined") {
    window.shouldRevealAndSaveLiveResultV174 = shouldRevealAndSaveLiveResultV174;
  }
  function applyBbSparringResultToAccountsV189(match, weekKey, accountsPool, opts) {
    opts = opts || {};
    if (!match || !match.result || match.isAiSparring || match.mode === "casual_sparring" || match.sparType === "casual_ai") {
      return { applied: false, reason: "NOT_BB_SPARRING" };
    }
    const wk = String(weekKey || match.weekKey || "W0");
    const bId = String(match.boutId || match.matchId || "");
    if (!bId) return { applied: false, reason: "NO_BOUT_ID" };
    const boutKey = `SPAR::${wk}::${bId}`;
    const res = match.result;
    const winner = res.winner || "DRAW";
    const method = String(res.method || "DEC");
    const isKo = /KO|TKO/i.test(method);
    const isSub = /SUB/i.test(method);
    const pvp = opts.pvpEngine || ((typeof getEngines === "function") ? getEngines().pvp : null);
    const gr = (typeof window !== "undefined") ? window.MMAGrowthV179 : null;
    const results = [];

    const findFlatFighter = (acc, sObj) => {
      if (!acc || !sObj || !sObj.fighter) return null;
      const lr = acc.roster && acc.roster.LIGHT ? (Array.isArray(acc.roster.LIGHT) ? acc.roster.LIGHT : [acc.roster.LIGHT]) : [];
      const hr = acc.roster && acc.roster.HEAVY ? (Array.isArray(acc.roster.HEAVY) ? acc.roster.HEAVY : [acc.roster.HEAVY]) : [];
      const all = [].concat(lr, hr, Array.isArray(acc.fighters) ? acc.fighters : []);
      const fid = sObj.fighter.id;
      const fnm = String(sObj.fighter.name || "").trim().toLowerCase();
      return all.find(x => x && ((fid && x.id === fid) || (fnm && String(x.name || "").trim().toLowerCase() === fnm))) || null;
    };

    const applySide = (sideKey, otherKey) => {
      const sObj = match[sideKey];
      const oObj = match[otherKey];
      if (!sObj || !sObj.userId || !accountsPool) return;
      // Match account by exact key or canonical lowercase nickname/userId
      let acc = accountsPool[sObj.userId];
      if (!acc) {
        const tgt = String(sObj.userId || "").trim().toLowerCase();
        const foundKey = Object.keys(accountsPool).find(k => {
          const a = accountsPool[k];
          return a && (String(k).toLowerCase() === tgt || String(a.nickname || "").toLowerCase() === tgt || String(a.memberId || "").toLowerCase() === tgt);
        });
        if (foundKey) acc = accountsPool[foundKey];
      }
      if (!acc) return;
      if (!Array.isArray(acc.appliedBbSparBoutIds)) acc.appliedBbSparBoutIds = [];
      if (acc.appliedBbSparBoutIds.includes(boutKey)) {
        results.push({ userId: sObj.userId, applied: false, reason: "ALREADY_APPLIED", boutKey });
        return;
      }
      const f = findFlatFighter(acc, sObj);
      if (!f) return;
      if (typeof f.elo !== "number") f.elo = 1000;
      if (!f.bbSparRecord || typeof f.bbSparRecord !== "object") f.bbSparRecord = { w: 0, l: 0, d: 0, fin: 0, ko: 0, sub: 0, dec: 0, streak: 0 };

      const myChar = sideKey === "sideA" ? "A" : "B";
      const isWin = winner === myChar;
      const isLoss = winner !== "DRAW" && !isWin;
      const oppElo = (oObj && oObj.fighter && typeof oObj.fighter.elo === "number") ? oObj.fighter.elo : 1000;
      const exp = 1 / (1 + Math.pow(10, (oppElo - f.elo) / 400));
      const actual = winner === "DRAW" ? 0.5 : (isWin ? 1 : 0);
      let eloDelta = Math.round(16 * (actual - exp));
      if (pvp && typeof pvp.calculateEloDelta === "function" && oObj && oObj.fighter) {
        try {
          const d = pvp.calculateEloDelta(sObj.fighter, oObj.fighter, winner, method, { isTitle: false, isSparring: true });
          eloDelta = myChar === "A" ? d.deltaA : d.deltaB;
        } catch (e) {}
      }
      f.elo = Math.max(100, f.elo + eloDelta);
      f.bbSparEloDelta = (Number(f.bbSparEloDelta) || 0) + eloDelta;
      if (isWin) {
        f.bbSparRecord.w = (Number(f.bbSparRecord.w) || 0) + 1;
        f.bbSparRecord.streak = (Number(f.bbSparRecord.streak) || 0) + 1;
        if (isKo) { f.bbSparRecord.ko = (Number(f.bbSparRecord.ko) || 0) + 1; f.bbSparRecord.fin = (Number(f.bbSparRecord.fin) || 0) + 1; }
        else if (isSub) { f.bbSparRecord.sub = (Number(f.bbSparRecord.sub) || 0) + 1; f.bbSparRecord.fin = (Number(f.bbSparRecord.fin) || 0) + 1; }
        else { f.bbSparRecord.dec = (Number(f.bbSparRecord.dec) || 0) + 1; }
      } else if (isLoss) {
        f.bbSparRecord.l = (Number(f.bbSparRecord.l) || 0) + 1;
        f.bbSparRecord.streak = 0;
      } else {
        f.bbSparRecord.d = (Number(f.bbSparRecord.d) || 0) + 1;
      }
      let upsetPenalty = null;
      if (isLoss && pvp && typeof pvp.applyUpsetDefeatPenaltyV178 === "function") {
        try {
          upsetPenalty = pvp.applyUpsetDefeatPenaltyV178(f, oObj && oObj.fighter, boutKey, true, { currentWeekNumber: 1 });
        } catch (e) {}
      }
      if (gr && oObj && oObj.fighter) {
        try {
          gr.recordStyleMastery(f, oObj.fighter, "BB_SPARRING");
          gr.recordRivalryOutcome(f, oObj.fighter.id || oObj.fighter.name, isWin);
        } catch (e) {}
      }
      acc.appliedBbSparBoutIds.push(boutKey);
      if (acc.appliedBbSparBoutIds.length > 200) acc.appliedBbSparBoutIds.shift();
      results.push({ userId: sObj.userId, fighterName: f.name, applied: true, boutKey, isWin, isLoss, eloDelta, upsetPenalty });
    };

    applySide("sideA", "sideB");
    applySide("sideB", "sideA");
    return { applied: results.some(r => r.applied), boutKey, results };
  }
  window.applyBbSparringResultToAccountsV189 = applyBbSparringResultToAccountsV189;
  // v203: 완전 멱등(idempotent) BB LIVE 재계산 엔진
  // 기존 부풀려진 bbLiveRecord/wins/losses/draws/finishes/ELO/appliedBbLiveBoutIds를 0 / 1000(+스파링 delta)으로 초기화한 뒤
  // (weekKey, boutId) 기준 중복 제거된 공식 BB LIVE 경기만 딱 1회씩 재생(replay)한다. BB 스파링 전적/ELO는 100% 보존.
  function recomputeBbLiveFromMatchesV203(matches, weekKey, league, accountsMap, opts) {
    opts = opts || {};
    if (!accountsMap || typeof accountsMap !== "object") return { applied: false, replayedCount: 0, resetFighters: 0 };
    const defaultWk = String(weekKey || "W0");
    // 1) 고유 (weekKey::boutId) 기준 중복 제거
    const uniqueMap = new Map();
    const list = Array.isArray(matches) ? matches : [];
    for (const m of list) {
      if (!m || !m.result || !isRankedOfficialMatchV177(m)) continue;
      if (!m.isOfficial) continue;
      const wk = String(m.weekKey || defaultWk);
      const bId = String(m.boutId || m.matchId || "");
      if (!bId) continue;
      const key = `${wk}::${bId}`;
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, { match: m, weekKey: wk });
      }
    }
    const uniqueBouts = Array.from(uniqueMap.values());
    // 2) BB LIVE 전용 필드만 초기화 (BB 스파링 전적/ELO/티켓/자산은 100% 보존)
    let resetFighters = 0;
    const seenFighterObjs = new Set();
    Object.values(accountsMap).forEach(acc => {
      if (!acc || typeof acc !== "object") return;
      acc.appliedBbLiveBoutIds = [];
      const lightArr = acc.roster && acc.roster.LIGHT ? (Array.isArray(acc.roster.LIGHT) ? acc.roster.LIGHT : [acc.roster.LIGHT]) : [];
      const heavyArr = acc.roster && acc.roster.HEAVY ? (Array.isArray(acc.roster.HEAVY) ? acc.roster.HEAVY : [acc.roster.HEAVY]) : [];
      const flatRoster = [].concat(lightArr, heavyArr, Array.isArray(acc.fighters) ? acc.fighters : []);
      flatRoster.forEach(f => {
        if (!f || typeof f !== "object" || seenFighterObjs.has(f)) return;
        seenFighterObjs.add(f);
        if (!f.bbSparRecord || typeof f.bbSparRecord !== "object") {
          f.bbSparRecord = { w: 0, l: 0, d: 0, fin: 0 };
        }
        const sparDelta = Number(f.bbSparEloDelta) || 0;
        f.bbLiveRecord = { w: 0, l: 0, d: 0, fin: 0, ko: 0, sub: 0, dec: 0, streak: 0 };
        f.bbLiveEloDelta = 0;
        f.wins = 0;
        f.losses = 0;
        f.draws = 0;
        f.winStreak = 0;
        f.finishes = 0;
        f.koWins = 0;
        f.subWins = 0;
        f.elo = Math.max(100, 1000 + sparDelta);
        f.finishHistory = Array.isArray(f.finishHistory) ? f.finishHistory.filter(h => h && h.source === "BB_SPARRING") : [];
        resetFighters++;
      });
    });
    // 3) 중복 제거된 공식 BB LIVE 경기를 딱 1회씩 재생
    let appliedAny = false;
    let replayedCount = 0;
    const replayOpts = Object.assign({}, opts, { replayMode: true, selfHeal: false });
    for (const item of uniqueBouts) {
      const r = applyBbLiveResultToAccountV175(item.match, item.weekKey, league, accountsMap, replayOpts);
      if (r && r.applied) {
        appliedAny = true;
        replayedCount++;
      }
    }
    // 4) v205: 공식 합산 = BB LIVE + BB 스파링(실시간 PvP) 2종만 강제 반영 (평소 AI 스파링 100% 제외)
    seenFighterObjs.forEach(f => {
      const lr = f.bbLiveRecord || {};
      const sr = f.bbSparRecord || {};
      const lw = Number(lr.w ?? lr.wins ?? 0) || 0;
      const ll = Number(lr.l ?? lr.losses ?? 0) || 0;
      const ld = Number(lr.d ?? lr.draws ?? 0) || 0;
      const lko = Number(lr.ko ?? lr.koWins ?? 0) || 0;
      const lsub = Number(lr.sub ?? lr.subWins ?? 0) || 0;
      const lfin = Number(lr.fin ?? lr.finishes ?? (lko + lsub)) || 0;
      const sw = Number(sr.w ?? sr.wins ?? 0) || 0;
      const sl = Number(sr.l ?? sr.losses ?? 0) || 0;
      const sd = Number(sr.d ?? sr.draws ?? 0) || 0;
      const sko = Number(sr.ko ?? sr.koWins ?? 0) || 0;
      const ssub = Number(sr.sub ?? sr.subWins ?? 0) || 0;
      const sfin = Number(sr.fin ?? sr.finishes ?? (sko + ssub)) || 0;
      f.wins = lw + sw;
      f.losses = ll + sl;
      f.draws = ld + sd;
      f.koWins = lko + sko;
      f.subWins = lsub + ssub;
      f.finishes = lfin + sfin;
      f.winStreak = (Number(lr.streak) || 0) + (Number(sr.streak) || 0);
      f.elo = Math.max(100, 1000 + (Number(f.bbLiveEloDelta) || 0) + (Number(f.bbSparEloDelta) || 0));
    });
    return { applied: appliedAny, replayedCount, uniqueBoutCount: uniqueBouts.length, resetFighters };
  }

  function getFighterOfficialBreakdownV205(f) {
    const lr = (f && f.bbLiveRecord) || {};
    const sr = (f && f.bbSparRecord) || {};
    const pct = (w, l, d) => {
      const tot = w + l + d;
      return tot > 0 ? Math.round((w / tot) * 100) : 0;
    };
    const lw = Number(lr.w ?? lr.wins ?? 0) || 0;
    const ll = Number(lr.l ?? lr.losses ?? 0) || 0;
    const ld = Number(lr.d ?? lr.draws ?? 0) || 0;
    const lko = Number(lr.ko ?? lr.koWins ?? 0) || 0;
    const lsub = Number(lr.sub ?? lr.subWins ?? 0) || 0;
    const lfin = Number(lr.fin ?? lr.finishes ?? (lko + lsub)) || 0;
    const ldec = Number(lr.dec ?? lr.decWins ?? Math.max(0, lw - lfin)) || 0;
    const sw = Number(sr.w ?? sr.wins ?? 0) || 0;
    const sl = Number(sr.l ?? sr.losses ?? 0) || 0;
    const sd = Number(sr.d ?? sr.draws ?? 0) || 0;
    const sko = Number(sr.ko ?? sr.koWins ?? 0) || 0;
    const ssub = Number(sr.sub ?? sr.subWins ?? 0) || 0;
    const sfin = Number(sr.fin ?? sr.finishes ?? (sko + ssub)) || 0;
    const sdec = Number(sr.dec ?? sr.decWins ?? Math.max(0, sw - sfin)) || 0;
    const liveElo = Number(f && f.bbLiveEloDelta) || 0;
    const sparElo = Number(f && f.bbSparEloDelta) || 0;
    const ow = lw + sw, ol = ll + sl, od = ld + sd;
    const oko = lko + sko, osub = lsub + ssub, odec = ldec + sdec, ofin = lfin + sfin;
    const recentOfficial = (Array.isArray(f && f.finishHistory) ? f.finishHistory : [])
      .filter(h => h && !h.isAiRookie && h.source !== "CASUAL_AI")
      .slice(0, 3);
    return {
      live: { w: lw, l: ll, d: ld, ko: lko, sub: lsub, dec: ldec, fin: lfin, streak: Number(lr.streak) || 0, eloDelta: liveElo, winRate: pct(lw, ll, ld) },
      spar: { w: sw, l: sl, d: sd, ko: sko, sub: ssub, dec: sdec, fin: sfin, streak: Number(sr.streak) || 0, eloDelta: sparElo, winRate: pct(sw, sl, sd) },
      official: { w: ow, l: ol, d: od, ko: oko, sub: osub, dec: odec, fin: ofin, streak: (Number(lr.streak) || 0) + (Number(sr.streak) || 0), winRate: pct(ow, ol, od) },
      elo: Math.max(100, 1000 + liveElo + sparElo),
      recentOfficial
    };
  }

  function ensureHudStyleV211() {
    if (typeof document === "undefined" || !document.head) return;
    if (document.getElementById("mma-hud-v211-css")) return;
    const st = document.createElement("style");
    st.id = "mma-hud-v211-css";
    st.textContent = `
      #tab-mma-gym .mma-oct-bar{position:relative;cursor:help;}
      #tab-mma-gym .mma-bar-tip-v211{display:none;position:absolute;z-index:80;bottom:calc(100% + 6px);left:0;min-width:210px;max-width:265px;padding:7px 9px;border-radius:8px;background:rgba(15,23,42,0.97);border:1px solid rgba(148,163,184,0.45);color:#f8fafc;font-size:0.68rem;line-height:1.4;font-weight:500;box-shadow:0 8px 20px rgba(0,0,0,0.45);pointer-events:none;white-space:normal;text-align:left;}
      #tab-mma-gym .mma-oct-side.right .mma-bar-tip-v211{left:auto;right:0;}
      #tab-mma-gym .mma-oct-bar:hover .mma-bar-tip-v211,#tab-mma-gym .mma-oct-bar:focus-within .mma-bar-tip-v211{display:block;}
      #tab-mma-gym .mma-bar-tip-v211 strong{color:#fde68a;font-weight:800;}
      @keyframes mmaRagePulseV211{0%,100%{box-shadow:0 0 8px rgba(239,68,68,0.65),0 0 14px rgba(245,158,11,0.45);}50%{box-shadow:0 0 15px rgba(239,68,68,0.95),0 0 24px rgba(251,191,36,0.85);}}
      #tab-mma-gym .mma-rage-portrait-v211{border-color:#f59e0b !important;animation:mmaRagePulseV211 1.1s ease-in-out infinite;}
      #tab-mma-gym .mma-rage-hp-v211{animation:mmaRagePulseV211 1.1s ease-in-out infinite;}
      #tab-mma-gym .mma-rage-badge-v211{display:inline-block;padding:1px 6px;border-radius:999px;font-size:0.62rem;font-weight:900;background:linear-gradient(135deg,#dc2626,#f59e0b);color:#fff;margin-left:4px;margin-right:4px;letter-spacing:0.03em;box-shadow:0 0 8px rgba(239,68,68,0.7);vertical-align:middle;}
    `;
    document.head.appendChild(st);
  }
  function ensureRankStyleV205() {
    if (typeof document === "undefined" || !document.head) return;
    if (document.getElementById("mma-rank-v205-css")) return;
    const st = document.createElement("style");
    st.id = "mma-rank-v205-css";
    st.textContent = `
      .mma-elo-grid-v205{display:grid;grid-template-columns:1fr;gap:14px;min-width:0;}
      .mma-elo-card-v205{min-width:0;overflow:hidden;}
      .mma-elo-table-v205{width:100%;border-collapse:collapse;}
      .mma-elo-table-v205 th,.mma-elo-table-v205 td{padding:9px 10px;vertical-align:middle;}
      .mma-rec-sub-v205{font-size:0.64rem;color:#94a3b8;margin-top:2px;white-space:nowrap;}
      .mma-det-btn-v205{padding:2px 7px;font-size:0.66rem;border-radius:999px;border:1px solid rgba(148,163,184,0.35);background:rgba(30,41,59,0.7);color:#e2e8f0;cursor:pointer;margin-left:5px;}
      .mma-det-btn-v205:hover{border-color:#38bdf8;color:#38bdf8;}
      .mma-rank-detail-row-v205 td{background:rgba(15,23,42,0.82);padding:10px 14px;border-top:1px dashed rgba(148,163,184,0.25);}
      .mma-det-grid-v205{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;}
      .mma-det-box-v205{border:1px solid rgba(148,163,184,0.2);border-radius:10px;padding:8px 10px;background:rgba(30,41,59,0.5);font-size:0.74rem;line-height:1.45;}
      .mma-det-note-v205{margin-top:6px;font-size:0.68rem;color:#94a3b8;}
      /* v209: 고대비 다크 테마 가독성 고정 */
      #tab-mma-gym .mma-unified-rank-v105 .mma-rank-fcell strong,
      #tab-mma-gym .mma-elo-table-v205 .mma-ftip-trg strong,
      #tab-mma-gym .mma-champ-slot-body strong,
      #tab-mma-gym .mma-unified-rank-v105 .mma-table td > strong,
      #tab-mma-gym .mma-elo-table-v205 td > strong{color:#f8fafc !important;font-weight:700 !important;}
      #tab-mma-gym .mma-unified-rank-v105 .mma-table td.num strong,
      #tab-mma-gym .mma-elo-table-v205 td.num strong{color:#e2e8f0 !important;font-weight:700 !important;}
      #tab-mma-gym .mma-unified-rank-v105 .mma-table td.num.c-mint strong,
      #tab-mma-gym .mma-elo-table-v205 td.num.c-mint strong{color:#34d399 !important;}
      #tab-mma-gym .mma-rec-sub-v205,
      #tab-mma-gym .mma-det-note-v205,
      #tab-mma-gym .mma-unified-rank-v105 td.c-muted,
      #tab-mma-gym .mma-elo-table-v205 td .c-muted{color:#94a3b8 !important;}
      #tab-mma-gym .mma-det-box-v205{color:#e2e8f0 !important;}
      #tab-mma-gym .mma-det-box-v205 strong{color:#f8fafc !important;}
      #tab-mma-gym .bnbc-src-badge-v209{display:inline-block;padding:1px 6px;border-radius:999px;font-size:0.62rem;font-weight:800;line-height:1.35;margin-right:4px;vertical-align:middle;}
      #tab-mma-gym .bnbc-src-badge-v209.live{background:rgba(239,68,68,.2);color:#fca5a5;border:1px solid rgba(239,68,68,.55);}
      #tab-mma-gym .bnbc-src-badge-v209.spar{background:rgba(16,185,129,.2);color:#6ee7b7;border:1px solid rgba(16,185,129,.5);}
      #tab-mma-gym .bnbc-hist-row-v209{display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding:3px 0;border-bottom:1px dashed rgba(148,163,184,0.16);font-size:0.72rem;}
      #tab-mma-gym .bnbc-hist-row-v209:last-child{border-bottom:none;}
      #tab-mma-gym .bnbc-hist-res-v209.win{color:#6ee7b7 !important;font-weight:700;}
      #tab-mma-gym .bnbc-hist-res-v209.loss{color:#fda4af !important;font-weight:700;}
      @media (max-width:720px){
        .mma-elo-table-v205 th,.mma-elo-table-v205 td{padding:7px 6px;font-size:0.76rem;}
        .mma-rec-sub-v205{font-size:0.6rem;}
      }
    `;
    document.head.appendChild(st);
  }
  const _expandedRankDetailKeysV205 = new Set();
  function collectBbLiveMatchesForWeekV203(sched) {
    const out = [];
    const wk = (sched && sched.weekKey) || (store && store.weekKey) || "W0";
    if (viewerState && viewerState.match && viewerState.match.isOfficial && viewerState.match.result) {
      out.push(Object.assign({ weekKey: viewerState.match.weekKey || wk }, viewerState.match));
    }
    if (store && Array.isArray(store.weeklyMatchups)) {
      for (const wm of store.weeklyMatchups) {
        if (wm && wm.isOfficial && wm.result) out.push(Object.assign({ weekKey: wm.weekKey || wk }, wm));
      }
    }
    if (sched && typeof getOrBuildBbLiveBracketV100 === "function") {
      try {
        const br = getOrBuildBbLiveBracketV100(sched);
        if (br && Array.isArray(br.matchups)) {
          for (const m of br.matchups) {
            const hyd = hydrateBbLiveMatchForViewerV100(m, sched);
            if (!hyd || !hyd.result) continue;
            _bbLiveResultCacheV188[`${wk}::${m.matchId}`] = hyd.result;
            out.push(Object.assign({ weekKey: hyd.weekKey || wk }, hyd));
          }
        }
      } catch (e) {}
    }
    return out;
  }
  if (typeof window !== "undefined") {
    window.recomputeBbLiveFromMatchesV203 = recomputeBbLiveFromMatchesV203;
    window.getFighterOfficialBreakdownV205 = getFighterOfficialBreakdownV205;
    window.applyBbLiveResultToAccountV175 = applyBbLiveResultToAccountV175;
    window.__BNBC_MMA_UI_READY_V220 = true;
    window.getBnbcMmaStoreV220 = () => store;
    window.shouldRunAutoSundaySettlementV175 = shouldRunAutoSundaySettlementV175;
    window.runAutoSundaySettlementOnceV175 = runAutoSundaySettlementOnceV175;
  }

  // v176: 수요일 20:20 KST 공식 집계 완료 판정 및 자동 1회 일괄 반영
  function shouldRunAutoBbLiveTallyV176(nowMs, sched) {
    if (!sched) return false;
    const endMs = Number(sched.wedEndMs) || 0;
    const tallyMs = Number(sched.wedTallyMs) || (endMs > 0 ? endMs + 5 * 60 * 1000 : 0);
    if (!tallyMs) return false;
    return Number(nowMs) >= tallyMs;
  }

  const _bbLiveResultCacheV188 = {};
  const _talliedWeeksDoneV188 = new Set();
  let _lastAutoTallyCheckMsV176 = 0;
  function getOrComputeBbLiveBoutResultV188(m, sched) {
    if (!m || !m.matchId) return null;
    const wk = (sched && sched.weekKey) || m.weekKey || "W0";
    const key = `${wk}::${m.matchId}`;
    if (_bbLiveResultCacheV188[key]) return _bbLiveResultCacheV188[key];
    if (m.result && m.result.winner) {
      _bbLiveResultCacheV188[key] = m.result;
      return m.result;
    }
    try {
      const hyd = hydrateBbLiveMatchForViewerV100(m, sched);
      if (hyd && hyd.result) {
        _bbLiveResultCacheV188[key] = hyd.result;
        return hyd.result;
      }
    } catch (e) {}
    return null;
  }

  function checkAutoTallyBbLiveV176(nowMs, opts) {
    opts = opts || {};
    const now = Number(nowMs) || Date.now();
    if (!opts.force && (now - _lastAutoTallyCheckMsV176 < 15000)) return false;
    _lastAutoTallyCheckMsV176 = now;
    try {
      const sched = getKstScheduleV98(now);
      if (!shouldRunAutoBbLiveTallyV176(now, sched)) return false;
      if (!store || !store.accounts) return false;
      const wk = sched.weekKey || store.weekKey;
      // v188 FIX: merge hubAccounts + store.accounts so every PIN manager's bouts get tallied locally too
      const hubAccs = (bridge && typeof bridge.getHubAccounts === "function" ? bridge.getHubAccounts() : null) || {};
      const tallyPool = Object.assign({}, hubAccs, store.accounts);
      let appliedAny = false;
      let appliedForMe = false;
      const curUid = store.currentUserId;

      const needsNormalizeV203 = Boolean(opts.force || opts.resetReplay || store.bbLiveNormalizedVersion !== "v203");
      if (!needsNormalizeV203 && _talliedWeeksDoneV188.has(wk)) {
        return false;
      }
      const candidatesV203 = collectBbLiveMatchesForWeekV203(sched);
      if (candidatesV203.length > 0) {
        const rr = recomputeBbLiveFromMatchesV203(candidatesV203, wk, store.league, tallyPool, {});
        appliedAny = Boolean(rr && rr.applied);
        appliedForMe = appliedAny && Boolean(curUid);
        store.bbLiveNormalizedVersion = "v203";
        _talliedWeeksDoneV188.add(wk);
        if (appliedForMe || needsNormalizeV203) {
          try { persist(); } catch (e) {}
          if (bridge && typeof bridge.syncToCloud === "function") {
            try { Promise.resolve(bridge.syncToCloud()).catch(err => { if (window.BNBC_CORE) window.BNBC_CORE.recordError("syncToCloud", err); }); } catch (e) {}
          }
        }
        try {
          if (typeof render === "function" && activeSubTab === "league") render();
        } catch (e) {}
        if (appliedForMe && !opts.silent) showToast("BB LIVE 20:20 KST 공식 집계가 완료되어 랭킹·벨트·전적에 반영되었습니다.");
      }
      return appliedAny;
    } catch (e) { if (typeof console !== 'undefined' && console.warn) console.warn('[BNBC v193] checkAutoTallyBbLiveV176 error:', e); return false; }
  }
  if (typeof window !== "undefined") {
    window.shouldRunAutoBbLiveTallyV176 = shouldRunAutoBbLiveTallyV176;
  }
  let statsRoundFilter = "ALL";
  let viewerRaf = null;
  let viewerTimer = null;
  let viewerState = {
    mode: "LIVE",     // "LIVE" | "REPLAY"
    speed: 1,         // 1 | 5 | 15
    paused: false,
    elapsedSec: 0,    // 0 ~ 900 (15분)
    durationSec: 900,
    lastTickMs: 0,
    match: null,
    timeline: []
  };
  let eventsBound = false;
  let mountedOwnerKey = null;
  let mountedAuthState = null;

  function isGuestGymName(name) {
    const s = String(name || "").trim();
    if (!s) return true;
    return /게스트\s*체험|상단\s*PIN\s*로그인\s*필요|조회·미리보기|비로그인\s*미리보기/i.test(s);
  }

  function purgeGuestStorageOnLogin() {
    if (bridge && typeof bridge.clearGuestLocalStorage === "function") {
      try { bridge.clearGuestLocalStorage(); } catch (e) {}
    }
    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (
          k === LOCAL_STORE_KEY ||
          /guest_preview/i.test(k) ||
          /^bnbc_mma_v9[0-9]_(store|cache)_guest$/i.test(k) ||
          /^bnbc_bb_sparring_v103_guest/i.test(k)
        ) {
          toRemove.push(k);
        }
      }
      toRemove.forEach(k => { try { localStorage.removeItem(k); } catch (e) {} });
    } catch (e) {}
  }
  let soundEnabled = false;
  let lastBellKey = "";
  let _lastFxEvIdxV241 = -1;
  let bellBannerText = "";
  let bellBannerUntilMs = 0;
  let bbLiveWeightFilter = "ALL"; // ALL | LIGHT | HEAVY
  let bbLiveSelectedMatchId = null;
  let selectedSparTauntV208 = "";
  function getSanitizedTauntV208(raw) {
    const fl = (typeof window !== "undefined") ? window.BNBC_MMA_FLAIR : null;
    if (fl && typeof fl.sanitizeTauntText === "function") return fl.sanitizeTauntText(raw || "");
    return String(raw || "").replace(/<[^>]*>/g, "").replace(/[\r\n]+/g, " ").trim().slice(0, 30);
  }
  function normalizeWeightClassV209(wc) {
    const s = String(wc || "").trim().toUpperCase();
    if (s === "HEAVY" || s === "HW" || s === "중량급" || s === "HEAVYWEIGHT") return "HEAVY";
    if (s === "LIGHT" || s === "LW" || s === "경량급" || s === "LIGHTWEIGHT") return "LIGHT";
    return s;
  }
  function isSameWeightClassV209(fA, fB) {
    const a = normalizeWeightClassV209((fA && (fA.weightClass || fA.wc)) || fA);
    const b = normalizeWeightClassV209((fB && (fB.weightClass || fB.wc)) || fB);
    return Boolean(a && b && a === b);
  }
  if (typeof window !== "undefined") {
    function canStartBbSparringFightV211(status) { const s = String(status || '').trim().toLowerCase(); return s === 'accepted' || s === 'active' || s === 'live'; }
  window.canStartBbSparringFightV211 = canStartBbSparringFightV211;
  window.normalizeWeightClassV209 = normalizeWeightClassV209;
    window.isSameWeightClassV209 = isSameWeightClassV209;
  }
  function collectOfficialMatchesForRivalryV208() {
    const out = [];
    const seen = new Set();
    const pushIf = (m) => {
      const _mMode = String((m && (m.mode || m.sparType)) || "").toLowerCase();
      if (!m || m.isAiSparring || m.isAiRookieMatch || m.vsAi || _mMode === "casual_sparring" || _mMode === "casual_ai") return;
      const k = String(m.matchId || m.id || "") || (Math.random().toString(36));
      if (m.matchId && seen.has(k)) return;
      if (m.matchId) seen.add(k);
      out.push(m);
    };
    if (store && Array.isArray(store.weeklyMatchups)) store.weeklyMatchups.forEach(pushIf);
    if (store && Array.isArray(store.matchHistory)) store.matchHistory.forEach(pushIf);
    if (store && Array.isArray(store.bbSparHistory)) store.bbSparHistory.forEach(pushIf);
    if (store && store.accounts && typeof store.accounts === "object") {
      Object.values(store.accounts).forEach(acc => {
        if (!acc) return;
        if (Array.isArray(acc.matchHistory)) acc.matchHistory.forEach(pushIf);
        if (Array.isArray(acc.bbSparHistory)) acc.bbSparHistory.forEach(pushIf);
      });
    }
    return out;
  }
  let bbLiveCachedBracket = null;
  let _bbLivePollTimerV173 = null;
  let _bbLivePollInFlightV213 = false;
  let _bbLiveRefreshInFlightV241 = false;
  let _lastBbLiveEntrySigV241 = "";

  function isBbLivePreviewSafeV241(sched) {
    if (!sched) return false;
    return !sched.isLiveNow && !sched.isLocked && !sched.isPostMatch && !sched.isTallying && !sched.isTallyDone;
  }

  function computeBbLiveEntrySigV241(sched) {
    try {
      const s = sched || getKstScheduleV98();
      const { rawEntries, myReg } = buildBbLiveEntriesMapV100(s);
      const entrySig = rawEntries.map(e => `${e.weightClass}:${e.userId}:${e.fighterId}`).sort().join(",");
      return `${s.weekKey}|${(myReg.LIGHT_LIST || []).map(x => x.fighterId).join("+")}|${(myReg.HEAVY_LIST || []).map(x => x.fighterId).join("+")}|${entrySig}|${s.isNumbered ? 1 : 0}`;
    } catch (e) {
      return "";
    }
  }

  async function fetchBbLiveDirectPostgrestV241(weekKey) {
    const live = (typeof window !== "undefined") ? window.BNBC_SUPABASE_LIVE : null;
    if (!live || !live.url || typeof fetch !== "function") return null;
    const headers = (typeof live.getHeaders === "function")
      ? live.getHeaders()
      : { "Content-Type": "application/json", "apikey": live.key || "", "Authorization": "Bearer " + (live.key || "") };
    const base = String(live.url).replace(/\/+$/, "");
    const tasks = [
      fetch(`${base}/rest/v1/rpc/get_bnbc_bb_live_card`, {
        method: "POST",
        headers,
        body: JSON.stringify({ p_week_key: weekKey || "" })
      }).then(r => r.ok ? r.json() : null).catch(() => null)
    ];
    return Promise.all(tasks);
  }

  async function refreshBbLiveMatchupsV241(opts) {
    const o = opts || {};
    const manual = Boolean(o.manual);
    const btn = o.sourceBtn || (typeof document !== "undefined" ? document.getElementById("bnbc-bb-refresh-matchups-v241") : null);
    if (_bbLiveRefreshInFlightV241) return { ok: false, reason: "IN_FLIGHT" };
    _bbLiveRefreshInFlightV241 = true;
    const prevLabel = btn ? btn.textContent : "";
    if (manual && btn) {
      btn.disabled = true;
      btn.textContent = "⏳ 갱신 중…";
    }
    try {
      const sched = getKstScheduleV98();
      const tasks = [];
      if (bridge && typeof bridge.syncFromCloud === "function") {
        try { tasks.push(Promise.resolve(bridge.syncFromCloud())); } catch (e) {}
      }
      if (bridge && typeof bridge.getBbLiveCardV173 === "function" && sched && sched.weekKey) {
        try { tasks.push(Promise.resolve(bridge.getBbLiveCardV173(sched.weekKey))); } catch (e2) {}
      } else if (manual && sched && sched.weekKey) {
        tasks.push(fetchBbLiveDirectPostgrestV241(sched.weekKey));
      }
      if (tasks.length) {
        await Promise.allSettled(tasks);
      }
      const nextSig = computeBbLiveEntrySigV241(sched);
      const previewSafe = isBbLivePreviewSafeV241(sched);
      let count = 0;
      if (previewSafe) {
        bbLiveCachedBracket = null;
        const br = getOrBuildBbLiveBracketV100(sched);
        if (br) {
          if (Array.isArray(br.matchups)) count = br.matchups.length;
          else if (Array.isArray(br.allMatchups)) count = br.allMatchups.length;
          else count = ((br.LIGHT || br.light || []).length + (br.HEAVY || br.heavy || []).length);
        }
        _lastBbLiveEntrySigV241 = nextSig;
        render();
        if (manual) showToast(`매치업 갱신 완료 (${count}경기)`);
      } else {
        const curBr = bbLiveCachedBracket;
        if (curBr) {
          if (Array.isArray(curBr.matchups)) count = curBr.matchups.length;
          else if (Array.isArray(curBr.allMatchups)) count = curBr.allMatchups.length;
          else count = ((curBr.LIGHT || curBr.light || []).length + (curBr.HEAVY || curBr.heavy || []).length);
        }
        if (manual) showToast(`진행/종료된 라이브 경기는 보호됩니다 (${count}경기)`);
      }
      return { ok: true, previewSafe, count, sig: nextSig };
    } catch (err) {
      if (manual) showToast(`매치업 갱신 실패: ${(err && err.message) || "네트워크 오류"}`);
      return { ok: false, error: String((err && err.message) || err) };
    } finally {
      _bbLiveRefreshInFlightV241 = false;
      if (manual && btn) {
        btn.disabled = false;
        btn.textContent = prevLabel || "🔄 매치업 새로고침";
      }
    }
  }

  function ensureBbLivePollingV173() {
    if (typeof window === "undefined" || _bbLivePollTimerV173) return;
    _bbLivePollTimerV173 = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (activeSubTab !== "fight" && activeSubTab !== "bbsparring") return;
      if (_bbLivePollInFlightV213 || _bbLiveRefreshInFlightV241) return;
      _bbLivePollInFlightV213 = true;
      const tasks = [];
      if (bridge && typeof bridge.syncFromCloud === "function") {
        try { tasks.push(Promise.resolve(bridge.syncFromCloud())); } catch (e) {}
      }
      const sched = getKstScheduleV98();
      if (bridge && typeof bridge.getBbLiveCardV173 === "function" && sched && sched.weekKey) {
        try { tasks.push(Promise.resolve(bridge.getBbLiveCardV173(sched.weekKey))); } catch (e2) {}
      }
      Promise.allSettled(tasks).then(() => {
        if (!isBbLivePreviewSafeV241(sched)) return;
        const nextSig = computeBbLiveEntrySigV241(sched);
        if (nextSig && nextSig !== _lastBbLiveEntrySigV241) {
          _lastBbLiveEntrySigV241 = nextSig;
          bbLiveCachedBracket = null;
          render();
        }
      }).finally(() => { _bbLivePollInFlightV213 = false; });
    }, 15000);
  }
  ensureBbLivePollingV173();
  let bbLiveAutoNotices = [];

  // === v98: Owner-namespaced localStorage keys ===
  function sanitizeOwnerKeyV104(raw) {
    return String(raw || "").trim().toLowerCase().replace(/[^a-z0-9가-힣_-]/g, "_") || "guest_preview";
  }
  function getLegacyNicknameOwnerKeyV104() {
    const u = bridge && typeof bridge.getCurrentUser === "function" ? bridge.getCurrentUser() : null;
    const raw = u && u.nickname ? u.nickname : null;
    return raw ? sanitizeOwnerKeyV104(raw) : null;
  }
  function getOwnerKeyV98() {
    const u = bridge && typeof bridge.getCurrentUser === "function" ? bridge.getCurrentUser() : null;
    const raw = (u && u.userId) || (store && store.currentUserId) || "guest_preview";
    return sanitizeOwnerKeyV104(raw);
  }
  function readOwnerItemWithLegacyFallbackV104(keyFn, ownerKey) {
    const ok = ownerKey || getOwnerKeyV98();
    try {
      const cur = localStorage.getItem(keyFn(ok));
      if (cur !== null) return cur;
      const leg = getLegacyNicknameOwnerKeyV104();
      if (leg && leg !== ok) {
        const legVal = localStorage.getItem(keyFn(leg));
        if (legVal !== null) return legVal;
      }
    } catch (e) {}
    return null;
  }
  function getPullStorageKeyV98(ownerKey) { return `bnbc_mma_v98_pulls_${ownerKey || getOwnerKeyV98()}`; }
  function getActiveMatchKeyV98(ownerKey) { return `bnbc_mma_v98_active_${ownerKey || getOwnerKeyV98()}`; }
  function getHistoryStorageKeyV98(ownerKey) { return `bnbc_mma_v98_history_${ownerKey || getOwnerKeyV98()}`; }
  function getBbLiveRegKeyV100(ownerKey) { return `bnbc_mma_v100_bblive_reg_${ownerKey || getOwnerKeyV98()}`; }

  const BB_LIVE_MAX_PER_WEIGHT_V188 = 2;
  function normalizeBbLiveRegListV188(val) {
    if (!val) return [];
    const arr = Array.isArray(val) ? val : [val];
    const out = [];
    const seen = new Set();
    for (const item of arr) {
      if (!item || !item.fighterId) continue;
      const fid = String(item.fighterId);
      if (seen.has(fid)) continue;
      seen.add(fid);
      out.push(item);
      if (out.length >= BB_LIVE_MAX_PER_WEIGHT_V188) break;
    }
    return out;
  }
  function loadBbLiveRegV100(weekKey) {
    const sched = getKstScheduleV98();
    const wk = weekKey || sched.weekKey;
    const ok = getOwnerKeyV98();
    let base = { weekKey: wk, LIGHT: null, HEAVY: null, LIGHT_LIST: [], HEAVY_LIST: [], notices: [] };
    try {
      const raw = readOwnerItemWithLegacyFallbackV104(getBbLiveRegKeyV100, ok);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.weekKey === wk) {
          const lList = normalizeBbLiveRegListV188(parsed.LIGHT_LIST || parsed.LIGHT);
          const hList = normalizeBbLiveRegListV188(parsed.HEAVY_LIST || parsed.HEAVY);
          base.LIGHT_LIST = lList;
          base.HEAVY_LIST = hList;
          base.LIGHT = lList[0] || null;
          base.HEAVY = hList[0] || null;
          base.notices = Array.isArray(parsed.notices) ? parsed.notices : [];
        }
      }
    } catch (e) {}
    return base;
  }

  function saveBbLiveRegV100(reg) {
    if (!reg) return;
    const ok = getOwnerKeyV98();
    try { localStorage.setItem(getBbLiveRegKeyV100(ok), JSON.stringify(reg)); } catch (e) {}
    if (bridge && typeof bridge.markMobileSessionMutated === "function") { try { bridge.markMobileSessionMutated(); } catch (e) {} }
    emitBbLiveStatusEventV100(reg);
  }

  function emitBbLiveStatusEventV100(regObj) {
    try {
      const sched = getKstScheduleV98();
      const reg = regObj || loadBbLiveRegV100(sched.weekKey);
      const notices = (reg && Array.isArray(reg.notices) && reg.notices.length ? reg.notices : bbLiveAutoNotices) || [];
      const detail = {
        weekKey: sched.weekKey,
        phase: sched.phase,
        eventTitle: sched.eventTitle,
        bannerText: sched.bannerText,
        bannerSubText: sched.bannerSubText,
        bannerCta: sched.bannerCta,
        wedRegDeadlineMs: sched.wedRegDeadlineMs,
        wedStartMs: sched.wedStartMs,
        isLiveNow: sched.isLiveNow,
        hasLightReg: Boolean(reg && reg.LIGHT),
        hasHeavyReg: Boolean(reg && reg.HEAVY),
        latestNotice: notices[0] || null
      };
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        window.dispatchEvent(new CustomEvent("bnbc:bblive-status", { detail }));
      }
    } catch (e) {}
  }

  // v149: 유령 [자동 대체] 배너 자동 정리 (원래 선수가 현역에 정상이거나 대체 선수가 로스터에 없으면 즉시 제거)
  function pruneStaleAutoNoticesV149(reg, me) {
    if (!reg || typeof reg !== "object") return false;
    const { pvp } = getEngines();
    const allActive = []
      .concat((me && me.roster && Array.isArray(me.roster.LIGHT)) ? me.roster.LIGHT : [])
      .concat((me && me.roster && Array.isArray(me.roster.HEAVY)) ? me.roster.HEAVY : [])
      .filter(f => f && !f.isRetired);
    const activeById = new Map(allActive.map(f => [String(f.id || ""), f]));
    const activeByName = new Map(allActive.map(f => [String(f.name || "").trim().toLowerCase(), f]));
    const isHealthy = (f) => {
      if (!f || f.isRetired) return false;
      if (pvp && typeof pvp.getFighterUnavailableReason === "function") return !pvp.getFighterUnavailableReason(f);
      return (f.suspensionWeeks || 0) === 0;
    };
    const isNoticeValid = (n) => {
      if (!n || typeof n !== "object") return false;
      if (n.type !== "AUTO_REPLACE") return true;
      const fromId = String(n.fromFighterId || "").trim();
      const fromName = String(n.fromFighterName || "").trim().toLowerCase();
      const toId = String(n.toFighterId || "").trim();
      const toName = String(n.toFighterName || "").trim().toLowerCase();
      const wc = n.weightClass === "HEAVY" ? "HEAVY" : "LIGHT";
      const curEntry = reg[wc];
      // 원래 선수가 현재 출전 지정되어 있으면 유령 배너
      if (curEntry && ((fromId && String(curEntry.fighterId) === fromId) || (fromName && String(curEntry.fighterName || "").trim().toLowerCase() === fromName))) {
        return false;
      }
      // 원래 선수가 현역 로스터에 정상 존재하면 유령 배너
      const fromFighter = (fromId && activeById.get(fromId)) || (fromName && activeByName.get(fromName));
      if (fromFighter && isHealthy(fromFighter)) return false;
      // 대체 선수가 현역 로스터에 아예 없으면 유령 배너
      const toFighter = (toId && activeById.get(toId)) || (toName && activeByName.get(toName));
      if (!toFighter) return false;
      return true;
    };
    let pruned = false;
    const prevRegNotices = Array.isArray(reg.notices) ? reg.notices : [];
    const seenKeys = new Set();
    const nextRegNotices = prevRegNotices.filter(n => {
      if (!isNoticeValid(n)) { pruned = true; return false; }
      const k = `${n.type || ""}|${n.weightClass || ""}|${n.fromFighterId || ""}|${n.toFighterId || ""}|${n.message || ""}`;
      if (seenKeys.has(k)) { pruned = true; return false; }
      seenKeys.add(k);
      return true;
    });
    if (nextRegNotices.length !== prevRegNotices.length) reg.notices = nextRegNotices;
    if (Array.isArray(bbLiveAutoNotices) && bbLiveAutoNotices.length) {
      const nextMem = bbLiveAutoNotices.filter(isNoticeValid);
      if (nextMem.length !== bbLiveAutoNotices.length) {
        bbLiveAutoNotices = nextMem;
        pruned = true;
      }
    }
    return pruned;
  }

  // ===== v156: 챔피언 고정 출전 & 부상 시 주간 1회 50% 공석·유지 대체 출전 =====
  const CHAMP_LOCK_MSG_V156 = "챔피언은 부상 시를 제외하고 무조건 출전합니다";

  function isFighterInjuredV156(f) {
    if (!f) return false;
    return (Number(f.injuredWeeks) || 0) > 0 || (Number(f.suspensionWeeks) || 0) > 0;
  }

  function _isUserMatchV156(targetId, me) {
    const t = String(targetId || "").trim().toLowerCase();
    if (!t) return false;
    const keys = [store && store.currentUserId, me && me.userId, me && me.memberId, me && me.nickname]
      .map(v => String(v || "").trim().toLowerCase())
      .filter(Boolean);
    return keys.includes(t);
  }

  function findMyDivisionChampionV156(me, wc) {
    if (!me || !me.roster) return null;
    const normWc = wc === "HEAVY" ? "HEAVY" : "LIGHT";
    const div = store && store.league && store.league.divisions && store.league.divisions[normWc];
    const champ = div && div.champion;
    if (!champ || !champ.fighterId) return null;
    const slot = Array.isArray(me.roster[normWc]) ? me.roster[normWc] : [];
    const fighter = slot.find(f => f && !f.isRetired && !f.isReleased && String(f.id) === String(champ.fighterId));
    if (!fighter) return null;
    if (champ.userId && !_isUserMatchV156(champ.userId, me)) return null;
    return { champ, fighter, wc: normWc };
  }

  function isHealthyChampionLockedV156(me, wc) {
    const info = findMyDivisionChampionV156(me, wc);
    if (!info) return null;
    if (isFighterInjuredV156(info.fighter)) return null;
    return info;
  }

  function findHealthyReplacementSameWcV156(me, wc, excludeFighterId) {
    if (!me || !me.roster) return null;
    const slot = Array.isArray(me.roster[wc]) ? me.roster[wc] : [];
    const { pvp } = getEngines();
    for (const cand of slot) {
      if (!cand || cand.isRetired || cand.isReleased) continue;
      if (String(cand.id) === String(excludeFighterId || "")) continue;
      if (isFighterInjuredV156(cand)) continue;
      if (pvp && typeof pvp.getFighterUnavailableReason === "function" && pvp.getFighterUnavailableReason(cand)) continue;
      return cand;
    }
    return null;
  }

  function enforceChampionRulesV156(me, sched, opts = {}) {
    if (!me || !me.roster) return { changed: false, notices: [], decisions: {} };
    const wk = (sched && sched.weekKey) || getKstScheduleV98().weekKey;
    const reg = opts.reg || loadBbLiveRegV100(wk);
    const { pvp } = getEngines();
    const rng = typeof opts.rng === "function" ? opts.rng : Math.random;
    let changed = false;
    let needsPersist = false;
    const notices = [];
    if (!me.championInjuryDecisions || typeof me.championInjuryDecisions !== "object") {
      me.championInjuryDecisions = {};
    }

    for (const wc of ["LIGHT", "HEAVY"]) {
      const info = findMyDivisionChampionV156(me, wc);
      if (!info) continue;
      const cf = info.fighter;
      const cfName = normalizeFighterNameV122(cf.name);
      const injured = isFighterInjuredV156(cf);

      if (!injured) {
        // 건강한 챔피언 = 무조건 고정 출전
        const cur = reg[wc];
        if (!cur || String(cur.fighterId) !== String(cf.id) || !cur.isChampionLocked) {
          reg[wc] = {
            userId: store.currentUserId,
            weekKey: wk,
            weightClass: wc,
            fighterId: cf.id,
            fighterName: cfName,
            isChampionLocked: true,
            registeredAtMs: (cur && String(cur.fighterId) === String(cf.id) && cur.registeredAtMs) || Date.now()
          };
          changed = true;
          needsPersist = true;
        }
        continue;
      }

      // 부상 챔피언 = 주간 1회 50% 확률 판정 (새로고침해도 결과 고정)
      const decKey = `${wk}_${wc}`;
      let dec = me.championInjuryDecisions[decKey];
      const isNewDecision = !(dec && String(dec.fighterId) === String(cf.id) && (dec.outcome === "VACATE" || dec.outcome === "HOLD"));

      if (isNewDecision) {
        const outcome = rng() < 0.5 ? "VACATE" : "HOLD";
        const rep = findHealthyReplacementSameWcV156(me, wc, cf.id);
        const repName = rep ? normalizeFighterNameV122(rep.name) : "";
        let sponsorDemoted = null;

        if (outcome === "VACATE") {
          if (store.league && store.league.divisions && store.league.divisions[wc]) {
            store.league.divisions[wc].champion = null;
          }
          if (pvp && typeof pvp.syncAccountBeltSnapshotV143 === "function") {
            pvp.syncAccountBeltSnapshotV143(me, store.league, store.currentUserId, wc, null);
          }
          if (me.belts && typeof me.belts === "object") {
            delete me.belts[wc];
          }
          cf.isChampion = false;
          if (pvp && typeof pvp.enforceGlobalSponsorEligibilityV143 === "function") {
            sponsorDemoted = pvp.enforceGlobalSponsorEligibilityV143(me, store.league, store.currentUserId, "챔피언 부상 벨트 공석");
          }
        }

        const label = outcome === "VACATE" ? "챔피언 부상·벨트 공석" : "챔피언 부상·벨트 유지";
        const msg = rep
          ? `[${label}] ${repName} 선수가 대신 출전합니다.`
          : `[${label}] 같은 체급에 출전 가능한 건강한 대체 선수가 없습니다.`;
        const noticeType = outcome === "VACATE" ? "CHAMP_INJURY_VACATE" : "CHAMP_INJURY_HOLD";
        const notice = {
          type: noticeType,
          weightClass: wc,
          fromFighterId: cf.id,
          fromFighterName: cfName,
          toFighterId: rep ? rep.id : null,
          toFighterName: rep ? repName : null,
          reasonLabel: label,
          outcome,
          isNonTitle: outcome === "HOLD",
          message: msg,
          ts: Date.now()
        };

        dec = {
          weekKey: wk,
          wc,
          fighterId: cf.id,
          fighterName: cfName,
          outcome,
          isNonTitle: outcome === "HOLD",
          replacementFighterId: rep ? rep.id : null,
          replacementFighterName: rep ? repName : null,
          sponsorDemoted: Boolean(sponsorDemoted && sponsorDemoted.demoted),
          message: msg,
          decidedAtMs: Date.now()
        };
        me.championInjuryDecisions[decKey] = dec;

        if (rep) {
          reg[wc] = {
            userId: store.currentUserId,
            weekKey: wk,
            weightClass: wc,
            fighterId: rep.id,
            fighterName: repName,
            autoReplaced: true,
            isNonTitle: outcome === "HOLD",
            isChampionLocked: false,
            replacedFromFighterId: cf.id,
            replacedFromFighterName: cfName,
            replacementReason: label,
            registeredAtMs: Date.now()
          };
        } else {
          reg[wc] = null;
        }
        reg.notices = [notice].concat((Array.isArray(reg.notices) ? reg.notices : []).filter(n => !(n && n.weightClass === wc && (n.type === "CHAMP_INJURY_VACATE" || n.type === "CHAMP_INJURY_HOLD")))).slice(0, 12);
        bbLiveAutoNotices = [notice].concat((Array.isArray(bbLiveAutoNotices) ? bbLiveAutoNotices : []).filter(n => !(n && n.weightClass === wc && (n.type === "CHAMP_INJURY_VACATE" || n.type === "CHAMP_INJURY_HOLD")))).slice(0, 12);
        notices.push(notice);
        changed = true;
        needsPersist = true;
      } else {
        // 기존 판정 고정 유지 (재추첨 없음)
        const cur = reg[wc];
        if (dec.replacementFighterId && (!cur || String(cur.fighterId) === String(cf.id))) {
          const repSlot = Array.isArray(me.roster[wc]) ? me.roster[wc] : [];
          const rep = repSlot.find(x => x && !x.isRetired && !x.isReleased && String(x.id) === String(dec.replacementFighterId) && !isFighterInjuredV156(x));
          if (rep) {
            const label = dec.outcome === "VACATE" ? "챔피언 부상·벨트 공석" : "챔피언 부상·벨트 유지";
            reg[wc] = {
              userId: store.currentUserId,
              weekKey: wk,
              weightClass: wc,
              fighterId: rep.id,
              fighterName: normalizeFighterNameV122(rep.name),
              autoReplaced: true,
              isNonTitle: dec.outcome === "HOLD",
              isChampionLocked: false,
              replacedFromFighterId: cf.id,
              replacedFromFighterName: cfName,
              replacementReason: label,
              registeredAtMs: Date.now()
            };
            changed = true;
          }
        }
      }
    }

    if (changed) {
      me.bbLiveReg = { weekKey: wk, LIGHT: reg.LIGHT || null, HEAVY: reg.HEAVY || null, updatedAtMs: Date.now() };
      bbLiveCachedBracket = null;
      saveBbLiveRegV100(reg);
      if (needsPersist && !opts.skipPersist) {
        try { persist(); } catch (e) {}
      }
    }
    return { changed, notices, decisions: me.championInjuryDecisions };
  }

  function auditBbLiveAutoReplacementV100(overrideReasonMap = {}, silent = false) {
    const { pvp } = getEngines();
    if (!pvp || typeof pvp.resolveAutoReplacementForUser !== "function") return [];
    const me = getMe();
    const sched = getKstScheduleV98();
    const reg = loadBbLiveRegV100(sched.weekKey);
    const champAuditV156 = enforceChampionRulesV156(me, sched, { reg, skipPersist: true });
    let changed = pruneStaleAutoNoticesV149(reg, me) || champAuditV156.changed;
    const triggered = champAuditV156.notices.slice();

    for (const wc of ["LIGHT", "HEAVY"]) {
      const entry = reg[wc];
      if (!entry || !entry.fighterId) continue;
      const ov = overrideReasonMap[entry.fighterId] || null;
      const check = pvp.resolveAutoReplacementForUser(me, store.currentUserId, wc, entry, { overrideReason: ov });
      if (check.replaced && check.entry) {
        reg[wc] = check.entry;
        if (check.notice) {
          reg.notices = [check.notice].concat(reg.notices || []).slice(0, 12);
          bbLiveAutoNotices = [check.notice].concat(bbLiveAutoNotices || []).slice(0, 12);
          triggered.push(check.notice);
        }
        changed = true;
        if (bridge && typeof bridge.autoReplaceBbLiveEntry === "function") {
          bridge.autoReplaceBbLiveEntry({
            season: sched.season, weekKey: sched.weekKey, weightClass: wc,
            fromFighterId: check.notice.fromFighterId,
            toFighterId: check.notice.toFighterId,
            toFighterName: check.notice.toFighterName,
            reason: check.notice.reasonLabel
          });
        }
      } else if (check.cancelled) {
        reg[wc] = null;
        if (check.notice) {
          reg.notices = [check.notice].concat(reg.notices || []).slice(0, 12);
          bbLiveAutoNotices = [check.notice].concat(bbLiveAutoNotices || []).slice(0, 12);
          triggered.push(check.notice);
        }
        changed = true;
        if (bridge && typeof bridge.autoReplaceBbLiveEntry === "function") {
          bridge.autoReplaceBbLiveEntry({
            season: sched.season, weekKey: sched.weekKey, weightClass: wc,
            fromFighterId: check.notice ? check.notice.fromFighterId : entry.fighterId,
            toFighterId: null, toFighterName: null,
            reason: check.notice ? check.notice.reasonLabel : "대체 가능 선수 없음"
          });
        }
      }
    }

    if (changed) {
      me.bbLiveReg = { weekKey: sched.weekKey, LIGHT: reg.LIGHT || null, HEAVY: reg.HEAVY || null, updatedAtMs: Date.now() };
      saveBbLiveRegV100(reg);
      try { persist(); } catch (e) {}
      if (!silent && triggered.length) showToast(triggered[0].message);
    } else {
      emitBbLiveStatusEventV100(reg);
    }
    return triggered;
  }

  function normBbNameV148(name) {
    return String(name || "")
      .replace(/^\[(?:NPC|AI\s*루키)\]\s*/gi, "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  }
  function normBbKeyV173(val) {
    let s = String(val || "");
    if (typeof s.normalize === "function") {
      try { s = s.normalize("NFC"); } catch (e) {}
    }
    return s.replace(/[\u200B-\u200D\uFEFF]/g, "").trim().toLowerCase().replace(/[\s_]+/g, "");
  }
  function buildBbLiveEntriesMapV100(sched) {
    const me = getMe();
    const reg = loadBbLiveRegV100(sched.weekKey);
    const rawEntries = [];
    const seenUserKeys = new Set();
    const seenFighterIds = new Set();
    const seenFighterNames = new Set();
    const registerUserKeys = (uid, acc) => {
      const keys = [uid, acc && acc.userId, acc && acc.memberId, acc && acc.nickname, acc && acc.gymName]
        .map(v => normBbKeyV173(v))
        .filter(Boolean);
      keys.forEach(k => seenUserKeys.add(k));
    };
    const isSeenUser = (uid, acc) => {
      const keys = [uid, acc && acc.userId, acc && acc.memberId, acc && acc.nickname, acc && acc.gymName]
        .map(v => normBbKeyV173(v))
        .filter(Boolean);
      return keys.some(k => seenUserKeys.has(k));
    };

    // v189: 정본 허브(getHubAccounts) + 최신 updated_at 중복 제거로 전 PIN 유저가 100% 동일한 대진표 생성
    const parseTsV189 = (acc) => {
      if (!acc) return 0;
      const ms = Number(acc.updatedAtMs || acc.savedAtMs || 0);
      if (Number.isFinite(ms) && ms > 0) return ms;
      const raw = acc.updated_at || acc.updatedAt || "";
      const p = raw ? Date.parse(raw) : 0;
      return Number.isFinite(p) ? p : 0;
    };
    const hubAccs = (bridge && typeof bridge.getHubAccounts === "function" ? bridge.getHubAccounts() : null) || {};
    const hasHub = Object.keys(hubAccs).length > 0;
    const mergedAccounts = {};
    const canonToKeyV189 = {};
    const putCanonV189 = (uid, acc) => {
      if (!acc || typeof acc !== "object") return;
      const ck = normBbKeyV173(acc.nickname || acc.memberId || acc.gymName || uid);
      if (!ck) return;
      const prevKey = canonToKeyV189[ck];
      if (!prevKey || !mergedAccounts[prevKey]) {
        canonToKeyV189[ck] = uid;
        mergedAccounts[uid] = acc;
      } else {
        const prevAcc = mergedAccounts[prevKey];
        const prevPending = !!prevAcc.isPendingJoin;
        const curPending = !!acc.isPendingJoin;
        if ((prevPending && !curPending) || (!(prevPending === false && curPending === true) && parseTsV189(acc) > parseTsV189(prevAcc))) {
          delete mergedAccounts[prevKey];
          canonToKeyV189[ck] = uid;
          mergedAccounts[uid] = acc;
        }
      }
    };
    Object.entries(hasHub ? hubAccs : store.accounts).forEach(([uid, acc]) => putCanonV189(uid, acc));
    if (!hasHub && store.currentUserId && me) {
      mergedAccounts[store.currentUserId] = me;
    } else if (hasHub && store.currentUserId && me) {
      const myNorm = normBbKeyV173(me.nickname || me.memberId || store.currentUserId);
      const existsInHub = Object.entries(hubAccs).some(([uid, acc]) => {
        if (!acc) return false;
        const k1 = normBbKeyV173(acc.nickname || acc.memberId || uid);
        const k2 = normBbKeyV173(uid);
        return (myNorm && (k1 === myNorm || k2 === myNorm));
      });
      if (!existsInHub) mergedAccounts[store.currentUserId] = me;
    }

    // 전 유저 100% 동일 순서: normKey(memberNickname) 오름차순 정렬
    const sortedEntries = Object.entries(mergedAccounts).sort(([uidA, accA], [uidB, accB]) => {
      const nA = normBbKeyV173((accA && (accA.nickname || accA.memberId || accA.gymName)) || uidA);
      const nB = normBbKeyV173((accB && (accB.nickname || accB.memberId || accB.gymName)) || uidB);
      if (nA !== nB) return nA.localeCompare(nB);
      return String(uidA).localeCompare(String(uidB));
    });

    sortedEntries.forEach(([uid, acc]) => {
      if (!acc || acc.isPendingJoin || !acc.roster) return;
      if (isDummyOrAiGymV128(uid, acc)) return;
      if (isSeenUser(uid, acc)) return;
      let addedAny = false;
      for (const wc of ["LIGHT", "HEAVY"]) {
        const arr = Array.isArray(acc.roster[wc]) ? acc.roster[wc] : [];
        const isEligible = (x) => {
          if (!x || x.isRetired || x.isReleased || (x.suspensionWeeks || 0) > 0) return false;
          const fid = String(x.id || "").trim();
          const fnm = normBbNameV148(x.name);
          if (fid && seenFighterIds.has(fid)) return false;
          if (fnm && seenFighterNames.has(fnm)) return false;
          return true;
        };
        const listKey = wc === "HEAVY" ? "HEAVY_LIST" : "LIGHT_LIST";
        const rawRemote = (acc.bbLiveReg && acc.bbLiveReg.weekKey === sched.weekKey)
          ? (acc.bbLiveReg[listKey] || acc.bbLiveReg[wc])
          : null;
        const remoteList = normalizeBbLiveRegListV188(rawRemote);
        let pickedForWc = 0;
        for (const re of remoteList) {
          if (pickedForWc >= BB_LIVE_MAX_PER_WEIGHT_V188) break;
          const f = arr.find(x => x && x.id === re.fighterId && isEligible(x));
          if (f) {
            rawEntries.push({ userId: uid, weightClass: wc, fighterId: f.id, fighterName: f.name });
            if (f.id) seenFighterIds.add(String(f.id).trim());
            const nk = normBbNameV148(f.name);
            if (nk) seenFighterNames.add(nk);
            pickedForWc += 1;
            addedAny = true;
          }
        }
        // Fallback: if no explicit registration exists for this account/weight, auto-pick 1st healthy fighter
        if (pickedForWc === 0) {
          const healthy = arr.find(isEligible);
          if (healthy) {
            rawEntries.push({ userId: uid, weightClass: wc, fighterId: healthy.id, fighterName: healthy.name });
            if (healthy.id) seenFighterIds.add(String(healthy.id).trim());
            const nk = normBbNameV148(healthy.name);
            if (nk) seenFighterNames.add(nk);
            addedAny = true;
          }
        }
      }
      if (addedAny) registerUserKeys(uid, acc);
    });
    return { mergedAccounts, rawEntries, myReg: reg };
  }

  function getOrBuildBbLiveBracketV100(sched) {
    const { pvp, gacha, moves } = getEngines();
    if (!pvp || typeof pvp.buildBbLiveMatchups !== "function") return null;
    const { mergedAccounts, rawEntries, myReg } = buildBbLiveEntriesMapV100(sched);
    const entrySig = rawEntries.map(e => `${e.weightClass}:${e.userId}:${e.fighterId}`).sort().join(",");
    const regSig = `${sched.weekKey}|${(myReg.LIGHT_LIST || []).map(x=>x.fighterId).join("+")}|${(myReg.HEAVY_LIST || []).map(x=>x.fighterId).join("+")}|${entrySig}|${sched.isNumbered ? 1 : 0}`;
    if (bbLiveCachedBracket && bbLiveCachedBracket._sig === regSig) return bbLiveCachedBracket;
    const br = pvp.buildBbLiveMatchups(sched.weekKey, store.league, mergedAccounts, rawEntries, {
      gachaEngine: gacha, movesDb: moves, schedule: sched, isNumbered: sched.isNumbered, startedAtMs: sched.wedStartMs
    });
    br._sig = regSig;
    br._mergedAccounts = mergedAccounts;
    bbLiveCachedBracket = br;
    _lastBbLiveEntrySigV241 = regSig;
    return br;
  }

  function hydrateBbLiveMatchForViewerV100(m, sched) {
    const { combat, moves } = getEngines();
    const { mergedAccounts } = buildBbLiveEntriesMapV100(sched);
    const accA = mergedAccounts[m.sideA.userId] || getMe();
    const fA = ((accA && accA.roster && accA.roster[m.weightClass]) || []).find(x => x.id === m.sideA.fighterId)
      || m.sideA.fighterSnapshot || getMyFighters()[0];
    const accB = m.isNpcMatch ? null : (mergedAccounts[m.sideB.userId] || null);
    const fB = m.isNpcMatch
      ? m.sideB.npcSnapshot
      : (((accB && accB.roster && accB.roster[m.weightClass]) || []).find(x => x.id === m.sideB.fighterId) || m.sideB.fighterSnapshot);
    if (!fA || !fB) return null;
    const simRes = (combat && typeof combat.simulateMatchV2 === "function")
      ? combat.simulateMatchV2(fA, fB, { movesDb: moves, totalRounds: m.totalRounds || (m.isTitle ? 5 : 3), seed: m.matchSeed })
      : { winner: "A", winnerName: fA.name, method: "DEC", logs: [] };
    return {
      matchId: m.matchId,
      mode: m.isTitle ? "numbered_title" : (m.isAiRookieMatch ? "ai_rookie" : "fight_night"),
      seed: m.matchSeed,
      startedAtMs: m.startedAtMs || sched.wedStartMs,
      weightClass: m.weightClass,
      totalRounds: m.totalRounds || (m.isTitle ? 5 : 3),
      isTitle: Boolean(m.isTitle),
      isAiSparring: false, // v193 FIX: BB LIVE 공식 경기는 AI 루키 매치라도 랭킹/전적 제외 금지
      isAiRookieMatch: Boolean(m.isAiRookieMatch),
      isOfficial: true,
      sideA: { userId: m.sideA.userId, gymName: m.sideA.gymName, fighter: JSON.parse(JSON.stringify(fA)), autoReplaced: m.sideA.autoReplaced, replacedFromFighterName: m.sideA.replacedFromFighterName, replacementReason: m.sideA.replacementReason },
      sideB: { userId: m.sideB.userId, gymName: m.sideB.gymName, fighter: JSON.parse(JSON.stringify(fB)), isAiRookie: m.sideB.isAiRookie, autoReplaced: m.sideB.autoReplaced, replacedFromFighterName: m.sideB.replacedFromFighterName, replacementReason: m.sideB.replacementReason },
      result: simRes
    };
  }

  function isBbLiveOpenNowV241(sched) {
    return Boolean(sched && (sched.isLiveNow || sched.isPostMatch));
  }

  function renderBbLiveHoverCardV241(m, fAObj, fBObj, fAName, fBName, wcLbl, sched, opts) {
    const o = opts || {};
    const isTitle = Boolean(m && m.isTitle);
    const isOpen = isBbLiveOpenNowV241(sched);
    const getStats = (f) => {
      const s = (f && (f.effectiveStats || f.stats || f.baseStats)) || {};
      const pick = (k) => {
        const v = Number(s[k] !== undefined ? s[k] : (f && f[k] !== undefined ? f[k] : NaN));
        return Number.isFinite(v) ? Math.round(v) : 0;
      };
      return { STR: pick("STR"), POW: pick("POW"), SPD: pick("SPD"), WR: pick("WR"), BJJ: pick("BJJ"), MNT: pick("MNT") };
    };
    const getOvr = (f) => {
      if (!f) return "-";
      const direct = Number(f.ovr !== undefined ? f.ovr : (f.effectiveOvr !== undefined ? f.effectiveOvr : NaN));
      if (Number.isFinite(direct) && direct > 0) return Math.round(direct);
      const st = getStats(f);
      const vals = [st.STR, st.POW, st.SPD, st.WR, st.BJJ, st.MNT].filter(x => x > 0);
      return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : "-";
    };
    const getElo = (f) => {
      const v = Number(f && (f.elo !== undefined ? f.elo : f.rating));
      return Number.isFinite(v) && v > 0 ? Math.round(v) : 1000;
    };
    const getRec = (f) => {
      const r = (f && f.record) || {};
      const w = Number(r.wins !== undefined ? r.wins : (f && f.wins)) || 0;
      const l = Number(r.losses !== undefined ? r.losses : (f && f.losses)) || 0;
      const streak = Number(r.streak !== undefined ? r.streak : (f && f.streak)) || 0;
      const ko = Number(r.koWins !== undefined ? r.koWins : (r.tkoWins || 0)) || 0;
      const sub = Number(r.subWins !== undefined ? r.subWins : 0) || 0;
      const fin = ko + sub;
      const finRate = w > 0 ? Math.round((fin / w) * 100) : 0;
      return { w, l, streak, fin, ko, sub, finRate };
    };
    const getGradeTxt = (f) => String((f && (f.effectiveGrade || f.grade)) || "LOCAL");
    const sA = getStats(fAObj), sB = getStats(fBObj);
    const rA = getRec(fAObj), rB = getRec(fBObj);
    const ovrA = getOvr(fAObj), ovrB = getOvr(fBObj);
    const eloA = getElo(fAObj), eloB = getElo(fBObj);
    const spA = (m.sideA && m.sideA.sponsor && (m.sideA.sponsor.name || m.sideA.sponsor.tier)) || "";
    const spB = (m.sideB && m.sideB.sponsor && (m.sideB.sponsor.name || m.sideB.sponsor.tier)) || "";
    const statRows = ["STR", "POW", "SPD", "WR", "BJJ", "MNT"].map(k => {
      const a = sA[k], b = sB[k];
      const aWin = a > b ? "is-adv-v241" : "";
      const bWin = b > a ? "is-adv-v241" : "";
      return `<div class="hov-stat-row-v241"><span class="val-a ${aWin}">${a || "-"}</span><span class="lbl">${k}</span><span class="val-b ${bWin}">${b || "-"}</span></div>`;
    }).join("");
    let h2hTxt = "H2H 0-0";
    try {
      const allOff = typeof collectOfficialMatchesForRivalryV208 === "function" ? collectOfficialMatchesForRivalryV208() : [];
      const idA = (m.sideA && (m.sideA.fighterId || (m.sideA.fighter && m.sideA.fighter.id))) || "";
      const idB = (m.sideB && (m.sideB.fighterId || (m.sideB.fighter && m.sideB.fighter.id))) || "";
      let wA = 0, wB = 0;
      for (const om of allOff) {
        const pair = [om.redId || (om.sideA && om.sideA.fighterId), om.blueId || (om.sideB && om.sideB.fighterId)];
        if (idA && idB && pair.includes(idA) && pair.includes(idB)) {
          const wId = om.winnerId || "";
          if (wId === idA) wA++;
          else if (wId === idB) wB++;
        }
      }
      h2hTxt = `H2H ${wA}-${wB}`;
    } catch (e) {}
    const statusLine = sched && sched.isLiveNow
      ? "🔴 LIVE 진행 중 · 클릭해 실시간 관전"
      : (sched && sched.isPostMatch
        ? "✅ 공식 경기 종료 · 클릭해 리플레이"
        : "🔒 수요일 20:00 KST 오픈");
    const statusCls = sched && sched.isLiveNow ? "live" : (sched && sched.isPostMatch ? "done" : "locked");
    const defTxt = Number.isFinite(Number(o.champDefenses)) ? `${Number(o.champDefenses)}차 방어` : "타이틀 매치";
    return `<div class="hov-card-v241 ${isTitle ? "is-title" : ""}">
      ${isTitle ? `<div class="hov-title-bar-v241"><span>👑 챔피언십 타이틀 매치</span><span>${esc(defTxt)} · 우선권 1위 도전자</span></div>` : ""}
      <div class="hov-head-v241">
        <div class="hov-side-v241">
          <div class="hov-name-v241">${esc(fAName)}</div>
          <div class="hov-meta-v241">${esc(m.sideA.gymName || "-")} · ${esc(getGradeTxt(fAObj))}</div>
          <div class="hov-pills-v241"><span>OVR ${ovrA}</span><span>ELO ${eloA}</span>${spA ? `<span class="sp">${esc(spA)}</span>` : ""}</div>
          <div class="hov-rec-v241">${rA.w}승 ${rA.l}패${rA.streak >= 2 ? ` · ${rA.streak}연승` : ""} · 피니시 ${rA.fin}(${rA.finRate}%)</div>
        </div>
        <div class="hov-vs-v241">VS</div>
        <div class="hov-side-v241 right">
          <div class="hov-name-v241">${esc(fBName)}</div>
          <div class="hov-meta-v241">${esc(m.sideB.gymName || "-")} · ${esc(getGradeTxt(fBObj))}</div>
          <div class="hov-pills-v241"><span>OVR ${ovrB}</span><span>ELO ${eloB}</span>${spB ? `<span class="sp">${esc(spB)}</span>` : ""}</div>
          <div class="hov-rec-v241">${rB.w}승 ${rB.l}패${rB.streak >= 2 ? ` · ${rB.streak}연승` : ""} · 피니시 ${rB.fin}(${rB.finRate}%)</div>
        </div>
      </div>
      <div class="hov-mid-badges-v241">
        <span class="pill">${esc(wcLbl)}</span>
        <span class="pill h2h">${esc(h2hTxt)}</span>
        ${o.isRival ? `<span class="pill rival">🔥 라이벌전</span>` : ""}
      </div>
      <div class="hov-stats-v241">${statRows}</div>
      <div class="hov-footer-v241 ${statusCls}">${statusLine}</div>
    </div>`;
  }

  function switchBbLiveBoutV100(matchId) {
    const sched = getKstScheduleV98();
    if (!isBbLiveOpenNowV241(sched)) {
      if (typeof showToast === "function") {
        showToast("BB LIVE 경기는 매주 수요일 20:00 KST에 오픈됩니다. (지금은 사전 대진 미리보기만 가능)");
      }
      return false;
    }
    const br = getOrBuildBbLiveBracketV100(sched);
    if (!br || !br.matchups || !br.matchups.length) return;
    const target = br.matchups.find(x => x.matchId === matchId) || br.matchups[0];
    bbLiveSelectedMatchId = target.matchId;
    // v168: 경기 전환 시 이전 경기 호버 약점 툴팁/히트박스/캐시 rect 즉시 초기화 (누수 차단)
    drawOctagonFrame._lastHitboxes = null;
    if (typeof window !== "undefined") {
      if (window.MMACoachV167 && typeof window.MMACoachV167.clearMatchContextV167 === "function") {
        window.MMACoachV167.clearMatchContextV167();
      }
      if (typeof window.__bnbcWeakHoverResetRectV168 === "function") {
        window.__bnbcWeakHoverResetRectV168();
      }
    }
    const hydrated = hydrateBbLiveMatchForViewerV100(target, sched);
    if (!hydrated) return;
    const elapsed = sched.isLiveNow
      ? Math.min(900, Math.max(0, (Date.now() - sched.wedStartMs) / 1000))
      : (sched.isPostMatch ? 900 : 0);
    lastBellKey = "";
    viewerState.match = hydrated;
    const _tlHyd = buildViewerTimeline(hydrated);
    const _durHyd = getTimelineDurationSecV119(hydrated, _tlHyd);
    const _elapsedHyd = sched.isLiveNow
      ? Math.min(_durHyd, Math.max(0, (Date.now() - sched.wedStartMs) / 1000))
      : (sched.isPostMatch ? _durHyd : 0);
    viewerState.timeline = _tlHyd;
    viewerState.durationSec = _durHyd;
    viewerState.mode = sched.isLiveNow ? "LIVE" : "REPLAY";
    viewerState.speed = 1;
    viewerState.paused = false;
    viewerState.elapsedSec = _elapsedHyd;
    viewerState.revealed = _elapsedHyd >= _durHyd - 0.05;
    lastSpoilerRevealed = viewerState.revealed;
    renderedLogCount = -1;
    saveActiveMatchStateV98(hydrated, { isCompleted: viewerState.revealed, lastSpeed: 1 });
    render();
    ensureViewerLoop();
  }

  // === v98: Real KST calendar anchor (2026-12-28(월) 00:00 KST = 시즌 1 · 1주차) ===
  function getKstScheduleV98(nowMs = Date.now()) {
    const { pvp } = getEngines();
    if (pvp && typeof pvp.getKstSeasonSchedule === "function") return pvp.getKstSeasonSchedule(nowMs);
    const KST_OFFSET = 9 * 60 * 60 * 1000;
    const weekMs = 7 * 24 * 60 * 60 * 1000;
    const anchorMs = Date.UTC(2026, 11, 28, 0, 0, 0) - KST_OFFSET;
    const weekIndex = nowMs < anchorMs ? 0 : Math.floor((nowMs - anchorMs) / weekMs);
    const weekNumber = weekIndex + 1;
    const isNumbered = weekNumber % 2 === 0;
    const weekStartMs = anchorMs + weekIndex * weekMs;
    const weekEndMs = weekStartMs + weekMs;
    const wedStartMs = weekStartMs + 2 * 86400000 + 20 * 3600000;
    const wedEndMs = wedStartMs + 15 * 60 * 1000;
    const kst = new Date(nowMs + KST_OFFSET);
    const isWednesdayKst = kst.getUTCDay() === 3;
    const nextWedStartMs = nowMs < wedEndMs ? wedStartMs : (wedStartMs + weekMs);
    const nextNumberedWeek = isNumbered ? weekNumber + 2 : weekNumber + 1;
    const nextNumberedStartMs = anchorMs + (nextNumberedWeek - 1) * weekMs + 2 * 86400000 + 20 * 3600000;
    return {
      season: 1, weekNumber, weekKey: `S1W${String(weekNumber).padStart(2, "0")}`,
      isNumbered, hasTitleBout: isNumbered,
      eventType: isNumbered ? "NUMBERED_TITLE" : "FIGHT_NIGHT",
      eventTitle: isNumbered ? "BB LIVE · 넘버링 (BB 타이틀전)" : "BB LIVE · 파이트 나이트",
      shortType: isNumbered ? "넘버링 (BB 타이틀전)" : "파이트 나이트",
      weekStartMs, weekEndMs, wedStartMs, wedEndMs,
      isWednesdayKst, isLiveNow: nowMs >= wedStartMs && nowMs < wedEndMs,
      nextWedStartMs, nextNumberedWeek, nextNumberedStartMs
    };
  }

  // v114: 미디어 데이 KST(Asia/Seoul) 월·화 전용 오픈 판정
  function getMediaDayStateKstV114(nowMs = Date.now()) {
    const KST_OFFSET = 9 * 60 * 60 * 1000;
    const kstDate = new Date(nowMs + KST_OFFSET);
    const day = kstDate.getUTCDay(); // 0=일, 1=월, 2=화, 3=수, 4=목, 5=금, 6=토
    const dayNames = ["일", "월", "화", "수", "목", "금", "토"];
    const isOpen = (day === 1 || day === 2);
    return {
      kstDay: day,
      dayLabel: `${dayNames[day]}요일`,
      isOpen,
      badgeText: isOpen ? "BB LIVE 사전 미디어 데이 · 월·화 OPEN" : "월·화 전용 (CLOSED)",
      closedNotice: "월·화요일에만 열립니다 · 수요일 BB LIVE 사전 행사"
    };
  }

  function formatCountdownV98(targetMs, nowMs = Date.now()) {
    const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
    const d = Math.floor(diffSec / 86400);
    const h = Math.floor((diffSec % 86400) / 3600);
    const m = Math.floor((diffSec % 3600) / 60);
    const s = diffSec % 60;
    return `${d}일 ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  // === v98: Weekly 20-pull persistent ledger (never resets on reload/tab/relogin) ===
  function syncWeeklyPullLedgerV98(acc, ownerKey) {
    if (!acc) return 0;
    const sched = getKstScheduleV98();
    const wk = sched.weekKey;
    const ok = ownerKey || getOwnerKeyV98();
    let storedUsed = 0;
    let storedBonusPulls = null;
    let parsedBonusFlag = false;
    try {
      const raw = readOwnerItemWithLegacyFallbackV104(getPullStorageKeyV98, ok);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed) {
          if (parsed.bonusV188FreePull10Applied === true) parsedBonusFlag = true;
          if (typeof parsed.bonusFreePulls === "number" && !Number.isNaN(parsed.bonusFreePulls)) {
            storedBonusPulls = Math.max(0, Math.floor(parsed.bonusFreePulls));
          }
          if (parsed.weekKey === wk && typeof parsed.weeklyPullUsed === "number" && !Number.isNaN(parsed.weeklyPullUsed)) {
            storedUsed = Math.max(0, Math.min(20, Math.floor(parsed.weeklyPullUsed)));
          }
        }
      }
    } catch (e) {}
    const accSameWeek = acc.weeklyPullWeekKey === wk;
    const accUsed = accSameWeek && typeof acc.weeklyPullUsed === "number" && !Number.isNaN(acc.weeklyPullUsed)
      ? Math.max(0, Math.min(20, Math.floor(acc.weeklyPullUsed)))
      : 0;
    const { gacha: gEng } = getEngines();
    const finalUsed = Math.max(storedUsed, accUsed);
    acc.weeklyPullWeekKey = wk;
    acc.weeklyPullUsed = finalUsed;
    // v188: 일회성 무료 뽑기 +10회 보너스 자동 지급 (멱등 보장)
    if (gEng && typeof gEng.applyV188BonusFreePulls === "function") {
      try {
        const storedBonusApplied = (parsedBonusFlag === true);
        if (storedBonusApplied && acc.bonusV188FreePull10Applied !== true) {
          acc.bonusV188FreePull10Applied = true;
          if (typeof storedBonusPulls === "number") acc.bonusFreePulls = Math.max(Number(acc.bonusFreePulls) || 0, storedBonusPulls);
        }
        gEng.applyV188BonusFreePulls(acc);
      } catch (e) {}
    }
    saveWeeklyPullLedgerV98(acc, ok);
    return finalUsed;
  }

  function saveWeeklyPullLedgerV98(acc, ownerKey) {
    if (!acc) return;
    const sched = getKstScheduleV98();
    const ok = ownerKey || getOwnerKeyV98();
    const used = Math.max(0, Math.min(20, Math.floor(Number(acc.weeklyPullUsed) || 0)));
    acc.weeklyPullWeekKey = sched.weekKey;
    acc.weeklyPullUsed = used;
    try {
      localStorage.setItem(getPullStorageKeyV98(ok), JSON.stringify({
        weekKey: sched.weekKey,
        owner: ok,
        weeklyPullUsed: used,
        bonusFreePulls: Math.max(0, Math.floor(Number(acc.bonusFreePulls) || 0)),
        bonusV188FreePull10Applied: Boolean(acc.bonusV188FreePull10Applied),
        updatedAtMs: Date.now()
      }));
    } catch (e) {}
  }

  // === v98: Match History persistence ===
  function loadMatchHistoryV98(ownerKey) {
    const ok = ownerKey || getOwnerKeyV98();
    try {
      const raw = readOwnerItemWithLegacyFallbackV104(getHistoryStorageKeyV98, ok);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      }
    } catch (e) {}
    return [];
  }

  function saveMatchToHistoryV98(match, ownerKey) {
    if (!match || !match.result || !match.sideA || !match.sideB) return;
    const ok = ownerKey || getOwnerKeyV98();
    const list = loadMatchHistoryV98(ok);
    const id = match.matchId || `M_${match.seed || Date.now()}`;
    if (list.some(x => x.matchId === id)) return;
    const mySide = match.sideA.userId === (store && store.currentUserId) ? "A" : (match.sideB.userId === (store && store.currentUserId) ? "B" : "A");
    const winSide = match.result.winner || "DRAW";
    const outcome = winSide === "DRAW" ? "DRAW" : (winSide === mySide ? "WIN" : "LOSS");
    const entry = {
      matchId: id,
      mode: match.mode || (match.isAiSparring ? "sparring" : (match.isTitle ? "numbered_title" : "fight_night")),
      seed: match.seed || hashStrV96(`${id}|${match.sideA.fighter.name}|${match.sideB.fighter.name}`),
      playedAtMs: match.startedAtMs || Date.now(),
      weightClass: match.weightClass || "LIGHT",
      totalRounds: match.totalRounds || 3,
      roundSec: getActiveRoundSecV105(match),
      durationSec: getActiveDurationSecV105(match),
      sparType: match.sparType || (match.mode === "casual_sparring" ? "casual_ai" : (match.mode === "sparring" ? "official_pvp" : "")),
      aiTier: match.aiTier || "",
      isAiSparring: Boolean(match.isAiSparring),
      isTitle: Boolean(match.isTitle),
      outcome,
      winner: winSide,
      winnerName: match.result.winnerName || (winSide === "DRAW" ? "무승부" : (winSide === "A" ? match.sideA.fighter.name : match.sideB.fighter.name)),
      method: match.result.method || "DEC",
      finishRound: match.result.finishRound || match.totalRounds || 3,
      finishMove: match.result.finishMove || "",
      score: match.result.score || "",
      redFighterSnapshot: JSON.parse(JSON.stringify(match.sideA.fighter)),
      blueFighterSnapshot: JSON.parse(JSON.stringify(match.sideB.fighter)),
      redGymName: match.sideA.gymName || "레드 코너",
      blueGymName: match.sideB.gymName || "블루 코너",
      redUserId: match.sideA.userId || "A",
      blueUserId: match.sideB.userId || "B",
      resultSnapshot: JSON.parse(JSON.stringify(match.result))
    };
    list.unshift(entry);
    while (list.length > 40) list.pop();
    try { localStorage.setItem(getHistoryStorageKeyV98(ok), JSON.stringify(list)); } catch (e) {}
    try {
      const tlForStats = (viewerState && viewerState.match && (viewerState.match.matchId === match.matchId) && Array.isArray(viewerState.timeline) && viewerState.timeline.length)
        ? viewerState.timeline
        : buildViewerTimeline(match);
      recordCareerStatsFromTimelineV102(match, tlForStats);
    } catch (e) {}
    if (store && store.accounts && store.accounts[store.currentUserId]) {
      store.accounts[store.currentUserId].matchHistory = list;
    }
  }

  // === v98: Active Match Persistence (refresh-safe real-time resume) ===
  function saveActiveMatchStateV98(match, opts = {}) {
    if (!match || !match.sideA || !match.sideB) return;
    const ok = getOwnerKeyV98();
    const payload = {
      matchId: match.matchId || `ACT_${match.seed || Date.now()}`,
      mode: match.mode || (match.isAiSparring ? "sparring" : (match.isTitle ? "numbered_title" : "fight_night")),
      seed: match.seed || hashStrV96(`${match.sideA.fighter.name}|${match.sideB.fighter.name}|${match.startedAtMs || 0}`),
      startedAtMs: Number(match.startedAtMs) || Date.now(),
      roundSec: getActiveRoundSecV105(match),
      durationSec: Number(viewerState.durationSec) || getActiveDurationSecV105(match),
      sparType: match.sparType || (match.mode === "casual_sparring" ? "casual_ai" : (match.mode === "sparring" ? "official_pvp" : "")),
      aiTier: match.aiTier || "",
      weightClass: match.weightClass || "LIGHT",
      totalRounds: match.totalRounds || 3,
      isTitle: Boolean(match.isTitle),
      isAiSparring: Boolean(match.isAiSparring),
      isOfficial: Boolean(match.isOfficial),
      redUserId: match.sideA.userId || "A",
      blueUserId: match.sideB.userId || "B",
      redGymName: match.sideA.gymName || "레드 코너",
      blueGymName: match.sideB.gymName || "블루 코너",
      redFighterSnapshot: JSON.parse(JSON.stringify(match.sideA.fighter)),
      blueFighterSnapshot: JSON.parse(JSON.stringify(match.sideB.fighter)),
      resultSnapshot: match.result ? JSON.parse(JSON.stringify(match.result)) : null,
      isCompleted: Boolean(opts.isCompleted),
      lastSpeed: Number(opts.lastSpeed || viewerState.speed) || 1
    };
    try { localStorage.setItem(getActiveMatchKeyV98(ok), JSON.stringify(payload)); } catch (e) {}
  }

  function loadActiveMatchStateV98() {
    const ok = getOwnerKeyV98();
    try {
      const raw = readOwnerItemWithLegacyFallbackV104(getActiveMatchKeyV98, ok);
      if (!raw) return null;
      const p = JSON.parse(raw);
      if (!p || !p.redFighterSnapshot || !p.blueFighterSnapshot || !p.startedAtMs) return null;
      return p;
    } catch (e) { return null; }
  }

  function hydrateMatchFromSnapshotV98(snap) {
    return {
      matchId: snap.matchId,
      mode: snap.mode || "sparring",
      seed: snap.seed,
      startedAtMs: snap.startedAtMs,
      weightClass: snap.weightClass || "LIGHT",
      totalRounds: snap.totalRounds || 3,
      roundSec: Number(snap.roundSec) || (snap.mode === "casual_sparring" ? 180 : 300),
      durationSec: Number(snap.durationSec) || ((Number(snap.totalRounds) || 3) * (Number(snap.roundSec) || (snap.mode === "casual_sparring" ? 180 : 300))),
      sparType: snap.sparType || (snap.mode === "casual_sparring" ? "casual_ai" : (snap.mode === "sparring" ? "official_pvp" : "")),
      aiTier: snap.aiTier || "",
      isTitle: Boolean(snap.isTitle),
      isAiSparring: Boolean(snap.isAiSparring),
      isOfficial: Boolean(snap.isOfficial),
      sideA: { userId: snap.redUserId || "A", gymName: snap.redGymName || "레드 코너", fighter: snap.redFighterSnapshot },
      sideB: { userId: snap.blueUserId || "B", gymName: snap.blueGymName || "블루 코너", fighter: snap.blueFighterSnapshot },
      result: snap.resultSnapshot || null
    };
  }

  function resumeActiveMatchIfPresentV98() {
    const nowMs = Date.now();
    const sched = getKstScheduleV98(nowMs);
    const saved = loadActiveMatchStateV98();

    // If official BB LIVE is happening right now, prioritize deterministic live broadcast
    if (sched.isLiveNow) {
      if (!saved || !saved.isOfficial || saved.matchId !== `BBLIVE_${sched.weekKey}`) {
        launchOfficialBbLiveV98(sched);
        return true;
      }
    }

    if (saved) {
      const m = hydrateMatchFromSnapshotV98(saved);
      const speed = saved.isOfficial ? 1 : (Number(saved.lastSpeed) || 1);
      const dur = Number(saved.durationSec) || getActiveDurationSecV105(m);
      const elapsed = saved.isCompleted ? dur : Math.min(dur, Math.max(0, ((nowMs - saved.startedAtMs) / 1000) * speed));
      viewerState.match = m;
      viewerState.timeline = buildViewerTimeline(m);
      viewerState.durationSec = dur;
      viewerState.mode = saved.isOfficial ? "LIVE" : "REPLAY";
      viewerState.speed = speed;
      viewerState.paused = false;
      viewerState.elapsedSec = elapsed;
      viewerState.revealed = elapsed >= dur - 0.05;
      lastSpoilerRevealed = viewerState.revealed;
      renderedLogCount = -1;
      if (viewerState.revealed && !saved.isCompleted) {
        saveActiveMatchStateV98(m, { isCompleted: true, lastSpeed: speed });
        saveMatchToHistoryV98(m);
      }
      return true;
    }
    return false;
  }

  // Deterministic official BB LIVE match generator
  function launchOfficialBbLiveV98(sched) {
    const { moves, gacha, combat } = getEngines();
    const myF = findMyFighter(store.uiWeekly.selectedFighterId) || getMyFighters()[0];
    if (!myF) return null;
    const oppSeed = `BBLIVE_${sched.weekKey}_OPP_${myF.weightClass}`;
    const aiF = gacha.generateFighter({
      weightClass: myF.weightClass,
      gradeCode: sched.isNumbered ? "MAINCARD" : "UNDERCARD",
      movesDb: moves,
      seed: oppSeed
    });
    const simRes = combat.simulateMatchV2
      ? combat.simulateMatchV2(myF, aiF, { movesDb: moves, totalRounds: sched.isNumbered ? 5 : 3, seed: hashStrV96(oppSeed) })
      : { winner: "A", winnerName: myF.name, method: "DEC", logs: [] };
    const officialMatch = {
      matchId: `BBLIVE_${sched.weekKey}`,
      mode: sched.isNumbered ? "numbered_title" : "fight_night",
      seed: hashStrV96(oppSeed),
      startedAtMs: sched.wedStartMs,
      weightClass: myF.weightClass,
      roundSec: 300,
      totalRounds: sched.isNumbered ? 5 : 3,
      isTitle: sched.isNumbered,
      isAiSparring: false,
      isOfficial: true,
      sideA: { userId: store.currentUserId, gymName: getMe().gymName, fighter: JSON.parse(JSON.stringify(myF)) },
      sideB: { userId: "bb_official_opp", gymName: sched.isNumbered ? "BB 타이틀 컨텐더" : "BB 파이트 나이트", fighter: JSON.parse(JSON.stringify(aiF)) },
      result: simRes
    };
    const _tlOff = buildViewerTimeline(officialMatch);
    const _durOff = getTimelineDurationSecV119(officialMatch, _tlOff);
    const elapsed = Math.min(_durOff, Math.max(0, (Date.now() - sched.wedStartMs) / 1000));
    viewerState.match = officialMatch;
    viewerState.timeline = _tlOff;
    viewerState.durationSec = _durOff;
    viewerState.mode = "LIVE";
    viewerState.speed = 1;
    viewerState.paused = false;
    viewerState.elapsedSec = elapsed;
    viewerState.revealed = elapsed >= _durOff - 0.05;
    lastSpoilerRevealed = viewerState.revealed;
    renderedLogCount = -1;
    saveActiveMatchStateV98(officialMatch, { isCompleted: viewerState.revealed, lastSpeed: 1 });
    if (viewerState.revealed) saveMatchToHistoryV98(officialMatch);
    return officialMatch;
  }

  // === v98: Optional Bell Sound (Web Audio API, default OFF) ===
  function playBellSoundV98(kind = "start") {
    if (!soundEnabled) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const rings = kind === "end" ? 2 : 1;
      for (let i = 0; i < rings; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(880, ctx.currentTime + i * 0.25);
        gain.gain.setValueAtTime(0.18, ctx.currentTime + i * 0.25);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.25 + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.25);
        osc.stop(ctx.currentTime + i * 0.25 + 0.58);
      }
    } catch (e) {}
  }

  function triggerBellBannerV98(key, label, kind = "start") {
    if (lastBellKey === key) return;
    lastBellKey = key;
    bellBannerText = label;
    bellBannerUntilMs = Date.now() + 2600;
    playBellSoundV98(kind);
  }


  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    }[c]));
  }

  function getEngines() {
    return {
      moves: root.MMA_MOVES_150 || [],
      gacha: root.MMAGachaEngine,
      combat: root.MMACombatEngine,
      pvp: root.MMAPvpEngine,
      content: root.MMAContentEngine
    };
  }

  function getTraitMap(gacha) {
    const map = {};
    if (!gacha || !gacha.TRAITS) return map;
    ["COMBAT_PRO", "MGMT_PRO", "FLAW"].forEach(group => {
      (gacha.TRAITS[group] || []).forEach(t => { map[t.code] = Object.assign({ group }, t); });
    });
    return map;
  }

  function getMe() {
    const { gacha } = getEngines();
    const acc = store.accounts[store.currentUserId];
    if (gacha && gacha.ensureAccountV95Fields) gacha.ensureAccountV95Fields(acc);
    return acc;
  }

  function getMyFighters(acc = getMe()) { return [...(acc.roster.LIGHT || []), ...(acc.roster.HEAVY || [])]; }
  function findMyFighter(id) { return getMyFighters().find(f => f.id === id) || null; }

  function checkAuthForMutation() {
    if (bridge && typeof bridge.requireAuth === "function") {
      const res = bridge.requireAuth();
      if (!res.ok) {
        showToast(res.message);
        return false;
      }
    }
    return true;
  }

  function showToast(msg) {
    const el = containerEl && containerEl.querySelector(".mma-toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("show"), 2800);
  }

  // ==========================================================================
  // 수요일 오후 8시(KST) 15분 결정론적 라이브 매치 클록 동기화
  // - R1: 0~290s | 인터벌: 290~300s | R2: 300~590s | 인터벌: 590~600s | R3: 600~900s
  // ==========================================================================
  function getWedLiveClockState(nowMs = Date.now()) {
    const KST_OFFSET = 9 * 60 * 60 * 1000;
    const kst = new Date(nowMs + KST_OFFSET);
    const day = kst.getUTCDay(); // 0=일, 3=수
    const secOfDay = kst.getUTCHours() * 3600 + kst.getUTCMinutes() * 60 + kst.getUTCSeconds();
    const startSec = 20 * 3600;       // 20:00:00 KST
    const durationSec = 15 * 60;      // 900초 (15분)
    const endSec = startSec + durationSec;

    if (day === 3 && secOfDay >= startSec && secOfDay < endSec) {
      const elapsedSec = secOfDay - startSec;
      return {
        isLive: true,
        elapsedSec,
        durationSec,
        remainingSec: durationSec - elapsedSec,
        countdownLabel: "LIVE 방송 중",
        roundInfo: mapElapsedToRound(elapsedSec)
      };
    }

    // 다음 수요일 20:00 KST 까지 남은 초 계산
    let daysUntilWed = (3 - day + 7) % 7;
    if (daysUntilWed === 0 && secOfDay >= endSec) daysUntilWed = 7;
    const nextStartMs = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + daysUntilWed, 20, 0, 0) - KST_OFFSET;
    const diffSec = Math.max(0, Math.floor((nextStartMs - nowMs) / 1000));
    const d = Math.floor(diffSec / 86400);
    const h = Math.floor((diffSec % 86400) / 3600);
    const m = Math.floor((diffSec % 3600) / 60);
    const s = diffSec % 60;

    return {
      isLive: false,
      elapsedSec: 0,
      durationSec,
      remainingSec: diffSec,
      countdownLabel: `다음 정규 매치(수 20:00 KST)까지 ${d}일 ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`,
      roundInfo: mapElapsedToRound(0)
    };
  }

  function getActiveRoundSecV105(match) {
    if (match && Number(match.roundSec) >= 60) return Number(match.roundSec);
    if (match && (match.mode === "casual_sparring" || match.sparType === "casual_ai")) return 180;
    return 300;
  }

  function getActiveTotalRoundsV105(match) {
    return (match && Number(match.totalRounds) >= 1) ? Number(match.totalRounds) : 3;
  }

  function getActiveDurationSecV105(match) {
    return getActiveTotalRoundsV105(match) * getActiveRoundSecV105(match);
  }

  function getTimelineDurationSecV119(match, timeline) {
    if (match && match.mode === "sparring" && !match.isAiSparring && match.sparType !== "casual") {
      const officialDur = (Number(match.totalRounds) || 3) * (Number(match.roundSec) || 300);
      return Math.max(900, officialDur);
    }
    if (Array.isArray(timeline) && timeline.length) {
      const lastT = Number(timeline[timeline.length - 1].tSec);
      if (Number.isFinite(lastT) && lastT > 0) return Math.max(1, lastT);
    }
    return getActiveDurationSecV105(match);
  }

  // v119: 한국어 받침 판별 동적 조사 헬퍼 (이/가, 을/를, 과/와, 은/는)
  function koParticleV119(word, withBatchim, withoutBatchim) {
    const s = String(word || "").trim();
    if (!s) return withBatchim;
    const lastChar = s.charCodeAt(s.length - 1);
    if (lastChar >= 0xAC00 && lastChar <= 0xD7A3) {
      return ((lastChar - 0xAC00) % 28) !== 0 ? withBatchim : withoutBatchim;
    }
    return withBatchim;
  }

  function mapElapsedToRound(elapsedSec, roundSec = 300, totalRounds = 3) {
    const rSec = Math.max(60, Number(roundSec) || 300);
    const tR = Math.max(1, Number(totalRounds) || 3);
    const total = rSec * tR;
    const e = Math.max(0, Math.min(total, Math.floor(Number(elapsedSec) || 0)));
    if (e >= total) {
      return { round: tR, isBreak: false, clockSec: rSec, label: `R${tR}`, clockText: fmtMMSS(rSec) + " / " + fmtMMSS(rSec) };
    }
    const r = Math.min(tR, Math.floor(e / rSec) + 1);
    const rClock = e - (r - 1) * rSec;
    return {
      round: r,
      isBreak: false,
      clockSec: rClock,
      label: `R${r}`,
      clockText: fmtMMSS(rClock) + " / " + fmtMMSS(rSec)
    };
  }

  function fmtMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  // =========================================================================
  // v96: PIXEL ART OCTAGON FIGHTER ENGINE + 15-MIN DETAILED COMMENTARY (1200자+)
  // =========================================================================
  const VALID_PIXEL_POSES = [
    "IDLE", "STEP", "JAB", "CROSS", "HOOK", "UPPERCUT",
    "LOW_KICK", "HIGH_KICK", "KNEE", "ELBOW",
    "GUARD", "DODGE", "TAKEDOWN", "CLINCH",
    "GROUND_TOP", "GROUND_BOT", "GNP", "SUB",
    "KO_DOWN", "WIN_CELEBRATE"
  ];

  function hashStrV96(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || "bnbc_mma");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function makeRngV96(seedVal) {
    let a = (seedVal >>> 0) || 0x9e3779b9;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pickV96(arr, rng) {
    if (!arr || !arr.length) return "";
    return arr[Math.floor(rng() * arr.length)];
  }

  function hexToRgbV96(hex) {
    const clean = String(hex || "").replace("#", "");
    if (clean.length !== 6) return { r: 59, g: 130, b: 246 };
    const n = parseInt(clean, 16);
    if (Number.isNaN(n)) return { r: 59, g: 130, b: 246 };
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function shadeHexV96(hex, amt) {
    const { r, g, b } = hexToRgbV96(hex);
    const cl = v => Math.max(0, Math.min(255, Math.round(v)));
    return `rgb(${cl(r + amt)},${cl(g + amt)},${cl(b + amt)})`;
  }

  // 8단계 피부톤 팔레트 (다양한 인종/국적 표현)
  const SKIN_TONES_8 = [
    { base: "#fae0cc", shade: "#dbb599", hi: "#fff0e3" }, // 0: fair
    { base: "#f2cba9", shade: "#d1a17b", hi: "#fce0c7" }, // 1: peach
    { base: "#e6b892", shade: "#c08e67", hi: "#f5ceb0" }, // 2: warm beige (East Asian / light olive)
    { base: "#d6a173", shade: "#ae794e", hi: "#e8b990" }, // 3: olive / golden tan
    { base: "#be865a", shade: "#946039", hi: "#d49f74" }, // 4: tan
    { base: "#a16a43", shade: "#784a2b", hi: "#b8825a" }, // 5: caramel / medium brown
    { base: "#7c4e32", shade: "#57321d", hi: "#946345" }, // 6: rich brown
    { base: "#4e2e1e", shade: "#331c11", hi: "#68412d" }  // 7: deep espresso
  ];

  // 13개국+ 국적별 자연스러운 외형 프로필
  const COUNTRY_PROFILES_V96 = {
    KR: { skins: [1,2,3], hairs: ["TWOBLOCK","SHORT","FADE","BUZZ","SPIKY","LONG_BUN"], hairCols: [0,0,1,1,2], beards: ["NONE","NONE","NONE","STUBBLE","MUSTACHE"], shorts: ["#1e3a8a","#dc2626","#f8fafc","#111827","#2563eb"], accents: ["#ef4444","#3b82f6","#f59e0b"], tatProb: 0.25 },
    CN: { skins: [1,2,3], hairs: ["BUZZ","SHORT","TWOBLOCK","FADE","BALD"], hairCols: [0,0,0,1], beards: ["NONE","NONE","NONE","STUBBLE"], shorts: ["#dc2626","#b91c1c","#111827","#f59e0b"], accents: ["#facc15","#ffffff","#ef4444"], tatProb: 0.22 },
    JP: { skins: [1,2,3], hairs: ["TWOBLOCK","LONG_BUN","SPIKY","SHORT","FADE","BUZZ"], hairCols: [0,0,1,2,4], beards: ["NONE","NONE","STUBBLE","GOATEE","MUSTACHE"], shorts: ["#f8fafc","#dc2626","#1e293b","#1e3a8a"], accents: ["#ef4444","#e5e7eb","#f59e0b"], tatProb: 0.28 },
    MN: { skins: [2,3,4], hairs: ["BUZZ","BALD","SHORT","LONG_BUN","FADE"], hairCols: [0,0,1], beards: ["NONE","STUBBLE","MUSTACHE","FULL"], shorts: ["#0284c7","#dc2626","#1e3a8a","#f59e0b"], accents: ["#facc15","#ef4444","#ffffff"], tatProb: 0.20 },
    RU: { skins: [0,1,2,3], hairs: ["BUZZ","FADE","SHORT","BALD","PAPAKHA"], hairCols: [0,1,2,3,5], beards: ["FULL","FULL","STUBBLE","GOATEE","NONE"], shorts: ["#f8fafc","#1d4ed8","#dc2626","#3f4d36","#111827"], accents: ["#dc2626","#3b82f6","#f8fafc"], tatProb: 0.30 },
    GE: { skins: [1,2,3,4], hairs: ["CURLY","FADE","BUZZ","SHORT","PAPAKHA"], hairCols: [0,0,1,1,2], beards: ["FULL","FULL","GOATEE","STUBBLE"], shorts: ["#f8fafc","#b91c1c","#111827","#f59e0b"], accents: ["#dc2626","#facc15","#e5e7eb"], tatProb: 0.26 },
    BR: { skins: [2,3,4,5,6,7], hairs: ["BALD","FADE","BUZZ","AFRO","CURLY","LONG_BUN","SHORT"], hairCols: [0,0,1,2,3], beards: ["NONE","STUBBLE","FULL","GOATEE","CHINSTRAP","MUSTACHE"], shorts: ["#16a34a","#eab308","#111827","#3f4d36","#0284c7"], accents: ["#facc15","#22c55e","#ffffff"], tatProb: 0.58 },
    PT: { skins: [1,2,3,4], hairs: ["FADE","SHORT","TWOBLOCK","CURLY","BUZZ"], hairCols: [0,1,1,2], beards: ["STUBBLE","FULL","GOATEE","NONE","MUSTACHE"], shorts: ["#b91c1c","#15803d","#111827","#f59e0b"], accents: ["#facc15","#22c55e","#ffffff"], tatProb: 0.40 },
    US: { skins: [0,1,2,3,4,5,6,7], hairs: ["FADE","BUZZ","BALD","AFRO","CURLY","SPIKY","SHORT","LONG_BUN","TWOBLOCK"], hairCols: [0,1,2,3,4,5], beards: ["NONE","STUBBLE","FULL","GOATEE","CHINSTRAP","MUSTACHE"], shorts: ["#1e3a8a","#dc2626","#f8fafc","#3f4d36","#111827","#b45309"], accents: ["#ef4444","#3b82f6","#facc15"], tatProb: 0.62 },
    CA: { skins: [0,1,2,3,4,5,6], hairs: ["FADE","SHORT","CURLY","BUZZ","BALD","SPIKY","LONG_BUN"], hairCols: [0,1,2,3,4], beards: ["NONE","STUBBLE","FULL","GOATEE","CHINSTRAP","MUSTACHE"], shorts: ["#dc2626","#f8fafc","#111827","#3f4d36"], accents: ["#ef4444","#ffffff","#f59e0b"], tatProb: 0.48 },
    GB: { skins: [0,1,2,5,6,7], hairs: ["FADE","BUZZ","BALD","SHORT","TWOBLOCK","CURLY","AFRO"], hairCols: [0,1,2,3,4,5], beards: ["NONE","STUBBLE","FULL","GOATEE","CHINSTRAP","MUSTACHE"], shorts: ["#1d4ed8","#dc2626","#f8fafc","#111827"], accents: ["#ef4444","#f8fafc","#3b82f6"], tatProb: 0.50 },
    FR: { skins: [0,1,2,4,5,6,7], hairs: ["AFRO","CURLY","FADE","BUZZ","BALD","SHORT"], hairCols: [0,0,1,2,3], beards: ["NONE","STUBBLE","FULL","GOATEE","CHINSTRAP","MUSTACHE"], shorts: ["#1d4ed8","#f8fafc","#dc2626","#111827"], accents: ["#ef4444","#ffffff","#3b82f6"], tatProb: 0.42 },
    AU: { skins: [0,1,2,3,4,5], hairs: ["FADE","LONG_BUN","SPIKY","BUZZ","BALD","CURLY","SHORT"], hairCols: [1,2,3,4,0], beards: ["STUBBLE","FULL","MUSTACHE","NONE","GOATEE"], shorts: ["#15803d","#eab308","#1e3a8a","#111827","#3f4d36"], accents: ["#facc15","#22c55e","#ffffff"], tatProb: 0.65 }
  };

  function colorDistV96(hexA, hexB) {
    const a = hexToRgbV96(hexA), b = hexToRgbV96(hexB);
    return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
  }

  function generatePixelAppearance(fighter, side, oppApp) {
    const f = fighter || {};
    const cc = String(f.countryCode || "").toUpperCase();
    const prof = COUNTRY_PROFILES_V96[cc] || {
      skins: [0,1,2,3,4,5,6,7],
      hairs: ["BALD","BUZZ","FADE","CROP","SLICKBACK","TWOBLOCK","SHORT","CURLY","AFRO","SPIKY","LONG_BUN"],
      hairCols: [0,1,2,3,4,5],
      beards: ["NONE","STUBBLE","FULL","GOATEE","CHINSTRAP","MUSTACHE"],
      shorts: [f.countryColor || (side === "A" ? "#dc2626" : "#2563eb"), "#111827", "#f8fafc", "#16a34a", "#f59e0b"],
      accents: [side === "A" ? "#ef4444" : "#3b82f6", "#ffffff"],
      tatProb: 0.40
    };

    const seed = hashStrV96(`${f.id || ""}|${f.name || ""}|${cc}|${f.weightClass || ""}|${side || "A"}`);
    const rng = makeRngV96(seed);

    const hairColors = [
      { base: "#1a1820", hi: "#3a3545" }, // 0: black
      { base: "#3a2518", hi: "#5c3c28" }, // 1: dark brown
      { base: "#684125", hi: "#915f3a" }, // 2: chestnut
      { base: "#c99b44", hi: "#f0cf78" }, // 3: blonde
      { base: "#9b3822", hi: "#cb583c" }, // 4: auburn/red
      { base: "#7e8490", hi: "#b4bcc8" }  // 5: silver-gray
    ];

    const skinIdx = pickV96(prof.skins, rng);
    const skin = SKIN_TONES_8[skinIdx];
    let hairStyle = pickV96(prof.hairs, rng);
    // PAPAKHA는 특수 포인트(러시아/조지아에서 ~18% 이하 확률 유지)
    if (hairStyle === "PAPAKHA" && rng() > 0.35) hairStyle = pickV96(["BUZZ","FADE","SHORT"], rng);
    const hairCol = hairColors[pickV96(prof.hairCols, rng)];
    let beard = pickV96(prof.beards, rng);

    const patterns = ["SOLID", "STRIPE", "CAMO", "FLAG_BAND"];
    let shortsPattern = pickV96(patterns, rng);
    let shortsBase = pickV96(prof.shorts, rng);
    let shortsAccent = pickV96(prof.accents, rng);

    const glovePalette = [
      { name: "BLACK", base: "#1f2430" },
      { name: "RED",   base: "#b91c1c" },
      { name: "BLUE",  base: "#1d4ed8" },
      { name: "GOLD",  base: "#ca8a04" }
    ];
    let gloveChoice = pickV96(glovePalette, rng);
    let gloveBase = gloveChoice.base;
    const gloveTape = side === "A" ? "#ef4444" : "#3b82f6";

    const tattooRoll = rng();
    const tattoo = tattooRoll < prof.tatProb
      ? pickV96(["CHEST", "ARMS", "BOTH"], rng)
      : "NONE";

    const browStyle = pickV96(["THICK", "SHARP", "NEUTRAL", "ARCHED"], rng);
    const isHeavy = String(f.weightClass || "").toUpperCase() === "HEAVY";
    const build = isHeavy ? "HEAVY" : "LIGHT";

    // 같은 매칭 상대와 외형·쇼츠 컬러 중복 방지!
    if (oppApp) {
      if (colorDistV96(shortsBase, oppApp.shortsBase) < 90) {
        const altShorts = ["#e11d48", "#2563eb", "#16a34a", "#f59e0b", "#f8fafc", "#111827", "#7c3aed"];
        const best = altShorts.find(c => colorDistV96(c, oppApp.shortsBase) >= 115) || (side === "B" ? "#dc2626" : "#2563eb");
        shortsBase = best;
      }
      if (shortsPattern === oppApp.shortsPattern && colorDistV96(shortsAccent, oppApp.shortsAccent) < 70) {
        shortsPattern = patterns[(patterns.indexOf(shortsPattern) + 1) % patterns.length];
      }
      if (gloveBase === oppApp.gloveBase) {
        const altG = glovePalette.find(g => g.base !== oppApp.gloveBase);
        if (altG) gloveBase = altG.base;
      }
      if (hairStyle === oppApp.hairStyle && beard === oppApp.beard) {
        const altH = prof.hairs.find(h => h !== oppApp.hairStyle);
        if (altH) hairStyle = altH;
      }
    }

    // v102: 실제 신체 스펙(키·팔 리치·다리 리치) 파싱 및 시각 비례 스케일 정밀 반영
    const bodyObj = f.body || {};
    const parseCm = (val, fallback, minOk) => {
      const n = parseFloat(String(val ?? "").replace(/[^0-9.]/g, ""));
      return Number.isFinite(n) && n > minOk ? n : fallback;
    };
    const heightCm = parseCm(bodyObj.height ?? f.heightCm ?? f.height, isHeavy ? 190 : 175, 120);
    const reachCm = parseCm(bodyObj.armReach ?? f.reachCm ?? f.reach, isHeavy ? 198 : 180, 120);
    const legReachCm = parseCm(bodyObj.legReach ?? f.legReachCm ?? f.legReach, isHeavy ? 112 : 102, 60);

    // 180cm 기준 1.0배, 1cm당 0.018 스케일 (범위 [0.76, 1.28]) -> 경량급 vs 중량급 및 같은 체급 장신/단신 차이 한눈에 체감
    const heightScale = Math.max(0.76, Math.min(1.28, Math.round((1 + (heightCm - 180) * 0.018) * 1000) / 1000));
    // 리치 182cm 기준 0px, 1cm당 0.50px 가감 (범위 [-6, +16]) -> 긴 팔/짧은 팔 펀치·가드·대기 길이 확연
    const reachExtraPx = Math.round(Math.max(-6, Math.min(16, (reachCm - 182) * 0.50)));
    const reachScale = Math.max(0.78, Math.min(1.36, Math.round((1 + (reachCm - 182) * 0.018) * 1000) / 1000));
    // 다리 리치 105cm 기준 0px, 1cm당 0.40px 가감 (범위 [-3, +9])
    const legExtraPx = Math.round(Math.max(-3, Math.min(9, (legReachCm - 105) * 0.40)));

    // v112: Ensure 12-axis physique + appearance (auto-migrates v111 saves cleanly)
    const gachaEng = (typeof window !== "undefined" && window.MMAGachaEngine) ? window.MMAGachaEngine : null;
    if (gachaEng && typeof gachaEng.ensureFighterAppearanceV112 === "function") {
      try { gachaEng.ensureFighterAppearanceV112(f); } catch (_) {}
    }
    const v112Phys = (f && f.physique) || {};
    const v112App = (f && f.appearance) || {};
    const hairColors10 = [
      { base: "#1a1820", hi: "#3a3545" }, // 0: black
      { base: "#3a2518", hi: "#5c3c28" }, // 1: dark brown
      { base: "#684125", hi: "#915f3a" }, // 2: chestnut
      { base: "#c99b44", hi: "#f0cf78" }, // 3: blonde
      { base: "#9b3822", hi: "#cb583c" }, // 4: auburn/red
      { base: "#7e8490", hi: "#b4bcc8" }, // 5: silver-gray
      { base: "#f5f5f4", hi: "#ffffff" }, // 6: platinum
      { base: "#1e3a8a", hi: "#3b82f6" }, // 7: midnight blue
      { base: "#581c87", hi: "#a855f7" }, // 8: royal violet
      { base: "#065f46", hi: "#10b981" }  // 9: emerald dye
    ];
    const resolvedHairCol = Number.isInteger(v112App.hairColorIdx)
      ? hairColors10[Math.abs(v112App.hairColorIdx) % hairColors10.length]
      : hairCol;
    const resolvedHairStyle = v112App.hairStyle || hairStyle;
    const resolvedBeardStyle = v112App.beardStyle || beard;
    const resolvedBrowStyle = v112App.browStyle || browStyle;
    const resolvedFaceShape = v112App.faceShape || "OVAL";
    const resolvedEyeStyle = v112App.eyeStyle || "SHARP";
    const resolvedNoseStyle = v112App.noseStyle || "STRAIGHT";
    const resolvedScar = v112App.scarType || "NONE";
    const resolvedTattooType = v112App.tattooType || (tattoo !== "NONE" ? "TRIBAL_ARM" : "NONE");
    const resolvedAccessory = v112App.accessory || "NONE";
    const resolvedShortsStyle = v112App.shortsStyle || "UFC_BLACK";
    const resolvedCauliEar = Boolean(v112App.cauliflowerEar);

    const effHeightCm = Number.isFinite(Number(v112Phys.heightCm)) ? Number(v112Phys.heightCm) : heightCm;
    const effReachCm = Number.isFinite(Number(v112Phys.armReachCm)) ? Number(v112Phys.armReachCm) : reachCm;
    const effLegReachCm = Number.isFinite(Number(v112Phys.legReachCm)) ? Number(v112Phys.legReachCm) : legReachCm;
    const effHeightScale = Math.max(0.76, Math.min(1.28, Math.round((1 + (effHeightCm - 180) * 0.018) * 1000) / 1000));
    const effReachExtraPx = Math.round(Math.max(-6, Math.min(16, (effReachCm - 182) * 0.50)));
    const effLegExtraPx = Math.round(Math.max(-3, Math.min(9, (effLegReachCm - 105) * 0.40)));
    const torsoRatio = Number.isFinite(Number(v112Phys.torsoRatio)) ? Number(v112Phys.torsoRatio) : 0.44;
    const legRatio = Number.isFinite(Number(v112Phys.legRatio)) ? Number(v112Phys.legRatio) : 0.48;
    const armRatio = Number.isFinite(Number(v112Phys.armRatio)) ? Number(v112Phys.armRatio) : 1.02;
    const frameWidth = v112Phys.frameWidth || (isHeavy ? "BROAD" : "ATHLETIC");
    const limbThickness = Number.isFinite(Number(v112Phys.limbThickness)) ? Number(v112Phys.limbThickness) : (isHeavy ? 1.15 : 1.0);
    const neckThickness = Number.isFinite(Number(v112Phys.neckThickness)) ? Number(v112Phys.neckThickness) : (isHeavy ? 1.18 : 1.0);

    return {
      countryCode: cc || "XX",
      skin, skinIdx, hairCol: resolvedHairCol, hairStyle: resolvedHairStyle, beard: resolvedBeardStyle, browStyle: resolvedBrowStyle,
      faceShape: resolvedFaceShape, eyeStyle: resolvedEyeStyle, noseStyle: resolvedNoseStyle,
      scarType: resolvedScar, tattooType: resolvedTattooType, accessory: resolvedAccessory,
      shortsStyle: resolvedShortsStyle, cauliflowerEar: resolvedCauliEar,
      shortsBase, shortsAccent, shortsPattern,
      gloveBase, gloveTape, tattoo, build, seed,
      heightCm: effHeightCm, reachCm: effReachCm, legReachCm: effLegReachCm,
      heightScale: effHeightScale, reachExtraPx: effReachExtraPx, reachScale, legExtraPx: effLegExtraPx,
      torsoRatio, legRatio, armRatio, frameWidth, limbThickness, neckThickness,
      archetype: f.archetype || f.style || "",
      archetypeName: f.archetypeName || ""
    };
  }

  function mapMoveToPoseV96(move, fallbackIdx) {
    const choreo = (typeof window !== "undefined" && window.MMAChoreoEngine) ? window.MMAChoreoEngine : null;
    if (choreo && move && move.id) {
      const meta = choreo.mapMoveToActionMeta(move.id);
      return { actionType: meta.actionType, zone: meta.zone, category: meta.category, groundPos: meta.groundPos, subLock: meta.subLock, moveId: meta.moveId };
    }
    if (choreo) {
      const keys = Object.keys(choreo.MOVE_CHOREO_150 || {});
      const pickKey = keys[(Number(fallbackIdx) || 0) % Math.max(1, keys.length)];
      if (pickKey) {
        const meta = choreo.mapMoveToActionMeta(pickKey);
        return { actionType: meta.actionType, zone: meta.zone, category: meta.category, groundPos: meta.groundPos, subLock: meta.subLock, moveId: meta.moveId };
      }
    }
    return { actionType: "JAB", zone: "안면", category: "PUNCH", groundPos: null, subLock: null, moveId: (move && move.id) || "M001_PUNCH_JAB_STD" };
  }
  function getFighterMoveListV96(fighter, movesDb) {
    const db = Array.isArray(movesDb) ? movesDb : (window.MMA_MOVES_150 || []);
    const byId = new Map(db.map(m => [m.id, m]));
    const equipped = [];
    if (fighter && Array.isArray(fighter.moves)) {
      for (const id of fighter.moves) {
        const m = byId.get(id);
        if (m) equipped.push(m);
      }
    }
    if (fighter && Array.isArray(fighter.signatureMoves)) {
      for (const s of fighter.signatureMoves) {
        const id = typeof s === "string" ? s : (s && s.moveId);
        const m = byId.get(id);
        if (m && !equipped.some(x => x.id === m.id)) equipped.push(m);
      }
    }
    return equipped.length ? equipped : db;
  }


  // === v97: 한국어 조사 자동 판별 헬퍼 (받침 유무 기반 이/가, 을/를, 은/는, 으로/로) ===
  function hasBatchimV97(word) {
    const clean = String(word || "")
      .replace(/\([^)]*\)/g, "")
      .replace(/['"`"''\[\]{}!?.…·,~\s]+$/g, "")
      .trim();
    if (!clean) return false;
    const ch = clean.charCodeAt(clean.length - 1);
    if (ch >= 0xAC00 && ch <= 0xD7A3) {
      return ((ch - 0xAC00) % 28) !== 0;
    }
    const last = clean[clean.length - 1];
    // 영문/숫자 간이 받침 판별
    if ("013678".includes(last)) return true;
    return false;
  }
  function josaV97(word, type) {
    const w = String(word || "");
    const b = hasBatchimV97(w);
    if (type === "이/가") return b ? "이" : "가";
    if (type === "을/를") return b ? "을" : "를";
    if (type === "은/는") return b ? "은" : "는";
    if (type === "으로/로") return b ? "으로" : "로";
    return "";
  }
  function escapeHtmlV97(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  const REACT_BY_ZONE_V97 = {
    "안면": [
      "상대 고개가 뒤로 젖혀지며 관중석이 술렁입니다!",
      "안면에 붉은 자국이 올라오며 데미지가 누적됩니다.",
      "시야가 흔들린 듯 가드를 바짝 올려 재정비합니다.",
      "턱을 당긴 채 한 걸음 물러나 호흡을 고릅니다."
    ],
    "턱": [
      "턱 끝에 충격이 실리며 다리가 살짝 휘청입니다!",
      "고개가 크게 돌아가며 관중석에서 탄성이 터져 나옵니다!",
      "즉시 클린치를 노리며 위기를 모면하려 합니다.",
      "코너에서 '턱 붙여! 손 올려!'라는 다급한 지시가 들립니다."
    ],
    "바디": [
      "복부에 묵직한 충격이 꽂히며 호흡이 크게 흔들립니다!",
      "가드가 자연스럽게 내려가며 스텝이 둔해지고 있습니다.",
      "옆구리를 감싸듯 움츠렸다가 빠르게 거리를 벌립니다.",
      "바디 데미지가 쌓이며 페이스가 조금씩 느려집니다."
    ],
    "몸통": [
      "몸통 압박이 거세지며 케이지 벽면으로 밀려납니다.",
      "허리 힘이 빠지지 않도록 버티며 언더훅을 다시 파고듭니다.",
      "거친 숨소리와 함께 균형을 잡기 위해 발을 넓게 디딥니다."
    ],
    "하체": [
      "앞다리 스텝이 반 박자 무거워지며 중심이 흔들립니다!",
      "종아리·허벅지에 충격을 입고 자세를 급히 바꿉니다.",
      "하체에 붉은 멍이 올라오며 디딤발이 조금씩 느려집니다.",
      "코너에서 '다리 체크해! 스텝 밟아!'라는 외침이 울립니다."
    ],
    "다리": [
      "앞다리 스텝이 무거워지며 중심이 흔들립니다!",
      "다리에 묵직한 충격이 쌓이며 자세를 고쳐 잡습니다.",
      "디딤발 움직임이 둔해지며 거리 조절이 흔들립니다."
    ],
    "목": [
      "목 압박이 점점 깊어지며 빠져나올 각도를 필사적으로 찾습니다!",
      "호흡이 거칠어지는 가운데 손목 그립을 뜯어내려 버팁니다.",
      "관중석이 숨을 죽인 채 서브미션 방어를 지켜봅니다!"
    ],
    "팔": [
      "팔 관절에 강한 토크가 걸리며 표정이 일그러집니다!",
      "부상 위험을 피하기 위해 반대 손으로 그립을 필사적으로 방어합니다.",
      "팔을 가슴 쪽으로 끌어당기며 회전 탈출을 시도합니다!"
    ],
    "목/관절": [
      "그립이 단단히 잠기며 탈출 공간이 점점 좁아집니다!",
      "관절 압박을 견디며 버티지만 체력 소모가 극심합니다.",
      "관중석이 숨을 죽이며 결정적인 공방을 지켜봅니다!"
    ],
    "default": [
      "충격이 고스란히 전해지며 스텝이 반 박자 밀립니다.",
      "코너에서 '거리 유지! 손 올려!'라는 다급한 지시가 터져 나옵니다.",
      "호흡이 살짝 흐트러졌지만 침착하게 백스텝으로 위기를 넘깁니다."
    ]
  };
  function pickZoneReactV97(zone, rng) {
    const list = REACT_BY_ZONE_V97[zone] || REACT_BY_ZONE_V97["default"];
    return pickV96(list, rng);
  }


  // ==========================================================================
  // v102: 성향별 스탯 볼륨 · AI 트래쉬토크/리스펙트/코너 교신 · 누적 커리어 통계
  // ==========================================================================
  function resolvePersonalityV102(f) {
    const gacha = (typeof window !== "undefined" && window.MMAGachaEngine) || null;
    if (gacha && typeof gacha.ensureFighterV102Fields === "function") {
      gacha.ensureFighterV102Fields(f);
    }
    const code = (f && f.personality) || "COLD_BLOOD";
    const meta = (gacha && typeof gacha.getPersonalityMeta === "function")
      ? gacha.getPersonalityMeta(code)
      : { code: "COLD_BLOOD", name: "냉혈 승부사", badgeCls: "cold", trashW: 0.2, respectW: 0.28, cornerW: 0.52 };
    return meta;
  }

  function resolveStyleProfileV102(f) {
    const ac = String((f && f.archetypeCode) || "");
    const an = String((f && f.archetypeName) || "");
    const sp = String((f && f.specialtyPocket) || "");
    const st = (f && f.stats) || {};
    const STR = Number(st.STR) || 65, SPD = Number(st.SPD) || 65, CRD = Number(st.CRD) || 65;
    const WR = Number(st.WR) || 65, BJJ = Number(st.BJJ) || 65, POW = Number(st.POW) || 65;
    const label = an || ac || "올라운더";
    const isVolume = /VOLUME_STRIKER|CARDIO_MACHINE/.test(ac) || /볼륨|카디오|압박/.test(label);
    const isBrawler = /BARREL_BRAWLER|COMPACT_BOMBER|EXPLOSIVE_FREAK|WILD_CHAOS/.test(ac) || /브롤러|슬러거|폭발|난타/.test(label);
    const isSniper = /TOWER_SNIPER|SNIPER_SOUTHPAW|COMPACT_KICKER|STONE_KICKBOXER/.test(ac) || /스나이퍼|카운터|아웃/.test(label);
    const isWrestler = /PRIMAL_GRAPPLER|APE_TANK/.test(ac) || /레슬|WRESTL|CLINCH|GROUND/.test(sp + label) || WR >= Math.max(STR, BJJ) + 5;
    const isGrappler = /BJJ|SUB|GRAPPL/.test(sp + label + ac) || BJJ >= Math.max(STR, WR) + 5;

    let styleTag = "올라운더";
    if (isVolume) styleTag = "볼륨 스트라이커";
    else if (isBrawler) styleTag = "파워/브롤러";
    else if (isSniper) styleTag = "아웃/카운터";
    else if (isGrappler && !isWrestler) styleTag = "그래플러/주짓떼로";
    else if (isWrestler) styleTag = "레슬러/컨트롤";

    const pace = (isVolume ? 1.38 : isBrawler ? 1.16 : isSniper ? 0.92 : isWrestler ? 1.05 : isGrappler ? 0.96 : 1.05)
      * (0.86 + Math.min(0.32, Math.max(0, (CRD + SPD - 110) / 140)));
    const tdRate = isWrestler ? 0.34 : isGrappler ? 0.24 : (WR >= 74 ? 0.22 : 0.09);
    const subRate = isGrappler ? 0.19 : isWrestler ? 0.11 : (BJJ >= 74 ? 0.11 : 0.04);
    const kdFactor = isBrawler ? 1.55 : isSniper ? 1.25 : isVolume ? 0.85 : isWrestler ? 0.8 : 1.0 + Math.max(0, (POW - 70) / 60);
    const accBase = isSniper ? 0.72 : isVolume ? 0.61 : isBrawler ? 0.56 : 0.65;
    return { styleTag, isVolume, isBrawler, isSniper, isWrestler, isGrappler, pace, tdRate, subRate, kdFactor, accBase };
  }

  function resolveOwnerCoachLabelV102(sideUserId, gymName) {
    if (!sideUserId || sideUserId === "ai_sparring_npc" || sideUserId === "AI_ROOKIE" || sideUserId === "NPC") {
      return `${gymName || "세컨드"} 코치`;
    }
    const acc = (store && store.accounts && store.accounts[sideUserId]) || null;
    const isMe = store && store.currentUserId && sideUserId === store.currentUserId;
    const nick = (acc && (acc.nickname || acc.displayName || acc.ownerName))
      || (isMe && (store.ownerNickname || (typeof window !== "undefined" && window.BNBC_CURRENT_USER && window.BNBC_CURRENT_USER.nickname)))
      || "";
    if (nick && nick.trim()) return `${nick.trim()} 관장님`;
    const g = (acc && acc.gymName) || gymName || "";
    return g ? `${g} 코치` : "팀 코치";
  }

  function buildAiCommLineV102(tag, actF, tgtF, coachLabel, r, clockTxt, rng, phase) {
    const aName = (actF && actF.name) || "선수";
    const tName = (tgtF && tgtF.name) || "상대";
    const pers = resolvePersonalityV102(actF);
    if (tag === "TRASH") {
      const pool = phase === "OPEN" ? [
        `${aName} 선수가 두 팔을 벌려 보이며 "${tName}, 오늘 진짜 각오했어? 중앙으로 나와!"라고 도발합니다.`,
        `${aName} 선수가 가드를 툭 내린 채 고개를 까딱이며 관중석을 향해 환호를 유도합니다.`,
        `${aName} 선수가 ${tName} 선수의 눈을 똑바로 응시하며 시니컬한 미소로 신경전을 겁니다.`
      ] : [
        `${aName} 선수가 펀치를 흘려낸 뒤 턱을 내밀며 "그게 다야? 더 쳐봐!"라는 제스처를 보냅니다!`,
        `${aName} 선수가 가드를 내리고 노가드 스텝으로 상대를 자극하며 관중석을 뜨겁게 달굽니다!`,
        `${aName} 선수가 클린치 직후 귀에 대고 한마디 속삭이며 강도 높은 심리전을 이어갑니다.`,
        `${aName} 선수가 백스텝을 밟으면서도 양손으로 관중에게 소리를 지르라는 쇼맨십을 펼칩니다!`
      ];
      return {
        label: "트래쉬토크",
        text: `[${r}R ${clockTxt}] [트래쉬토크 · ${pers.name}] ${pickV96(pool, rng)}`
      };
    }
    if (tag === "RESPECT") {
      const pool = phase === "OPEN" ? [
        `라운드 시작과 동시에 ${aName} 선수와 ${tName} 선수가 중앙에서 진심 어린 글러브 터치를 나눕니다.`,
        `${aName} 선수가 가볍게 고개를 숙여 인사를 건네며 깔끔한 스포츠맨십으로 포문을 엽니다.`
      ] : phase === "END" ? [
        `경기 종료 벨이 울리자 ${aName} 선수가 먼저 다가와 ${tName} 선수를 힘껏 안아주며 명승부에 대한 존중을 표합니다.`,
        `${aName} 선수가 양손을 모아 상대 코너와 ${tName} 선수에게 깊은 인사를 건넵니다.`
      ] : [
        `치열한 타격 교환 직후 ${aName} 선수가 고개를 끄덕이며 ${tName} 선수의 날카로운 콤비네이션을 인정합니다.`,
        `두 선수가 서로의 글러브를 가볍게 맞대며 팽팽한 긴장감 속에서도 훈훈한 리스펙트를 보여줍니다.`,
        `${aName} 선수가 상대의 훌륭한 디펜스에 엄지를 슬쩍 들어 보이며 페어플레이 정신을 빛냅니다.`
      ];
      return {
        label: "리스펙트",
        text: `[${r}R ${clockTxt}] [리스펙트 · ${pers.name}] ${pickV96(pool, rng)}`
      };
    }
    // CORNER (owner/coach mention)
    const pObj = koParticleV119(coachLabel, "을", "를");
    const pAnd = koParticleV119(coachLabel, "과", "와");
    const pSubj = koParticleV119(coachLabel, "이", "가");
    const pool = phase === "END" ? [
      `${aName} 선수가 승리 직후 철창 너머 ${coachLabel}${pObj} 향해 달려가 포효하며 감사를 전합니다!`,
      `${aName} 선수가 마이크를 가리키며 ${coachLabel}의 작전대로 준비한 결과가 그대로 나왔다고 기뻐합니다.`
    ] : [
      `${aName} 선수가 케이지 쪽 ${coachLabel}${pAnd} 눈을 맞춘 뒤 지시받은 페인트-사이드스텝 플랜을 정확히 실행합니다!`,
      `코너의 ${coachLabel}${pSubj} "거리 유지! 지금 템포 완벽해!"라고 외치자 ${aName} 선수가 짧게 고개를 끄덕입니다.`,
      `${aName} 선수가 라운드 중반 ${coachLabel}${pSubj} 강조한 앞손 잽 셋업을 꺼내 들며 흐름을 단숨에 가져옵니다!`,
      `위기 순간 ${coachLabel}의 "턱 당기고 숨 고르라"는 콜에 ${aName} 선수가 침착하게 클린치로 호흡을 정리합니다.`
    ];
    return {
      label: "코너 교신",
      text: `[${r}R ${clockTxt}] [코너 교신 · ${coachLabel}] ${pickV96(pool, rng)}`
    };
  }

  function findRosterFighterByIdV102(userId, fighterId) {
    if (!fighterId || !store) return null;
    if (userId && store.accounts && store.accounts[userId]) {
      const acc = store.accounts[userId];
      for (const arr of [acc.roster && acc.roster.LIGHT, acc.roster && acc.roster.HEAVY, acc.bench, acc.pendingTray]) {
        if (Array.isArray(arr)) {
          const hit = arr.find(x => x && x.id === fighterId);
          if (hit) return hit;
        }
      }
    }
    return findMyFighter(fighterId);
  }

  // v177: BB LIVE 및 BB 스파링만 통합 랭킹/전적/H2H/개인 누적 통계 반영 (평소 스파링 AI 완전 제외)
  function isRankedOfficialMatchV177(match) {
    if (!match) return false;
    if (match.isAiSparring === true) return false;
    if (match.mode === "casual_sparring" || match.sparType === "casual_ai") return false;
    return Boolean(match.isOfficial || match.sparType === "official_pvp" || match.mode === "sparring" || match.mode === "numbered_title" || match.mode === "fight_night");
  }
  function renderGrowthBadgesHtmlV180(fighter, oppFighter, currentWeekNumber) {
    const gr = (typeof window !== "undefined") ? window.MMAGrowthV179 : null;
    if (!gr || !fighter) return "";
    const chips = [];
    const topC = oppFighter ? gr.getStyleCounterBonus(fighter, oppFighter) : gr.getTopStyleMasteryBadge(fighter);
    if (topC && topC.badgeText) chips.push(`<span class="mma-gbadge-v180 counter">${esc(topC.badgeText)}</span>`);
    if (oppFighter) {
      const rev = gr.getRevengeBuff(fighter, oppFighter.id || oppFighter.name);
      if (rev && rev.active && rev.badgeText) chips.push(`<span class="mma-gbadge-v180 revenge">${esc(rev.badgeText)}</span>`);
    }
    const wv = gr.getFormWaveStatus(fighter, currentWeekNumber || 1);
    if (wv && wv.peakForm) chips.push(`<span class="mma-gbadge-v180 peak">피크 폼</span>`);
    if (wv && wv.reboundActive) chips.push(`<span class="mma-gbadge-v180 rebound">반등 투지 (+25%)</span>`);
    const syn = gr.getUnlockedSynergyCombos(fighter);
    if (syn && syn.unlocked && syn.unlocked.length) {
      chips.push(`<span class="mma-gbadge-v180 synergy">${esc(syn.unlocked[0].name)}</span>`);
    }
    return chips.length ? `<div class="mma-gbadges-v180">${chips.join("")}</div>` : "";
  }
  function renderUpsetPenaltyBadgeV180(match) {
    const txt = match && match.result && match.result.upsetPenaltyText;
    if (!txt) return "";
    return `<div class="mma-upset-badge-v180">${esc(txt)}</div>`;
  }
  if (typeof window !== "undefined") {
    window.isRankedOfficialMatchV177 = isRankedOfficialMatchV177;
    window.renderGrowthBadgesHtmlV180 = renderGrowthBadgesHtmlV180;
    window.renderUpsetPenaltyBadgeV180 = renderUpsetPenaltyBadgeV180;
  }

  function recordCareerStatsFromTimelineV102(match, timeline) {
    if (!match || !match.result || !match.sideA || !match.sideB) return false;
    if (!isRankedOfficialMatchV177(match)) return false;
    const matchId = match.matchId || `M_${match.seed || ""}`;
    if (!matchId) return false;
    const tl = Array.isArray(timeline) && timeline.length ? timeline : buildViewerTimeline(match);
    const lastEv = tl.length ? tl[tl.length - 1] : null;
    const snap = (lastEv && lastEv.statsSnap && lastEv.statsSnap.all)
      ? lastEv.statsSnap
      : { all: { A: {}, B: {} }, comm: { A: { trash: 0, respect: 0, corner: 0 }, B: { trash: 0, respect: 0, corner: 0 } } };

    const gacha = (typeof window !== "undefined" && window.MMAGachaEngine) || null;
    const res = match.result;
    const winner = res.winner === "B" ? "B" : (res.winner === "A" ? "A" : "DRAW");
    const method = String(res.method || "DEC").toUpperCase();
    const isKo = /KO|TKO/.test(method);
    const isSub = /SUB/.test(method);
    const commA = (snap.comm && snap.comm.A) || { trash: 0, respect: 0, corner: 0, ttResist: 0, ttShaken: 0 };
    const commB = (snap.comm && snap.comm.B) || { trash: 0, respect: 0, corner: 0, ttResist: 0, ttShaken: 0 };
    const dateStr = new Date(match.startedAtMs || Date.now()).toISOString().slice(0, 10);

    let updated = false;
    const applySide = (sideKey, sideObj, oppObj, sObj, cObj) => {
      const rawF = sideObj && sideObj.fighter;
      if (!rawF || !rawF.id) return;
      const targetF = findRosterFighterByIdV102(sideObj.userId, rawF.id);
      if (!targetF) return;
      if (gacha && typeof gacha.ensureFighterV102Fields === "function") {
        gacha.ensureFighterV102Fields(targetF);
      } else if (!targetF.careerStats) {
        targetF.careerStats = {
          fights: 0, wins: 0, losses: 0, draws: 0,
          koWins: 0, subWins: 0, decWins: 0,
          sigLanded: 0, sigAtt: 0, totalLanded: 0, totalAtt: 0,
          head: 0, body: 0, leg: 0, tdLanded: 0, tdAtt: 0,
          ctrlSec: 0, subAtt: 0, kd: 0,
          trashCount: 0, respectCount: 0, cornerCount: 0,
          ttResist: 0, ttShaken: 0,
          recent: [], processedMatchIds: []
        };
      }
      const cs = targetF.careerStats;
      if (!Array.isArray(cs.processedMatchIds)) cs.processedMatchIds = [];
      if (cs.processedMatchIds.includes(matchId)) return; // 100% 중복 누적 방지!

      cs.fights += 1;
      const outcome = winner === "DRAW" ? "DRAW" : (winner === sideKey ? "WIN" : "LOSS");
      if (outcome === "WIN") {
        cs.wins += 1;
        if (isKo) cs.koWins += 1;
        else if (isSub) cs.subWins += 1;
        else cs.decWins += 1;
      } else if (outcome === "LOSS") {
        cs.losses += 1;
      } else {
        cs.draws += 1;
      }

      cs.sigLanded += Number(sObj.sigLanded) || 0;
      cs.sigAtt += Number(sObj.sigAtt) || 0;
      cs.totalLanded += Number(sObj.totalLanded) || 0;
      cs.totalAtt += Number(sObj.totalAtt) || 0;
      cs.head += Number(sObj.head) || 0;
      cs.body += Number(sObj.body) || 0;
      cs.leg += Number(sObj.leg) || 0;
      cs.tdLanded += Number(sObj.tdLanded) || 0;
      cs.tdAtt += Number(sObj.tdAtt) || 0;
      cs.ctrlSec += Number(sObj.ctrlSec) || 0;
      cs.subAtt += Number(sObj.subAtt) || 0;
      cs.kd += Number(sObj.kd) || 0;
      cs.trashCount += Number(cObj.trash) || 0;
      cs.respectCount += Number(cObj.respect) || 0;
      cs.cornerCount += Number(cObj.corner) || 0;
      cs.ttResist = (Number(cs.ttResist) || 0) + (Number(cObj.ttResist) || 0);
      cs.ttShaken = (Number(cs.ttShaken) || 0) + (Number(cObj.ttShaken) || 0);

      if (!Array.isArray(cs.recent)) cs.recent = [];
      cs.recent.unshift({
        matchId,
        date: dateStr,
        oppName: (oppObj && oppObj.fighter && oppObj.fighter.name) || "상대",
        mode: match.isAiSparring ? "스파링" : (match.isTitle ? "타이틀" : "BB LIVE"),
        outcome,
        method,
        sig: `${sObj.sigLanded || 0}/${sObj.sigAtt || 0}`,
        td: `${sObj.tdLanded || 0}/${sObj.tdAtt || 0}`,
        ctrlSec: Number(sObj.ctrlSec) || 0,
        kd: Number(sObj.kd) || 0
      });
      if (cs.recent.length > 8) cs.recent.length = 8;

      cs.processedMatchIds.push(matchId);
      if (cs.processedMatchIds.length > 200) cs.processedMatchIds.splice(0, cs.processedMatchIds.length - 200);
      updated = true;
    };

    applySide("A", match.sideA, match.sideB, snap.all.A, commA);
    applySide("B", match.sideB, match.sideA, snap.all.B, commB);
    if (updated) persist();
    return updated;
  }

  function formatCtrlMmSsV102(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function buildRichTimelineV96(match, movesDb) {
    const fA = (match && match.sideA && match.sideA.fighter) || { id: "A", name: "블루 코너", flag: "🇰🇷", stats: { STR: 70, SPD: 70, CRD: 70, WR: 65, BJJ: 65 } };
    const fB = (match && match.sideB && match.sideB.fighter) || { id: "B", name: "레드 코너", flag: "🇺🇸", stats: { STR: 70, SPD: 70, CRD: 70, WR: 65, BJJ: 65 } };
    const res = (match && match.result) || {};
    const winner = res.winner === "B" ? "B" : (res.winner === "A" ? "A" : "DRAW");
    const method = String(res.method || "DEC").toUpperCase();
    const isFinish = method.includes("KO") || method.includes("TKO") || method.includes("SUB");
    const totalRounds = Number(match && match.totalRounds) || 3;
    const finishRound = isFinish ? Math.max(1, Math.min(totalRounds, Number(res.finishRound) || totalRounds)) : totalRounds;
    const finishMoveName = res.finishMove || (method.includes("SUB") ? "리어 네이키드 초크" : "오른손 훅");
    const scoreStr = res.score || (winner === "DRAW" ? "29-29 / 28-28 / 28-29" : "30-27 / 29-28 / 29-28");

    const seed = hashStrV96(`${fA.id}|${fB.id}|${fA.name}|${fB.name}|${winner}|${method}|${finishRound}`);
    const rng = makeRngV96(seed);

    const movesA = getFighterMoveListV96(fA, movesDb);
    const movesB = getFighterMoveListV96(fB, movesDb);
    const sigIdsA = new Set(((fA.signatureMoves || []).map(s => typeof s === "string" ? s : s && s.moveId)).filter(Boolean));
    const sigIdsB = new Set(((fB.signatureMoves || []).map(s => typeof s === "string" ? s : s && s.moveId)).filter(Boolean));

    const nameA = `${fA.flag ? fA.flag + " " : ""}${fA.name}`;
    const nameB = `${fB.flag ? fB.flag + " " : ""}${fB.name}`;

    const events = [];
    let hpA = 100, hpB = 100, stA = 100, stB = 100;
    const emptySideV99 = () => ({
      sigLanded: 0, sigAtt: 0,
      totalLanded: 0, totalAtt: 0,
      head: 0, body: 0, leg: 0,
      tdLanded: 0, tdAtt: 0,
      ctrlSec: 0, subAtt: 0, kd: 0
    });
    const classifyZoneV99 = (zStr) => {
      const s = String(zStr || "");
      if (/(다리|하체|카프|레그|허벅지|종아리|무릎|정강이|발목|leg|calf|thigh)/i.test(s)) return "leg";
      if (/(바디|몸통|복부|갈비|리버|옆구리|명치|가슴|body|liver)/i.test(s)) return "body";
      return "head";
    };
    const roundBuckets = {};
    for (let rr = 1; rr <= totalRounds; rr++) {
      roundBuckets[rr] = { A: emptySideV99(), B: emptySideV99(), elapsedSec: 0, started: false };
    }
    const cloneSide = (o) => ({ ...o });
    const addSide = (dst, src) => {
      dst.sigLanded += src.sigLanded; dst.sigAtt += src.sigAtt;
      dst.totalLanded += src.totalLanded; dst.totalAtt += src.totalAtt;
      dst.head += src.head; dst.body += src.body; dst.leg += src.leg;
      dst.tdLanded += src.tdLanded; dst.tdAtt += src.tdAtt;
      dst.ctrlSec += src.ctrlSec; dst.subAtt += src.subAtt; dst.kd += src.kd;
    };
    const commBuckets = {
      A: { trash: 0, respect: 0, corner: 0, ttResist: 0, ttShaken: 0 },
      B: { trash: 0, respect: 0, corner: 0, ttResist: 0, ttShaken: 0 }
    };
    const mentalBuffTicks = { A: 0, B: 0 };
    const mentalShakenTicks = { A: 0, B: 0 };
    const snapStats = () => {
      const allA = emptySideV99(), allB = emptySideV99();
      const byRound = {};
      for (let rr = 1; rr <= totalRounds; rr++) {
        const rb = roundBuckets[rr];
        addSide(allA, rb.A);
        addSide(allB, rb.B);
        byRound[rr] = {
          A: cloneSide(rb.A),
          B: cloneSide(rb.B),
          elapsedSec: rb.elapsedSec,
          started: rb.started
        };
      }
      return {
        sigA: allA.sigLanded, sigB: allB.sigLanded,
        tdA: allA.tdLanded, tdB: allB.tdLanded,
        tdAttA: allA.tdAtt, tdAttB: allB.tdAtt,
        ctrlSecA: allA.ctrlSec, ctrlSecB: allB.ctrlSec,
        kdA: allA.kd, kdB: allB.kd,
        comm: { A: { ...commBuckets.A }, B: { ...commBuckets.B } },
        all: { A: allA, B: allB },
        byRound,
        totalRounds
      };
    };
    const profA = resolveStyleProfileV102(fA);
    const profB = resolveStyleProfileV102(fB);
    const persA = resolvePersonalityV102(fA);
    const persB = resolvePersonalityV102(fB);
    const coachA = resolveOwnerCoachLabelV102(match && match.sideA && match.sideA.userId, (match && match.sideA && match.sideA.gymName) || "블루 코너");
    const coachB = resolveOwnerCoachLabelV102(match && match.sideB && match.sideB.userId, (match && match.sideB && match.sideB.gymName) || "레드 코너");
    const groundPositions = ["ground", "guard", "half_guard", "mount", "back"];
    const cageZones = ["left", "right", "top"];

    // 1. 경기 시작 전 분위기 세팅 (2개)
    const gymA = (match && match.sideA && match.sideA.gymName) || "블루 코너";
    const gymB = (match && match.sideB && match.sideB.gymName) || "레드 코너";
    events.push({
      tSec: 0, round: 1, clockSec: 0, actor: "A", target: "B",
      actionType: "STEP", moveName: "오프닝 스텝", zone: "중앙", damage: 0, staminaCost: 0,
      hpA, hpB, stA, stB, position: "standing", cageZone: "center", isCritical: false, statsSnap: snapStats(), pos: "경기 시작 전", callout: "", kind: "round",
      text: `=== [${match && match.isAiSparring ? "스파링" : "공식전"}] ${nameA} (${gymA}) vs ${nameB} (${gymB}) ===\n옥타곤 조명이 내려오고 양 선수가 중앙에서 글러브를 맞댑니다. 심판의 '파이트!' 사인과 함께 ${totalRounds}라운드 승부가 막을 올립니다.`
    });

    const avgPaceV102 = (profA.pace + profB.pace) * 0.5;
    const baseExV102 = isFinish
      ? (finishRound === 1 ? 30 : (finishRound === 2 ? 26 : 24))
      : 24;
    const roundExchanges = Math.max(18, Math.min(40, Math.round(baseExV102 * avgPaceV102 + (rng() * 8 - 3))));

    let clockCursor = 0;
    const roundSec = getActiveRoundSecV105(match);
    const totalDuration = totalRounds * roundSec; // 공식 5분×3R=900초, 평소 스파링 3분×3R=540초
    const activeRounds = isFinish ? finishRound : totalRounds;

    const feintLines = [
      "어깨 페인트로 상단 가드를 끌어올린 뒤 빈틈을 노립니다.",
      "스텝을 좌우로 밟으며 옥타곤 중앙 지배력을 다투고 있습니다.",
      "사우스포·오소독스 간격을 재며 상대의 카운터 타이밍을 탐색합니다.",
      "가드를 바짝 올린 채 거친 호흡을 고르며 반격 각을 봅니다.",
      "케이지 압박을 서서히 높이며 상대의 퇴로를 좁혀갑니다."
    ];
    const hitAdjs = ["날카롭게", "묵직하게", "정확히", "폭발적으로", "기습적으로", "전광석화처럼"];
    const reactLines = [
      "상대 고개가 뒤로 젖혀지며 관중석이 술렁입니다!",
      "가드 위로 충격이 고스란히 전해지며 스텝이 반 박자 밀립니다.",
      "코너에서 '거리 유지! 손 올려!'라는 다급한 지시가 터져 나옵니다.",
      "호흡이 살짝 흐트러졌지만 침착하게 백스텝으로 위기를 넘깁니다.",
      "안면에 붉은 자국이 올라오며 데미지가 조금씩 누적되고 있습니다."
    ];
    const dodgeLines = [
      "하지만 한 끗 차이 슬립으로 피해내며 오히려 카운터 각을 엽니다!",
      "철벽 하이 가드로 충격을 흘려내고 빠르게 거리를 벌립니다.",
      "상체를 유연하게 빼내며 헛스윙을 유도합니다! 관중 탄성!",
      "체크 스텝으로 반격 타이밍을 끊어버리는 노련한 디펜스입니다."
    ];
    const cornerTips = [
      "\"앞손 잽 비중 높이고, 들어올 때 카프킥으로 리듬 끊어!\"",
      "\"호흡 크게 세 번 쉬고, 지금 템포가 좋다. 케이지 중앙 놓치지 마!\"",
      "\"오른손 가드 내려온다! 턱 붙이고 원투 이후에 반드시 사이드 스텝!\"",
      "\"상대 다리가 무거워졌어. 이번 라운드에 압박 걸고 테이크다운 섞어보자!\""
    ];

    for (let r = 1; r <= activeRounds; r++) {
      const rStartSec = (r - 1) * roundSec;
      const rEndSec = r === activeRounds && isFinish ? Math.min(r * roundSec - 10, (r - 1) * roundSec + Math.max(60, roundSec - 30)) : (r * roundSec);

      let prevRClock = 0;
      if (roundBuckets[r]) roundBuckets[r].started = true;
      if (r > 1) {
        // 코너 휴식 멘트 (중간 분석 + 전술 지시)
        const leadStr = hpA > hpB + 4
          ? `${fA.name} 쪽이 유효타와 옥타곤 컨트롤에서 근소하게 앞선 흐름입니다.`
          : (hpB > hpA + 4
            ? `${fB.name} 쪽이 묵직한 타격과 압박으로 점수를 챙긴 분위기입니다.`
            : "양 선수 모두 양보 없는 공방으로 채점표가 매우 팽팽합니다.");
        events.push({
          tSec: rStartSec, round: r, clockSec: 0, actor: "A", target: "B",
          actionType: "IDLE", moveName: "코너 휴식", zone: "코너", damage: 0, staminaCost: 0,
          hpA, hpB, stA: Math.min(100, stA + 10), stB: Math.min(100, stB + 10),
          position: "standing", cageZone: "center", isCritical: false, statsSnap: snapStats(), pos: `${r}R 시작`, callout: `ROUND ${r}`, kind: "round",
          text: `=== [${r}R 시작] ===\n코너 휴식 시간: ${leadStr} 세컨드 지시: ${pickV96(cornerTips, rng)}`
        });
        stA = Math.min(100, stA + 10);
        stB = Math.min(100, stB + 10);
      } else {
        events.push({
          tSec: 6, round: 1, clockSec: 6, actor: "A", target: "B",
          actionType: "STEP", moveName: "거리 탐색", zone: "중앙", damage: 0, staminaCost: 1,
          hpA, hpB, stA, stB, position: "standing", cageZone: "center", isCritical: false, statsSnap: (() => { roundBuckets[1].elapsedSec = 6; return snapStats(); })(), pos: "스탠딩 거리전", callout: "ROUND 1", kind: "round",
          text: `=== [1R 시작] ===\n[00:06] 해설위원: 초반 탐색전입니다. ${nameA} 선수는 높은 가드로 중앙을 선점하려 하고, ${nameB} 선수는 가벼운 바운스로 측면 각도를 계속 바꿉니다.`
        });
      }

      const nEx = r === activeRounds && isFinish ? roundExchanges - 2 : roundExchanges;
      for (let i = 0; i < nEx; i++) {
        const frac = (i + 1) / (nEx + 1);
        const rClock = Math.round(12 + frac * ((rEndSec - rStartSec) - 24));
        const tSec = Math.min(totalDuration - 20, rStartSec + rClock);
        const clockTxt = `${String(Math.floor(rClock / 60)).padStart(2, "0")}:${String(rClock % 60).padStart(2, "0")}`;

        // 승자 우세 가중치 (피니시 직전일수록 승자 비중↑)
        let actorProbA = 0.5;
        if (winner === "A") actorProbA = isFinish && r === activeRounds ? 0.68 : 0.58;
        else if (winner === "B") actorProbA = isFinish && r === activeRounds ? 0.32 : 0.42;
        const actor = rng() < actorProbA ? "A" : "B";
        const target = actor === "A" ? "B" : "A";
        const actF = actor === "A" ? fA : fB;
        const tgtF = actor === "A" ? fB : fA;
        const actName = actor === "A" ? nameA : nameB;
        const tgtName = actor === "A" ? nameB : nameA;
        const pool = actor === "A" ? movesA : movesB;
        const sigSet = actor === "A" ? sigIdsA : sigIdsB;

        const actProf = actor === "A" ? profA : profB;
        const actPers = actor === "A" ? persA : persB;
        const actCoach = actor === "A" ? coachA : coachB;
        // 스타일 가중 기술 선택 (레슬러는 TD/클린치, 그래플러는 서브미션, 스트라이커는 타격 비중↑)
        let mv = pickV96(pool, rng);
        if (pool.length > 3) {
          const rStyle = rng();
          const wantCat = rStyle < actProf.subRate ? "SUBMISSION" : (rStyle < actProf.subRate + actProf.tdRate ? "CLINCH_TD" : null);
          if (wantCat) {
            const subPool = pool.filter(m => m && (m.category === wantCat || (wantCat === "CLINCH_TD" && /테이크다운|태클|클린치|더블렉|싱글렉/.test(m.name || ""))));
            if (subPool.length) mv = pickV96(subPool, rng);
          }
        }
        const mapped = mapMoveToPoseV96(mv, i);
        const isSig = mv && sigSet.has(mv.id);
        const moveName = (mv && mv.name) ? mv.name : "원투 콤비네이션";
        let mentalAccMod = 0;
        let mentalDmgMod = 0;
        if (mentalBuffTicks[actor] > 0) { mentalAccMod -= 0.04; mentalDmgMod += 1; mentalBuffTicks[actor] -= 1; }
        if (mentalShakenTicks[actor] > 0) { mentalAccMod += 0.04; mentalShakenTicks[actor] -= 1; }
        if (mentalShakenTicks[target] > 0) { mentalAccMod -= 0.03; }
        const dodgeProb = Math.max(0.16, Math.min(0.48, 1 - actProf.accBase + mentalAccMod + (rng() * 0.08 - 0.04)));
        const isDodged = rng() < dodgeProb;
        const dmg = isDodged ? 0 : Math.max(1, Math.min(9, Math.round((isSig ? 5.5 : 3.2) + mentalDmgMod + rng() * 3.5)));
        const stCost = Math.round(1.5 + rng() * 2.5);

        if (actor === "A") {
          hpB = Math.max(isFinish && r === activeRounds ? 14 : 26, hpB - dmg);
          stA = Math.max(18, stA - stCost);
        } else {
          hpA = Math.max(isFinish && r === activeRounds ? 14 : 26, hpA - dmg);
          stB = Math.max(18, stB - stCost);
        }

        let actionType = mapped.actionType;
        let lineText = "";
        let kind = "hit";
        if (isDodged) {
          actionType = rng() < 0.5 ? "GUARD" : "DODGE";
          lineText = `[${r}R ${clockTxt}] ${actName} 선수의 '${moveName}' 시도! ${pickV96(dodgeLines, rng)}`;
          kind = "hit";
        } else if (mapped.actionType === "SUB") {
          lineText = `[${r}R ${clockTxt}] ★ ${actName} 선수가 ${tgtName} 선수의 ${mapped.zone} 부위를 노려 '${moveName}' 그립을 깊숙이 잠급니다! ${pickZoneReactV97(mapped.zone, rng)}`;
          kind = "sub";
        } else if (mapped.actionType === "TAKEDOWN") {
          lineText = `[${r}R ${clockTxt}] ${actName} 선수가 타이밍을 포착해 '${moveName}' 테이크다운으로 ${pickV96(hitAdjs, rng)} 파고듭니다! 케이지 벽면으로 밀고 들어가며 하체를 공략합니다.`;
          kind = "hit";
        } else if (mapped.actionType === "GNP") {
          lineText = `[${r}R ${clockTxt}] 그라운드 탑 포지션! ${actName} 선수가 압박을 유지하며 '${moveName}' 파운딩을 쏟아붓습니다! ${pickZoneReactV97("안면", rng)}`;
          kind = "hit";
        } else if (mapped.actionType === "CLINCH") {
          lineText = `[${r}R ${clockTxt}] 케이지 클린치 공방! ${actName} 선수가 언더훅 싸움에서 우위를 점하며 '${moveName}'${josaV97(moveName, "을/를")} 꽂아 넣습니다. ${pickV96(feintLines, rng)}`;
          kind = "hit";
        } else {
          const sigPrefix = isSig ? "★ 시그니처 발동! " : "";
          lineText = `[${r}R ${clockTxt}] ${sigPrefix}${actName} 선수, '${moveName}'${josaV97(moveName, "이/가")} ${tgtName} 선수의 ${mapped.zone}에 ${pickV96(hitAdjs, rng)} 적중합니다! ${pickZoneReactV97(mapped.zone, rng)}`;
          kind = isSig ? "sig" : "hit";
        }

        // v99: Strict per-round UFC-grade event accounting (zero spoiler, clamped CTRL)
        let position = "standing";
        let cageZone = "center";
        let isCritical = false;
        const rb = roundBuckets[r];
        const sideSt = actor === "A" ? rb.A : rb.B;
        const deltaClock = Math.max(0, rClock - prevRClock);
        const remainingCtrlBudget = Math.max(0, rClock - (rb.A.ctrlSec + rb.B.ctrlSec));
        const addClampedCtrl = (want) => {
          const add = Math.max(0, Math.min(want, deltaClock, remainingCtrlBudget));
          sideSt.ctrlSec += add;
        };
        rb.elapsedSec = Math.max(rb.elapsedSec, rClock);
        prevRClock = rClock;

        const zKey = classifyZoneV99(mapped.zone);
        const burst = actProf.isVolume && rng() < 0.52 ? 2 : 1;
        if (!isDodged) {
          if (actionType === "SUB") {
            position = "submission";
            cageZone = "center";
            sideSt.subAtt += 1;
            addClampedCtrl(16);
          } else if (actionType === "GNP") {
            position = pickV96(["gnp", "mount", "half_guard", "guard", "back"], rng);
            cageZone = "center";
            const gnpLand = 1 + (rng() < 0.65 ? 1 : 0);
            const gnpExtra = 1 + (rng() < 0.5 ? 1 : 0);
            sideSt.totalAtt += gnpLand + gnpExtra; sideSt.totalLanded += gnpLand + gnpExtra;
            sideSt.sigAtt += gnpLand; sideSt.sigLanded += gnpLand;
            sideSt[zKey] += gnpLand;
            addClampedCtrl(15);
          } else if (actionType === "TAKEDOWN") {
            position = rng() < 0.62 ? "ground" : "wall_wrestle";
            cageZone = position === "wall_wrestle" ? pickV96(cageZones, rng) : "center";
            sideSt.tdAtt += 1; sideSt.tdLanded += 1;
            addClampedCtrl(actProf.isWrestler ? 20 : 13);
          } else if (actionType === "CLINCH") {
            position = rng() < 0.65 ? "clinch_cage" : "cage";
            cageZone = pickV96(cageZones, rng);
            const clTotal = 1 + (rng() < 0.7 ? 1 : 0);
            sideSt.totalAtt += clTotal; sideSt.totalLanded += clTotal;
            if (dmg >= 4) {
              sideSt.sigAtt += 1; sideSt.sigLanded += 1;
              sideSt[zKey] += 1;
            }
            addClampedCtrl(actProf.isWrestler ? 14 : 10);
          } else {
            if (rng() < 0.22) {
              position = "cage";
              cageZone = pickV96(cageZones, rng);
            }
            const extraNonSig = rng() < (actProf.isVolume ? 0.55 : 0.30) ? 1 : 0;
            const missInBurst = rng() < 0.45 ? 1 : 0;
            sideSt.totalAtt += burst + extraNonSig + missInBurst;
            sideSt.totalLanded += burst + extraNonSig;
            sideSt.sigAtt += burst + missInBurst;
            sideSt.sigLanded += burst;
            sideSt[zKey] += burst;
            isCritical = dmg >= 7 || (isSig && dmg >= 6);
            if (isCritical && rng() < (0.34 * actProf.kdFactor)) {
              sideSt.kd += 1;
            }
          }
        } else {
          if (mapped.actionType === "TAKEDOWN") {
            sideSt.tdAtt += 1;
          } else if (mapped.actionType === "SUB") {
            sideSt.subAtt += 1;
          } else {
            sideSt.totalAtt += burst;
            if (mapped.actionType !== "CLINCH") sideSt.sigAtt += burst;
          }
        }
        const finalCallout = isDodged
          ? (actionType === "GUARD" ? "GUARD!" : "SLIP!")
          : (isCritical ? (dmg >= 8 ? "CRITICAL!" : "STUNNED!") : (isSig ? "SIGNATURE!" : mapped.callout));

        events.push({
          tSec, round: r, clockSec: rClock, actor, target,
          actionType: isCritical ? (dmg >= 8 ? "CRITICAL" : "ROCKED") : actionType,
          moveName, zone: mapped.zone, damage: dmg, staminaCost: stCost,
          hpA, hpB, stA, stB,
          position, cageZone, isCritical,
          statsSnap: snapStats(),
          pos: isDodged ? "방어 · 회피" : (position === "clinch_cage" || position === "wall_wrestle" || position === "cage" ? `케이지 (${cageZone === "left" ? "좌측" : cageZone === "right" ? "우측" : "상단"} 벽면)` : mapped.pos),
          callout: finalCallout,
          kind: isCritical ? "finish" : kind,
          text: isCritical ? `${lineText} (결정적 충격!!)` : lineText
        });

        // v102: 성향 기반 AI 중계 (트래쉬토크 / 리스펙트 / 코너 교신 · 자연스러운 빈도)
        const commChance = (i === 0 && r === 1) ? 0.55 : (isCritical ? 0.35 : 0.14);
        if (rng() < commChance) {
          const wSum = actPers.trashW + actPers.respectW + actPers.cornerW;
          const roll = rng() * wSum;
          let cTag = "CORNER";
          if (i === 0 && r === 1 && actPers.code === "RESPECTFUL") cTag = "RESPECT";
          else if (roll < actPers.trashW) cTag = "TRASH";
          else if (roll < actPers.trashW + actPers.respectW) cTag = "RESPECT";
          else cTag = "CORNER";
          const cPhase = (i === 0 && r === 1) ? "OPEN" : "MID";
          const built = buildAiCommLineV102(cTag, actF, tgtF, actCoach, r, clockTxt, rng, cPhase);
          let commText = built.text;
          if (cTag === "TRASH") {
            commBuckets[actor].trash += 1;
            const tgtMentalVal = Number(
              (tgtF && tgtF.mental) ??
              (tgtF && tgtF.extStats && tgtF.extStats.MENTAL) ??
              58
            );
            if (tgtMentalVal >= 74) {
              commBuckets[target].ttResist += 1;
              mentalBuffTicks[target] = 2;
              commText += `\n→ ${tgtName}: 전혀 흔들리지 않는 강철 멘탈! 오히려 냉정한 카운터 타이밍을 잡습니다. (멘탈 ${Math.round(tgtMentalVal)})`;
            } else if (tgtMentalVal < 50) {
              commBuckets[target].ttShaken += 1;
              mentalShakenTicks[target] = 2;
              commText += `\n→ ${tgtName}: 심리전에 말려 흥분한 모습! 잠시 가드와 호흡이 흔들립니다. (멘탈 ${Math.round(tgtMentalVal)})`;
            } else {
              commText += `\n→ ${tgtName}: 잠시 의식했지만 곧 평소 페이스로 돌아옵니다. (멘탈 ${Math.round(tgtMentalVal)})`;
            }
          } else if (cTag === "RESPECT") commBuckets[actor].respect += 1;
          else commBuckets[actor].corner += 1;
          const cT = Math.min(totalDuration - 16, tSec + 1);
          events.push({
            tSec: cT, round: r, clockSec: Math.min(roundSec - 1, rClock + 1),
            actor, target,
            actionType: cTag === "TRASH" ? "TAUNT" : (cTag === "RESPECT" ? "RESPECT" : "CORNER"),
            moveName: built.label, zone: "중앙", damage: 0, staminaCost: 0,
            hpA, hpB, stA, stB, position: "standing", cageZone: "center", isCritical: false,
            statsSnap: snapStats(),
            pos: built.label, callout: "",
            tag: cTag,
            kind: cTag === "TRASH" ? "trash" : (cTag === "RESPECT" ? "respect" : "corner"),
            text: commText
          });
        }
      }
    }

    // 마지막 라운드 피니시 / 판정 시퀀스 (스포일러 없는 재생을 위해 마지막 tSec에만 최종 결과!)
    if (isFinish) {
      const winActor = winner === "B" ? "B" : "A";
      const loseTarget = winActor === "A" ? "B" : "A";
      const winName = winActor === "A" ? nameA : nameB;
      const loseName = winActor === "A" ? nameB : nameA;
      const finPad = Math.min(24, Math.floor(roundSec * 0.12));
      const activeEndSec = activeRounds * roundSec;
      const finishBaseT = Math.max(15, activeEndSec - finPad);
      const finClock = Math.max(20, Math.min(roundSec - 15, finishBaseT - (activeRounds - 1) * roundSec));
      const finClockTxt = `${String(Math.floor(finClock / 60)).padStart(2, "0")}:${String(finClock % 60).padStart(2, "0")}`;

      if (winActor === "A") hpB = 0; else hpA = 0;

      const isSub = method.includes("SUB");
      events.push({
        tSec: finishBaseT, round: activeRounds, clockSec: finClock,
        actor: winActor, target: loseTarget,
        actionType: isSub ? "SUB" : "HOOK",
        moveName: finishMoveName, zone: isSub ? "목/관절" : "턱",
        damage: 25, staminaCost: 8, hpA, hpB, stA, stB,
        position: isSub ? "submission" : "standing",
        cageZone: "center",
        isCritical: true,
        statsSnap: (() => {
          const rb = roundBuckets[activeRounds];
          const ws = winActor === "A" ? rb.A : rb.B;
          rb.started = true;
          rb.elapsedSec = Math.max(rb.elapsedSec, finClock);
          if (isSub) {
            ws.subAtt += 1;
            const rem = Math.max(0, finClock - (rb.A.ctrlSec + rb.B.ctrlSec));
            ws.ctrlSec += Math.min(6, rem);
          } else {
            ws.totalAtt += 1; ws.totalLanded += 1;
            ws.sigAtt += 1; ws.sigLanded += 1;
            ws.head += 1; ws.kd += 1;
          }
          return snapStats();
        })(),
        pos: isSub ? "서브미션 결정타!" : "결정적 피니시!",
        callout: isSub ? "TAP OUT!" : "KNOCKDOWN!",
        kind: "finish",
        text: isSub
          ? `[${activeRounds}R ${finClockTxt}] 결정적 순간! ${winName} 선수가 '${finishMoveName}'${josaV97(finishMoveName, "을/를")} 완벽하게 잠갔습니다! ${loseName} 선수가 빠져나오려 몸부림치지만 각도가 너무 깊습니다... 결국 탭아웃!! 심판이 다급히 경기를 중단시킵니다!`
          : `[${activeRounds}R ${finClockTxt}] 결정적 순간! ${winName} 선수의 회심의 '${finishMoveName}'${josaV97(finishMoveName, "이/가")} ${loseName} 선수의 턱 끝에 정통으로 꽂힙니다!! 다리가 풀리며 매트로 무너지는 순간, 심판이 몸을 던져 경기를 중단시킵니다!`
      });

      const winF_fin = winActor === "A" ? fA : fB;
      const loseF_fin = winActor === "A" ? fB : fA;
      const winCoach_fin = winActor === "A" ? coachA : coachB;
      const endTagFin = (resolvePersonalityV102(winF_fin).code === "RESPECTFUL" || rng() < 0.48) ? "RESPECT" : "CORNER";
      const endCommFin = buildAiCommLineV102(endTagFin, winF_fin, loseF_fin, winCoach_fin, activeRounds, finClockTxt, rng, "END");
      const finBadgeLabel = isSub ? "SUB FINISH" : "KO/TKO FINISH";
      const cleanEndTxt = String(endCommFin.text || "")
        .replace(/\[코너 교신\s*·\s*([^\]]+)\]/, "[승리 인터뷰 · $1]")
        .replace(/\[리스펙트\s*·\s*([^\]]+)\]/, "[승리 소감 · $1]");
      events.push({
        tSec: Math.min(activeEndSec - 1, finishBaseT + 2), round: activeRounds, clockSec: finClock,
        actor: winActor, target: loseTarget,
        actionType: "WIN_CELEBRATE", moveName: "승리 인터뷰", category: "POST_FIGHT", zone: "중앙", damage: 0, staminaCost: 0,
        hpA, hpB, stA, stB, position: "standing", cageZone: "center", isCritical: false,
        statsSnap: snapStats(), pos: finBadgeLabel, callout: "VICTORY!",
        tag: "POST_FIGHT", phase: "POST_FIGHT", kind: "victory",
        text: cleanEndTxt
      });

      events.push({
        tSec: Math.min(activeEndSec, finishBaseT + 4), round: activeRounds, clockSec: finClock,
        actor: winActor, target: loseTarget,
        actionType: "WIN_CELEBRATE",
        moveName: "경기 종료", category: "VICTORY", zone: "중앙", damage: 0, staminaCost: 0,
        hpA, hpB, stA, stB,
        position: isSub ? "submission" : "standing",
        cageZone: "center",
        isCritical: false,
        statsSnap: snapStats(),
        pos: finBadgeLabel, callout: isSub ? "SUB WIN!" : "KO / TKO!",
        tag: "VICTORY", phase: "POST_FIGHT", kind: "result",
        text: `=== 경기 종료: ${winName} 승리 (${method} · ${activeRounds}R ${finClockTxt} · ${finishMoveName}) ===\n옥타곤에 뜨거운 함성이 울려 퍼집니다. ${winName} 선수가 손을 번쩍 들어 승리를 만끽합니다!`
      });
    } else {
      const winActor = winner === "B" ? "B" : "A";
      const winName = winner === "DRAW" ? "무승부" : (winActor === "A" ? nameA : nameB);
      const final10Clock = Math.max(10, roundSec - 5);
      const final10Txt = fmtMMSS(final10Clock);
      events.push({
        tSec: totalDuration - 10, round: totalRounds, clockSec: final10Clock,
        actor: "A", target: "B",
        actionType: "CROSS", moveName: "종료 직전 난타전", zone: "안면",
        damage: 3, staminaCost: 4, hpA, hpB, stA, stB,
        position: "standing", cageZone: "center", isCritical: false, statsSnap: snapStats(),
        pos: "종료 10초 전 난타전", callout: "10 SECONDS!",
        kind: "hit",
        text: `[${totalRounds}R ${final10Txt}] 10초 박자가 울립니다! ${nameA} 선수와 ${nameB} 선수 모두 마지막 힘을 쥐어짜 내며 화끈한 펀치 교환으로 관중들을 기립시킵니다! 공이 울리며 모든 라운드가 종료됩니다!`
      });
      events.push({
        tSec: totalDuration, round: totalRounds, clockSec: roundSec,
        actor: winActor, target: winActor === "A" ? "B" : "A",
        actionType: "WIN_CELEBRATE", moveName: "공식 채점 발표", zone: "중앙",
        damage: 0, staminaCost: 0, hpA, hpB, stA, stB,
        position: "standing", cageZone: "center", isCritical: false, statsSnap: snapStats(),
        pos: "경기 종료", callout: "DECISION!",
        kind: "result",
        text: `=== 경기 종료: ${winner === "DRAW" ? "무승부 (DRAW)" : `${winName} 판정승 (${method})`} [채점: ${scoreStr}] ===\n세 명의 저지가 채점표를 전달했습니다. ${winner === "DRAW" ? "우열을 가릴 수 없는 명승부로 무승부가 선언됩니다!" : `최종 발표! 승자는 ${winName} 선수입니다!`}`
      });
    }

    // v119: 실제 종료 라운드 기준 단일 시간축 정렬 (조기 피니시 시 유령 3R 공백 제거)
    events.sort((a, b) => a.tSec - b.tSec);
    if (events.length && !isFinish) events[events.length - 1].tSec = totalDuration;
    return events;
  }

  function buildViewerTimeline(match) {
    const movesDb = (typeof window !== "undefined" && window.MMA_MOVES_150) ? window.MMA_MOVES_150 : [];
    const choreo = (typeof window !== "undefined" && window.MMAChoreoEngine) ? window.MMAChoreoEngine : null;
    const rawCombatEvents = (match && Array.isArray(match.combatEvents) && match.combatEvents.length >= 1)
      ? match.combatEvents
      : ((match && match.result && Array.isArray(match.result.events) && match.result.events.length >= 1)
        ? match.result.events
        : ((match && Array.isArray(match.events) && match.events.length >= 1) ? match.events : null));
    if (rawCombatEvents) {
      const totalRounds = Number(match.totalRounds) || 3;
      const roundSec = getActiveRoundSecV105(match);
      const emptySide = () => ({ sigLanded: 0, sigAtt: 0, totalLanded: 0, totalAtt: 0, head: 0, body: 0, leg: 0, tdLanded: 0, tdAtt: 0, ctrlSec: 0, subAtt: 0, kd: 0, evade: 0 });
      const buckets = {};
      for (let rr = 1; rr <= totalRounds; rr++) buckets[rr] = { A: emptySide(), B: emptySide(), elapsedSec: 0, started: false };
      const cloneS = (o) => ({ ...o });
      const addS = (d, s) => {
        d.sigLanded += s.sigLanded; d.sigAtt += s.sigAtt; d.totalLanded += s.totalLanded; d.totalAtt += s.totalAtt;
        d.head += s.head; d.body += s.body; d.leg += s.leg; d.tdLanded += s.tdLanded; d.tdAtt += s.tdAtt;
        d.ctrlSec += s.ctrlSec; d.subAtt += s.subAtt; d.kd += s.kd; d.evade += s.evade;
      };
      const snap = () => {
        const allA = emptySide(), allB = emptySide(), byRound = {};
        for (let rr = 1; rr <= totalRounds; rr++) {
          const rb = buckets[rr];
          addS(allA, rb.A); addS(allB, rb.B);
          byRound[rr] = { A: cloneS(rb.A), B: cloneS(rb.B), elapsedSec: rb.elapsedSec, started: rb.started };
        }
        return {
          sigA: allA.sigLanded, sigB: allB.sigLanded,
          tdA: allA.tdLanded, tdB: allB.tdLanded, tdAttA: allA.tdAtt, tdAttB: allB.tdAtt,
          evadeA: allA.evade, evadeB: allB.evade,
          ctrlSecA: allA.ctrlSec, ctrlSecB: allB.ctrlSec,
          kdA: allA.kd, kdB: allB.kd,
          all: { A: allA, B: allB }, byRound, totalRounds
        };
      };
      let prevTimeSec = 0;
      const out = rawCombatEvents.map((ev, idx) => {
        const r = Math.max(1, Math.min(totalRounds, Number(ev.round) || 1));
        const rawClock = Math.max(0, Math.min(roundSec, Number(ev.timeSec) || 0));
        let tSec = (r - 1) * roundSec + rawClock;
        if (tSec < prevTimeSec) tSec = prevTimeSec;
        const rClock = Math.max(0, Math.min(roundSec, tSec - (r - 1) * roundSec));
        const dtEv = Math.max(0, Math.min(18, tSec - prevTimeSec));
        prevTimeSec = tSec;
        const rb = buckets[r];
        if (rb) { rb.started = true; rb.elapsedSec = Math.max(rb.elapsedSec, rClock); }
        const actor = ev.actor === "B" ? "B" : "A";
        const target = actor === "A" ? "B" : "A";
        const meta = (choreo && ev.moveId) ? choreo.mapMoveToActionMeta(ev.moveId) : { actionType: "JAB", category: "PUNCH", zone: "안면", groundPos: null, subLock: null };
        const rx = choreo ? choreo.resolveDefenseReaction(ev) : null;
        const outcome = String(ev.outcome || "").toUpperCase();
        const isHit = outcome === "HIT" || outcome === "LANDED" || outcome === "CRITICAL" || outcome === "KNOCKDOWN" || (Number(ev.damage) || 0) > 0;
        const isEvade = /EVADE|DODGE|MISS|SLIP|WEAVE|PULL|BACKSTEP|PARRY/.test(outcome + " " + (ev.defenseType || ""));
        const isTd = meta.category === "CLINCH_TD" && meta.actionType === "TAKEDOWN";
        const isSub = meta.category === "SUBMISSION";
        const isGr = Boolean(ev.groundPos) || ev.state === "GROUND" || Boolean(meta.groundPos);
        if (rb) {
          const sa = rb[actor], sd = rb[target];
          if (isTd) { sa.tdAtt++; if (isHit) sa.tdLanded++; }
          else if (isSub) { sa.subAtt++; }
          else if (ev.moveId) {
            sa.totalAtt++; sa.sigAtt++;
            if (isHit) {
              sa.totalLanded++; sa.sigLanded++;
              const tp = String(ev.targetPart || "").toUpperCase();
              if (tp === "BODY") sa.body++;
              else if (/THIGH|CALF|KNEE|LEG/.test(tp)) sa.leg++;
              else sa.head++;
            }
          }
          if (isEvade) sd.evade++;
          if (outcome === "KNOCKDOWN" || outcome === "KO") sa.kd++;
          if (isGr) sa.ctrlSec += Math.round(dtEv * 0.6);
        }
        const isCrit = Boolean(ev.slowMo || ev.sigTriggered || outcome === "KNOCKDOWN" || outcome === "KO" || outcome === "FINISH");
        const groundPosCode = ev.groundPos || meta.groundPos || (isGr ? "FULL_GUARD" : null);
        const posLabel = isGr
          ? (choreo ? choreo.resolveGroundPosition(groundPosCode).label : "그라운드")
          : (ev.pocket === "P1_CLINCH" ? "케이지 클린치" : "스탠딩 거리전");
        const evTag = String(ev.tag || "").toUpperCase();
        const evTxt = String(ev.text || "");
        const isPostFightEv = ev.phase === "POST_FIGHT" || evTag === "POST_FIGHT" || evTag === "VICTORY" || /마이크를 가리키며|승리 직후|승리를 만끽|경기 종료:/.test(evTxt);
        const resolvedTag = isPostFightEv ? "POST_FIGHT" : (evTag || (evTxt.includes("[리스펙트") ? "RESPECT" : (evTxt.includes("[트래쉬토크") ? "TRASH" : (evTxt.includes("[코너 교신") ? "CORNER" : ""))));
        let resolvedAction = isPostFightEv ? "WIN_CELEBRATE" : (isCrit && !isGr && !isSub ? "CRITICAL" : meta.actionType);
        if (resolvedTag === "RESPECT") resolvedAction = "RESPECT";
        else if (resolvedTag === "TRASH") resolvedAction = "TAUNT";
        else if (resolvedTag === "CORNER") resolvedAction = "CORNER";
        else if (String(ev.moveId || "").startsWith("FW_")) resolvedAction = ev.moveId === "FW_APEX_CTR" ? "CROSS" : "FOOTWORK";
        else if (String(ev.moveId || "").startsWith("FEINT_")) resolvedAction = ev.moveId === "FEINT_CTR" ? "HOOK" : "FEINT";
        const resolvedKind = isPostFightEv ? "victory" : (resolvedTag === "RESPECT" ? "respect" : (resolvedTag === "TRASH" ? "trash" : (resolvedTag === "CORNER" ? "corner" : (isSub ? "sub" : (ev.sigTriggered ? "sig" : (isCrit ? "ko" : "hit"))))));
        const resolvedPos = isPostFightEv ? "VICTORY" : posLabel;
        return {
          tSec, round: r, clockSec: rClock, seq: ev.seq || idx + 1,
          actor, target,
          moveId: ev.moveId || "M001_PUNCH_JAB_STD",
          moveName: ev.moveName || (meta.choreo && meta.choreo.name) || "원투 콤비네이션",
          category: resolvedTag || meta.category,
          actionType: resolvedAction,
          outcome,
          defenseType: ev.defenseType || (rx ? rx.code : ""),
          defenseLabel: rx ? rx.label : "",
          groundPos: groundPosCode,
          subLock: meta.subLock || null,
          zone: meta.zone,
          damage: Number(ev.damage) || 0,
          hpA: Number.isFinite(Number(ev.hpA)) ? Number(ev.hpA) : 100,
          hpB: Number.isFinite(Number(ev.hpB)) ? Number(ev.hpB) : 100,
          stA: Number.isFinite(Number(ev.stamA)) ? Number(ev.stamA) : 100,
          stB: Number.isFinite(Number(ev.stamB)) ? Number(ev.stamB) : 100,
          bleedA: Number(ev.bleedA) || 0,
          bleedB: Number(ev.bleedB) || 0,
          sigTriggered: Boolean(ev.sigTriggered),
          slowMo: Boolean(ev.slowMo),
          position: isGr ? String(groundPosCode || "ground").toLowerCase() : (ev.pocket === "P1_CLINCH" ? "cage" : "standing"),
          cageZone: ev.cageZone || (ev.pocket === "P1_CLINCH" ? (idx % 2 === 0 ? "left" : "right") : "center"),
          arenaX: (typeof ev.arenaX === "number") ? ev.arenaX : undefined,
          arenaY: (typeof ev.arenaY === "number") ? ev.arenaY : undefined,
          nearCage: ev.nearCage || undefined,
          crowdLevel: (typeof ev.crowdLevel === "number") ? ev.crowdLevel : undefined,
          comboStep: Number(ev.comboStep) || 0,
          isCritical: isCrit,
          statsSnap: snap(),
          pos: resolvedPos,
          callout: ev.sigTriggered ? "SIGNATURE!" : (outcome === "KNOCKDOWN" ? "KNOCKDOWN!" : (isSub ? "SUB DANGER!" : (ev.slowMo ? "HIGHLIGHT!" : ""))),
          tag: resolvedTag,
          kind: resolvedKind,
          text: ev.text || `[${r}R ${ev.timeStr || fmtMMSS(rClock)}] ${ev.moveName || "공방"}`
        };
      });
      return out;
    }
    return buildRichTimelineV96(match, movesDb);
  }

  function isPlaybackComplete() {
    if (viewerState.revealed) return true;
    const dur = viewerState.durationSec || 900;
    return viewerState.elapsedSec >= dur - 0.05;
  }

  function getActiveViewerFrame(elapsedSec) {
    const tl = viewerState.timeline;
    if (!tl || !tl.length) {
      return {
        text: "대진 확정 후 2D 픽셀 옥타곤 라이브 시뮬레이션이 재생됩니다.",
        actionType: "IDLE", pos: "대기 중", callout: "", actor: "A", target: "B",
        hpA: 100, hpB: 100, stA: 100, stB: 100, round: 1, clockSec: 0, tSec: 0
      };
    }
    let frame = tl[0];
    for (let i = 0; i < tl.length; i++) {
      if (tl[i].tSec <= elapsedSec) frame = tl[i];
      else break;
    }
    return frame;
  }

  // === v100: 실제 신체 스펙(키·리치/팔 길이·다리 길이) 공통 계산 헬퍼 ===
  function computeFighterPhysique(app) {
    const a = app || {};
    const isHeavy = a.build === "HEAVY";
    const heightCm = Number.isFinite(Number(a.heightCm)) ? Number(a.heightCm) : (isHeavy ? 190 : 175);
    const reachCm = Number.isFinite(Number(a.reachCm)) ? Number(a.reachCm) : (isHeavy ? 198 : 180);
    const legReachCm = Number.isFinite(Number(a.legReachCm)) ? Number(a.legReachCm) : (isHeavy ? 112 : 102);
    const heightScale = Number.isFinite(Number(a.heightScale))
      ? Number(a.heightScale)
      : Math.max(0.76, Math.min(1.28, 1 + (heightCm - 180) * 0.018));
    const reachExtraPx = Number.isFinite(Number(a.reachExtraPx))
      ? Number(a.reachExtraPx)
      : Math.round(Math.max(-6, Math.min(16, (reachCm - 182) * 0.50)));
    const legExtraPx = Number.isFinite(Number(a.legExtraPx))
      ? Number(a.legExtraPx)
      : Math.round(Math.max(-3, Math.min(9, (legReachCm - 105) * 0.40)));
    const hairExtra = (a.hairStyle === "PAPAKHA" || a.hairStyle === "AFRO") ? 11 : (a.hairStyle === "SPIKY" ? 7 : 5);
    // 발바닥 기준선(py+19)에서 정수리(헤어 포함)까지의 실제 스케일 높이(px)
    const visualTopOffset = Math.round((48 + hairExtra) * heightScale);
    const torsoRatio = Number.isFinite(Number(a.torsoRatio)) ? Number(a.torsoRatio) : 0.44;
    const legRatio = Number.isFinite(Number(a.legRatio)) ? Number(a.legRatio) : 0.48;
    const armRatio = Number.isFinite(Number(a.armRatio)) ? Number(a.armRatio) : 1.02;
    const frameWidth = a.frameWidth || (isHeavy ? "BROAD" : "ATHLETIC");
    const frameMultMap = { SLIM: 0.84, LEAN: 0.92, ATHLETIC: 1.0, BROAD: 1.12, TANK: 1.24, BARREL: 1.30 };
    const frameMult = frameMultMap[frameWidth] || 1.0;
    const limbThickness = Number.isFinite(Number(a.limbThickness)) ? Number(a.limbThickness) : (isHeavy ? 1.14 : 1.0);
    const neckThickness = Number.isFinite(Number(a.neckThickness)) ? Number(a.neckThickness) : (isHeavy ? 1.18 : 1.0);
    return { heightCm, reachCm, legReachCm, heightScale, reachExtraPx, legExtraPx, hairExtra, visualTopOffset, torsoRatio, legRatio, armRatio, frameWidth, frameMult, limbThickness, neckThickness };
  }

  // === v113: KOF 스타일 6.5~7.2등신 고밀도 픽셀 파이터 (96×128 오프스크린 버퍼 · 4톤 명암 · 12축 개인화 · 실시간 표정) ===
  function _kofShade4(hex) {
    const base = hex || "#d8a47f";
    return {
      deep: shadeHexV96(base, -54),
      mid:  shadeHexV96(base, -26),
      base,
      hi:   shadeHexV96(base, 36)
    };
  }

  function _kofNormalizeFace(expr, pose, hitFlash, isWinnerCelebrate, bleed) {
    const raw = String(expr || "").toUpperCase();
    if (pose === "KO_BODY" || pose === "KO_DOWN" || raw === "KO" || raw === "KO_OUT") return "KO_OUT";
    if (isWinnerCelebrate || pose === "WIN_CELEBRATE" || raw === "WIN" || raw === "VICTORY") return "VICTORY";
    if (raw === "GROGGY" || raw === "BLOODIED" || raw === "FATIGUE" || (bleed && bleed > 2)) return "GROGGY";
    if (hitFlash || raw === "STUN" || raw === "WINCE" || raw === "HURT") return "WINCE";
    if (pose === "GUARD" || raw === "GUARD" || raw === "GUARD_GRIT") return "GUARD_GRIT";
    if (raw === "SHOUT" || raw === "FIERCE" || raw === "ATTACK") return "FIERCE";
    return "FIERCE_CALM";
  }

  function _kofRect4(g, x, y, w, h, pal, olColor, dir) {
    const rx = Math.round(x), ry = Math.round(y), rw = Math.max(1, Math.round(w)), rh = Math.max(1, Math.round(h));
    g.fillStyle = olColor;
    g.fillRect(rx - 1, ry - 1, rw + 2, rh + 2);
    g.fillStyle = pal.base;
    g.fillRect(rx, ry, rw, rh);
    // 4-tone shading: deep shadow back/bottom, mid shadow interior, rim-light highlight front/top
    const sw = Math.max(1, Math.floor(rw * 0.28));
    const mw = Math.max(1, Math.floor(rw * 0.22));
    if (dir >= 0) {
      g.fillStyle = pal.deep;
      g.fillRect(rx, ry, sw, rh);
      g.fillStyle = pal.mid;
      g.fillRect(rx + sw, ry, mw, rh);
      g.fillStyle = pal.hi;
      g.fillRect(rx + rw - Math.max(1, Math.floor(rw * 0.22)), ry, Math.max(1, Math.floor(rw * 0.22)), Math.max(1, rh - 1));
    } else {
      g.fillStyle = pal.deep;
      g.fillRect(rx + rw - sw, ry, sw, rh);
      g.fillStyle = pal.mid;
      g.fillRect(rx + rw - sw - mw, ry, mw, rh);
      g.fillStyle = pal.hi;
      g.fillRect(rx, ry, Math.max(1, Math.floor(rw * 0.22)), Math.max(1, rh - 1));
    }
    g.fillStyle = pal.deep;
    g.fillRect(rx, ry + rh - 1, rw, 1);
  }

  function _kofDrawHeadDetail(g, hx, hy, hw, hh, app, faceState, skin4, hair4, ol) {
    const fShape = String(app.faceShape || "OVAL").toUpperCase();
    const eyeStyle = String(app.eyeStyle || "SHARP").toUpperCase();
    const browStyle = String(app.browStyle || "SHARP").toUpperCase();
    const hairStyle = String(app.hairStyle || "FADE").toUpperCase();
    const beard = String(app.beard || "NONE").toUpperCase();
    const scar = String(app.scarType || "NONE").toUpperCase();
    const acc = String(app.accessory || "NONE").toUpperCase();
    const rx = Math.round(hx), ry = Math.round(hy);
    const rw = Math.round(hw), rh = Math.round(hh);

    // 8 face contours (jaw width adjustment)
    const jawNarrow = ["OVAL", "DIAMOND", "TRIANGLE", "SLIM"].includes(fShape) ? 1 : 0;
    const jawWide = ["SQUARE", "ROUND", "HEART", "WIDE", "HEAVY"].includes(fShape) ? 1 : 0;

    // Cauliflower ear (back ear)
    g.fillStyle = ol;
    g.fillRect(rx - 2, ry + Math.round(rh * 0.38), 3, 5);
    g.fillStyle = app.cauliflowerEar ? skin4.deep : skin4.mid;
    g.fillRect(rx - 1, ry + Math.round(rh * 0.42), 2, app.cauliflowerEar ? 4 : 3);
    if (app.cauliflowerEar) {
      g.fillStyle = skin4.hi;
      g.fillRect(rx - 1, ry + Math.round(rh * 0.44), 1, 1);
    }

    // Main face silhouette with 4-tone contour
    g.fillStyle = ol;
    g.fillRect(rx - 1, ry - 1, rw + 2, rh - 1);
    g.fillRect(rx + jawNarrow, ry + rh - 2, rw - jawNarrow * 2, 3);
    if (jawWide) g.fillRect(rx - 1, ry + rh - 4, rw + 2, 4);

    g.fillStyle = skin4.base;
    g.fillRect(rx, ry, rw, rh - 1);
    g.fillRect(rx + jawNarrow, ry + rh - 2, rw - jawNarrow * 2, 2);
    // Shading: cheekbone shadow, temple deep shadow, nose/forehead rim highlight
    g.fillStyle = skin4.deep;
    g.fillRect(rx, ry, 2, rh - 2);
    g.fillStyle = skin4.mid;
    g.fillRect(rx + 2, ry + 1, 2, rh - 3);
    g.fillRect(rx, ry + rh - 3, rw - 2, 2);
    g.fillStyle = skin4.hi;
    g.fillRect(rx + rw - 3, ry + 1, 2, Math.round(rh * 0.52));
    g.fillRect(rx + Math.round(rw * 0.45), ry + 1, Math.round(rw * 0.35), 1);

    // 26 hair silhouettes
    const drawHairBand = (topY, hH, extL, extR) => {
      g.fillStyle = ol;
      g.fillRect(rx - extL - 1, topY - 1, rw + extL + extR + 2, hH + 2);
      g.fillStyle = hair4.base;
      g.fillRect(rx - extL, topY, rw + extL + extR, hH);
      g.fillStyle = hair4.deep;
      g.fillRect(rx - extL, topY, Math.max(1, Math.floor((rw + extL + extR) * 0.32)), hH);
      g.fillStyle = hair4.hi;
      g.fillRect(rx + Math.round(rw * 0.35), topY + 1, Math.max(2, Math.round(rw * 0.45)), Math.max(1, Math.floor(hH * 0.42)));
    };
    if (hairStyle === "BALD") {
      g.fillStyle = skin4.hi;
      g.fillRect(rx + Math.round(rw * 0.35), ry, Math.round(rw * 0.4), 2);
    } else if (hairStyle === "PAPAKHA") {
      drawHairBand(ry - 9, 12, 3, 2);
      g.fillStyle = hair4.mid;
      for (let i = 0; i < rw + 3; i += 2) g.fillRect(rx - 2 + i, ry - 7, 1, 8);
    } else if (hairStyle === "AFRO") {
      drawHairBand(ry - 7, 10, 3, 2);
      g.fillStyle = hair4.deep;
      g.fillRect(rx - 2, ry - 5, 2, 7);
    } else if (hairStyle === "SPIKY" || hairStyle === "MOHAWK") {
      const mW = hairStyle === "MOHAWK" ? Math.round(rw * 0.45) : rw;
      const mX = hairStyle === "MOHAWK" ? rx + Math.round(rw * 0.25) : rx;
      g.fillStyle = ol;
      g.fillRect(mX - 1, ry - 7, mW + 2, 8);
      g.fillStyle = hair4.base;
      g.fillRect(mX, ry - 4, mW, 5);
      for (let sx = 0; sx < mW; sx += 3) {
        g.fillStyle = hair4.base;
        g.fillRect(mX + sx, ry - 7, 2, 4);
        g.fillStyle = hair4.hi;
        g.fillRect(mX + sx + 1, ry - 6, 1, 2);
      }
    } else if (hairStyle === "LONG_BUN" || hairStyle === "TOP_KNOT" || hairStyle === "MANBUN") {
      drawHairBand(ry - 3, 5, 1, 1);
      g.fillStyle = ol;
      g.fillRect(rx - 4, ry - 5, 5, 5);
      g.fillStyle = hair4.base;
      g.fillRect(rx - 3, ry - 4, 3, 3);
      g.fillStyle = hair4.hi;
      g.fillRect(rx - 2, ry - 4, 1, 1);
    } else if (hairStyle === "DREADS" || hairStyle === "CORNROWS" || hairStyle === "BRAIDS") {
      drawHairBand(ry - 3, 5, 1, 1);
      for (let dx = -2; dx <= 3; dx += 2) {
        g.fillStyle = ol;
        g.fillRect(rx + dx - 1, ry + 1, 3, rh + 1);
        g.fillStyle = dx % 4 === 0 ? hair4.base : hair4.mid;
        g.fillRect(rx + dx, ry + 1, 1, rh);
      }
    } else if (hairStyle === "CURLY" || hairStyle === "PERM" || hairStyle === "WAVY") {
      drawHairBand(ry - 4, 6, 2, 1);
      g.fillStyle = hair4.hi;
      g.fillRect(rx + 2, ry - 3, 2, 2);
      g.fillRect(rx + rw - 4, ry - 2, 2, 2);
    } else if (hairStyle === "MULLET" || hairStyle === "LONG" || hairStyle === "PONYTAIL") {
      drawHairBand(ry - 3, 5, 1, 1);
      g.fillStyle = ol;
      g.fillRect(rx - 3, ry + 2, 4, rh + 3);
      g.fillStyle = hair4.base;
      g.fillRect(rx - 2, ry + 2, 2, rh + 2);
      g.fillStyle = hair4.deep;
      g.fillRect(rx - 2, ry + 2, 1, rh + 2);
    } else if (hairStyle === "SLICKBACK" || hairStyle === "POMPADOUR" || hairStyle === "UNDERCUT") {
      drawHairBand(ry - 4, 5, 1, 2);
      g.fillStyle = hair4.hi;
      g.fillRect(rx + 2, ry - 3, rw - 3, 1);
    } else if (hairStyle === "BUZZ") {
      g.fillStyle = hair4.mid;
      g.fillRect(rx, ry - 1, rw, 3);
      g.fillStyle = hair4.base;
      g.fillRect(rx + 1, ry - 1, rw - 2, 1);
    } else {
      // FADE / CROP / TWOBLOCK / SHORT / CREW / default
      drawHairBand(ry - 3, 5, 1, 1);
    }

    // Accessory (headband / bandana)
    if (acc === "HEADBAND" || acc === "BANDANA") {
      g.fillStyle = ol;
      g.fillRect(rx - 1, ry + 1, rw + 2, 3);
      g.fillStyle = app.gloveTape || "#ef4444";
      g.fillRect(rx, ry + 1, rw, 2);
      g.fillStyle = "#ffffff";
      g.fillRect(rx + rw - 3, ry + 1, 2, 1);
    }

    // Eyes & Brows (live expression sync!)
    const ey = ry + Math.round(rh * 0.42);
    const eFront = rx + rw - 4;
    const eBack = rx + Math.round(rw * 0.38);
    // Brows
    const browSlope = (faceState === "FIERCE" || faceState === "GUARD_GRIT" || faceState === "FIERCE_CALM") ? 1 : (faceState === "WINCE" || faceState === "GROGGY" ? -1 : 0);
    const bThick = browStyle === "THICK" ? 2 : 1;
    g.fillStyle = hair4.deep;
    g.fillRect(eBack - 1, ey - 2 - (browSlope > 0 ? 1 : 0), 4, bThick);
    g.fillRect(eFront - 1, ey - 2 + (browSlope > 0 ? 0 : -1), 4, bThick);

    if (faceState === "KO_OUT") {
      // X eyes
      g.fillStyle = ol;
      g.fillRect(eBack, ey, 3, 1); g.fillRect(eBack + 1, ey - 1, 1, 3);
      g.fillRect(eFront, ey, 2, 1); g.fillRect(eFront + 1, ey - 1, 1, 3);
    } else if (faceState === "WINCE") {
      g.fillStyle = ol;
      g.fillRect(eBack, ey + 1, 3, 1);
      g.fillRect(eFront, ey + 1, 3, 1);
      g.fillStyle = skin4.hi;
      g.fillRect(eBack + 1, ey, 2, 1);
    } else if (faceState === "GROGGY") {
      g.fillStyle = "#f8fafc";
      g.fillRect(eBack, ey, 3, 2);
      g.fillRect(eFront, ey, 2, 2);
      g.fillStyle = "#dc2626";
      g.fillRect(eBack, ey, 1, 1);
      g.fillStyle = ol;
      g.fillRect(eBack + 1, ey + 1, 1, 1);
      g.fillRect(eFront + 1, ey + 1, 1, 1);
    } else {
      const eH = ["BIG", "ROUND", "WIDE"].includes(eyeStyle) ? 3 : 2;
      g.fillStyle = "#f8fafc";
      g.fillRect(eBack, ey, 3, eH);
      g.fillRect(eFront, ey, 2, eH);
      g.fillStyle = ol;
      g.fillRect(eBack + 1, ey, 2, eH);
      g.fillRect(eFront + 1, ey, 1, eH);
      g.fillStyle = "#ffffff";
      g.fillRect(eBack + 1, ey, 1, 1);
    }

    // Nose bridge
    g.fillStyle = skin4.hi;
    g.fillRect(rx + rw - 1, ey + 1, 1, 3);
    g.fillStyle = skin4.deep;
    g.fillRect(rx + rw - 2, ey + 3, 1, 1);

    // 12 beard styles
    if (beard !== "NONE") {
      g.fillStyle = beard === "STUBBLE" ? hair4.mid : hair4.base;
      if (beard === "FULL" || beard === "HEAVY_BEARD" || beard === "VIKING") {
        g.fillRect(rx, ry + rh - 5, rw, 5);
        g.fillStyle = hair4.deep;
        g.fillRect(rx, ry + rh - 4, 3, 4);
      } else if (beard === "CHINSTRAP" || beard === "DAGESTANI") {
        g.fillRect(rx, ry + rh - 4, rw, 3);
        g.fillRect(rx, ry + Math.round(rh * 0.5), 2, 5);
      } else if (beard === "GOATEE") {
        g.fillRect(rx + rw - 5, ry + rh - 4, 4, 4);
      } else if (beard === "MUSTACHE" || beard === "HANDLEBAR") {
        g.fillRect(rx + rw - 6, ry + rh - 6, 5, 2);
      } else {
        g.fillRect(rx + 2, ry + rh - 3, rw - 3, 2);
      }
    }

    // Mouth expression
    const my = ry + rh - 4;
    if (faceState === "FIERCE" || faceState === "VICTORY") {
      g.fillStyle = ol;
      g.fillRect(rx + rw - 6, my, 5, 3);
      g.fillStyle = "#f8fafc";
      g.fillRect(rx + rw - 5, my, 3, 1);
      g.fillStyle = "#b91c1c";
      g.fillRect(rx + rw - 5, my + 1, 3, 1);
    } else if (faceState === "KO_OUT" || faceState === "GROGGY") {
      g.fillStyle = ol;
      g.fillRect(rx + rw - 5, my + 1, 4, 2);
      if (faceState === "GROGGY") {
        // blood trickle
        g.fillStyle = "#dc2626";
        g.fillRect(rx + rw - 2, ey + 2, 1, 5);
        g.fillRect(rx + rw - 3, my + 2, 1, 2);
      }
    } else if (faceState === "GUARD_GRIT" || faceState === "WINCE") {
      g.fillStyle = "#f8fafc";
      g.fillRect(rx + rw - 5, my + 1, 4, 1);
      g.fillStyle = ol;
      g.fillRect(rx + rw - 6, my + 1, 1, 1);
    } else {
      g.fillStyle = ol;
      g.fillRect(rx + rw - 5, my + 1, 4, 1);
    }

    // Scar / Cut
    if (scar !== "NONE") {
      g.fillStyle = "#991b1b";
      g.fillRect(eBack, ey - 1, 1, 4);
      g.fillStyle = skin4.hi;
      g.fillRect(eBack + 1, ey - 1, 1, 2);
    }
  }

  // === v116: 2D 다도트(Multi-Dot) 메이플 감성 캐릭터 엔진 (3.4~4.2등신 · 5톤 유색 외곽선 · 버퍼 풀) ===
  const _mapleBufPool = [];
  function _mapleGetPooledCanvas(idx, w, h) {
    if (typeof document === "undefined") return null;
    if (!_mapleBufPool[idx]) {
      _mapleBufPool[idx] = document.createElement("canvas");
    }
    const c = _mapleBufPool[idx];
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = false;
    return c;
  }

  function _mapleHexToRgb(hex) {
    const h = String(hex || "#888888").replace("#", "");
    const full = h.length === 3 ? h.split("").map(x => x + x).join("") : h.padEnd(6, "0").slice(0, 6);
    const n = parseInt(full, 16) || 0x888888;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function _mapleRgbToHex(r, g, b) {
    const cl = v => Math.max(0, Math.min(255, Math.round(v)));
    return "#" + [cl(r), cl(g), cl(b)].map(v => v.toString(16).padStart(2, "0")).join("");
  }
  // 5톤 유색 외곽선 셀 쉐이딩 (순수 #000 금지)
  function _mapleShade5(hex) {
    const { r, g, b } = _mapleHexToRgb(hex);
    return {
      ol:   _mapleRgbToHex(r * 0.34 + 14, g * 0.28 + 10, b * 0.38 + 20),
      deep: _mapleRgbToHex(r * 0.62 + 8,  g * 0.56 + 6,  b * 0.68 + 12),
      mid:  _mapleRgbToHex(r * 0.84,      g * 0.82,      b * 0.88 + 4),
      base: _mapleRgbToHex(r,             g,             b),
      hi:   _mapleRgbToHex(r * 0.72 + 78, g * 0.72 + 74, b * 0.68 + 70)
    };
  }

  const _MAPLE_TWO_TONE_HAIR = [
    ["#1f1b2e", "#5b4b8a"], ["#3b2314", "#b4652f"], ["#1a2234", "#38bdf8"], ["#2b1a2e", "#f472b6"],
    ["#1e293b", "#94a3b8"], ["#451a03", "#f59e0b"], ["#14532d", "#4ade80"], ["#4c0519", "#fb7185"],
    ["#312e81", "#a78bfa"], ["#0c4a6e", "#67e8f9"], ["#7c2d12", "#fde047"], ["#3f3f46", "#f4f4f5"]
  ];
  const _MAPLE_EYE_COLORS = ["#1e293b", "#3b2314", "#0284c7", "#059669", "#7c3aed", "#b45309", "#dc2626", "#475569"];
  const _MAPLE_SVG_FALLBACK = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='8' fill='%230f172a'/%3E%3Ccircle cx='32' cy='24' r='11' fill='%23475569'/%3E%3Crect x='18' y='38' width='28' height='18' rx='8' fill='%23334155'/%3E%3C/svg%3E";

  function _mapleRect5(g, x, y, w, h, sh, olOverride, rounded) {
    const ix = Math.round(x), iy = Math.round(y), iw = Math.max(1, Math.round(w)), ih = Math.max(1, Math.round(h));
    const ol = olOverride || sh.ol;
    g.fillStyle = ol;
    if (rounded && iw >= 6 && ih >= 6) {
      g.fillRect(ix + 1, iy, iw - 2, ih);
      g.fillRect(ix, iy + 1, iw, ih - 2);
      g.fillStyle = sh.base;
      g.fillRect(ix + 1, iy + 1, iw - 2, ih - 2);
    } else {
      g.fillRect(ix, iy, iw, ih);
      g.fillStyle = sh.base;
      if (iw > 2 && ih > 2) g.fillRect(ix + 1, iy + 1, iw - 2, ih - 2);
    }
    if (iw > 3 && ih > 3) {
      // shadow & midtone
      g.fillStyle = sh.deep;
      g.fillRect(ix + 1, iy + ih - 2, iw - 2, 1);
      g.fillRect(ix + 1, iy + 2, 1, ih - 3);
      g.fillStyle = sh.mid;
      g.fillRect(ix + 2, iy + ih - 3, Math.max(1, iw - 4), 1);
      // rim highlight
      g.fillStyle = sh.hi;
      g.fillRect(ix + 2, iy + 1, Math.max(1, iw - 4), 1);
    }
  }

  function _mapleDrawHeadDetail(g, hx, hy, hw, hh, app, faceState, skin5, hair5, hairTip5) {
    const rx = Math.round(hx), ry = Math.round(hy), rw = Math.round(hw), rh = Math.round(hh);
    const ol = skin5.ol;
    const hairStyle = String(app.hairStyle || "TWOBLOCK").toUpperCase();
    const beard = String(app.beardStyle || "NONE").toUpperCase();
    const scar = String(app.scarType || "NONE").toUpperCase();
    const acc = String(app.accessory || "NONE").toUpperCase();
    const eyeStyle = String(app.eyeStyle || "SHARP").toUpperCase();
    const faceShape = String(app.faceShape || "OVAL").toUpperCase();
    const eyeCol = _MAPLE_EYE_COLORS[Math.abs(Number(app.eyeColorIdx || app.hairColorIdx || 0)) % _MAPLE_EYE_COLORS.length];

    // Back hair layer (behind ears/head)
    if (["LONG_FLOW", "WAVY_LONG", "PONYTAIL", "MULLET", "DREADS", "BRAIDS"].includes(hairStyle)) {
      g.fillStyle = hair5.ol;
      g.fillRect(rx - 5, ry + 6, 8, rh + 6);
      g.fillStyle = hair5.deep;
      g.fillRect(rx - 4, ry + 7, 6, rh + 4);
      g.fillStyle = hairTip5.base;
      g.fillRect(rx - 4, ry + rh + 2, 5, 8);
    }

    // Head base (8 face shapes)
    const jawNarrow = faceShape === "HEART" || faceShape === "DIAMOND" ? 2 : (faceShape === "SQUARE" || faceShape === "WIDE" ? 0 : 1);
    g.fillStyle = ol;
    g.fillRect(rx + 2, ry, rw - 4, rh);
    g.fillRect(rx + 1, ry + 2, rw - 2, rh - 4 - jawNarrow);
    g.fillRect(rx, ry + 5, rw, rh - 10 - jawNarrow);
    g.fillStyle = skin5.base;
    g.fillRect(rx + 2, ry + 1, rw - 4, rh - 2);
    g.fillRect(rx + 1, ry + 3, rw - 2, rh - 6 - jawNarrow);
    // Shading on cheek/jaw
    g.fillStyle = skin5.mid;
    g.fillRect(rx + 2, ry + rh - 6, rw - 5, 3);
    g.fillStyle = skin5.deep;
    g.fillRect(rx + 2, ry + rh - 3, rw - 4, 2);
    // Top brow highlight
    g.fillStyle = skin5.hi;
    g.fillRect(rx + 5, ry + 4, rw - 10, 2);
    // Subtle cheek blush
    if (faceState !== "KO_OUT" && faceState !== "WINCE") {
      g.fillStyle = "rgba(244,114,182,0.28)";
      g.fillRect(rx + 5, ry + Math.round(rh * 0.62), 4, 2);
      g.fillRect(rx + rw - 10, ry + Math.round(rh * 0.62), 4, 2);
    }

    // Cauliflower ear or normal ear
    g.fillStyle = ol;
    g.fillRect(rx - 2, ry + Math.round(rh * 0.42), 4, 7);
    g.fillStyle = app.cauliflowerEar ? skin5.mid : skin5.base;
    g.fillRect(rx - 1, ry + Math.round(rh * 0.42) + 1, 2, 5);

    // Hair cap helper with angel-ring shine dots
    const drawCap = (topOff, extraW, bangLen) => {
      g.fillStyle = hair5.ol;
      g.fillRect(rx - extraW, ry - topOff, rw + extraW * 2, topOff + 7);
      g.fillStyle = hair5.base;
      g.fillRect(rx - extraW + 1, ry - topOff + 1, rw + extraW * 2 - 2, topOff + 5);
      // Two-tone tip gradient band
      g.fillStyle = hairTip5.base;
      g.fillRect(rx + 1, ry + 3, rw - 2, bangLen);
      // Angel-ring shine dots (MapleStory signature)
      g.fillStyle = hair5.hi;
      g.fillRect(rx + 5, ry - Math.max(1, topOff - 3), 5, 2);
      g.fillRect(rx + 12, ry - Math.max(1, topOff - 3), 2, 2);
      g.fillRect(rx + rw - 12, ry - Math.max(1, topOff - 3), 4, 2);
    };

    // 28+ hairstyle silhouettes (including tall PAPAKHA, AFRO, SAMURAI_BUN, ANTENNA_TOPKNOT)
    if (hairStyle === "BALD") {
      g.fillStyle = skin5.hi;
      g.fillRect(rx + 7, ry + 2, 8, 2);
    } else if (hairStyle === "BUZZ") {
      g.fillStyle = hair5.mid;
      g.fillRect(rx + 2, ry, rw - 4, 5);
      g.fillStyle = hair5.hi;
      g.fillRect(rx + 6, ry + 1, 8, 1);
    } else if (hairStyle === "PAPAKHA") {
      // Dagestani fluffy papakha hat (extra tall, safe-padded in portrait!)
      g.fillStyle = hair5.ol;
      g.fillRect(rx - 4, ry - 12, rw + 8, 17);
      g.fillStyle = hair5.deep;
      g.fillRect(rx - 3, ry - 11, rw + 6, 15);
      g.fillStyle = hair5.base;
      for (let px = rx - 2; px < rx + rw + 2; px += 4) {
        g.fillRect(px, ry - 10, 3, 12);
      }
      g.fillStyle = hair5.hi;
      g.fillRect(rx + 2, ry - 9, rw - 4, 2);
    } else if (hairStyle === "AFRO" || hairStyle === "NEON_CURLS") {
      g.fillStyle = hair5.ol;
      g.fillRect(rx - 6, ry - 11, rw + 12, 18);
      g.fillStyle = hair5.base;
      g.fillRect(rx - 5, ry - 10, rw + 10, 16);
      g.fillStyle = hairTip5.hi;
      g.fillRect(rx + 3, ry - 8, 6, 3);
      g.fillRect(rx + rw - 10, ry - 7, 5, 3);
    } else if (hairStyle === "SAMURAI_BUN" || hairStyle === "TOP_KNOT" || hairStyle === "MAN_BUN") {
      drawCap(4, 1, 3);
      g.fillStyle = hair5.ol;
      g.fillRect(rx + 8, ry - 11, 10, 8);
      g.fillStyle = hairTip5.base;
      g.fillRect(rx + 9, ry - 10, 8, 6);
      g.fillStyle = hair5.hi;
      g.fillRect(rx + 10, ry - 9, 3, 2);
    } else if (hairStyle === "ANTENNA_TOPKNOT") {
      drawCap(4, 1, 4);
      g.fillStyle = hair5.ol;
      g.fillRect(rx + Math.round(rw / 2) - 2, ry - 12, 5, 9);
      g.fillStyle = hairTip5.base;
      g.fillRect(rx + Math.round(rw / 2) - 1, ry - 11, 3, 7);
    } else if (hairStyle === "MOHAWK") {
      g.fillStyle = hair5.ol;
      g.fillRect(rx + 9, ry - 11, 12, 15);
      g.fillStyle = hairTip5.base;
      g.fillRect(rx + 10, ry - 10, 10, 13);
      g.fillStyle = hair5.hi;
      g.fillRect(rx + 12, ry - 9, 4, 3);
    } else if (hairStyle === "SPIKY" || hairStyle === "QUIFF") {
      drawCap(6, 2, 5);
      g.fillStyle = hair5.ol;
      g.fillRect(rx + 4, ry - 9, 6, 4);
      g.fillRect(rx + 14, ry - 10, 7, 5);
      g.fillStyle = hairTip5.base;
      g.fillRect(rx + 5, ry - 8, 4, 3);
      g.fillRect(rx + 15, ry - 9, 5, 4);
    } else if (hairStyle === "EMO_FRINGE") {
      drawCap(5, 2, 8);
      g.fillStyle = hairTip5.base;
      g.fillRect(rx + 12, ry + 5, 10, 7);
    } else if (hairStyle === "CORNROWS" || hairStyle === "DREADS" || hairStyle === "BRAIDS") {
      drawCap(4, 1, 3);
      for (let bx = rx + 2; bx < rx + rw - 2; bx += 5) {
        g.fillStyle = hair5.ol;
        g.fillRect(bx, ry - 2, 3, 9);
        g.fillStyle = hairTip5.base;
        g.fillRect(bx + 1, ry - 1, 1, 7);
      }
    } else if (hairStyle === "SLICK_BACK" || hairStyle === "POMPADOUR" || hairStyle === "UNDERCUT") {
      drawCap(6, 1, 2);
      g.fillStyle = hair5.hi;
      g.fillRect(rx + 4, ry - 4, rw - 8, 2);
    } else if (hairStyle === "CURLY_SHORT" || hairStyle === "WAVY_LONG") {
      drawCap(6, 3, 5);
      g.fillStyle = hairTip5.hi;
      g.fillRect(rx + 3, ry - 3, 3, 2);
      g.fillRect(rx + rw - 7, ry - 2, 3, 2);
    } else {
      // TWOBLOCK / FADE_LOW / FADE_HIGH / CREW / SHAGGY / SIDE_PART / CAESAR / TAPER / MULLET / PONYTAIL / BOX_CUT
      drawCap(5, 2, 5);
      // stray hair lock
      g.fillStyle = hair5.base;
      g.fillRect(rx + rw - 6, ry + 6, 3, 5);
    }

    // Accessory (headband / bandana / nose band)
    if (acc === "HEADBAND" || acc === "BANDANA") {
      g.fillStyle = ol;
      g.fillRect(rx - 1, ry + 5, rw + 2, 4);
      g.fillStyle = app.gloveTape || "#ef4444";
      g.fillRect(rx, ry + 6, rw, 2);
      g.fillStyle = "#ffffff";
      g.fillRect(rx + rw - 6, ry + 6, 4, 1);
    }

    // Maple-style expressive eyes (high-density 6x6~7x6)
    const ey = ry + Math.round(rh * 0.44);
    const eL = rx + 8;
    const eR = rx + rw - 11;
    const isRound = ["BIG", "ROUND", "WIDE"].includes(eyeStyle);
    const eH = isRound ? 6 : 5;
    const eW = 6;

    // Eyebrows
    const browSlope = (faceState === "FIERCE" || faceState === "GUARD_GRIT" || faceState === "FIERCE_CALM") ? 1 : (faceState === "WINCE" || faceState === "GROGGY" ? -1 : 0);
    g.fillStyle = hair5.ol;
    g.fillRect(eL - 1, ey - 3 - (browSlope > 0 ? 1 : 0), 7, 2);
    g.fillRect(eR - 1, ey - 3 + (browSlope > 0 ? 0 : -1), 7, 2);

    if (faceState === "KO_OUT") {
      g.fillStyle = ol;
      g.fillRect(eL, ey + 2, 6, 1); g.fillRect(eL + 2, ey, 2, 5);
      g.fillRect(eR, ey + 2, 6, 1); g.fillRect(eR + 2, ey, 2, 5);
    } else if (faceState === "WINCE") {
      g.fillStyle = ol;
      g.fillRect(eL, ey + 2, 6, 2);
      g.fillRect(eR, ey + 2, 6, 2);
      g.fillStyle = skin5.hi;
      g.fillRect(eL + 1, ey + 1, 4, 1);
    } else {
      // Sclera
      g.fillStyle = "#f8fafc";
      g.fillRect(eL, ey, eW, eH);
      g.fillRect(eR, ey, eW, eH);
      // Colored iris
      g.fillStyle = faceState === "GROGGY" ? "#dc2626" : eyeCol;
      g.fillRect(eL + 2, ey + 1, 3, eH - 1);
      g.fillRect(eR + 1, ey + 1, 3, eH - 1);
      // Deep pupil + top lash line
      g.fillStyle = "#0f172a";
      g.fillRect(eL, ey, eW, 1);
      g.fillRect(eR, ey, eW, 1);
      g.fillRect(eL + 3, ey + 2, 2, 2);
      g.fillRect(eR + 2, ey + 2, 2, 2);
      // Dual sparkle catchlights
      g.fillStyle = "#ffffff";
      g.fillRect(eL + 2, ey + 1, 2, 2);
      g.fillRect(eR + 1, ey + 1, 2, 2);
      g.fillRect(eL + 4, ey + eH - 2, 1, 1);
      g.fillRect(eR + 3, ey + eH - 2, 1, 1);
    }

    // Nose & optional nose band
    g.fillStyle = skin5.deep;
    g.fillRect(rx + rw - 11, ey + 5, 3, 2);
    if (acc === "NOSE_BAND" || scar === "NOSE") {
      g.fillStyle = "#fef3c7";
      g.fillRect(rx + rw - 13, ey + 4, 7, 2);
    }

    // 12 beard styles
    if (beard !== "NONE") {
      g.fillStyle = beard === "STUBBLE" ? hair5.mid : hair5.base;
      if (["FULL", "FULL_TRIM", "FULL_BUSHY", "HEAVY_BEARD", "VIKING"].includes(beard)) {
        g.fillRect(rx + 2, ry + rh - 8, rw - 4, 7);
        g.fillStyle = hair5.deep;
        g.fillRect(rx + 4, ry + rh - 5, rw - 8, 3);
      } else if (["CHINSTRAP", "DAGESTANI", "DAGESTAN_CHIN"].includes(beard)) {
        g.fillRect(rx + 2, ry + rh - 7, rw - 4, 5);
        g.fillRect(rx + 2, ry + Math.round(rh * 0.56), 3, 7);
      } else if (beard === "GOATEE") {
        g.fillRect(rx + rw - 14, ry + rh - 7, 8, 6);
      } else if (beard === "MUSTACHE" || beard === "HANDLEBAR") {
        g.fillRect(rx + rw - 15, ry + rh - 9, 10, 2);
      } else {
        g.fillRect(rx + 5, ry + rh - 5, rw - 10, 3);
      }
    }

    // Live mouth expression
    const my = ry + rh - 7;
    if (faceState === "VICTORY" || faceState === "FIERCE") {
      g.fillStyle = ol;
      g.fillRect(rx + rw - 14, my, 9, 4);
      g.fillStyle = "#f8fafc";
      g.fillRect(rx + rw - 13, my + 1, 7, 1);
      g.fillStyle = "#e11d48";
      g.fillRect(rx + rw - 12, my + 2, 5, 1);
    } else if (faceState === "GUARD_GRIT" || faceState === "WINCE") {
      g.fillStyle = ol;
      g.fillRect(rx + rw - 14, my + 1, 9, 2);
      g.fillStyle = "#f8fafc";
      g.fillRect(rx + rw - 13, my + 1, 7, 1);
    } else if (faceState === "GROGGY" || faceState === "KO_OUT") {
      g.fillStyle = ol;
      g.fillRect(rx + rw - 13, my + 1, 6, 3);
      if (faceState === "GROGGY") {
        g.fillStyle = "#dc2626";
        g.fillRect(eR + 4, ey + 5, 2, 7);
      }
    } else {
      g.fillStyle = ol;
      g.fillRect(rx + rw - 13, my + 2, 7, 1);
    }

    // Scar / cut
    if (scar !== "NONE" && scar !== "NOSE") {
      g.fillStyle = "#9f1239";
      g.fillRect(eL + 1, ey - 2, 1, 8);
      g.fillStyle = skin5.hi;
      g.fillRect(eL + 2, ey - 2, 1, 4);
    }
  }

  function _mapleBuildSpriteCanvas(app, pose, animPhase, hitFlash, isWinnerCelebrate, opts) {
    // v116: High-density 128x148 canvas, golden 3.4~4.2 head-body ratio (head ~32px, total ~112px)
    const W = 128, H = 148;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;

    const vOpts = opts || {};
    const phys = computeFighterPhysique(app);
    const skin5 = _mapleShade5(hitFlash ? "#ffffff" : ((app.skin && app.skin.base) || "#e5b895"));
    const ttPair = _MAPLE_TWO_TONE_HAIR[Math.abs(Number(app.hairColorIdx || 0)) % _MAPLE_TWO_TONE_HAIR.length];
    const hair5 = _mapleShade5((app.hairCol && app.hairCol.base) || ttPair[0]);
    const hairTip5 = _mapleShade5(ttPair[1]);
    const short5 = _mapleShade5(app.shortsBase || "#1e293b");
    const accent5 = _mapleShade5(app.shortsAccent || "#ef4444");
    const glove5 = _mapleShade5(app.gloveBase || "#1f2430");
    const tape5 = _mapleShade5(app.gloveTape || "#ef4444");

    const faceState = _kofNormalizeFace(vOpts.expression, pose, hitFlash, isWinnerCelebrate, vOpts.bleed || 0);

    // 6-axis physique scaled to Maple golden 3.4~4.2 head-body ratio
    const fMult = Math.max(0.84, Math.min(1.26, phys.frameMult || 1.0));
    const lThick = Math.max(0.86, Math.min(1.24, phys.limbThickness || 1.0));
    const nThick = Math.max(0.86, Math.min(1.22, phys.neckThickness || 1.0));
    const tRatio = Math.max(0.40, Math.min(0.48, phys.torsoRatio || 0.44));
    const lRatio = Math.max(0.44, Math.min(0.52, phys.legRatio || 0.48));
    const aReach = Math.round(Math.max(-3, Math.min(12, (phys.reachExtraPx || 0) * 0.75)));

    const headW = 34;
    const headH = 32;
    const torsoH = Math.round(30 * (tRatio / 0.44));
    const legH = Math.round(36 * (lRatio / 0.48));
    const torsoW = Math.round(28 * fMult);
    const hipW = Math.round(24 * fMult);
    const thighW = Math.round(11 * lThick);
    const calfW = Math.round(9 * lThick);
    const armW = Math.round(9 * lThick);
    const neckW = Math.round(12 * nThick);

    const cs = vOpts.choreoSample || null;
    const csExt = cs ? Math.max(-0.35, Math.min(1.08, Number(cs.extension) || 0)) : 0;
    const csLean = cs ? Math.round((Number(cs.torsoLean) || 0) * 8) : 0;
    const csStepX = cs ? Math.max(-8, Math.min(10, Math.round((Number(cs.stepOffsetX) || 0) * 0.55))) : 0;
    const csJumpY = cs ? Math.max(-14, Math.min(0, Math.round((Number(cs.jumpOffsetY) || 0) * 0.8))) : 0;

    const isPunch = ["JAB","CROSS","HOOK","UPPERCUT","SPIN_BACKFIST","ELBOW","CRITICAL","ROCKED"].includes(pose);
    const isKick = ["LOW_KICK","CALF_KICK","MIDDLE_KICK","BODY_KICK","HIGH_KICK","KNEE","FLYING_KNEE","SHIN_CHECK"].includes(pose);
    const isGuard = pose === "GUARD";
    const isWin = isWinnerCelebrate || pose === "WIN_CELEBRATE";
    const isTakedown = pose === "TAKEDOWN";
    const isClinch = pose === "CLINCH";
    const isFootwork = pose === "FOOTWORK" || pose === "STEP";
    const isFeint = pose === "FEINT";

    const osc = Math.sin(animPhase * 4.8);
    const breath = Math.round(Math.sin(animPhase * 2.6) * 2);
    const bob = isTakedown ? 9 : (isFeint ? Math.round(4 + Math.abs(osc) * 3) : (isFootwork ? Math.round(Math.abs(osc) * 4) : breath));
    const groundY = 140;
    const cx = 60 + (isTakedown ? 7 : (isFootwork ? Math.round(osc * 4) : csStepX));
    const hipY = groundY - legH + bob + csJumpY + (pose === "FLYING_KNEE" ? -10 : 0);
    const shoulderY = hipY - torsoH;
    const leanX = isPunch ? Math.max(5, 6 + csLean) : (isKick ? -4 : (isTakedown ? 10 : (isClinch ? 6 : (isGuard ? -2 : Math.round(2 + osc * 1.5)))));

    // Back leg
    _mapleRect5(g, cx - 12, hipY, thighW, Math.round(legH * 0.50), skin5, skin5.ol, true);
    _mapleRect5(g, cx - 14, hipY + Math.round(legH * 0.48), calfW, Math.round(legH * 0.46), skin5, skin5.ol, true);
    _mapleRect5(g, cx - 15, groundY - 8, calfW + 2, 4, tape5);
    _mapleRect5(g, cx - 16, groundY - 4, calfW + 6, 4, skin5);

    // Front leg
    if (isKick) {
      const kLen = (pose === "KNEE" || pose === "FLYING_KNEE" || pose === "SHIN_CHECK" ? 20 : 34) + Math.round((phys.legExtraPx || 0) * 0.8);
      const kY = pose === "HIGH_KICK" ? shoulderY + 6 : (pose === "LOW_KICK" || pose === "CALF_KICK" ? groundY - 22 : hipY + 2);
      _mapleRect5(g, cx + 2, hipY + 2, kLen, thighW - 1, skin5, skin5.ol, true);
      _mapleRect5(g, cx + kLen - 4, kY > hipY ? hipY + 2 : kY, 6, calfW, tape5);
      _mapleRect5(g, cx + kLen + 1, kY > hipY ? hipY + 1 : kY, 8, 6, skin5);
    } else {
      _mapleRect5(g, cx + 2, hipY, thighW, Math.round(legH * 0.50), skin5, skin5.ol, true);
      _mapleRect5(g, cx + 6, hipY + Math.round(legH * 0.48), calfW, Math.round(legH * 0.48), skin5, skin5.ol, true);
      _mapleRect5(g, cx + 6, groundY - 8, calfW + 2, 4, tape5);
      _mapleRect5(g, cx + 6, groundY - 4, calfW + 7, 4, skin5);
    }

    // Fight shorts (pattern + waistband + side stripe)
    const sX = cx - Math.round(hipW / 2) - 2;
    _mapleRect5(g, sX, hipY - 3, hipW + 6, 17, short5, short5.ol, true);
    g.fillStyle = accent5.base;
    g.fillRect(sX + 1, hipY - 2, hipW + 4, 4);
    g.fillStyle = accent5.hi;
    g.fillRect(sX + 3, hipY - 2, hipW, 1);
    const pat = String(app.shortsStyle || app.shortsPattern || "STRIPE").toUpperCase();
    if (pat.includes("CHECK") || pat.includes("CAMO")) {
      g.fillStyle = short5.deep;
      g.fillRect(sX + 4, hipY + 4, 5, 5);
      g.fillRect(sX + 14, hipY + 7, 5, 4);
    } else {
      g.fillStyle = accent5.base;
      g.fillRect(sX + hipW + 1, hipY + 2, 3, 10);
    }

    // Back arm + glove
    const bArmX = cx - Math.round(torsoW / 2) - 5 + leanX;
    _mapleRect5(g, bArmX, shoulderY + 3, armW, 15, skin5, skin5.ol, true);
    const bGloveX = bArmX - 2 + (pose === "CROSS" ? 34 + aReach : 0);
    const bGloveY = shoulderY + (isWin ? -20 : 8);
    _mapleRect5(g, bGloveX, bGloveY, 11, 10, glove5, glove5.ol, true);
    g.fillStyle = tape5.base;
    g.fillRect(bGloveX + 1, bGloveY + 7, 9, 2);

    // Torso + 6 tattoo patterns
    const tX = cx - Math.round(torsoW / 2) + leanX;
    _mapleRect5(g, tX, shoulderY, torsoW, torsoH, skin5, skin5.ol, true);
    g.fillStyle = skin5.mid;
    g.fillRect(tX + 4, shoulderY + 10, torsoW - 8, 2);
    g.fillRect(tX + 8, shoulderY + 16, 4, 2);
    g.fillRect(tX + torsoW - 12, shoulderY + 16, 4, 2);
    g.fillStyle = skin5.hi;
    g.fillRect(tX + 5, shoulderY + 4, Math.round(torsoW * 0.45), 2);
    if (app.tattoo && app.tattoo !== "NONE") {
      g.fillStyle = "rgba(30,41,59,0.52)";
      g.fillRect(tX + 3, shoulderY + 5, 5, 11);
      g.fillRect(tX + 5, shoulderY + 16, 3, 6);
    }

    // Neck & High-density Maple head
    _mapleRect5(g, cx - Math.round(neckW / 2) + leanX + 1, shoulderY - 5, neckW, 7, skin5, skin5.ol, false);
    const headX = cx - Math.round(headW / 2) + leanX + 1;
    const headY = shoulderY - headH - 3;
    _mapleDrawHeadDetail(g, headX, headY, headW, headH, app, faceState, skin5, hair5, hairTip5);

    // Front arm + glove (with acceleration smear support!)
    const deltoidX = cx + Math.round(torsoW / 2) - 6 + leanX;
    _mapleRect5(g, deltoidX, shoulderY + 2, armW + 2, 10, skin5, skin5.ol, true);
    let fistX = deltoidX + 10;
    let fistY = shoulderY + 2;
    if (isPunch) {
      const punchBase = (pose === "JAB" || pose === "CROSS" || pose === "CRITICAL" ? 30 : 22) + aReach;
      const ext = Math.max(16, Math.round(punchBase * (cs ? (0.72 + Math.max(0, csExt) * 0.38) : 1)));
      const pyOff = pose === "UPPERCUT" ? -10 : (pose === "HOOK" ? -2 : 0);
      if (cs && cs.smear) {
        g.fillStyle = `rgba(255,255,255,${Math.min(0.45, cs.smearAlpha || 0.32)})`;
        g.fillRect(deltoidX - 4, shoulderY + 3 + pyOff, ext + 10, armW);
      }
      _mapleRect5(g, deltoidX + 4, shoulderY + 3 + pyOff, ext, armW - 1, skin5, skin5.ol, true);
      _mapleRect5(g, deltoidX + ext - 2, shoulderY + 3 + pyOff, 5, armW - 1, tape5);
      fistX = deltoidX + ext + 2;
      fistY = shoulderY + 1 + pyOff;
    } else if (isWin) {
      _mapleRect5(g, deltoidX + 3, shoulderY - 22, armW, 24, skin5, skin5.ol, true);
      fistX = deltoidX + 2;
      fistY = shoulderY - 28;
    } else if (isGuard) {
      _mapleRect5(g, deltoidX + 2, shoulderY - 9, armW, 16, skin5, skin5.ol, true);
      fistX = deltoidX + 3;
      fistY = shoulderY - 14;
    } else {
      const sw = Math.round(Math.sin(animPhase * 4.2) * 3);
      _mapleRect5(g, deltoidX + 2, shoulderY + 7 + sw, 14, armW - 1, skin5, skin5.ol, true);
      fistX = deltoidX + 12;
      fistY = shoulderY - 3 + sw;
    }
    _mapleRect5(g, fistX, fistY, 12, 10, glove5, glove5.ol, true);
    g.fillStyle = tape5.base;
    g.fillRect(fistX + 1, fistY + 7, 10, 2);
    g.fillStyle = glove5.hi;
    g.fillRect(fistX + 6, fistY + 1, 4, 2);

    return c;
  }

  // Backward-compatibility alias
  const _kofBuildSpriteCanvas = _mapleBuildSpriteCanvas;

  // v116: Pixel bounding-box scanner (0px hair/chin clipping!)
  function _mapleScanAlphaBounds(canvas, minY, maxY) {
    try {
      const w = canvas.width, h = canvas.height;
      const y0 = Math.max(0, Math.floor(minY || 0));
      const y1 = Math.min(h, Math.ceil(maxY || h));
      const data = canvas.getContext("2d").getImageData(0, y0, w, Math.max(1, y1 - y0)).data;
      let bx0 = w, by0 = y1, bx1 = -1, by1 = -1;
      for (let y = 0; y < (y1 - y0); y++) {
        for (let x = 0; x < w; x++) {
          const a = data[(y * w + x) * 4 + 3];
          if (a > 12) {
            if (x < bx0) bx0 = x;
            if (x > bx1) bx1 = x;
            if ((y + y0) < by0) by0 = y + y0;
            if ((y + y0) > by1) by1 = y + y0;
          }
        }
      }
      if (bx1 < bx0 || by1 < by0) return { x: 0, y: 0, w, h };
      return { x: bx0, y: by0, w: bx1 - bx0 + 1, h: by1 - by0 + 1 };
    } catch (_) {
      return { x: 0, y: 0, w: canvas.width, h: canvas.height };
    }
  }

  const _lastPoseMapV116 = new Map();
  function drawPixelFighter(ctx, px, py, app, pose, facing, animPhase, hitFlash, isWinnerCelebrate, opts) {
    const s = facing >= 0 ? 1 : -1;
    const vOpts = opts || {};
    const phys = computeFighterPhysique(app);
    const hScale = phys.heightScale;

    if (pose === "GROUND_BOT" || pose === "KO_DOWN") {
      ctx.save();
      ctx.fillStyle = "rgba(15,23,42,0.34)";
      ctx.beginPath(); ctx.ellipse(px, py + 15, Math.round(32 * hScale), 3.8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.translate(Math.round(px), Math.round(py + 12));
      ctx.rotate(s === 1 ? -1.42 : 1.42);
      drawPixelFighter(ctx, 0, Math.round(10 * hScale), app, pose === "KO_DOWN" ? "KO_BODY" : "GUARD", s, animPhase, hitFlash, false, vOpts);
      ctx.restore();
      return;
    }
    if (pose === "GROUND_TOP" || pose === "GNP") {
      ctx.save();
      ctx.fillStyle = "rgba(15,23,42,0.28)";
      ctx.beginPath(); ctx.ellipse(px, py + 15, Math.round(22 * hScale), 3.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.translate(Math.round(px), Math.round(py - Math.round(4 * hScale)));
      ctx.rotate(s === 1 ? 0.36 : -0.36);
      drawPixelFighter(ctx, 0, 0, app, "GNP_BODY", s, animPhase, hitFlash, false, vOpts);
      ctx.restore();
      return;
    }
    if (pose === "SUB") {
      ctx.save();
      ctx.fillStyle = "rgba(15,23,42,0.28)";
      ctx.beginPath(); ctx.ellipse(px, py + 15, Math.round(22 * hScale), 3.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.translate(Math.round(px), Math.round(py - Math.round(2 * hScale)));
      ctx.rotate(s === 1 ? 0.52 : -0.52);
      drawPixelFighter(ctx, 0, 0, app, "SUB_BODY", s, animPhase, hitFlash, false, vOpts);
      ctx.restore();
      return;
    }

    const isGroundReused = pose === "GNP_BODY" || pose === "SUB_BODY" || pose === "KO_BODY";
    if (!isGroundReused) {
      ctx.save();
      ctx.fillStyle = "rgba(15,23,42,0.32)";
      ctx.beginPath(); ctx.ellipse(px, py + 20.5, Math.round(22 * hScale), 4.0, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    const sprite = _mapleBuildSpriteCanvas(app, pose, animPhase, hitFlash, isWinnerCelebrate, vOpts);
    const drawScale = (vOpts.renderScale || 0.62) * hScale;
    const dw = Math.round(sprite.width * drawScale);
    const dh = Math.round(sprite.height * drawScale);

    // v116: 0.12s pose crossfade + smear trail during ACCELERATION
    const fKey = (app && app.fighterId) || (facing >= 0 ? "A" : "B");
    const prev = _lastPoseMapV116.get(fKey);
    const nowMs = Date.now();
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(px), Math.round(py + 21));
    ctx.scale(s, 1);
    if (prev && prev.pose !== pose && (nowMs - prev.ts) < 120 && prev.sprite) {
      const alpha = Math.max(0, Math.min(1, (nowMs - prev.ts) / 120));
      ctx.globalAlpha = (1 - alpha) * 0.45;
      ctx.drawImage(prev.sprite, -Math.round(dw / 2) - 2, -dh, dw, dh);
      ctx.globalAlpha = 1;
    }
    if (vOpts.choreoSample && vOpts.choreoSample.smear) {
      ctx.globalAlpha = Math.min(0.35, vOpts.choreoSample.smearAlpha || 0.25);
      ctx.drawImage(sprite, -Math.round(dw / 2) - 5, -dh, dw, dh);
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(sprite, -Math.round(dw / 2), -dh, dw, dh);
    ctx.restore();
    if (!prev || prev.pose !== pose) {
      _lastPoseMapV116.set(fKey, { pose, ts: nowMs, sprite });
    }
  }

  // === v116: Bounding-box Maple Portrait Renderer (8% safe padding, 0px clipping) & Avatar Cache ===
  const _avatarCacheV111 = new Map();
  let _lastHudFaceKeyA = "";
  let _lastHudFaceKeyB = "";

  function drawMaplePortraitCanvas(fighter, faceExpr, side = "A", w = 64, h = 64) {
    const c = _mapleGetPooledCanvas(side === "A" ? 0 : 1, w, h) || document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = false;

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    if (side === "A") { bg.addColorStop(0, "#3b0a14"); bg.addColorStop(1, "#0f172a"); }
    else { bg.addColorStop(0, "#0b2244"); bg.addColorStop(1, "#0f172a"); }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = side === "A" ? "rgba(244,63,94,0.18)" : "rgba(56,189,248,0.18)";
    ctx.lineWidth = 1;
    for (let i = -h; i < w + h; i += 8) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i - h * 0.6, h); ctx.stroke();
    }

    const app = generatePixelAppearance(fighter, side);
    const sprite = _mapleBuildSpriteCanvas(app, faceExpr === "KO_OUT" ? "KO_BODY" : (faceExpr === "VICTORY" ? "WIN_CELEBRATE" : "IDLE"), 0, faceExpr === "WINCE", faceExpr === "VICTORY", { expression: faceExpr });
    // Scan actual upper-body + hair bounding box (top of hair down to upper shoulders)
    const hb = _mapleScanAlphaBounds(sprite, 0, Math.round(sprite.height * 0.56));
    const pad = 0.08;
    const availW = w * (1 - pad * 2);
    const availH = h * (1 - pad * 2);
    const sc = Math.min(availW / Math.max(1, hb.w), availH / Math.max(1, hb.h));
    const dw = Math.round(hb.w * sc);
    const dh = Math.round(hb.h * sc);
    const dx = Math.round((w - dw) / 2);
    const dy = Math.round((h - dh) / 2);

    ctx.save();
    if (side === "B") {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(sprite, hb.x, hb.y, hb.w, hb.h, dx, dy, dw, dh);
    ctx.restore();
    return c;
  }
  const drawKofPortraitCanvas = drawMaplePortraitCanvas;

  function getFighterAvatarDataUrlV111(fighter, opts = {}) {
    if (!fighter || typeof document === "undefined") return _MAPLE_SVG_FALLBACK;
    const mode = opts.mode || "full";
    const w = opts.w || (mode === "bust" ? 64 : 96);
    const h = opts.h || (mode === "bust" ? 64 : 112);
    const corner = opts.corner || "A";
    const pose = opts.pose || "IDLE";
    const faceExpr = opts.expression || "FIERCE_CALM";
    const app = fighter.appearance || {};
    const phys = fighter.physique || {};
    const fKey = [
      "v116",
      fighter.id || fighter.name || "x",
      fighter.nationality || fighter.countryCode || "",
      fighter.weightClass || "",
      fighter.body ? `${fighter.body.height}x${fighter.body.armReach}x${fighter.body.legReach || ""}` : "",
      `${app.faceShape || ""}:${app.eyeStyle || ""}:${app.eyeColorIdx || ""}:${app.hairStyle || ""}:${app.hairColorIdx || ""}:${app.beardStyle || ""}:${app.scarType || ""}:${app.accessory || ""}:${app.tattoo || ""}:${app.shortsStyle || ""}`,
      `${phys.heightCm || ""}:${phys.frameWidth || ""}:${phys.torsoRatio || ""}:${phys.legRatio || ""}:${phys.armRatio || ""}:${phys.limbThickness || ""}`,
      mode, w, h, corner, pose, faceExpr
    ].join("|");
    if (_avatarCacheV111.has(fKey)) return _avatarCacheV111.get(fKey);
    try {
      let url = "";
      if (mode === "bust") {
        const pc = drawMaplePortraitCanvas(fighter, faceExpr, corner, w, h);
        url = pc.toDataURL("image/png");
      } else {
        const appGen = generatePixelAppearance(fighter, corner);
        const sprite = _mapleBuildSpriteCanvas(appGen, pose, 0, false, false, { expression: faceExpr });
        const fb = _mapleScanAlphaBounds(sprite, 0, sprite.height);
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        const pad = 0.06;
        const sc = Math.min((w * (1 - pad * 2)) / Math.max(1, fb.w), (h * (1 - pad * 2)) / Math.max(1, fb.h));
        const dw = Math.round(fb.w * sc);
        const dh = Math.round(fb.h * sc);
        ctx.drawImage(sprite, fb.x, fb.y, fb.w, fb.h, Math.round((w - dw) / 2), Math.round(h - dh - h * 0.04), dw, dh);
        url = c.toDataURL("image/png");
      }
      if (!url) url = _MAPLE_SVG_FALLBACK;
      if (_avatarCacheV111.size > 600) _avatarCacheV111.clear();
      _avatarCacheV111.set(fKey, url);
      return url;
    } catch (_) {
      return _MAPLE_SVG_FALLBACK;
    }
  }

  function renderFighterAvatarHtmlV111(fighter, opts = {}) {
    if (!fighter) return "";
    const url = getFighterAvatarDataUrlV111(fighter, opts) || _MAPLE_SVG_FALLBACK;
    const grade = fighter.effectiveGrade || fighter.grade || "LOCAL";
    const meta = getTierMetaV110(grade);
    const key = meta.cssKey || String(meta.code || "LOCAL").toLowerCase();
    const pot = (meta.code === "MAINCARD" && hasBlackPotV110(fighter)) ? " has-black-pot" : "";
    const cls = opts.className || (opts.mode === "bust" ? "mma-avatar-bust" : "mma-avatar-box");
    const szStyle = opts.boxStyle || "";
    return `<span class="${cls} mma-tier-frame tier-${key}${pot}"${szStyle ? ` style="${szStyle}"` : ""} title="${esc(normalizeFighterNameV122(fighter.name || ""))} (${esc(meta.name)})"><img src="${url}" alt="${esc(normalizeFighterNameV122(fighter.name || "파이터"))}" style="object-fit:contain;image-rendering:pixelated;" loading="lazy" decoding="async" /></span>`;
  }

  // v117-Step2: 집중 캠프 선택 즉시 저장 리스너
  if (typeof document !== "undefined" && !document._v117FocusCampBound) {
    document._v117FocusCampBound = true;
    document.addEventListener("change", (ev) => {
      const selEl = ev.target;
      if (selEl && selEl.dataset && selEl.dataset.act === "selectSparFighter" && selEl.value) {
        store.uiWeekly.selectedFighterId = selEl.value;
        sparringSelectedOppKeyV103 = "AUTO";
        persist();
        render();
        return;
      }
      const sel = ev.target && ev.target.closest && ev.target.closest("select[data-focus-camp-id]");
      if (!sel) return;
      const fid = sel.getAttribute("data-focus-camp-id");
      const val = sel.value;
      const list = typeof getMyFighters === "function" ? getMyFighters() : [];
      const target = list.find(x => x && x.id === fid);
      if (target) {
        target.focusCamp = val;
        if (typeof saveStore === "function") try { saveStore(); } catch (_) {}
        if (typeof showToast === "function") try { showToast(`${target.name} 집중 캠프 변경: ${val} (+25%)`); } catch (_) {}
      }
    });
  }
  if (typeof window !== "undefined") {
    window.BNBC_MMA_UI_V117 = {
      VERSION: "v165",
      renderModeHeroBannerV118,
      revealMatchResultV118,
      isPlaybackFinished: () => isPlaybackFinishedV118,
      FOCUS_CAMP_META_V117,
      GRIEVANCE_TOOLTIP_V117,
      getSparringCapUiV117,
      formatRoundScoreV117,
      renderFoulBadgeV117,
      renderGrowthReportCardV117
    };
  }

  // 공통 픽셀 파이터 렌더러 외부 노출 (프로필/비교 화면 재사용 가능)
  if (typeof window !== "undefined") {
    window.BNBC_MMA_PIXEL = {
      VERSION: "v165",
      generatePixelAppearance,
      computeFighterPhysique,
      drawPixelFighter,
      drawMaplePortraitCanvas,
      getFighterAvatarDataUrlV111,
      getMentalGradeBadgeV116
    };
  }


  // v165: 호버 비교표 뷰포트 스마트 클램핑 (position: fixed, 좌/우/상/하 12px 여백 보장)
  function computePopoverPosV164(cardRect, popW, popH, vw, vh, margin = 12) {
    const m = Math.max(4, Number(margin) || 12);
    const maxLeft = Math.max(m, vw - popW - m);
    let left = cardRect.left + (cardRect.width - popW) / 2;
    left = Math.max(m, Math.min(maxLeft, left));
    let top = cardRect.top - popH - 10;
    let placement = "top";
    if (top < m) {
      top = cardRect.bottom + 10;
      placement = "bottom";
    }
    const maxTop = Math.max(m, vh - popH - m);
    top = Math.max(m, Math.min(maxTop, top));
    return { left: Math.round(left), top: Math.round(top), placement };
  }

  // v165: 경기장 테마 분기 (타이틀전 금빛 / BB LIVE 은빛 / 스파링 기본)
  function getArenaThemeV164(match, viewerMode) {
    if (match && match.isTitle) return "TITLE";
    const mode = String((match && match.mode) || "").toLowerCase();
    const sparType = String((match && match.sparType) || "").toLowerCase();
    if (mode === "sparring" || mode === "casual_sparring" || sparType === "casual_ai") return "SPAR";
    if (mode === "live" || mode === "bb_live" || mode === "official" || String(viewerMode || "").toUpperCase() === "LIVE") return "LIVE";
    return match ? "LIVE" : "SPAR";
  }

  // v165: 케이지 공방 좌표를 상단(위쪽) 철망 펜스 라인 근처로 이동
  function resolveCageTargetCoordsV164({ lw, fArenaX, fArenaY, isCageState }) {
    if (isCageState) {
      const targetCx = Math.max(112, Math.min(lw - 112, lw / 2 + (Number(fArenaX) || 0) * 56));
      const targetBy = 98; // 상단 케이지 철망 라인 근접
      return { targetCx, targetBy };
    }
    const targetCx = Math.max(78, Math.min(lw - 78, lw / 2 + (Number(fArenaX) || 0) * 108));
    const targetBy = Math.max(106, Math.min(162, 144 + (Number(fArenaY) || 0) * 42));
    return { targetCx, targetBy };
  }

  function drawPixelOctagonArena(ctx, w, h, elapsedSec, arenaTheme) {
    // image_00b481.jpg 스타일: 어두운 아레나 + 상단 스포트라이트 + 짙은 철조망 + 밝은 라이트 그레이 옥타곤 매트!
    ctx.fillStyle = "#0b0f19";
    ctx.fillRect(0, 0, w, h);

    // v118: 세련된 아레나 조명 트러스 + 부드러운 방사형 스포트라이트 빔
    ctx.fillStyle = "#161d2e";
    ctx.fillRect(0, 0, w, 22);
    ctx.fillStyle = "#263148";
    ctx.fillRect(0, 11, w, 2);
    const _isTitle = arenaTheme === "TITLE";
    const _isLive = arenaTheme === "LIVE";
    const _stepX = (_isTitle || _isLive) ? 56 : 72;
    for (let x = 36; x < w - 24; x += _stepX) {
      const pulse = 0.8 + Math.sin(elapsedSec * (_isTitle ? 2.1 : 1.5) + x * 0.06) * 0.18;
      const beam = ctx.createRadialGradient(x, 12, 2, x, 72, _isTitle ? 92 : (_isLive ? 80 : 64));
      if (_isTitle) {
        beam.addColorStop(0, `rgba(254, 240, 138, ${0.52 * pulse})`);
        beam.addColorStop(0.38, `rgba(250, 204, 21, ${0.22 * pulse})`);
        beam.addColorStop(1, "rgba(15, 23, 42, 0)");
      } else if (_isLive) {
        beam.addColorStop(0, `rgba(248, 250, 252, ${0.46 * pulse})`);
        beam.addColorStop(0.42, `rgba(203, 213, 225, ${0.18 * pulse})`);
        beam.addColorStop(1, "rgba(15, 23, 42, 0)");
      } else {
        beam.addColorStop(0, `rgba(248, 250, 252, ${0.32 * pulse})`);
        beam.addColorStop(0.45, `rgba(186, 230, 253, ${0.09 * pulse})`);
        beam.addColorStop(1, "rgba(15, 23, 42, 0)");
      }
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(x - 4, 12);
      ctx.lineTo(x + 4, 12);
      ctx.lineTo(x + (_isTitle ? 62 : 52), 118);
      ctx.lineTo(x - (_isTitle ? 62 : 52), 118);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = _isTitle ? `rgba(254, 240, 138, ${0.95 * pulse})` : `rgba(248, 250, 252, ${0.92 * pulse})`;
      ctx.beginPath();
      ctx.arc(x, 12, _isTitle ? 3.5 : 3, 0, Math.PI * 2);
      ctx.fill();
    }

    const cx = w / 2;
    const matTopY = 66;
    const matBotY = h - 14;

    // 짙은 철조망(케이지 메쉬) 배경
    ctx.fillStyle = "#111622";
    ctx.fillRect(0, 22, w, matTopY - 22 + 12);
    ctx.fillStyle = "#1e273a";
    for (let y = 26; y < matTopY + 10; y += 6) {
      for (let x = ((y / 6) % 2 === 0 ? 0 : 4); x < w; x += 8) {
        ctx.fillRect(x, y, 4, 3);
      }
    }
    // 상단 스틸 레일 (v165: 타이틀전 금빛 / BB LIVE 은빛 포인트)
    ctx.fillStyle = _isTitle ? "#92400e" : (_isLive ? "#475569" : "#334155");
    ctx.fillRect(0, 22, w, 4);
    ctx.fillStyle = _isTitle ? "#fde047" : (_isLive ? "#e2e8f0" : "#475569");
    ctx.fillRect(0, 22, w, 1);

    // 코너 패드 (v98 통일: 왼쪽 = RED #dc2626, 오른쪽 = BLUE #2563eb)
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(14, 26, 10, matTopY - 12);
    ctx.fillStyle = "#2563eb";
    ctx.fillRect(w - 24, 26, 10, matTopY - 12);

    // 밝은 라이트 그레이 옥타곤 매트 (캐릭터 시인성 극대화!)
    ctx.beginPath();
    ctx.moveTo(0, matTopY + 14);
    ctx.lineTo(cx - 118, matTopY);
    ctx.lineTo(cx + 118, matTopY);
    ctx.lineTo(w, matTopY + 14);
    ctx.lineTo(w, matBotY - 14);
    ctx.lineTo(cx + 124, matBotY);
    ctx.lineTo(cx - 124, matBotY);
    ctx.lineTo(0, matBotY - 14);
    ctx.closePath();
    ctx.fillStyle = "#d9dee6";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#1e293b";
    ctx.stroke();

    // 매트 중앙 조명 하이라이트 타원
    ctx.fillStyle = "#e8edf3";
    ctx.beginPath();
    ctx.ellipse(cx, (matTopY + matBotY) / 2 + 4, 130, 38, 0, 0, Math.PI * 2);
    ctx.fill();

    // 은은한 옥타곤 로고 링
    ctx.strokeStyle = "rgba(15,23,42,0.14)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, (matTopY + matBotY) / 2 + 6, 56, 20, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(15,23,42,0.16)";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "center";
    ctx.fillText("BNBC OCTAGON", cx, (matTopY + matBotY) / 2 + 9);

    // 하단 케이지 프론트 테두리
    ctx.fillStyle = "#090d16";
    ctx.fillRect(0, matBotY, w, h - matBotY);
  }

  // ===== v165: 피니시 4종(KO/TKO/SUB/DEC) 확정 해설 · 픽셀 심판 승자 손 들기 · H2H 상대전적 =====
  const H2H_MAX_PAIRS_V157 = 120;
  const H2H_MAX_MATCHES_PER_PAIR_V157 = 10;

  function normalizeFinishMethodV157(method) {
    const m = String(method || "").toUpperCase();
    if (/SUB|TAP|CHOKE|LOCK|서브/.test(m)) return "SUB";
    if (/TKO/.test(m)) return "TKO";
    if (/\bKO\b|KNOCKOUT|KO\/TKO/.test(m)) return "KO";
    return "DEC";
  }

  function buildFinishCommentaryV157(match, frame) {
    const fA = (match && match.sideA && match.sideA.fighter) || {};
    const fB = (match && match.sideB && match.sideB.fighter) || {};
    const res = (match && match.result) || {};
    const winnerSide = res.winner === "B" ? "B" : (res.winner === "A" ? "A" : "A");
    const winName = normalizeFighterNameV122((winnerSide === "A" ? fA.name : fB.name) || res.winnerName || "승자");
    const loseName = normalizeFighterNameV122((winnerSide === "A" ? fB.name : fA.name) || "상대");
    const mKey = normalizeFinishMethodV157(res.method || (frame && frame.method) || "DEC");
    const rNum = Number((res && (res.finishRound || res.round)) || (frame && frame.round) || (match && match.totalRounds) || 1);
    const clkRaw = Number((res && (res.finishClockSec || res.clockSec)) || (frame && frame.clockSec) || 0);
    const mm = Math.floor(Math.max(0, clkRaw) / 60);
    const ss = String(Math.floor(Math.max(0, clkRaw) % 60)).padStart(2, "0");
    const mmss = `${mm}:${ss}`;
    const tag = mKey === "DEC" ? "DEC" : `R${rNum} ${mmss} ${mKey}`;
    if (mKey === "KO") {
      return `[${rNum}R ${mmss}] 결정적 한 방! ${winName} 선수의 완벽한 넉아웃(KO) 승리! ${loseName} 선수가 매트에 쓰러지며 경기가 종료됩니다. (${tag})`;
    }
    if (mKey === "TKO") {
      return `[${rNum}R ${mmss}] 심판이 즉시 몸을 날려 경기를 저지합니다! ${winName} 선수의 압도적 TKO 승리! (${tag})`;
    }
    if (mKey === "SUB") {
      return `[${rNum}R ${mmss}] 탭아웃! ${loseName} 선수가 버티지 못하고 항복합니다! ${winName} 선수의 서브미션(SUB) 승리! (${tag})`;
    }
    return `[판정 발표] 3명의 심판 채점표가 공개됩니다! 치열한 접전 끝에 최종 승자는 ${winName} 선수입니다! (${tag})`;
  }

  function drawPixelRefereeV157(ctx, rx, ry, phase, raiseSide) {
    if (!ctx) return;
    ctx.save();
    ctx.translate(Math.round(rx), Math.round(ry));
    const bob = Math.round(Math.sin(phase * 3) * 1);
    // 그림자
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.beginPath();
    ctx.ellipse(0, 21, 13, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    // 다리 (검은 바지)
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(-6, 5, 5, 16);
    ctx.fillRect(1, 5, 5, 16);
    // 신발
    ctx.fillStyle = "#0b0f19";
    ctx.fillRect(-7, 19, 6, 3);
    ctx.fillRect(1, 19, 6, 3);
    // 몸통 (심판 셔츠 — 블랙/화이트 스트라이프)
    ctx.fillStyle = "#111827";
    ctx.fillRect(-8, -12 + bob, 16, 17);
    ctx.fillStyle = "#e5e7eb";
    ctx.fillRect(-6, -12 + bob, 2, 16);
    ctx.fillRect(-1, -12 + bob, 2, 16);
    ctx.fillRect(4, -12 + bob, 2, 16);
    // 목 & 머리
    ctx.fillStyle = "#f1c29b";
    ctx.fillRect(-3, -15 + bob, 6, 4);
    ctx.fillRect(-6, -26 + bob, 12, 11);
    // 헤어 & 표정
    ctx.fillStyle = "#334155";
    ctx.fillRect(-6, -28 + bob, 12, 4);
    ctx.fillStyle = "#111827";
    ctx.fillRect(-4, -22 + bob, 2, 2);
    ctx.fillRect(2, -22 + bob, 2, 2);
    // 팔 — 승자 쪽 팔을 높이 들어 승자 손을 잡아 올림
    const dir = raiseSide === "LEFT" ? -1 : 1;
    // 반대 팔 (자연스럽게 아래)
    ctx.fillStyle = "#111827";
    ctx.fillRect(dir > 0 ? -12 : 8, -10 + bob, 4, 11);
    // 승자 쪽 팔 (위로 번쩍!)
    ctx.fillStyle = "#111827";
    ctx.fillRect(dir > 0 ? 8 : -12, -28 + bob, 4, 18);
    // 검은 심판 장갑
    ctx.fillStyle = "#3b82f6";
    ctx.fillRect(dir > 0 ? 7 : -13, -32 + bob, 6, 5);
    ctx.restore();
  }

  function _h2hNormKeyV157(val) {
    const raw = typeof val === "object" && val !== null ? (val.name || val.id || "") : String(val || "");
    return normalizeFighterNameV122(raw).trim().toLowerCase();
  }

  function _h2hPairKeyV157(a, b) {
    const ka = _h2hNormKeyV157(a);
    const kb = _h2hNormKeyV157(b);
    return [ka, kb].sort().join("__vs__");
  }

  function recordH2hMatchV157(account, matchInfo) {
    if (!account || !matchInfo) return false;
    if (!account.h2hRecords || typeof account.h2hRecords !== "object") account.h2hRecords = {};
    const nameA = normalizeFighterNameV122(matchInfo.nameA || "선수A");
    const nameB = normalizeFighterNameV122(matchInfo.nameB || "선수B");
    if (!nameA || !nameB) return false;
    const keyA = _h2hNormKeyV157(nameA);
    const keyB = _h2hNormKeyV157(nameB);
    const pk = _h2hPairKeyV157(keyA, keyB);
    if (!Array.isArray(account.h2hRecords[pk])) account.h2hRecords[pk] = [];
    const mKey = normalizeFinishMethodV157(matchInfo.method || "DEC");
    const rNum = Number(matchInfo.round) || 1;
    const cSec = Math.max(0, Math.floor(Number(matchInfo.clockSec) || 0));
    const clkTxt = mKey === "DEC" ? "DEC" : `R${rNum} ${Math.floor(cSec / 60)}:${String(cSec % 60).padStart(2, "0")}`;
    const entry = {
      ts: Number(matchInfo.ts) || Date.now(),
      weekKey: String(matchInfo.weekKey || ""),
      mode: String(matchInfo.mode || "BB_LIVE"),
      winnerKey: matchInfo.winnerSide === "B" ? keyB : keyA,
      winnerName: matchInfo.winnerSide === "B" ? nameB : nameA,
      loserKey: matchInfo.winnerSide === "B" ? keyA : keyB,
      loserName: matchInfo.winnerSide === "B" ? nameA : nameB,
      method: mKey,
      round: rNum,
      clockSec: cSec,
      clockTxt: clkTxt,
      isAiRookie: Boolean(matchInfo.isAiRookie),
      stats: matchInfo.stats || { sigA: 0, sigB: 0, tdA: 0, tdB: 0, ctrlA: 0, ctrlB: 0, kdA: 0, kdB: 0 }
    };
    const arr = account.h2hRecords[pk];
    arr.unshift(entry);
    if (arr.length > H2H_MAX_MATCHES_PER_PAIR_V157) arr.length = H2H_MAX_MATCHES_PER_PAIR_V157;
    const keys = Object.keys(account.h2hRecords);
    if (keys.length > H2H_MAX_PAIRS_V157) {
      keys.sort((x, y) => {
        const ax = (account.h2hRecords[x] && account.h2hRecords[x][0] && account.h2hRecords[x][0].ts) || 0;
        const ay = (account.h2hRecords[y] && account.h2hRecords[y][0] && account.h2hRecords[y][0].ts) || 0;
        return ay - ax;
      });
      keys.slice(H2H_MAX_PAIRS_V157).forEach(oldK => { delete account.h2hRecords[oldK]; });
    }
    return true;
  }

  function getH2hSummaryV157(account, fighterA, fighterB) {
    const empty = { total: 0, winsA: 0, winsB: 0, byMethod: { KO: 0, SUB: 0, TKO: 0, DEC: 0 }, matches: [] };
    if (!account || !account.h2hRecords || !fighterA || !fighterB) return empty;
    const keyA = _h2hNormKeyV157(fighterA);
    const keyB = _h2hNormKeyV157(fighterB);
    const pk = _h2hPairKeyV157(keyA, keyB);
    const list = account.h2hRecords[pk];
    if (!Array.isArray(list) || !list.length) return empty;
    let winsA = 0, winsB = 0;
    const byMethod = { KO: 0, SUB: 0, TKO: 0, DEC: 0 };
    for (const m of list) {
      if (!m) continue;
      if (m.winnerKey === keyA) winsA++;
      else if (m.winnerKey === keyB) winsB++;
      const mk = normalizeFinishMethodV157(m.method);
      byMethod[mk] = (byMethod[mk] || 0) + 1;
    }
    return { total: list.length, winsA, winsB, byMethod, matches: list.slice() };
  }

  function closeH2hModalV157() {
    if (typeof document === "undefined") return;
    const el = document.getElementById("bnbc-v165-h2h-modal");
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  function openH2hModalV157(nameA, nameB) {
    if (typeof document === "undefined") return;
    closeH2hModalV157();
    const nA = normalizeFighterNameV122(nameA || "선수A");
    const nB = normalizeFighterNameV122(nameB || "선수B");
    const me = getMe();
    const sum = getH2hSummaryV157(me, nA, nB);
    const wrap = document.createElement("div");
    wrap.id = "bnbc-v165-h2h-modal";
    wrap.className = "mma-h2h-backdrop-v165";
    wrap.innerHTML = `<div class="mma-h2h-modal-v165" role="dialog" aria-modal="true" aria-label="상대전적 및 상세결과">
      <div class="mma-card-head" style="margin-bottom:8px;">
        <div>
          <strong style="font-size:1rem;">${esc(nA)} vs ${esc(nB)}</strong>
          <div class="c-muted" style="font-size:0.74rem;">상대전적: <strong style="color:#fde68a;">${sum.winsA}승 ${sum.winsB}패</strong> (총 ${sum.total}전)</div>
        </div>
        <button type="button" class="mma-btn sm" id="bnbc-v165-h2h-close">닫기</button>
      </div>
      <div class="mma-h2h-summary-v165">
        <div class="mma-h2h-stat-v165"><div class="c-muted">KO</div><strong>${sum.byMethod.KO}</strong></div>
        <div class="mma-h2h-stat-v165"><div class="c-muted">SUB</div><strong>${sum.byMethod.SUB}</strong></div>
        <div class="mma-h2h-stat-v165"><div class="c-muted">TKO</div><strong>${sum.byMethod.TKO}</strong></div>
        <div class="mma-h2h-stat-v165"><div class="c-muted">DEC</div><strong>${sum.byMethod.DEC}</strong></div>
      </div>
      ${sum.matches.length ? sum.matches.map(m => {
        const s = m.stats || {};
        return `<div class="mma-h2h-match-card-v165">
          <div class="mma-row" style="justify-content:space-between;">
            <strong>${esc(m.winnerName)} 승 <span class="mma-badge gold">${esc(m.method)}</span></strong>
            <span class="c-muted">${esc(m.clockTxt || "")} · ${esc(m.mode === "BB_LIVE" ? "BB LIVE" : (m.mode === "BB_SPARRING" ? "BB 스파링" : "평소 스파링"))}</span>
          </div>
          <div class="c-muted" style="margin-top:4px;">SIG ${s.sigA || 0}:${s.sigB || 0} · TD ${s.tdA || 0}:${s.tdB || 0} · CTRL ${s.ctrlA || 0}s:${s.ctrlB || 0}s · KD ${s.kdA || 0}:${s.kdB || 0}</div>
        </div>`;
      }).join("") : `<div class="c-muted" style="text-align:center;padding:18px 8px;">아직 두 선수의 공식·스파링 상대전적 기록이 없습니다.</div>`}
    </div>`;
    document.body.appendChild(wrap);
    wrap.addEventListener("click", (e) => { if (e.target === wrap) closeH2hModalV157(); });
    const closeBtn = document.getElementById("bnbc-v165-h2h-close");
    if (closeBtn) closeBtn.addEventListener("click", closeH2hModalV157);
    const onEsc = (e) => {
      if (e.key === "Escape") {
        closeH2hModalV157();
        document.removeEventListener("keydown", onEsc);
      }
    };
    document.addEventListener("keydown", onEsc);
  }

  function drawOctagonFrame(canvas, frame, elapsedSec, match) {
    if (!canvas || !canvas.getContext) return;
    const ctx = canvas.getContext("2d");
    const cw = canvas.width;
    const ch = canvas.height;
    const lw = 380, lh = 210;
    const dpr = 2; // v111: 2배 고해상도(760x420) 버퍼로 매끄럽고 선명한 곡선 픽셀 렌더링
    if (!drawOctagonFrame._buf) {
      drawOctagonFrame._buf = document.createElement("canvas");
      drawOctagonFrame._buf.width = lw * dpr;
      drawOctagonFrame._buf.height = lh * dpr;
    }
    const buf = drawOctagonFrame._buf;
    const bctx = buf.getContext("2d");
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bctx.imageSmoothingEnabled = true;
    bctx.imageSmoothingQuality = "high";

    const action = (frame && frame.actionType) || "IDLE";
    const actor = (frame && frame.actor) || "A";
    const position = (frame && frame.position) || "standing";
    const cageZone = (frame && frame.cageZone) || "center";
    const isCritical = Boolean(frame && (frame.isCritical || action === "CRITICAL" || action === "ROCKED" || action === "KNOCKDOWN"));
    const isGroundState = ["ground", "guard", "half_guard", "mount", "back", "submission", "gnp"].includes(position) || action === "GNP" || action === "SUB";
    const isCageState = ["cage", "clinch_cage", "wall_wrestle"].includes(position) || cageZone !== "center";
    const isStrike = ["JAB","CROSS","HOOK","UPPERCUT","SPIN_BACKFIST","LOW_KICK","MIDDLE_KICK","HIGH_KICK","KNEE","FLYING_KNEE","ELBOW","GNP","CRITICAL","ROCKED"].includes(action);
    const isHeavyHit = isCritical || (isStrike && ((frame && frame.damage) || 0) >= 6);
    const tickAge = Math.max(0, elapsedSec - ((frame && frame.tSec) || 0));

    // 카메라 쉐이크 (강타/치명타/케이지 충돌 순간!)
    let shakeX = 0, shakeY = 0;
    if (isHeavyHit && tickAge < 0.55) {
      const mag = (1 - tickAge / 0.55) * (isCritical ? 6 : 3.5);
      shakeX = Math.round(Math.sin(elapsedSec * 95) * mag);
      shakeY = Math.round(Math.cos(elapsedSec * 115) * mag);
    } else if (isCageState && tickAge < 0.45) {
      shakeX = Math.round(Math.sin(elapsedSec * 70) * 2);
    }

    bctx.save();
    bctx.translate(shakeX, shakeY);
    const arenaThemeV164 = getArenaThemeV164(match, viewerState && viewerState.mode);
    drawPixelOctagonArena(bctx, lw, lh, elapsedSec, arenaThemeV164);
    bctx.imageSmoothingEnabled = false; // v165: 도트 스프라이트 선명도 강화

    // v98: LEFT = RED (#ef4444), RIGHT = BLUE (#3b82f6)
    const fA = (match && match.sideA && match.sideA.fighter) || { id: "A", name: "RED", flag: "🇰🇷", countryColor: "#dc2626" };
    const fB = (match && match.sideB && match.sideB.fighter) || { id: "B", name: "BLUE", flag: "🇺🇸", countryColor: "#2563eb" };
    const appA = generatePixelAppearance(fA, "A");
    const appB = generatePixelAppearance(fB, "B", appA);

    // v113: Smooth lerp for real arenaX / arenaY / nearCage physical movement
    if (!drawOctagonFrame._pos) drawOctagonFrame._pos = { cx: lw / 2, baseY: 148, pressGlow: 0 };
    const fArenaX = (frame && typeof frame.arenaX === "number") ? frame.arenaX : (cageZone === "left" ? -0.78 : (cageZone === "right" ? 0.78 : 0));
    const fArenaY = (frame && typeof frame.arenaY === "number") ? frame.arenaY : (cageZone === "top" ? -0.72 : 0);
    const fNearCage = (frame && frame.nearCage && frame.nearCage !== "NONE") ? String(frame.nearCage) : (isCageState ? String(cageZone).toUpperCase() : "NONE");
    const _tcV164 = resolveCageTargetCoordsV164({ lw, fArenaX, fArenaY, isCageState: isCageState && !isFinish && !complete });
    const targetCx = _tcV164.targetCx;
    const targetBy = _tcV164.targetBy;
    drawOctagonFrame._pos.cx += (targetCx - drawOctagonFrame._pos.cx) * 0.16;
    drawOctagonFrame._pos.baseY += (targetBy - drawOctagonFrame._pos.baseY) * 0.16;
    drawOctagonFrame._pos.pressGlow += ((fNearCage !== "NONE" ? 1 : 0) - drawOctagonFrame._pos.pressGlow) * 0.18;
    let cx = Math.round(drawOctagonFrame._pos.cx);
    let baseY = Math.round(drawOctagonFrame._pos.baseY);
    if (fNearCage !== "NONE" || isCageState) {
      // v118: 매트 밖으로 삐져나오지 않는 은은한 케이지 레일 글로우
      bctx.save();
      const pulseA = 0.16 + Math.sin(elapsedSec * 14) * 0.06;
      bctx.fillStyle = `rgba(251,191,36,${pulseA.toFixed(3)})`;
      // v165: 실제 철망이 위치한 상단(위쪽) 케이지 펜스 하이라이트
      bctx.fillRect(cx - 72, 34, 144, 10);
      bctx.restore();
    }

    const complete = isPlaybackComplete();
    const winnerSide = (match && match.result && match.result.winner) || "DRAW";
    const methodStr = String((match && match.result && match.result.method) || "").toUpperCase();
    const isFinish = methodStr.includes("KO") || methodStr.includes("TKO") || methodStr.includes("SUB");
    const isClose = isGroundState || ["CLINCH", "TAKEDOWN", "SUB", "GNP", "SPRAWL"].includes(action);

    const phase = isCritical && tickAge < 0.08 ? Math.floor(elapsedSec) : elapsedSec * 1.6;
    const physA = computeFighterPhysique(appA);
    const physB = computeFighterPhysique(appB);
    const reachSpacingBonus = Math.round((physA.reachExtraPx + physB.reachExtraPx) * 0.35);
    let dist = 54 + Math.sin(phase * 1.3) * 10 + Math.round(reachSpacingBonus * 0.5);
    if (isGroundState) dist = 8;
    else if (isStrike) dist = Math.max(21, 25 + reachSpacingBonus);
    else if (isClose) dist = 16;
    if (complete && isFinish) dist = 44;

    const lunge = isStrike && !isGroundState ? 6 : 0;
    const ax = cx - dist + (actor === "A" ? lunge : 0);
    const bx = cx + dist - (actor === "B" ? lunge : 0);
    // v118: 두 선수 모두 그림자 타원 정중앙/바닥 기준선(baseY)에 발바닥 고정(공중 부양 방지)
    const ay = isGroundState ? baseY + (actor === "A" ? -4 : 4) : baseY;
    const by = isGroundState ? baseY + (actor === "B" ? -4 : 4) : baseY;

    let poseA = "IDLE", poseB = "IDLE";
    let flashA = false, flashB = false;

    let drawAxV157 = ax, drawBxV157 = bx;
    let drawAyV157 = ay, drawByV157 = by;
    if (complete) {
      // v165: 피니시/판정 완료 시 캔버스 중앙 안전한 좌표로 클램프 (잘림 방지)
      const midX = Math.round(lw * 0.5);
      if (winnerSide === "A") {
        drawAxV157 = Math.max(66, Math.min(lw - 66, midX - 28));
        drawBxV157 = Math.max(82, Math.min(lw - 82, midX + 74));
        drawAyV157 = baseY; drawByV157 = baseY;
        poseA = "WIN_CELEBRATE"; poseB = isFinish ? "KO_DOWN" : "IDLE";
      } else {
        drawBxV157 = Math.max(66, Math.min(lw - 66, midX + 28));
        drawAxV157 = Math.max(82, Math.min(lw - 82, midX - 74));
        drawAyV157 = baseY; drawByV157 = baseY;
        poseA = isFinish ? "KO_DOWN" : "IDLE"; poseB = "WIN_CELEBRATE";
      }
    } else if (isGroundState) {
      // 그라운드: 하단 수평 누움(GROUND_BOT) + 상단 파운딩/서브미션(GROUND_TOP/SUB)
      if (actor === "A") {
        poseA = action === "SUB" ? "SUB" : "GROUND_TOP";
        poseB = "GROUND_BOT";
        flashB = tickAge < 0.16 && (frame.damage || 0) > 0;
      } else {
        poseB = action === "SUB" ? "SUB" : "GROUND_TOP";
        poseA = "GROUND_BOT";
        flashA = tickAge < 0.16 && (frame.damage || 0) > 0;
      }
    } else {
      // v114: 해설 이벤트 즉시 1:1 모션 + 1.35초 주기 다채로운 실제 공방/방어/회피/페인트/클린치 전환 (중복 0건, 정지 0건)
      let liveAction = action;
      let liveDef = null;
      let liveActor = actor;
      const microPairs = [
        ["JAB", "SLIP"],
        ["CROSS", "PARRY"],
        ["LOW_KICK", "SHIN_CHECK"],
        ["HOOK", "WEAVE"],
        ["FEINT", "BACKSTEP"],
        ["BODY_KICK", "KICK_CATCH"],
        ["UPPERCUT", "PULL_BACK"],
        ["ELBOW", "GUARD"],
        ["CLINCH", "CLINCH"],
        ["KNEE", "GUARD"],
        ["TAKEDOWN", "SPRAWL"],
        ["CALF_KICK", "SHIN_CHECK"],
        ["HIGH_KICK", "PULL_BACK"],
        ["SPIN_BACKFIST", "WEAVE"],
        ["MIDDLE_KICK", "PARRY"],
        ["JAB", "GUARD"],
        ["CROSS", "SLIP"],
        ["HOOK", "PULL_BACK"],
        ["FOOTWORK", "FEINT"],
        ["FLYING_KNEE", "BACKSTEP"]
      ];
      if (tickAge > 1.35 && (!action || action === "IDLE" || action === "STEP" || action === "FOOTWORK" || tickAge > 1.85)) {
        const slot = Math.floor(elapsedSec / 1.35);
        const pair = microPairs[slot % microPairs.length];
        liveAction = pair[0];
        liveDef = pair[1];
        liveActor = (slot % 2 === 0) ? "A" : "B";
      }
      const strikePose = liveAction === "CRITICAL" ? "HOOK" : (liveAction === "ROCKED" ? "CROSS" : (liveAction === "IDLE" ? "FOOTWORK" : liveAction));
      const microStrike = ["JAB","CROSS","HOOK","UPPERCUT","SPIN_BACKFIST","LOW_KICK","CALF_KICK","MIDDLE_KICK","BODY_KICK","HIGH_KICK","KNEE","FLYING_KNEE","ELBOW"].includes(strikePose);
      const defPose = liveDef || (isCritical ? "KO_DOWN" : (strikePose === "RESPECT" ? "RESPECT" : (microStrike || isStrike ? "GUARD" : (strikePose === "TAKEDOWN" ? "SPRAWL" : "FOOTWORK"))));
      if (liveActor === "A") {
        poseA = strikePose;
        poseB = defPose;
        flashB = isStrike && tickAge < 0.18 && (frame.damage || 0) > 0;
      } else {
        poseB = strikePose;
        poseA = defPose;
        flashA = isStrike && tickAge < 0.18 && (frame.damage || 0) > 0;
      }
    }

    // 치명타 배경 플래시
    if (!complete && isCritical && tickAge < 0.18) {
      bctx.fillStyle = "rgba(239, 68, 68, 0.22)";
      bctx.fillRect(0, 0, lw, lh);
    }

    const choreoEng = (typeof window !== "undefined" && window.MMAChoreoEngine) ? window.MMAChoreoEngine : null;
    const phase01 = Math.max(0, Math.min(1, tickAge / 1.4));
    const actSample = (choreoEng && frame && frame.moveId)
      ? choreoEng.sampleMotionPose(frame.moveId, phase01, actor === "A" ? physA : physB)
      : null;
    const defReaction = (choreoEng && frame) ? choreoEng.resolveDefenseReaction(frame) : null;
    const grPosObj = (choreoEng && isGroundState && frame && frame.groundPos) ? choreoEng.resolveGroundPosition(frame.groundPos) : null;
    const subLockObj = (choreoEng && frame && frame.subLock) ? choreoEng.resolveSubmissionLock(frame.subLock) : null;
    const optsA = actor === "A"
      ? { choreoSample: actSample, bleed: (frame && frame.bleedA) || 0, sweat: (frame && frame.stA < 55) ? 1 : 0, groundPos: grPosObj, subLock: subLockObj }
      : { reaction: defReaction, bleed: (frame && frame.bleedA) || 0, sweat: (frame && frame.stA < 55) ? 1 : 0, groundPos: grPosObj, subLock: subLockObj };
    const optsB = actor === "B"
      ? { choreoSample: actSample, bleed: (frame && frame.bleedB) || 0, sweat: (frame && frame.stB < 55) ? 1 : 0, groundPos: grPosObj, subLock: subLockObj }
      : { reaction: defReaction, bleed: (frame && frame.bleedB) || 0, sweat: (frame && frame.stB < 55) ? 1 : 0, groundPos: grPosObj, subLock: subLockObj };

    // 7대 서브미션 락 오라 표시
    if (subLockObj && !complete) {
      bctx.save();
      bctx.strokeStyle = subLockObj.color || "#ef4444";
      bctx.lineWidth = 2.2;
      bctx.beginPath();
      bctx.arc(cx, baseY + 4, 24 + Math.sin(elapsedSec * 12) * 3, 0, Math.PI * 2);
      bctx.stroke();
      bctx.restore();
    }

    if (complete) {
      // v165: 쓰러진 선수 먼저, 중앙 픽셀 심판 + 승자 손 들기 연출
      if (winnerSide === "A") {
        drawPixelFighter(bctx, drawBxV157, drawByV157, appB, poseB, -1, phase + 1.2, false, false, optsB);
        drawPixelRefereeV157(bctx, drawAxV157 + 26, baseY, phase, "LEFT");
        drawPixelFighter(bctx, drawAxV157, drawAyV157, appA, poseA, 1, phase, false, true, optsA);
      } else {
        drawPixelFighter(bctx, drawAxV157, drawAyV157, appA, poseA, 1, phase, false, false, optsA);
        drawPixelRefereeV157(bctx, drawBxV157 - 26, baseY, phase, "RIGHT");
        drawPixelFighter(bctx, drawBxV157, drawByV157, appB, poseB, -1, phase + 1.2, false, true, optsB);
      }
    } else if (actor === "A") {
      drawPixelFighter(bctx, drawBxV157, drawByV157, appB, poseB, -1, phase + 1.2, flashB, false, optsB);
      drawPixelFighter(bctx, drawAxV157, drawAyV157, appA, poseA, 1, phase, flashA, false, optsA);
    } else {
      drawPixelFighter(bctx, drawAxV157, drawAyV157, appA, poseA, 1, phase, flashA, false, optsA);
      drawPixelFighter(bctx, drawBxV157, drawByV157, appB, poseB, -1, phase + 1.2, flashB, false, optsB);
    }

    // 임팩트 픽셀 스타 / 스파크 / 충격파 링 / 땀방울
    if (!complete && isStrike && (frame.damage || 0) > 0 && tickAge < 0.85) {
      const defPhys = actor === "A" ? physB : physA;
      const ix = actor === "A" ? bx - 5 : ax + 5;
      const iy = Math.round(baseY + 19 - 39 * defPhys.heightScale);
      // 충격파 링
      const ringR = Math.round(4 + tickAge * 18);
      bctx.strokeStyle = `rgba(251,191,36,${Math.max(0, 0.85 - tickAge)})`;
      bctx.lineWidth = 2;
      bctx.beginPath();
      bctx.arc(ix, iy, ringR, 0, Math.PI * 2);
      bctx.stroke();
      // 스파크 & 땀방울
      for (let i = 0; i < 8; i++) {
        const ang = (Math.PI * 2 * i) / 8 + elapsedSec * 3;
        const rad = 5 + (tickAge * 20) % 14;
        bctx.fillStyle = i % 3 === 0 ? "#fbbf24" : (i % 3 === 1 ? "#38bdf8" : "#ffffff");
        bctx.fillRect(Math.round(ix + Math.cos(ang) * rad), Math.round(iy + Math.sin(ang) * rad), 2, 2);
      }
    }

    // v167: 약점 공략 시 은은한 VFX (링 + 미세 골드/시안 스파크 + 틈 포착) + 경량 히트박스 저장
    drawOctagonFrame._lastHitboxes = {
      lw: lw,
      lh: lh,
      a: { x: drawAxV157 - 20, y: drawAyV157 - 36, w: 40, h: 60, fighter: fA },
      b: { x: drawBxV157 - 20, y: drawByV157 - 36, w: 40, h: 60, fighter: fB }
    };
    if (!complete && typeof window !== "undefined" && window.MMACoachV167 && match) {
      const _mid167 = match.matchId || "live";
      const _stA167 = window.MMACoachV167.getCornerStateV167(_mid167, "A", elapsedSec);
      const _stB167 = window.MMACoachV167.getCornerStateV167(_mid167, "B", elapsedSec);
      if (_stA167 && _stA167.exploited) {
        window.MMACoachV167.drawExploitVfxV167(bctx, drawBxV157, drawByV157, elapsedSec);
      }
      if (_stB167 && _stB167.exploited) {
        window.MMACoachV167.drawExploitVfxV167(bctx, drawAxV157, drawAyV157, elapsedSec);
      }
    }

    bctx.restore();

    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(buf, 0, 0, cw, ch);

    // v114: 이름표는 항상 캐릭터 발바닥 그림자 아래쪽 고정 (머리/얼굴/몸통 가림 0px)
    const footAY = ay + 21; // drawPixelFighter 발바닥 기준선
    const footBY = by + 21;
    let tagAX = isGroundState ? Math.max(58, cx - 64) : ax;
    let tagBX = isGroundState ? Math.min(lw - 58, cx + 64) : bx;
    // 이름표 간 가로 충돌 방지 (최소 92px 이격)
    const minSep = 92;
    if (Math.abs(tagBX - tagAX) < minSep) {
      const mid = (tagAX + tagBX) / 2;
      tagAX = Math.max(54, mid - minSep / 2);
      tagBX = Math.min(lw - 54, mid + minSep / 2);
    }
    let tagAY = Math.min(lh - 18, Math.max(footAY + 9, baseY + 30));
    let tagBY = Math.min(lh - 18, Math.max(footBY + 9, baseY + 30));
    // 그라운드/케이지 벽면 밀착 시 미세 2단 오프셋으로 이름표 상호 겹침 차단
    if ((isGroundState && Math.abs(tagBX - tagAX) < 110) || Math.abs(tagBX - tagAX) < 92) {
      tagBY = Math.min(lh - 12, tagAY + 14);
    }
    drawOctagonFrame._lastOverlay = {
      axPct: (tagAX / lw) * 100,
      ayPct: (tagAY / lh) * 100,
      bxPct: (tagBX / lw) * 100,
      byPct: (tagBY / lh) * 100,
      nameA: `${fA.flag ? fA.flag + " " : ""}${normalizeFighterNameV122(fA.name || "RED")}`,
      nameB: `${fB.flag ? fB.flag + " " : ""}${normalizeFighterNameV122(fB.name || "BLUE")}`,
      callout: complete
        ? (() => {
            const _resV157 = (match && match.result) || {};
            const _mKey = normalizeFinishMethodV157(_resV157.method || (frame && frame.method) || "DEC");
            const _wName = normalizeFighterNameV122((winnerSide === "A" ? fA.name : fB.name) || _resV157.winnerName || "승자");
            const _rn = Number(_resV157.finishRound || _resV157.round || (frame && frame.round) || (match && match.totalRounds) || 1);
            const _cs = Math.max(0, Math.floor(Number(_resV157.finishClockSec || _resV157.clockSec || (frame && frame.clockSec) || 0)));
            const _ft = _mKey === "DEC" ? "DEC" : `R${_rn} ${Math.floor(_cs / 60)}:${String(_cs % 60).padStart(2, "0")} ${_mKey}`;
            return `WINNER · ${_wName} · ${_ft}`;
          })()
        : ((frame && frame.callout) || ""),
      hasReferee: Boolean(complete),
      isFinishBanner: Boolean(complete),
      finishCommentary: complete ? buildFinishCommentaryV157(match, frame) : "",
      isCritical: complete ? false : Boolean(frame && frame.isCritical),
      position: (frame && frame.position) || "standing",
      cageZone: (frame && frame.cageZone) || "center",
      nearCage: (frame && frame.nearCage && frame.nearCage !== "NONE") ? String(frame.nearCage) : (isCageState ? String(cageZone).toUpperCase() : "NONE"),
      crowdLevel: (frame && typeof frame.crowdLevel === "number") ? frame.crowdLevel : 0,
      comboStep: (frame && frame.comboStep) || 0,
      faceA: (frame && frame.faceA) || (flashA ? "WINCE" : (complete && winnerSide === "A" ? "VICTORY" : (complete && isFinish && winnerSide === "B" ? "KO_OUT" : "FIERCE"))),
      faceB: (frame && frame.faceB) || (flashB ? "WINCE" : (complete && winnerSide === "B" ? "VICTORY" : (complete && isFinish && winnerSide === "A" ? "KO_OUT" : "FIERCE"))),
      posLabel: (frame && frame.pos) || "스탠딩 거리전"
    };
  }

  function formatLogHtmlV97(text, match) {
    let html = escapeHtmlV97(text || "");
    // 타임스탬프 강조
    html = html.replace(/\[(\d+R\s+\d{2}:\d{2}|\d{2}:\d{2})\]/g, '<span class="log-ts">[$1]</span>');
    // 코너 A/B 이름 하이라이트
    const nameA = (match && match.sideA && match.sideA.fighter && match.sideA.fighter.name) || "";
    const nameB = (match && match.sideB && match.sideB.fighter && match.sideB.fighter.name) || "";
    if (nameA) {
      const escA = escapeHtmlV97(nameA).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      html = html.replace(new RegExp(escA, "g"), `<span class="log-corner-a">${escapeHtmlV97(nameA)}</span>`);
    }
    if (nameB) {
      const escB = escapeHtmlV97(nameB).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      html = html.replace(new RegExp(escB, "g"), `<span class="log-corner-b">${escapeHtmlV97(nameB)}</span>`);
    }
    // KO / 서브미션 / 시그니처 하이라이트
    html = html.replace(/(KO\s*\/\s*TKO|TKO|KO|결정적 순간!|폭발적으로|정통으로 꽂힙니다!!)/g, '<span class="log-hl-ko">$1</span>');
    html = html.replace(/(탭아웃!!|서브미션|그립을 깊숙이 잠급니다!|승리)/g, '<span class="log-hl-sub">$1</span>');
    return html.replace(/\n/g, "<br>");
  }

  function syncLogToElapsed(elapsedSec) {
    if (!containerEl || !isViewerTabV105(activeSubTab)) return;
    const box = containerEl.querySelector("#mma-live-log");
    const metaEl = containerEl.querySelector("#mma-log-meta");
    if (!box) return;
    const tl = viewerState.timeline || [];
    if (!tl.length) return;

    let visibleCount = 0;
    let totalChars = 0;
    for (let i = 0; i < tl.length; i++) {
      if (tl[i].tSec <= elapsedSec + 0.01) {
        visibleCount = i + 1;
        totalChars += (tl[i].text || "").length;
      } else break;
    }
    if (metaEl) {
      const pct = Math.min(100, Math.round((elapsedSec / (viewerState.durationSec || 900)) * 100));
      metaEl.textContent = isPlaybackComplete()
        ? `중계 완료 · ${visibleCount}/${tl.length} 이벤트 · 총 ${totalChars.toLocaleString()}자`
        : `LIVE ${pct}% · ${visibleCount}/${tl.length} 이벤트 · 누적 ${totalChars.toLocaleString()}자 (결과 비공개)`;
    }
    if (visibleCount === renderedLogCount) return;
    if (renderedLogCount < 0 || visibleCount < renderedLogCount) {
      box.innerHTML = "";
      renderedLogCount = 0;
    }
    const match = viewerState.match;
    for (let i = renderedLogCount; i < visibleCount; i++) {
      const ev = tl[i];
      const div = document.createElement("div");
      const cls = ev.kind || classifyLogLine(ev.text || "");
      div.className = `mma-log-line ${cls}`;
      let badgePrefix = "";
      if (ev.phase === "DIALOGUE" || /^\[대사\]/.test(ev.text || "")) {
        div.className = "mma-log-line dialogue mma-dialogue-line-v118";
        badgePrefix = `<span class="mma-dialogue-badge-v118${ev.outcome === "COACH_CALL" ? " coach" : ""}">${ev.outcome === "COACH_CALL" ? "관장 호출" : "대사"}</span> `;
      } else if (ev.tag === "POST_FIGHT" || ev.tag === "VICTORY" || ev.phase === "POST_FIGHT" || cls === "victory" || cls === "result") badgePrefix = '<span class="mma-log-badge victory">VICTORY</span> ';
      else if (ev.tag === "TRASH" || cls === "trash") badgePrefix = '<span class="mma-log-badge trash">트래쉬토크</span> ';
      else if (ev.tag === "RESPECT" || cls === "respect") badgePrefix = '<span class="mma-log-badge respect">리스펙트</span> ';
      else if (ev.tag === "CORNER" || cls === "corner") badgePrefix = '<span class="mma-log-badge corner">코너 교신</span> ';
      else if (/강철 멘탈|침착하게|평정심|위기를 버텨|클러치/.test(ev.text || "")) badgePrefix = '<span class="mma-log-badge clutch">강철 멘탈!</span> ';
      else if (/동요|흔들립니다|흥분|무리한 난타|평정심을 잃/.test(ev.text || "")) badgePrefix = '<span class="mma-log-badge tilt">심리전 동요!</span> ';
      div.innerHTML = badgePrefix + formatLogHtmlV97(ev.text || "", match);
      box.appendChild(div);
    }
    renderedLogCount = visibleCount;
    box.scrollTop = box.scrollHeight;
  }

  function updateViewerDom() {
    if (!containerEl || !isViewerTabV105(activeSubTab)) return;
    const canvas = containerEl.querySelector("#mma-octagon-canvas");
    const roundEl = containerEl.querySelector("#mma-oct-round");
    const clockEl = containerEl.querySelector("#mma-oct-clock-txt");
    const posEl = containerEl.querySelector("#mma-oct-pos");
    const tickerEl = containerEl.querySelector("#mma-oct-ticker");
    const hpAEl = containerEl.querySelector("#mma-hp-a");
    const hpBEl = containerEl.querySelector("#mma-hp-b");
    const stAEl = containerEl.querySelector("#mma-st-a");
    const stBEl = containerEl.querySelector("#mma-st-b");
    try {
      ensureHudStyleV211();
      const _readPct = (el) => { const m = el && el.style && el.style.width ? parseFloat(el.style.width) : 100; return Number.isFinite(m) ? Math.max(0, Math.min(100, Math.round(m))) : 100; };
      const _fa211 = viewerState.match && viewerState.match.sideA ? viewerState.match.sideA.fighter : null;
      const _fb211 = viewerState.match && viewerState.match.sideB ? viewerState.match.sideB.fighter : null;
      const _cb211 = (typeof window !== "undefined") ? (window.MMACombat || window.MMACombatEngine) : null;
      const _thA = (_cb211 && typeof _cb211.getRageThresholdPctV211 === "function") ? _cb211.getRageThresholdPctV211(_fa211, _fb211) : 10;
      const _thB = (_cb211 && typeof _cb211.getRageThresholdPctV211 === "function") ? _cb211.getRageThresholdPctV211(_fb211, _fa211) : 10;
      const _hpAp = _readPct(hpAEl), _hpBp = _readPct(hpBEl), _stAp = _readPct(stAEl), _stBp = _readPct(stBEl);
      const _tHpA = containerEl.querySelector("#mma-tip-hp-a"), _tHpB = containerEl.querySelector("#mma-tip-hp-b");
      const _tStA = containerEl.querySelector("#mma-tip-st-a"), _tStB = containerEl.querySelector("#mma-tip-st-b");
      if (_tHpA) _tHpA.innerHTML = `<strong>HP / 체력 (${_hpAp}%)</strong><br>유효타·강타·그라운드 파운딩·서브미션 압박 시 감소합니다. 기준 <strong>${_thA}% 이하</strong> 도달 시 <strong>레이지 모드</strong>가 발동합니다.`;
      if (_tHpB) _tHpB.innerHTML = `<strong>HP / 체력 (${_hpBp}%)</strong><br>유효타·강타·그라운드 파운딩·서브미션 압박 시 감소합니다. 기준 <strong>${_thB}% 이하</strong> 도달 시 <strong>레이지 모드</strong>가 발동합니다.`;
      if (_tStA) _tStA.innerHTML = `<strong>스태미너 / 기력 (${_stAp}%)</strong><br>타격 시도·테이크다운·그래플링 공방·탈출 시 소모되며, 클린치·휴식·라운드 전환 시 회복됩니다. 낮아지면 위력·방어력이 저하됩니다.`;
      if (_tStB) _tStB.innerHTML = `<strong>스태미너 / 기력 (${_stBp}%)</strong><br>타격 시도·테이크다운·그래플링 공방·탈출 시 소모되며, 클린치·휴식·라운드 전환 시 회복됩니다. 낮아지면 위력·방어력이 저하됩니다.`;
      const _rA = _hpAp > 0 && _hpAp <= _thA, _rB = _hpBp > 0 && _hpBp <= _thB;
      const _rbA = containerEl.querySelector("#mma-rage-a"), _rbB = containerEl.querySelector("#mma-rage-b");
      if (_rbA) { _rbA.style.display = _rA ? "inline-block" : "none"; _rbA.title = `레이지 모드 발동 중 · 기준 ${_thA}% 이하 (데미지 +18% · 피니쉬 +12% · TD/탈출 +10%)`; }
      if (_rbB) { _rbB.style.display = _rB ? "inline-block" : "none"; _rbB.title = `레이지 모드 발동 중 · 기준 ${_thB}% 이하 (데미지 +18% · 피니쉬 +12% · TD/탈출 +10%)`; }
      if (hpAEl && hpAEl.parentNode && hpAEl.parentNode.classList) hpAEl.parentNode.classList.toggle("mma-rage-hp-v211", _rA);
      if (hpBEl && hpBEl.parentNode && hpBEl.parentNode.classList) hpBEl.parentNode.classList.toggle("mma-rage-hp-v211", _rB);
      const _pA = containerEl.querySelector("#mma-kof-face-a"), _pB = containerEl.querySelector("#mma-kof-face-b");
      if (_pA && _pA.parentNode && _pA.parentNode.classList) _pA.parentNode.classList.toggle("mma-rage-portrait-v211", _rA);
      if (_pB && _pB.parentNode && _pB.parentNode.classList) _pB.parentNode.classList.toggle("mma-rage-portrait-v211", _rB);
    } catch (_e211) {}
    const wedEl = containerEl.querySelector("#mma-wed-countdown");

    const wed = getWedLiveClockState();
    if (wedEl) wedEl.textContent = wed.countdownLabel;

    if (viewerState.mode === "LIVE" && wed.isLive) {
      viewerState.elapsedSec = wed.elapsedSec;
    }

    const rInfo = mapElapsedToRound(viewerState.elapsedSec, getActiveRoundSecV105(viewerState.match), getActiveTotalRoundsV105(viewerState.match));
    const frame = getActiveViewerFrame(viewerState.elapsedSec);
    const complete = isPlaybackComplete();

    const _mRes = (viewerState.match && viewerState.match.result) ? viewerState.match.result : null;
    const _mMethod = String((_mRes && _mRes.method) || "").toUpperCase();
    const _isFinMatch = _mRes && (_mMethod.includes("KO") || _mMethod.includes("SUB") || _mMethod.includes("TKO"));
    const _rSecDisp = getActiveRoundSecV105(viewerState.match);
    const _finRound = (complete && _mRes && Number(_mRes.finishRound) >= 1) ? Number(_mRes.finishRound) : ((frame && frame.round) || rInfo.round);
    const _finClockTxt = (complete && _mRes && _mRes.finishTime)
      ? String(_mRes.finishTime)
      : fmtMMSS(Math.min(_rSecDisp, Math.max(0, Math.floor((frame && Number.isFinite(Number(frame.clockSec))) ? Number(frame.clockSec) : rInfo.clockSec))));
    const _roundDisp = (frame && frame.round && frame.tSec > 0) ? `R${frame.round}` : rInfo.label;
    const _clockDisp = complete
      ? (_isFinMatch ? `${_finClockTxt} / ${fmtMMSS(_rSecDisp)}` : `${fmtMMSS(_rSecDisp)} / ${fmtMMSS(_rSecDisp)}`)
      : ((frame && Number.isFinite(Number(frame.clockSec)) && frame.tSec > 0)
        ? (fmtMMSS(Math.min(_rSecDisp, Math.max(0, Math.floor(frame.clockSec)))) + " / " + fmtMMSS(_rSecDisp))
        : rInfo.clockText);
    const _finalLabel = _isFinMatch ? `FINAL · R${_finRound} ${_finClockTxt}` : `FINAL · R${_finRound}`;
    const _finalPosBadge = _isFinMatch ? (_mMethod.includes("SUB") ? "SUB FINISH" : "KO/TKO FINISH") : "VICTORY";
    if (roundEl) roundEl.textContent = complete ? _finalLabel : ((viewerState.mode === "LIVE" && wed.isLive ? "● LIVE · " : "● LIVE 재생 · ") + _roundDisp);
    if (clockEl) clockEl.textContent = _clockDisp;
    if (posEl) posEl.textContent = complete ? _finalPosBadge : ((frame.tag === "POST_FIGHT" || frame.tag === "VICTORY") ? _finalPosBadge : (frame.pos || "스탠딩 거리전"));
    if (tickerEl) {
      const _rawTxtV157 = (frame.text || "").split("\n")[0];
      if (complete && viewerState.match) {
        const _finLineV157 = buildFinishCommentaryV157(viewerState.match, frame);
        const _baseFin180 = /KO|TKO|SUB|탭아웃|넉아웃|판정 발표/.test(_rawTxtV157) ? _rawTxtV157 : _finLineV157;
        const _upTxt180 = (viewerState.match.result && viewerState.match.result.upsetPenaltyText) ? ` | ${viewerState.match.result.upsetPenaltyText}` : "";
        tickerEl.textContent = _baseFin180 + _upTxt180;
      } else {
        tickerEl.textContent = _rawTxtV157;
      }
    }
    const hMove = containerEl.querySelector("#mma-v112-hud-move");
    const hCat = containerEl.querySelector("#mma-v112-hud-cat");
    const hDef = containerEl.querySelector("#mma-v112-hud-def");
    const hCnt = containerEl.querySelector("#mma-v112-hud-counters");
    if (hMove) hMove.textContent = complete ? _finalPosBadge : (frame.moveName || "탐색 스텝");
    if (hCat) hCat.textContent = complete ? "VICTORY" : ((frame.tag === "POST_FIGHT" || frame.tag === "VICTORY") ? "VICTORY" : (frame.category || "READY"));
    if (hDef) hDef.textContent = frame.defenseLabel || frame.defenseType || "가드 유지";
    if (hCnt && frame.statsSnap) {
      const ss = frame.statsSnap;
      const evA = ss.evadeA || 0, evB = ss.evadeB || 0;
      hCnt.textContent = `유효 ${ss.sigA || 0}:${ss.sigB || 0} · 회피 ${evA}:${evB} · TD ${ss.tdA || 0}:${ss.tdB || 0}`;
    }
    if (hpAEl) hpAEl.style.width = `${frame.hpA}%`;
    if (hpBEl) hpBEl.style.width = `${frame.hpB}%`;
    if (stAEl) stAEl.style.width = `${frame.stA}%`;
    if (stBEl) stBEl.style.width = `${frame.stB}%`;
    if (canvas) {
      drawOctagonFrame(canvas, frame, viewerState.elapsedSec, viewerState.match);
      if (typeof window !== "undefined" && window.MMACoachV167 && viewerState.match) {
        const _cp = document.getElementById("mma-coach-panel-v167");
        if (_cp) {
          const _side169 = _cp.getAttribute("data-side") || "A";
          const _mid169 = viewerState.match.matchId || "live";
          window.MMACoachV167.updateCoachHudDomV167(_mid169, _side169, viewerState.elapsedSec || 0);
          const _pfSlot = document.getElementById("mma-postfight-slot-v169");
          if (_pfSlot) {
            const _isFin169 = Boolean(viewerState.revealed || (viewerState.durationSec && viewerState.elapsedSec >= viewerState.durationSec - 0.05));
            const _hasCard = Boolean(_pfSlot.querySelector("#mma-postfight-v169"));
            if (_isFin169 && !_hasCard) {
              _pfSlot.innerHTML = window.MMACoachV167.renderPostFightReportHtmlV169(viewerState.match, _side169, true);
            } else if (!_isFin169 && _hasCard) {
              _pfSlot.innerHTML = "";
            }
          }
        }
      }
      const ov = drawOctagonFrame._lastOverlay;
      if (ov) {
        const tagA = containerEl.querySelector("#mma-tag-a");
        const tagB = containerEl.querySelector("#mma-tag-b");
        const callEl = containerEl.querySelector("#mma-oct-callout");
        const posChipEl = containerEl.querySelector("#mma-oct-pos-chip");
        if (tagA) {
          const fa = viewerState.match && viewerState.match.sideA ? viewerState.match.sideA.fighter : null;
          tagA.innerHTML = `${fa ? renderTierDotV110(fa.effectiveGrade || fa.grade, { hasBlackPot: hasBlackPotV110(fa), sm: true }) : ""}<span>${esc(ov.nameA)}</span>`;
          tagA.style.left = `${Math.max(12, Math.min(88, ov.axPct))}%`;
          tagA.style.top = `${Math.max(66, Math.min(93, ov.ayPct))}%`;
        }
        if (tagB) {
          const fb = viewerState.match && viewerState.match.sideB ? viewerState.match.sideB.fighter : null;
          tagB.innerHTML = `${fb ? renderTierDotV110(fb.effectiveGrade || fb.grade, { hasBlackPot: hasBlackPotV110(fb), sm: true }) : ""}<span>${esc(ov.nameB)}</span>`;
          tagB.style.left = `${Math.max(12, Math.min(88, ov.bxPct))}%`;
          tagB.style.top = `${Math.max(66, Math.min(93, ov.byPct))}%`;
        }
        if (callEl) {
          const isFin = Boolean(ov.isFinishBanner) || /WINNER|KO|TAP|SUB|DECISION/.test(ov.callout || "");
          const evAge = Math.max(0, (viewerState.elapsedSec || 0) - ((frame && frame.tSec) || 0));
          const showCall = Boolean(ov.callout) && (isFin || evAge < 1.8);
          callEl.textContent = showCall ? ov.callout : "";
          callEl.className = `mma-oct-callout${showCall ? " show" : ""}${ov.isCritical ? " critical" : (isFin ? " finish" : "")}`;
        }
        // v113: KOF Live Expression Portraits beside top health bars
        const fa = viewerState.match && viewerState.match.sideA ? viewerState.match.sideA.fighter : null;
        const fb = viewerState.match && viewerState.match.sideB ? viewerState.match.sideB.fighter : null;
        const faceAEl = containerEl.querySelector("#mma-kof-face-a");
        const faceBEl = containerEl.querySelector("#mma-kof-face-b");
        if (faceAEl && fa) {
          const kA = `${fa.id || fa.name}|${ov.faceA}`;
          if (kA !== _lastHudFaceKeyA) {
            const urlA = getFighterAvatarDataUrlV111(fa, { mode: "bust", corner: "A", w: 56, h: 56, expression: ov.faceA });
            if (urlA && faceAEl.getAttribute("src") !== urlA) faceAEl.setAttribute("src", urlA);
            _lastHudFaceKeyA = kA;
          }
        }
        if (faceBEl && fb) {
          const kB = `${fb.id || fb.name}|${ov.faceB}`;
          if (kB !== _lastHudFaceKeyB) {
            const urlB = getFighterAvatarDataUrlV111(fb, { mode: "bust", corner: "B", w: 56, h: 56, expression: ov.faceB });
            if (urlB && faceBEl.getAttribute("src") !== urlB) faceBEl.setAttribute("src", urlB);
            _lastHudFaceKeyB = kB;
          }
        }
        // v113: Combo hit counter badge
        const comboEl = containerEl.querySelector("#mma-kof-combo");
        if (comboEl) {
          const cs = Number(ov.comboStep || 0);
          if (cs >= 2) {
            comboEl.textContent = `${String(cs).padStart(2, "0")} HITS!`;
            comboEl.className = "mma-kof-combo show";
          } else {
            comboEl.className = "mma-kof-combo";
          }
        }
        // v113: Cage Pressure badge
        const cpEl = containerEl.querySelector("#mma-cage-pressure");
        if (cpEl) {
          const activeCp = Boolean(ov.nearCage && ov.nearCage !== "NONE");
          cpEl.className = `mma-cage-pressure${activeCp ? " show" : ""}`;
          cpEl.textContent = activeCp ? "CAGE PRESSURE" : "";
        }
        // v113: Crowd roar Lv.0~4 linked to MMAAudioEngine
        if (typeof window !== "undefined" && window.MMAAudioEngine && soundEnabled) {
          const key = `${frame.tSec || 0}:${ov.crowdLevel || 0}`;
          if (updateViewerDom._lastRoarKey !== key && (ov.crowdLevel || 0) >= 2) {
            updateViewerDom._lastRoarKey = key;
            try { window.MMAAudioEngine.triggerCrowd(ov.crowdLevel); } catch (_) {}
          }
        }
        // v117-Step2: FOUL warning/deduction banner & audio alert (respects mute toggle)
        const fEvt = frame && frame.event;
        let foulBanner = containerEl.querySelector("#mma-foul-banner-v117");
        if (!foulBanner && containerEl.querySelector(".mma-oct-stage")) {
          foulBanner = document.createElement("div");
          foulBanner.id = "mma-foul-banner-v117";
          foulBanner.className = "mma-foul-banner-v117";
          containerEl.querySelector(".mma-oct-stage").appendChild(foulBanner);
        }
        if (foulBanner) {
          if (fEvt && fEvt.phase === "FOUL") {
            const isDed = fEvt.outcome === "DEDUCTION";
            foulBanner.className = `mma-foul-banner-v117 show ${isDed ? "deduction" : "warning"}`;
            foulBanner.textContent = isDed
              ? `🚨 POINT DEDUCTION (-1점)! · ${fEvt.moveName || "반칙"}`
              : `⚠ FOUL · ${fEvt.moveName || "반칙"}! 심판 경고`;
            const fKey = `${fEvt.round}:${fEvt.timeSec}:${fEvt.moveId}`;
            if (soundEnabled && window.MMAAudioEngine && typeof window.MMAAudioEngine.playFoulAlert === "function" && updateViewerDom._lastFoulKey !== fKey) {
              updateViewerDom._lastFoulKey = fKey;
              try { window.MMAAudioEngine.playFoulAlert(isDed); } catch (_) {}
            }
          } else {
            foulBanner.className = "mma-foul-banner-v117";
          }
        }
        // v132: 판정/피니시/스킵/FINAL/VICTORY 도달 시 100% 스포일러 해제 + 타이머 정리
        const _v132Dur = viewerState.match
          ? (Number(viewerState.match.durationSec || viewerState.match.totalDuration) || (getActiveRoundSecV105(viewerState.match) * getActiveTotalRoundsV105(viewerState.match)) || 0)
          : 0;
        const _v132Done = Boolean(
          complete ||
          (frame && (
            frame.finished ||
            frame.tag === "VICTORY" ||
            frame.tag === "POST_FIGHT" ||
            frame.phase === "POST_FIGHT" ||
            frame.category === "VICTORY"
          )) ||
          (_v132Dur > 0 && frame && Number(frame.tSec || 0) >= _v132Dur - 0.5)
        );
        if (!isPlaybackFinishedV118 && _v132Done) {
          if (typeof stopViewerLoop === "function") { try { stopViewerLoop(); } catch (_) {} }
          revealMatchResultV118();
        }
        if (posChipEl) {
          const isGr = ["ground","guard","half_guard","mount","back","submission","gnp"].includes(ov.position);
          const isCg = ["cage","clinch_cage","wall_wrestle"].includes(ov.position) || ov.cageZone !== "center";
          posChipEl.textContent = ov.posLabel;
          posChipEl.className = `mma-oct-pos-chip${isGr ? " ground" : (isCg ? " cage" : "")}`;
        }
      }
    }

    // v99: UFC Broadcast-Style Live Stats Sync (zero spoiler, per-round filter)
    const snap = frame && frame.statsSnap;
    const totalRStats = (snap && snap.totalRounds) || (viewerState.match && viewerState.match.totalRounds) || 3;
    const setTxt = (id, val) => { const el = containerEl.querySelector(id); if (el) el.textContent = val; };
    const setBar = (idA, idB, vA, vB) => {
      const a = Math.max(0, Number(vA) || 0);
      const b = Math.max(0, Number(vB) || 0);
      const sum = a + b;
      const pctA = sum > 0 ? Math.round((a / sum) * 100) : 50;
      const pctB = sum > 0 ? (100 - pctA) : 50;
      const elA = containerEl.querySelector(idA);
      const elB = containerEl.querySelector(idB);
      if (elA) elA.style.width = `${pctA}%`;
      if (elB) elB.style.width = `${pctB}%`;
    };
    const pctStr = (l, att) => att > 0 ? `${Math.round((l / att) * 100)}%` : "0%";
    const emptyS = { sigLanded: 0, sigAtt: 0, totalLanded: 0, totalAtt: 0, head: 0, body: 0, leg: 0, tdLanded: 0, tdAtt: 0, ctrlSec: 0, subAtt: 0, kd: 0, evade: 0 };

    const activeFilter = statsRoundFilter;
    const pendingBox = containerEl.querySelector("#mma-ls-pending");
    const bodyBox = containerEl.querySelector("#mma-ls-body");

    containerEl.querySelectorAll("[data-act='statsRound']").forEach(btn => {
      const isAct = String(btn.dataset.rnd) === String(activeFilter);
      btn.classList.toggle("active", isAct);
    });

    let viewA = emptyS, viewB = emptyS, roundNotStarted = false;
    if (snap && snap.all && snap.byRound) {
      if (activeFilter === "ALL") {
        viewA = snap.all.A; viewB = snap.all.B;
      } else {
        const rr = Math.max(1, Math.min(totalRStats, Number(activeFilter) || 1));
        const rb = snap.byRound[rr];
        if (rb && rb.started) {
          viewA = rb.A; viewB = rb.B;
        } else {
          roundNotStarted = true;
        }
      }
    } else if (activeFilter !== "ALL") {
      roundNotStarted = true;
    }

    if (pendingBox && bodyBox) {
      if (roundNotStarted) {
        pendingBox.style.display = "block";
        pendingBox.textContent = `${activeFilter}R 진행 전 — 해당 라운드가 시작되면 실시간 집계됩니다.`;
        bodyBox.style.opacity = "0.28";
      } else {
        pendingBox.style.display = "none";
        bodyBox.style.opacity = "1";
      }
    }

    setTxt("#mma-ls-sig-a", `${viewA.sigLanded}/${viewA.sigAtt} (${pctStr(viewA.sigLanded, viewA.sigAtt)})`);
    setTxt("#mma-ls-sig-b", `${viewB.sigLanded}/${viewB.sigAtt} (${pctStr(viewB.sigLanded, viewB.sigAtt)})`);
    setBar("#mma-lsb-sig-a", "#mma-lsb-sig-b", viewA.sigLanded, viewB.sigLanded);

    setTxt("#mma-ls-tot-a", `${viewA.totalLanded}/${viewA.totalAtt}`);
    setTxt("#mma-ls-tot-b", `${viewB.totalLanded}/${viewB.totalAtt}`);
    setBar("#mma-lsb-tot-a", "#mma-lsb-tot-b", viewA.totalLanded, viewB.totalLanded);

    setTxt("#mma-ls-head-a", String(viewA.head));
    setTxt("#mma-ls-head-b", String(viewB.head));
    setBar("#mma-lsb-head-a", "#mma-lsb-head-b", viewA.head, viewB.head);

    setTxt("#mma-ls-body-a", String(viewA.body));
    setTxt("#mma-ls-body-b", String(viewB.body));
    setBar("#mma-lsb-body-a", "#mma-lsb-body-b", viewA.body, viewB.body);

    setTxt("#mma-ls-leg-a", String(viewA.leg));
    setTxt("#mma-ls-leg-b", String(viewB.leg));
    setBar("#mma-lsb-leg-a", "#mma-lsb-leg-b", viewA.leg, viewB.leg);

    setTxt("#mma-ls-td-a", `${viewA.tdLanded}/${viewA.tdAtt} (${pctStr(viewA.tdLanded, viewA.tdAtt)})`);
    setTxt("#mma-ls-td-b", `${viewB.tdLanded}/${viewB.tdAtt} (${pctStr(viewB.tdLanded, viewB.tdAtt)})`);
    setBar("#mma-lsb-td-a", "#mma-lsb-td-b", viewA.tdLanded, viewB.tdLanded);

    setTxt("#mma-ls-ctrl-a", fmtMMSS(viewA.ctrlSec));
    setTxt("#mma-ls-ctrl-b", fmtMMSS(viewB.ctrlSec));
    setBar("#mma-lsb-ctrl-a", "#mma-lsb-ctrl-b", viewA.ctrlSec, viewB.ctrlSec);

    setTxt("#mma-ls-sub-a", String(viewA.subAtt));
    setTxt("#mma-ls-sub-b", String(viewB.subAtt));
    setBar("#mma-lsb-sub-a", "#mma-lsb-sub-b", viewA.subAtt, viewB.subAtt);

    setTxt("#mma-ls-kd-a", String(viewA.kd));
    setTxt("#mma-ls-kd-b", String(viewB.kd));
    setBar("#mma-lsb-kd-a", "#mma-lsb-kd-b", viewA.kd, viewB.kd);

    // v165: 수비 지표 3종 (0/0 안전 처리, NaN% 원천 차단)
    const safePctV163 = (num, den) => den > 0 ? `${Math.round(Math.min(100, Math.max(0, (num / den) * 100)))}%` : "-";
    const tdDefNumA = Math.max(0, (viewB.tdAtt || 0) - (viewB.tdLanded || 0));
    const tdDefDenA = viewB.tdAtt || 0;
    const tdDefNumB = Math.max(0, (viewA.tdAtt || 0) - (viewA.tdLanded || 0));
    const tdDefDenB = viewA.tdAtt || 0;
    const tdDefPctA = tdDefDenA > 0 ? Math.round((tdDefNumA / tdDefDenA) * 100) : 0;
    const tdDefPctB = tdDefDenB > 0 ? Math.round((tdDefNumB / tdDefDenB) * 100) : 0;
    setTxt("#mma-ls-tddef-a", tdDefDenA > 0 ? `${tdDefNumA}/${tdDefDenA} (${safePctV163(tdDefNumA, tdDefDenA)})` : "-");
    setTxt("#mma-ls-tddef-b", tdDefDenB > 0 ? `${tdDefNumB}/${tdDefDenB} (${safePctV163(tdDefNumB, tdDefDenB)})` : "-");
    setBar("#mma-lsb-tddef-a", "#mma-lsb-tddef-b", tdDefPctA, tdDefPctB);

    const strFacedA = viewB.sigAtt || 0;
    const strFacedB = viewA.sigAtt || 0;
    const evaNumA = Math.min(viewA.evade || 0, strFacedA);
    const evaNumB = Math.min(viewB.evade || 0, strFacedB);
    const evaPctA = strFacedA > 0 ? Math.round((evaNumA / strFacedA) * 100) : 0;
    const evaPctB = strFacedB > 0 ? Math.round((evaNumB / strFacedB) * 100) : 0;
    setTxt("#mma-ls-eva-a", strFacedA > 0 ? `${evaNumA}/${strFacedA} (${safePctV163(evaNumA, strFacedA)})` : "-");
    setTxt("#mma-ls-eva-b", strFacedB > 0 ? `${evaNumB}/${strFacedB} (${safePctV163(evaNumB, strFacedB)})` : "-");
    setBar("#mma-lsb-eva-a", "#mma-lsb-eva-b", evaPctA, evaPctB);

    const sdefNumA = Math.max(0, strFacedA - (viewB.sigLanded || 0));
    const sdefNumB = Math.max(0, strFacedB - (viewA.sigLanded || 0));
    const sdefPctA = strFacedA > 0 ? Math.round((sdefNumA / strFacedA) * 100) : 0;
    const sdefPctB = strFacedB > 0 ? Math.round((sdefNumB / strFacedB) * 100) : 0;
    setTxt("#mma-ls-sdef-a", strFacedA > 0 ? `${sdefNumA}/${strFacedA} (${safePctV163(sdefNumA, strFacedA)})` : "-");
    setTxt("#mma-ls-sdef-b", strFacedB > 0 ? `${sdefNumB}/${strFacedB} (${safePctV163(sdefNumB, strFacedB)})` : "-");
    setBar("#mma-lsb-sdef-a", "#mma-lsb-sdef-b", sdefPctA, sdefPctB);

    // v98: Round Bell Banner
    const totalR = (viewerState.match && viewerState.match.totalRounds) || 3;
    if (viewerState.timeline && viewerState.timeline.length && !complete) {
      if (rInfo.isBreak) {
        triggerBellBannerV98(`brk_${rInfo.round}`, `🔔 ${rInfo.round}R 종료!`, "end");
      } else if (rInfo.clockSec <= 4) {
        const isFinal = rInfo.round === totalR;
        triggerBellBannerV98(`rnd_${rInfo.round}`, isFinal ? `🔔 FINAL ROUND! (${rInfo.round}R)` : `🔔 ${rInfo.round}R 시작!`, "start");
      }
    }
    const bellEl = containerEl.querySelector("#mma-bell-banner");
    if (bellEl) {
      const showBell = Date.now() < bellBannerUntilMs && bellBannerText;
      bellEl.textContent = showBell ? bellBannerText : "";
      bellEl.className = `mma-bell-banner${showBell ? " show" : ""}`;
    }

    syncLogToElapsed(viewerState.elapsedSec);

    // v174: 스포일러 해제 및 공유 결과 저장은 실제 경기 시간 도달(elapsedSec >= durationSec - 0.05) 시 정확히 1회만 수행
    const _finishGate234 = getPlaybackFinishSecV241(viewerState.match, viewerState.timeline, viewerState.durationSec);
    const _canReveal174 = shouldRevealAndSaveLiveResultV174(viewerState.match, viewerState.elapsedSec, _finishGate234);
    if (_canReveal174 && !lastSpoilerRevealed && viewerState.match && viewerState.match.result) {
      revealResultSafelyV241();
    }
  }

  // v116: 60fps requestAnimationFrame 누수 방지 · 비활성 탭 자동 정지 · 최적화 루프

  // v241: 조기 피니쉬(SUB/KO/TKO) 무한반복 데드락 근본 해결
  // 표기 총 시간(15:00 = 900s)과 실제 타임라인 종료 시점(finishSec)을 분리
  function getPlaybackFinishSecV241(match, timeline, fallbackDur) {
    const dur = (Number.isFinite(Number(fallbackDur)) && Number(fallbackDur) > 0) ? Number(fallbackDur) : 900;
    if (Array.isArray(timeline) && timeline.length > 0) {
      const lastT = Number(timeline[timeline.length - 1].tSec);
      if (Number.isFinite(lastT) && lastT > 0) return Math.min(dur, lastT);
    }
    return dur;
  }

  let _watchdogLastElapsedV241 = -1;
  let _watchdogLastAdvanceMsV241 = 0;
  let _lastHudWriteMsV241 = 0;

  function revealResultSafelyV241() {
    if (!viewerState || !viewerState.match || lastSpoilerRevealed) return false;
    lastSpoilerRevealed = true;
    viewerState.revealed = true;
    try { saveActiveMatchStateV98(viewerState.match, { isCompleted: true, lastSpeed: viewerState.speed }); } catch (e) { console.warn("[v241] saveActiveMatch error:", e); }
    try { saveMatchToHistoryV98(viewerState.match); } catch (e) { console.warn("[v241] saveHistory error:", e); }
    try {
      const _mRank = viewerState.match;
      if (_mRank && _mRank.isOfficial && store && store.accounts) {
        const _wkRank = _mRank.weekKey || (getKstScheduleV98().weekKey);
        const _rk = applyBbLiveResultToAccountV175(_mRank, _wkRank, store.league, store.accounts, { selfHeal: false });
        if (_rk && _rk.applied) persist();
      }
    } catch (e) { console.warn("[v241] applyBbLive error:", e); }
    try {
      const _m = viewerState.match;
      const _bId = String(_m.boutId || _m.matchId || "");
      if (_m.isOfficial && _bId && !_savedLiveResultIdsV174.has(_bId)) {
        _savedLiveResultIdsV174.add(_bId);
        const _br = getBridgeSafeV241();
        if (_br && typeof _br.saveBbLiveResultV173 === "function") {
          const _wk = _m.weekKey || (getKstScheduleV98().weekKey);
          _br.saveBbLiveResultV173(_wk, _bId, {
            boutId: _bId,
            winner: _m.result && _m.result.winner,
            winnerName: _m.result && _m.result.winnerName,
            method: _m.result && _m.result.method,
            finishRound: _m.result && _m.result.finishRound,
            finishTime: _m.result && _m.result.finishTime,
            savedAtMs: Date.now()
          });
        }
      }
    } catch (e) { console.warn("[v241] saveBbLiveResult error:", e); }
    try {
      const _eng = (typeof window !== "undefined") ? window.BNBC_SPARRING_ENGINE : null;
      const _mSp = viewerState.match;
      const _isSp = Boolean(_mSp && (_mSp.mode === "sparring" || _mSp.mode === "BB_SPARRING" || _mSp.isBbSparring));
      const _ridSp = String((_mSp && (_mSp.roomId || _mSp.matchId)) || "");
      if (_isSp) {
        if (_eng && typeof _eng.markRoomFinished === "function" && _ridSp) _eng.markRoomFinished(_ridSp);
        if (_eng && typeof _eng.transition === "function") {
          _eng.transition("FINISHED", { roomId: _ridSp, winner: (_mSp.result && _mSp.result.winnerName) || "" });
        }
        if (store && store.activeSparringRoomV241) {
          const _actR = String(store.activeSparringRoomV241.roomId || store.activeSparringRoomV241.matchId || "");
          if (!_ridSp || !_actR || _actR === _ridSp) store.activeSparringRoomV241 = null;
        }
        const _brSp = getBridgeSafeV241();
        const _authSp = getLiveAuthSafeV241(_brSp);
        if (_brSp && typeof _brSp.finishSparringRoomV174 === "function" && _ridSp && _mSp.result) {
          Promise.resolve(_brSp.finishSparringRoomV174(
            _ridSp,
            (_authSp && (_authSp.nickname || _authSp.userId)) || String((store && store.currentUserId) || ""),
            (_authSp && _authSp.pin) || "",
            _mSp.result
          )).catch(() => {});
        }
      }
    } catch (e) {}
    try { if (typeof render === "function") render(); } catch (e) { console.warn("[v241] reveal render error:", e); }
    return true;
  }

  function skipToResultV241() {
    if (!viewerState || !viewerState.match) return { ok: false };
    const finishSec = getPlaybackFinishSecV241(viewerState.match, viewerState.timeline, viewerState.durationSec);
    viewerState.elapsedSec = finishSec;
    viewerState.paused = true;
    const didReveal = revealResultSafelyV241();
    if (typeof showToast === "function") showToast("⏩ 경기 결과로 이동했습니다.");
    return { ok: true, finishSec, revealed: Boolean(viewerState.revealed), didReveal };
  }
  if (typeof window !== "undefined") {
    window.BNBC_SKIP_TO_RESULT_V241 = skipToResultV241;
    window.BNBC_GET_FINISH_SEC_V241 = getPlaybackFinishSecV241;
    window.BNBC_IS_BB_LIVE_OPEN_V241 = isBbLiveOpenNowV241;
    window.BNBC_RENDER_BB_HOVER_V241 = renderBbLiveHoverCardV241;
    window.BNBC_SPLIT_BB_LIVE_BOUTS_V241 = function (list) {
      const arr = Array.isArray(list) ? list.slice() : [];
      const titleBouts = arr.filter(m => Boolean(m && m.isTitle)).sort((a, b) => ((a && a.weightClass === "HEAVY") ? 1 : 0) - ((b && b.weightClass === "HEAVY") ? 1 : 0));
      const regularBouts = arr.filter(m => !m || !m.isTitle);
      return { titleBouts, regularBouts, allSorted: titleBouts.concat(regularBouts) };
    };
  }

  let viewerRafId = 0;
  let lastIdleDomTickMs = 0;
  function stopViewerLoop() {
    if (viewerTimer) {
      clearInterval(viewerTimer);
      viewerTimer = null;
    }
    if (viewerRafId && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(viewerRafId);
      viewerRafId = 0;
    }
  }
  function ensureViewerLoop() {
    stopViewerLoop();
    viewerState.lastTickMs = Date.now();
    const tickFrame = () => {
      const now = Date.now();
      const prevMs = Number.isFinite(viewerState.lastTickMs) ? viewerState.lastTickMs : now;
      const rawDt = (now - prevMs) / 1000;
      const dt = (Number.isFinite(rawDt) && rawDt > 0) ? Math.min(0.25, rawDt) : 0;
      viewerState.lastTickMs = now;
      if (!Number.isFinite(viewerState.elapsedSec)) viewerState.elapsedSec = 0;
      const finishSec234 = getPlaybackFinishSecV241(viewerState.match, viewerState.timeline, viewerState.durationSec);
      const hidden = typeof document !== "undefined" && document.hidden;
      const onViewerTab = isViewerTabV105(activeSubTab);
      if (onViewerTab && !hidden) {
        const activelyPlaying = viewerState.mode === "REPLAY" && !viewerState.paused && Array.isArray(viewerState.timeline) && viewerState.timeline.length > 0 && viewerState.elapsedSec < finishSec234 - 0.05;
        if (activelyPlaying) {
          const curF = getActiveViewerFrame(viewerState.elapsedSec);
          if (curF && (curF.slowMo || curF.isCritical) && viewerState._lastHitstopSeq !== curF.seq) {
            viewerState._lastHitstopSeq = curF.seq;
            viewerState._hitstopUntilMs = now + 320;
          }
          const inHitstop = viewerState._hitstopUntilMs && now < viewerState._hitstopUntilMs;
          const stepMult = inHitstop ? 0.18 : 1.0;
          const spd = (Number.isFinite(Number(viewerState.speed)) && Number(viewerState.speed) > 0) ? Number(viewerState.speed) : 1;
          viewerState.elapsedSec = Math.min(finishSec234, viewerState.elapsedSec + dt * spd * stepMult);
          // Watchdog: detect >=2.5s stall while playing
          if (viewerState.elapsedSec > _watchdogLastElapsedV241 + 0.001) {
            _watchdogLastElapsedV241 = viewerState.elapsedSec;
            _watchdogLastAdvanceMsV241 = now;
          } else if (_watchdogLastAdvanceMsV241 > 0 && now - _watchdogLastAdvanceMsV241 >= 2500) {
            console.warn("[자동 복구 v241] 재생 정지 감지 → 루프 재기동");
            _watchdogLastAdvanceMsV241 = now;
            viewerState.elapsedSec = Math.min(finishSec234, viewerState.elapsedSec + 0.1);
          }
          if (viewerState.elapsedSec >= finishSec234 - 0.05 || (now - _lastHudWriteMsV241 >= 100)) {
            _lastHudWriteMsV241 = now;
            updateViewerDom();
          }
        } else {
          // Watchdog: if finishSec reached but not revealed, force safe reveal
          if (viewerState.match && viewerState.elapsedSec >= finishSec234 - 0.05 && !lastSpoilerRevealed) {
            revealResultSafelyV241();
          } else if (now - lastIdleDomTickMs >= 250) {
            lastIdleDomTickMs = now;
            updateViewerDom();
          }
        }
      }
      if (typeof requestAnimationFrame === "function") {
        viewerRafId = requestAnimationFrame(tickFrame);
      }
    };
    if (typeof requestAnimationFrame === "function") {
      viewerRafId = requestAnimationFrame(tickFrame);
    } else {
      viewerTimer = setInterval(tickFrame, 16);
    }
  }

  function createDefaultStore(userInfo) {
    const { moves, gacha, pvp } = getEngines();
    const userId = (userInfo && userInfo.userId) || "user_local";
    const displayName = (userInfo && userInfo.displayName) || "내 옥타곤 짐";
    const weekKey = gacha.getIsoWeekKey(new Date());

    function makeGymAccount(name, starterLightGrade, starterHeavyGrade) {
      const acc = gacha.createAccountState();
      pvp.ensureAccountPvpFields(acc);
      acc.gymName = name;
      acc.nickname = (userInfo && userInfo.nickname) ? userInfo.nickname : name.replace(/\s*짐\s*$/, "");
      acc.sponsor = { name: "동네 정육점 후원", baseWeekly: 120, type: "safe" };
      const fL = gacha.generateFighter({ weightClass: "LIGHT", gradeCode: starterLightGrade, movesDb: moves });
      const fH = gacha.generateFighter({ weightClass: "HEAVY", gradeCode: starterHeavyGrade, movesDb: moves });
      pvp.ensureFighterPvpFields(fL);
      pvp.ensureFighterPvpFields(fH);
      acc.roster.LIGHT.push(fL);
      acc.roster.HEAVY.push(fH);
      return acc;
    }

    const accounts = {};
    if (userInfo && userInfo.isAuthenticated === false) {
      const guestAcc = gacha.createAccountState();
      pvp.ensureAccountPvpFields(guestAcc);
      guestAcc.gymName = displayName;
      guestAcc.sponsor = { name: "동네 정육점 후원", baseWeekly: 120, type: "safe" };
      guestAcc.roster = { LIGHT: [], HEAVY: [] };
      guestAcc.bench = [];
      guestAcc.pendingTray = [];
      guestAcc.weeklyPullUsed = 0;
      guestAcc.pityBlack = 0;
      guestAcc.tickets = 10;
      accounts[userId] = guestAcc;
    } else {
      accounts[userId] = makeGymAccount(displayName, "LOCAL", "LOCAL");
      accounts[userId].tickets = 10;
      accounts[userId].isDefaultStarter = true;
    }
    accounts["rival_tiger"] = makeGymAccount("호랑이 탑팀", "UNDERCARD", "LOCAL");
    accounts["rival_viper"] = makeGymAccount("바이퍼 MMA", "LOCAL", "UNDERCARD");
    accounts["rival_iron"]  = makeGymAccount("아이언 케이지", "UNDERCARD", "UNDERCARD");

    const league = pvp.createLeagueState(1);
    const myFirst = accounts[userId].roster.LIGHT[0];

    return {
      currentUserId: userId, weekKey, league, accounts,
      weeklyEntries: [], weeklyMatchups: [],
      uiWeekly: createWeeklyUiState(league.currentWeek, myFirst ? myFirst.id : null, accounts[userId])
    };
  }

  function createWeeklyUiState(weekNum, selectedFighterId, acc) {
    const { content } = getEngines();
    const allF = getMyFighters(acc);
    const ev = content.pickWeeklyDramaEvent(`W${weekNum}_${acc.gymName}`, allF) || content.DRAMA_EVENTS[0];
    const emIdx = (weekNum * 7 + allF.length) % content.EMERGENCY_MATCH_MISSIONS.length;
    return {
      phase: "CAMP", selectedFighterId, scoutingBonus: 0, isRivalMatch: false,
      dramaEventId: ev.id, dramaDone: false, dramaResultText: "",
      emergencyMissionId: content.EMERGENCY_MATCH_MISSIONS[emIdx].id,
      emergencyCleared: false, lastSettlementReport: null
    };
  }

  function getPerOwnerStoreKeyV104(ownerKey) {
    return `${LOCAL_STORE_KEY}_${ownerKey || getOwnerKeyV98()}`;
  }

  function persist() {
    const userInfo = bridge && typeof bridge.getCurrentUser === "function" ? bridge.getCurrentUser() : null;
    if (bridge && userInfo && !userInfo.isAuthenticated) {
      // 비로그인(게스트) 상태는 브라우저 저장소에 체험 데이터를 남기지 않아 실제 로그인 DB와 완전 격리
      return;
    }
    if (bridge && typeof bridge.saveState === "function") {
      try { bridge.saveState(store); } catch (e) { console.error("[MMAGymUI] bridge.saveState 오류:", e); }
    }
    try {
      const ok = getOwnerKeyV98();
      if (ok && ok !== "guest_preview") {
        localStorage.setItem(getPerOwnerStoreKeyV104(ok), JSON.stringify(store));
      }
    } catch (e) {}
  }

  function runOneTimeGuestResetV106() {
    const MARKER = "bnbc_mma_v106_guest_reset_done";
    try {
      if (localStorage.getItem(MARKER) === "1") return false;
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (
          k === LOCAL_STORE_KEY ||
          k === "bnbc_mma_v95_store_guest_preview" ||
          k === "bnbc_mma_v95_store_guest" ||
          k === "bnbc_mma_v95_cache_guest_preview" ||
          k === "bnbc_mma_v93_cache_guest_preview" ||
          k === "bnbc_mma_v98_pulls_guest_preview" ||
          k === "bnbc_mma_v98_active_guest_preview" ||
          k === "bnbc_mma_v98_history_guest_preview" ||
          k === "bnbc_mma_v100_bblive_reg_guest_preview" ||
          /^bnbc_bb_sparring_v103_guest/i.test(k) ||
          /guest_preview/i.test(k)
        ) {
          toRemove.push(k);
        }
      }
      toRemove.forEach(k => { try { localStorage.removeItem(k); } catch (e) {} });
      localStorage.setItem(MARKER, "1");
      return true;
    } catch (e) {
      return false;
    }
  }

  function normalizeAuthenticatedStore(loaded, userInfo) {
    if (!loaded || !loaded.accounts || !loaded.league || !userInfo || !userInfo.isAuthenticated) return null;
    const expectedUid = String(userInfo.userId || "").trim();
    const expectedNick = String(userInfo.nickname || "").trim();
    const loadedUid = String(loaded.currentUserId || "").trim();
    if (!loadedUid || loadedUid === "guest_preview") return null;
    const expLow = expectedUid.toLowerCase();
    const nickLow = expectedNick.toLowerCase();
    if (loadedUid.toLowerCase() !== expLow && (!nickLow || loadedUid.toLowerCase() !== nickLow)) {
      return null;
    }
    // 대소문자·닉네임 차이로 기존 로컬 계정을 놓쳐 리셋되는 버그 방지
    let accKey = loaded.accounts[loadedUid] ? loadedUid : Object.keys(loaded.accounts).find(k => {
      const row = loaded.accounts[k];
      const kl = String(k || "").trim().toLowerCase();
      const rn = row ? String(row.nickname || "").trim().toLowerCase() : "";
      return kl === expLow || (nickLow && (kl === nickLow || rn === nickLow));
    });
    if (!accKey || !loaded.accounts[accKey]) return null;
    const acc = loaded.accounts[accKey];
    if (accKey !== expectedUid) {
      loaded.accounts[expectedUid] = acc;
    }
    loaded.currentUserId = expectedUid;
    acc.userId = expectedUid;
    acc.nickname = expectedNick || acc.nickname;
    if (isGuestGymName(acc.gymName)) {
      acc.gymName = userInfo.displayName;
    }
    // v133: 이미 유효한 잔고(cash)가 있는 경우 epoch 누락만으로 3,000만 원 강제 리셋하지 않음
    if (acc.cashResetEpoch !== CASH_RESET_EPOCH_V123 && typeof acc.cash !== "number") {
      acc.cash = CASH_RESET_AMOUNT_V123;
      acc.cashResetEpoch = CASH_RESET_EPOCH_V123;
    }
    return loaded;
  }

  function loadInitialStore() {
    runOneTimeGuestResetV106();
    const userInfo = bridge && typeof bridge.getCurrentUser === "function" ? bridge.getCurrentUser() : null;
    const isAuth = !(bridge && (!userInfo || !userInfo.isAuthenticated));

    // 비로그인(게스트) 상태: 항상 깨끗한 임시 게스트 DB만 반환 (실제 오너 데이터 노출 0건)
    if (!isAuth) {
      return createDefaultStore(userInfo || { userId: "guest_preview", displayName: "게스트 체험 (조회·미리보기)", nickname: "게스트", isAuthenticated: false });
    }

    // 실제 PIN 로그인 상태: 게스트 로컬 저장소 완전 삭제(격리)
    purgeGuestStorageOnLogin();

    const expectedUid = (userInfo && userInfo.userId) || "user_local";
    const ok = sanitizeOwnerKeyV104(expectedUid);

    if (bridge && typeof bridge.loadState === "function") {
      try {
        const loaded = normalizeAuthenticatedStore(bridge.loadState(expectedUid), userInfo);
        if (loaded) return loaded;
      } catch (e) { console.error("[MMAGymUI] bridge.loadState 오류:", e); }
    }
    try {
      const perRaw = localStorage.getItem(getPerOwnerStoreKeyV104(ok));
      if (perRaw) {
        const parsed = normalizeAuthenticatedStore(JSON.parse(perRaw), userInfo);
        if (parsed) return parsed;
      }
    } catch (e) {}
    return createDefaultStore(userInfo);
  }

  let lastTabCloudSyncMsV149 = 0;
  let resyncBusyV150 = false;
  let resyncFeedbackV150 = null;
  let cloudSyncLoadingV154 = false;
  let cloudSyncErrorV154 = "";
  function triggerThrottledCloudSyncV149(force = false) {
    if (!bridge || typeof bridge.syncFromCloud !== "function") return;
    const now = Date.now();
    if (!force && (now - lastTabCloudSyncMsV149) < 20000) return;
    lastTabCloudSyncMsV149 = now;
    try {
      if (typeof bridge.retryPendingSave === "function" && typeof bridge.hasPendingSave === "function" && bridge.hasPendingSave()) {
        bridge.retryPendingSave();
      }
      bridge.syncFromCloud();
    } catch (e) {}
  }
  function renderResyncBtnHtmlV150(compact = false) {
    return `<button type="button" class="mma-btn sm mma-resync-btn-v150 ${compact ? "compact" : ""}" data-act="forceResyncV150" ${resyncBusyV150 ? "disabled" : ""}>${resyncBusyV150 ? "재연동 중..." : "재연동"}</button>`;
  }
  function renderResyncStatusBadgeV150() {
    if (resyncFeedbackV150 && (Date.now() - resyncFeedbackV150.at) < 15000) {
      return `<span class="mma-badge ${resyncFeedbackV150.ok ? "mint" : "red"}" style="font-size:0.7rem;">${esc(resyncFeedbackV150.msg)}</span>`;
    }
    return "";
  }
  if (typeof document !== "undefined" && typeof window !== "undefined" && !window.__bnbcV149VisBound) {
    window.__bnbcV149VisBound = true;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        try { if (store && bridge) persist(); } catch (e) {}
      } else {
        try {
          if (bridge && typeof bridge.hasPendingSave === "function" && bridge.hasPendingSave() && typeof bridge.retryPendingSave === "function") {
            bridge.retryPendingSave();
          }
        } catch (e) {}
        if (activeSubTab === "fight" || activeSubTab === "league") triggerThrottledCloudSyncV149(false);
      }
    });
    window.addEventListener("pagehide", () => {
      try { if (store && bridge) persist(); } catch (e) {}
    });
  }

  const actions = {
    forceResyncV150() {
      if (resyncBusyV150) return;
      resyncBusyV150 = true;
      resyncFeedbackV150 = null;
      render();
      try {
        const me = getMe();
        if (me) {
          const sched = getWeeklyScheduleInfoV100();
          const reg = loadBbLiveRegV100(sched.weekKey);
          me.bbLiveReg = { weekKey: sched.weekKey, LIGHT: reg.LIGHT || null, HEAVY: reg.HEAVY || null, updatedAtMs: Date.now() };
          try { localStorage.setItem(storeKey(), JSON.stringify(store)); } catch (e) {}
        }
      } catch (e) {}
      const finish = (ok, msg) => {
        resyncBusyV150 = false;
        resyncFeedbackV150 = { ok: Boolean(ok), msg: String(msg || (ok ? "저장+동기화 완료" : "연동 실패")), at: Date.now() };
        try { showToast(resyncFeedbackV150.msg); } catch (e) {}
        render();
      };
      if (bridge && typeof bridge.forceBidirectionalResync === "function") {
        bridge.forceBidirectionalResync(store).then(res => {
          finish(Boolean(res && res.ok), (res && res.message) || "완료");
        }).catch(err => {
          finish(false, (err && err.message) || "네트워크 오류");
        });
      } else {
        try { persist(); if (bridge && typeof bridge.syncFromCloud === "function") bridge.syncFromCloud(); finish(true, "저장+동기화 요청 완료"); }
        catch (e) { finish(false, "연동 실패"); }
      }
    },
    switchTab(tab) {
      activeSubTab = tab;
      render();
      if (tab === "fight" || tab === "league") triggerThrottledCloudSyncV149(false);
      if (tab === "fight") ensureViewerLoop();
    },
    setGachaBanner(wc) { gachaBannerWeight = wc; render(); },

    runGacha(mode, payMode) {
      if (!checkAuthForMutation()) return;
      const { moves, gacha } = getEngines();
      const me = getMe();
      const res = gacha.pullFighters(me, me, { mode, payMode, weightClass: gachaBannerWeight, movesDb: moves });
      if (!res.ok) { showToast(res.message); return; }
      me.isDefaultStarter = false;
      me.checkedInThisWeek = true;
      if (bridge && typeof bridge.markMobileSessionMutated === "function") bridge.markMobileSessionMutated();
      saveWeeklyPullLedgerV98(me);
      persist(); render();
      const top = res.pulled.some(f => f.grade === "LEGEND") ? "👑 LEGEND(0.001%) 전설 등장!!" :
                  res.pulled.some(f => f.grade === "BLACK") ? "★ BLACK(0.2%) 등장!!" :
                  res.pulled.some(f => f.potentialTag === "BLACK_POTENTIAL") ? "★ 메인카드 [블랙급 잠재력(1.0%)] 등장!" :
                  `${res.pulled.length}명 스카우트 완료!`;
      showToast(top);
    },

    trayToRoster(trayId, replaceId) {
      if (!checkAuthForMutation()) return;
      const { gacha, pvp } = getEngines();
      const me = getMe();
      const res = gacha.assignFromTrayToRoster(me, trayId, replaceId || null);
      if (!res.ok) { showToast(res.message); return; }
      pvp.ensureFighterPvpFields(res.fighter);
      if (!store.uiWeekly.selectedFighterId) store.uiWeekly.selectedFighterId = res.fighter.id;
      persist(); render();
      showToast(`${res.fighter.flag || ""} ${res.fighter.name} 로스터 편입 완료!`);
    },

    trayToBench(trayId) {
      if (!checkAuthForMutation()) return;
      const { gacha, pvp } = getEngines();
      const me = getMe();
      const res = gacha.moveTrayToBench(me, trayId);
      if (!res.ok) { showToast(res.message); return; }
      pvp.ensureFighterPvpFields(res.fighter);
      persist(); render();
      showToast(`${res.fighter.name} 보류함(유지비 0원)으로 이동!`);
    },

    dismantleTray() {
      if (!checkAuthForMutation()) return;
      const { gacha } = getEngines();
      const me = getMe();
      if (!me.pendingTray.length) return;
      const res = gacha.dismantleRemainingTray(me, []);
      persist(); render();
      showToast(`${res.dismantledCount}명 방출 → 단련 교재 +${res.gainedExp} 획득!`);
    },

    swapBenchToRoster(benchId, replaceId) {
      if (!checkAuthForMutation()) return;
      const me = getMe();
      const bIdx = me.bench.findIndex(f => f.id === benchId);
      if (bIdx === -1) return;
      const fBench = me.bench[bIdx];
      const slot = me.roster[fBench.weightClass];
      const { gacha: gSwap } = getEngines();
      const maxPerW = (gSwap && gSwap.CONFIG && gSwap.CONFIG.ROSTER_PER_WEIGHT) || 3;
      if (slot.length < maxPerW) {
        me.bench.splice(bIdx, 1); slot.push(fBench);
        persist(); render(); showToast(`${fBench.name} 정식 로스터 승격!`); return;
      }
      const rIdx = slot.findIndex(f => f.id === replaceId);
      if (rIdx === -1) { showToast("교체할 동일 체급 선수를 선택하세요."); return; }
      const fOld = slot.splice(rIdx, 1)[0];
      me.bench.splice(bIdx, 1); slot.push(fBench); me.bench.push(fOld);
      bbLiveCachedBracket = null;
      auditBbLiveAutoReplacementV100({ [fOld.id]: { code: "RELEASED", label: "보류함 이동" } }, false);
      persist(); render(); showToast(`${fBench.name} ↔ ${fOld.name} 교체 완료!`);
    },

    registerBbLiveFighter(wc, fighterId) {
      if (!checkAuthForMutation()) return;
      const sched = getKstScheduleV98();
      if (!sched.regOpen) {
        showToast("수요일 18:00 KST 사전 참가 신청이 마감되었습니다.");
        return;
      }
      const normWc = wc === "HEAVY" ? "HEAVY" : "LIGHT";
      const me = getMe();
      const f = ((me.roster && me.roster[normWc]) || []).find(x => x.id === fighterId);
      if (!f) { showToast("해당 체급 로스터에서 선수를 찾을 수 없습니다."); return; }
      const lockedChampV156 = isHealthyChampionLockedV156(me, normWc);
      if (lockedChampV156 && String(lockedChampV156.fighter.id) !== String(f.id)) {
        showToast(CHAMP_LOCK_MSG_V156);
        return;
      }
      const { pvp } = getEngines();
      const unavail = pvp.getFighterUnavailableReason ? pvp.getFighterUnavailableReason(f) : null;
      if (unavail) { showToast(`${normalizeFighterNameV122(f.name)} 선수는 현재 출전 불가(${unavail.label}) 상태입니다.`); return; }

      const reg = loadBbLiveRegV100(sched.weekKey);
      const listKey = normWc === "HEAVY" ? "HEAVY_LIST" : "LIGHT_LIST";
      const curList = normalizeBbLiveRegListV188(reg[listKey] || reg[normWc]);
      if (curList.some(x => String(x.fighterId) === String(fighterId))) {
        showToast(`${f.name} 선수는 이미 출전 지정되어 있습니다.`);
        return;
      }
      const newEntry = {
        userId: store.currentUserId,
        weekKey: sched.weekKey,
        weightClass: normWc,
        fighterId: f.id,
        fighterName: f.name,
        registeredAtMs: Date.now()
      };
      if (curList.length >= BB_LIVE_MAX_PER_WEIGHT_V188) {
        const dropTarget = curList.find(x => !lockedChampV156 || String(x.fighterId) !== String(lockedChampV156.fighter.id)) || curList[curList.length - 1];
        const okSwap = confirm(`[${normWc === "HEAVY" ? "중량급" : "경량급"}] 이미 최대 2명(${curList.map(x => x.fighterName).join(", ")})이 지정되어 있습니다.
${dropTarget.fighterName || "기존 선수"} 대신 ${f.name} 선수로 교체할까요?`);
        if (!okSwap) return;
        const dropIdx = curList.indexOf(dropTarget);
        if (dropIdx >= 0) curList.splice(dropIdx, 1);
      }
      curList.push(newEntry);
      reg[listKey] = curList;
      reg[normWc] = curList[0] || null;
      // v149: 수동 지정/교체 시 해당 체급의 이전 [자동 대체] 유령 배너 즉시 제거 + 서버 계정 즉시 저장
      reg.notices = (Array.isArray(reg.notices) ? reg.notices : []).filter(n => !(n && n.weightClass === normWc));
      bbLiveAutoNotices = (Array.isArray(bbLiveAutoNotices) ? bbLiveAutoNotices : []).filter(n => !(n && n.weightClass === normWc));
      me.bbLiveReg = { weekKey: sched.weekKey, LIGHT: reg.LIGHT || null, HEAVY: reg.HEAVY || null, LIGHT_LIST: reg.LIGHT_LIST || [], HEAVY_LIST: reg.HEAVY_LIST || [], updatedAtMs: Date.now() };
      bbLiveCachedBracket = null;
      saveBbLiveRegV100(reg);
      persist();
      try {
        const { content: __c, gacha: __g } = getEngines();
        if (__c && typeof __c.claimWeeklyTicketMission === "function") {
          __c.claimWeeklyTicketMission(me, store.weekKey, "WM_MEDIA_DONE", __g);
        }
      } catch (e) {}
      if (bridge && typeof bridge.registerBbLive === "function") {
        bridge.registerBbLive({ season: sched.season, weekKey: sched.weekKey, weightClass: normWc, fighterId: f.id, fighterName: f.name });
      }
      _lastBbLiveEntrySigV241 = computeBbLiveEntrySigV241(sched);
      render();
      showToast(`[${normWc === "HEAVY" ? "중량급" : "경량급"}] ${f.name} BB LIVE 사전 참가 신청 완료 (${curList.length}/2 지정됨)`);
    },

    cancelBbLiveFighter(wc, fighterId) {
      if (!checkAuthForMutation()) return;
      const sched = getKstScheduleV98();
      if (!sched.regOpen) {
        showToast("마감 이후에는 참가 신청을 취소할 수 없습니다.");
        return;
      }
      const normWc = wc === "HEAVY" ? "HEAVY" : "LIGHT";
      const meLockV156 = getMe();
      const lockedChampV156 = isHealthyChampionLockedV156(meLockV156, normWc);
      if (lockedChampV156 && (!fighterId || String(lockedChampV156.fighter.id) === String(fighterId))) {
        showToast(CHAMP_LOCK_MSG_V156);
        return;
      }
      const reg = loadBbLiveRegV100(sched.weekKey);
      const listKey = normWc === "HEAVY" ? "HEAVY_LIST" : "LIGHT_LIST";
      const curList = normalizeBbLiveRegListV188(reg[listKey] || reg[normWc]);
      if (!curList.length) return;
      const nextList = fighterId ? curList.filter(x => String(x.fighterId) !== String(fighterId)) : [];
      reg[listKey] = nextList;
      reg[normWc] = nextList[0] || null;
      reg.notices = (Array.isArray(reg.notices) ? reg.notices : []).filter(n => !(n && n.weightClass === normWc));
      bbLiveAutoNotices = (Array.isArray(bbLiveAutoNotices) ? bbLiveAutoNotices : []).filter(n => !(n && n.weightClass === normWc));
      const me = getMe();
      me.bbLiveReg = { weekKey: sched.weekKey, LIGHT: reg.LIGHT || null, HEAVY: reg.HEAVY || null, LIGHT_LIST: reg.LIGHT_LIST || [], HEAVY_LIST: reg.HEAVY_LIST || [], updatedAtMs: Date.now() };
      bbLiveCachedBracket = null;
      saveBbLiveRegV100(reg);
      persist();
      if (bridge && typeof bridge.cancelBbLive === "function") {
        bridge.cancelBbLive({ season: sched.season, weekKey: sched.weekKey, weightClass: normWc });
      }
      render();
      showToast(`[${normWc === "HEAVY" ? "중량급" : "경량급"}] BB LIVE 사전 참가 신청이 취소되었습니다.`);
    },

    selectFighterForMatch(id) {
      const me = getMe();
      const f = findMyFighter(id);
      if (!f) { showToast("로스터에서 선수를 찾을 수 없습니다."); return; }
      const normWc = f.weightClass === "HEAVY" ? "HEAVY" : "LIGHT";
      const lockedChamp = isHealthyChampionLockedV156(me, normWc);
      if (lockedChamp && String(lockedChamp.fighter.id) !== String(f.id)) {
        showToast(CHAMP_LOCK_MSG_V156);
        return;
      }
      const { pvp } = getEngines();
      const unavail = (pvp && typeof pvp.getFighterUnavailableReason === "function") ? pvp.getFighterUnavailableReason(f) : null;
      if (unavail || isFighterInjuredV156(f)) {
        const reasonTxt = unavail ? unavail.label : `부상 결장(${Number(f.injuredWeeks) || Number(f.suspensionWeeks) || 0}주)`;
        showToast(`${normalizeFighterNameV122(f.name)} 선수는 현재 출전 불가(${reasonTxt}) 상태입니다.`);
        return;
      }
      const sched = getKstScheduleV98();
      const reg = loadBbLiveRegV100(sched.weekKey);
      const dispName = normalizeFighterNameV122(f.name);
      reg[normWc] = {
        userId: store.currentUserId,
        weekKey: sched.weekKey,
        weightClass: normWc,
        fighterId: f.id,
        fighterName: dispName,
        isChampionLocked: Boolean(lockedChamp && String(lockedChamp.fighter.id) === String(f.id)),
        registeredAtMs: Date.now()
      };
      reg.notices = (Array.isArray(reg.notices) ? reg.notices : []).filter(n => !(n && n.weightClass === normWc && n.type === "AUTO_REPLACE"));
      bbLiveAutoNotices = (Array.isArray(bbLiveAutoNotices) ? bbLiveAutoNotices : []).filter(n => !(n && n.weightClass === normWc && n.type === "AUTO_REPLACE"));
      me.bbLiveReg = { weekKey: sched.weekKey, LIGHT: reg.LIGHT || null, HEAVY: reg.HEAVY || null, updatedAtMs: Date.now() };
      me.checkedInThisWeek = true;
      store.uiWeekly.selectedFighterId = f.id;
      bbLiveCachedBracket = null;
      saveBbLiveRegV100(reg);
      persist();
      if (bridge && typeof bridge.registerBbLive === "function") {
        try { bridge.registerBbLive({ season: sched.season, weekKey: sched.weekKey, weightClass: normWc, fighterId: f.id, fighterName: dispName }); } catch (e) {}
      }
      render();
      showToast(`[${normWc === "HEAVY" ? "중량급" : "경량급"}] ${dispName} 이번 주 출전 지정 완료`);
    },

    updateFighterPlan(id, field, val) {
      const f = findMyFighter(id);
      if (!f) return;
      f[field] = val;
      getMe().checkedInThisWeek = true;
      persist(); render();
    },

    toggleForcedInjury(id) {
      if (store.uiWeekly.phase !== "CAMP") return;
      const f = findMyFighter(id);
      if (!f || (f.suspensionWeeks || 0) <= 0) return;
      if (f.forcedInjury === "NONE") {
        const isMajor = f.injury && (f.injury.severity === "SEVERE" || String(f.injury.part || "").match(/뇌진탕|안와|턱|갈비/));
        f.forcedInjury = isMajor ? "MAJOR_FORCED" : "MINOR_FORCED";
        showToast(`${f.name} 진통제 강행 출전 활성화 (재부상·PA 하락 위험 급증!)`);
      } else {
        f.forcedInjury = "NONE";
      }
      persist(); render();
    },

    payRehab(id) {
      const me = getMe();
      const f = findMyFighter(id);
      if (!f || (f.suspensionWeeks || 0) <= 1 || !f.injury || !f.injury.rehabCostPerWeek) return;
      const cost = f.injury.rehabCostPerWeek;
      if (!confirm(`${f.name} 집중 재활(-1주)에 ${cost}만 원을 지출할까요?`)) return;
      me.cash -= cost;
      f.suspensionWeeks = Math.max(1, f.suspensionWeeks - 1);
      persist(); render();
      showToast(`재활 단축 완료! 남은 결장 ${f.suspensionWeeks}주 (-${cost}만)`);
    },

    promoteFighter(id) {
      const { content } = getEngines();
      const f = findMyFighter(id);
      if (!f) return;
      const res = content.executeTierPromotion(getMe(), f);
      showToast(res.message);
      if (res.ok) { persist(); render(); }
    },

    openRetirePreview(id) {
      if (!checkAuthForMutation()) return;
      const _prevF = findMyFighter(id);
      const { gacha: _prevGacha } = getEngines();
      if (_prevF && _prevGacha && typeof _prevGacha.computeFighterAge === "function") {
        const _ageP = _prevGacha.computeFighterAge(_prevF);
        if (_ageP < 30) {
          showToast(`조기 은퇴는 만 30세 이상부터 가능합니다. (현재 ${_ageP}세)`);
          return;
        }
      }
      retiringPreviewFighterId = (retiringPreviewFighterId === id) ? null : id;
      const others = getMyFighters().filter(x => x.id !== id);
      retiringTargetFighterId = others[0] ? others[0].id : null;
      render();
    },

    confirmEarlyRetire(srcId) {
      if (!checkAuthForMutation()) return;
      if (!retiringTargetFighterId) { showToast("전승받을 현역 선수를 선택하세요."); return; }
      const { gacha } = getEngines();
      const me = getMe();
      const res = gacha.retireFighterEarly(me, srcId, retiringTargetFighterId);
      if (!res.ok) { showToast(res.message); return; }
      retiringPreviewFighterId = null;
      retiringTargetFighterId = null;
      if (store.uiWeekly.selectedFighterId === srcId) {
        const rest = getMyFighters(me);
        store.uiWeekly.selectedFighterId = rest[0] ? rest[0].id : null;
      }
      bbLiveCachedBracket = null;
      auditBbLiveAutoReplacementV100({ [srcId]: { code: "RETIRED", label: "조기 은퇴" } }, false);
      persist(); render();
      showToast(res.message);
    },

    runCeremonyRetire(id) {
      if (!checkAuthForMutation()) return;
      const f = findMyFighter(id);
      if (!f) return;
      const { gacha: _cerGacha } = getEngines();
      if (_cerGacha && typeof _cerGacha.computeFighterAge === "function") {
        const _ageC = _cerGacha.computeFighterAge(f);
        if (_ageC < 45) {
          showToast(`은퇴식은 45세 이상부터 가능합니다. (현재 ${_ageC}세)`);
          return;
        }
      }
      if (!confirm(`${f.name} 선수의 은퇴식을 진행하고 명예의 전당(HOF)에 영구 헌액할까요?\n(헌액 후 7일마다 뽑기권 +5장 수령 가능)`)) return;
      const { gacha } = getEngines();
      const me = getMe();
      const res = gacha.retireFighterCeremony(me, id);
      if (!res.ok) { showToast(res.message); return; }
      if (store.uiWeekly.selectedFighterId === id) {
        const rest = getMyFighters(me);
        store.uiWeekly.selectedFighterId = rest[0] ? rest[0].id : null;
      }
      bbLiveCachedBracket = null;
      auditBbLiveAutoReplacementV100({ [id]: { code: "RETIRED", label: "은퇴식/HOF" } }, false);
      persist(); render();
      showToast(res.message);
    },

    claimHofTicket(hofId) {
      if (!checkAuthForMutation()) return;
      const { gacha } = getEngines();
      const me = getMe();
      const res = gacha.claimHofTickets(me, hofId);
      showToast(res.message);
      if (res.ok) { persist(); render(); }
    },

    claimLegendHof(weightClass) {
      if (!checkAuthForMutation()) return;
      const { gacha, moves } = getEngines();
      if (!gacha || typeof gacha.claimLegendFromHof !== "function") {
        showToast("레전드 영입 엔진이 아직 로드되지 않았습니다.");
        return;
      }
      const me = getMe();
      const wc = weightClass === "HEAVY" ? "HEAVY" : "LIGHT";
      const res = gacha.claimLegendFromHof(me, wc, { movesDb: moves || null });
      showToast(res.message || (res.ok ? "레전드 파이터 영입 완료!" : "레전드 영입 조건이 부족합니다."));
      if (res.ok) {
        persist();
        if (typeof saveState === "function") saveState();
        render();
      }
    },

    releaseFighter(id) {
      if (!checkAuthForMutation()) return;
      const me = getMe();
      const f = findMyFighter(id);
      if (!f) return;
      if (!confirm(`${f.name} 선수를 방출하고 단련 교재로 환원할까요?`)) return;
      if ((f.suspensionWeeks || 0) > 0) me.alignment = Math.max(-100, (me.alignment || 0) - 15);
      me.roster[f.weightClass] = me.roster[f.weightClass].filter(x => x.id !== id);
      const { gacha } = getEngines();
      me.trainingManualExp = (me.trainingManualExp || 0) + (gacha.GRADES[f.grade] ? gacha.GRADES[f.grade].manualExp : 3);
      if (store.uiWeekly.selectedFighterId === id) {
        const rest = getMyFighters();
        store.uiWeekly.selectedFighterId = rest[0] ? rest[0].id : null;
      }
      bbLiveCachedBracket = null;
      auditBbLiveAutoReplacementV100({ [id]: { code: "RELEASED", label: "영구 방출" } }, false);
      persist(); render(); showToast(`${f.name} 방출 완료`);
    },

    reconcileSparringQuotaV241() {
      const meAcc = getMe();
      const _uid = store.currentUserId || "guest";
      const _dk = getKstDateKeyV103();
      const bn = (typeof window !== "undefined") ? window.BNBC_BB_SPARRING_BANNER : null;
      const pendingLocal = (Array.isArray(store.pendingSparringRoomsV211) ? store.pendingSparringRoomsV211 : [])
        .filter(r => r && !r.refunded && String(r.status || "pending").toLowerCase() === "pending");
      const pendingBanner = (bn && bn._state && Array.isArray(bn._state.outgoingInvites))
        ? bn._state.outgoingInvites.filter(r => r && String(r.status || "pending").toLowerCase() === "pending")
        : [];
      const seen = new Set();
      pendingLocal.concat(pendingBanner).forEach(r => {
        const rid = String(r.roomId || r.room_id || r.id || "");
        if (rid) seen.add(rid);
      });
      const completedToday = (meAcc && Array.isArray(meAcc.bbSparHistory))
        ? meAcc.bbSparHistory.filter(h => h && String(h.dateKey || "").slice(0, 10) === _dk).length
        : 0;
      const realUsed = Math.min(3, seen.size + completedToday);
      setSparringUsedTodayV241(_uid, _dk, realUsed);
      const after = getBbSparringStatusUiV103();
      store.lastSparStatusV241 = {
        type: "info",
        msg: `횟수 보정 완료: 대기 ${seen.size}건 · 오늘 완료 ${completedToday}건 기준 (${after.remaining}/${after.dailyLimit})`,
        createdAt: Date.now()
      };
      persist();
      render();
      showToast(`오늘 남은 횟수가 ${after.remaining}/${after.dailyLimit}로 보정되었습니다.`);
      return { ok: true, used: realUsed, remaining: after.remaining, pendingCount: seen.size, completedToday };
    },

    cancelPendingSparringV241(roomId, opts) {
      const _opts226 = opts && typeof opts === "object" ? opts : {};
      const { pvp } = getEngines();
      const meAcc = getMe();
      const _uid = store.currentUserId || "guest";
      const list = Array.isArray(store.pendingSparringRoomsV211) ? store.pendingSparringRoomsV211 : [];
      const rec = list.find(r => r && r.roomId === roomId) || (store.lastSparStatusV241 && store.lastSparStatusV241.roomId === roomId ? { roomId, reservedDateKey: getKstDateKeyV103(), refunded: false } : null);
      if (!rec) return { ok: false, reason: "ROOM_NOT_FOUND" };
      const dk = rec.reservedDateKey || getKstDateKeyV103();
      if (!rec.refunded) {
        rec.refunded = true;
        rec.status = "cancelled";
        if (pvp && typeof pvp.refundDailySparLimitV221 === "function") {
          const rf = pvp.refundDailySparLimitV221(meAcc, dk);
          setSparringUsedTodayV241(_uid, dk, rf.used);
        } else {
          setSparringUsedTodayV241(_uid, dk, Math.max(0, getSparringUsedTodayV103(_uid, dk) - 1));
        }
      }
      store.pendingSparringRoomsV211 = list.filter(r => r && r.roomId !== roomId);
      const after = getBbSparringStatusUiV103();
      store.lastSparStatusV241 = null;
      const bn = (typeof window !== "undefined") ? window.BNBC_BB_SPARRING_BANNER : null;
      if (bn && typeof bn.removeLocalOutgoing === "function") bn.removeLocalOutgoing(roomId);
      const br = getBridgeSafeV241();
      const curUser = (br && typeof br.getCurrentUser === "function") ? br.getCurrentUser() : null;
      if (!_opts226.skipRemote && br && typeof br.respondSparringInviteV174 === "function" && curUser) {
        Promise.resolve(br.respondSparringInviteV174(roomId, curUser.nickname || _uid, curUser.pin || "", "cancel")).catch(err => { if (window.BNBC_CORE) window.BNBC_CORE.recordError("cancelSparring", err); });
      }
      persist();
      render();
      if (!_opts226.silentToast) {
        showToast(`도전 신청을 취소했습니다. (${after.remaining}/${after.dailyLimit} 자동 환불 완료)`);
      }
      return { ok: true, remaining: after.remaining, dailyLimit: after.dailyLimit };
    },

    resendPendingSparringV241(roomId) {
      const list = Array.isArray(store.pendingSparringRoomsV211) ? store.pendingSparringRoomsV211 : [];
      const rec = list.find(r => r && r.roomId === roomId);
      if (!rec) { showToast("재전송할 대기 방을 찾을 수 없습니다."); return { ok: false, reason: "ROOM_NOT_FOUND" }; }
      const br = getBridgeSafeV241();
      const curUser = getLiveAuthSafeV241(br);
      const bn = (typeof window !== "undefined") ? window.BNBC_BB_SPARRING_BANNER : null;
      rec.sendError = "";
      rec.serverOk = false;
      rec.resending = true;
      rec.createdAt = Date.now();
      store.lastSparStatusV241 = {
        type: "info",
        roomId: roomId,
        oppName: rec.opponentNick || "상대",
        msg: "전송 중...",
        createdAt: Date.now()
      };
      persist();
      render();
      return createSparringInviteSafeV241({
        roomId: rec.roomId,
        weekKey: rec.weekKey || "",
        status: "pending",
        hostId: String(store.currentUserId || ""),
        challengerNick: (curUser && curUser.nickname) || rec.challengerNick || String(store.currentUserId || ""),
        challengerPin: (curUser && curUser.pin) || "",
        guestId: String(rec.opponentId || rec.guestId || ""),
        opponentNick: rec.opponentNick || "",
        weightClass: rec.weightClass || "LIGHT",
        taunt: rec.taunt || "",
        challengerFighter: rec.challengerFighter || {},
        opponentFighter: rec.opponentFighter || {},
        matchSeed: rec.matchSeed || (rec.roomId + "_RETRY_" + Date.now())
      }).then((rpcRes) => {
        rec.resending = false;
        if (rpcRes && rpcRes.ok) {
          rec.serverOk = true;
          rec.sendError = "";
          store.lastSparStatusV241 = {
            type: "pending",
            roomId: rec.roomId,
            oppName: rec.opponentNick || "상대",
            serverOk: true,
            msg: "재전송 성공 · 상대 수락 대기 중",
            createdAt: Date.now()
          };
          if (bn && typeof bn.registerLocalOutgoing === "function") bn.registerLocalOutgoing(rec);
          persist();
          render();
          showToast("도전 신청을 다시 전송했습니다! (서버 저장 완료)");
          return { ok: true };
        }
        const statusTxt = rpcRes && rpcRes.status ? ("HTTP " + rpcRes.status) : "";
        const codeTxt = rpcRes && rpcRes.code ? (" / " + rpcRes.code) : "";
        const rawErr = (rpcRes && (rpcRes.error || rpcRes.message)) || "서버 응답 없음";
        const reason = rawErr.indexOf("HTTP ") === 0 ? rawErr : ((statusTxt + codeTxt + " " + rawErr).trim());
        rec.serverOk = false;
        rec.sendError = reason;
        store.lastSparStatusV241 = {
          type: "error",
          roomId: rec.roomId,
          oppName: rec.opponentNick || "상대",
          msg: "로컬 대기 · 상대에게 미전송됨 (사유: " + reason + ")",
          createdAt: Date.now()
        };
        persist();
        render();
        showToast("재전송 실패: " + reason);
        return { ok: false, error: reason };
      }).catch((err) => {
        const reason = (err && err.message) || "네트워크 오류";
        rec.resending = false;
        rec.serverOk = false;
        rec.sendError = reason;
        persist();
        render();
        showToast("재전송 실패: " + reason);
        return { ok: false, error: reason };
      });
    },

    releaseBenchFighter(benchId) {
      if (!checkAuthForMutation()) return;
      if (!benchId) return;
      const lockSet = (actions._benchRelLockV171 = actions._benchRelLockV171 || new Set());
      if (lockSet.has(benchId)) return;
      const me = getMe();
      const { gacha } = getEngines();
      const bf = (me.bench || []).find(x => x && x.id === benchId);
      if (!bf) return;
      const gInfo = gacha.GRADES[bf.grade] || gacha.GRADES.STREET;
      const expGain = (typeof gacha.getManualRefundExpByGradeV171 === "function")
        ? gacha.getManualRefundExpByGradeV171(bf.grade)
        : (gInfo ? gInfo.manualExp : 2);
      if (!confirm(`[연습생 보류함] ${bf.name} (${gInfo ? gInfo.name : bf.grade}) 선수를 방출하고 단련 교재 +${expGain} EXP로 환원할까요?`)) return;
      lockSet.add(benchId);
      try {
        const res = gacha.releaseBenchFighterToManual(me, benchId);
        if (!res || !res.ok) {
          showToast((res && res.message) || "보류함 선수 방출 실패");
          return;
        }
        persist();
        render();
        showToast(`${res.fighter.name} 보류함 방출 → 단련 교재 +${res.gainedExp} EXP 획득! (보유: ${res.totalManualExp} EXP)`);
      } finally {
        lockSet.delete(benchId);
      }
    },

    runRandomSparring(opts) {
      const _engBusy233 = (typeof window !== "undefined") ? window.BNBC_SPARRING_ENGINE : null;
      const _isForceOrAccept233 = Boolean(opts && (opts.isAccepted || opts.alreadyReserved));
      const _failInlineV241 = (reasonCode, msgTxt) => {
        const _m = String(msgTxt || "도전을 진행할 수 없습니다.");
        try {
          if (store) store.lastSparStatusV241 = { type: "error", msg: _m, reason: reasonCode, createdAt: Date.now() };
          render();
        } catch (_eR) {}
        showToast(_m);
        return { ok: false, reason: reasonCode, error: _m };
      };
      // v241: Auto-expire unanswered pending invites older than 30 minutes and refund daily quota
      try {
        if (store && Array.isArray(store.pendingSparringRoomsV211)) {
          const _nowExp = Date.now();
          const _maxPend = (_engBusy233 && _engBusy233.PENDING_MAX_MS) || (30 * 60 * 1000);
          let _didExpire = false;
          store.pendingSparringRoomsV211.forEach(pr => {
            if (!pr || pr.refunded) return;
            const _pst = String(pr.status || "pending").toLowerCase();
            if (_pst !== "pending") return;
            const _cts = Number(pr.createdAt || pr.created_at_ms || 0);
            if (_cts > 0 && (_nowExp - _cts) > _maxPend) {
              pr.status = "expired";
              pr.refunded = true;
              _didExpire = true;
              const _dkExp = pr.reservedDateKey || getKstDateKeyV103();
              const _uidExp = store.currentUserId || "guest";
              const _meExp = getMe();
              const _pvpExp = (getEngines() || {}).pvp;
              if (_pvpExp && typeof _pvpExp.refundDailySparLimitV221 === "function") {
                const rf = _pvpExp.refundDailySparLimitV221(_meExp, _dkExp);
                setSparringUsedTodayV241(_uidExp, _dkExp, rf.used);
              } else {
                setSparringUsedTodayV241(_uidExp, _dkExp, Math.max(0, getSparringUsedTodayV103(_uidExp, _dkExp) - 1));
              }
              const _bnExp = (typeof window !== "undefined") ? window.BNBC_BB_SPARRING_BANNER : null;
              if (_bnExp && typeof _bnExp.removeLocalOutgoing === "function") {
                _bnExp.removeLocalOutgoing(String(pr.roomId || pr.room_id || pr.id || ""));
              }
            }
          });
          if (_didExpire) { try { persist(); } catch (_eP) {} }
        }
      } catch (_eExp) {}
      if (!_isForceOrAccept233 && _engBusy233 && typeof _engBusy233.isSelfBusy === "function") {
        const _actObj241 = (store && store.activeSparringRoomV241) || null;
        const _actRid241 = String((_actObj241 && (_actObj241.roomId || _actObj241.matchId)) || (viewerState && viewerState.match && (viewerState.match.roomId || viewerState.match.matchId)) || "");
        const _meBusy241 = getMe();
        const _inHist241 = Boolean(_actRid241 && _meBusy241 && Array.isArray(_meBusy241.bbSparHistory) && _meBusy241.bbSparHistory.some(h => h && String(h.roomId || h.matchId || "") === _actRid241));
        const _inLedger241 = (() => {
          try {
            if (!_actRid241 || typeof localStorage === "undefined") return false;
            const rawL = localStorage.getItem("bnbc_spar_reconciled_v238");
            if (!rawL) return false;
            const parsedL = JSON.parse(rawL);
            return Boolean(parsedL && parsedL[_actRid241]);
          } catch (_eL) { return false; }
        })();
        const _busyCtx241 = {
          lastSpoilerRevealed: Boolean(lastSpoilerRevealed),
          revealed: Boolean(viewerState && viewerState.revealed),
          roomId: _actRid241,
          roomStatus: String((_actObj241 && _actObj241.status) || ""),
          winner: (_actObj241 && _actObj241.winner) || (viewerState && viewerState.match && viewerState.match.result && viewerState.match.result.winnerName) || "",
          result: (_actObj241 && _actObj241.result) || (viewerState && viewerState.revealed && viewerState.match && viewerState.match.result) || null,
          recorded: _inHist241 || _inLedger241
        };
        if (_engBusy233.isSelfBusy(_busyCtx241)) {
          return _failInlineV241("SENDER_BUSY", "⚔ 현재 BB 스파링 진행 중 — 종료 후 도전 가능합니다.");
        }
      }
      opts = opts || {};
      const isForced = Boolean(opts.isForced);
      const bypassDailyLimit = Boolean(opts.bypassDailyLimit || isForced);
      const { moves, combat, pvp } = getEngines();
      const meAcc = getMe();
      const sparStatus = getBbSparringStatusUiV103();
      if (!sparStatus.isOpenDay || (!bypassDailyLimit && !sparStatus.canChallenge)) {
        return _failInlineV241("LIMIT_OR_CLOSED", sparStatus.reason || `${sparStatus.label} 도전이 현재 제한되어 있습니다.`);
      }
      const myF = findMyFighter(store.uiWeekly.selectedFighterId) || getMyFighters()[0];
      if (!myF) { return _failInlineV241("NO_FIGHTER", "출전 선수를 먼저 영입하세요."); }

      // v105: BB 스파링은 PIN 유저 전용 공식 PVP — AI 폴백 완전 차단
      const realOpps = listRealSparringOpponentsV103(myF.weightClass);
      let opp = null;
      if (sparringSelectedOppKeyV103 && sparringSelectedOppKeyV103 !== "AUTO") {
        opp = realOpps.find(o => o.key === sparringSelectedOppKeyV103) || null;
      }
      if (!opp && realOpps.length > 0) {
        opp = realOpps[Math.floor(Math.random() * realOpps.length)];
      }
      if (!opp) {
        return _failInlineV241("NO_OPPONENT", "같은 체급에 매칭 가능한 PIN 유저가 없습니다. 평소 스파링(vs AI)을 이용해 주세요.");
      }
      // v241: Block self-challenge including nickname alias variants (iron_turtle <-> IRON TURTLE, 검은수염 <-> 검은 수염)
      {
        const _normSelf = s => (typeof window !== "undefined" && window.BNBC_CORE && typeof window.BNBC_CORE.normNick === "function")
          ? window.BNBC_CORE.normNick(s)
          : String(s || "").replace(/[\u200B-\u200D\uFEFF]/g, "").trim().toLowerCase().replace(/[\s_]+/g, "");
        const _brSelf = getBridgeSafeV241();
        const _uSelf = (_brSelf && typeof _brSelf.getCurrentUser === "function") ? _brSelf.getCurrentUser() : null;
        const _myKey = _normSelf((_uSelf && (_uSelf.nickname || _uSelf.userId)) || (store && store.currentUserId) || (meAcc && (meAcc.nickname || meAcc.userId)) || "");
        const _oppKey = _normSelf(opp.ownerNick || opp.userId || opp.gymName || "");
        if (_myKey && _oppKey && _myKey === _oppKey) {
          return _failInlineV241("SELF_CHALLENGE", "본인 짐·본인 선수에게는 BB 스파링을 도전할 수 없습니다.");
        }
      }

      // v180: 강제 도전 시 모든 가드 통과 후에만 Atomic하게 100만원 차감 + 주간 플래그 기록
      const wk180 = (getKstScheduleV98 && getKstScheduleV98().weekKey) || store.weekKey || "";
      if (isForced) {
        if (pvp && typeof pvp.consumeForcedSparringV177 === "function") {
          const fRes = pvp.consumeForcedSparringV177(meAcc, wk180, Date.now());
          if (!fRes || !fRes.ok) {
            showToast((fRes && fRes.reason) || "강제 도전을 실행할 수 없습니다.");
            return { ok: false, reason: "FORCED_BLOCKED" };
          }
          persist();
        }
      } else {
        // v211: 엄격한 실시간 수락 게이트 — 수락(accepted/active/live) 전에는 절대 전투 시작·결과 생성·전적/ELO 변동 금지!
        if (!isSameWeightClassV209(myF, opp && opp.fighter ? opp.fighter : opp)) {
          return _failInlineV241("WEIGHT_CLASS_MISMATCH", "BB 스파링은 같은 체급끼리만 대결할 수 있습니다.");
        }
        const _bn211 = (typeof window !== "undefined") ? window.BNBC_BB_SPARRING_BANNER : null;
        const _acceptedStatus211 = opts && opts.roomStatus ? String(opts.roomStatus).toLowerCase() : "";
        const _isAccepted211 = _acceptedStatus211 === "accepted" || _acceptedStatus211 === "active" || _acceptedStatus211 === "live";
        if (!_isAccepted211) {
          // v241: 상대방 진행 중 여부는 일일 횟수 차감 전에 먼저 확인 (오차감 0건!)
          const _oppCheck233 = (opp && (opp.ownerNick || opp.gymName || opp.userId)) || "";
          if (_engBusy233 && typeof _engBusy233.isUserBusy === "function" && _engBusy233.isUserBusy(_oppCheck233)) {
            const _busyMsg = "상대방이 현재 다른 유저와 BB 스파링 진행 중입니다. 종료 후 다시 도전해 주세요.";
            store.lastSparStatusV241 = { type: "error", msg: _busyMsg, createdAt: Date.now() };
            showToast(_busyMsg);
            render();
            return { ok: false, reason: "RECEIVER_BUSY" };
          }
          // v241: 도전 신청 즉시 1회 선차감(account.sparDailyCount + localStorage 동시 동기화: 3/3 -> 2/3)
          const _uid223 = store.currentUserId || "guest";
          const _dk223 = getKstDateKeyV103();
          const _curUsed223 = getBbSparringStatusUiV103().used;
          if (meAcc) {
            if (!meAcc.sparDailyCount || typeof meAcc.sparDailyCount !== "object") meAcc.sparDailyCount = {};
            meAcc.sparDailyCount[_dk223] = _curUsed223;
          }
          let _reserved221 = null;
          if (pvp && typeof pvp.checkAndConsumeDailySparLimitV177 === "function") {
            _reserved221 = pvp.checkAndConsumeDailySparLimitV177(meAcc, Date.now());
            if (!_reserved221 || !_reserved221.ok) {
              const _errLimit = (_reserved221 && _reserved221.reason) || "오늘 BB 스파링 일일 3회 한도를 모두 사용했습니다.";
              store.lastSparStatusV241 = { type: "error", msg: _errLimit, createdAt: Date.now() };
              showToast(_errLimit);
              render();
              return { ok: false, reason: "DAILY_LIMIT_REACHED" };
            }
            setSparringUsedTodayV241(_uid223, _reserved221.dateKey || _dk223, _reserved221.used);
          } else {
            const _nextU = setSparringUsedTodayV241(_uid223, _dk223, _curUsed223 + 1);
            _reserved221 = { ok: true, used: _nextU, remaining: Math.max(0, 3 - _nextU), dailyLimit: 3, dateKey: _dk223 };
          }

          const sparRoomId211 = `SPAR_${Date.now()}_${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
          const br = getBridgeSafeV241();
          const curUser211 = (br && typeof br.getCurrentUser === "function") ? br.getCurrentUser() : null;
          const _wcNorm211 = normalizeWeightClassV209(myF.weightClass || myF.wc);
          const _taunt211 = getSanitizedTauntV208(selectedSparTauntV208);
          const _oppName221 = opp.ownerNick || opp.gymName || String(opp.userId || "");
          const _oppGym223 = opp.gymName || _oppName221;
          const _oppFighterObj = opp.fighter ? { id: opp.fighter.id, name: opp.fighter.name, grade: opp.fighter.effectiveGrade || opp.fighter.grade, elo: opp.fighter.elo || 1000, weightClass: normalizeWeightClassV209(opp.fighter.weightClass || opp.fighter.wc) } : {};
          const _chalNick223 = (curUser211 && curUser211.nickname) || String(store.currentUserId || "");
          const _pendingRec221 = {
            roomId: sparRoomId211,
            status: "pending",
            challengerNick: _chalNick223,
            challengerId: String(store.currentUserId || ""),
            opponentNick: _oppName221,
            opponentGym: _oppGym223,
            opponentId: String(opp.userId || ""),
            weightClass: _wcNorm211 || "LIGHT",
            challengerFighter: { id: myF.id, name: myF.name, grade: myF.effectiveGrade || myF.grade, elo: myF.elo || 1000, weightClass: _wcNorm211, taunt: _taunt211 },
            opponentFighter: _oppFighterObj,
            taunt: _taunt211,
            reservedDateKey: (_reserved221 && _reserved221.dateKey) || _dk223,
            refunded: false,
            createdAt: Date.now()
          };
          store.pendingSparringRoomsV211 = Array.isArray(store.pendingSparringRoomsV211) ? store.pendingSparringRoomsV211 : [];
          store.pendingSparringRoomsV211.push(_pendingRec221);
          store.lastSparStatusV241 = {
            type: "pending",
            roomId: sparRoomId211,
            oppName: _oppName221,
            oppGym: _oppGym223,
            oppFighter: _oppFighterObj.name || "파이터",
            myFighter: myF.name || "내 파이터",
            remaining: _reserved221.remaining,
            dailyLimit: _reserved221.dailyLimit,
            msg: `도전 신청 보냄 · 수락 대기 중 · 취소 시 ${Math.min(_reserved221.dailyLimit, _reserved221.remaining + 1)}/${_reserved221.dailyLimit} 환불`,
            createdAt: Date.now()
          };
          if (_bn211 && typeof _bn211.registerLocalOutgoing === "function") {
            _bn211.registerLocalOutgoing(_pendingRec221);
          }
          persist();
          render();
          showToast(`${_oppName221}님에게 도전 신청을 보냈습니다! (${_reserved221.remaining}/${_reserved221.dailyLimit} · 취소/거절 시 자동 환불)`);

          const _refundOnFailV241 = (reasonStr) => {
            if (!_pendingRec221.refunded) {
              _pendingRec221.refunded = true;
              _pendingRec221.status = "error";
              if (pvp && typeof pvp.refundDailySparLimitV221 === "function") {
                const rf = pvp.refundDailySparLimitV221(meAcc, _pendingRec221.reservedDateKey);
                setSparringUsedTodayV241(_uid223, _pendingRec221.reservedDateKey, rf.used);
              } else {
                setSparringUsedTodayV241(_uid223, _pendingRec221.reservedDateKey, Math.max(0, getSparringUsedTodayV103(_uid223, _pendingRec221.reservedDateKey) - 1));
              }
              if (_bn211 && typeof _bn211.removeLocalOutgoing === "function") {
                _bn211.removeLocalOutgoing(sparRoomId211);
              }
            }
            const curLim = getBbSparringStatusUiV103();
            store.lastSparStatusV241 = {
              type: "error",
              roomId: sparRoomId211,
              oppName: _oppName221,
              msg: `도전 신청 전송 실패: ${reasonStr} (${curLim.remaining}/${curLim.dailyLimit} 자동 복구됨)`,
              createdAt: Date.now()
            };
            persist();
            render();
            showToast(`도전 신청 실패: ${reasonStr} (${curLim.remaining}/${curLim.dailyLimit} 복구됨)`);
          };

          const _curAuth227 = curUser211 || getLiveAuthSafeV241(br);
          if (true) {
            createSparringInviteSafeV241({
              roomId: sparRoomId211,
              weekKey: wk180,
              status: "pending",
              hostId: String(store.currentUserId || ""),
              challengerNick: _chalNick223,
              challengerPin: (_curAuth227 && _curAuth227.pin) || "",
              guestId: String(opp.userId || ""),
              opponentNick: _oppName221,
              weightClass: _wcNorm211 || "LIGHT",
              taunt: _taunt211,
              challengerFighter: _pendingRec221.challengerFighter,
              opponentFighter: _oppFighterObj,
              matchSeed: `${wk180}::SPAR::${store.currentUserId || "H"}::${opp.userId || "G"}::${Date.now()}`
            }).then((rpcRes) => {
              if (!rpcRes || !rpcRes.ok) {
                const statusTxt = rpcRes && rpcRes.status ? `HTTP ${rpcRes.status}` : "";
                const codeTxt = rpcRes && rpcRes.code ? ` / ${rpcRes.code}` : "";
                const _rawErr233 = (rpcRes && (rpcRes.error || (rpcRes.raw && rpcRes.raw.error))) || "RPC 전송 실패";
                const errTxt = (typeof window !== "undefined" && window.BNBC_CORE && typeof window.BNBC_CORE.formatErrorKo === "function") ? window.BNBC_CORE.formatErrorKo(_rawErr233) : _rawErr233;
                _refundOnFailV241(`${statusTxt}${codeTxt} ${errTxt}`.trim());
                return;
              }
              if (store.lastSparStatusV241 && store.lastSparStatusV241.roomId === sparRoomId211 && store.lastSparStatusV241.type === "pending") {
                store.lastSparStatusV241.serverOk = true;
                store.lastSparStatusV241.msg = `도전 신청 보냄 · 대기 중 / 서버 OK · 취소 시 ${Math.min(_reserved221.dailyLimit, _reserved221.remaining + 1)}/${_reserved221.dailyLimit} 환불`;
                render();
              }
              if (_bn211 && typeof _bn211.pollOnce === "function") _bn211.pollOnce();
            }).catch((err) => {
              _refundOnFailV241((err && err.message) || "네트워크 오류");
            });
          }
          return { ok: true, pending: true, status: "pending", roomId: sparRoomId211, reserved: _reserved221 };
        }
        // 수락 확정(accepted/active/live)된 경우: 이미 선차감된 횟수는 유지(중복 차감 방지)
        const _alreadyReserved221 = Boolean(opts && opts.alreadyReserved);
        if (!_alreadyReserved221 && pvp && typeof pvp.checkAndConsumeDailySparLimitV177 === "function") {
          const lim = pvp.checkAndConsumeDailySparLimitV177(meAcc, Date.now());
          if (!lim || !lim.ok) {
            showToast((lim && lim.reason) || "오늘 BB 스파링 일일 3회 한도를 모두 사용했습니다.");
            return { ok: false, reason: "DAILY_LIMIT_REACHED" };
          }
          persist();
        }
      }

      const roundSec = 300;
      const totalRounds = 3;
      const simRes = combat.simulateMatchV2 ? combat.simulateMatchV2(myF, opp.fighter, { movesDb: moves, totalRounds, roundSec, coachNameA: (getMe() && getMe().gymName) || "내 관장", coachNameB: opp.gymName || "상대 관장", matchMode: "BB_SPARRING" }) : null;
      const isWinA = simRes ? simRes.winner === "A" : true;
      const isFinish = simRes ? /KO|TKO|SUB/i.test(String(simRes.method || "")) : false;
      const perfLog = (simRes && simRes.fighters && simRes.fighters.A && simRes.fighters.A.statsLog) || (simRes && simRes.report && simRes.report.statsA) || (simRes && simRes.statsA) || {};
      const growth = (pvp && typeof pvp.computeBbSparringGrowth === "function")
        ? pvp.computeBbSparringGrowth(myF, isWinA, {
            sigLanded: perfLog.strikesLanded || 0,
            tdLanded: perfLog.takedownsLanded || 0,
            tdDefended: perfLog.tdDefended || 0,
            visionSaves: perfLog.visionSaves || 0,
            visionCounters: perfLog.visionCounters || 0,
            unorthodoxUsed: perfLog.unorthodoxUsed || 0,
            subAttempts: perfLog.subAttempts || 0,
            isFinish
          })
        : { expGain: isWinA ? 30 : 12, coreDeltas: {}, extDeltas: {}, isWin: isWinA };
      const usedNow = incrementSparringUsedTodayV103(store.currentUserId || "guest", sparStatus.dateKey);
      isPlaybackFinishedV118 = false;
      lastSparringGrowthV103 = {
        label: sparStatus.label,
        dateKey: sparStatus.dateKey,
        used: usedNow,
        dailyLimit: sparStatus.dailyLimit,
        myName: myF.name,
        oppName: opp.fighter.name,
        oppGym: opp.gymName,
        isRealUser: true,
        isCasual: false,
        method: (simRes && simRes.method) || "DEC",
        growth
      };
      persist();
      const mockMatch = {
        matchId: `SPAR_${wk180}_${myF.id}_${opp.fighter.id}_${Date.now()}`,
        weekKey: wk180,
        mode: "sparring",
        weightClass: myF.weightClass,
        totalRounds,
        roundSec,
        durationSec: totalRounds * roundSec,
        sparType: "official_pvp",
        isAiSparring: false,
        sideA: { userId: store.currentUserId, gymName: getMe().gymName, fighter: myF },
        sideB: { userId: opp.userId, gymName: opp.gymName, fighter: opp.fighter },
        result: simRes || {
          winner: "A",
          winnerName: myF.name,
          method: "DEC",
          logs: [
            `=== BB 스파링 (5분 × 3R): ${myF.name} vs ${opp.fighter.name} (${opp.gymName}) ===`,
            `1R: ${myF.flag || ""} ${myF.name} 선수가 활발한 스텝과 잽으로 거리를 장악합니다.`,
            `2R: 강력한 테이크다운 시도 후 케이지 클린치 공방이 이어집니다.`,
            `3R: 양 선수 모두 체력을 쏟아붓는 치열한 마지막 라운드!`,
            `=== 경기 종료: BB 스파링 완료 ===`
          ]
        }
      };

      mockMatch.matchId = `SPAR_${Date.now()}`;
      mockMatch.mode = "sparring";
      mockMatch.seed = hashStrV96(`${mockMatch.matchId}|${myF.name}|${opp.fighter.name}`);
      mockMatch.startedAtMs = Date.now();
      mockMatch.isOfficial = false;
      // v189: BB 스파링 결과를 도전자·방어자 양쪽 계정(bbSparRecord·ELO·업셋 패널티·v179 성장/리벤지)에 멱등 반영
      try {
        const hubPool189 = (bridge && typeof bridge.getHubAccounts === "function" ? bridge.getHubAccounts() : null) || {};
        const sparPool189 = Object.assign({}, hubPool189, store.accounts);
        const sparRes189 = applyBbSparringResultToAccountsV189(mockMatch, wk180, sparPool189, {});
        if (sparRes189 && sparRes189.applied) persist();
      } catch (e) {}
      // v156: BB 스파링 종료 시 스타일/성향별 초저확률(기본 ~0.8%) 경미한 부상 판정
      try {
        const { pvp: _pvpInj } = getEngines();
        if (_pvpInj && typeof _pvpInj.rollBoutInjuryV156 === "function") {
          const injRes = _pvpInj.rollBoutInjuryV156(myF, "BB_SPARRING");
          if (injRes && injRes.occurred) {
            if (!mockMatch.result) mockMatch.result = { logs: [] };
            if (!Array.isArray(mockMatch.result.logs)) mockMatch.result.logs = [];
            mockMatch.result.logs.push(injRes.log);
            enforceChampionRulesV156(getMe(), getKstScheduleV98());
            persist();
            showToast(injRes.log);
          }
        }
      } catch (e) {}
      activeSubTab = "bbsparring";
      lastBellKey = "";
      viewerState.match = mockMatch;
      viewerState.timeline = buildViewerTimeline(mockMatch);
      viewerState.durationSec = getTimelineDurationSecV119(mockMatch, viewerState.timeline);
      viewerState.mode = "REPLAY";
      viewerState.elapsedSec = 0;
      viewerState.speed = 1;
      viewerState.paused = false;
      viewerState.revealed = false;
      lastSpoilerRevealed = false;
      renderedLogCount = -1;
      playbackLogs = mockMatch.result.logs || [];
      playbackIdx = 0;
      saveActiveMatchStateV98(mockMatch, { isCompleted: false, lastSpeed: 1 });
      render();
      ensureViewerLoop();
      startLogPlayback();
      showToast(`BB 스파링(5분 × 3R) · ${opp.gymName}(${opp.fighter.name}) 매칭 완료!`);
    },

    runCasualSparring() {
      const casualStatus = getCasualSparringStatusUiV105();
      if (!casualStatus.canChallenge) {
        showToast(casualStatus.reason || "수요일 18:01~23:59 KST(BB LIVE 진행 시간대) 스파링 제한");
        return;
      }
      const { moves, gacha, combat } = getEngines();
      const myF = findMyFighter(store.uiWeekly.selectedFighterId) || getMyFighters()[0];
      if (!myF) { showToast("출전 선수를 먼저 영입하세요."); return; }

      const tier = casualSelectedAiTierV105 || "UNDERCARD";
      const aiF = gacha.generateFighter({ weightClass: myF.weightClass, gradeCode: tier, movesDb: moves, isAiSparring: true });
      const tierLabel = ((casualStatus.aiTiers || []).find(t => t.code === tier) || {}).label || tier;
      const opp = { userId: "ai_sparring_npc", gymName: `AI · ${tierLabel}`, fighter: aiF, isAiSparring: true };

      const roundSec = 180;
      const totalRounds = 3;
      const durationSec = totalRounds * roundSec; // 540초 (9분)
      const simRes = combat.simulateMatchV2 ? combat.simulateMatchV2(myF, opp.fighter, { movesDb: moves, totalRounds, roundSec, coachNameA: (getMe() && getMe().gymName) || "내 관장", coachNameB: opp.gymName || "AI 코치", matchMode: "CASUAL_SPARRING" }) : null;
      const isWinA = simRes ? simRes.winner === "A" : true;
      const expGain = isWinA ? 14 : 6;
      myF.sparringExp = (Number(myF.sparringExp) || 0) + expGain;
      try {
        recordH2hMatchV157(getMe(), {
          weekKey: store.weekKey, mode: "CASUAL_SPARRING",
          nameA: myF.name, nameB: opp.fighter.name,
          winnerSide: isWinA ? "A" : "B",
          method: (simRes && simRes.method) || "DEC",
          round: (simRes && simRes.round) || totalRounds,
          clockSec: (simRes && simRes.clockSec) || 0,
          isAiRookie: true
        });
      } catch (e) {}
      isPlaybackFinishedV118 = false;
      lastSparringGrowthV103 = {
        label: "평소 스파링 (vs AI · 3분 × 3R)",
        dateKey: casualStatus.dateKey,
        used: 0,
        dailyLimit: 0,
        myName: myF.name,
        oppName: opp.fighter.name,
        oppGym: opp.gymName,
        isRealUser: false,
        isCasual: true,
        method: (simRes && simRes.method) || "DEC",
        growth: { expGain, totalExp: myF.sparringExp, coreDeltas: {}, extDeltas: {}, isWin: isWinA }
      };
      persist();
      const mockMatch = {
        weightClass: myF.weightClass,
        totalRounds,
        roundSec,
        durationSec,
        sparType: "casual_ai",
        aiTier: tier,
        isAiSparring: true,
        sideA: { userId: store.currentUserId, gymName: getMe().gymName, fighter: myF },
        sideB: { userId: opp.userId, gymName: opp.gymName, fighter: opp.fighter },
        result: simRes || {
          winner: "A",
          winnerName: myF.name,
          method: "DEC",
          logs: [
            `=== 평소 스파링 (3분 × 3R · vs AI): ${myF.name} vs ${opp.fighter.name} ===`,
            `1R: ${myF.flag || ""} ${myF.name} 선수가 활발한 스텝과 잽으로 거리를 장악합니다.`,
            `2R: ${opp.fighter.flag || ""} ${opp.fighter.name} 선수가 바디킥으로 반격합니다.`,
            `3R: 3분 마지막 라운드 치열한 난타전이 이어집니다!`,
            `=== 경기 종료: 평소 스파링 시뮬레이션 완료 ===`
          ]
        }
      };

      mockMatch.matchId = `CSPAR_${Date.now()}`;
      mockMatch.mode = "casual_sparring";
      mockMatch.seed = hashStrV96(`${mockMatch.matchId}|${myF.name}|${opp.fighter.name}`);
      mockMatch.startedAtMs = Date.now();
      mockMatch.isOfficial = false;
      activeSubTab = "casualsparring";
      lastBellKey = "";
      viewerState.match = mockMatch;
      viewerState.timeline = buildViewerTimeline(mockMatch);
      viewerState.durationSec = getTimelineDurationSecV119(mockMatch, viewerState.timeline);
      viewerState.mode = "REPLAY";
      viewerState.elapsedSec = 0;
      viewerState.speed = 1;
      viewerState.paused = false;
      viewerState.revealed = false;
      lastSpoilerRevealed = false;
      renderedLogCount = -1;
      playbackLogs = mockMatch.result.logs || [];
      playbackIdx = 0;
      saveActiveMatchStateV98(mockMatch, { isCompleted: false, lastSpeed: 1 });
      render();
      ensureViewerLoop();
      startLogPlayback();
      showToast(`평소 스파링(3분 × 3R) · AI ${opp.fighter.name} 매칭 완료!`);
    },

    learnMove(moveId, payMode, replaceMoveId) {
      const { moves, content } = getEngines();
      const f = findMyFighter(skillLabFighterId);
      if (!f) return;
      const res = content.learnNewMove(getMe(), f, moveId, moves, { payMode, replaceMoveId });
      showToast(res.message);
      if (res.ok) { persist(); render(); }
    },

    upgradeSig(payMode) {
      const { content } = getEngines();
      const f = findMyFighter(skillLabFighterId);
      if (!f) return;
      const res = content.upgradeSignatureMove(getMe(), f, payMode);
      showToast(res.message);
      if (res.ok) { persist(); render(); }
    },

    addExtraSig(moveId) {
      const { content } = getEngines();
      const f = findMyFighter(skillLabFighterId);
      if (!f) return;
      const res = content.setExtraSignatureSlot(f, moveId);
      showToast(res.ok ? `시그니처 슬롯 추가 완료 (${res.signatureMoves.length}/${res.maxSlots})` : res.message);
      if (res.ok) { persist(); render(); }
    },

    shiftPocket(targetPocket, payMode) {
      const { content } = getEngines();
      const f = findMyFighter(skillLabFighterId);
      if (!f) return;
      const res = content.shiftSpecialtyPocket(getMe(), f, targetPocket, payMode);
      showToast(res.message);
      if (res.ok) { persist(); render(); }
    },

    chooseDrama(idx) {
      if (store.uiWeekly.dramaDone) return false;
      const mediaState = getMediaDayStateKstV114();
      if (!mediaState.isOpen) {
        showToast(mediaState.closedNotice);
        return false;
      }
      const { content, gacha } = getEngines();
      const ev = content.DRAMA_EVENTS.find(e => e.id === store.uiWeekly.dramaEventId);
      if (!ev || !ev.choices[idx]) return;
      const me = getMe();
      const msg = ev.choices[idx].apply({
        account: me, fighter: findMyFighter(store.uiWeekly.selectedFighterId),
        allFighters: getMyFighters(), weekly: store.uiWeekly
      });
      store.uiWeekly.dramaDone = true;
      store.uiWeekly.dramaResultText = msg;
      me.checkedInThisWeek = true;
      content.claimWeeklyTicketMission(me, store.weekKey, "WM_MEDIA_DONE", gacha);
      persist(); render();
      showToast("미디어 데이 완료! (뽑기권 +1장 획득)");
    },

    refreshQuizLevelRewards() {
      if (bridge && typeof bridge.refreshQuizLevelRewards === "function") {
        showToast("직전 주 퀴즈 LV.1~5 1등 DB 기록을 다시 확인합니다...");
        bridge.refreshQuizLevelRewards(true).then(function (lr) {
          if (lr && lr.state === "ok") {
            showToast(`직전 주(${lr.prevWeekKey}) 퀴즈 1등 기록 확인 완료`);
          } else {
            showToast(`DB 재연동 필요: ${(lr && lr.error) || "연결 확인 필요"}`);
          }
          render();
        });
      } else {
        showToast("DB 확인 중 / 재연동 필요");
      }
    },

    claimQuizLevelReward(level) {
      const { content } = getEngines();
      const me = getMe();
      const lv = Number(level);
      const lr = (bridge && typeof bridge.getQuizLevelRewards === "function") ? bridge.getQuizLevelRewards() : null;
      if (!lr || lr.state !== "ok") {
        if (bridge && typeof bridge.refreshQuizLevelRewards === "function") {
          bridge.refreshQuizLevelRewards(true);
        }
        showToast("DB 확인 중 / 재연동 필요 — 잠시 후 다시 확인해 주세요.");
        render();
        return;
      }
      const row = (Array.isArray(lr.levels) ? lr.levels : []).find(function (x) { return Number(x && x.level) === lv; });
      const status = {
        ok: true,
        state: "ok",
        minScore: lr.minScore,
        userBestScore: row ? Number(row.user_best_score || 0) : 0,
        userIsFirst: Boolean(row && row.user_is_first)
      };
      const res = content.claimQuizLevelChampionReward(me, lr.prevWeekKey, lv, status);
      if (res.ok) {
        persist();
        render();
        showToast(`LV.${lv} 주간 1등 보상 수령! 뽑기권 +${res.grantedTickets} · 잔고 +${res.grantedCashMan}만 원`);
      } else {
        showToast(res.message || "수령 조건을 충족하지 않았습니다.");
      }
    },

    refreshQuizMission() {
      if (bridge && typeof bridge.refreshWeeklyQuizProgress === "function") {
        showToast("서버 퀴즈 DB 기록을 다시 확인합니다...");
        bridge.refreshWeeklyQuizProgress(true).then(function (qp) {
          if (qp && qp.state === "ok") {
            showToast(`서버 퀴즈 기록 확인 완료 (${Number(qp.questionsAnswered || 0)}문제)`);
          } else {
            showToast(`DB 재연동 필요: ${(qp && qp.error) || "연결 확인 필요"}`);
          }
          render();
        });
      } else {
        showToast("DB 확인 중 / 재연동 필요");
      }
    },

    claimMission(missionId) {
      const { content, gacha } = getEngines();
      const me = getMe();
      const def = content.WEEKLY_TICKET_MISSIONS.find(m => m.id === missionId);
      const alreadyClaimed = Boolean(me && me.claimedRewards && me.claimedRewards[`MIS_${store.weekKey}_${missionId}`]);
      if (alreadyClaimed) {
        showToast("이미 이번 주에 수령한 미션입니다.");
        return;
      }
      let qp = null;
      if (def && def.category === "QUIZ") {
        qp = (bridge && typeof bridge.getWeeklyQuizProgress === "function") ? bridge.getWeeklyQuizProgress() : null;
        if (!qp || qp.state !== "ok") {
          if (bridge && typeof bridge.refreshWeeklyQuizProgress === "function") {
            bridge.refreshWeeklyQuizProgress(true);
          }
          showToast("DB 확인 중 / 재연동 필요 — 잠시 후 다시 확인해 주세요.");
          render();
          return;
        }
      }
      const res = content.claimWeeklyTicketMission(me, store.weekKey, missionId, gacha, qp);
      if (res.ok) { persist(); render(); showToast(`미션 달성! 뽑기권 +${res.grantedTickets}장`); }
      else showToast(res.message || "이미 이번 주에 수령한 미션입니다.");
    },

    claimBnbcBridgeRewards() {
      if (!checkAuthForMutation()) return;
      if (!bridge) { showToast("BNBC 본 사이트 연결 시 자동 정산됩니다."); return; }
      const { gacha } = getEngines();
      const me = getMe();
      const msgs = [];
      if (typeof bridge.getPredictionResult === "function") {
        const pred = bridge.getPredictionResult();
        if (pred && pred.eventId && pred.standings) {
          const r = gacha.settlePredictionRankingRewards(me, pred.eventId, pred.standings, store.currentUserId);
          if (r.grantedTickets > 0) msgs.push(r.message);
        }
      }
      if (typeof bridge.getWeeklyQuizResult === "function") {
        const qz = bridge.getWeeklyQuizResult();
        if (qz && qz.weekKey && qz.standings) {
          const r = gacha.settleWeeklyQuizRankingRewards(me, qz.weekKey, Boolean(qz.isWeekClosed), qz.standings, store.currentUserId);
          if (r.message) msgs.push(r.message);
        }
      }
      persist(); render();
      showToast(msgs.length ? msgs.join(" / ") : "수령 가능한 BNBC 보상이 없습니다.");
    },

    runFridayMatching() {
      if (store.uiWeekly.phase !== "CAMP") return;
      const { moves, gacha, pvp } = getEngines();
      const me = getMe();
      const myF = findMyFighter(store.uiWeekly.selectedFighterId);
      if (!myF) { showToast("출전 선수를 지정하세요."); return; }
      if ((myF.suspensionWeeks || 0) > 0 && myF.forcedInjury === "NONE") {
        showToast("부상 결장 중입니다. 다른 선수를 지정하거나 진통제 강행을 켜세요.");
        return;
      }

      const entries = [{
        userId: store.currentUserId, fighterId: myF.id, weightClass: myF.weightClass,
        tactic: Object.assign({ focus: "BALANCE", pace: "NORMAL", style: "BALANCED" }, myF.tactic, { scoutingBonus: store.uiWeekly.scoutingBonus }),
        forcedInjury: myF.forcedInjury || "NONE"
      }];

      for (const [uid, acc] of Object.entries(store.accounts)) {
        if (uid === store.currentUserId || acc.status === "DORMANT") continue;
        const pool = [...(acc.roster.LIGHT || []), ...(acc.roster.HEAVY || [])].filter(f => (f.suspensionWeeks || 0) === 0);
        if (!pool.length) continue;
        const sameWc = pool.find(f => f.weightClass === myF.weightClass) || pool[0];
        entries.push({
          userId: uid, fighterId: sameWc.id, weightClass: sameWc.weightClass,
          tactic: sameWc.tactic || { focus: "BALANCE", pace: "NORMAL", style: "BALANCED", scoutingBonus: 0 },
          forcedInjury: "NONE"
        });
      }

      store.weeklyEntries = entries;
      store.weeklyMatchups = pvp.buildWeeklyMatchups(store.weekKey, store.league, store.accounts, entries, { gachaEngine: gacha, movesDb: moves });
      if (store.uiWeekly.isRivalMatch) {
        const myMatch = store.weeklyMatchups.find(m => m.sideA.userId === store.currentUserId || m.sideB.userId === store.currentUserId);
        if (myMatch) myMatch.isRival = true;
      }
      store.uiWeekly.phase = "MATCHED";
      me.checkedInThisWeek = true;
      persist(); render();
      showToast("대진표가 확정되었습니다!");
    },

    runSaturdayFightNight() {
      if (store.uiWeekly.phase !== "MATCHED") return;
      const { moves, gacha, combat, pvp, content } = getEngines();
      pvp.runFightNight(store.weeklyMatchups, store.league, store.accounts, { combatEngine: combat, gachaEngine: gacha, movesDb: moves });

      const me = getMe();
      const myMatch = store.weeklyMatchups.find(m => m.sideA.userId === store.currentUserId || m.sideB.userId === store.currentUserId);
      if (myMatch && myMatch.result) {
        const mySide = myMatch.sideA.userId === store.currentUserId ? "A" : "B";
        const isWin = myMatch.result.winner === mySide;
        const isStop = isWin && (myMatch.result.method === "KO/TKO" || myMatch.result.method === "SUB");

        content.claimWeeklyTicketMission(me, store.weekKey, "WM_MATCH_FINISH", gacha);
        if (isWin) content.claimWeeklyTicketMission(me, store.weekKey, "WM_MATCH_WIN", gacha);
        if (isStop) content.claimWeeklyTicketMission(me, store.weekKey, "WM_MATCH_STOP", gacha);

        const emEval = content.evaluateEmergencyMission(store.uiWeekly.emergencyMissionId, myMatch.result, mySide);
        if (emEval.cleared) {
          store.uiWeekly.emergencyCleared = true;
          me.cash += emEval.rewardCash;
          content.claimWeeklyTicketMission(me, store.weekKey, "WM_BONUS_CLEAR", gacha);
        }

        viewerState.match = myMatch;
        viewerState.timeline = buildViewerTimeline(myMatch);
        viewerState.durationSec = getTimelineDurationSecV119(myMatch, viewerState.timeline);
        viewerState.mode = "REPLAY";
        viewerState.elapsedSec = 0;
        viewerState.speed = 1;
        viewerState.paused = false;
        viewerState.revealed = false;
        lastSpoilerRevealed = false;
        renderedLogCount = -1;

        playbackLogs = myMatch.result.logs || [];
        playbackIdx = 0;
      }

      store.uiWeekly.phase = "FOUGHT";
      persist(); render();
      ensureViewerLoop();
      startLogPlayback();
    },

    runSundaySettle() {
      if (store.uiWeekly.phase !== "FOUGHT") return;
      const { gacha, pvp } = getEngines();
      for (const [uid, acc] of Object.entries(store.accounts)) {
        if (uid !== store.currentUserId) acc.checkedInThisWeek = true;
      }
      const out = pvp.runSundaySettlement(store.weekKey, store.weeklyMatchups, store.league, store.accounts, { gachaEngine: gacha });
      const myReport = out.reports[store.currentUserId];

      store.weekKey = `S${store.league.season}-W${String(store.league.currentWeek).padStart(2, "0")}`;
      store.weeklyEntries = [];
      store.weeklyMatchups = [];
      const me = getMe();
      const nextReady = getMyFighters(me).find(f => (f.suspensionWeeks || 0) === 0) || getMyFighters(me)[0] || null;
      store.uiWeekly = createWeeklyUiState(store.league.currentWeek, nextReady ? nextReady.id : null, me);
      store.uiWeekly.lastSettlementReport = myReport;

      persist(); render();
      if (myReport && myReport.bankruptcyState === "BANKRUPT") {
        showToast("체육관 파산 폐업! 관장 유산 +1 및 뽑기권·천장 보존 상태로 새 창업!");
      } else {
        showToast(`${store.league.currentWeek - 1}주차 일요일 정산 완료!`);
      }
    },

    declareGrudge(grudgeId, wc) {
      const { pvp } = getEngines();
      const res = pvp.declareGrudgeChallenge(store.league, grudgeId, store.currentUserId, wc);
      if (res.ok) {
        const g = res.grudge;
        if (g.targetUserId.startsWith("rival_")) pvp.respondGrudgeChallenge(store.league, store.accounts, g.id, g.targetUserId, true);
        persist(); render(); showToast("도장 복수전 선포 완료!");
      } else showToast(res.message);
    },

    respondGrudge(grudgeId, accept) {
      const { pvp } = getEngines();
      const res = pvp.respondGrudgeChallenge(store.league, store.accounts, grudgeId, store.currentUserId, accept);
      persist(); render(); showToast(res.message);
    },

    changeGymTier(tier) {
      const { pvp } = getEngines();
      const me = getMe();
      if (me.gymTier === tier) return;
      const moveCosts = (pvp && pvp.GYM_MOVE_COSTS_V140) || { 1: 0, 2: 600, 3: 6000, 4: 15000, 5: 40000 };
      const cost = tier > me.gymTier ? (moveCosts[tier] || 0) : 0;
      if (cost > 0 && me.cash < cost) { showToast(`이전 비용 부족 (${cost.toLocaleString()}만 원 필요)`); return; }
      me.cash -= cost;
      me.gymTier = tier;
      let spNote = "";
      if (pvp && typeof pvp.enforceGymTierSponsorCompatibilityV147 === "function") {
        const spChg = pvp.enforceGymTierSponsorCompatibilityV147(me, store.league, store.currentUserId, "체육관 등급 변경");
        if (spChg && spChg.changed && spChg.to) spNote = ` · 스폰서: ${spChg.to} 전환`;
      }
      persist(); render();
      showToast(`${pvp.GYMS[tier - 1].name} 이전 완료!${spNote}`);
    },

    useGymRoom(roomId, fighterId, moveId) {
      if (!checkAuthForMutation()) return;
      const { pvp } = getEngines();
      const me = getMe();
      if (!pvp || typeof pvp.useGymFacilityRoomV140 !== "function") { showToast("단련실 엔진 로드 대기 중"); return; }
      const res = pvp.useGymFacilityRoomV140(me, roomId, fighterId, moveId, { weekKey: me.weekKey });
      showToast(res.message);
      if (res.ok) { persist(); render(); }
    },

    setSideJob(job) { getMe().sideJob = job; persist(); render(); },
    signSponsor(name, baseWeekly) {
      const { pvp } = getEngines();
      const me = getMe();
      const spDef = (pvp && typeof pvp.getSponsorDefV143 === "function") ? pvp.getSponsorDefV143(name) : null;
      const curGymTier = Math.max(1, Math.min(5, Math.round(Number(me.gymTier) || 1)));
      if (spDef && !spDef.requireChamp && Array.isArray(spDef.allowedTiers) && !spDef.allowedTiers.includes(curGymTier)) {
        showToast(`[${spDef.name}]은(는) 현재 체육관 등급(T${curGymTier})에서 계약할 수 없습니다.`);
        return;
      }
      if (spDef && spDef.requireChamp) {
        const hasChamp = pvp && typeof pvp.accountHasChampionBeltV143 === "function"
          ? pvp.accountHasChampionBeltV143(me, store.league, store.currentUserId)
          : false;
        if (!hasChamp) {
          showToast(`[${spDef.name}]은(는) 챔피언 벨트 1개 이상 보유 시 해금됩니다.`);
          return;
        }
      }
      me.sponsor = spDef
        ? { id: spDef.id, name: spDef.name, baseWeekly: spDef.baseWeekly, tier: spDef.tier }
        : { name, baseWeekly };
      persist(); render();
      showToast(`[${me.sponsor.name}] 스폰서 계약 체결! (${me.sponsor.baseWeekly}만/주)`);
    },
    wakeUp() { const { pvp } = getEngines(); const res = pvp.wakeFromDormancy(getMe()); persist(); render(); showToast(res.message || "복귀 완료"); },
    resetLocalSandbox() {
      if (!confirm("로컬 테스트 캐시만 초기화할까요?\n(PIN 로그인 계정의 Supabase 영구 데이터는 삭제되지 않습니다.)")) return;
      localStorage.removeItem(LOCAL_STORE_KEY);
      store = createDefaultStore(bridge && bridge.getCurrentUser ? bridge.getCurrentUser() : null);
      persist(); render(); showToast("초기화 완료");
    }
  };

  function classifyLogLine(line) {
    if (line.startsWith("=== 경기 종료")) return "result";
    if (line.startsWith("===") || line.startsWith("---")) return "head";
    if (line.includes("★[시그니처]") || line.includes("[스위치 기습]") || line.includes("[엘리트 스텝]")) return "sig";
    if (line.includes("심판이 경기를 중단") || line.includes("서브미션 완성!")) return "finish";
    return "";
  }

  function startLogPlayback() {
    clearTimeout(playbackTimer);
    renderedLogCount = -1;
    syncLogToElapsed(viewerState.elapsedSec);
  }

  function skipLogPlayback() {
    clearTimeout(playbackTimer);
    if (!viewerState.timeline || !viewerState.timeline.length) {
      if (viewerState.match) viewerState.timeline = buildViewerTimeline(viewerState.match);
    }
    viewerState.elapsedSec = viewerState.durationSec || 900;
    viewerState.revealed = true;
    lastSpoilerRevealed = true;
    renderedLogCount = -1;
    render();
    updateViewerDom();
  }

  function renderHud() {
    const { gacha, pvp } = getEngines();
    const me = getMe();
    const gym = pvp.GYMS.find(g => g.tier === me.gymTier) || pvp.GYMS[0];
    const alignText = me.alignment >= 20 ? `선역 (+${me.alignment})` : me.alignment <= -20 ? `악역 (${me.alignment})` : `중립 (${me.alignment})`;
    const user = bridge && bridge.getCurrentUser ? bridge.getCurrentUser() : { isAuthenticated: true, nickname: "로컬", displayName: me.gymName };
    if (user.isAuthenticated && isGuestGymName(me.gymName)) {
      me.gymName = user.displayName || `${user.nickname} 짐`;
    }
    const displayGymName = user.isAuthenticated
      ? (isGuestGymName(me.gymName) ? (user.displayName || `${user.nickname} 짐`) : me.gymName)
      : (user.displayName || "게스트 체험 (조회·미리보기)");

    let banners = "";
    if (bridge && !user.isAuthenticated) {
      banners += `<div class="mma-banner lock"><span><strong>비로그인 미리보기 모드</strong> · 뽑기·로스터 등록·조기 은퇴·명예의 전당 수령은 상단 BNBC PIN 로그인 후 영구 저장됩니다.</span><span class="mma-badge purple">PIN 인증 필요</span></div>`;
    } else if (cloudSyncLoadingV154) {
      banners += `<div class="mma-banner info"><span>☁️ <strong>서버에서 내 계정 불러오는 중...</strong> (PC·모바일 DB 일치 확인)</span></div>`;
    } else if (cloudSyncErrorV154) {
      banners += `<div class="mma-banner warn"><span>⚠️ <strong>서버 계정 동기화 대기:</strong> ${esc(cloudSyncErrorV154)}</span>${renderResyncBtnHtmlV150(true)}</div>`;
    }
    if (me.status === "DORMANT") {
      banners += `<div class="mma-banner info"><span>현재 동면 상태입니다. 복귀 시 소속 선수 ELO -50 후 재개됩니다.</span><button class="mma-btn primary sm" data-act="wakeUp">동면 해제 및 복귀</button></div>`;
    }
    if (me.bankruptcyWarning) {
      banners += `<div class="mma-banner danger"><span>파산 유예 1주 경보! 이번 주 정산 후 잔고가 ${gym.debtLimit}만 원 미만이면 폐업합니다. (뽑기권·천장·유산은 영구 보존)</span></div>`;
    }
    if (store.uiWeekly.lastSettlementReport) {
      const r = store.uiWeekly.lastSettlementReport;
      banners += `<div class="mma-banner warn"><span>직전 주 정산 결과: 수입 +${r.totalIncome}만 / 지출 -${r.totalExpense}만 / 순손익 ${r.netChange >= 0 ? "+" : ""}${r.netChange}만 (잔고 ${r.cashAfter}만)</span></div>`;
    }

    return `
      <div class="mma-hud">
        <div class="mma-hud-top">
          <div class="mma-row">
            <h1 class="mma-title"><span>${esc(displayGymName)}</span> · MMA MANAGER</h1>
            <span class="mma-badge gold">${esc((window.BNBC_VERSION || "v111") + " · " + (window.BNBC_BUILD_DATE || "2026.12.29"))}</span>
            <span class="mma-badge purple">관장 유산 Lv.${me.legacyLevel} (+${me.legacyLevel * 5}%)</span>
            <span class="mma-badge ${me.alignment >= 20 ? "mint" : me.alignment <= -20 ? "red" : ""}">${alignText}</span>
          </div>
          <div class="mma-row">
            ${bridge ? `<button class="mma-btn gold sm" data-act="claimBnbc">BNBC 예측·퀴즈 보상 수령</button>` : ""}
            ${renderResyncBtnHtmlV150(true)}
            <button class="mma-btn danger sm" data-act="resetSandbox" title="브라우저 캐시만 초기화합니다. 먼저 재연동을 시도하세요">로컬 초기화</button>
          </div>
        </div>
        <div class="mma-hud-grid">
          <div class="mma-kpi"><div class="k">시즌 / 주차 (KST)</div><div class="v c-blue">시즌 ${getKstScheduleV98().season} · ${getKstScheduleV98().weekNumber}주차</div></div>
          <div class="mma-kpi"><div class="k">체육관 잔고 (한도 ${gym.debtLimit}만)</div><div class="v ${me.cash < 0 ? "c-red" : "c-mint"}">${me.cash.toLocaleString()}만 원</div></div>
          <div class="mma-kpi" title="매주 월요일 00:00 KST 리셋되는 주간 무료 뽑기 잔여 횟수와 보유 티켓(무제한 사용 가능)"><div class="k">무료 뽑기 / 티켓</div><div class="v c-gold">무료 ${typeof gacha.getFreePullsRemaining === "function" ? gacha.getFreePullsRemaining(me) : Math.max(0, gacha.CONFIG.WEEKLY_PULL_LIMIT - (me.weeklyPullUsed || 0))}/${gacha.CONFIG.WEEKLY_PULL_LIMIT} · 티켓 ${me.tickets}장</div></div>
          <div class="mma-kpi" title="200회 도달 시 메인카드 1장 + 언더카드 2장(총 3장) 확정 지급"><div class="k">천장 (200회: 메인1+언더2)</div><div class="v c-purple">${me.pityBlack} / ${gacha.CONFIG.PITY_MAINCARD_200_LIMIT}</div></div>
          <div class="mma-kpi"><div class="k">명예의 전당(HOF)</div><div class="v c-gold">${(me.hallOfFame || []).length} / ${gacha.CONFIG.HOF_MAX_SLOTS}명</div></div>
          <div class="mma-kpi"><div class="k">단련 교재</div><div class="v c-mint">${me.trainingManualExp || 0} EXP</div></div>
        </div>
      </div>
      ${banners}`;
  }


  // === v103: BB SPARRING 일일 도전 제한(KST 기준, PIN 사용자별 localStorage 영구 저장) & 성장 결과 ===
  let lastSparringGrowthV103 = null;
  // v118: 라이브 재생 완료 전 스포일러 완전 차단 플래그
  let isPlaybackFinishedV118 = true;
  function revealMatchResultV118() {
    if (isPlaybackFinishedV118) return;
    isPlaybackFinishedV118 = true;
    try {
      const m = viewerState && viewerState.match;
      if (m && m.sideA && m.sideB && m.result && m.result.winner) {
        const res = m.result;
        const mode = m.isOfficial ? "BB_LIVE" : (m.isAiSparring ? "CASUAL_SPARRING" : "BB_SPARRING");
        recordH2hMatchV157(getMe(), {
          weekKey: store && store.weekKey,
          mode,
          nameA: (m.sideA.fighter && m.sideA.fighter.name) || m.sideA.fighterName || m.sideA.gymName,
          nameB: (m.sideB.fighter && m.sideB.fighter.name) || m.sideB.fighterName || m.sideB.gymName,
          winnerSide: res.winner === "B" ? "B" : "A",
          method: res.method || "DEC",
          round: res.finishRound || res.round || m.totalRounds || 1,
          clockSec: res.finishClockSec || res.clockSec || 0,
          isAiRookie: Boolean(m.isAiSparring || (m.sideB.fighter && m.sideB.fighter.isAiRookie))
        });
      }
    } catch (_) {}
    if (typeof render === "function") try { render(); } catch (_) {}
  }
  function renderModeHeroBannerV118(subTab) {
    if (subTab === "casualsparring") {
      return `<div class="mma-mode-hero-v118 casual">
        <div class="mh-left">
          <div class="mh-eyebrow">TRAINING ROOM · 평소 스파링</div>
          <h3 class="mh-title">평소 스파링 연습장</h3>
        </div>
        <span class="mh-badge">vs AI · 상시 연습 · 3분 × 3R</span>
      </div>`;
    }
    if (subTab === "bbsparring") {
      return `<div class="mma-mode-hero-v118 bbsparring">
        <div class="mh-left">
          <div class="mh-eyebrow">OFFICIAL SPARRING · BB 스파링</div>
          <h3 class="mh-title">공식 BB 스파링 아레나</h3>
        </div>
        <span class="mh-badge">금~일 공식 스파링 · PIN 전용 · 5분 × 3R</span>
      </div>${(typeof window !== "undefined" && window.BNBC_SPARRING_ENGINE) ? window.BNBC_SPARRING_ENGINE.renderStatusBarHtml() : ""}`;
    }
    return `<div class="mma-mode-hero-v118 bblive">
      <div class="mh-left">
        <div class="mh-eyebrow"><span class="mma-live-pulse-dot-v118"></span> ON AIR / LIVE · MAIN BROADCAST</div>
        <h3 class="mh-title">BB LIVE 공식 중계석</h3>
      </div>
      <span class="mh-badge">수요일 본대회 · 타이틀전/파이트나이트</span>
    </div>`;
  }
  let sparringSelectedOppKeyV103 = "AUTO";
  let casualSelectedAiTierV105 = "UNDERCARD";

  function getCasualSparringStatusUiV105(nowMs = Date.now()) {
    const { pvp } = getEngines();
    if (pvp && typeof pvp.getCasualSparringStatus === "function") return pvp.getCasualSparringStatus(nowMs);
    const kst = new Date(nowMs + 9 * 3600 * 1000);
    const dow = kst.getUTCDay();
    const hour = kst.getUTCHours();
    const minute = kst.getUTCMinutes();
    const isWed = dow === 3;
    const isWedBlocked = isWed && ((hour > 18) || (hour === 18 && minute >= 1));
    const dateKey = `${kst.getUTCFullYear()}-${String(kst.getUTCMonth() + 1).padStart(2, "0")}-${String(kst.getUTCDate()).padStart(2, "0")}`;
    return {
      canChallenge: !isWedBlocked,
      isWednesday: isWed,
      isWedEveningBlocked: isWedBlocked,
      dateKey,
      label: "평소 스파링",
      subLabel: "일상 연습 · vs AI · 3분 × 3R (총 9분)",
      roundSec: 180,
      totalRounds: 3,
      durationSec: 540,
      aiTiers: [
        { code: "STREET", label: "스트리트 (입문)" },
        { code: "LOCAL", label: "로컬 (초급)" },
        { code: "UNDERCARD", label: "언더카드 (중급)" },
        { code: "MAINCARD", label: "메인카드 (상급)" },
        { code: "TITLE", label: "타이틀급 (고수)" }
      ],
      reason: isWedBlocked ? "수요일 18:01~23:59 KST는 공식 BB LIVE 준비·진행 시간이라 BB 스파링이 잠시 잠깁니다." : (isWed ? "수요일 18:00 KST까지 BB 스파링 가능 (18:01~23:59 공식 BB LIVE 준비·진행으로 잠금)" : "")
    };
  }

  function getBbSparringCfgV103() {
    const { pvp } = getEngines();
    return (pvp && pvp.BB_SPARRING_CONFIG) || {
      LABEL: "BB 스파링",
      SUB_LABEL: "공식 스파링데이",
      OPEN_DAYS_KST: [5, 6, 0],
      DAILY_LIMIT: 3,
      STORAGE_PREFIX: "bnbc_bb_sparring_v103_"
    };
  }

  function getKstDateKeyV103(nowMs) {
    const { pvp } = getEngines();
    if (pvp && typeof pvp.getKstDateKey === "function") return pvp.getKstDateKey(nowMs);
    const d = new Date((nowMs || Date.now()) + 9 * 60 * 60 * 1000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  }

  function getSparringStorageKeyV103(userId, dateKey) {
    const cfg = getBbSparringCfgV103();
    const ok = sanitizeOwnerKeyV104(userId || getOwnerKeyV98());
    return `${cfg.STORAGE_PREFIX}${ok}_${dateKey || getKstDateKeyV103()}`;
  }

  function getSparringUsedTodayV103(userId, dateKey) {
    try {
      const cfg = getBbSparringCfgV103();
      const dk = dateKey || getKstDateKeyV103();
      const ok = sanitizeOwnerKeyV104(userId || getOwnerKeyV98());
      let raw = localStorage.getItem(getSparringStorageKeyV103(ok, dk));
      if (raw === null && userId && userId !== ok) {
        raw = localStorage.getItem(`${cfg.STORAGE_PREFIX}${userId}_${dk}`);
      }
      const n = parseInt(raw || "0", 10);
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch (e) {
      return 0;
    }
  }

  function setSparringUsedTodayV241(userId, dateKey, val) {
    const safe = Math.max(0, Number(val) || 0);
    const dk = dateKey || getKstDateKeyV103();
    const ok = sanitizeOwnerKeyV104(userId || getOwnerKeyV98());
    try {
      localStorage.setItem(getSparringStorageKeyV103(ok, dk), String(safe));
      if (userId && userId !== ok) {
        const cfg = getBbSparringCfgV103();
        localStorage.setItem(`${cfg.STORAGE_PREFIX}${userId}_${dk}`, String(safe));
      }
    } catch (e) {}
    try {
      const meAcc = getMe();
      if (meAcc) {
        if (!meAcc.sparDailyCount || typeof meAcc.sparDailyCount !== "object") meAcc.sparDailyCount = {};
        meAcc.sparDailyCount[dk] = safe;
      }
    } catch (e) {}
    return safe;
  }

  function incrementSparringUsedTodayV103(userId, dateKey) {
    const next = getSparringUsedTodayV103(userId, dateKey) + 1;
    return setSparringUsedTodayV241(userId, dateKey, next);
  }

  function getBbSparringStatusUiV103() {
    const { pvp } = getEngines();
    const uid = store.currentUserId || "guest";
    const dk = getKstDateKeyV103();
    const lsUsed = getSparringUsedTodayV103(uid, dk);
    let accUsed = 0;
    try {
      const meAcc = getMe();
      if (meAcc && meAcc.sparDailyCount && typeof meAcc.sparDailyCount === "object") {
        accUsed = Math.max(0, Number(meAcc.sparDailyCount[dk]) || 0);
      }
    } catch (e) {}
    const _pendingCntV241 = getPendingOutgoingSsotV241().length;
    const _meForCntV241 = getMe();
    const _completedTodayV241 = (_meForCntV241 && Array.isArray(_meForCntV241.bbSparHistory))
      ? _meForCntV241.bbSparHistory.filter(h => h && String(h.dateKey || "").slice(0, 10) === dk).length
      : 0;
    const used = Math.min(3, Math.max(lsUsed, accUsed, _pendingCntV241 + _completedTodayV241));
    if (pvp && typeof pvp.getBbSparringStatus === "function") {
      return pvp.getBbSparringStatus(Date.now(), used);
    }
    const cfg = getBbSparringCfgV103();
    const d = new Date(Date.now() + 9 * 60 * 60 * 1000).getUTCDay();
    const isOpenDay = cfg.OPEN_DAYS_KST.includes(d);
    const remaining = Math.max(0, cfg.DAILY_LIMIT - used);
    return { label: cfg.LABEL, dateKey: dk, isOpenDay, isWednesday: d === 3, dailyLimit: cfg.DAILY_LIMIT, used, remaining, canChallenge: isOpenDay && remaining > 0, reason: "" };
  }

  // v241: Unified pending outgoing list SSoT shared by inline cards, top badge, and hub modal
  function getRoomDedupeKeyV241(r) {
    if (!r) return "";
    const rid = String(r.roomId || r.room_id || r.id || "").trim();
    if (rid) return "id:" + rid;
    const opp = String(r.opponentNick || r.opponent_nick || r.targetNick || r.guestNick || "").trim().toLowerCase();
    const fn = String((r.opponentFighter && r.opponentFighter.name) || r.opponentFighterName || "").trim().toLowerCase();
    return (opp || fn) ? ("pair:" + opp + "::" + fn) : "";
  }

  function getBridgeSafeV241() {
    if (typeof window !== "undefined" && window.BNBC_CORE && typeof window.BNBC_CORE.getBridge === "function") {
      const cb = window.BNBC_CORE.getBridge();
      if (cb) return cb;
    }
    if (typeof window !== "undefined") {
      if (window.BNBC_MMA_BRIDGE) return window.BNBC_MMA_BRIDGE;
      if (window.BNBCMmaBridge) return window.BNBCMmaBridge;
    }
    return (typeof bridge !== "undefined" && bridge) ? bridge : null;
  }

  function getLiveAuthSafeV241(br) {
    if (br && typeof br.getCurrentUser === "function") {
      try {
        const u = br.getCurrentUser();
        if (u && (u.nickname || u.userId || u.id)) return u;
      } catch (e) {}
    }
    if (typeof window !== "undefined") {
      const live = window.BNBC_SUPABASE_LIVE;
      if (live && typeof live.getAuthenticatedMember === "function") {
        try {
          const m = live.getAuthenticatedMember();
          if (m && (m.nickname || m.userId || m.id || m.name)) return m;
        } catch (e) {}
      }
      if (window.BNBC_AUTH && typeof window.BNBC_AUTH.getSession === "function") {
        try {
          const s = window.BNBC_AUTH.getSession();
          if (s && (s.nickname || s.userId || s.id || s.name)) return s;
        } catch (e) {}
      }
    }
    return null;
  }

  function createSparringInviteSafeV241(payload) {
    const br = getBridgeSafeV241();
    if (br && typeof br.createSparringInviteV174 === "function") {
      return Promise.resolve(br.createSparringInviteV174(payload));
    }
    // Direct PostgREST fallback when bridge object is not yet mounted
    const live = (typeof window !== "undefined") ? window.BNBC_SUPABASE_LIVE : null;
    const cfg = (live && typeof live.getConfig === "function") ? live.getConfig() : null;
    const url = String((cfg && cfg.url) || (live && (live.url || live.supabaseUrl)) || "").replace(/\/+$/, "");
    const key = String((cfg && (cfg.anonKey || cfg.key)) || (live && (live.anonKey || live.key || live.supabaseKey)) || "");
    const fn = (typeof fetch === "function") ? fetch : null;
    if (!url || !key || !fn) {
      return Promise.resolve({ ok: false, error: "Supabase 연결 설정을 찾을 수 없습니다 (브리지·PostgREST 미초기화)" });
    }
    const auth = getLiveAuthSafeV241(br);
    const nick = String((payload && payload.challengerNick) || (auth && (auth.nickname || auth.name || auth.id)) || "");
    const pin = String((payload && payload.challengerPin) || (auth && auth.pin) || "");
    if (!nick || !pin) {
      return Promise.resolve({ ok: false, error: "로그인 세션(PIN)을 확인할 수 없습니다 (재로그인 필요)" });
    }
    return fn(url + "/rest/v1/rpc/create_bnbc_sparring_invite", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": key,
        "Authorization": "Bearer " + key
      },
      body: JSON.stringify({
        p_room_id: String(payload.roomId || ""),
        p_week_key: String(payload.weekKey || ""),
        p_challenger_id: String(payload.challengerId || payload.hostId || ""),
        p_challenger_nick: nick,
        p_challenger_pin: pin,
        p_opponent_id: String(payload.opponentId || payload.guestId || ""),
        p_opponent_nick: String(payload.opponentNick || ""),
        p_weight_class: String(payload.weightClass || "LIGHT"),
        p_challenger_fighter: payload.challengerFighter || {},
        p_opponent_fighter: payload.opponentFighter || {},
        p_match_seed: String(payload.matchSeed || "")
      })
    }).then(function (resp) {
      return resp.text().then(function (txt) {
        let data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) {}
        if (!resp.ok) {
          const code = (data && data.code) ? (" / " + data.code) : "";
          const msg = (data && (data.message || data.error)) || ("HTTP " + resp.status);
          return { ok: false, status: resp.status, code: data && data.code, error: "HTTP " + resp.status + code + " " + msg };
        }
        if (data && data.ok === false) {
          return { ok: false, error: data.error || data.message || "RPC_REJECTED", raw: data };
        }
        return Object.assign({ ok: true, roomId: payload.roomId }, data || {});
      });
    }).catch(function (err) {
      return { ok: false, error: (err && err.message) || "NETWORK_ERROR" };
    });
  }



  function hydrateFighterForBoutV241(stub, ownerNick) {
    const base = (stub && typeof stub === "object") ? Object.assign({}, stub) : {};
    const targetName = String(base.name || "").trim();
    const targetId = String(base.id || "").trim();
    const normN = s => (typeof window !== "undefined" && window.BNBC_CORE && typeof window.BNBC_CORE.normNick === "function")
      ? window.BNBC_CORE.normNick(s)
      : String(s || "").trim().toLowerCase().replace(/[\s_]+/g, "");
    const ownerKey = normN(ownerNick);
    const pool = [];
    try {
      if (store && store.accounts && typeof store.accounts === "object") pool.push(store.accounts);
      const merged = (typeof getMergedPinAccountsV128 === "function") ? getMergedPinAccountsV128() : null;
      if (merged && typeof merged === "object") pool.push(merged);
      const br = getBridgeSafeV241();
      if (br && typeof br.getHubAccounts === "function") {
        const hb = br.getHubAccounts();
        if (hb && typeof hb === "object") pool.push(hb);
      }
    } catch (e) {}

    let found = null;
    for (let pi = 0; pi < pool.length && !found; pi++) {
      const accs = pool[pi];
      const keys = Object.keys(accs);
      for (let ki = 0; ki < keys.length && !found; ki++) {
        const acc = accs[keys[ki]];
        if (!acc) continue;
        const roster = Array.isArray(acc.roster) ? acc.roster : [];
        for (let ri = 0; ri < roster.length; ri++) {
          const rf = roster[ri];
          if (!rf) continue;
          const idMatch = targetId && String(rf.id || "") === targetId;
          const nameMatch = targetName && String(rf.name || "").trim() === targetName;
          const ownerMatch = ownerKey && (normN(acc.nickname || acc.gymName || keys[ki]) === ownerKey);
          if (idMatch || (nameMatch && ownerMatch) || (!found && nameMatch)) {
            found = rf;
            if (idMatch || (nameMatch && ownerMatch)) break;
          }
        }
      }
    }
    const mergedF = found ? Object.assign({}, found, base, { stats: Object.assign({}, found.stats || {}, base.stats || {}) }) : base;
    const rawS = mergedF.stats || {};
    const stats = {
      STR: Number(rawS.STR ?? rawS.str ?? rawS.striking ?? mergedF.striking ?? 50),
      POW: Number(rawS.POW ?? rawS.pow ?? rawS.power ?? mergedF.power ?? 50),
      SPD: Number(rawS.SPD ?? rawS.spd ?? rawS.speed ?? mergedF.speed ?? 50),
      WR:  Number(rawS.WR  ?? rawS.wr  ?? rawS.wrestling ?? mergedF.wrestling ?? 50),
      BJJ: Number(rawS.BJJ ?? rawS.bjj ?? rawS.grappling ?? mergedF.bjj ?? 50),
      CRD: Number(rawS.CRD ?? rawS.crd ?? rawS.cardio ?? mergedF.cardio ?? 50),
      CHN: Number(rawS.CHN ?? rawS.chn ?? rawS.chin ?? mergedF.chin ?? 50),
      MNT: Number(rawS.MNT ?? rawS.mnt ?? rawS.mental ?? mergedF.mental ?? 50)
    };
    const vals = Object.values(stats).filter(v => Number.isFinite(v) && v > 0);
    const calcOvr = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 50;
    mergedF.stats = stats;
    mergedF.ovr = Number(mergedF.ovr || (found && (found.ovr || found.effectiveGrade))) || calcOvr;
    mergedF.wins = Number(mergedF.wins ?? (found && found.wins) ?? 0);
    mergedF.losses = Number(mergedF.losses ?? (found && found.losses) ?? 0);
    // v241: 3개 모드 공통 파이터 능력치·성향·스타일·고유 시그니처·스폰서 완전 보존
    if (found) {
      if (!mergedF.archetypeCode && found.archetypeCode) mergedF.archetypeCode = found.archetypeCode;
      if (!mergedF.tactic && found.tactic) mergedF.tactic = Object.assign({}, found.tactic);
      if ((!Array.isArray(mergedF.traits) || !mergedF.traits.length) && Array.isArray(found.traits)) mergedF.traits = found.traits.slice();
      if (!mergedF.signatureMove && found.signatureMove) mergedF.signatureMove = found.signatureMove;
      if ((!Array.isArray(mergedF.signatureMoves) || !mergedF.signatureMoves.length) && Array.isArray(found.signatureMoves)) mergedF.signatureMoves = found.signatureMoves.slice();
      if (!mergedF.sponsor && found.sponsor) mergedF.sponsor = found.sponsor;
      if (!mergedF.rageMode && found.rageMode) mergedF.rageMode = found.rageMode;
      if ((!Array.isArray(mergedF.moves) || !mergedF.moves.length) && Array.isArray(found.moves)) mergedF.moves = found.moves.slice();
    }
    return mergedF;
  }

  const _recordedSparIdsV241 = new Set();
  function normNickKeyV241(s) {
    return String(s || "").replace(/[\u200B-\u200D\uFEFF]/g, "").trim().toLowerCase().replace(/[\s_]+/g, "");
  }
  function applySparResultToFighterV241(f, isWin, isDraw, methodStr) {
    if (!f || typeof f !== "object") return;
    if (!f.bbSparRecord || typeof f.bbSparRecord !== "object") {
      f.bbSparRecord = { w: 0, l: 0, d: 0, ko: 0, tko: 0, sub: 0, dec: 0, streak: 0 };
    }
    const sr = f.bbSparRecord;
    sr.w = Number(sr.w || sr.wins || 0) || 0;
    sr.l = Number(sr.l || sr.losses || 0) || 0;
    sr.d = Number(sr.d || sr.draws || 0) || 0;
    sr.ko = Number(sr.ko || 0) || 0;
    sr.tko = Number(sr.tko || 0) || 0;
    sr.sub = Number(sr.sub || 0) || 0;
    sr.dec = Number(sr.dec || 0) || 0;
    sr.streak = Number(sr.streak || 0) || 0;
    const mUp = String(methodStr || "DEC").toUpperCase();
    if (isDraw) {
      sr.d += 1;
      sr.streak = 0;
    } else if (isWin) {
      sr.w += 1;
      sr.streak += 1;
      if (mUp.includes("TKO")) sr.tko += 1;
      else if (mUp.includes("KO")) sr.ko += 1;
      else if (mUp.includes("SUB")) sr.sub += 1;
      else sr.dec += 1;
    } else {
      sr.l += 1;
      sr.streak = 0;
    }
    sr.wins = sr.w;
    sr.losses = sr.l;
    sr.draws = sr.d;
    // Note: intentionally NEVER mutates f.bbLiveRecord or f.finishHistory (BB LIVE / 타이틀전 우선권 100% 보호)
  }
  function findRosterFighterInStoreV241(acc, fighterRef) {
    if (!acc || !acc.roster || !fighterRef) return null;
    const fid = String(fighterRef.id || fighterRef.fighterId || "");
    const fname = String(fighterRef.name || "").trim().toLowerCase();
    for (const wc of ["LIGHT", "HEAVY"]) {
      const list = acc.roster[wc];
      if (!Array.isArray(list)) continue;
      const found = list.find(x => x && ((fid && String(x.id || "") === fid) || (fname && String(x.name || "").trim().toLowerCase() === fname)));
      if (found) return found;
    }
    return null;
  }
  function recordBbSparringResultBothSidesV241(rid, simRes, chNick, opNick, chF, opF, opts) {
    const key = String(rid || "");
    if (!key || _recordedSparIdsV241.has(key)) return { recorded: false, reason: "DUPLICATE_OR_EMPTY" };
    _recordedSparIdsV241.add(key);

    const wSide = (simRes && simRes.winner) || "DRAW";
    const isDraw = wSide === "DRAW";
    const aWon = wSide === "A" || (simRes && simRes.winnerName && chF && simRes.winnerName === chF.name);
    const bWon = wSide === "B" || (simRes && simRes.winnerName && opF && simRes.winnerName === opF.name);
    const method = (simRes && simRes.method) || "DEC";

    // Update live bout fighter objects
    applySparResultToFighterV241(chF, !isDraw && aWon, isDraw, method);
    applySparResultToFighterV241(opF, !isDraw && bWon, isDraw, method);

    const chId = (chF && (chF.id || chF.fighterId)) || ("F_A_" + normNickKeyV241(chNick));
    const opId = (opF && (opF.id || opF.fighterId)) || ("F_B_" + normNickKeyV241(opNick));
    const winnerId = isDraw ? "" : (aWon ? chId : opId);
    const loserId = isDraw ? "" : (aWon ? opId : chId);
    const histBase = {
      roomId: key,
      matchId: key,
      mode: "sparring",
      tag: "BB 스파링",
      isOfficial: false,
      isBbLive: false,
      isAiSparring: false,
      dateKey: (typeof getKstDateKeyV103 === "function") ? getKstDateKeyV103() : "",
      playedAtMs: Date.now(),
      redId: chId,
      blueId: opId,
      redName: (chF && chF.name) || chNick,
      blueName: (opF && opF.name) || opNick,
      winnerId: winnerId,
      loserId: loserId,
      winnerName: isDraw ? "DRAW" : (aWon ? ((chF && chF.name) || chNick) : ((opF && opF.name) || opNick)),
      method: method,
      finishRound: (simRes && simRes.finishRound) || null,
      finishTime: (simRes && simRes.finishTime) || null,
      redFighterSnapshot: { id: chId, name: (chF && chF.name) || chNick },
      blueFighterSnapshot: { id: opId, name: (opF && opF.name) || opNick }
    };

    const updatedAccounts = [];
    if (typeof store === "object" && store && store.accounts && typeof store.accounts === "object") {
      const kCh = normNickKeyV241(chNick);
      const kOp = normNickKeyV241(opNick);
      for (const acc of Object.values(store.accounts)) {
        if (!acc) continue;
        const ak = normNickKeyV241(acc.gymName || acc.nickname || acc.userId || "");
        const isChAcc = Boolean(kCh && ak === kCh);
        const isOpAcc = Boolean(kOp && ak === kOp);
        if (!isChAcc && !isOpAcc) continue;
        if (!Array.isArray(acc.bbSparHistory)) acc.bbSparHistory = [];
        const exists = acc.bbSparHistory.some(h => h && (h.roomId === key || h.matchId === key));
        if (!exists) {
          acc.bbSparHistory.unshift(Object.assign({}, histBase, {
            opponent: isChAcc ? opNick : chNick,
            outcome: isDraw ? "DRAW" : ((isChAcc ? aWon : bWon) ? "WIN" : "LOSS")
          }));
        }
        const rf = findRosterFighterInStoreV241(acc, isChAcc ? chF : opF);
        if (rf && rf !== (isChAcc ? chF : opF)) {
          applySparResultToFighterV241(rf, !isDraw && (isChAcc ? aWon : bWon), isDraw, method);
        }
        updatedAccounts.push(acc.gymName || acc.nickname || ak);
      }
    }
    // Ensure current viewer `me` always has it even if nick lookup differed
    if (opts && opts.me) {
      if (!Array.isArray(opts.me.bbSparHistory)) opts.me.bbSparHistory = [];
      if (!opts.me.bbSparHistory.some(h => h && (h.roomId === key || h.matchId === key))) {
        const isSender = (opts.role === "sender");
        opts.me.bbSparHistory.unshift(Object.assign({}, histBase, {
          opponent: isSender ? opNick : chNick,
          outcome: isDraw ? "DRAW" : ((isSender ? aWon : bWon) ? "WIN" : "LOSS")
        }));
      }
    }
    try {
      if (typeof localStorage !== "undefined") {
        const _rk238 = "bnbc_spar_reconciled_v241";
        const _raw238 = localStorage.getItem(_rk238);
        const _arr238 = _raw238 ? JSON.parse(_raw238) : [];
        if (Array.isArray(_arr238) && !_arr238.some(x => x && x.roomId === key)) {
          _arr238.unshift(histBase);
          localStorage.setItem(_rk238, JSON.stringify(_arr238.slice(0, 120)));
        }
      }
    } catch (_eLs238) {}
    try { if (typeof persist === "function") persist(); } catch (_eP238) {}
    return { recorded: true, roomId: key, updatedAccounts, winnerId, loserId, method };
  }
  if (typeof window !== "undefined") {
    window.BNBC_RECORD_BB_SPARRING_RESULT_V241 = recordBbSparringResultBothSidesV241;
    window.BNBC_RECONCILE_SPARRING_ROOMS_V241 = reconcileFinishedSparringRoomsV241;
    window.BNBC_CLEAR_STUCK_SPARRING_V241 = clearStuckSparringRoomV241;
  }
  function reconcileFinishedSparringRoomsV241(rooms, opts) {
    const o = opts || {};
    const list = Array.isArray(rooms) ? rooms : [];
    const meAcc = o.me || (typeof getMe === "function" ? getMe() : null);
    const myNick = normNickKeyV241(o.myNick || (meAcc && (meAcc.gymName || meAcc.nickname)) || (store && store.currentUserId) || "");
    const recovered = [];
    const skipped = [];
    for (const r of list) {
      if (!r) continue;
      const st = String(r.status || "").toLowerCase();
      if (st !== "finished" && st !== "completed" && st !== "ended") continue;
      const rid = String(r.roomId || r.room_id || r.id || "");
      if (!rid) continue;
      const chNick = String(r.challengerNick || r.challenger_nick || r.hostNick || "");
      const opNick = String(r.opponentNick || r.opponent_nick || r.targetNick || "");
      const kCh = normNickKeyV241(chNick);
      const kOp = normNickKeyV241(opNick);
      // Only reconcile rooms that involve me (when myNick is known)
      if (myNick && myNick !== kCh && myNick !== kOp) continue;
      // Already in me.bbSparHistory -> skip idempotently (0 dupes)
      if (meAcc && Array.isArray(meAcc.bbSparHistory) && meAcc.bbSparHistory.some(h => h && (h.roomId === rid || h.matchId === rid))) {
        skipped.push(rid);
        continue;
      }
      const chF = r.challengerFighter || r.challenger_fighter || { id: r.challengerFighterId || ("F_A_" + kCh), name: chNick + " 파이터" };
      const opF = r.opponentFighter || r.opponent_fighter || { id: r.opponentFighterId || ("F_B_" + kOp), name: opNick + " 파이터" };
      // Use server result if available; otherwise deterministic fallback from roomId hash
      let simRes = r.result || null;
      if (!simRes || !simRes.winner) {
        const wFlag = String(r.winner || r.winner_side || "").toUpperCase();
        const winnerSide = (wFlag === "A" || wFlag === "B" || wFlag === "DRAW") ? wFlag : (((typeof hashStrV96 === "function" ? hashStrV96(rid) : rid.length) % 2 === 0) ? "A" : "B");
        simRes = {
          winner: winnerSide,
          winnerName: winnerSide === "DRAW" ? "DRAW" : (winnerSide === "A" ? (chF.name || chNick) : (opF.name || opNick)),
          method: String(r.method || r.finish_method || "DEC"),
          finishRound: r.finishRound || r.finish_round || null,
          finishTime: r.finishTime || r.finish_time || null
        };
      }
      const role = (myNick && myNick === kCh) ? "sender" : "receiver";
      const recRes = recordBbSparringResultBothSidesV241(rid, simRes, chNick, opNick, chF, opF, { me: meAcc, role });
      if (recRes && recRes.recorded) recovered.push(rid);
      else skipped.push(rid);
    }
    return { ok: true, recovered, skipped, recoveredCount: recovered.length };
  }
  function clearStuckSparringRoomV241() {
    try {
      const eng = (typeof window !== "undefined") ? window.BNBC_SPARRING_ENGINE : null;
      if (eng && typeof eng.forceClearStuckRoom === "function") eng.forceClearStuckRoom("MANUAL_CLEAR_BUTTON");
    } catch (_e) {}
    if (typeof store === "object" && store) {
      store.activeSparringRoomV241 = null;
      store.lastSparStatusV241 = { type: "info", msg: "✅ 진행 중/좀비 스파링 방 상태를 정리했습니다. 다시 도전할 수 있습니다.", createdAt: Date.now() };
    }
    try { if (typeof persist === "function") persist(); } catch (_e) {}
    try { if (typeof render === "function") render(); } catch (_e) {}
    if (typeof showToast === "function") showToast("진행 중인 스파링 방을 정리했습니다. 이제 다시 도전할 수 있습니다.");
    return { ok: true };
  }

  const _startedSparRoomIdsV241 = new Set();
  function startSparringBoutFromRoomV241(room, opts) {
    if (!room) return { ok: false, reason: "NO_ROOM" };
    const o = (opts && typeof opts === "object") ? opts : {};
    const rid = String(o.roomId || room.roomId || room.room_id || room.id || "");
    if (!rid) return { ok: false, reason: "NO_ROOM_ID" };
    const _eng230 = (typeof window !== "undefined") ? window.BNBC_SPARRING_ENGINE : null;
    if (_eng230 && typeof _eng230.transition === "function") {
      const tr = _eng230.transition("ACCEPTED_LAUNCHING", { roomId: rid, startedAtMs: room.startedAtMs || Date.now() });
      if (!tr.ok && tr.reason === "DUPLICATE_ROOM_LAUNCH") return { ok: true, alreadyStarted: true, roomId: rid };
    }
    if (_startedSparRoomIdsV241.has(rid)) return { ok: true, alreadyStarted: true, roomId: rid };
    _startedSparRoomIdsV241.add(rid);

    const { combat, moves } = getEngines();
    const me = getMe() || { gymName: "내 짐", bbSparHistory: [] };
    const chNick = String(room.challengerNick || room.challenger_nick || room.hostNick || "도전자");
    const opNick = String(room.opponentNick || room.opponent_nick || room.targetNick || "수신자");
    const chF = hydrateFighterForBoutV241(room.challengerFighter || room.challenger_fighter || { id: "F_A", name: chNick + " 파이터", weightClass: room.weightClass || room.weight_class || "LIGHT" }, chNick);
    const opF = hydrateFighterForBoutV241(room.opponentFighter || room.opponent_fighter || { id: "F_B", name: opNick + " 파이터", weightClass: room.weightClass || room.weight_class || "LIGHT" }, opNick);
    const seed = hashStrV96(rid);
    const totalRounds = 3;
    const roundSec = 300;
    const simRes = (combat && typeof combat.simulateMatchV2 === "function")
      ? combat.simulateMatchV2(chF, opF, { movesDb: moves, totalRounds, roundSec, seed, coachNameA: chNick, coachNameB: opNick, matchMode: "BB_SPARRING" })
      : {
          winner: "A",
          winnerName: chF.name || chNick,
          method: "DEC",
          logs: [
            `=== BB 스파링 (5분 × 3R · 방 ${rid}): ${chF.name} vs ${opF.name} ===`,
            `1R: 양 선수가 링 중앙에서 탐색전을 펼칩니다.`,
            `2R: 치열한 타격과 클린치 공방이 이어집니다.`,
            `3R: 마지막 라운드까지 전력 승부!`,
            `=== 경기 종료: BB 스파링 완료 ===`
          ]
        };

    const matchObj = {
      matchId: rid,
      roomId: rid,
      mode: "sparring",
      sparType: "official_pvp",
      isOfficial: false,
      isBbLive: false,
      isAiSparring: false,
      seed,
      weightClass: room.weightClass || room.weight_class || chF.weightClass || "LIGHT",
      totalRounds,
      roundSec,
      durationSec: totalRounds * roundSec,
      startedAtMs: Date.now(),
      isRunning: true,
      sideA: { userId: chNick, gymName: chNick, fighter: chF },
      sideB: { userId: opNick, gymName: opNick, fighter: opF },
      result: simRes
    };

    if (typeof activeSubTab !== "undefined") activeSubTab = "bbsparring";
    if (typeof isPlaybackFinishedV118 !== "undefined") isPlaybackFinishedV118 = false;
    // FULL OCTAGON RESET & LIVE PLAYBACK LAUNCH (clears previous WINNER overlay / FINAL state!)
    if (typeof viewerState === "object" && viewerState) {
      if (typeof lastBellKey !== "undefined") lastBellKey = "";
      viewerState.match = matchObj;
      viewerState.timeline = (typeof buildViewerTimeline === "function") ? buildViewerTimeline(matchObj) : [];
      viewerState.durationSec = 900; // Official BB 스파링 5분 x 3R (15:00)
      viewerState.mode = "REPLAY";
      viewerState.elapsedSec = 0;
      viewerState.speed = 1;
      viewerState.paused = false;
      viewerState.revealed = false;
    }
    if (typeof lastSpoilerRevealed !== "undefined") lastSpoilerRevealed = false;
    if (typeof renderedLogCount !== "undefined") renderedLogCount = -1;
    if (typeof playbackLogs !== "undefined") playbackLogs = (matchObj.result && Array.isArray(matchObj.result.logs)) ? matchObj.result.logs.slice() : [];
    if (typeof playbackIdx !== "undefined") playbackIdx = 0;
    if (typeof saveActiveMatchStateV98 === "function") {
      try { saveActiveMatchStateV98(matchObj, { isCompleted: false, lastSpeed: 1 }); } catch (e) {}
    }
    if (typeof store === "object" && store) {
      store.activeSparringRoomV241 = matchObj;
      // Immediately clear pending card so 취소 (환불) NEVER stays visible after accept/finish!
      if (Array.isArray(store.pendingSparringRoomsV211)) {
        store.pendingSparringRoomsV211 = store.pendingSparringRoomsV211.filter(r => r && r.roomId !== rid);
      }
      store.lastSparStatusV241 = {
        type: "info",
        roomId: rid,
        oppName: opNick,
        serverOk: true,
        msg: `✅ 수락됨 · 경기 진행 중 (${chF.name} vs ${opF.name})`,
        createdAt: Date.now()
      };
      // v241: Record idempotently into BOTH sides' bbSparHistory + bbSparRecord (never touches BB LIVE title priority)
      recordBbSparringResultBothSidesV241(rid, simRes, chNick, opNick, chF, opF, { me, role: o.role });
      if (typeof persist === "function") persist();
    }
    if (typeof render === "function") render();
    if (typeof ensureViewerLoop === "function") ensureViewerLoop();
    if (typeof startLogPlayback === "function") startLogPlayback();
    // Auto scroll smoothly to octagon canvas + gold/emerald pulse
    const _scrollOct231 = () => {
      if (typeof document === "undefined") return;
      const cv = document.getElementById("mma-octagon-canvas");
      if (cv && typeof cv.scrollIntoView === "function") {
        cv.scrollIntoView({ behavior: "smooth", block: "center" });
        if (cv.style) {
          cv.style.outline = "2px solid #34d399";
          cv.style.boxShadow = "0 0 28px rgba(52,211,153,0.6)";
          setTimeout(() => { try { cv.style.outline = ""; cv.style.boxShadow = ""; } catch (e) {} }, 2500);
        }
      }
    };
    _scrollOct231();
    if (typeof setTimeout === "function") setTimeout(_scrollOct231, 140);
    showToast(`🔥 BB 스파링 시작! ${chF.name} vs ${opF.name}`);
    if (_eng230 && typeof _eng230.transition === "function") _eng230.transition("RUNNING", { roomId: rid, startedAtMs: matchObj.startedAtMs });
    return { ok: true, isRunning: true, roomId: rid, seed, isOfficial: false, isBbLive: false, match: matchObj };
  }

  if (typeof window !== "undefined") {
    window.BNBC_START_SPARRING_BOUT = startSparringBoutFromRoomV241;
    if (window.BNBC_CORE && window.BNBC_CORE.bus && typeof window.BNBC_CORE.bus.on === "function") {
      window.BNBC_CORE.bus.on("sparring:changed", function (payload) {
        if (payload && payload.action === "accept" && payload.room) {
          startSparringBoutFromRoomV241(payload.room, { role: payload.role || "receiver", roomId: payload.roomId });
        }
      });
    }
  }

  function getPendingOutgoingSsotV241() {
    const localList = (Array.isArray(store.pendingSparringRoomsV211) ? store.pendingSparringRoomsV211 : [])
      .filter(r => r && !r.refunded && String(r.status || "pending").toLowerCase() === "pending");
    const map = {};
    const out = [];
    localList.forEach(r => {
      const k = getRoomDedupeKeyV241(r);
      if (!k || map[k]) return;
      map[k] = true;
      out.push(r);
    });
    return out;
  }
  if (typeof window !== "undefined") {
    window.BNBC_GET_PENDING_OUTGOING_SSOT = getPendingOutgoingSsotV241;
  }

  // v241 Single Source of Truth (SSoT) for BB Sparring daily quota across Tab & Top Notification Modal
  function getSparringQuotaSsotV241() {
    const st = getBbSparringStatusUiV103();
    return {
      used: Math.max(0, Number(st.used) || 0),
      remaining: Math.max(0, Number(st.remaining) || 0),
      limit: Math.max(1, Number(st.dailyLimit) || 3),
      dateKey: st.dateKey || getKstDateKeyV103(),
      isOpenDay: Boolean(st.isOpenDay),
      canChallenge: Boolean(st.canChallenge),
      source: "mma-ui-ssot-v241"
    };
  }
  function setSparringQuotaSsotV241(nextUsed, dateKey) {
    const uid = store.currentUserId || "guest";
    const dk = dateKey || getKstDateKeyV103();
    const safe = setSparringUsedTodayV241(uid, dk, nextUsed);
    try { persist(); } catch (e) {}
    try { render(); } catch (e) {}
    return getSparringQuotaSsotV241();
  }
  if (typeof window !== "undefined") {
    window.BNBC_GET_SPARRING_QUOTA_SSOT = getSparringQuotaSsotV241;
    window.BNBC_SET_SPARRING_QUOTA_SSOT = setSparringQuotaSsotV241;
    window.BNBC_CANCEL_PENDING_SPARRING_SSOT = function (rid, opts) { return actions.cancelPendingSparringV241(rid, opts); };
  }

  function listRealSparringOpponentsV103(myWc) {
    const wc = myWc === "HEAVY" ? "HEAVY" : "LIGHT";
    const out = [];
    const myNorm = normBbKeyV173((getMe() && (getMe().nickname || getMe().memberId || getMe().gymName)) || store.currentUserId);
    const accounts = (typeof getMergedPinAccountsV128 === "function") ? getMergedPinAccountsV128() : ((bridge && typeof bridge.getHubAccounts === "function") ? bridge.getHubAccounts() : null);
    if (accounts && typeof accounts === "object") {
      Object.entries(accounts).forEach(([uid, acc]) => {
        if (!acc || !acc.roster || acc.isPendingJoin) return;
        if (isDummyOrAiGymV128(uid, acc)) return;
        const accNorm = normBbKeyV173(acc.nickname || acc.memberId || acc.gymName || uid);
        if (uid === store.currentUserId || (myNorm && accNorm === myNorm)) return;
        const pool = (Array.isArray(acc.roster[wc]) ? acc.roster[wc] : []).filter(f => f && !f.isRetired && !f.isAiSparring && (f.suspensionWeeks || 0) === 0);
        pool.forEach(f => {
          out.push({ key: `${uid}::${f.id}`, userId: uid, ownerNick: acc.nickname || acc.gymName || uid, gymName: acc.gymName || uid, sponsor: acc.sponsor || null, fighter: f, isAiSparring: false });
        });
      });
    }
    return out;
  }

  function renderExtendedStatsV103(f) {
    const { gacha } = getEngines();
    if (gacha && typeof gacha.ensureFighterV103Fields === "function") gacha.ensureFighterV103Fields(f);
    const ext = f.extStats || {};
    const rows = [
      { title: "방어 · 그래플링", cls: "def", items: [["TDD", "TDD"], ["SDEF", "SUB_DEF"], ["SOFF", "SUB_OFF"]] },
      { title: "타격 파워 세부",  cls: "pwr", items: [["PWR", "PWR"], ["R-H", "R_HAND"], ["L-H", "L_HAND"], ["R-K", "R_KICK"], ["L-K", "L_KICK"]] },
      { title: "센스 · 변칙 · 멘탈", cls: "tec", items: [["VIS", "VISION"], ["UNX", "UNORTHODOX"], ["MNT", "MENTAL"]] }
    ];
    return `<div class="mma-ext-stats-v103">${rows.map(g => `
      <div class="mma-ext-group ${g.cls}">
        <div class="mma-ext-gtitle">${g.title}</div>
        <div class="mma-ext-grid">
          ${g.items.map(([lbl, key]) => {
            const v = Number.isFinite(Number(ext[key])) ? Number(ext[key]) : (key === "MENTAL" && Number.isFinite(Number(f.mental)) ? Number(f.mental) : 55);
            const pct = Math.max(0, Math.min(100, Math.round(v)));
            const vTxt = Number.isInteger(v) ? String(v) : v.toFixed(1);
            const mTag = key === "MENTAL"
              ? (v >= 74 ? " · 강철 멘탈" : (v >= 50 ? " · 보통" : " · 다혈질"))
              : "";
            return `<div class="mma-ext-item${key === "MENTAL" ? " mental-item" : ""}" title="${key} ${vTxt}${mTag}">
              <div class="mma-ext-top"><span>${lbl}${esc(mTag)}</span><strong>${vTxt}</strong></div>
              <div class="mma-ext-bar"><i style="width:${pct}%"></i></div>
            </div>`;
          }).join("")}
        </div>
      </div>`).join("")}</div>`;
  }

  function renderFighterCard(f, traitMap) {
    const { gacha, content } = getEngines();
    gacha.ensureFighterV95Fields(f);
    if (typeof gacha.ensureFighterV117Fields === "function") gacha.ensureFighterV117Fields(f);
    const eff = gacha.getEffectiveStats(f);
    const wcV156 = f.weightClass === "HEAVY" ? "HEAVY" : "LIGHT";
    const schedV156 = getKstScheduleV98();
    const curRegV156 = loadBbLiveRegV100(schedV156.weekKey);
    const meV156 = getMe();
    const champLockInfoV156 = isHealthyChampionLockedV156(meV156, wcV156);
    const isThisChampLockedV156 = Boolean(champLockInfoV156 && String(champLockInfoV156.fighter.id) === String(f.id));
    const isOtherChampLockedV156 = Boolean(champLockInfoV156 && String(champLockInfoV156.fighter.id) !== String(f.id));
    const isSel = Boolean(isThisChampLockedV156 || (curRegV156 && curRegV156[wcV156] && String(curRegV156[wcV156].fighterId) === String(f.id)));
    const dispNameV156 = normalizeFighterNameV122(f.name);
    const regBtnLabelV156 = isThisChampLockedV156
      ? "챔피언 고정 출전"
      : (isSel ? (wcV156 === "HEAVY" ? "중량 출전 지정됨" : "경량 출전 지정됨") : "이번 주 출전 지정");
    const gradeMeta = gacha.GRADES[f.effectiveGrade || f.grade] || gacha.GRADES.LOCAL;
    const potBadge = f.potentialTag && POTENTIAL_BADGE[f.potentialTag] ? `<span class="mma-badge ${POTENTIAL_BADGE[f.potentialTag].cls}">${POTENTIAL_BADGE[f.potentialTag].text}</span>` : "";
    const perkBadge = f.blackPerk && gacha.BLACK_PERKS[f.blackPerk] ? `<span class="mma-badge black">★ ${gacha.BLACK_PERKS[f.blackPerk].name}</span>` : "";
    const promo = content.checkPromotionEligible(f);
    const ageCls = eff.curve.isRetireDue ? "red" : eff.curve.isDeclining ? "heavy" : eff.curve.phase === "PEAK" ? "mint" : "light";

    const mntValV116 = resolveFighterMentalV116(f);
    const mntBadgeV116 = getMentalGradeBadgeV116(mntValV116);
    const round2V144 = (n) => Math.round((Number(n) || 0) * 100) / 100;
    const fmtStatV144 = (n) => {
      const r = round2V144(n);
      return Number.isInteger(r) ? String(r) : String(r);
    };
    const statsHtml = STAT_KEYS.map(k => {
      const isMnt = k === "MNT";
      if (!isMnt && f.stats && Number.isFinite(Number(f.stats[k]))) {
        f.stats[k] = round2V144(f.stats[k]);
      }
      const base = isMnt ? Math.round(mntValV116) : round2V144(f.stats[k]);
      const inh = round2V144((f.inheritedBonus && f.inheritedBonus[k]) || 0);
      const cur = isMnt ? Math.round(Number.isFinite(Number(eff.stats[k])) ? Number(eff.stats[k]) : mntValV116) : round2V144(eff.stats[k]);
      const diff = round2V144(cur - base);
      const diffTxt = diff > 0 ? `<small class="c-mint">+${fmtStatV144(diff)}</small>` : diff < 0 ? `<small class="c-red">${fmtStatV144(diff)}</small>` : "";
      const spProg = Math.min(99, Math.max(0, Math.round(((f.statProgress && Number(f.statProgress[k])) || 0) * 100)));
      const paCap = Number(f.pa) || 99;
      const sparCap = getSparringCapUiV117(paCap);
      const capBadge = base >= paCap
        ? `<span class="mma-stat-cap-badge max">MAX</span>`
        : (base >= sparCap ? `<span class="mma-stat-cap-badge sparring">LIVE 돌파 필요</span>` : "");
      return `<div class="mma-stat-cell${isMnt ? " mnt-cell" : ""}" title="${isMnt ? esc(mntBadgeV116.tooltip) : `기본 ${fmtStatV144(base)} / 전승 +${fmtStatV144(inh)} / 숙련도 ${spProg}%`}"><div class="mma-stat-top-line"><span>${STAT_NAMES[k]} ${capBadge}</span><span>${fmtStatV144(cur)}${diffTxt}</span></div><div class="mma-stat-prog-wrap"><div class="mma-stat-prog-fill" style="width:${base >= paCap ? 100 : spProg}%"></div></div></div>`;
    }).join("");

    const traitsHtml = (f.traits || []).map(c => {
      const t = traitMap[c];
      if (!t) return "";
      const cls = t.group === "FLAW" ? "red" : t.group === "COMBAT_PRO" ? "mint" : "purple";
      return `<span class="mma-badge ${cls}" title="${esc(t.desc)}">${esc(t.name)}</span>`;
    }).join(" ");

    let injHtml = "";
    if ((f.suspensionWeeks || 0) > 0) {
      const canRehab = f.suspensionWeeks > 1 && f.injury && f.injury.rehabCostPerWeek > 0;
      injHtml = `
        <div style="background:var(--mma-red-dim); border:1px solid rgba(255,92,114,0.4); border-radius:8px; padding:7px 9px; font-size:0.78rem;">
          <strong>부상 결장 ${f.suspensionWeeks}주</strong> · ${esc(f.injury ? f.injury.part : "부상")}
          <div class="mma-row" style="margin-top:5px;">
            ${canRehab ? `<button class="mma-btn gold sm" data-act="payRehab" data-id="${f.id}">단축 치료 -1주 (${f.injury.rehabCostPerWeek}만)</button>` : ""}
            <button class="mma-btn ${f.forcedInjury !== "NONE" ? "danger" : ""} sm" data-act="toggleForced" data-id="${f.id}" ${store.uiWeekly.phase !== "CAMP" ? "disabled" : ""}>
              ${f.forcedInjury !== "NONE" ? "진통제 강행 ON" : "진통제 강행"}
            </button>
          </div>
        </div>`;
    }

    let retirePreviewHtml = "";
    if (retiringPreviewFighterId === f.id) {
      const candidates = getMyFighters().filter(x => x.id !== f.id);
      const tgt = candidates.find(x => x.id === retiringTargetFighterId) || candidates[0] || null;
      const pv = tgt ? gacha.previewEarlyRetirement(f, tgt) : null;
      retirePreviewHtml = `
        <div class="mma-retire-box">
          <strong>조기 은퇴 · 1% 능력치 전승 미리보기</strong>
          ${candidates.length ? `
            <div class="mma-row" style="margin:6px 0;">
              <select data-retire-target="${f.id}">
                ${candidates.map(c => `<option value="${c.id}" ${tgt && c.id === tgt.id ? "selected" : ""}>${esc(c.flag || "")} ${esc(c.name)} (전승 ${c.inheritCount || 0}/${gacha.CONFIG.INHERIT_MAX_COUNT})</option>`).join("")}
              </select>
              <button class="mma-btn gold sm" data-act="confirmEarlyRetire" data-id="${f.id}">전승 확정 은퇴</button>
            </div>
            ${pv ? `<div class="c-muted">전승량(1%): ${STAT_KEYS.map(k => `${STAT_NAMES[k]}+${pv.deltas[k]}`).join(" · ")} (누적 소수 보존, 스탯당 +${gacha.CONFIG.INHERIT_MAX_BONUS_PER_STAT} 상한)</div>` : ""}
          ` : `<div class="c-red" style="margin-top:4px;">전승받을 다른 현역 선수가 없습니다.</div>`}
        </div>`;
    }

    const lockPlan = isSel || (f.suspensionWeeks || 0) > 0;
    return `
      <div class="mma-fcard ${getTierCardClsV110(f)} ${isSel ? "selected" : ""} ${(f.suspensionWeeks || 0) > 0 ? "injured" : ""} ${eff.curve.isRetireDue ? "retiring" : ""}">
        <div style="display:flex; justify-content:space-between; gap:10px; align-items:flex-start;">
          ${renderFighterAvatarHtmlV111(f, { mode: "full", w: 78, h: 92 })}
          <div style="flex:1; min-width:0;">
            <strong style="font-size:1rem;">${esc(f.flag || "🏳️")} ${esc(dispNameV156)}</strong>${isThisChampLockedV156 ? ` <span class="mma-badge champ-lock-v156" title="${esc(CHAMP_LOCK_MSG_V156)}">챔피언 고정 출전</span>` : ""}
            <div class="mma-row" style="margin-top:3px;">
              <span class="mma-badge country">${esc(f.nationality || "대한민국")} (${esc(f.countryCode || "KR")})</span>
              <span class="mma-badge ${ageCls}">${eff.age}세 · ${esc(eff.curve.label)}</span>
              <span class="mma-badge ${f.weightClass === "LIGHT" ? "light" : "heavy"}">${f.weightClass === "LIGHT" ? "경량급" : "중량급"}</span>
              ${renderTierBadgeV110(f.effectiveGrade || f.grade, { hasBlackPot: hasBlackPotV110(f) })}
              ${renderStageBadgeV110(f.tier)}
              ${potBadge} ${perkBadge}
              <span class="mma-badge pers-${esc(resolvePersonalityV102(f).badgeCls)}" title="${esc(resolvePersonalityV102(f).desc)}">${esc(resolvePersonalityV102(f).name)}</span>
              ${renderFoulBadgeV117(f)} <span class="mma-badge mma-myweak-trg-v169" data-myweak-fid="${esc(f.id)}">약점 진단</span>
            </div>
          </div>
          <div style="text-align:right; font-size:0.8rem; white-space:nowrap; flex-shrink:0;">
            <strong class="c-mint">ELO ${f.elo || 1000}</strong>
            <div class="c-muted" style="white-space:nowrap;">${f.wins || 0}승 ${f.losses || 0}패 (PA ${f.pa})</div>
          </div>
        </div>
        <div class="c-muted" style="font-size:0.76rem;">
          ${esc(f.archetypeName)} · 키 ${f.body.height}cm · 팔 ${f.body.armReach}cm(${f.body.armDelta >= 0 ? "+" : ""}${f.body.armDelta}) · ${f.body.stance}<br/>
          주특기: <strong style="color:var(--mma-text)">${gacha.POCKET_LABEL[f.specialtyPocket]}</strong>${f.subPocket ? ` / 보조: <strong>${gacha.POCKET_LABEL[f.subPocket]}</strong>` : ""} · 기술 ${(f.moves || []).length}개 (시그니처 Lv.${f.signatureLevel || 1})
        </div>
        <div>
          <div style="display:flex; justify-content:space-between; font-size:0.76rem;">
            <span>단련도 <strong>${f.training || 0}/100</strong></span>
            <span>컨디션 <strong>${(f.condition || 1).toFixed(2)}</strong>${eff.curve.isDeclining ? ` · <span class="c-gold">35세+ 노쇠화 진행 중</span>` : ""}</span>
          </div>
          <div class="mma-bar-bg"><div class="mma-bar-fill" style="width:${f.training || 0}%"></div></div>
          ${promo.eligible ? `<button class="mma-btn gold sm" style="width:100%; margin-top:6px;" data-act="promote" data-id="${f.id}">한계 돌파 승급 실행! (${TIER_LABEL[promo.req.next]})</button>` : ""}
        </div>
        <div class="mma-scout-mnt-row"><span class="mma-mnt-badge ${mntBadgeV116.cls}" title="${esc(mntBadgeV116.tooltip)}">멘탈: ${esc(mntBadgeV116.label)} (${mntBadgeV116.val})</span></div><div class="mma-stat-mini mma-stat-mini-8">${statsHtml}</div>
        <div class="mma-focus-camp-row">
          <span><strong>집중 캠프 (+25%)</strong></span>
          <select data-focus-camp-id="${f.id}">
            ${Object.values(FOCUS_CAMP_META_V117).map(cm => `<option value="${cm.code}" ${(f.focusCamp || "STRIKE") === cm.code ? "selected" : ""}>${esc(cm.label)} · ${esc(cm.stats)}</option>`).join("")}
          </select>
        </div>
        ${renderExtendedStatsV103(f)}
        ${(() => {
          const cs = f.careerStats || {};
          const ft = Number(cs.fights) || 0;
          if (!ft) return `<div class="mma-cstat-strip empty">누적 경기 통계: 아직 기록된 경기가 없습니다 (스파링 · BB LIVE 완료 시 자동 누적)</div>`;
          const sp = cs.sigAtt > 0 ? Math.round((cs.sigLanded / cs.sigAtt) * 100) : 0;
          const tp = cs.tdAtt > 0 ? Math.round((cs.tdLanded / cs.tdAtt) * 100) : 0;
          return `<div class="mma-cstat-strip">
            <span>누적 <strong>${ft}경기</strong></span>
            <span>SIG <strong>${cs.sigLanded}/${cs.sigAtt}</strong> (${sp}%)</span>
            <span>TD <strong>${cs.tdLanded}/${cs.tdAtt}</strong> (${tp}%)</span>
            <span>CTRL <strong>${formatCtrlMmSsV102(cs.ctrlSec)}</strong></span>
            <span>KD <strong>${cs.kd}</strong></span>
          </div>`;
        })()}
        <div class="mma-row">${traitsHtml}</div>
        ${injHtml}
        <div style="margin-top:auto; padding-top:6px; border-top:1px solid rgba(255,255,255,0.06);">
          <div class="mma-row" style="margin-bottom:6px;">
            <button class="mma-btn ${isSel ? (isThisChampLockedV156 ? "gold" : "primary") : ""} sm" style="flex:1;" data-act="selectMatch" data-id="${f.id}" ${(isThisChampLockedV156 || isOtherChampLockedV156 || isFighterInjuredV156(f)) ? "disabled" : ""} title="${(isThisChampLockedV156 || isOtherChampLockedV156) ? esc(CHAMP_LOCK_MSG_V156) : ""}">
              ${regBtnLabelV156}
            </button>
            <button class="mma-btn sm" data-act="openCareerStats" data-id="${f.id}">📊 개인 통계</button>
            ${(() => {
              const _ageBtnV130 = (typeof gacha !== "undefined" && gacha.computeFighterAge) ? gacha.computeFighterAge(f) : (f.ageBase || 24);
              const _canEarly = _ageBtnV130 >= 30;
              const _canCer = _ageBtnV130 >= 45;
              return `<button class="mma-btn gold sm" data-act="retirePreview" data-id="${f.id}" ${_canEarly ? "" : "disabled"} title="${_canEarly ? "능력치 1% 전승 조기 은퇴" : `만 30세 이상부터 가능 (현재 ${_ageBtnV130}세)`}">조기 은퇴(1%·30세+)</button>
            <button class="mma-btn purple sm" data-act="ceremonyRetire" data-id="${f.id}" ${_canCer ? "" : "disabled"} title="${_canCer ? "45세 은퇴식 및 명예의 전당 헌액" : `45세 이상부터 가능 (현재 ${_ageBtnV130}세)`}">은퇴식→HOF(45세+)</button>`;
            })()}
            <button class="mma-btn danger sm" data-act="release" data-id="${f.id}">방출</button>
          </div>
          ${retirePreviewHtml}
          ${!lockPlan ? `
            <div style="display:grid; grid-template-columns:1.3fr 1fr; gap:5px; margin-top:6px;">
              <select data-plan-id="${f.id}" data-plan-field="weeklyPlan">
                <option value="TRAIN_STR" ${f.weeklyPlan === "TRAIN_STR" ? "selected" : ""}>단련: 타격·스피드</option>
                <option value="TRAIN_GRP" ${f.weeklyPlan === "TRAIN_GRP" ? "selected" : ""}>단련: 레슬링·주짓수</option>
                <option value="TRAIN_PHY" ${f.weeklyPlan === "TRAIN_PHY" ? "selected" : ""}>단련: 체력·파워·턱</option>
                <option value="TRAIN_MNT" ${f.weeklyPlan === "TRAIN_MNT" ? "selected" : ""}>멘탈 코칭 (MNT 집중)</option>
                <option value="REST" ${f.weeklyPlan === "REST" ? "selected" : ""}>휴식 (+컨디션)</option>
              </select>
              <select data-plan-id="${f.id}" data-plan-field="trainIntensity" ${f.weeklyPlan === "REST" ? "disabled" : ""}>
                <option value="NORMAL" ${f.trainIntensity === "NORMAL" ? "selected" : ""}>보통(부상 5%)</option>
                <option value="HIGH" ${f.trainIntensity === "HIGH" ? "selected" : ""}>고강도(12%)</option>
              </select>
            </div>` : `<div class="c-muted" style="font-size:0.74rem; margin-top:4px;">${isSel ? "이번 주 공식전 출전 준비 중" : "부상 재활 자동 휴식"}</div>`}
        </div>
      </div>`;
  }

  function renderRosterTab() {
    const { gacha } = getEngines();
    const me = getMe();
    const schedRosterV156 = getKstScheduleV98();
    enforceChampionRulesV156(me, schedRosterV156);
    const curRegRosterV156 = loadBbLiveRegV100(schedRosterV156.weekKey);
    const champNoticesV156 = (curRegRosterV156 && Array.isArray(curRegRosterV156.notices) ? curRegRosterV156.notices : []).filter(n => n && (n.type === "CHAMP_INJURY_VACATE" || n.type === "CHAMP_INJURY_HOLD"));
    const champBannerHtmlV156 = champNoticesV156.map(n => `<div class="mma-auto-replace-pill" style="margin-bottom:8px; border-color:${n.type === "CHAMP_INJURY_VACATE" ? "rgba(255,92,114,0.55)" : "rgba(251,191,36,0.55)"};">⚠️ ${esc(n.message)}</div>`).join("");
    const traitMap = getTraitMap(gacha);
    const slotHtml = (wc, idx) => {
      const f = (me.roster[wc] || [])[idx];
      if (f) return renderFighterCard(f, traitMap);
      return `<div class="mma-fcard empty"><span class="mma-badge ${wc === "LIGHT" ? "light" : "heavy"}">${wc === "LIGHT" ? "경량급" : "중량급"} 빈 슬롯 (${idx + 1}/2)</span><div class="c-muted">파이터 뽑기 탭에서 ${wc === "LIGHT" ? "경량급" : "중량급"} 선수를 영입하세요.</div><button class="mma-btn primary sm" data-act="goGacha" data-wc="${wc}">스카우트 이동</button></div>`;
    };
    const benchHtml = (me.bench || []).length
      ? me.bench.map(bf => {
          gacha.ensureFighterV95Fields(bf);
          const sameSlots = me.roster[bf.weightClass] || [];
          const swapBtns = sameSlots.length < ((gacha.CONFIG && gacha.CONFIG.ROSTER_PER_WEIGHT) || 3)
            ? `<button class="mma-btn primary sm" data-act="benchSwap" data-bid="${bf.id}" data-rid="">로스터 빈자리 승격</button>`
            : sameSlots.map(sf => `<button class="mma-btn sm" data-act="benchSwap" data-bid="${bf.id}" data-rid="${sf.id}">${esc(sf.name)}와 교체</button>`).join("");
          const bExpGain = (typeof gacha.getManualRefundExpByGradeV171 === "function") ? gacha.getManualRefundExpByGradeV171(bf.grade) : ((gacha.GRADES[bf.grade] || gacha.GRADES.STREET).manualExp);
          const relBtn = `<button class="mma-btn danger sm" data-act="releaseBench" data-bid="${bf.id}" title="보류함 방출 시 단련 교재 +${bExpGain} EXP 환원">방출·교재 환원 (+${bExpGain})</button>`;
          return `<div class="mma-move-item"><div style="display:flex;align-items:center;gap:8px;">${renderFighterAvatarHtmlV111(bf, { mode: "bust", w: 38, h: 38, className: "mma-avatar-bust sm" })}<div><strong>${esc(bf.flag || "")} ${esc(bf.name)}</strong> ${renderTierBadgeV110(bf.effectiveGrade || bf.grade, { hasBlackPot: hasBlackPotV110(bf), sm: true })} ${renderStageBadgeV110(bf.tier)} <span class="mma-badge country">${esc(bf.nationality || "")}</span> <span class="mma-badge ${bf.weightClass === "LIGHT" ? "light" : "heavy"}">${bf.weightClass === "LIGHT" ? "경량" : "중량"}</span> · ${esc(bf.archetypeName)} (PA ${bf.pa})</div></div><div class="mma-row">${swapBtns}${relBtn}</div></div>`;
        }).join("")
      : `<div class="c-muted">보류함이 비어 있습니다. (최대 2명 보관 가능 · 유지비 0원)</div>`;

    return `
      <div class="mma-card">
        <div class="mma-card-head">
          <div>
            <h2>6인 로스터 (경량급 3명 + 중량급 3명)</h2>
            <div class="c-muted">영입 시 18세 시작 · 현실 시간 7일마다 +1세 · 35세+ 노쇠화 진행 · 45세 은퇴 대기</div>
          </div>
          <button class="mma-btn primary" data-act="tab" data-tab="fight">2D 라이브 파이트 →</button>
        </div>
        ${champBannerHtmlV156}${renderTierLegendV110()}<div class="mma-grid-3">${slotHtml("LIGHT", 0)}${slotHtml("LIGHT", 1)}${slotHtml("LIGHT", 2)}${slotHtml("HEAVY", 0)}${slotHtml("HEAVY", 1)}${slotHtml("HEAVY", 2)}</div>
      </div>
      <div class="mma-card"><div class="mma-card-head"><h3>연습생 보류함 (${(me.bench || []).length}/2 · 유지비 0원)</h3></div>${benchHtml}</div>`;
  }


  // ===== v165: 레전드 20인 상체·얼굴(하프바디) 픽셀 초상화 오프스크린 캐시 =====
  const _legendPortraitCacheV165 = {};
  function legendAppearanceKeyV165(f, wc) {
    const safeF = Object.assign({
      id: (f && f.id) || ("LEG_" + (wc || "LIGHT") + "_" + ((f && f.name) || "UNKNOWN")),
      weightClass: wc || (f && f.weightClass) || "LIGHT",
      effectiveGrade: "LEGEND",
      grade: "LEGEND"
    }, f || {});
    const app = generatePixelAppearance(safeF, "A");
    return [
      safeF.id, safeF.name || "", app.skin || "", app.hair || "",
      app.hairStyle || "", app.beard || "", app.shorts || "", app.glove || "",
      app.trunkAccent || "", app.bodyType || ""
    ].join("|");
  }

  function getLegendPortraitDataUrlV165(f, wc) {
    if (typeof document === "undefined" || !f) return "";
    const safeF = Object.assign({
      id: f.id || ("LEG_" + (wc || "LIGHT") + "_" + (f.name || "UNKNOWN")),
      weightClass: wc || f.weightClass || "LIGHT",
      effectiveGrade: "LEGEND",
      grade: "LEGEND"
    }, f);
    const cacheKey = safeF.id + ":" + (wc || safeF.weightClass);
    if (_legendPortraitCacheV165[cacheKey]) return _legendPortraitCacheV165[cacheKey];
    try {
      const c = document.createElement("canvas");
      c.width = 76;
      c.height = 76;
      const ctx = c.getContext("2d");
      if (!ctx) return "";
      ctx.imageSmoothingEnabled = false;
      // 은은한 골드·다크 백드롭 (픽셀 선명도 극대화)
      const bg = ctx.createRadialGradient(38, 30, 6, 38, 38, 52);
      bg.addColorStop(0, "rgba(254, 240, 138, 0.28)");
      bg.addColorStop(0.5, "rgba(30, 41, 59, 0.85)");
      bg.addColorStop(1, "rgba(9, 13, 24, 1)");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 76, 76);

      const app = generatePixelAppearance(safeF, "A");
      const phys = typeof computeFighterPhysique === "function" ? computeFighterPhysique(app) : null;
      ctx.save();
      ctx.translate(38, 86);
      ctx.scale(1.45, 1.45);
      drawPixelFighter(ctx, 0, 0, app, "GUARD", 1, 0.35, false, false, {
        physique: phys,
        tier: "LEGEND"
      });
      ctx.restore();
      const url = c.toDataURL("image/png");
      _legendPortraitCacheV165[cacheKey] = url;
      return url;
    } catch (e) {
      return "";
    }
  }

  // ===== v140: 레전드 20인 개별 확률·능력치 팝업 모달 =====
  let legendModalFilterV140 = "ALL";
  function openLegendOddsModalV140() {
    if (typeof document === "undefined") return;
    const { gacha } = getEngines();
    const roster = (gacha && gacha.LEGEND_ROSTER_V135) || { LIGHT: [], HEAVY: [] };
    const gradeMeta = (gacha && gacha.GRADES && gacha.GRADES.LEGEND) || { rate: 0.00001, statRange: [59, 68], basePA: 120, sigLv: 3 };
    const tierPct = Number(gradeMeta.rate || 0.00001) * 100; // 0.001%
    const baseLo = (gradeMeta.statRange && gradeMeta.statRange[0]) || 59;
    const baseHi = (gradeMeta.statRange && gradeMeta.statRange[1]) || 68;
    const baseMid = (baseLo + baseHi) / 2;
    const lightCnt = (roster.LIGHT || []).length || 10;
    const heavyCnt = (roster.HEAVY || []).length || 10;
    const totalCnt = lightCnt + heavyCnt;
    const eachLightPct = lightCnt > 0 ? tierPct / lightCnt : 0;
    const eachHeavyPct = heavyCnt > 0 ? tierPct / heavyCnt : 0;

    let el = document.getElementById("bnbc-v140-legend-modal");
    if (!el) {
      el = document.createElement("div");
      el.id = "bnbc-v140-legend-modal";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-label", "레전드 20인 확률 및 능력치");
      document.body.appendChild(el);
      el.addEventListener("click", (ev) => {
        if (ev.target === el || (ev.target.closest && ev.target.closest("[data-lmod-close]"))) {
          el.classList.remove("open");
          return;
        }
        const tab = ev.target.closest && ev.target.closest("[data-lmod-wc]");
        if (tab) {
          legendModalFilterV140 = tab.getAttribute("data-lmod-wc") || "ALL";
          openLegendOddsModalV140();
        }
      });
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && el.classList.contains("open")) el.classList.remove("open");
      });
    }

    const statLabels = [
      ["STR", "타격"], ["SPD", "스피드"], ["CRD", "체력"], ["BJJ", "주짓수"],
      ["WR", "레슬링"], ["POW", "파워"], ["CHN", "턱"], ["MNT", "멘탈"]
    ];
    const list = [];
    if (legendModalFilterV140 === "ALL" || legendModalFilterV140 === "LIGHT") {
      (roster.LIGHT || []).forEach(f => list.push({ f, wc: "LIGHT", wcLbl: "경량급", eachPct: eachLightPct }));
    }
    if (legendModalFilterV140 === "ALL" || legendModalFilterV140 === "HEAVY") {
      (roster.HEAVY || []).forEach(f => list.push({ f, wc: "HEAVY", wcLbl: "중량급", eachPct: eachHeavyPct }));
    }
    const cardsHtml = list.map(({ f, wc, wcLbl, eachPct }) => {
      const bias = f.statBias || {};
      let sum = 0;
      const statsHtml = statLabels.map(([k, lbl]) => {
        const val = Math.max(0, Math.min(100, Math.round(baseMid + Number(bias[k] || 0))));
        sum += val;
        return `<div class="lmod-srow"><span>${lbl}</span><div class="lmod-bar"><i style="width:${val}%;"></i></div><strong>${val}</strong></div>`;
      }).join("");
      const ovr = Math.round(sum / 8);
      const portraitUrl = getLegendPortraitDataUrlV165(f, wc);
      const portraitHtml = portraitUrl
        ? `<img class="lmod-portrait-img-v165" src="${portraitUrl}" alt="${esc(f.name)} 프로필" width="68" height="68" decoding="async" />`
        : `<div class="lmod-portrait-fallback-v165">${esc(f.flag || "👑")}</div>`;
      return `
        <div class="lmod-card lmod-card-v165">
          <div class="lmod-top-v165">
            <div class="lmod-portrait-frame-v165" aria-hidden="true">
              <div class="lmod-portrait-inner-v165">${portraitHtml}</div>
              <span class="lmod-portrait-badge-v165">LEGEND</span>
            </div>
            <div class="lmod-head-info-v165">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <strong style="color:#fef9c3;font-size:0.92rem;">${esc(f.flag || "")} ${esc(f.name)}</strong>
                <span class="lmod-rate">${eachPct.toFixed(4)}%</span>
              </div>
              <div class="c-muted" style="font-size:0.71rem;margin:3px 0 0;line-height:1.35;">
                "${esc(f.nickname || "")}" · ${esc(wcLbl)} · ${esc(f.nationality || "")}<br/>
                기준 OVR <strong style="color:#fde047;">${ovr}</strong> (기본 ${baseLo}~${baseHi}+보정)
              </div>
            </div>
          </div>
          <div class="lmod-stats">${statsHtml}</div>
          <div style="font-size:0.71rem;color:#e2e8f0;border-top:1px dashed rgba(250,204,21,0.28);padding-top:5px;">
            <div>⚔ <strong>스타일:</strong> ${esc(f.style || "")} · <strong>시그니처:</strong> ${esc(f.signatureLabel || "")} (Lv.${gradeMeta.sigLv || 3})</div>
            <div class="c-muted" style="margin-top:2px;">★ 특성: ${esc((f.perkCode && gacha && gacha.BLACK_PERKS && gacha.BLACK_PERKS[f.perkCode] ? gacha.BLACK_PERKS[f.perkCode].name : f.perkCode) || "-")} · PA ${gradeMeta.basePA || 120} · 배너 확률 1/${wc === "LIGHT" ? lightCnt : heavyCnt}</div>
          </div>
        </div>`;
    }).join("");

    el.innerHTML = `
      <div class="lmod-panel">
        <div class="lmod-head">
          <div>
            <h3 style="margin:0;color:#fef08a;">👑 레전드(LEGEND) ${totalCnt}인 상세 확률 & 기준 능력치</h3>
            <div class="c-muted" style="font-size:0.76rem;margin-top:4px;">
              경량급 ${lightCnt}인 · 중량급 ${heavyCnt}인 · 티어 총 뽑기 확률 <strong style="color:#fde047;">${tierPct.toFixed(3)}%</strong> (각 배너 개별 <strong style="color:#fde047;">${eachLightPct.toFixed(4)}%</strong> · 1/${lightCnt}) ·
              블랙(BLACK) <strong>5명 명예의 전당(HOF) 헌액 시 확정 영입</strong> 가능
            </div>
          </div>
          <button type="button" class="lmod-close" data-lmod-close="1">✕ 닫기</button>
        </div>
        <div class="lmod-tabs">
          <button type="button" class="mma-btn sm ${legendModalFilterV140 === "ALL" ? "gold" : ""}" data-lmod-wc="ALL">전체 (${totalCnt}인)</button>
          <button type="button" class="mma-btn sm ${legendModalFilterV140 === "LIGHT" ? "gold" : ""}" data-lmod-wc="LIGHT">경량급 (${lightCnt}인 · 각 ${eachLightPct.toFixed(4)}%)</button>
          <button type="button" class="mma-btn sm ${legendModalFilterV140 === "HEAVY" ? "gold" : ""}" data-lmod-wc="HEAVY">중량급 (${heavyCnt}인 · 각 ${eachHeavyPct.toFixed(4)}%)</button>
        </div>
        <div class="lmod-grid">${cardsHtml}</div>
      </div>`;
    el.classList.add("open");
  }

  function renderGachaTab() {
    const { gacha } = getEngines();
    const me = getMe();
    const remQuota = typeof gacha.getFreePullsRemaining === "function" ? gacha.getFreePullsRemaining(me) : Math.max(0, gacha.CONFIG.WEEKLY_PULL_LIMIT - (me.weeklyPullUsed || 0));
    const can10 = remQuota >= 10;
    const cashLocked = me.cash < 0;

    const trayHtml = (me.pendingTray || []).length
      ? `<div class="mma-card"><div class="mma-card-head"><h3>${(bridge && bridge.getCurrentUser && bridge.getCurrentUser().isAuthenticated) ? "스카우트 결과 보관함" : "뽑기 미리보기 결과"} (${me.pendingTray.length}명)</h3><button class="mma-btn danger sm" data-act="dismantleTray">남은 선수 일괄 방출 → 단련 교재 환원</button></div><div class="mma-grid-3">${me.pendingTray.map(f => {
          gacha.ensureFighterV95Fields(f);
          const gm = gacha.GRADES[f.grade];
          const sameSlots = me.roster[f.weightClass] || [];
          const assignBtns = sameSlots.length < ((gacha.CONFIG && gacha.CONFIG.ROSTER_PER_WEIGHT) || 3)
            ? `<button class="mma-btn primary sm" data-act="trayRoster" data-tid="${f.id}" data-rid="">로스터 즉시 편입</button>`
            : sameSlots.map(sf => `<button class="mma-btn gold sm" data-act="trayRoster" data-tid="${f.id}" data-rid="${sf.id}">${esc(sf.name)} 교체</button>`).join("");
          return `<div class="mma-fcard ${getTierCardClsV110(f)} mma-tier-frame"><div class="mma-scout-hero">${renderFighterAvatarHtmlV111(f, { mode: "full", w: 80, h: 94 })}</div><div style="display:flex; justify-content:space-between; align-items:center; gap:6px;"><strong>${esc(f.flag || "")} ${esc(f.name)}</strong>${renderTierBadgeV110(f.grade, { hasBlackPot: hasBlackPotV110(f), suffix: f.isBonusPull ? " (+1보너스)" : "" })}</div><div class="mma-row"><span class="mma-badge country">${esc(f.nationality || "")}</span><span class="mma-badge ${f.weightClass === "LIGHT" ? "light" : "heavy"}">${f.weightClass === "LIGHT" ? "경량" : "중량"}</span>${f.potentialTag === "BLACK_POTENTIAL" ? `<span class="mma-badge black">블랙급 잠재력(PA ${f.pa})</span>` : `<span class="mma-badge">PA ${f.pa}</span>`}${f.blackPerk && gacha && gacha.BLACK_PERKS && gacha.BLACK_PERKS[f.blackPerk] ? `<span class="mma-badge black">★ ${esc(gacha.BLACK_PERKS[f.blackPerk].name)}</span>` : ""}</div><div class="mma-scout-mnt-row">${(() => { const mb = getMentalGradeBadgeV116(resolveFighterMentalV116(f)); return `<span class="mma-mnt-badge ${mb.cls}" title="${esc(mb.tooltip)}">MNT ${mb.val} · ${esc(mb.label)}</span>`; })()}</div><div class="c-muted" style="font-size:0.75rem;">${esc(f.archetypeName)} · 팔 ${f.body.armReach} / 다리 ${f.body.legReach} / ${f.body.stance}<br/>포켓: ${gacha.POCKET_LABEL[f.specialtyPocket]}${f.subPocket ? " + " + gacha.POCKET_LABEL[f.subPocket] : ""}</div><div class="mma-row" style="margin-top:auto;">${assignBtns}<button class="mma-btn sm" data-act="trayBench" data-tid="${f.id}">보류함</button></div></div>`;
        }).join("")}</div></div>` : "";

    return `
      <div class="mma-card">
        <div class="mma-card-head mma-scout-head-v120">
          <div class="mma-scout-head-left-v120">
            <h2>글로벌 파이터 스카우트 (주간 최대 20회 · 20개국 인명 풀)</h2>
            <div class="mma-scout-rates">
              <span class="c-muted">확률 100.0%:</span>
              ${renderTierBadgeV110("STREET", { sm: true, suffix: " 47.799%" })}
              ${renderTierBadgeV110("LOCAL", { sm: true, suffix: " 40.0%" })}
              ${renderTierBadgeV110("UNDERCARD", { sm: true, suffix: " 8.0%" })}
              ${renderTierBadgeV110("MAINCARD", { sm: true, hasBlackPot: true, suffix: " 3.0%(잠재력1.0%)" })}
              ${renderTierBadgeV110("TITLE", { sm: true, suffix: " 1.0%" })}
              ${renderTierBadgeV110("BLACK", { sm: true, suffix: " 0.2%" })}
              ${renderTierBadgeV110("LEGEND", { sm: true, suffix: " 0.001%" })}
              <span class="c-muted">(200회 천장: 메인카드 1 + 언더카드 2)</span>
            </div>
          </div>
          <div class="mma-row mma-scout-banner-btns-v120">
            <button class="mma-btn ${gachaBannerWeight === "LIGHT" ? "primary" : ""}" data-act="bannerWc" data-wc="LIGHT">경량급 배너</button>
            <button class="mma-btn ${gachaBannerWeight === "HEAVY" ? "gold" : ""}" data-act="bannerWc" data-wc="HEAVY">중량급 배너</button>
            <button type="button" class="mma-btn mma-legend-claim-btn" data-act="openLegendOddsModal">👑 레전드 20인 확률·능력치</button>
          </div>
        </div>
        ${renderTierLegendV110()}<div class="mma-grid-4" style="margin-bottom:12px;">
          <div class="mma-kpi"><div class="k">주간 무료 잔여</div><div class="v c-mint">${remQuota} / 20회</div></div>
          <div class="mma-kpi"><div class="k">메인카드 천장 (200회: 메인1+언더2)</div><div class="v c-purple">${me.pityBlack} / ${gacha.CONFIG.PITY_MAINCARD_200_LIMIT}</div></div>
          <div class="mma-kpi"><div class="k">10회 언더카드 보장</div><div class="v c-gold">${me.pityMaincard} / 10</div></div>
          <div class="mma-kpi"><div class="k">보유 뽑기권 / 현금</div><div class="v">${me.tickets}장 / ${me.cash.toLocaleString()}만</div></div>
        </div>
        <div class="mma-row" style="margin-bottom:6px;">
          <button class="mma-btn primary" data-act="pull" data-mode="SINGLE" data-pay="FREE" ${remQuota < 1 ? "disabled" : ""}>무료 1회 뽑기 (${remQuota}회 남음)</button>
          <button class="mma-btn gold" data-act="pull" data-mode="TEN" data-pay="FREE" ${!can10 ? "disabled" : ""}>무료 10회 뽑기 (잔여 ≥10)</button>
          <span class="c-muted" style="font-size:0.74rem;">매주 월요일 00:00 KST 20회 충전 · 티켓/현금은 20회 초과 자유 사용</span>
        </div>
        <div class="mma-row">
          <button class="mma-btn primary" data-act="pull" data-mode="SINGLE" data-pay="TICKET" ${me.tickets < 1 ? "disabled" : ""}>티켓 1회 뽑기 (1장)</button>
          <button class="mma-btn gold" data-act="pull" data-mode="TEN_PLUS_ONE" data-pay="TICKET" ${me.tickets < 10 ? "disabled" : ""}>티켓 10+1 일괄 뽑기 (10장 → 11명)</button>
          <button class="mma-btn" data-act="pull" data-mode="SINGLE" data-pay="CASH" ${cashLocked || me.cash < 800 ? "disabled" : ""}>현금 1회 (800만)</button>
          <button class="mma-btn" data-act="pull" data-mode="TEN_PLUS_ONE" data-pay="CASH" ${cashLocked || me.cash < 8000 ? "disabled" : ""}>현금 10+1 (8,000만 → 11명)</button>
        </div>
        <details class="mma-v112-country-details">
          <summary>🌍 20개국 파이터 등장 확률표 (합계 100.0%)</summary>
          <div class="mma-v112-country-table"><div class="mma-v112-ct-item"><span>🇺🇸 미국 (US)</span><strong>18.0%</strong></div><div class="mma-v112-ct-item"><span>🇧🇷 브라질 (BR)</span><strong>13.0%</strong></div><div class="mma-v112-ct-item"><span>🇷🇺 러시아 (RU)</span><strong>10.5%</strong></div><div class="mma-v112-ct-item"><span>🇰🇷 대한민국 (KR)</span><strong>9.5%</strong></div><div class="mma-v112-ct-item"><span>🇬🇧 영국 (GB)</span><strong>6.0%</strong></div><div class="mma-v112-ct-item"><span>🇲🇽 멕시코 (MX)</span><strong>5.5%</strong></div><div class="mma-v112-ct-item"><span>🇦🇺 호주 (AU)</span><strong>4.5%</strong></div><div class="mma-v112-ct-item"><span>🇬🇪 조지아 (GE)</span><strong>4.0%</strong></div><div class="mma-v112-ct-item"><span>🇯🇵 일본 (JP)</span><strong>4.0%</strong></div><div class="mma-v112-ct-item"><span>🇫🇷 프랑스 (FR)</span><strong>3.5%</strong></div><div class="mma-v112-ct-item"><span>🇨🇳 중국 (CN)</span><strong>3.0%</strong></div><div class="mma-v112-ct-item"><span>🇨🇦 캐나다 (CA)</span><strong>3.0%</strong></div><div class="mma-v112-ct-item"><span>🇮🇪 아일랜드 (IE)</span><strong>2.5%</strong></div><div class="mma-v112-ct-item"><span>🇵🇱 폴란드 (PL)</span><strong>2.5%</strong></div><div class="mma-v112-ct-item"><span>🇳🇿 뉴질랜드 (NZ)</span><strong>2.5%</strong></div><div class="mma-v112-ct-item"><span>🇳🇬 나이지리아 (NG)</span><strong>2.0%</strong></div><div class="mma-v112-ct-item"><span>🇿🇦 남아공 (ZA)</span><strong>2.0%</strong></div><div class="mma-v112-ct-item"><span>🇰🇿 카자흐스탄 (KZ)</span><strong>1.5%</strong></div><div class="mma-v112-ct-item"><span>🇵🇹 포르투갈 (PT)</span><strong>1.5%</strong></div><div class="mma-v112-ct-item"><span>🇲🇳 몽골 (MN)</span><strong>1.0%</strong></div></div>
        </details>
      </div>${trayHtml}`;
  }

  function renderSkillsTab() {
    const { moves, gacha, content } = getEngines();
    const me = getMe();
    const myFighters = getMyFighters();
    if (!myFighters.length) return `<div class="mma-card c-muted">소속 선수가 없습니다.</div>`;
    if (!findMyFighter(skillLabFighterId)) skillLabFighterId = myFighters[0].id;
    const f = findMyFighter(skillLabFighterId);
    const ownedSet = new Set(f.moves || []);
    const movesMap = new Map(moves.map(m => [m.id, m]));

    const pIdx = gacha.POCKETS.indexOf(f.specialtyPocket);
    const adjPockets = [];
    if (pIdx > 0) adjPockets.push(gacha.POCKETS[pIdx - 1]);
    if (pIdx < gacha.POCKETS.length - 1) adjPockets.push(gacha.POCKETS[pIdx + 1]);

    const filtered = moves.filter(m => {
      if (skillLabCategory !== "ALL" && m.category !== skillLabCategory) return false;
      if (skillLabSearch && !m.name.includes(skillLabSearch) && !m.effect.includes(skillLabSearch)) return false;
      return true;
    });

    const replaceable = (f.moves || []).map(id => movesMap.get(id)).filter(m => m && !m.isBasic);
    const full = (f.moves || []).length >= content.SKILL_LAB_CONFIG.MAX_MOVES_PER_FIGHTER;

    return `
      <div class="mma-card">
        <div class="mma-card-head">
          <h2>150기술 연구소 & 주특기 포켓 교정</h2>
          ${f ? `<div class="c-gold" style="font-size:0.8rem;font-weight:700;margin-top:4px;">🎯 현재 선택된 선수: ${esc(f.name)} (${f.weightClass === "HEAVY" ? "중량급" : "경량급"}) — 기술 습득·시그니처 지정은 이 선수 1명에게만 적용됩니다.</div>` : ""}
          <div class="mma-row">
            <select id="mma-lab-fighter">${myFighters.map(x => `<option value="${x.id}" ${x.id === f.id ? "selected" : ""}>${esc(x.flag || "")} ${esc(x.name)} (${x.weightClass === "LIGHT" ? "경량" : "중량"} · 보유 ${(x.moves || []).length}/36)</option>`).join("")}</select>
            <span class="mma-badge mint">단련 교재 ${me.trainingManualExp || 0} EXP</span>
          </div>
        </div>
        <div class="mma-grid-2" style="margin-bottom:12px;">
          <div class="mma-fcard">
            <strong>시그니처 강화 (현재 Lv.${f.signatureLevel || 1} / 5)</strong>
            <div class="c-muted">대표 시그니처: ${esc((movesMap.get(f.signatureMove) || { name: "미지정" }).name)} · 단련도 50/75에 2·3슬롯 해금</div>
            <div class="mma-row"><button class="mma-btn primary sm" data-act="upSig" data-pay="MANUAL_EXP">교재로 강화</button><button class="mma-btn sm" data-act="upSig" data-pay="CASH">현금 강화</button></div>
          </div>
          <div class="mma-fcard">
            <strong>주특기 거리 교정 (현재: ${gacha.POCKET_LABEL[f.specialtyPocket]})</strong>
            <div class="c-muted">인접 1단계 거리로만 교정 가능 (교재 20 EXP 또는 현금 600만)</div>
            <div class="mma-row">${adjPockets.map(pk => `<button class="mma-btn gold sm" data-act="shiftPocket" data-pk="${pk}" data-pay="MANUAL_EXP">${gacha.POCKET_LABEL[pk]} 교정 (교재)</button>`).join("")}</div>
          </div>
        </div>
        <div class="mma-row" style="margin-bottom:10px;">
          ${Object.entries(MOVE_CAT_LABEL).map(([k, lbl]) => `<button class="mma-btn sm ${skillLabCategory === k ? "primary" : ""}" data-act="labCat" data-cat="${k}">${lbl}</button>`).join("")}
          <input type="text" id="mma-lab-search" value="${esc(skillLabSearch)}" placeholder="기술명·카프킥·초크 검색..." style="margin-left:auto;" />
        </div>
        ${full ? `<div class="mma-banner warn"><span>기술 슬롯(36/36) 가득 참 — 교체 대상 선택 후 습득하세요.</span><select id="mma-lab-replace">${replaceable.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join("")}</select></div>` : ""}
        <div class="mma-move-list">
          ${filtered.map(m => {
            const owned = ownedSet.has(m.id);
            const isSig = f.signatureMove === m.id || (f.signatureMoves && f.signatureMoves.includes(m.id));
            return `<div class="mma-move-item"><div style="flex:1; min-width:240px;"><strong>${esc(m.name)}</strong> <span class="mma-badge">${m.targetPart}</span> <span class="mma-badge light">${m.limb}</span> ${m.isBasic ? `<span class="mma-badge">기본기</span>` : ""} ${isSig ? `<span class="mma-badge purple">★ 시그니처</span>` : ""}<div class="c-muted" style="font-size:0.75rem;">거리: ${(m.validPockets || []).map(p => gacha.POCKET_LABEL[p] || p).join(", ")} · 위력 ${m.baseDamage} · 명중 ${Math.round(m.baseAccuracy * 100)}% — ${esc(m.effect)}</div></div><div class="mma-row">${owned ? `<button class="mma-btn sm" data-act="addSig" data-mid="${m.id}" ${isSig ? "disabled" : ""}>시그니처 지정</button>` : `<button class="mma-btn primary sm" data-act="learnMove" data-mid="${m.id}" data-pay="MANUAL_EXP">습득(교재 12)</button><button class="mma-btn sm" data-act="learnMove" data-mid="${m.id}" data-pay="CASH">습득(350만)</button>`}</div></div>`;
          }).join("")}
        </div>
      </div>`;
  }

  function renderFightTab() {
    const { content, pvp } = getEngines();
    const me = getMe();
    const f = findMyFighter(store.uiWeekly.selectedFighterId);
    const em = content.EMERGENCY_MATCH_MISSIONS.find(x => x.id === store.uiWeekly.emergencyMissionId);
    const ev = content.DRAMA_EVENTS.find(x => x.id === store.uiWeekly.dramaEventId);
    const myMatch = viewerState.match || (store.weeklyMatchups || []).find(m => m.sideA.userId === store.currentUserId || m.sideB.userId === store.currentUserId);
    const sched = getKstScheduleV98();
    const wed = getWedLiveClockState();
    const lockedSparring = getCasualSparringStatusUiV105().isWedEveningBlocked;

    const sideAFighter = myMatch && myMatch.sideA && myMatch.sideA.fighter ? myMatch.sideA.fighter : f;
    const sideBFighter = myMatch && myMatch.sideB && myMatch.sideB.fighter ? myMatch.sideB.fighter : null;
    const sideAName = sideAFighter ? `${sideAFighter.flag || ""} ${sideAFighter.name}` : "출전자 대기";
    const sideBName = sideBFighter ? `${sideBFighter.flag || ""} ${sideBFighter.name}` : "상대 매칭 대기";
    const sideATierDot = sideAFighter ? renderTierDotV110(sideAFighter.effectiveGrade || sideAFighter.grade, { hasBlackPot: hasBlackPotV110(sideAFighter), sm: true }) : "";
    const sideATierBadge = sideAFighter ? renderTierBadgeV110(sideAFighter.effectiveGrade || sideAFighter.grade, { hasBlackPot: hasBlackPotV110(sideAFighter), sm: true }) : "";
    const sideBTierDot = sideBFighter ? renderTierDotV110(sideBFighter.effectiveGrade || sideBFighter.grade, { hasBlackPot: hasBlackPotV110(sideBFighter), sm: true }) : "";
    const sideBTierBadge = sideBFighter ? renderTierBadgeV110(sideBFighter.effectiveGrade || sideBFighter.grade, { hasBlackPot: hasBlackPotV110(sideBFighter), sm: true }) : "";

    // v100: 체급별 완전 분리 챔피언 & 사전 신청 / 대진표 / 우선권 순위표
    auditBbLiveAutoReplacementV100({}, true);
    const lightDiv = (store.league && store.league.divisions && store.league.divisions.LIGHT) || { champion: null, history: [] };
    const heavyDiv = (store.league && store.league.divisions && store.league.divisions.HEAVY) || { champion: null, history: [] };
    const lightChamp = lightDiv.champion || null;
    const heavyChamp = heavyDiv.champion || null;
    const nextNumCountdown = formatCountdownV98(sched.nextNumberedStartMs);
    const regCountdownTxt = formatCountdownV98(sched.wedRegDeadlineMs);
    const myReg = loadBbLiveRegV100(sched.weekKey);
    const bracket = getOrBuildBbLiveBracketV100(sched) || { matchups: [], priorityTables: { LIGHT: [], HEAVY: [] }, autoNotices: [] };
    const allNotices = (myReg.notices || []).concat(bracket.autoNotices || []).slice(0, 4);
    const filteredMatchups = (bracket.matchups || []).filter(m => bbLiveWeightFilter === "ALL" || m.weightClass === bbLiveWeightFilter);

    const renderWeightRegCard = (wc, title) => {
      const slot = (me.roster && me.roster[wc]) || [];
      const listKey = wc === "HEAVY" ? "HEAVY_LIST" : "LIGHT_LIST";
      const curList = normalizeBbLiveRegListV188(myReg[listKey] || myReg[wc]);
      const curEntry = curList[0] || null;
      const isFull = curList.length >= BB_LIVE_MAX_PER_WEIGHT_V188;
      const lockedChamp = isHealthyChampionLockedV156(me, wc);
      const isWcLocked = Boolean(lockedChamp);
      const statusBadge = isWcLocked
        ? `<span class="mma-badge champ-lock-v156" title="${esc(CHAMP_LOCK_MSG_V156)}">챔피언 고정 (${curList.length}/2)</span>`
        : (curList.length
          ? `<span class="mma-badge mint">${sched.regOpen ? `${wc === "HEAVY" ? "중량" : "경량"} ${curList.length}/2 지정됨` : `${curList.length}/2 확정 (마감)`}</span>`
          : `<span class="mma-badge">${sched.regOpen ? "0/2 미지정" : "0/2 미참가"}</span>`);
      const champWcNotices = (Array.isArray(myReg.notices) ? myReg.notices : []).filter(n => n && n.weightClass === wc && (n.type === "CHAMP_INJURY_VACATE" || n.type === "CHAMP_INJURY_HOLD"));
      const fromStillHealthyV149 = curEntry && curEntry.replacedFromFighterName && !champWcNotices.length
        ? slot.some(fi => fi && !fi.isRetired && ((curEntry.replacedFromFighterId && fi.id === curEntry.replacedFromFighterId) || fi.name === curEntry.replacedFromFighterName) && !(pvp.getFighterUnavailableReason && pvp.getFighterUnavailableReason(fi)))
        : false;
      const autoNote = champWcNotices.length
        ? champWcNotices.map(n => `<div class="mma-auto-replace-pill" style="border-color:${n.type === "CHAMP_INJURY_VACATE" ? "rgba(255,92,114,0.55)" : "rgba(251,191,36,0.55)"};">⚠️ ${esc(n.message)}</div>`).join("")
        : ((curEntry && curEntry.replacedFromFighterName && !fromStillHealthyV149)
          ? `<div class="mma-auto-replace-pill">🔄 [자동 대체] ${esc(normalizeFighterNameV122(curEntry.replacedFromFighterName))} 이탈(${esc(curEntry.replacementReason || "사유")}) → <strong>${esc(normalizeFighterNameV122(curEntry.fighterName))}</strong> 자동 출전</div>`
          : "");
      const rows = slot.length
        ? slot.map(fi => {
            const isPicked = curList.some(x => String(x.fighterId) === String(fi.id));
            const isThisLocked = Boolean(lockedChamp && String(lockedChamp.fighter.id) === String(fi.id));
            const unavail = pvp.getFighterUnavailableReason ? pvp.getFighterUnavailableReason(fi) : null;
            const fiName = normalizeFighterNameV122(fi.name);
            return `<div class="mma-bbreg-row tier-${getTierMetaV110(fi.effectiveGrade || fi.grade).cssKey}${hasBlackPotV110(fi) ? " has-black-pot" : ""} ${isPicked ? "picked" : ""}">
              <div>
                <strong>${esc(fi.flag || "")} ${esc(fiName)}</strong>${isThisLocked ? ` <span class="mma-badge champ-lock-v156" title="${esc(CHAMP_LOCK_MSG_V156)}">챔피언 고정 출전</span>` : ""} ${renderTierBadgeV110(fi.effectiveGrade || fi.grade, { hasBlackPot: hasBlackPotV110(fi), sm: true })} ${renderStageBadgeV110(fi.tier)}
                <span class="c-muted" style="font-size:0.74rem;"> · 연승 ${fi.winStreak || 0} · 피니쉬 ${fi.finishes || 0} · ELO ${fi.elo || 1000}</span>
                ${unavail ? `<span class="mma-badge red">${esc(unavail.label)}</span>` : ""}
              </div>
              <div class="mma-row" style="gap:4px;">
                ${isPicked
                  ? `<span class="mma-badge ${isThisLocked ? "champ-lock-v156" : "mint"}">${isThisLocked ? "챔피언 고정" : "출전 지정됨"}</span>${!isThisLocked ? `<button class="mma-btn sm danger" data-act="bbCancel" data-wc="${wc}" data-fid="${fi.id}" ${!sched.regOpen ? "disabled" : ""}>취소</button>` : ""}`
                  : `<button class="mma-btn ${isFull ? "" : "primary"} sm" data-act="bbReg" data-wc="${wc}" data-fid="${fi.id}" ${(!sched.regOpen || unavail) ? "disabled" : ""}>${isFull ? "교체 지정" : "출전 지정"}</button>`}
              </div>
            </div>`;
          }).join("")
        : `<div class="c-muted" style="font-size:0.78rem;">보유한 ${title} 선수가 없습니다.</div>`;
      return `<div class="mma-bbreg-card">
        <div class="mma-card-head" style="margin-bottom:6px;">
          <strong>${title} 사전 참가 신청 (최대 2명)</strong>
          <div class="mma-row">${statusBadge}${curList.length ? `<button class="mma-btn sm danger" data-act="bbCancel" data-wc="${wc}" data-fid="" ${(!sched.regOpen || isWcLocked) ? "disabled" : ""} title="${isWcLocked ? esc(CHAMP_LOCK_MSG_V156) : ""}">전체 취소</button>` : ""}</div>
        </div>
        ${autoNote}
        ${rows}
      </div>`;
    };

    const renderPriorityMini = (wc, title) => {
      const list = (bracket.priorityTables && bracket.priorityTables[wc]) || [];
      if (!list.length) return `<div class="mma-card mma-priority-card-v170" style="padding:10px;"><strong style="font-size:0.84rem;">${title} 타이틀전 우선권</strong><div class="c-muted" style="font-size:0.76rem;margin-top:4px;">참가 신청 선수 없음</div></div>`;
      return `<div class="mma-card mma-priority-card-v170" style="padding:10px;min-width:0;">
        <div class="mma-card-head" style="margin-bottom:6px;gap:6px;flex-wrap:wrap;"><strong style="font-size:0.86rem;">${title} 타이틀전 우선권</strong><span class="mma-badge gold">BB LIVE 전용</span></div>
        <div class="mma-priority-note-v165">BB LIVE 전용 집계 · KO(4)&gt;SUB(3)&gt;TKO(2)&gt;DEC(1) · 3연승+ 보너스 (BB 스파링·평소 AI 제외)</div>
        <div style="overflow-x:auto;"><table class="mma-table" style="width:100%;min-width:340px;">
        <thead><tr><th style="width:38px;">순위</th><th>선수</th><th class="num" style="white-space:nowrap;">BB LIVE</th><th class="num" style="white-space:nowrap;">피니쉬</th><th class="num" style="white-space:nowrap;">연승</th><th class="num" style="white-space:nowrap;">우선점수</th></tr></thead><tbody>
        ${list.slice(0, 6).map(r => {
          const stk = Number(r.priority.winStreak) || 0;
          const bns = Number(r.priority.streakBonus) || 0;
          const bnsScore = Number(r.priority.streakBonusScore) || 0;
          const streakTitle = bns > 0 ? ` title="3연승+ 보너스 +${bns.toFixed(1)} (+${bnsScore.toLocaleString()}점)"` : "";
          const streakCell = stk >= 3
            ? `<span class="mma-streak-hot-v170"${streakTitle}>${stk}연승</span>`
            : `<span class="c-mint">${stk}연승</span>`;
          const scoreTitle = bnsScore > 0 ? ` title="3연승+ 보너스 +${bnsScore.toLocaleString()}점 반영"` : "";
          const _fDisp220 = normalizeFighterNameV122(r.fighter.name);
          const _rowCls220 = r.isChampion ? ' class="mma-prio-champ-v220"' : (r.priorityRank === 1 ? ' class="mma-prio-top1-v220"' : '');
          return `<tr${_rowCls220}>
          <td>${r.isChampion ? `<span class="mma-badge title-v220">C</span>` : r.priorityRank}</td>
          <td style="white-space:nowrap;"><strong class="bnbc-fp-clickable" data-fp-name="${esc(_fDisp220)}" title="클릭하여 선수 프로필 · H2H 보기">${esc(_fDisp220)}</strong> ${renderTierDotV110(r.fighter.effectiveGrade || r.fighter.grade, { hasBlackPot: hasBlackPotV110(r.fighter), sm: true })}${r.autoReplaced ? ` <span class="mma-badge warn">대체</span>` : ""}</td>
          <td class="num" style="white-space:nowrap;">${r.priority.wins}승 ${r.priority.losses}패</td>
          <td class="num" style="white-space:nowrap;">${r.priority.finishes}회 (${Math.round(r.priority.finishRate)}%)</td>
          <td class="num" style="white-space:nowrap;">${streakCell}</td>
          <td class="num c-gold" style="white-space:nowrap;"${scoreTitle}>${r.priority.score.toLocaleString()}</td>
        </tr>`;
        }).join("")}
        </tbody></table></div>
      </div>`;
    };

    const splitAndSortBbLiveBoutsV241 = (list) => {
      const arr = Array.isArray(list) ? list.slice() : [];
      const titleBouts = arr.filter(m => Boolean(m && m.isTitle)).sort((a, b) => {
        const wa = a && a.weightClass === "HEAVY" ? 1 : 0;
        const wb = b && b.weightClass === "HEAVY" ? 1 : 0;
        return wa - wb;
      });
      const regularBouts = arr.filter(m => !m || !m.isTitle);
      return { titleBouts, regularBouts, allSorted: titleBouts.concat(regularBouts) };
    };
    const renderBbLiveBoutCardV241 = (m, isHeroTitle) => {
      const isSel = (viewerState.match && viewerState.match.matchId === m.matchId) || (!viewerState.match && bbLiveSelectedMatchId === m.matchId);
      const pct = sched.isLiveNow ? Math.min(100, Math.max(0, Math.round(((Date.now() - sched.wedStartMs) / 900000) * 100))) : (sched.isPostMatch ? 100 : 0);
      const wcLbl = m.weightClass === "HEAVY" ? "중량급" : "경량급";
      const bbAccPoolV148 = (bracket && bracket._mergedAccounts) || store.accounts;
      const fAObj = (((bbAccPoolV148[m.sideA.userId] && bbAccPoolV148[m.sideA.userId].roster && bbAccPoolV148[m.sideA.userId].roster[m.weightClass]) || []).find(x => x.id === m.sideA.fighterId)) || m.sideA.fighter || null;
      const fBObj = (m.isAiRookieMatch && m.sideB.npcSnapshot) ? m.sideB.npcSnapshot : ((((bbAccPoolV148[m.sideB.userId] && bbAccPoolV148[m.sideB.userId].roster && bbAccPoolV148[m.sideB.userId].roster[m.weightClass]) || []).find(x => x.id === m.sideB.fighterId)) || m.sideB.fighter || null);
      const fAName = normalizeFighterNameV122((m.sideA.fighterName) || (fAObj && fAObj.name) || m.sideA.gymName);
      const fBName = normalizeFighterNameV122((m.sideB.fighterName) || (fBObj && fBObj.name) || m.sideB.gymName);
      const fAGrade = fAObj ? (fAObj.effectiveGrade || fAObj.grade) : null;
      const fBGrade = fBObj ? (fBObj.effectiveGrade || fBObj.grade) : null;
      const isBbOpenV241 = isBbLiveOpenNowV241(sched);
      const _fl208Check = (typeof window !== "undefined") ? window.BNBC_MMA_FLAIR : null;
      const _idACheck = (m.sideA && (m.sideA.fighterId || (m.sideA.fighter && m.sideA.fighter.id))) || "";
      const _idBCheck = (m.sideB && (m.sideB.fighterId || (m.sideB.fighter && m.sideB.fighter.id))) || "";
      const isRivalV241 = Boolean(_fl208Check && typeof _fl208Check.isRivalryPair === "function" && _fl208Check.isRivalryPair(collectOfficialMatchesForRivalryV208(), _idACheck, _idBCheck));
      const _champObjV241 = m.weightClass === "HEAVY" ? heavyChamp : lightChamp;
      const _champDefV241 = (_champObjV241 && Number.isFinite(Number(_champObjV241.defenses))) ? Number(_champObjV241.defenses) : null;
      const popHtmlV163 = renderBbLiveHoverCardV241(
        m,
        fAObj || { name: fAName, grade: fAGrade },
        fBObj || { name: fBName, grade: fBGrade },
        fAName, fBName, wcLbl, sched,
        { isRival: isRivalV241, champDefenses: _champDefV241 }
      );
      const wrapCls = isHeroTitle ? "mma-bout-card-wrap-v165 is-title-hero-wrap-v241" : "mma-bout-card-wrap-v165";
      const cardCls = `mma-bout-card ${isSel ? "active" : ""}${m.isTitle ? " is-title-v220" : ""}${isHeroTitle ? " is-title-hero-v241" : ""}${!isBbOpenV241 ? " is-bb-locked-v241" : ""}`;
      return `<div class="${wrapCls}"><button type="button" class="${cardCls}" data-act="bbSwitchBout" data-mid="${esc(m.matchId)}">
        <div class="mma-row" style="justify-content:space-between;width:100%;">
          <span class="mma-badge ${m.weightClass === "HEAVY" ? "heavy" : "light"}">${wcLbl}</span>
          <span class="mma-row" style="gap:4px;">
            <span class="mma-h2h-btn-v165" data-act="openH2hV157" data-a="${esc(fAName)}" data-b="${esc(fBName)}">상대전적</span>
            ${(() => {
              const _fl208 = (typeof window !== "undefined") ? window.BNBC_MMA_FLAIR : null;
              if (!_fl208 || typeof _fl208.isRivalryPair !== "function") return "";
              const _idA = (m.sideA && (m.sideA.fighterId || (m.sideA.fighter && m.sideA.fighter.id))) || "";
              const _idB = (m.sideB && (m.sideB.fighterId || (m.sideB.fighter && m.sideB.fighter.id))) || "";
              return _fl208.isRivalryPair(collectOfficialMatchesForRivalryV208(), _idA, _idB) ? `<span class="bnbc-rival-v207">라이벌전</span>` : "";
            })()}
            ${m.isTitle ? `<span class="mma-badge title-v220">TITLE</span>` : ""}
            ${m.isSameGymMatch ? `<span class="mma-badge purple" title="타이틀전 한정 동일 관장 맞대결 허용">내전 타이틀전</span>` : ""}
            ${m.isAiRookieMatch ? `<span class="mma-badge">vs AI 루키</span>` : ""}
            ${(m.sideA.autoReplaced || m.sideB.autoReplaced) ? `<span class="mma-badge warn">[자동 대체]</span>` : ""}
          </span>
        </div>
        <div class="mma-bout-names"><span class="mma-ftip-trg" ${fighterTipAttrsV139(fAObj || { name: fAName, grade: fAGrade }, m.sideA.gymName, wcLbl)}>${fAGrade ? renderTierDotV110(fAGrade, { hasBlackPot: hasBlackPotV110(fAObj), sm: true }) + " " : ""}${esc(fAName)}</span> <span class="c-muted">vs</span> <span class="mma-ftip-trg" ${fighterTipAttrsV139(fBObj || { name: fBName, grade: fBGrade }, m.sideB.gymName, wcLbl)}>${fBGrade ? renderTierDotV110(fBGrade, { hasBlackPot: hasBlackPotV110(fBObj), sm: true }) + " " : ""}${esc(fBName)}</span></div>
        ${(() => {
          if (!sched.isPostMatch) return "";
          const r = getOrComputeBbLiveBoutResultV188(m, sched);
          if (!r || !r.winner) return "";
          const wNm = r.winner === "DRAW" ? "무승부" : normalizeFighterNameV122(r.winner === "A" ? fAName : fBName);
          const mLbl = String(r.method || "DEC");
          return `<div style="margin:4px 0 2px;font-size:0.72rem;display:flex;justify-content:space-between;align-items:center;gap:4px;"><span class="mma-badge mint" style="font-size:0.68rem;">${r.winner === "DRAW" ? "무승부" : "승: " + esc(wNm)}</span><span class="c-gold" style="font-weight:800;font-size:0.69rem;">${esc(mLbl)}${r.finishRound ? ` · ${r.finishRound}R` : ""}</span></div>`;
        })()}
        <div class="mma-bout-prog"><i style="width:${pct}%"></i></div>
        <div class="c-muted" style="font-size:0.7rem;display:flex;justify-content:space-between;"><span>${sched.isLiveNow ? "● LIVE 진행 중" : (sched.isPostMatch ? "✅ 공식 경기 종료 · 리플레이" : "🔒 수요일 20:00 KST 오픈")}</span><span>${pct}%</span></div>
      </button><div class="mma-bout-vs-pop-v165" role="tooltip">${popHtmlV163}</div></div>`;
    };
    const { titleBouts: titleBoutsV241, regularBouts: regularBoutsV241 } = splitAndSortBbLiveBoutsV241(filteredMatchups);
    const boutSelectorHtml = filteredMatchups.length
      ? `${titleBoutsV241.length ? `<div class="mma-title-hero-wrap-v241" data-testid="title-hero-section-v241">
          <div class="mma-title-hero-head-v241">
            <span class="mma-title-hero-label-v241">👑 CHAMPIONSHIP TITLE BOUTS</span>
            <span class="mma-title-hero-sub-v241">타이틀전 ${titleBoutsV241.length}경기 · 최상단 메인 이벤트</span>
          </div>
          <div class="mma-title-hero-grid-v241">${titleBoutsV241.map(m => renderBbLiveBoutCardV241(m, true)).join("")}</div>
        </div>` : ""}${regularBoutsV241.length ? `${titleBoutsV241.length ? `<div class="mma-undercard-label-v241">일반 매치 · 언더카드 (${regularBoutsV241.length}경기)</div>` : ""}<div class="mma-bout-grid">${regularBoutsV241.map(m => renderBbLiveBoutCardV241(m, false)).join("")}</div>` : ""}`
      : `<div class="c-muted" style="font-size:0.8rem;">선택한 체급의 예정된 BB LIVE 경기가 없습니다.</div>`;

    const existingLogs = (viewerState.timeline && viewerState.timeline.length)
      ? viewerState.timeline.filter(ev => ev.tSec <= viewerState.elapsedSec + 0.01).map(ev => `<div class="mma-log-line ${ev.kind || classifyLogLine(ev.text || "")}">${formatLogHtmlV97(ev.text || "", myMatch)}</div>`).join("")
      : `<div class="c-muted">랜덤 스파링 매칭 또는 수요일 20:00 KST <strong>BB LIVE</strong> 자동 경기에서 2D 픽셀 옥타곤 뷰어와 15분 실시간 문자 중계(1,200자+)가 동시에 재생됩니다.</div>`;

    const history = loadMatchHistoryV98();
    const histHtml = history.length
      ? `<div class="mma-hist-list">${history.slice(0, 12).map(h => {
          const dt = new Date(h.playedAtMs || Date.now());
          const dtTxt = `${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
          const outCls = h.outcome === "WIN" ? "win" : (h.outcome === "LOSS" ? "loss" : "draw");
          const outLbl = h.outcome === "WIN" ? "승" : (h.outcome === "LOSS" ? "패" : "무");
          const modeLbl = h.isTitle ? "BB 타이틀전" : (h.mode === "casual_sparring" ? "평소 스파링 (3분×3R)" : (h.mode === "sparring" ? "BB 스파링 (5분×3R)" : "파이트 나이트"));
          return `<div class="mma-hist-row">
            <div><span class="${outCls}">[${outLbl}]</span> <strong>${esc(h.redFighterSnapshot.name)}</strong> vs <strong>${esc(h.blueFighterSnapshot.name)}</strong> <span class="mma-badge ${h.isTitle ? "gold" : ""}">${modeLbl}</span></div>
            <div class="mma-row"><span class="c-muted" style="font-size:0.74rem;">${esc(h.method)} · ${dtTxt}</span><button class="mma-btn sm" data-act="replayHist" data-hid="${esc(h.matchId)}">다시보기</button></div>
          </div>`;
        }).join("")}</div>`
      : `<div class="c-muted" style="font-size:0.8rem;">아직 종료된 경기 기록이 없습니다. 경기가 100% 종료되면 자동으로 기록됩니다.</div>`;

    return `
      <div class="mma-dual-champs">
        <div class="mma-champ-banner">
          <div class="mma-row">
            <span class="mma-badge champ">👑 경량급 BB 챔피언</span>
            <strong>${lightChamp && lightChamp.fighterName ? `${esc(lightChamp.fighterName)} (${lightChamp.defenses || 0}차 방어)` : "공석 · 넘버링 결정전"}</strong>
          </div>
          <span class="c-muted" style="font-size:0.75rem;">계보 ${Array.isArray(lightDiv.history) ? lightDiv.history.length : 0}건 · 다음 타이틀전까지 <strong class="c-gold">${nextNumCountdown}</strong></span>
        </div>
        <div class="mma-champ-banner">
          <div class="mma-row">
            <span class="mma-badge champ">👑 중량급 BB 챔피언</span>
            <strong>${heavyChamp && heavyChamp.fighterName ? `${esc(heavyChamp.fighterName)} (${heavyChamp.defenses || 0}차 방어)` : "공석 · 넘버링 결정전"}</strong>
          </div>
          <span class="c-muted" style="font-size:0.75rem;">계보 ${Array.isArray(heavyDiv.history) ? heavyDiv.history.length : 0}건 · 다음 타이틀전까지 <strong class="c-gold">${nextNumCountdown}</strong></span>
        </div>
      </div>

      <div class="mma-card mma-bbreg-panel">
        <div class="mma-card-head" style="margin-bottom:8px;">
          <div class="mma-row">
            <span class="mma-badge ${sched.phase === "LIVE_NOW" ? "live" : (sched.phase === "LOCKED_PREVIEW" ? "gold" : "mint")}">${sched.phase === "REG_OPEN" ? "사전 참가 신청 접수 중" : (sched.phase === "LOCKED_PREVIEW" ? "18:00 마감 · 대진 확정" : (sched.phase === "LIVE_NOW" ? "● LIVE 동시 진행 중" : "경기 종료"))}</span>
            <strong>BB LIVE 사전 참가 신청 · 체급별 1/1 지정제 (경량급·중량급 동시 신청 가능)</strong>
          </div>
          <span class="c-muted" style="font-size:0.78rem;">${sched.regOpen ? `수요일 18:00 마감까지 <strong class="c-gold">${regCountdownTxt}</strong>` : "마감 완료 · 수 20:00 KST 동시 시작"}</span>
        </div>
        ${(() => {
          const svSt = bridge && typeof bridge.getLastSaveStatus === "function" ? bridge.getLastSaveStatus() : null;
          const failTxt = (svSt && (svSt.ok === false || svSt.pending) && svSt.msg) ? `⚠ 클라우드 저장 안 됨(${svSt.pending ? "자동 재시도 대기" : "확인 필요"}): ${esc(svSt.msg)}` : "";
          const badge = renderResyncStatusBadgeV150();
          return `<div class="mma-resync-bar-v150 ${failTxt ? "warn" : ""}" style="margin-bottom:6px;">
            <span style="font-size:0.74rem;min-width:0;overflow:hidden;text-overflow:ellipsis;">${failTxt || (badge ? badge : `<span class="c-muted">클라우드 실시간 연동 · ${svSt && svSt.ok === true ? "최근 저장 정상" : "대기 중"}</span>`)}</span>
            <span class="mma-row" style="gap:6px;flex-shrink:0;">${failTxt && badge ? badge : ""}${renderResyncBtnHtmlV150(true)}</span>
          </div>`;
        })()}
        ${allNotices.length ? `<div class="mma-auto-notice-stack">${allNotices.map(n => `<div class="mma-auto-replace-pill ${n.type === "AUTO_CANCEL" ? "cancel" : ""}">${esc(n.message)}</div>`).join("")}</div>` : ""}
        <div class="mma-grid-2">
          ${renderWeightRegCard("LIGHT", "경량급")}
          ${renderWeightRegCard("HEAVY", "중량급")}
        </div>
        <div class="mma-grid-2 mma-priority-grid-v170" style="margin-top:10px;">
          ${renderPriorityMini("LIGHT", "경량급")}
          ${renderPriorityMini("HEAVY", "중량급")}
        </div>
      </div>

      <div class="mma-card mma-bb-selector-wrap">
        <div class="mma-card-head" style="margin-bottom:8px;">
          <div class="mma-row" style="flex-wrap:wrap;gap:6px;">
            <span class="mma-bb-live-only-badge-v241">● BB LIVE 전용</span>
            <strong>동시 진행 경기 선택 관전 (${filteredMatchups.length}경기)</strong>
            <span class="mma-bb-live-sub-v241">매주 수요일 20:00~20:15 KST 진행 · 20:20 공식 집계 완료 (BB 스파링·평소 AI 별도)</span>
          </div>
          <div class="mma-row">
            <button class="mma-btn sm ${bbLiveWeightFilter === "ALL" ? "primary" : ""}" data-act="bbWcFilter" data-wc="ALL">전체</button>
            <button class="mma-btn sm ${bbLiveWeightFilter === "LIGHT" ? "primary" : ""}" data-act="bbWcFilter" data-wc="LIGHT">경량급</button>
            <button class="mma-btn sm ${bbLiveWeightFilter === "HEAVY" ? "primary" : ""}" data-act="bbWcFilter" data-wc="HEAVY">중량급</button>
            <button type="button" class="mma-btn sm" id="bnbc-bb-refresh-matchups-v241" data-act="bbRefreshMatchups" title="최신 Supabase DB 출전 신청 목록을 불러와 사전 대진 미리보기를 즉시 재계산합니다">🔄 매치업 새로고침</button>
          </div>
        </div>
        ${boutSelectorHtml}
      </div>

      <div class="mma-auto-panel ${sched.isNumbered ? "numbered" : ""}">
        <div class="mma-card-head" style="margin-bottom:4px;">
          <div class="mma-row">
            <span class="mma-badge ${sched.isLiveNow ? "live" : (sched.isTallying ? "gold" : (sched.isTallyDone ? "mint" : (sched.isNumbered ? "gold" : "mint")))}">${sched.isLiveNow ? "● BB LIVE 방송 중" : (sched.isTallying ? "집계 중 (20:20 완료)" : (sched.isTallyDone ? "20:20 집계 완료" : "수 20:00·20:15·20:20"))}</span>
            <strong>${esc(sched.eventTitle)}</strong>
          </div>
          <span class="c-muted" id="mma-wed-countdown">${esc(wed.countdownLabel)}</span>
        </div>
        <div class="mma-auto-grid">
          <div class="mma-auto-item"><div class="k">현재 주차 (KST 기준)</div><div class="v c-blue">시즌 ${sched.season} · ${sched.weekNumber}주차</div></div>
          <div class="mma-auto-item"><div class="k">이번 주 대회 종류</div><div class="v ${sched.isNumbered ? "c-gold" : "c-mint"}">${esc(sched.shortType)}</div></div>
          <div class="mma-auto-item"><div class="k">다음 자동 경기</div><div class="v">${sched.isLiveNow ? "지금 진행 중" : `수 20:00 (${formatCountdownV98(sched.nextWedStartMs)})`}</div></div>
          <div class="mma-auto-item"><div class="k">자동 정산 상태</div><div class="v c-mint">월 00:00 KST 자동 전환</div></div>
        </div>
      </div>

      <div class="mma-oct-wrap arena-theme-${getArenaThemeV164(viewerState.match || myMatch, viewerState.mode).toLowerCase()}">
        ${(() => {
          const curMatch = viewerState.match;
          const isCasualNow = Boolean(curMatch && (curMatch.mode === "casual_sparring" || curMatch.sparType === "casual_ai"));
          const isBbSparNow = Boolean(curMatch && curMatch.mode === "sparring" && !isCasualNow);
          const curRSec = getActiveRoundSecV105(curMatch);
          const curTR = getActiveTotalRoundsV105(curMatch);
          const curDurMin = Math.round((curRSec * curTR) / 60);
          const curInitClock = "00:00 / " + fmtMMSS(Math.max(30, curRSec - 10));
          const headerTitle = isCasualNow
            ? `평소 스파링 · vs AI · 3분 × ${curTR}R (총 ${curDurMin}분)`
            : (isBbSparNow ? `BB 스파링 · PIN 유저 전용 · 5분 × ${curTR}R (총 ${curDurMin}분)` : "BB LIVE · 매주 수 20:00 KST (실시간 15분)");
          const headerBadge = isCasualNow
            ? "평소 스파링"
            : (isBbSparNow ? "BB 스파링" : (sched.isLiveNow && viewerState.mode === "LIVE" ? "● BB LIVE" : "2D 옥타곤 뷰어"));
          const headerBadgeCls = isCasualNow ? "mint" : (isBbSparNow ? "gold" : (sched.isLiveNow && viewerState.mode === "LIVE" ? "live" : "mint"));
          const sp = getBbSparringStatusUiV103();
          const cs = getCasualSparringStatusUiV105();
          const selF = findMyFighter(store.uiWeekly.selectedFighterId) || getMyFighters()[0];
          const oppPool = selF ? listRealSparringOpponentsV103(normalizeWeightClassV209(selF.weightClass || selF.wc)).filter(o => o && o.fighter && isSameWeightClassV209(selF, o.fighter)) : [];
          const showBbCard = activeSubTab !== "casualsparring";
          const showCasualCard = activeSubTab !== "bbsparring";
          const growthHtml = lastSparringGrowthV103 ? (!isPlaybackFinishedV118
            ? `<div class="mma-spar-pending-v118">경기 진행 중... (종료 후 결과 및 성장 공개)</div>`
            : (() => {
            const lg = lastSparringGrowthV103;
            const g = lg.growth || {};
            const fmtD144 = (n) => { const r = Math.round((Number(n) || 0) * 100) / 100; return Number.isInteger(r) ? String(r) : String(r); };
            const coreTxt = Object.entries(g.coreDeltas || {}).map(([k, v]) => `<span>${k} <strong>+${fmtD144(v)}</strong></span>`).join("");
            const extTxt = Object.entries(g.extDeltas || {}).map(([k, v]) => `<span>${k} <strong>+${fmtD144(v)}</strong></span>`).join("");
            const cntTxt = lg.isCasual ? "일상 연습 (공식 횟수 미차감)" : `오늘 도전 ${lg.used}/${lg.dailyLimit}`;
            return `<div class="mma-spar-result-v103">
              <div class="hd"><strong>${esc(lg.label)} 결과</strong> · ${esc(lg.myName)} vs ${esc(lg.oppName)} (${esc(lg.oppGym)}) · <span class="${g.isWin ? "c-mint" : "c-gold"}">${g.isWin ? "승리" : "패배"} (${esc(lg.method)})</span></div>
              <div class="exp">획득 경험치: <strong class="c-gold">+${g.expGain || 0} EXP</strong> (누적 ${g.totalExp || 0} EXP) · ${cntTxt}</div>
              ${(coreTxt || extTxt) ? `<div class="deltas">${coreTxt} ${extTxt}</div>` : ""}
            </div>`;
          })()) : "";
          const myRosterAllV120 = getMyFighters();
          const renderSparFighterPickerV120 = (tagId) => {
            if (!myRosterAllV120.length) return "";
            const curId = selF ? selF.id : "";
            const chipsHtml = myRosterAllV120.map(rf => {
              const isSel = rf.id === curId;
              const wcLbl = rf.weightClass === "HEAVY" ? "중량급" : "경량급";
              const wcCls = rf.weightClass === "HEAVY" ? "heavy" : "light";
              const sKeys = ["STR","SPD","CRD","BJJ","WR","POW","CHN","MNT"];
              const avg8 = Math.round(sKeys.reduce((acc, k) => acc + (Number((rf.stats && rf.stats[k]) || 0)), 0) / 8);
              const mnt = Number((rf.stats && rf.stats.MNT) || 0);
              const tMeta = getTierMetaV110(rf.effectiveGrade || rf.grade);
              return `<button type="button" class="mma-spar-fchip ${wcCls}${isSel ? " active" : ""}" data-act="selectSparFighter" data-id="${esc(rf.id)}" title="${esc(rf.name)} · ${wcLbl} · 평균 ${avg8} · MNT ${mnt}">
                <span class="wc-dot">${wcLbl}</span>
                <strong>${esc(rf.name)}</strong>
                <span class="meta">${esc(tMeta.name)} · AVG ${avg8}/MNT ${mnt}</span>
              </button>`;
            }).join("");
            const optsHtml = myRosterAllV120.map(rf => {
              const wcLbl = rf.weightClass === "HEAVY" ? "중량급" : "경량급";
              const sKeys = ["STR","SPD","CRD","BJJ","WR","POW","CHN","MNT"];
              const avg8 = Math.round(sKeys.reduce((acc, k) => acc + (Number((rf.stats && rf.stats[k]) || 0)), 0) / 8);
              const mnt = Number((rf.stats && rf.stats.MNT) || 0);
              const tMeta = getTierMetaV110(rf.effectiveGrade || rf.grade);
              return `<option value="${esc(rf.id)}" ${rf.id === curId ? "selected" : ""}>[${wcLbl} · ${esc(tMeta.name)}] ${esc(rf.name)} (평균 ${avg8} · MNT ${mnt})</option>`;
            }).join("");
            return `<div class="mma-spar-fpicker-v120" data-picker="${tagId}">
              <div class="fp-row">
                <span class="fp-lbl">출전 선수 선택</span>
                <select class="mma-spar-sel fp-sel" data-act="selectSparFighter">${optsHtml}</select>
              </div>
              <div class="fp-chips">${chipsHtml}</div>
            </div>`;
          };
          const bbCardHtml = `<div class="mma-spar-card-v105 official ${sp.canChallenge ? "open" : (sp.isWednesday ? "wed" : "closed")}">
            <div class="hd-row">
              <span class="mma-badge ${sp.canChallenge ? "mint" : "gold"}">${sp.canChallenge ? "● OPEN (금·토·일)" : "금·토·일요일(KST) 전용"}</span>
              <strong>BB 스파링</strong>
              <span class="mma-spar-pill-v105 gold">PIN 유저 전용 · 금·토·일 · 하루 3회 · 5분 × 3R</span>
            </div>
            <div class="sub">실제 PIN 유저 보유 로스터끼리만 매칭 (AI 혼합 차단) · 오늘 잔여 <strong>${sp.remaining}/${sp.dailyLimit}회</strong> (${esc(sp.dateKey)} KST)</div>
            ${renderSparFighterPickerV120("bb")}
            ${(() => {
              const _fl208 = (typeof window !== "undefined") ? window.BNBC_MMA_FLAIR : null;
              const _presets = (_fl208 && Array.isArray(_fl208.TAUNT_PRESETS)) ? _fl208.TAUNT_PRESETS : [];
              const _maxLen = (_fl208 && _fl208.TAUNT_MAX_LEN) || 30;
              return `<div class="act-row bnbc-taunt-row-v208" style="margin-top:6px;gap:6px;flex-wrap:wrap;align-items:center;">
                <span class="c-muted" style="font-size:0.74rem;font-weight:700;">도발 멘트</span>
                <select class="mma-spar-sel" data-act="selectTauntPresetV208" style="max-width:210px;">
                  <option value="">프리셋 선택 (선택)</option>
                  ${_presets.map(p => `<option value="${esc(p)}" ${selectedSparTauntV208 === p ? "selected" : ""}>${esc(p)}</option>`).join("")}
                </select>
                <input type="text" class="mma-spar-sel" data-act="inputTauntV208" maxlength="${_maxLen}" placeholder="직접 입력 (최대 ${_maxLen}자)" value="${esc(selectedSparTauntV208)}" style="min-width:170px;flex:1;" />
              </div>`;
            })()}
            <div class="act-row">
              ${oppPool.length ? `<select data-act="selectSparOpp" class="mma-spar-sel">
                <option value="AUTO" ${sparringSelectedOppKeyV103 === "AUTO" ? "selected" : ""}>자동 매칭 (PIN 유저 ${oppPool.length}명)</option>
                ${oppPool.map(o => `<option value="${esc(o.key)}" ${sparringSelectedOppKeyV103 === o.key ? "selected" : ""}>${(typeof window !== "undefined" && window.BNBC_SPARRING_ENGINE && window.BNBC_SPARRING_ENGINE.isUserBusy(o.ownerNick || o.gymName || o.userId)) ? "🔴 스파링 중 · " : ""}[${esc(getTierMetaV110(o.fighter.effectiveGrade || o.fighter.grade).name)}] ${esc(o.gymName)} (${esc(getSponsorBadgeInfoV142(o.sponsor).shortLabel)}) · ${esc(o.fighter.name)}</option>`).join("")}
              </select>` : `<span class="c-muted" style="font-size:0.74rem;">같은 체급 PIN 유저 없음</span>`}
              <button type="button" id="bnbc-bb-spar-btn-v241" class="mma-btn sm ${sp.canChallenge && oppPool.length ? "gold" : ""}" data-act="randomSparring" onclick="if(typeof window!=='undefined'&&window.BNBC_CLICK_BB_SPAR_V241){return window.BNBC_CLICK_BB_SPAR_V241(event,this);}" title="${sp.canChallenge && oppPool.length ? "상대 PIN 유저에게 BB 스파링 도전" : "현재 도전 제한 — 사유를 확인하세요"}">BB 스파링 도전 (${sp.remaining}/${sp.dailyLimit})</button>${(store && store.activeSparringRoomV241) ? `<button type="button" class="mma-btn sm" data-act="clearStuckSparV241" style="border:1px solid #f59e0b;color:#fde68a;background:#1e293b;">🛠 진행 중 방 정리</button>` : ""}
              ${(() => {
                const _wk177 = (getKstScheduleV98 && getKstScheduleV98().weekKey) || store.weekKey || "";
                const _usedForced177 = String((me && me.forcedSparUsedWeekKey) || "") === String(_wk177);
                const _canCash177 = (Number((me && me.cash) || 0) >= 100);
                const _enabled177 = sp.isOpenDay && oppPool.length > 0 && !_usedForced177 && _canCash177;
                return `<button type="button" class="mma-btn sm ${_enabled177 ? "danger" : ""}" data-act="forceSparringV177" ${_enabled177 ? "" : "disabled"}>${_usedForced177 ? "강제 도전 완료 (주 1회)" : "강제 도전 (-100만 원)"}</button>`;
              })()}
              ${oppPool.length ? (() => {
                const _mySel = findMyFighter(store.uiWeekly.selectedFighterId) || getMyFighters()[0];
                const _activeOrPend231 = (store && store.activeSparringRoomV241 && store.activeSparringRoomV241.sideB && store.activeSparringRoomV241.sideB.fighter && store.activeSparringRoomV241.sideB.fighter.name)
                || ((Array.isArray(store && store.pendingSparringRoomsV211) && store.pendingSparringRoomsV211[0] && store.pendingSparringRoomsV211[0].opponentFighter) ? store.pendingSparringRoomsV211[0].opponentFighter.name : "");
              const _selOpp = (sparringSelectedOppKeyV103 && sparringSelectedOppKeyV103 !== "AUTO" ? oppPool.find(o => o.key === sparringSelectedOppKeyV103) : null)
                || (_activeOrPend231 ? oppPool.find(o => o && o.fighter && String(o.fighter.name || "").trim() === String(_activeOrPend231).trim()) : null)
                || oppPool[0];
                return (_mySel && _selOpp && _selOpp.fighter) ? `<button type="button" class="mma-h2h-btn-v165" data-act="openH2hV157" data-a="${esc(normalizeFighterNameV122(_mySel.name))}" data-b="${esc(normalizeFighterNameV122(_selOpp.fighter.name))}">상대전적·상세결과</button>` : "";
              })() : ""}
            </div>
            ${(() => {
              const st223 = store.lastSparStatusV241;
              const _bn = (typeof window !== "undefined") ? window.BNBC_BB_SPARRING_BANNER : null;
              const _pendingLocal = (Array.isArray(store.pendingSparringRoomsV211) ? store.pendingSparringRoomsV211 : [])
                .filter(r => r && !r.refunded && String(r.status || "pending").toLowerCase() === "pending");
              const _pendingBanner = (_bn && _bn._state && Array.isArray(_bn._state.outgoingInvites))
                ? _bn._state.outgoingInvites.filter(r => r && String(r.status || "pending").toLowerCase() === "pending")
                : [];
              const _mergedMap = {};
              _pendingLocal.concat(_pendingBanner).forEach(r => {
                const rid = String(r.roomId || r.room_id || r.id || "");
                if (rid) _mergedMap[rid] = r;
              });
              const _pendingAll = Object.values(_mergedMap);
              let out = "";
              if (_pendingAll.length) {
                out += _pendingAll.map(p => {
                  const rid = String(p.roomId || p.room_id || p.id || "");
                  const oppN = p.opponentNick || p.opponent_nick || p.targetNick || "상대";
                  const oppG = p.opponentGym || oppN;
                  const oppF = (p.opponentFighter && p.opponentFighter.name) || p.opponentFighterName || "파이터";
                  const _ageMs225 = Date.now() - Number(p.createdAt || p.created_at_ms || 0);
                  const _isConfirmed225 = Boolean((st223 && st223.roomId === rid && st223.serverOk) || p.serverOk === true);
                  const _errReason226 = p.sendError || ((st223 && st223.roomId === rid && st223.type === "error") ? st223.msg : "");
                  const _isUnconfirmed226 = !_isConfirmed225 && (Boolean(_errReason226) || (p.createdAt && _ageMs225 >= 20000));
                  const srvTag = _isConfirmed225 ? "서버 OK" : (_isUnconfirmed226 ? ("로컬 대기 · 상대에게 미전송됨 (사유: " + (_errReason226 || "서버 응답 없음") + ")") : "전송 확인 중");
                  const _retryBtn226 = _isUnconfirmed226 ? `<button type="button" class="mma-btn sm" data-act="resendPendingSparV241" data-room-id="${esc(rid)}" ${p.resending ? "disabled" : ""} style="background:#0c4a6e;color:#e0f2fe;border:1px solid #38bdf8;">${p.resending ? "전송 중..." : "재전송"}</button>` : "";
                  return `<div class="bnbc-spar-inline-card-v241" style="margin-top:8px;padding:10px 12px;border-radius:10px;background:rgba(120,53,15,0.52);border:1px solid #fbbf24;color:#fef3c7;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:0.82rem;line-height:1.45;"><span>⏳ <strong>${esc(oppN)}</strong> (${esc(oppG)} · ${esc(oppF)}) — 도전 신청 보냄 · 수락 대기 중 · ${esc(srvTag)} · 취소 시 환불</span><span style="display:inline-flex;gap:6px;flex-wrap:wrap;">${_retryBtn226}<button type="button" class="mma-btn sm" data-act="cancelPendingSparV241" data-room-id="${esc(rid)}" style="background:#7c2d12;color:#fde68a;border:1px solid #fbbf24;">취소 (환불)</button></span></div>`;
                }).join("");
              }
              if (st223 && st223.msg && (st223.type === "error" || st223.type === "info")) {
                const isErr = st223.type === "error";
                const bg = isErr ? "rgba(127,29,29,0.58)" : "rgba(15,23,42,0.72)";
                const bd = isErr ? "#ef4444" : "#38bdf8";
                const fg = isErr ? "#fee2e2" : "#e0f2fe";
                const _showUnlock241 = isErr && (st223.reason === "SENDER_BUSY" || String(st223.msg || "").includes("진행 중"));
                const _unlockBtn241 = _showUnlock241 ? ` <button type="button" class="mma-btn sm" data-act="clearStuckSparV241" style="margin-left:8px;padding:3px 9px;font-size:0.74rem;border-radius:6px;background:#1e293b;border:1px solid #fbbf24;color:#fde68a;">잠금 해제/정리</button>` : "";
                out += `<div id="bnbc-spar-inline-status-v241" style="margin-top:8px;padding:9px 12px;border-radius:10px;background:${bg};border:1px solid ${bd};color:${fg};font-size:0.8rem;line-height:1.45;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;"><span>${isErr ? "⚠️ " : "ℹ️ "}<strong>${esc(st223.msg)}</strong></span>${_unlockBtn241}</div>`;
              }
              const diagLine = st223 && st223.msg
                ? (st223.type === "error" ? `최근 전송 실패: ${st223.msg}` : `최근 전송: ${st223.oppName || "보정"} · ${st223.serverOk ? "대기 중 / 서버 OK" : st223.msg}`)
                : `전송 상태: 대기 중 도전 ${_pendingAll.length}건 · 오늘 잔여 ${sp.remaining}/${sp.dailyLimit}`;
              out += `<div style="margin-top:6px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:0.74rem;color:#94a3b8;"><span id="bnbc-spar-diag-line-v241">${esc(diagLine)}</span><button type="button" class="mma-btn sm" data-act="reconcileSparQuotaV241" title="실제 대기·완료 건수 기준으로 오늘 남은 횟수를 복구/동기화합니다">🔄 남은 횟수 보정</button></div>`;
              try { if (_bn && typeof _bn.mountHubButton === "function") _bn.mountHubButton(); } catch (e) {}
              return out;
            })()}
            ${oppPool.length ? `<div class="mma-spar-opp-chips-v139">${oppPool.slice(0, 12).map(o => {
              const _st = o.fighter && o.fighter.stats;
              const _ovr = _st ? Math.round(["STR","POW","SPD","WR","BJJ","CRD","CHN","MNT"].reduce((s,k)=>s+Number(_st[k]||0),0)/8) : 0;
              const _style = (o.fighter && (o.fighter.style || o.fighter.archetype)) ? String(o.fighter.style || o.fighter.archetype) : "";
              return `<span class="mma-spar-opp-chip-v139 mma-ftip-trg" ${fighterTipAttrsV139(o.fighter, o.gymName, o.fighter && o.fighter.weightClass === "HEAVY" ? "중량급" : "경량급", o.sponsor)}>${renderTierDotV110(o.fighter.effectiveGrade || o.fighter.grade, { hasBlackPot: hasBlackPotV110(o.fighter), sm: true })} <b>${esc(normalizeFighterNameV122(o.fighter.name))}</b> <span class="c-muted">(${esc(o.gymName)}${_ovr ? " · OVR " + _ovr : ""}${_style ? " · " + esc(_style) : ""})</span> ${renderSponsorBadgeV142(o.sponsor, true)}</span>`;
            }).join("")}</div>` : ""}
            ${oppPool.length ? (() => {
              const _mySel = findMyFighter(store.uiWeekly.selectedFighterId) || getMyFighters()[0];
              const _activeOrPend231 = (store && store.activeSparringRoomV241 && store.activeSparringRoomV241.sideB && store.activeSparringRoomV241.sideB.fighter && store.activeSparringRoomV241.sideB.fighter.name)
                || ((Array.isArray(store && store.pendingSparringRoomsV211) && store.pendingSparringRoomsV211[0] && store.pendingSparringRoomsV211[0].opponentFighter) ? store.pendingSparringRoomsV211[0].opponentFighter.name : "");
              const _selOpp = (sparringSelectedOppKeyV103 && sparringSelectedOppKeyV103 !== "AUTO" ? oppPool.find(o => o.key === sparringSelectedOppKeyV103) : null)
                || (_activeOrPend231 ? oppPool.find(o => o && o.fighter && String(o.fighter.name || "").trim() === String(_activeOrPend231).trim()) : null)
                || oppPool[0];
              return (_mySel && _selOpp && _selOpp.fighter)
                ? `<div style="margin-top:8px;">${renderFighterCompareTableV163(_mySel, _selOpp.fighter, (me && me.gymName) || "내 체육관", _selOpp.gymName, _mySel.weightClass === "HEAVY" ? "중량급" : "경량급", me && me.sponsor, _selOpp.sponsor, { title: "스파링 선택 매치업 스탯 비교" })}</div>`
                : "";
            })() : ""}
            ${sp.reason ? `<div class="msg ${sp.canChallenge ? "open-note" : ""}">${esc(sp.reason)}</div>` : ""}
            ${(() => {
              const _br = getBridgeSafeV241();
              const _rooms = (_br && typeof _br.getCachedSparringRoomsV174 === "function") ? _br.getCachedSparringRoomsV174() : [];
              const _myId = String(store.currentUserId || "");
              const _incoming = _rooms.filter(r => r && r.status === "PENDING" && String(r.guest_id) === _myId);
              if (!_incoming.length) return "";
              return `<div style="margin-top:8px;padding:8px 10px;border-radius:10px;border:1px solid rgba(251,191,36,0.35);background:rgba(251,191,36,0.08);">
                <div style="font-size:0.74rem;font-weight:700;color:#fbbf24;margin-bottom:4px;">받은 스파링 신청 (${_incoming.length}건)</div>
                ${_incoming.map(r => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:0.73rem;padding:4px 0;">
                  <span><b>${esc(r.host_id || "상대")}</b> · ${esc(r.weight_class || "")}</span>
                  <span style="display:flex;gap:4px;">
                    <button type="button" class="mma-btn sm primary" data-act="acceptSparInviteV174" data-room="${esc(r.room_id)}">수락</button>
                    <button type="button" class="mma-btn sm" data-act="declineSparInviteV174" data-room="${esc(r.room_id)}">거절</button>
                  </span>
                </div>`).join("")}
              </div>`;
            })()}
          </div>`;
          const casualCardHtml = `<div class="mma-spar-card-v105 casual ${cs.canChallenge ? "open" : "locked"}">
            <div class="hd-row">
              <span class="mma-badge ${cs.canChallenge ? "mint" : "red"}">${cs.canChallenge ? "● 상시 연습" : "수 18:01~23:59 제한"}</span>
              <strong>평소 스파링</strong>
              <span class="mma-spar-pill-v105 mint">vs AI · 3분 × 3R (총 9분)</span>
            </div>
            <div class="sub">체급별 AI 스파링 상대와 3분 3라운드(총 9분) 실전 연습 · 수요일 18:01~23:59 KST(BB LIVE 진행 시간대) 스파링 제한</div>
            ${renderSparFighterPickerV120("casual")}
            <div class="act-row">
              <select data-act="selectCasualAiTier" class="mma-spar-sel" ${cs.canChallenge ? "" : "disabled"}>
                ${(cs.aiTiers || []).map(t => `<option value="${esc(t.code)}" ${casualSelectedAiTierV105 === t.code ? "selected" : ""}>AI 등급: ${esc(t.label)}</option>`).join("")}
              </select>
              <button class="mma-btn sm ${cs.canChallenge ? "primary" : ""}" data-act="casualSparring" ${cs.canChallenge ? "" : "disabled"}>평소 스파링 시작 (3분×3R)</button>
            </div>
            ${!cs.canChallenge ? `<div class="msg">${esc(cs.reason)}</div>` : ""}
          </div>`;
          return `${renderModeHeroBannerV118(activeSubTab)}<div class="mma-card-head" style="margin-bottom:8px;">
          <div class="mma-row">
            <span class="mma-badge ${headerBadgeCls}">${headerBadge}</span>
            <strong>${esc(headerTitle)}</strong>
          </div>
          <div class="mma-row">
            <button class="mma-btn sm ${soundEnabled ? "sound-on" : ""}" data-act="toggleSound">${soundEnabled ? "🔔 소리 ON" : "🔕 무음"}</button>
            <button class="mma-btn sm ${viewerState.mode === "REPLAY" && viewerState.speed === 1 ? "primary" : ""}" data-act="viewerSpeed" data-spd="1">1x</button>
            <button class="mma-btn sm ${viewerState.mode === "REPLAY" && viewerState.speed === 2 ? "primary" : ""}" data-act="viewerSpeed" data-spd="2">2x</button>
            <button class="mma-btn sm ${viewerState.mode === "REPLAY" && viewerState.speed === 5 ? "primary" : ""}" data-act="viewerSpeed" data-spd="5">5x</button>
            <button class="mma-btn sm ${viewerState.mode === "REPLAY" && viewerState.speed === 15 ? "primary" : ""}" data-act="viewerSpeed" data-spd="15">15x</button>
            <button class="mma-btn sm" data-act="viewerPause">${viewerState.paused ? "재생" : "정지"}</button>
          </div>
        </div>
        <div class="mma-spar-grid-v105 ${(showBbCard && showCasualCard) ? "both" : "single"}">
          ${showBbCard ? bbCardHtml : ""}
          ${showCasualCard ? casualCardHtml : ""}
        </div>
        ${growthHtml}
        ${(() => {
          if (activeSubTab !== "fight" && activeSubTab !== "bbsparring") return "";
          const _fl208 = (typeof window !== "undefined") ? window.BNBC_MMA_FLAIR : null;
          if (!_fl208 || typeof _fl208.renderVsFaceoffHtml !== "function" || !viewerState || !viewerState.match) return "";
          const _m = viewerState.match;
          const _sA = _m.sideA || {};
          const _sB = _m.sideB || {};
          const _fA = _sA.fighter || {};
          const _fB = _sB.fighter || {};
          const _offM = collectOfficialMatchesForRivalryV208();
          const _isRival = (typeof _fl208.isRivalryPair === "function") ? _fl208.isRivalryPair(_offM, _fA.id || _sA.fighterId, _fB.id || _sB.fighterId) : false;
          const _h2h = _offM.filter(x => {
            const a = (x.sideA && ((x.sideA.fighter && x.sideA.fighter.id) || x.sideA.fighterId)) || "";
            const b = (x.sideB && ((x.sideB.fighter && x.sideB.fighter.id) || x.sideB.fighterId)) || "";
            return (a === (_fA.id || "") && b === (_fB.id || "")) || (a === (_fB.id || "") && b === (_fA.id || ""));
          });
          let _wA = 0, _wB = 0;
          _h2h.forEach(x => {
            if (!x.result || !x.result.winner) return;
            const xA = (x.sideA && ((x.sideA.fighter && x.sideA.fighter.id) || x.sideA.fighterId)) || "";
            const winA = x.result.winner === "A";
            if ((xA === (_fA.id || "") && winA) || (xA === (_fB.id || "") && !winA)) _wA++;
            else _wB++;
          });
          const _champs = (store.league && store.league.divisions && store.league.divisions[_m.weightClass || "LIGHT"] && store.league.divisions[_m.weightClass || "LIGHT"].championId) || "";
          const _taunt = getSanitizedTauntV208(_m.taunt || (_sA.fighter && _sA.fighter.taunt) || (activeSubTab === "bbsparring" ? selectedSparTauntV208 : ""));
          try { if (typeof _fl208.ensureStyle === "function") _fl208.ensureStyle(); } catch (e) {}
          return _fl208.renderVsFaceoffHtml(_sA, _sB, {
            isRivalry: _isRival,
            h2hText: `H2H ${_wA}-${_wB}`,
            champA: Boolean(_champs && _fA.id && String(_champs) === String(_fA.id)),
            champB: Boolean(_champs && _fB.id && String(_champs) === String(_fB.id)),
            taunt: _taunt
          });
        })()}
        ${(ensureHudStyleV211(), "")}<div class="mma-oct-hud kof-hud-v113 kof-hud-v114" style="margin-top:8px;">
          <div class="mma-hud-corner red-corner">
            <div class="mma-kof-portrait-wrap mma-tier-frame tier-${esc((getTierMetaV110((viewerState.match && viewerState.match.sideA && viewerState.match.sideA.fighter) ? ((viewerState.match && viewerState.match.sideA && viewerState.match.sideA.fighter).effectiveGrade || (viewerState.match && viewerState.match.sideA && viewerState.match.sideA.fighter).grade) : "LOCAL").cssKey || "local").toLowerCase())}">
              <img id="mma-kof-face-a" class="mma-kof-portrait" alt="RED" src="${(viewerState.match && viewerState.match.sideA && viewerState.match.sideA.fighter) ? getFighterAvatarDataUrlV111((viewerState.match && viewerState.match.sideA && viewerState.match.sideA.fighter), { mode: "bust", corner: "A", w: 56, h: 56, expression: "FIERCE" }) : ""}" />
            </div>
            <div class="mma-oct-side red">
              <div class="mma-oct-name red"><span class="mma-corner-chip red">RED</span><span class="mma-name-txt">${esc(sideAName)}</span>${sideATierBadge}<span id="mma-rage-a" class="mma-rage-badge-v211" style="display:none;" title="레이지 모드 발동 중">🔥 RAGE</span></div>
              <div class="mma-oct-bar hp red-hp" tabindex="0" title="HP / 체력: 유효타·강타·그라운드 파운딩·서브미션 압박 시 감소 (기본 10% 이하 / 티어 열세 시 20% 이하 레이지 모드 발동)"><i id="mma-hp-a" style="width:100%;"></i><span class="mma-bar-tip-v211" id="mma-tip-hp-a"><strong>HP / 체력 (100%)</strong><br>유효타·강타·그라운드 파운딩·서브미션 압박 시 감소합니다. 기본 10% 이하(상대보다 티어 1단계+ 열세 시 20% 이하) 도달 시 <strong>레이지 모드</strong>가 발동합니다.</span></div>
              <div class="mma-oct-bar st" tabindex="0" title="스태미너 / 기력: 타격·테이크다운·그래플링·탈출 시 소모, 클린치·휴식·라운드 전환 시 회복"><i id="mma-st-a" style="width:100%;"></i><span class="mma-bar-tip-v211" id="mma-tip-st-a"><strong>스태미너 / 기력 (100%)</strong><br>타격 시도·테이크다운·그래플링 공방·탈출 시 소모되며, 클린치·휴식·라운드 전환 시 회복됩니다. 낮아지면 위력·방어력이 저하됩니다.</span></div>
            </div>
          </div>
          <div class="mma-oct-clock">
            <div class="r" id="mma-oct-round">${sched.isLiveNow && !isCasualNow && !isBbSparNow ? "● LIVE · R1" : "미리보기 · R1"}</div>
            <div class="t" id="mma-oct-clock-txt">${curInitClock}</div>`;
        })()}
            <div class="p" id="mma-oct-pos">스탠딩 거리전</div>
          </div>
          <div class="mma-hud-corner blue-corner">
            <div class="mma-oct-side right blue">
              <div class="mma-oct-name blue"><span id="mma-rage-b" class="mma-rage-badge-v211" style="display:none;" title="레이지 모드 발동 중">🔥 RAGE</span>${sideBTierBadge}<span class="mma-name-txt">${esc(sideBName)}</span><span class="mma-corner-chip blue">BLUE</span></div>
              <div class="mma-oct-bar hp blue-hp" tabindex="0" title="HP / 체력: 유효타·강타·그라운드 파운딩·서브미션 압박 시 감소 (기본 10% 이하 / 티어 열세 시 20% 이하 레이지 모드 발동)"><i id="mma-hp-b" style="width:100%; margin-left:auto;"></i><span class="mma-bar-tip-v211" id="mma-tip-hp-b"><strong>HP / 체력 (100%)</strong><br>유효타·강타·그라운드 파운딩·서브미션 압박 시 감소합니다. 기본 10% 이하(상대보다 티어 1단계+ 열세 시 20% 이하) 도달 시 <strong>레이지 모드</strong>가 발동합니다.</span></div>
              <div class="mma-oct-bar st" tabindex="0" title="스태미너 / 기력: 타격·테이크다운·그래플링·탈출 시 소모, 클린치·휴식·라운드 전환 시 회복"><i id="mma-st-b" style="width:100%; margin-left:auto;"></i><span class="mma-bar-tip-v211" id="mma-tip-st-b"><strong>스태미너 / 기력 (100%)</strong><br>타격 시도·테이크다운·그래플링 공방·탈출 시 소모되며, 클린치·휴식·라운드 전환 시 회복됩니다. 낮아지면 위력·방어력이 저하됩니다.</span></div>
            </div>
            <div class="mma-kof-portrait-wrap mma-tier-frame tier-${esc((getTierMetaV110((viewerState.match && viewerState.match.sideB && viewerState.match.sideB.fighter) ? ((viewerState.match && viewerState.match.sideB && viewerState.match.sideB.fighter).effectiveGrade || (viewerState.match && viewerState.match.sideB && viewerState.match.sideB.fighter).grade) : "LOCAL").cssKey || "local").toLowerCase())}">
              <img id="mma-kof-face-b" class="mma-kof-portrait" alt="BLUE" src="${(viewerState.match && viewerState.match.sideB && viewerState.match.sideB.fighter) ? getFighterAvatarDataUrlV111((viewerState.match && viewerState.match.sideB && viewerState.match.sideB.fighter), { mode: "bust", corner: "B", w: 56, h: 56, expression: "FIERCE" }) : ""}" />
            </div>
          </div>
        </div>
        <div class="mma-oct-canvas-box">
          <canvas id="mma-octagon-canvas" class="mma-oct-canvas" width="760" height="420"></canvas>${(viewerState && viewerState.match && !viewerState.revealed) ? '<div style="display:flex;justify-content:flex-end;margin:6px 0;"><button type="button" class="mma-btn sm" data-act="skipToResultV241" style="padding:4px 10px;font-size:0.75rem;border-radius:8px;background:#1e293b;border:1px solid #fbbf24;color:#fde68a;">⏩ 결과 바로 보기</button></div>' : ""}${""}${(typeof window !== "undefined" && window.BNBC_SPARRING_LIVE_CHAT && viewerState && viewerState.match && viewerState.match.mode === "sparring") ? window.BNBC_SPARRING_LIVE_CHAT.renderCornerChatPairHtml({ roomId: viewerState.match.roomId || viewerState.match.matchId || "DEFAULT", redLabel: (viewerState.match.sideA && viewerState.match.sideA.gymName) || "RED 코너", blueLabel: (viewerState.match.sideB && viewerState.match.sideB.gymName) || "BLUE 코너", myCorner: "red" }) : ""}
          <div class="mma-oct-overlay">
            <div id="mma-tag-a" class="mma-oct-tag red" style="left:35%; top:83%;">${sideATierDot}<span>${esc(sideAName)}</span></div>
            <div id="mma-tag-b" class="mma-oct-tag blue" style="left:65%; top:83%;">${sideBTierDot}<span>${esc(sideBName)}</span></div>
            <div id="mma-oct-callout" class="mma-oct-callout"></div>
            <div id="mma-kof-combo" class="mma-kof-combo"></div>
            <div id="mma-cage-pressure" class="mma-cage-pressure"></div>
            <div id="mma-oct-pos-chip" class="mma-oct-pos-chip">스탠딩 거리전</div>
            <div id="mma-bell-banner" class="mma-bell-banner"></div>
          </div>
        </div>
        <div class="mma-oct-ticker" id="mma-oct-ticker">대기 중 · BB LIVE (수요일 20:00 KST) 자동 경기 시 접속 즉시 현재 라운드 경과 시점으로 자동 동기화됩니다.</div>
        <div class="mma-v112-hud-strip" id="mma-v112-hud-strip">
          <span class="mma-v112-badge move" id="mma-v112-hud-move">기술 대기</span>
          <span class="mma-v112-badge cat" id="mma-v112-hud-cat">-</span>
          <span class="mma-v112-badge def" id="mma-v112-hud-def">방어 대기</span>
          <span class="mma-v112-counter" id="mma-v112-hud-counters">유효 0:0 · 회피 0:0 · TD 0:0</span>
        </div>
        ${(() => {
          if (typeof window === "undefined" || !window.MMACoachV167 || !myMatch) return "";
          const _normC = s => (typeof window !== "undefined" && window.BNBC_CORE && typeof window.BNBC_CORE.normNick === "function")
            ? window.BNBC_CORE.normNick(s)
            : String(s || "").replace(/[\u200B-\u200D\uFEFF]/g, "").trim().toLowerCase().replace(/[\s_]+/g, "");
          const myAccId = _normC((me && (me.userId || me.memberId || me.id || me.nickname)) || "");
          const myGymNm = _normC((me && me.gymName) || "");
          const _sA = myMatch.sideA || {};
          const _sB = myMatch.sideB || {};
          const _aId = _normC(_sA.userId || _sA.ownerNick || "");
          const _aGym = _normC(_sA.gymName || "");
          const _bId = _normC(_sB.userId || _sB.ownerNick || "");
          const _bGym = _normC(_sB.gymName || "");
          const isSideA = Boolean((myAccId && _aId && _aId === myAccId) || (myGymNm && _aGym && _aGym === myGymNm));
          const isSideB = Boolean((myAccId && _bId && _bId === myAccId) || (myGymNm && _bGym && _bGym === myGymNm));
          const _isBbSpar = Boolean(myMatch.isBbSparring || myMatch.mode === "sparring" || myMatch.mode === "BB_SPARRING");
          const mySide = isSideA ? "A" : (isSideB ? "B" : (_isBbSpar ? "A" : null));
          if (!mySide) return "";
          const isFinal169 = Boolean(viewerState.revealed || (viewerState.durationSec && viewerState.elapsedSec >= viewerState.durationSec - 0.05));
          return window.MMACoachV167.renderCoachPanelHtmlV167(myMatch, mySide, viewerState.elapsedSec || 0)
            + `<div id="mma-postfight-slot-v169" data-mid="${esc(myMatch.matchId || "live")}" data-side="${mySide}">${window.MMACoachV167.renderPostFightReportHtmlV169(myMatch, mySide, isFinal169)}</div>`;
        })()}
        <div class="mma-live-cmp-always-v165" id="mma-live-cmp-always-v165">
          ${(sideAFighter || sideBFighter) ? renderFighterCompareTableV163(
            sideAFighter, sideBFighter,
            (myMatch && myMatch.sideA && myMatch.sideA.gymName) || (me && me.gymName) || "RED",
            (myMatch && myMatch.sideB && myMatch.sideB.gymName) || "BLUE",
            (myMatch && myMatch.weightClass === "HEAVY") ? "중량급" : "경량급",
            myMatch && myMatch.sideA && myMatch.sideA.sponsor,
            myMatch && myMatch.sideB && myMatch.sideB.sponsor,
            { title: "BB LIVE 공식 중계석 기본 스탯 비교" }
          ) : ""}
        </div>
        <div class="mma-ufc-stats mma-ufc-stats-v165" aria-label="실시간 상세 경기 스탯">
          <div class="mma-us-head">
            <span class="mma-us-title">📊 LIVE FIGHT STATS</span>
            <div class="mma-us-filters">
              <button class="mma-us-fbtn ${statsRoundFilter === "ALL" ? "active" : ""}" data-act="statsRound" data-rnd="ALL">전체</button>
              <button class="mma-us-fbtn ${String(statsRoundFilter) === "1" ? "active" : ""}" data-act="statsRound" data-rnd="1">1R</button>
              <button class="mma-us-fbtn ${String(statsRoundFilter) === "2" ? "active" : ""}" data-act="statsRound" data-rnd="2">2R</button>
              <button class="mma-us-fbtn ${String(statsRoundFilter) === "3" ? "active" : ""}" data-act="statsRound" data-rnd="3">3R</button>
            </div>
          </div>
          <div class="mma-us-corners">
            <span class="red">RED · ${esc(sideAName)}</span>
            <span class="vs">실시간 누적 비교</span>
            <span class="blue">${esc(sideBName)} · BLUE</span>
          </div>
          <div id="mma-ls-pending" class="mma-us-pending" style="display:none;"></div>
          <div id="mma-ls-body" class="mma-us-body">
            <div class="mma-us-row">
              <div class="mma-us-vals"><span class="a" id="mma-ls-sig-a">0/0 (0%)</span><span class="lbl">유효타 (SIG STR)</span><span class="b" id="mma-ls-sig-b">0/0 (0%)</span></div>
              <div class="mma-us-bars"><div class="bar-a"><i id="mma-lsb-sig-a" style="width:50%"></i></div><div class="bar-b"><i id="mma-lsb-sig-b" style="width:50%"></i></div></div>
            </div>
            <div class="mma-us-row">
              <div class="mma-us-vals"><span class="a" id="mma-ls-tot-a">0/0</span><span class="lbl">총 타격 (TOTAL STR)</span><span class="b" id="mma-ls-tot-b">0/0</span></div>
              <div class="mma-us-bars"><div class="bar-a"><i id="mma-lsb-tot-a" style="width:50%"></i></div><div class="bar-b"><i id="mma-lsb-tot-b" style="width:50%"></i></div></div>
            </div>
            <div class="mma-us-subgrid">
              <div class="mma-us-row mini">
                <div class="mma-us-vals"><span class="a" id="mma-ls-head-a">0</span><span class="lbl">안면 (HEAD)</span><span class="b" id="mma-ls-head-b">0</span></div>
                <div class="mma-us-bars thin"><div class="bar-a"><i id="mma-lsb-head-a" style="width:50%"></i></div><div class="bar-b"><i id="mma-lsb-head-b" style="width:50%"></i></div></div>
              </div>
              <div class="mma-us-row mini">
                <div class="mma-us-vals"><span class="a" id="mma-ls-body-a">0</span><span class="lbl">바디 (BODY)</span><span class="b" id="mma-ls-body-b">0</span></div>
                <div class="mma-us-bars thin"><div class="bar-a"><i id="mma-lsb-body-a" style="width:50%"></i></div><div class="bar-b"><i id="mma-lsb-body-b" style="width:50%"></i></div></div>
              </div>
              <div class="mma-us-row mini">
                <div class="mma-us-vals"><span class="a" id="mma-ls-leg-a">0</span><span class="lbl">다리 (LEG)</span><span class="b" id="mma-ls-leg-b">0</span></div>
                <div class="mma-us-bars thin"><div class="bar-a"><i id="mma-lsb-leg-a" style="width:50%"></i></div><div class="bar-b"><i id="mma-lsb-leg-b" style="width:50%"></i></div></div>
              </div>
            </div>
            <div class="mma-us-row">
              <div class="mma-us-vals"><span class="a" id="mma-ls-td-a">0/0 (0%)</span><span class="lbl">테이크다운 (TD)</span><span class="b" id="mma-ls-td-b">0/0 (0%)</span></div>
              <div class="mma-us-bars"><div class="bar-a"><i id="mma-lsb-td-a" style="width:50%"></i></div><div class="bar-b"><i id="mma-lsb-td-b" style="width:50%"></i></div></div>
            </div>
            <div class="mma-us-row">
              <div class="mma-us-vals"><span class="a" id="mma-ls-ctrl-a">00:00</span><span class="lbl">컨트롤 타임 (CTRL)</span><span class="b" id="mma-ls-ctrl-b">00:00</span></div>
              <div class="mma-us-bars"><div class="bar-a"><i id="mma-lsb-ctrl-a" style="width:50%"></i></div><div class="bar-b"><i id="mma-lsb-ctrl-b" style="width:50%"></i></div></div>
            </div>
            <div class="mma-us-split2">
              <div class="mma-us-row mini">
                <div class="mma-us-vals"><span class="a" id="mma-ls-sub-a">0</span><span class="lbl">서브미션 시도 (SUB ATT)</span><span class="b" id="mma-ls-sub-b">0</span></div>
                <div class="mma-us-bars thin"><div class="bar-a"><i id="mma-lsb-sub-a" style="width:50%"></i></div><div class="bar-b"><i id="mma-lsb-sub-b" style="width:50%"></i></div></div>
              </div>
              <div class="mma-us-row mini">
                <div class="mma-us-vals"><span class="a" id="mma-ls-kd-a">0</span><span class="lbl">녹다운 (KD)</span><span class="b" id="mma-ls-kd-b">0</span></div>
                <div class="mma-us-bars thin"><div class="bar-a"><i id="mma-lsb-kd-a" style="width:50%"></i></div><div class="bar-b"><i id="mma-lsb-kd-b" style="width:50%"></i></div></div>
              </div>
            </div>
            <div class="mma-us-group-lbl-v165">수비 지표 (DEFENSE)</div>
            <div class="mma-us-row">
              <div class="mma-us-vals"><span class="a" id="mma-ls-tddef-a">-</span><span class="lbl">TD 방어율 (TD DEF%)</span><span class="b" id="mma-ls-tddef-b">-</span></div>
              <div class="mma-us-bars"><div class="bar-a"><i id="mma-lsb-tddef-a" style="width:50%"></i></div><div class="bar-b"><i id="mma-lsb-tddef-b" style="width:50%"></i></div></div>
            </div>
            <div class="mma-us-row">
              <div class="mma-us-vals"><span class="a" id="mma-ls-eva-a">-</span><span class="lbl">타격 회피율 (STR EVA%)</span><span class="b" id="mma-ls-eva-b">-</span></div>
              <div class="mma-us-bars"><div class="bar-a"><i id="mma-lsb-eva-a" style="width:50%"></i></div><div class="bar-b"><i id="mma-lsb-eva-b" style="width:50%"></i></div></div>
            </div>
            <div class="mma-us-row">
              <div class="mma-us-vals"><span class="a" id="mma-ls-sdef-a">-</span><span class="lbl">타격 방어율 (STR DEF%)</span><span class="b" id="mma-ls-sdef-b">-</span></div>
              <div class="mma-us-bars"><div class="bar-a"><i id="mma-lsb-sdef-a" style="width:50%"></i></div><div class="bar-b"><i id="mma-lsb-sdef-b" style="width:50%"></i></div></div>
            </div>
          </div>
        </div>
      </div>

      <div class="mma-grid-2">
        <div>
          <div class="mma-card">
            <div class="mma-card-head"><h3><i class="mma-live-dot"></i>실시간 문자 중계 (${Math.round(getActiveDurationSecV105(viewerState.match) / 60)}분 · ${Math.round(getActiveRoundSecV105(viewerState.match) / 60)}분 × ${getActiveTotalRoundsV105(viewerState.match)}R)</h3><span class="mma-badge mint">실시간 동기화</span></div>
            <div class="mma-log-meta" id="mma-log-meta">재생 대기 중</div>
            <div class="mma-logbox" id="mma-live-log">${existingLogs}</div>
          </div>
          <div class="mma-card">
            <div class="mma-card-head"><h3>경기 히스토리 & 다시보기</h3><span class="mma-badge">${history.length}경기</span></div>
            ${histHtml}
          </div>
        </div>
        <div>
          ${(() => {
            const md = getMediaDayStateKstV114();
            const headBadge = store.uiWeekly.dramaDone
              ? `<span class="mma-badge mint">완료 (+1권)</span>`
              : (md.isOpen
                ? `<span class="mma-badge gold">${esc(md.badgeText)}</span>`
                : `<span class="mma-badge muted">${esc(md.badgeText)}</span>`);
            const bodyHtml = store.uiWeekly.dramaDone
              ? `<div style="background:var(--mma-sub); padding:9px; border-radius:8px; color:var(--mma-mint); font-size:0.84rem;">${esc(store.uiWeekly.dramaResultText)}</div>
                 <div class="mma-media-subnote ${md.isOpen ? "open" : "closed"}" style="margin-top:6px; font-size:0.75rem; color:var(--mma-muted);">${md.isOpen ? "BB LIVE 사전 미디어 데이 · 월·화 OPEN" : "현재 " + esc(md.dayLabel) + " · " + esc(md.closedNotice) + " (완료 기록 유지)"}</div>`
              : (md.isOpen
                ? ev.choices.map((ch, idx) => `<button class="mma-btn mma-choice-btn" data-act="drama" data-idx="${idx}">${esc(ch.label)}<small>${esc(ch.hint)}</small></button>`).join("")
                : `<div class="mma-media-closed-box">${esc(md.closedNotice)} (현재 KST ${esc(md.dayLabel)})</div>`
                  + ev.choices.map((ch, idx) => `<button class="mma-btn mma-choice-btn" data-act="drama" data-idx="${idx}" disabled aria-disabled="true">${esc(ch.label)}<small>${esc(ch.hint)}</small></button>`).join(""));
            return `<div class="mma-card mma-media-day-card ${md.isOpen ? "is-open" : "is-closed"}">
              <div class="mma-card-head"><h3>미디어 데이 · ${esc(ev.title)}</h3>${headBadge}</div>
              <div class="c-muted" style="margin-bottom:8px;">${esc(ev.desc)}</div>
              ${bodyHtml}
            </div>`;
          })()}
          <div class="mma-card">
            <div class="mma-card-head"><h3>주간 뽑기권 수급 미션 (미션당 +1회)</h3></div>
            ${(() => {
              const qp = (bridge && typeof bridge.getWeeklyQuizProgress === "function") ? bridge.getWeeklyQuizProgress() : null;
              if ((!qp || qp.state === "idle") && bridge && typeof bridge.refreshWeeklyQuizProgress === "function") {
                setTimeout(() => { try { bridge.refreshWeeklyQuizProgress(false); } catch (e) {} }, 0);
              }
              return content.WEEKLY_TICKET_MISSIONS.map(m => {
                const claimed = Boolean(me.claimedRewards && me.claimedRewards[`MIS_${store.weekKey}_${m.id}`]);
                if (claimed) {
                  return `<div class="mma-kv"><span>${esc(m.title)}</span><span class="mma-badge mint">수령 완료</span></div>`;
                }
                if (m.category === "QUIZ") {
                  const req = (content.QUIZ_WEEKLY_MISSION_REQ && content.QUIZ_WEEKLY_MISSION_REQ[m.id]) || (m.id === "WM_QUIZ_PART2" ? 10 : 3);
                  if (!qp || qp.state === "idle" || qp.state === "loading") {
                    return `<div class="mma-kv"><span>${esc(m.title)}</span><button class="mma-btn sm" disabled aria-disabled="true">DB 확인 중...</button></div>`;
                  }
                  if (qp.state !== "ok") {
                    return `<div class="mma-kv"><span>${esc(m.title)}</span><button class="mma-btn sm" data-act="refreshQuizMission" title="${esc(qp.error || "DB 재연동 필요")}">DB 재연동 필요</button></div>`;
                  }
                  const cur = Math.max(0, Number(qp.questionsAnswered || 0));
                  if (cur < req) {
                    return `<div class="mma-kv"><span>${esc(m.title)}</span><button class="mma-btn sm" disabled aria-disabled="true">진행 중 (${cur}/${req})</button></div>`;
                  }
                  return `<div class="mma-kv"><span>${esc(m.title)}</span><button class="mma-btn sm" data-act="claimMission" data-mid="${m.id}">달성 수령 (+1권)</button></div>`;
                }
                if (m.category === "CAMP") {
                  return `<div class="mma-kv"><span>${esc(m.title)}</span><button class="mma-btn sm" data-act="claimMission" data-mid="${m.id}">달성 수령 (+1권)</button></div>`;
                }
                return `<div class="mma-kv"><span>${esc(m.title)}</span><span class="mma-badge">진행 시 자동 지급</span></div>`;
              }).join("");
            })()}
          </div>
          <div class="mma-card" style="margin-top:10px;">
            <div class="mma-card-head"><h3>주간 격투 퀴즈 LV.1~LV.5 1등 유지 보상 (매주 월요일 정산)</h3></div>
            ${(() => {
              const lr = (bridge && typeof bridge.getQuizLevelRewards === "function") ? bridge.getQuizLevelRewards() : null;
              if ((!lr || lr.state === "idle") && bridge && typeof bridge.refreshQuizLevelRewards === "function") {
                setTimeout(() => { try { bridge.refreshQuizLevelRewards(false); } catch (e) {} }, 0);
              }
              const minScoresMap = content.QUIZ_LEVEL_CHAMP_MIN_SCORES_V167 || { 1: 18000, 2: 23000, 3: 26000, 4: 38000, 5: 55000 };
              const wkLabel = (lr && lr.prevWeekKey) ? lr.prevWeekKey : "직전 완료 주";
              const headNote = `<div class="c-muted" style="font-size:0.78rem; margin-bottom:6px;">정산 기준: ${esc(wkLabel)} (KST) · 레벨별 최고점 1등 + 레벨별 최소 점수 이상 (LV.1 20,000 / LV.2 25,000 / LV.3 36,000 / LV.4 42,000 / LV.5 60,000)</div>`;
              const rewards = content.QUIZ_LEVEL_CHAMP_REWARDS || {
                1: { tickets: 1, cashMan: 20, label: "20만 원" },
                2: { tickets: 1, cashMan: 30, label: "30만 원" },
                3: { tickets: 1, cashMan: 100, label: "100만 원" },
                4: { tickets: 1, cashMan: 200, label: "200만 원" },
                5: { tickets: 1, cashMan: 300, label: "300만 원" }
              };
              const rowsHtml = [1, 2, 3, 4, 5].map(lv => {
                const rw = rewards[lv];
                const row = (lr && Array.isArray(lr.levels)) ? lr.levels.find(x => Number(x && x.level) === lv) : null;
                const lvMinSc = Number((row && row.min_score) || minScoresMap[lv] || 18000);
                const cKey = (lr && lr.prevWeekKey) ? `QUIZ_LV1ST_${lr.prevWeekKey}_LV${lv}` : "";
                const claimed = Boolean(cKey && me.claimedRewards && me.claimedRewards[cKey]);
                let ctrl = "";
                if (claimed) {
                  ctrl = `<span class="mma-badge mint">수령 완료</span>`;
                } else if (!lr || lr.state === "idle" || lr.state === "loading") {
                  ctrl = `<button class="mma-btn sm" disabled aria-disabled="true">DB 확인 중...</button>`;
                } else if (lr.state !== "ok") {
                  ctrl = `<button class="mma-btn sm" data-act="refreshQuizLevelRewards" title="${esc(lr.error || "DB 재연동 필요")}">DB 재연동 필요</button>`;
                } else if (!row || Number(row.top_score || 0) <= 0) {
                  ctrl = `<span class="mma-badge muted">기록 없음</span>`;
                } else if (!row.user_is_first) {
                  ctrl = `<span class="mma-badge muted">1등 ${Number(row.top_score || 0).toLocaleString()}점</span>`;
                } else if (Number(row.user_best_score || 0) < lvMinSc) {
                  ctrl = `<button class="mma-btn sm" disabled aria-disabled="true">기준 미달 (${Number(row.user_best_score || 0).toLocaleString()} / ${lvMinSc.toLocaleString()})</button>`;
                } else {
                  ctrl = `<button class="mma-btn sm" data-act="claimQuizLevelReward" data-lv="${lv}">1등 수령</button>`;
                }
                return `<div class="mma-kv"><span><b>LV.${lv}</b> (최소 ${lvMinSc.toLocaleString()}점) · 뽑기권 +${rw.tickets} + ${esc(rw.label)}</span>${ctrl}</div>`;
              }).join("");
              return headNote + rowsHtml;
            })()}
          </div>
        </div>
      </div>`;
  }

  function isDummyOrAiGymV128(accId, acc) {
  if (acc && (acc.isAiRookie || acc.isNpc)) return true;
  const id = String(accId || (acc && (acc.userId || acc.memberId || acc.id)) || "").trim().toLowerCase();
  const gymName = String((acc && acc.gymName) || "").trim();
  const nick = String((acc && (acc.ownerNick || acc.nickname)) || "").trim();
  if (/^(rival_|ai_|dummy_|npc_|guest_)/i.test(id)) return true;
  if (/^(호랑이 탑팀|바이퍼 MMA|아이언 케이지)$/i.test(gymName)) return true;
  if (/^(호랑이 탑팀|바이퍼 MMA|아이언 케이지)$/i.test(nick)) return true;
  return false;
}

function getMergedPinAccountsV128() {
  const showDummy = false; // v132: 랭킹은 항상 100% 실제 PIN 유저 전용 (AI/더미 원천 제외)
  const merged = {};
  const keyMap = {};
  const putAcc = (rawKey, rawAcc, fromHub) => {
    if (!rawAcc || typeof rawAcc !== "object") return;
    const rawId = String(rawKey || rawAcc.id || rawAcc.ownerNick || "").trim();
    if (!rawId) return;
    const lowerKey = String(rawAcc.ownerNick || rawId).trim().toLowerCase();
    if (!showDummy && isDummyOrAiGymV128(rawId, rawAcc)) return;
    const existingKey = keyMap[lowerKey];
    const cloned = Object.assign({}, rawAcc);
    if (typeof normRosterV126 === "function") {
      cloned.roster = normRosterV126(cloned.roster);
    } else if (cloned.roster && typeof cloned.roster === "object" && !Array.isArray(cloned.roster)) {
      cloned.roster = {
        LIGHT: Array.isArray(cloned.roster.LIGHT) ? cloned.roster.LIGHT.slice() : [],
        HEAVY: Array.isArray(cloned.roster.HEAVY) ? cloned.roster.HEAVY.slice() : []
      };
    } else if (Array.isArray(cloned.roster)) {
      cloned.roster = {
        LIGHT: cloned.roster.filter(f => f && (f.weightClass === "LIGHT" || f.wc === "LIGHT" || f.division === "LIGHT")),
        HEAVY: cloned.roster.filter(f => f && (f.weightClass === "HEAVY" || f.wc === "HEAVY" || f.division === "HEAVY"))
      };
    } else {
      cloned.roster = { LIGHT: [], HEAVY: [] };
    }
    if (existingKey && merged[existingKey]) {
      const prev = merged[existingKey];
      // Prefer real joined account over pendingJoin placeholder; prefer hub when both real
      const prevPending = !!prev.isPendingJoin;
      const curPending = !!cloned.isPendingJoin;
      if (prevPending && !curPending) {
        merged[existingKey] = cloned;
      } else if (!prevPending && curPending) {
        // keep prev
      } else if (fromHub) {
        merged[existingKey] = Object.assign({}, prev, cloned, { isPendingJoin: prevPending && curPending });
      }
    } else {
      const finalKey = rawId;
      keyMap[lowerKey] = finalKey;
      merged[finalKey] = cloned;
    }
  };

  try {
    const hubAccounts = (bridge && typeof bridge.getHubAccounts === "function") ? bridge.getHubAccounts() : null;
    if (hubAccounts && typeof hubAccounts === "object") {
      if (Array.isArray(hubAccounts)) {
        hubAccounts.forEach(a => putAcc(a && (a.id || a.ownerNick || a.nickname), a, true));
      } else {
        Object.keys(hubAccounts).forEach(k => putAcc(k, hubAccounts[k], true));
      }
    }
  } catch (e) {}

  try {
    if (store && store.accounts && typeof store.accounts === "object") {
      Object.keys(store.accounts).forEach(k => putAcc(k, store.accounts[k], false));
    }
  } catch (e) {}

  return merged;
}

function computeUnifiedPinFighterRankingsV105(filterWc = "ALL") {
    const { pvp } = getEngines();
    const champLight = store.league && store.league.divisions && store.league.divisions.LIGHT && store.league.divisions.LIGHT.champion ? store.league.divisions.LIGHT.champion.fighterId : null;
    const champHeavy = store.league && store.league.divisions && store.league.divisions.HEAVY && store.league.divisions.HEAVY.champion ? store.league.divisions.HEAVY.champion.fighterId : null;
    const mergedAccounts = {};
    const normKeyV126 = (k) => String(k || "").trim().toLowerCase();
    const normRosterV126 = (r) => {
      if (!r) return { LIGHT: [], HEAVY: [] };
      if (Array.isArray(r)) {
        return {
          LIGHT: r.filter(f => f && f.weightClass !== "HEAVY"),
          HEAVY: r.filter(f => f && f.weightClass === "HEAVY")
        };
      }
      return { LIGHT: Array.isArray(r.LIGHT) ? r.LIGHT : [], HEAVY: Array.isArray(r.HEAVY) ? r.HEAVY : [] };
    };
    const parseAccTsV188 = (acc) => {
      if (!acc) return 0;
      const ms = Number(acc.updatedAtMs || acc.savedAtMs || 0);
      if (Number.isFinite(ms) && ms > 0) return ms;
      const raw = acc.updated_at || acc.updatedAt || "";
      const p = raw ? Date.parse(raw) : 0;
      return Number.isFinite(p) ? p : 0;
    };
    const canonOwnerKeyV188 = (uid, acc) => {
      const raw = (acc && (acc.nickname || acc.memberId || acc.gymName)) || uid || "";
      let s = String(raw).trim().toLowerCase();
      if (typeof s.normalize === "function") { try { s = s.normalize("NFC"); } catch (e) {} }
      return s.replace(/\s+/g, " ");
    };
    const totalWinsLossesV188 = (acc) => {
      const r = normRosterV126(acc && acc.roster);
      return [].concat(r.LIGHT, r.HEAVY).reduce((sum, f) => sum + (Number(f && f.wins) || 0) + (Number(f && f.losses) || 0), 0);
    };
    if (bridge && typeof bridge.getHubAccounts === "function") {
      const hubAccs = bridge.getHubAccounts() || {};
      Object.entries(hubAccs).forEach(([uid, acc]) => {
        if (!acc) return;
        const ck = canonOwnerKeyV188(uid, acc) || normKeyV126(uid);
        const prev = mergedAccounts[ck];
        const nextObj = Object.assign({}, acc, { userId: uid, roster: normRosterV126(acc.roster) });
        if (!prev) {
          mergedAccounts[ck] = nextObj;
        } else {
          // v188: 대소문자/구버전 중복 계정(예: pado vs Pado) 방어 — 최신 updated_at 정본 우선
          const prevTs = parseAccTsV188(prev);
          const nextTs = parseAccTsV188(nextObj);
          const prevPending = !!prev.isPendingJoin;
          const nextPending = !!nextObj.isPendingJoin;
          if (prevPending && !nextPending) {
            mergedAccounts[ck] = nextObj;
          } else if (!prevPending && nextPending) {
            // keep prev
          } else if (nextTs > prevTs || (nextTs === prevTs && totalWinsLossesV188(nextObj) > totalWinsLossesV188(prev))) {
            mergedAccounts[ck] = nextObj;
          }
        }
      });
    }
    // v121: 현재 PIN 유저의 최신 로스터(신규 영입 포함)가 hub 스냅샷에 덮여 누락되지 않도록 우선 병합
    if (store.accounts && typeof store.accounts === "object") {
      Object.entries(store.accounts).forEach(([uid, acc]) => {
        if (!acc) return;
        const nk = canonOwnerKeyV188(uid, acc) || normKeyV126(uid);
        const curNk = canonOwnerKeyV188(store.currentUserId, store.accounts[store.currentUserId]) || normKeyV126(store.currentUserId);
        const prev = mergedAccounts[nk];
        const normAcc = Object.assign({}, acc, { userId: uid, roster: normRosterV126(acc.roster) });
        if (!prev || nk === curNk) {
          const curUser = (bridge && typeof bridge.getCurrentUser === "function") ? bridge.getCurrentUser() : null;
          if (nk === curNk && curUser && curUser.isAuthenticated) {
            normAcc.nickname = curUser.nickname;
            if (!normAcc.gymName || isGuestGymName(normAcc.gymName)) normAcc.gymName = curUser.displayName;
          }
          mergedAccounts[nk] = normAcc;
        } else {
          const mergeList = (aList = [], bList = []) => {
            const out = [...bList];
            const ids = new Set(out.map(x => x && x.id).filter(Boolean));
            aList.forEach(x => { if (x && x.id && !ids.has(x.id)) { out.push(x); ids.add(x.id); } });
            return out;
          };
          mergedAccounts[nk] = Object.assign({}, prev, normAcc, {
            roster: {
              LIGHT: mergeList(prev.roster && prev.roster.LIGHT, normAcc.roster && normAcc.roster.LIGHT),
              HEAVY: mergeList(prev.roster && prev.roster.HEAVY, normAcc.roster && normAcc.roster.HEAVY)
            }
          });
        }
      });
    }
    // v193: 종료된 주간 BB LIVE 결과를 결정론적 멱등 오버레이로 실시간 반영
    // (어느 한 유저가 미로그인/미저장 또는 서버가 0승 0패여도 전원 전적·ELO·피니시·벨트 100% 정확 표시)
    let activeLeagueForRank = store.league;
    let activeAccountsForRank = mergedAccounts;
    try {
      const _nowMs193 = Date.now();
      const _sched193 = (typeof getKstScheduleV98 === "function") ? getKstScheduleV98(_nowMs193) : null;
      if (_sched193 && shouldRunAutoBbLiveTallyV176(_nowMs193, _sched193)) {
        const _br193 = (typeof getOrBuildBbLiveBracketV100 === "function") ? getOrBuildBbLiveBracketV100(_sched193) : null;
        if (_br193 && Array.isArray(_br193.matchups) && _br193.matchups.length) {
          const _overlayAccs = {};
          const _cloneFighter = (f) => {
            if (!f || typeof f !== "object") return f;
            return Object.assign({}, f, {
              bbLiveRecord: f.bbLiveRecord ? Object.assign({}, f.bbLiveRecord) : { w: 0, l: 0, d: 0, fin: 0 },
              bbSparRecord: f.bbSparRecord ? Object.assign({}, f.bbSparRecord) : { w: 0, l: 0, d: 0, fin: 0 },
              finishHistory: Array.isArray(f.finishHistory) ? f.finishHistory.slice() : []
            });
          };
          Object.entries(mergedAccounts).forEach(([k, a]) => {
            if (!a) return;
            _overlayAccs[k] = Object.assign({}, a, {
              appliedBbLiveBoutIds: Array.isArray(a.appliedBbLiveBoutIds) ? a.appliedBbLiveBoutIds.slice() : [],
              roster: {
                LIGHT: (a.roster && Array.isArray(a.roster.LIGHT)) ? a.roster.LIGHT.map(_cloneFighter) : [],
                HEAVY: (a.roster && Array.isArray(a.roster.HEAVY)) ? a.roster.HEAVY.map(_cloneFighter) : []
              }
            });
          });
          const _overlayLeague = JSON.parse(JSON.stringify(store.league || { currentWeek: _sched193.weekNumber || 1, divisions: { LIGHT: {}, HEAVY: {} } }));
          const _overlayMatches203 = [];
          for (const _m193 of _br193.matchups) {
            const _hyd193 = hydrateBbLiveMatchForViewerV100(_m193, _sched193);
            if (!_hyd193 || !_hyd193.result) continue;
            _overlayMatches203.push(Object.assign({ weekKey: _hyd193.weekKey || _sched193.weekKey }, _hyd193));
          }
          if (_overlayMatches203.length > 0) {
            recomputeBbLiveFromMatchesV203(_overlayMatches203, _sched193.weekKey, _overlayLeague, _overlayAccs, {});
          }
          activeAccountsForRank = _overlayAccs;
          activeLeagueForRank = _overlayLeague;
        }
      }
    } catch (_e193) {
      if (typeof console !== "undefined" && console.warn) console.warn("[BNBC v193] rank overlay fallback:", _e193);
    }
    const _champLight193 = activeLeagueForRank && activeLeagueForRank.divisions && activeLeagueForRank.divisions.LIGHT && activeLeagueForRank.divisions.LIGHT.champion ? activeLeagueForRank.divisions.LIGHT.champion.fighterId : champLight;
    const _champHeavy193 = activeLeagueForRank && activeLeagueForRank.divisions && activeLeagueForRank.divisions.HEAVY && activeLeagueForRank.divisions.HEAVY.champion ? activeLeagueForRank.divisions.HEAVY.champion.fighterId : champHeavy;

    const rows = [];
    const seen = new Set();
    Object.entries(activeAccountsForRank).forEach(([uid, acc]) => {
      if (!acc || acc.status === "DORMANT" || !acc.roster) return;
      if (uid === "ai_sparring_npc" || uid === "AI_ROOKIE" || uid === "NPC") return;
      const isDummyGym = /^rival_/i.test(uid) || /^(호랑이 탑팀|바이퍼 MMA|아이언 케이지)$/.test(String(acc.gymName || ""));
      if (isDummyGym && !showDummyInRankV122) return;
      const ownerNick = String(acc.nickname || acc.gymName || uid).trim();
      const wcs = filterWc === "ALL" ? ["LIGHT", "HEAVY"] : [filterWc];
      wcs.forEach(wc => {
        const list = acc.roster[wc] || [];
        list.forEach(f => {
          if (!f || f.isRetired || f.isAiSparring) return;
          const uniq = `${uid}::${f.id}`;
          if (seen.has(uniq)) return;
          seen.add(uniq);
          if (pvp && typeof pvp.ensureFighterPvpFields === "function") pvp.ensureFighterPvpFields(f);
          const wins = Number(f.wins || 0);
          const losses = Number(f.losses || 0);
          const draws = Number(f.draws || 0);
          const streak = Number(f.winStreak || f.streak || 0);
          const koWins = Number(f.koWins || f.ko || 0);
          const subWins = Number(f.subWins || f.sub || 0);
          const finishes = Number(f.finishes != null ? f.finishes : (koWins + subWins));
          const liveRec = f.bbLiveRecord || {};
          const sparRec = f.bbSparRecord || {};
          const liveW = Number(liveRec.w ?? liveRec.wins ?? wins);
          const liveL = Number(liveRec.l ?? liveRec.losses ?? losses);
          const liveD = Number(liveRec.d ?? liveRec.draws ?? draws);
          const liveF = Number(liveRec.fin ?? liveRec.finishes ?? finishes);
          const sparW = Number(sparRec.w ?? sparRec.wins ?? 0);
          const sparL = Number(sparRec.l ?? sparRec.losses ?? 0);
          const sparD = Number(sparRec.d ?? sparRec.draws ?? 0);
          const sparF = Number(sparRec.fin ?? sparRec.finishes ?? 0);
          const elo = Number(f.elo || (pvp && pvp.PVP_CONFIG ? pvp.PVP_CONFIG.INITIAL_ELO : 1000));
          const isChampion = (wc === "LIGHT" && f.id === _champLight193) || (wc === "HEAVY" && f.id === _champHeavy193);
          const titleCount = Number(f.titleDefenses || f.titles || (isChampion ? 1 : 0));
          const score = (isChampion ? 1000 : 0) + elo + wins * 28 - losses * 12 + streak * 35 + finishes * 25;
          rows.push({
            userId: uid,
            ownerNick,
            gymName: acc.gymName || ownerNick,
            sponsor: acc.sponsor || null,
            fighterId: f.id,
            fighterRef: f,
            name: normalizeFighterNameV122(f.name || "무명"),
            flag: f.flag || "",
            wc,
            wcLabel: wc === "HEAVY" ? "중량급" : "경량급",
            grade: f.effectiveGrade || f.grade || "LOCAL",
            stageTier: f.tier || "ROOKIE",
            hasBlackPot: hasBlackPotV110(f),
            wins, losses, draws, streak, finishes, elo, liveW, liveL, liveD, liveF, sparW, sparL, sparD, sparF,
            isChampion, titleCount,
            suspensionWeeks: Number(f.suspensionWeeks || 0),
            score
          });
        });
      });
    });
    rows.sort((a, b) => (b.score - a.score) || (b.isChampion ? 1 : 0) - (a.isChampion ? 1 : 0) || (b.elo - a.elo) || (b.wins - a.wins));
    return rows.map((r, i) => Object.assign(r, { rank: i + 1 }));
  }

  function fmtKstDateV209(ts, fallback) {
    if (!ts) return fallback || "미상";
    const ms = typeof ts === "number" ? ts : Date.parse(ts);
    if (!Number.isFinite(ms) || ms <= 0) return fallback || "미상";
    const d = new Date(ms + 9 * 3600 * 1000);
    return d.toISOString().slice(0, 10);
  }
  function collectOfficialHistoryForFighterV209(fObj, fighterId, fighterName) {
    const out = [];
    const seen = new Set();
    const fid = String(fighterId || (fObj && fObj.id) || "");
    const fname = String(fighterName || (fObj && fObj.name) || "").trim();
    const rawHist = Array.isArray(fObj && fObj.finishHistory) ? fObj.finishHistory : [];
    for (const h of rawHist) {
      if (!h || h.isAiRookie || h.isAiSparring || h.source === "CASUAL_AI" || h.mode === "casual_sparring" || h.sparType === "casual_ai") continue;
      const srcStr = String(h.source || h.mode || h.matchMode || "").toUpperCase();
      const isSpar = srcStr.includes("SPAR") || srcStr === "BB_SPARRING";
      const dateTxt = h.dateKst || (h.playedAt || h.timestamp || h.createdAt ? fmtKstDateV209(h.playedAt || h.timestamp || h.createdAt, h.weekKey || "미상") : (h.weekKey || "미상"));
      const oppName = String(h.opponentName || h.opponent || h.oppName || "상대 선수").trim();
      const oppGym = String(h.opponentGym || h.oppGym || "").trim();
      const method = String(h.method || "DEC").toUpperCase();
      const round = h.round ? `${h.round}R` : "";
      const key = `${isSpar ? "S" : "L"}::${dateTxt}::${oppName}::${h.isWin ? "W" : "L"}::${method}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ isSpar, dateTxt, oppName, oppGym, isWin: Boolean(h.isWin), method, round, ts: Number(h.playedAt || h.timestamp || 0) || 0 });
    }
    const allOff = (typeof collectOfficialMatchesForRivalryV208 === "function") ? collectOfficialMatchesForRivalryV208() : [];
    for (const m of allOff) {
      if (!m || !m.result || !m.result.winner) continue;
      if (m.isAiSparring || m.isAiRookieMatch || m.mode === "casual_sparring" || m.sparType === "casual_ai") continue;
      const sA = m.sideA || {}, sB = m.sideB || {};
      const fA = sA.fighter || {}, fB = sB.fighter || {};
      const idA = String(fA.id || sA.fighterId || "");
      const idB = String(fB.id || sB.fighterId || "");
      const nA = String(fA.name || sA.fighterName || "").trim();
      const nB = String(fB.name || sB.fighterName || "").trim();
      const isA = (fid && idA === fid) || (!fid && fname && nA === fname);
      const isB = (fid && idB === fid) || (!fid && fname && nB === fname);
      if (!isA && !isB) continue;
      const srcStr = String(m.mode || m.matchMode || m.source || "").toUpperCase();
      const isSpar = srcStr.includes("SPAR") || srcStr === "BB_SPARRING";
      const oppName = isA ? (nB || "상대 선수") : (nA || "상대 선수");
      const oppGym = String(isA ? (sB.gymName || sB.ownerNick || "") : (sA.gymName || sA.ownerNick || "")).trim();
      const isWin = (isA && m.result.winner === "A") || (isB && m.result.winner === "B");
      const method = String(m.result.method || "DEC").toUpperCase();
      const round = m.result.round ? `${m.result.round}R` : "";
      const dateTxt = m.dateKst || (m.playedAt || m.finishedAt || m.timestamp || m.createdAt ? fmtKstDateV209(m.playedAt || m.finishedAt || m.timestamp || m.createdAt, m.weekKey || "미상") : (m.weekKey || "미상"));
      const key = `${isSpar ? "S" : "L"}::${dateTxt}::${oppName}::${isWin ? "W" : "L"}::${method}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ isSpar, dateTxt, oppName, oppGym, isWin, method, round, ts: Number(m.playedAt || m.finishedAt || m.timestamp || 0) || 0 });
    }
    out.sort((a, b) => (b.ts - a.ts) || String(b.dateTxt).localeCompare(String(a.dateTxt)));
    return out;
  }
  function getUnifiedRowBreakdownV209(row) {
    const fObj = (row && (row.fighterRef || row.fighter)) || row || {};
    const base = getFighterOfficialBreakdownV205(fObj);
    const pct = (w, l, d) => { const t = w + l + d; return t > 0 ? Math.round((w / t) * 100) : 0; };
    const lw = Number(row.liveW != null ? row.liveW : base.live.w) || 0;
    const ll = Number(row.liveL != null ? row.liveL : base.live.l) || 0;
    const ld = Number(row.liveD != null ? row.liveD : base.live.d) || 0;
    const lfin = Number(row.liveF != null ? row.liveF : base.live.fin) || 0;
    const lko = Number(base.live.ko) || 0;
    const lsub = Number(base.live.sub) || 0;
    const ldec = Math.max(0, lw - lfin);
    const sw = Number(row.sparW != null ? row.sparW : base.spar.w) || 0;
    const sl = Number(row.sparL != null ? row.sparL : base.spar.l) || 0;
    const sd = Number(row.sparD != null ? row.sparD : base.spar.d) || 0;
    const sfin = Number(row.sparF != null ? row.sparF : base.spar.fin) || 0;
    const sko = Number(base.spar.ko) || 0;
    const ssub = Number(base.spar.sub) || 0;
    const sdec = Math.max(0, sw - sfin);
    const ow = lw + sw, ol = ll + sl, od = ld + sd, ofin = lfin + sfin;
    const elo = Number(row.elo != null ? row.elo : base.elo) || 1000;
    const recentOfficial = collectOfficialHistoryForFighterV209(fObj, row.fighterId || fObj.id, row.name || fObj.name);
    return {
      live: { w: lw, l: ll, d: ld, ko: lko, sub: lsub, dec: ldec, fin: lfin, streak: base.live.streak, eloDelta: base.live.eloDelta, winRate: pct(lw, ll, ld) },
      spar: { w: sw, l: sl, d: sd, ko: sko, sub: ssub, dec: sdec, fin: sfin, streak: base.spar.streak, eloDelta: base.spar.eloDelta, winRate: pct(sw, sl, sd) },
      official: { w: ow, l: ol, d: od, ko: lko + sko, sub: lsub + ssub, dec: ldec + sdec, fin: ofin, streak: base.official.streak, winRate: pct(ow, ol, od) },
      elo,
      recentOfficial
    };
  }
  function renderLeagueTab() {
    const { pvp } = getEngines();
    const unifiedEverything = computeUnifiedPinFighterRankingsV105("ALL");
    const champLightRow = unifiedEverything.find(r => (r.wc || r.weightClass) === "LIGHT" && r.isChampion) || null;
    const champHeavyRow = unifiedEverything.find(r => (r.wc || r.weightClass) === "HEAVY" && r.isChampion) || null;
    const unifiedAll = computeUnifiedPinFighterRankingsV105(unifiedRankFilterV105);
    // v114: 챔피언은 최상단 C 슬롯 전용 표시, 일반 랭킹은 1위~10위(+더 보기 11위+)로 정렬
    const contenders = unifiedAll.filter(r => !r.isChampion).map((r, i) => Object.assign({}, r, { rank: i + 1 }));
    const totalPinFighters = contenders.length;
    const top10Rows = contenders.slice(0, 10);
    const extraRows = contenders.slice(10);
    const hiddenCount = extraRows.length;
    const renderChampSlotV114 = (wcLabel, champRow) => champRow
      ? `<div class="mma-champ-slot-v114 occupied">
          <div class="mma-champ-slot-head"><span class="mma-badge gold">C · ${esc(wcLabel)} BB 챔피언${(typeof window !== "undefined" && window.BNBC_MMA_FLAIR) ? ` · ${window.BNBC_MMA_FLAIR.formatChampionDefenses(champRow.defenses || (champRow.fighterRef && champRow.fighterRef.defenses) || 0, true).replace(/^C\s*·\s*/, "")}` : ""}</span><span class="c-mint" style="font-size:0.78rem;font-weight:800;">ELO ${champRow.elo}</span></div>
          <div class="mma-champ-slot-body">
            ${champRow.fighterRef ? renderFighterAvatarHtmlV111(champRow.fighterRef, { mode: "bust", w: 42, h: 42, className: "mma-avatar-bust sm" }) : ""}
            <div style="min-width:0;flex:1;">
              <div style="font-weight:900;font-size:0.94rem;">${champRow.flag ? esc(champRow.flag) + " " : ""}${esc(champRow.name)} ${renderTierBadgeV110(champRow.grade, { hasBlackPot: champRow.hasBlackPot, sm: true })}</div>
              <div class="c-muted" style="font-size:0.75rem;margin-top:2px;">${esc(champRow.ownerNick)} · <span class="mma-rec-badge live">${champRow.liveW}승 ${champRow.liveL}패${champRow.liveD ? ` ${champRow.liveD}무` : ""} · 피니쉬 ${champRow.liveF}</span></div>
            </div>
          </div>
        </div>`
      : `<div class="mma-champ-slot-v114 vacant">
          <div class="mma-champ-slot-head"><span class="mma-badge gold">C · ${esc(wcLabel)} BB 챔피언</span><span class="mma-badge muted">공석</span></div>
          <div class="mma-champ-vacant-msg">공석 · 짝수 주 타이틀전에서 결정</div>
        </div>`;
    const champSlotsHtmlV114 = unifiedRankFilterV105 === "LIGHT"
      ? `<div class="mma-champ-grid-v114 single">${renderChampSlotV114("경량급", champLightRow)}</div>`
      : (unifiedRankFilterV105 === "HEAVY"
        ? `<div class="mma-champ-grid-v114 single">${renderChampSlotV114("중량급", champHeavyRow)}</div>`
        : `<div class="mma-champ-grid-v114 both">${renderChampSlotV114("경량급", champLightRow)}${renderChampSlotV114("중량급", champHeavyRow)}</div>`);
    const renderDetailAccordionV205 = (detKey, bd, colSpan) => {
      if (!_expandedRankDetailKeysV205.has(detKey)) return "";
      const recFmt = (x) => `${x.w}승 ${x.l}패${x.d ? ` ${x.d}무` : ""} (KO ${x.ko} · SUB ${x.sub} · 판정 ${x.dec})`;
      const histItems = Array.isArray(bd.recentOfficial) ? bd.recentOfficial : [];
      const histHtml = histItems.length
        ? histItems.map(h => {
            const isSpar = Boolean(h.isSpar);
            const srcBadge = `<span class="bnbc-src-badge-v209 ${isSpar ? "spar" : "live"}">${isSpar ? "BB 스파링" : "BB LIVE"}</span>`;
            const datePart = `<span style="color:#94a3b8;">${esc(h.dateTxt || h.weekKey || "미상")}</span>`;
            const oppTxt = h.oppName ? `vs <strong>${esc(h.oppName)}</strong>${h.oppGym ? ` <span style="color:#94a3b8;">(${esc(h.oppGym)})</span>` : ""}` : "";
            const resTxt = `<span class="bnbc-hist-res-v209 ${h.isWin ? "win" : "loss"}">${h.isWin ? "승" : "패"} · ${esc(h.method || "DEC")}${h.round ? ` ${esc(h.round)}` : ""}</span>`;
            return `<div class="bnbc-hist-row-v209">${srcBadge}${datePart}${oppTxt}${resTxt}</div>`;
          }).join("")
        : `<div class="c-muted">최근 공식 경기 기록 없음</div>`;
      return `<tr class="mma-rank-detail-row-v205"><td colspan="${colSpan}">
        <div class="mma-det-grid-v205">
          <div class="mma-det-box-v205"><strong style="color:#fca5a5 !important;">BB LIVE</strong><div>${recFmt(bd.live)}</div><div>피니쉬 ${bd.live.fin} · 승률 ${bd.live.winRate}% · 연승 ${bd.live.streak}</div></div>
          <div class="mma-det-box-v205"><strong style="color:#6ee7b7 !important;">BB 스파링 (PvP)</strong><div>${recFmt(bd.spar)}</div><div>피니쉬 ${bd.spar.fin} · 승률 ${bd.spar.winRate}% · 연승 ${bd.spar.streak}</div></div>
          <div class="mma-det-box-v205"><strong>ELO 기여분</strong><div>기본 1000 · 라이브 ${bd.live.eloDelta >= 0 ? "+" : ""}${bd.live.eloDelta} · 스파링 ${bd.spar.eloDelta >= 0 ? "+" : ""}${bd.spar.eloDelta}</div><div>합산 ELO: <strong class="c-mint">${bd.elo}</strong></div></div>
          <div class="mma-det-box-v205" style="grid-column:1 / -1;"><strong>상세 공식 상대전적 (BB LIVE · BB 스파링)</strong><div style="margin-top:4px;">${histHtml}</div></div>
        </div>
        <div class="mma-det-note-v205">※ 평소 AI 스파링 전적은 공식 승패·피니쉬·ELO·상대전적에서 100% 제외됩니다.</div>
      </td></tr>`;
    };
    const renderRankRowV114 = (r) => {
      const detKey = `p4p::${r.userId || ""}::${r.fighterId || r.name}`;
      const isExp = _expandedRankDetailKeysV205.has(detKey);
      const bd = getUnifiedRowBreakdownV209(r);
      return `<tr class="${r.isChampion ? "is-champ-row" : ""}">
      <td>${r.rank <= 3 ? `<span class="mma-badge ${r.rank === 1 ? "gold" : "mint"}">#${r.rank}</span>` : `<strong>#${r.rank}</strong>`}</td>
      <td>
        <span class="mma-rank-fcell mma-ftip-trg" ${fighterTipAttrsV139(r.fighterRef || { name: r.name, grade: r.grade, elo: r.elo, flag: r.flag }, r.ownerNick, r.wcLabel, r.sponsor)}>${r.fighterRef ? renderFighterAvatarHtmlV111(r.fighterRef, { mode: "bust", w: 30, h: 30, className: "mma-avatar-bust xs" }) : ""}<strong>${r.flag ? esc(r.flag) + " " : ""}${esc(r.name)}</strong></span>${(typeof window !== "undefined" && window.BNBC_MMA_FLAIR) ? (window.BNBC_MMA_FLAIR.ensureStyle(), window.BNBC_MMA_FLAIR.renderTierAndTitlesHtml(r.fighterRef || r, r.elo, Boolean(r.isChampion))) : ""}
        <span class="mma-badge" style="margin-left:4px;">${esc(r.wcLabel)}</span>
        ${renderTierBadgeV110(r.grade, { hasBlackPot: r.hasBlackPot, sm: true })} ${renderStageBadgeV110(r.stageTier)}
        ${r.suspensionWeeks > 0 ? `<span class="mma-badge red" style="margin-left:2px;">결장 ${r.suspensionWeeks}주</span>` : ""}
        <button type="button" class="mma-det-btn-v205" data-act="toggleRankDetailV205" data-dkey="${esc(detKey)}">${isExp ? "접기 ▲" : "세부 ▼"}</button>
      </td>
      <td class="c-muted"><div>${esc(r.ownerNick)}</div><div style="margin-top:2px;">${renderSponsorBadgeV142(r.sponsor, false)}</div></td>
      <td class="num"><span class="mma-rec-badge live">${r.liveW}승 ${r.liveL}패${r.liveD ? ` ${r.liveD}무` : ""} · 피니쉬 ${r.liveF}</span></td>
      <td class="num"><span class="mma-rec-badge spar">${r.sparW}승 ${r.sparL}패${r.sparD ? ` ${r.sparD}무` : ""} · 피니쉬 ${r.sparF}</span></td>
      <td class="num c-mint"><strong>${r.elo}</strong></td>
    </tr>${renderDetailAccordionV205(detKey, bd, 6)}`;
    };
    ensureRankStyleV205();
    const rankAccountsV128 = (() => {
      try {
        const raw = getMergedPinAccountsV128();
        const cloned = {};
        const cloneF = (f) => (!f || typeof f !== "object") ? f : Object.assign({}, f, {
          bbLiveRecord: f.bbLiveRecord ? Object.assign({}, f.bbLiveRecord) : { w: 0, l: 0, d: 0, fin: 0, ko: 0, sub: 0, dec: 0, streak: 0 },
          bbSparRecord: f.bbSparRecord ? Object.assign({}, f.bbSparRecord) : { w: 0, l: 0, d: 0, fin: 0, ko: 0, sub: 0, dec: 0, streak: 0 },
          finishHistory: Array.isArray(f.finishHistory) ? f.finishHistory.slice() : []
        });
        Object.entries(raw || {}).forEach(([k, a]) => {
          if (!a) return;
          cloned[k] = Object.assign({}, a, {
            appliedBbLiveBoutIds: Array.isArray(a.appliedBbLiveBoutIds) ? a.appliedBbLiveBoutIds.slice() : [],
            roster: {
              LIGHT: (a.roster && Array.isArray(a.roster.LIGHT)) ? a.roster.LIGHT.map(cloneF) : [],
              HEAVY: (a.roster && Array.isArray(a.roster.HEAVY)) ? a.roster.HEAVY.map(cloneF) : []
            }
          });
        });
        const nowMs206 = Date.now();
        const sched206 = (typeof getKstScheduleV98 === "function") ? getKstScheduleV98(nowMs206) : null;
        if (sched206 && shouldRunAutoBbLiveTallyV176(nowMs206, sched206)) {
          const br206 = (typeof getOrBuildBbLiveBracketV100 === "function") ? getOrBuildBbLiveBracketV100(sched206) : null;
          if (br206 && Array.isArray(br206.matchups) && br206.matchups.length) {
            const ovLeague206 = JSON.parse(JSON.stringify(store.league || { currentWeek: sched206.weekNumber || 1, divisions: { LIGHT: {}, HEAVY: {} } }));
            const ovMatches206 = [];
            for (const m206 of br206.matchups) {
              const hyd206 = hydrateBbLiveMatchForViewerV100(m206, sched206);
              if (!hyd206 || !hyd206.result) continue;
              ovMatches206.push(Object.assign({ weekKey: hyd206.weekKey || sched206.weekKey }, hyd206));
            }
            if (ovMatches206.length > 0) {
              recomputeBbLiveFromMatchesV203(ovMatches206, sched206.weekKey, ovLeague206, cloned, {});
            }
          }
        }
        return cloned;
      } catch (e206) {
        if (typeof console !== "undefined" && console.warn) console.warn("[BNBC v206] clean accounts fallback:", e206);
        return getMergedPinAccountsV128();
      }
    })();
  // v209: Single Source of Truth — 상단 P4P(unifiedEverything) 오버레이 완료본을 그대로 체급별 필터링 + ELO 정렬
  const _sortByEloV209 = (arr) => arr
    .slice()
    .sort((a, b) => (b.isChampion ? 1 : 0) - (a.isChampion ? 1 : 0) || (b.elo - a.elo) || (b.wins - a.wins) || (b.finishes - a.finishes) || (a.losses - b.losses))
    .map((r, i) => Object.assign({}, r, { rank: i + 1 }));
  const lightRanks = _sortByEloV209(unifiedEverything.filter(r => (r.wc || r.weightClass) === "LIGHT"));
  const heavyRanks = _sortByEloV209(unifiedEverything.filter(r => (r.wc || r.weightClass) === "HEAVY"));
  const gymRanks = pvp.computeGymRankings(rankAccountsV128, store.league).map(g => {
    const srcAcc = Object.values(rankAccountsV128).find(a => a && (a.userId === g.userId || a.memberId === g.userId || a.id === g.userId || a.gymName === g.gymName));
    return Object.assign({}, g, { isPendingJoin: !!(srcAcc && srcAcc.isPendingJoin), sponsor: (srcAcc && srcAcc.sponsor) ? srcAcc.sponsor : null });
  });
    const myGrudges = (store.league.grudges || []).filter(g => g.fromUserId === store.currentUserId && g.status === "ISSUED");
    const incomingGrudges = (store.league.grudges || []).filter(g => g.targetUserId === store.currentUserId && g.status === "DECLARED");

    const unifiedRankCard = `<div class="mma-card mma-unified-rank-v105">
        <div class="mma-banner info mma-pin-notice-v113" style="margin-bottom:10px;">
          <span>🔒 <strong>PIN 로그인 접속 시 모든 보유 파이터가 통합 랭킹에 자동 등록·영구 누적 업데이트됩니다</strong> (평소 스파링 AI 전적 제외)</span>
        </div>
        ${(() => {
          const st = (bridge && typeof bridge.getSyncStatus === "function") ? bridge.getSyncStatus() : { ok: false, realUserCount: 0, fighterCount: 0, errorMsg: "미연결" };
          const realBadgeTxt = st.ok
            ? `Supabase 연동됨 · 타 유저 포함 ${st.realUserCount}개 짐 · 파이터 ${st.fighterCount}명${st.manualCodeCount ? ` · 코드 +${st.manualCodeCount}` : ""}`
            : (st.usingFallbackCache
              ? `임시 백업 캐시 표시 중 · ${st.realUserCount}개 짐 · 파이터 ${st.fighterCount}명`
              : `Supabase 동기화 대기 · ${esc(st.errorMsg || "연결 확인 필요")}`);
          const badgeCls = st.ok ? "mint" : "gold";
          const saveErrBadge = (st.saveOk === false && st.saveErrorMsg)
            ? ` <span class="mma-badge red">⚠️ ${esc(st.saveErrorMsg)}</span>`
            : "";
          return `<div class="mma-row" style="justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap;">
            <div class="mma-row" style="gap:6px;flex-wrap:wrap;align-items:center;"><span class="mma-badge ${badgeCls}">${realBadgeTxt}</span>${saveErrBadge}</div>
            <div class="mma-row" style="gap:6px;flex-wrap:wrap;">
              <button class="mma-btn sm" data-act="copyRosterCode" title="PIN·비밀값 없이 내 선수단 코드만 복사">📋 내 로스터 코드 복사</button>
              <button class="mma-btn sm" data-act="importRosterCode" title="단톡방 BNBC1: 코드 붙여넣기(1개 또는 줄바꿈 여러 개)">📥 타 유저 코드 불러오기</button>
              <button class="mma-btn sm" data-act="copyDiagReport" title="PIN 원문 없이 현재 동기화 진단 정보 복사">🩺 진단 복사</button>
              <button class="mma-btn sm" data-act="retallyBbLiveV193" title="종료된 BB LIVE 경기를 전 선수에게 강제 재집계(0승0패 오염 자동 복구)">⚡ BB LIVE 재집계</button>
              <button class="mma-btn sm primary" data-act="syncRankCloud" ${isSyncingRankV122 ? "disabled" : ""}>${isSyncingRankV122 ? "동기화 중…" : "🔄 동기화 새로고침"}</button>
            </div>
          </div>`;
        })()}
        <div class="mma-card-head">
          <div>
            <h3>PIN 유저 파이터 통합 랭킹 (Top 10 + 더 보기)</h3>
            <div class="c-muted" style="font-size:0.74rem; margin-top:2px;">전체 PIN 유저 보유 선수 ${totalPinFighters}명 대상 · 챔피언·ELO·승패·연승·피니쉬 종합 산정 (실제 PIN 유저 전용 · 전원 동일 화면)</div>
          </div>
          <div class="mma-rank-filters-v105">
            <button class="mma-btn sm ${unifiedRankFilterV105 === "ALL" ? "primary" : ""}" data-act="rankFilter" data-wc="ALL">전체</button>
            <button class="mma-btn sm ${unifiedRankFilterV105 === "LIGHT" ? "primary" : ""}" data-act="rankFilter" data-wc="LIGHT">경량급</button>
            <button class="mma-btn sm ${unifiedRankFilterV105 === "HEAVY" ? "primary" : ""}" data-act="rankFilter" data-wc="HEAVY">중량급</button>
          </div>
        </div>
        ${champSlotsHtmlV114}
        <div style="overflow-x:auto;">
          <table class="mma-table">
            <thead>
              <tr>
                <th>순위</th>
                <th>파이터 (국적 · 체급 · 등급)</th>
                <th>소속 관장 (PIN)</th>
                <th class="num">BB LIVE 전적</th>
                <th class="num">BB 스파링 전적</th>
                <th class="num">레이팅</th>
              </tr>
            </thead>
            <tbody>
              ${top10Rows.length ? top10Rows.map(renderRankRowV114).join("") : `<tr><td colspan="6" class="c-muted" style="text-align:center;">표시할 일반 랭킹(1~10위) 선수가 없습니다.</td></tr>`}
            </tbody>
          </table>
        </div>
        ${hiddenCount > 0 ? `<div class="mma-rank-expand-v105"><button class="mma-btn sm ${unifiedRankExpandedV105 ? "" : "gold"}" data-act="toggleRankExpand">${unifiedRankExpandedV105 ? "11위 이하 접기" : `더 보기 (11위~${totalPinFighters}위 · +${hiddenCount}명)`}</button></div>` : ""}
        ${(hiddenCount > 0 && unifiedRankExpandedV105) ? `<div class="mma-rank-extra-wrap-v114" style="margin-top:10px;border-top:1px dashed var(--mma-border);padding-top:10px;overflow-x:auto;">
          <div class="c-muted" style="font-size:0.74rem;font-weight:700;margin-bottom:6px;">11위 이하 전체 선수 (${extraRows.length}명)</div>
          <table class="mma-table">
            <thead>
              <tr>
                <th>순위</th>
                <th>파이터 (국적 · 체급 · 등급)</th>
                <th>소속 관장 (PIN)</th>
                <th class="num">BB LIVE 전적</th>
                <th class="num">BB 스파링 전적</th>
                <th class="num">레이팅</th>
              </tr>
            </thead>
            <tbody>${extraRows.map(renderRankRowV114).join("")}</tbody>
          </table>
        </div>` : ""}
      </div>`;

    const rankTable = (title, rows) => `<div class="mma-card mma-elo-card-v205"><div class="mma-card-head"><h3>${title}</h3><span class="c-muted" style="font-size:0.72rem;">공식 BB LIVE + BB 스파링(PvP)만 집계 · 평소 AI 제외</span></div><div style="overflow-x:auto;"><table class="mma-table mma-elo-table-v205"><thead><tr><th style="width:46px;">순위</th><th>파이터 · 체육관</th><th class="num">종합 공식</th><th class="num">BB LIVE</th><th class="num">BB 스파링</th><th class="num" style="width:68px;">ELO</th></tr></thead><tbody>${rows.length ? rows.map(r => {
      const fObj = r.fighter || r.fighterRef || r;
      const bd = getUnifiedRowBreakdownV209(r);
      const detKey = `elo::${title.includes("중량급") ? "H" : "L"}::${r.userId || ""}::${r.fighterId || r.name}`;
      const isExp = _expandedRankDetailKeysV205.has(detKey);
      const _myF = findMyFighter(store.uiWeekly.selectedFighterId) || getMyFighters()[0];
      const h2hBtn = (_myF && _h2hNormKeyV157(_myF.name) !== _h2hNormKeyV157(r.name)) ? ` <button type="button" class="mma-h2h-btn-v165" data-act="openH2hV157" data-a="${esc(normalizeFighterNameV122(_myF.name))}" data-b="${esc(normalizeFighterNameV122(r.name))}" title="상대전적·상세결과 보기">H2H</button>` : "";
      return `<tr>
        <td style="white-space:nowrap;">${r.isChampion ? `<span class="mma-badge gold">C</span>` : r.rank}</td>
        <td><div style="display:flex;align-items:center;flex-wrap:wrap;gap:4px;"><span class="mma-ftip-trg" ${fighterTipAttrsV139(fObj, r.gymName, title.includes("중량급") ? "중량급" : "경량급", (Object.values(rankAccountsV128).find(a => a && (a.userId === r.userId || a.memberId === r.userId || a.gymName === r.gymName)) || {}).sponsor || null)}><strong>${esc(r.name)}</strong></span>${(typeof window !== "undefined" && window.BNBC_MMA_FLAIR) ? (window.BNBC_MMA_FLAIR.ensureStyle(), window.BNBC_MMA_FLAIR.renderTierAndTitlesHtml(fObj, bd.elo, Boolean(r.isChampion))) : ""}${r.suspensionWeeks > 0 ? `<span class="mma-badge red">결장 ${r.suspensionWeeks}주</span>` : ""}${h2hBtn}<button type="button" class="mma-det-btn-v205" data-act="toggleRankDetailV205" data-dkey="${esc(detKey)}">${isExp ? "접기 ▲" : "세부 ▼"}</button></div><div class="c-muted" style="font-size:0.72rem;margin-top:2px;">${esc(r.gymName)}</div></td>
        <td class="num" style="white-space:nowrap;"><strong>${bd.official.w}승 ${bd.official.l}패</strong><div class="mma-rec-sub-v205">승률 ${bd.official.winRate}% · 피니쉬 ${bd.official.fin}</div></td>
        <td class="num"><span class="mma-rec-badge live">${bd.live.w}승 ${bd.live.l}패 · 피니쉬 ${bd.live.fin}</span><div class="mma-rec-sub-v205">KO ${bd.live.ko} · SUB ${bd.live.sub} · 판정 ${bd.live.dec}</div></td>
        <td class="num"><span class="mma-rec-badge spar">${bd.spar.w}승 ${bd.spar.l}패 · 피니쉬 ${bd.spar.fin}</span><div class="mma-rec-sub-v205">KO ${bd.spar.ko} · SUB ${bd.spar.sub} · 판정 ${bd.spar.dec}</div></td>
        <td class="num c-mint" style="white-space:nowrap;"><strong>${bd.elo}</strong></td>
      </tr>${renderDetailAccordionV205(detKey, bd, 6)}`;
    }).join("") : `<tr><td colspan="6" class="c-muted" style="text-align:center;">등록된 PIN 유저 선수가 없습니다.</td></tr>`}</tbody></table></div></div>`;

    return `
      ${unifiedRankCard}
      <div class="mma-card">
        <div class="mma-card-head"><h3>도장 복수전 (수락 시 파이트머니 1.5배 + 승자 뽑기권 +1장)</h3></div>
        ${myGrudges.length ? myGrudges.map(g => `<div class="mma-move-item"><div><strong>${esc((store.accounts[g.targetUserId] || {}).gymName || g.targetUserId)}</strong> 대상 복수권 보유 (유효 ${g.expiresWeek}주차까지)</div><div class="mma-row"><button class="mma-btn primary sm" data-act="declareGrudge" data-gid="${g.id}" data-wc="LIGHT">경량급 복수전 선포</button><button class="mma-btn gold sm" data-act="declareGrudge" data-gid="${g.id}" data-wc="HEAVY">중량급 복수전 선포</button></div></div>`).join("") : `<div class="c-muted">보유 중인 복수권이 없습니다.</div>`}
        ${incomingGrudges.map(g => `<div class="mma-banner warn" style="margin-top:8px;"><span>${esc((store.accounts[g.fromUserId] || {}).gymName)}에서 [${g.weightClass === "LIGHT" ? "경량급" : "중량급"}] 도장 복수전을 선포했습니다!</span><div class="mma-row"><button class="mma-btn primary sm" data-act="respGrudge" data-gid="${g.id}" data-acc="1">수락 (1.5배)</button><button class="mma-btn danger sm" data-act="respGrudge" data-gid="${g.id}" data-acc="0">거절</button></div></div>`).join("")}
      </div>
      <div class="mma-elo-grid-v205">${rankTable("경량급 ELO 랭킹 & 챔피언", lightRanks)}${rankTable("중량급 ELO 랭킹 & 챔피언", heavyRanks)}</div>
      <div class="mma-card"><div class="mma-card-head"><h3>체육관 종합 랭킹 (6인 ELO 합계 + 벨트당 +150점)</h3></div><table class="mma-table"><thead><tr><th>순위</th><th>체육관</th><th>스폰서</th><th class="num">보유 선수</th><th class="num">벨트</th><th class="num">종합 점수</th></tr></thead><tbody>${gymRanks.map(g => `<tr><td>${g.rank}</td><td><strong>${esc(g.gymName)}</strong>${g.isPendingJoin ? ` <span class="badge" style="font-size:10px;padding:1px 6px;margin-left:6px;background:rgba(148,163,184,0.18);color:#cbd5e1;border:1px solid rgba(148,163,184,0.35);">접속 대기 중</span>` : ""}</td><td>${renderSponsorBadgeV142(g.sponsor, false)}</td><td class="num">${g.rosterCount}명</td><td class="num">${g.belts}개</td><td class="num c-gold"><strong>${g.totalScore}</strong></td></tr>`).join("")}</tbody></table></div>
      ${(() => {
        const curWkV149 = getKstScheduleV98().weekKey;
        const fmtAgoV149 = (ts) => {
          const ms = typeof ts === "number" ? ts : (ts ? Date.parse(ts) : 0);
          if (!Number.isFinite(ms) || ms <= 0) return "미연동";
          const min = Math.max(0, Math.floor((Date.now() - ms) / 60000));
          if (min < 1) return "방금";
          if (min < 60) return `${min}분 전`;
          const hr = Math.floor(min / 60);
          return hr < 48 ? `${hr}시간 전` : `${Math.floor(hr / 24)}일 전`;
        };
        const normV150 = s => { const t = String(s || "").replace(/\s+/g, " ").trim().toLowerCase(); return typeof t.normalize === "function" ? t.normalize("NFC") : t; };
        const curUidV150 = normV150(store && store.currentUserId);
        const localRegV150 = (() => { try { return loadBbLiveRegV100(curWkV149); } catch (e) { return null; } })();
        const svStV150 = bridge && typeof bridge.getLastSaveStatus === "function" ? bridge.getLastSaveStatus() : null;
        const unsavedV150 = Boolean(svStV150 && (svStV150.ok === false || svStV150.pending));
        const resyncBadgeV150 = renderResyncStatusBadgeV150();
        const rowsV149 = Object.entries(rankAccountsV128 || {}).map(([uid, acc]) => {
          if (!acc || typeof acc !== "object") return null;
          const nick = String(acc.nickname || acc.gymName || uid);
          const isMe = Boolean(curUidV150 && (normV150(uid) === curUidV150 || normV150(acc.userId) === curUidV150 || normV150(acc.memberId) === curUidV150 || normV150(acc.nickname) === curUidV150));
          const fCnt = ((acc.roster && Array.isArray(acc.roster.LIGHT)) ? acc.roster.LIGHT.filter(x => x && !x.isRetired).length : 0)
            + ((acc.roster && Array.isArray(acc.roster.HEAVY)) ? acc.roster.HEAVY.filter(x => x && !x.isRetired).length : 0);
          const updatedTs = acc.updatedAt || acc.lastSavedAt || (acc.bbLiveReg && acc.bbLiveReg.updatedAtMs) || 0;
          const remoteReg = (acc.bbLiveReg && acc.bbLiveReg.weekKey === curWkV149) ? acc.bbLiveReg : null;
          const effReg = isMe
            ? { LIGHT: (localRegV150 && localRegV150.LIGHT) || (remoteReg && remoteReg.LIGHT) || null, HEAVY: (localRegV150 && localRegV150.HEAVY) || (remoteReg && remoteReg.HEAVY) || null }
            : remoteReg;
          const lOk = Boolean(effReg && effReg.LIGHT && effReg.LIGHT.fighterId);
          const hOk = Boolean(effReg && effReg.HEAVY && effReg.HEAVY.fighterId);
          const regTxt = (lOk || hOk) ? `경량 ${lOk ? "O" : "X"} · 중량 ${hOk ? "O" : "X"}` : "미신청";
          const statusTxt = acc.isPendingJoin ? "접속 대기" : fmtAgoV149(updatedTs);
          return { nick, fCnt, regTxt, statusTxt, isPending: Boolean(acc.isPendingJoin) };
        }).filter(Boolean).sort((a, b) => a.nick.localeCompare(b.nick, "ko"));
        return `<div class="mma-card" style="padding:10px 12px;">
          <div class="mma-card-head" style="margin-bottom:6px;gap:8px;flex-wrap:wrap;">
            <h3 style="font-size:0.9rem;">전 PIN 유저 실시간 연동 현황 (${rowsV149.length}명)</h3>
            <span class="mma-row" style="gap:6px;flex-wrap:wrap;">
              ${resyncBadgeV150}
              <span class="c-muted" style="font-size:0.72rem;">읽기 전용 · ${esc(curWkV149)}</span>
              ${renderResyncBtnHtmlV150(true)}
            </span>
          </div>
          ${unsavedV150 ? `<div class="mma-resync-bar-v150 warn" style="margin-bottom:6px;"><span style="font-size:0.74rem;">⚠ 저장 안 됨(재연동 필요): ${esc(svStV150.msg || "서버 동기화 대기 중")}</span>${renderResyncBtnHtmlV150(true)}</div>` : ""}
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:6px;">
            ${rowsV149.length ? rowsV149.map(r => `<div style="border:1px solid var(--mma-border);border-radius:8px;padding:6px 8px;background:rgba(15,23,42,0.45);font-size:0.74rem;display:flex;flex-direction:column;gap:2px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;"><strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(r.nick)}</strong><span class="c-muted" style="white-space:nowrap;font-size:0.68rem;">${esc(r.statusTxt)}</span></div>
              <div class="c-muted" style="display:flex;justify-content:space-between;gap:4px;"><span>파이터 ${r.fCnt}명</span><span style="color:${r.regTxt === "미신청" ? "#94a3b8" : "#6ee7b7"};font-weight:700;">${esc(r.regTxt)}</span></div>
            </div>`).join("") : `<div class="c-muted" style="font-size:0.76rem;">표시할 PIN 유저 정보가 없습니다.</div>`}
          </div>
        </div>`;
      })()}
      ${(() => {
        const list = (bridge && typeof bridge.scanAllAccountsAnomalies === "function")
          ? bridge.scanAllAccountsAnomalies((store && store.accounts) || {})
          : [];
        const sevColor = s => s === "HIGH" ? "red" : (s === "WARN" ? "warn" : "light");
        const summary = list.length === 0
          ? `<span class="c-mint">● 이상 징후 0건 (전 PIN 유저 정상)</span>`
          : `<span class="c-gold">⚠ 감지 ${list.length}건 (HIGH ${list.filter(x => x.severity === "HIGH").length} / WARN ${list.filter(x => x.severity === "WARN").length} / INFO ${list.filter(x => x.severity === "INFO").length})</span>`;
        const rows = list.length
          ? list.slice(0, 50).map(ev => `<tr><td><strong>${esc(ev.nickname || ev.memberId)}</strong></td><td><span class="mma-badge ${sevColor(ev.severity)}">${esc(ev.severity)}</span></td><td style="font-size:0.75rem;">${esc(ev.ruleCode)}</td><td style="font-size:0.78rem;">${esc(ev.detail)}</td><td class="c-muted" style="font-size:0.72rem;white-space:nowrap;">${esc(String(ev.createdAt || "").slice(5, 16).replace("T", " "))}</td></tr>`).join("")
          : `<tr><td colspan="5" class="c-muted" style="text-align:center;">감지된 어뷰징·이상 징후가 없습니다. (자동 삭제/차단 없음 · 감사 로그 전용)</td></tr>`;
        return `
        <details class="mma-card" style="margin-top:12px;">
          <summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px;font-weight:700;list-style:none;">
            <span>🛡️ 이상 감지 모니터 (전체 PIN 유저 감시)</span>
            <span style="display:flex;align-items:center;gap:8px;font-size:0.8rem;">${summary}</span>
          </summary>
          <div style="margin-top:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
              <span class="c-muted" style="font-size:0.74rem;">재화/티켓 급증 · 스탯/나이/티어 변조 · 무료 한도/천장 조작 · ELO/전적 급변 · BNBC1: 위변조 감지 (자동 삭제/차단 없음)</span>
              <button type="button" class="mma-btn sm" data-act="copyAuditLogs">📋 감사 로그 복사</button>
            </div>
            <div style="overflow-x:auto;">
              <table class="mma-table"><thead><tr><th>멤버</th><th>등급</th><th>유형</th><th>상세</th><th>시각</th></tr></thead><tbody>${rows}</tbody></table>
            </div>
          </div>
        </details>`;
      })()}`;
  }

  function formatManwonV140(val) {
    const n = Number(val || 0);
    if (n >= 10000) {
      const eok = Math.floor(n / 10000);
      const rem = n % 10000;
      return rem > 0 ? `${eok}억 ${rem.toLocaleString()}만 원` : `${eok}억 원`;
    }
    return `${n.toLocaleString()}만 원`;
  }
  function renderFinanceTab() {
    const { pvp, moves } = getEngines();
    const me = getMe();
    const moveCosts = (pvp && pvp.GYM_MOVE_COSTS_V140) || { 1: 0, 2: 600, 3: 6000, 4: 15000, 5: 40000 };
    const myFighters = getMyFighters();
    const allRooms = (pvp && pvp.GYM_ROOMS_V140) || [];
    const curTier = Math.max(1, Number(me.gymTier || 1));
    const unlockedRooms = allRooms.filter(r => r.minTier <= curTier);
    const getMoveLabelV140 = (mid) => {
      if (!mid) return "기본 콤비네이션";
      const found = Array.isArray(moves) ? moves.find(m => m && (m.id === mid || m.code === mid)) : null;
      return found ? (found.name || found.koName || mid) : mid;
    };
    const roomsHtml = curTier === 1
      ? `<div class="c-muted" style="padding:12px;border:1px dashed var(--mma-border);border-radius:10px;">
           지하 단칸방에는 단련실·기술 연마 시설이 없습니다. <strong>동네 체육관(600만 원)</strong> 이상으로 확장 이전하면 등급별 단련실과 습득 기술 연마 기능을 이용할 수 있습니다.
         </div>`
      : `<div class="mma-grid-3">${unlockedRooms.map(r => {
          const used = (pvp && typeof pvp.getGymRoomUsageV140 === "function") ? pvp.getGymRoomUsageV140(me, r.id, me.weekKey) : 0;
          const rem = Math.max(0, r.weeklyLimit - used);
          const selF = myFighters.find(f => f && f.id === gymRoomSelectedFighterV142[r.id]) || myFighters[0] || null;
          if (selF) gymRoomSelectedFighterV142[r.id] = selF.id;
          const fOpts = myFighters.map(f => `<option value="${esc(f.id)}" ${selF && f.id === selF.id ? "selected" : ""}>${esc(f.name)} (${f.weightClass === "HEAVY" ? "중" : "경"})</option>`).join("");
          const isPolish = r.type === "POLISH";
          const moveIds = (isPolish && selF)
            ? ((pvp && typeof pvp.getFighterOwnedMovesV142 === "function")
              ? pvp.getFighterOwnedMovesV142(selF)
              : Array.from(new Set([...(selF.signatureMove ? [selF.signatureMove] : []), ...(Array.isArray(selF.moves) ? selF.moves : [])])).filter(mid => mid && mid !== "BASIC_COMBO"))
            : [];
          const hasOwnedMoves = moveIds.length > 0;
          const mOpts = hasOwnedMoves
            ? moveIds.map(mid => {
                const mm = (selF && selF.moveMastery && selF.moveMastery[mid]) || { level: 1, exp: 0 };
                return `<option value="${esc(mid)}">${esc(getMoveLabelV140(mid))} (Lv.${mm.level} · ${mm.exp}/100)</option>`;
              }).join("")
            : `<option value="">보유한 기술이 없습니다</option>`;
          const typeBadge = isPolish ? `<span class="mma-badge gold">기술 연마</span>` : (r.type === "RECOVERY" ? `<span class="mma-badge mint">회복</span>` : `<span class="mma-badge light">능력치</span>`);
          const btnDisabled = rem <= 0 || me.cash < r.cost || (isPolish && !hasOwnedMoves);
          return `<div class="mma-fcard" data-room-card="${esc(r.id)}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
              <strong>${esc(r.name)}</strong>
              ${typeBadge}
            </div>
            <div class="c-muted" style="font-size:0.74rem;">T${r.minTier} 전용 · ${esc(r.desc)}</div>
            <div class="c-muted" style="font-size:0.72rem;">비용 <strong>${r.cost.toLocaleString()}만</strong> · 주간 잔여 <strong class="${rem > 0 ? "c-mint" : "c-red"}">${rem}/${r.weeklyLimit}회</strong></div>
            ${myFighters.length ? `
              <select class="mma-spar-sel" data-room-fighter="${esc(r.id)}" style="margin-top:4px;">${fOpts}</select>
              ${isPolish ? `<select class="mma-spar-sel" data-room-move="${esc(r.id)}" style="margin-top:4px;" ${hasOwnedMoves ? "" : "disabled"}>${mOpts}</select>` : ""}
              ${isPolish && !hasOwnedMoves ? `<div class="c-muted" style="font-size:0.72rem;margin-top:4px;color:#fca5a5;">보유한 기술이 없습니다.</div>` : ""}
              <button type="button" class="mma-btn sm ${isPolish ? "gold" : "primary"}" style="margin-top:6px;" data-act="useGymRoom" data-rid="${esc(r.id)}" ${btnDisabled ? "disabled" : ""}>${isPolish ? "기술 갈고닦기" : "단련 실행"} (-${r.cost}만)</button>
            ` : `<div class="c-muted" style="font-size:0.72rem;margin-top:4px;">보유 선수가 없습니다.</div>`}
          </div>`;
        }).join("")}</div>`;

    return `
      <div class="mma-card">
        <div class="mma-card-head"><h3>체육관 시설 등급 (T1~T5 · 하위 시설 무료 다운그레이드로 파산 방어)</h3></div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:10px;">${pvp.GYMS.map(g => {
          const cur = g.tier === curTier, up = g.tier > curTier;
          const cnt = allRooms.filter(r => r.minTier === g.tier).length;
          return `<div class="mma-fcard ${cur ? "selected" : ""}"><strong>${g.tier}단계 · ${g.name}</strong><div class="c-muted">고정비 ${g.fixedWeekly.toLocaleString()}만 / 1인 ${g.perFighter}만 / 재활 ${g.rehabPerInjured}만</div><div class="c-muted">훈련 <strong class="c-mint">+${Math.round(g.trainBonus * 100)}%</strong> · 한도 ${g.debtLimit.toLocaleString()}만 · 고유실 ${cnt}개</div><button class="mma-btn sm ${cur ? "" : up ? "primary" : "gold"}" data-act="gymTier" data-tier="${g.tier}" ${cur ? "disabled" : ""}>${cur ? "현재 사용 중" : up ? `확장 이전 (-${formatManwonV140(moveCosts[g.tier])})` : "무료 다운그레이드"}</button></div>`;
        }).join("")}</div>
      </div>
      <div class="mma-card">
        <div class="mma-card-head">
          <h3>등급별 단련실 & 습득 기술 연마 (현재: T${curTier} · ${esc((pvp.GYMS[curTier - 1] || {}).name || "")})</h3>
          <span class="mma-badge mint">활성 시설 ${unlockedRooms.length}개</span>
        </div>
        ${roomsHtml}
      </div>
      <div class="mma-grid-2">
        <div class="mma-card"><div class="mma-card-head"><h3>관장 부업 (이번 주 급전 확보)</h3></div><div class="mma-row"><button class="mma-btn sm ${me.sideJob === "NONE" ? "primary" : ""}" data-act="sideJob" data-job="NONE">부업 안 함</button><button class="mma-btn sm ${me.sideJob === "SEMINAR" ? "gold" : ""}" data-act="sideJob" data-job="SEMINAR">일일 세미나 (+150만 / 효율-30%)</button><button class="mma-btn sm ${me.sideJob === "COACHING" ? "gold" : ""}" data-act="sideJob" data-job="COACHING">원정 코칭 (+300만 / 효율-40%)</button></div></div>
        <div class="mma-card">
          ${(() => {
            const hasChamp = pvp && typeof pvp.accountHasChampionBeltV143 === "function"
              ? pvp.accountHasChampionBeltV143(me, store.league, store.currentUserId)
              : false;
            if (pvp && typeof pvp.enforceGlobalSponsorEligibilityV143 === "function") {
              pvp.enforceGlobalSponsorEligibilityV143(me, store.league, store.currentUserId, "챔피언 벨트 미보유");
            }
            const curGymTier = Math.max(1, Math.min(5, Math.round(Number(me.gymTier) || 1)));
            const spList = (pvp && typeof pvp.getAvailableSponsorsForTierV147 === "function")
              ? pvp.getAvailableSponsorsForTierV147(curGymTier)
              : ((pvp && Array.isArray(pvp.SPONSORS_V143)) ? pvp.SPONSORS_V143 : []);
            const spCards = spList.map(sp => {
              const cur = me.sponsor && (me.sponsor.id === sp.id || me.sponsor.name === sp.name);
              const locked = Boolean(sp.requireChamp && !hasChamp);
              const badgeCls = (sp.riskLevel === "HIGH" || sp.riskLevel === "HIGH_MID") ? "red" : ((sp.riskLevel === "MED_HIGH" || sp.riskLevel === "MEDIUM") ? "gold" : "mint");
              return `<div class="mma-fcard ${cur ? "selected" : ""}" style="padding:8px 10px;gap:4px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;flex-wrap:wrap;">
                  <strong>${esc(sp.name)}</strong>
                  <span class="mma-badge ${badgeCls}">${esc(sp.riskBadge)}</span>
                </div>
                <div style="font-size:0.78rem;font-weight:800;color:#fde047;">주 ${sp.baseWeekly.toLocaleString()}만 원</div>
                <div class="c-muted" style="font-size:0.71rem;line-height:1.35;">${esc(sp.riskSummary)}</div>
                <button type="button" class="mma-btn sm ${cur ? "" : (sp.riskLevel === "HIGH" ? "gold" : "primary")}" style="margin-top:4px;" data-act="sponsor" data-name="${esc(sp.name)}" data-val="${sp.baseWeekly}" ${cur || locked ? "disabled" : ""}>${cur ? "계약 중" : (locked ? "챔피언 보유 시 해금" : `${sp.shortName} 계약 (${sp.baseWeekly}만)`)}</button>
              </div>`;
            }).join("");
            const recentLogs = Array.isArray(me.sponsorLogs) ? me.sponsorLogs.slice(0, 3) : [];
            const logsHtml = recentLogs.length
              ? `<div style="margin-top:8px;padding-top:6px;border-top:1px dashed var(--mma-border);font-size:0.72rem;">${recentLogs.map(l => `<div class="${l.kind === "PENALTY" || l.kind === "DEMOTE" ? "c-red" : "c-muted"}">• ${esc(l.msg)}</div>`).join("")}</div>`
              : "";
            return `<div class="mma-card-head"><h3>스폰서 계약 (T${curGymTier} 등급별 맞춤)</h3><span class="mma-badge ${hasChamp ? "gold" : ""}">${hasChamp ? "챔피언 보유 · 글로벌 해금" : "챔피언 미보유"}</span></div>
              <div class="c-muted" style="margin-bottom:8px;">현재: ${renderSponsorBadgeV142(me.sponsor, false)}</div>
              <div style="display:grid;grid-template-columns:1fr;gap:6px;">${spCards}</div>
              ${logsHtml}`;
          })()}
        </div>
      </div>
      <div class="mma-card"><div class="mma-card-head"><h3>최근 주간 정산 장부</h3></div><table class="mma-table"><thead><tr><th>주차</th><th class="num">수입</th><th class="num">지출</th><th class="num">순손익</th><th class="num">잔고</th><th>상태</th></tr></thead><tbody>${(me.ledger || []).length ? me.ledger.map(l => `<tr><td>${esc(l.weekKey)}</td><td class="num c-mint">+${l.income}</td><td class="num c-red">-${l.expense}</td><td class="num ${l.net >= 0 ? "c-mint" : "c-red"}">${l.net >= 0 ? "+" : ""}${l.net}</td><td class="num"><strong>${l.balance}만</strong></td><td>${l.bankruptcyState}</td></tr>`).join("") : `<tr><td colspan="6" class="c-muted" style="text-align:center;">아직 정산 기록이 없습니다.</td></tr>`}</tbody></table></div>`;
  }

  function renderHofTab() {
    const { gacha } = getEngines();
    const me = getMe();
    const hof = me.hallOfFame || [];
    const hist = me.retiredHistory || [];

    const hofCards = hof.length
      ? `<div class="mma-grid-3">${hof.map(hf => {
          const st = gacha.getHofClaimStatus(hf);
          const gm = gacha.GRADES[hf.grade] || gacha.GRADES.LOCAL;
          return `
            <div class="mma-fcard hof ${`${getTierCardClsV110(hf)} mma-tier-frame`}">
              <div class="mma-scout-hero">${renderFighterAvatarHtmlV111(hf, { mode: "full", w: 72, h: 86 })}</div>
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong>${esc(hf.flag || "")} ${esc(hf.name)}</strong>
                <span class="mma-badge gold">HOF 헌액</span>
              </div>
              <div class="mma-row">
                <span class="mma-badge country">${esc(hf.nationality || "")}</span>
                ${renderTierBadgeV110(hf.effectiveGrade || hf.grade, { hasBlackPot: hasBlackPotV110(hf), sm: true })}
                <span class="mma-badge">${hf.ageAtRetire || 45}세 은퇴</span>
              </div>
              <div class="c-muted" style="font-size:0.78rem;">통산 전적: <strong class="c-mint">${hf.wins || 0}승 ${hf.losses || 0}패</strong> · 누적 수령 ${hf.hofClaimCount || 0}회</div>
              <div style="margin-top:auto;">
                <div class="c-muted" style="font-size:0.74rem; margin-bottom:5px;">주기 보상: 7일마다 뽑기권 +${gacha.CONFIG.HOF_WEEKLY_TICKETS}장 (${esc(st.remainingLabel)})</div>
                <button class="mma-btn gold sm" style="width:100%;" data-act="claimHof" data-hid="${hf.id}" ${st.canClaim ? "" : "disabled"}>
                  ${st.canClaim ? `뽑기권 +${gacha.CONFIG.HOF_WEEKLY_TICKETS}장 수령하기` : `쿨다운 중 (${st.remainingLabel})`}
                </button>
              </div>
            </div>`;
        }).join("")}</div>`
      : `<div class="c-muted">아직 명예의 전당에 헌액된 선수가 없습니다. 로스터 카드에서 <strong>은퇴식→HOF</strong> 버튼을 누르면 영구 전시되며 7일마다 뽑기권 +5장을 수령할 수 있습니다.</div>`;

    const histRows = hist.length
      ? hist.map(r => `<tr><td>${esc(r.flag || "")} <strong>${esc(r.name)}</strong></td><td>${r.retireType === "CEREMONY" ? `<span class="mma-badge gold">은퇴식 (HOF)</span>` : `<span class="mma-badge light">조기 은퇴 (1% 전승)</span>`}</td><td>${r.ageAtRetire || "-"}세</td><td>${r.wins || 0}승 ${r.losses || 0}패</td><td class="c-muted">${r.targetFighterName ? `${esc(r.targetFighterName)}에게 1% 전승` : "영구 헌액"}</td></tr>`).join("")
      : `<tr><td colspan="5" class="c-muted" style="text-align:center;">은퇴 기록이 없습니다.</td></tr>`;

    return `
      <div class="mma-card">
        <div class="mma-card-head">
          <h2>명예의 전당 (HOF · ${hof.length} / ${gacha.CONFIG.HOF_MAX_SLOTS}명)</h2>
          <span class="mma-badge gold">7일마다 선수당 뽑기권 +5장 (중복 수령 방지)</span>
        </div>
        <div class="mma-banner info" style="margin-bottom:12px;">
          <span><strong>경제 밸런스 요약:</strong> 주간 한도 20회 · 승부예측 1위 +10 / 2위 +5 · 주간 퀴즈 1위 +5 · HOF 은퇴 선수당 +5/주 · 레전드 <strong>0.001%</strong> / 블랙 <strong>0.2%</strong> · <strong>200회 천장(메인1+언더2)</strong> · <strong>10회 언더카드 보장</strong></span>
        </div>
        ${(() => {
          const lst = (gacha && typeof gacha.getLegendClaimStatus === "function")
            ? gacha.getLegendClaimStatus(me)
            : { req: 5, availableBlack: 0, progress: 0, availableClaims: 0, canClaim: false, blackHofCount: 0, spent: 0 };
          const pct = Math.min(100, Math.round((lst.progress / (lst.req || 5)) * 100));
          return `
          <div class="mma-legend-hof-box">
            <div class="mma-legend-hof-head">
              <div>
                <div class="mma-legend-hof-title">${renderTierBadgeV110("LEGEND", { sm: true })} 레전드 영입 진행도: 블랙 <strong>${lst.availableBlack} / ${lst.req}명</strong></div>
                <div class="c-muted" style="font-size:0.74rem; margin-top:3px;">누적 블랙 헌액 ${lst.blackHofCount}명 · 사용 완료 ${lst.spent}명 · 수령 가능 <strong>${lst.availableClaims}회</strong> (로스터 만원 시 대기함 자동 보관)</div>
              </div>
              <div class="mma-row" style="gap:6px;">
                <button class="mma-btn mma-legend-claim-btn sm" data-act="claimLegendHof" data-wc="LIGHT" ${lst.canClaim ? "" : "disabled"}>🏆 레전드 영입 (경량급)</button>
                <button class="mma-btn mma-legend-claim-btn sm" data-act="claimLegendHof" data-wc="HEAVY" ${lst.canClaim ? "" : "disabled"}>🏆 레전드 영입 (중량급)</button>
              </div>
            </div>
            <div class="mma-legend-progress-track">
              <div class="mma-legend-progress-fill" style="width:${pct}%;"></div>
            </div>
          </div>`;
        })()}
        ${hofCards}
      </div>
      <div class="mma-card">
        <div class="mma-card-head"><h3>내 체육관 은퇴 & 능력치 1% 전승 기록</h3></div>
        <table class="mma-table"><thead><tr><th>선수</th><th>구분</th><th>은퇴 나이</th><th>전적</th><th>비고</th></tr></thead><tbody>${histRows}</tbody></table>
      </div>
      ${(() => {
        const allPinAccs = (typeof getMergedPinAccountsV128 === "function") ? getMergedPinAccountsV128() : {};
        const globalHof = [];
        const globalHist = [];
        const seenHof = new Set();
        const seenHist = new Set();
        Object.entries(allPinAccs).forEach(([uid, acc]) => {
          if (!acc || isDummyOrAiGymV128(uid, acc)) return;
          const ownerNick = String(acc.nickname || acc.gymName || uid).trim();
          const gymName = String(acc.gymName || ownerNick).trim();
          (Array.isArray(acc.hallOfFame) ? acc.hallOfFame : []).forEach(hf => {
            if (!hf) return;
            const k = `${ownerNick.toLowerCase()}::${hf.id || hf.name}`;
            if (seenHof.has(k)) return;
            seenHof.add(k);
            globalHof.push(Object.assign({}, hf, { ownerNick, gymName }));
          });
          (Array.isArray(acc.retiredHistory) ? acc.retiredHistory : []).forEach(rh => {
            if (!rh) return;
            const k = `${ownerNick.toLowerCase()}::${rh.id || rh.name}::${rh.ageAtRetire || ""}`;
            if (seenHist.has(k)) return;
            seenHist.add(k);
            globalHist.push(Object.assign({}, rh, { ownerNick, gymName }));
          });
        });
        const unifiedAllHof = (typeof computeUnifiedPinFighterRankingsV105 === "function") ? computeUnifiedPinFighterRankingsV105("ALL") : [];
        const topCareer = unifiedAllHof.slice().sort((a, b) => ((b.liveW + b.sparW) - (a.liveW + a.sparW)) || ((b.liveF + b.sparF) - (a.liveF + a.sparF)) || (b.elo - a.elo)).slice(0, 10);
        const champL = unifiedAllHof.find(r => r.wc === "LIGHT" && r.isChampion);
        const champH = unifiedAllHof.find(r => r.wc === "HEAVY" && r.isChampion);
        const champHtml = [
          { lbl: "경량급 현역 챔피언", row: champL },
          { lbl: "중량급 현역 챔피언", row: champH }
        ].map(x => x.row
          ? `<div class="mma-kpi"><div class="k">${x.lbl}</div><div class="v c-gold">${esc(x.row.name)} (${esc(x.row.ownerNick)}) · 방어 ${x.row.titleCount || 0}회 · ELO ${x.row.elo}</div></div>`
          : `<div class="mma-kpi"><div class="k">${x.lbl}</div><div class="v c-muted">공석</div></div>`
        ).join("");
        const careerRows = topCareer.length
          ? topCareer.map((r, i) => `<tr><td><strong>#${i + 1}</strong></td><td><strong>${esc(r.flag ? r.flag + " " : "")}${esc(r.name)}</strong> <span class="mma-badge" style="margin-left:4px;">${esc(r.wcLabel)}</span></td><td class="c-muted">${esc(r.ownerNick)}</td><td class="num">${r.liveW}승 ${r.liveL}패 · 피니시 ${r.liveF}</td><td class="num">${r.sparW}승 ${r.sparL}패 · 피니시 ${r.sparF}</td><td class="num c-mint"><strong>${r.elo}</strong></td></tr>`).join("")
          : `<tr><td colspan="6" class="c-muted" style="text-align:center;">표시할 PIN 유저 통산 기록이 없습니다.</td></tr>`;
        const gHofRows = globalHof.length
          ? globalHof.map(hf => `<tr><td><strong>${esc(hf.flag || "")} ${esc(hf.name || "")}</strong></td><td class="c-muted">${esc(hf.ownerNick)}</td><td>${renderTierBadgeV110(hf.effectiveGrade || hf.grade, { hasBlackPot: hasBlackPotV110(hf), sm: true })}</td><td>${hf.ageAtRetire || 45}세</td><td class="num">${hf.wins || 0}승 ${hf.losses || 0}패</td></tr>`).join("")
          : `<tr><td colspan="5" class="c-muted" style="text-align:center;">전 PIN 유저 중 아직 명예의 전당에 헌액된 선수가 없습니다.</td></tr>`;
        const gHistRows = globalHist.length
          ? globalHist.map(r => `<tr><td>${esc(r.flag || "")} <strong>${esc(r.name || "")}</strong></td><td class="c-muted">${esc(r.ownerNick)}</td><td>${r.retireType === "CEREMONY" ? `<span class="mma-badge gold">은퇴식 (HOF)</span>` : `<span class="mma-badge light">조기 은퇴</span>`}</td><td>${r.ageAtRetire || "-"}세</td><td class="num">${r.wins || 0}승 ${r.losses || 0}패</td></tr>`).join("")
          : `<tr><td colspan="5" class="c-muted" style="text-align:center;">전 PIN 유저 은퇴 기록이 없습니다.</td></tr>`;
        return `
          <div class="mma-card" style="margin-top:14px;">
            <div class="mma-card-head">
              <h3>🌐 전 PIN 유저 통합 명예의 전당 (전원 동일 화면)</h3>
              <span class="mma-badge mint">헌액 ${globalHof.length}명 · 통산 TOP 10</span>
            </div>
            <div class="mma-grid-2" style="margin-bottom:10px;">${champHtml}</div>
            <div class="c-muted" style="font-size:0.74rem;font-weight:700;margin:8px 0 4px;">통산 공식 전적 리더보드 (BB LIVE + BB 스파링 실시간 연동)</div>
            <div style="overflow-x:auto;"><table class="mma-table"><thead><tr><th>순위</th><th>파이터</th><th>소속 관장</th><th class="num">BB LIVE</th><th class="num">BB 스파링</th><th class="num">레이팅</th></tr></thead><tbody>${careerRows}</tbody></table></div>
            <div class="c-muted" style="font-size:0.74rem;font-weight:700;margin:12px 0 4px;">전체 HOF 헌액 선수 (${globalHof.length}명)</div>
            <div style="overflow-x:auto;"><table class="mma-table"><thead><tr><th>선수</th><th>소속 관장</th><th>등급</th><th>은퇴 나이</th><th class="num">통산 전적</th></tr></thead><tbody>${gHofRows}</tbody></table></div>
            <div class="c-muted" style="font-size:0.74rem;font-weight:700;margin:12px 0 4px;">전체 은퇴 기록 (${globalHist.length}건)</div>
            <div style="overflow-x:auto;"><table class="mma-table"><thead><tr><th>선수</th><th>소속 관장</th><th>구분</th><th>은퇴 나이</th><th class="num">전적</th></tr></thead><tbody>${gHistRows}</tbody></table></div>
          </div>`;
      })()}`;
  }

  function render() {
    if (!containerEl || !store) return;
    const me = getMe();
    const bodyHtml =
      activeSubTab === "roster" ? renderRosterTab() :
      activeSubTab === "gacha" ? renderGachaTab() :
      activeSubTab === "skills" ? renderSkillsTab() :
      isViewerTabV105(activeSubTab) ? renderFightTab() :
      activeSubTab === "league" ? (() => { try { return renderLeagueTab(); } catch (err) { console.error("[MMAGymUI v208] renderLeagueTab 오류:", err); return `<div class="mma-card" style="padding:18px;border:1px solid #ef4444;color:#fca5a5;"><strong>통합 랭킹 렌더링 오류</strong><div style="margin-top:6px;font-size:0.82rem;">${esc((err && err.message) || String(err))}</div></div>`; } })() :
      activeSubTab === "hof" ? renderHofTab() :
      renderFinanceTab();

    
  function renderCareerStatsModalV102() {
    if (!careerStatsModalFighterId) return "";
    const f = findMyFighter(careerStatsModalFighterId);
    if (!f) return "";
    const { gacha } = getEngines();
    gacha.ensureFighterV95Fields(f);
    const cs = f.careerStats || {};
    const fights = Number(cs.fights) || 0;
    const avg = (v) => fights > 0 ? (Number(v || 0) / fights).toFixed(1) : "0.0";
    const pct = (l, a) => a > 0 ? `${Math.round((l / a) * 100)}%` : "0%";
    const winRate = fights > 0 ? `${Math.round(((cs.wins || 0) / fights) * 100)}%` : "0%";
    const finWins = (cs.koWins || 0) + (cs.subWins || 0);
    const finRate = (cs.wins || 0) > 0 ? `${Math.round((finWins / cs.wins) * 100)}%` : "0%";
    const zSum = (cs.head || 0) + (cs.body || 0) + (cs.leg || 0);
    const hPct = zSum > 0 ? Math.round(((cs.head || 0) / zSum) * 100) : 0;
    const bPct = zSum > 0 ? Math.round(((cs.body || 0) / zSum) * 100) : 0;
    const lPct = zSum > 0 ? Math.max(0, 100 - hPct - bPct) : 0;
    const prof = resolveStyleProfileV102(f);
    const pers = resolvePersonalityV102(f);
    const recent = Array.isArray(cs.recent) ? cs.recent : [];

    return `
      <div class="mma-cstat-modal-backdrop" data-act="closeCareerStats">
        <div class="mma-cstat-modal" onclick="event.stopPropagation()">
          <div class="mma-cstat-head">
            <div style="display:flex; align-items:center; gap:12px;">
              ${renderFighterAvatarHtmlV111(f, { mode: "full", w: 68, h: 80 })}
              <div>
              <h3>${esc(f.flag || "🏳️")} ${esc(f.name)} · 누적 개인 통계</h3>
              <div class="mma-row" style="margin-top:4px;">
                <span class="mma-badge ${f.weightClass === "LIGHT" ? "light" : "heavy"}">${f.weightClass === "LIGHT" ? "경량급" : "중량급"}</span>
                ${renderTierBadgeV110(f.effectiveGrade || f.grade, { hasBlackPot: hasBlackPotV110(f), sm: true })}
                ${renderStageBadgeV110(f.tier)}
                <span class="mma-badge">${esc(prof.styleTag)}</span>
                <span class="mma-badge pers-${esc(pers.badgeCls)}">${esc(pers.name)}</span>
              </div>
              </div>
            </div>
            <button class="mma-btn sm" data-act="closeCareerStats">닫기 ✕</button>
          </div>
          <div class="mma-cstat-record">
            <div class="box"><span>전적 (승-패-무)</span><strong>${cs.wins || 0}-${cs.losses || 0}-${cs.draws || 0}</strong><small>승률 ${winRate} · ${fights}경기</small></div>
            <div class="box"><span>피니시 (KO/SUB/DEC)</span><strong>${cs.koWins || 0} / ${cs.subWins || 0} / ${cs.decWins || 0}</strong><small>피니시율 ${finRate}</small></div>
            <div class="box"><span>소통·쇼맨십</span><strong>${cs.trashCount || 0} / ${cs.respectCount || 0} / ${cs.cornerCount || 0}</strong><small>트래쉬 · 리스펙트 · 코너</small></div>
            <div class="box"><span>트래쉬토크 저항 / 동요</span><strong>${cs.ttResist || 0} / ${cs.ttShaken || 0}</strong><small>멘탈 ${Math.round(Number(f.mental ?? (f.extStats && f.extStats.MENTAL) ?? 58))} (${esc((Number(f.mental ?? (f.extStats && f.extStats.MENTAL) ?? 58) >= 74) ? "강철 멘탈" : (Number(f.mental ?? (f.extStats && f.extStats.MENTAL) ?? 58) >= 50 ? "보통" : "다혈질"))})</small></div>
          </div>
          <div class="mma-cstat-grid">
            <div class="cell"><span>유효타 (SIG STR)</span><strong>${cs.sigLanded || 0} / ${cs.sigAtt || 0} (${pct(cs.sigLanded, cs.sigAtt)})</strong><small>경기당 평균 ${avg(cs.sigLanded)} 적중</small></div>
            <div class="cell"><span>전체 타격 (TOTAL STR)</span><strong>${cs.totalLanded || 0} / ${cs.totalAtt || 0} (${pct(cs.totalLanded, cs.totalAtt)})</strong><small>경기당 평균 ${avg(cs.totalLanded)} 적중</small></div>
            <div class="cell"><span>테이크다운 (TD)</span><strong>${cs.tdLanded || 0} / ${cs.tdAtt || 0} (${pct(cs.tdLanded, cs.tdAtt)})</strong><small>경기당 평균 ${avg(cs.tdLanded)} 성공</small></div>
            <div class="cell"><span>컨트롤 (CTRL)</span><strong>${formatCtrlMmSsV102(cs.ctrlSec)}</strong><small>경기당 평균 ${formatCtrlMmSsV102(fights > 0 ? Math.round((cs.ctrlSec || 0) / fights) : 0)}</small></div>
            <div class="cell"><span>서브미션 시도 (SUB ATT)</span><strong>${cs.subAtt || 0}회</strong><small>경기당 평균 ${avg(cs.subAtt)}회</small></div>
            <div class="cell"><span>녹다운 (KD)</span><strong>${cs.kd || 0}회</strong><small>경기당 평균 ${avg(cs.kd)}회</small></div>
          </div>
          <div class="mma-zone-box">
            <div class="mma-zone-head"><strong>부위별 유효타 비중 (HEAD / BODY / LEG)</strong><span>${cs.head || 0} (${hPct}%) · ${cs.body || 0} (${bPct}%) · ${cs.leg || 0} (${lPct}%)</span></div>
            <div class="mma-zone-bar">
              <i class="z-head" style="width:${hPct}%"></i>
              <i class="z-body" style="width:${bPct}%"></i>
              <i class="z-leg" style="width:${lPct}%"></i>
            </div>
          </div>
          <div class="mma-cstat-recent">
            <strong>최근 경기 미니 히스토리 (${recent.length}건)</strong>
            ${recent.length ? recent.map(rc => `
              <div class="row">
                <span class="res ${rc.outcome === "WIN" ? "win" : rc.outcome === "LOSS" ? "loss" : "draw"}">${rc.outcome === "WIN" ? "승" : rc.outcome === "LOSS" ? "패" : "무"}</span>
                <span class="opp">vs ${esc(rc.oppName)} <small>${esc(rc.mode)} · ${esc(rc.method)}</small></span>
                <span class="num">SIG ${esc(rc.sig)} · TD ${esc(rc.td)} · KD ${rc.kd || 0}</span>
              </div>
            `).join("") : `<div class="c-muted" style="font-size:0.78rem; padding:6px 0;">아직 완료된 경기 기록이 없습니다.</div>`}
          </div>
        </div>
      </div>
    `;
  }

    const _kstDowV113 = new Date(Date.now() + 9 * 3600 * 1000).getUTCDay();
    const _isWedV113 = _kstDowV113 === 3;
    const _isFriSunV113 = _kstDowV113 === 5 || _kstDowV113 === 6 || _kstDowV113 === 0;
    const _svgCardsV113 = `<svg class="mma-tab-svg" viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><rect x="2" y="4" width="10" height="13" rx="1.8" fill="#38bdf8" stroke="#0b1220" stroke-width="1.2" transform="rotate(-8 7 10)"/><rect x="7" y="3" width="10" height="13" rx="1.8" fill="#fbbf24" stroke="#0b1220" stroke-width="1.2" transform="rotate(6 12 9)"/><circle cx="12" cy="8.5" r="2.2" fill="#fff"/></svg>`;
    const _svgTrophyV113 = `<svg class="mma-tab-svg" viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M5 3h10v4a5 5 0 0 1-10 0V3z" fill="#fbbf24" stroke="#78350f" stroke-width="1.1"/><path d="M5 4H3a2 2 0 0 0 2 3M15 4h2a2 2 0 0 1-2 3" fill="none" stroke="#f59e0b" stroke-width="1.3"/><rect x="8.5" y="12" width="3" height="3" fill="#d97706"/><rect x="6" y="15" width="8" height="2" rx="0.8" fill="#fbbf24" stroke="#78350f" stroke-width="0.9"/></svg>`;
    const _liveTabClsV113 = `tab-bblive-v113${_isWedV113 ? " is-live-day" : ""}`;
    const _sparTabClsV113 = `tab-bbspar-v113${_isFriSunV113 ? " is-open-day" : ""}`;
    containerEl.innerHTML = `<div class="mma-wrap">${renderHud()}${(() => {
      const pr = (typeof window !== "undefined") ? window.BNBC_MMA_PRESENCE : null;
      if (!pr || typeof pr.renderHtml !== "function") return "";
      const hubAcc = (bridge && typeof bridge.getHubAccounts === "function" ? bridge.getHubAccounts() : null) || {};
      const curU = (bridge && typeof bridge.getCurrentUser === "function") ? bridge.getCurrentUser() : null;
      const curNick = (curU && (curU.nickname || curU.name)) || (store && store.currentUserId && !/^rival_|guest|anon/i.test(String(store.currentUserId)) ? String(store.currentUserId) : "");
      const syncSt = (bridge && typeof bridge.getSyncStatus === "function") ? bridge.getSyncStatus() : { ok: false };
      return pr.renderHtml({ hubAccounts: hubAcc, currentNick: curNick, syncStatus: syncSt, nowMs: Date.now() });
    })()}<div class="mma-nav mma-nav-9-v105"><button class="mma-nav-btn ${activeSubTab === "roster" ? "active" : ""}" data-act="tab" data-tab="roster">1. 로스터 (${getMyFighters().length}/6)</button><button class="mma-nav-btn tab-scout-v113 ${activeSubTab === "gacha" ? "active" : ""}" data-act="tab" data-tab="gacha">${_svgCardsV113}<span>2. 스카우트 ${me.pendingTray.length ? "(" + me.pendingTray.length + ")" : ""}</span></button><button class="mma-nav-btn ${activeSubTab === "skills" ? "active" : ""}" data-act="tab" data-tab="skills">3. 기술 연구소</button><button class="mma-nav-btn ${_liveTabClsV113} ${activeSubTab === "fight" ? "active" : ""}" data-act="tab" data-tab="fight"><span>4. BB LIVE</span>${_isWedV113 ? `<span class="mma-tab-pill live">LIVE DAY</span>` : ""}</button><button class="mma-nav-btn ${_sparTabClsV113} ${activeSubTab === "bbsparring" ? "active" : ""}" data-act="tab" data-tab="bbsparring"><span>5. BB 스파링</span>${_isFriSunV113 ? `<span class="mma-tab-pill open">OPEN</span>` : ""}</button><button class="mma-nav-btn ${activeSubTab === "casualsparring" ? "active" : ""}" data-act="tab" data-tab="casualsparring">6. 스파링</button><button class="mma-nav-btn ${activeSubTab === "league" ? "active" : ""}" data-act="tab" data-tab="league">7. 통합 랭킹</button><button class="mma-nav-btn ${activeSubTab === "finance" ? "active" : ""}" data-act="tab" data-tab="finance">8. 시설 & 장부</button><button class="mma-nav-btn tab-hof-v113 ${activeSubTab === "hof" ? "active" : ""}" data-act="tab" data-tab="hof">${_svgTrophyV113}<span>9. 명예의 전당 (${(me.hallOfFame || []).length})</span></button></div>${bodyHtml}${renderCareerStatsModalV102()}<div class="mma-toast"></div></div>`;

    if (isViewerTabV105(activeSubTab)) updateViewerDom();
    checkAutoSundaySettlementV175();
    checkAutoTallyBbLiveV176();
  }

  let _bbSparClickInFlightV241 = 0;
  function triggerBbSparringClickV241(ev, btnEl) {
    if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
    if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
    const nowMs = Date.now();
    // Single-path dedupe guard (blocks double execution from inline onclick + delegated listener)
    if (_bbSparClickInFlightV241 && (nowMs - _bbSparClickInFlightV241) < 350) {
      return false;
    }
    _bbSparClickInFlightV241 = nowMs;
    const targetBtn = btnEl || (containerEl && containerEl.querySelector ? containerEl.querySelector("#bnbc-bb-spar-btn-v241, [data-act='randomSparring']") : null);
    const origTxt = targetBtn ? targetBtn.textContent : "";
    // 0ms immediate visual feedback BEFORE any logic runs
    if (targetBtn) targetBtn.textContent = "전송 중...";
    const diagEl = (typeof document !== "undefined" && document.getElementById) ? document.getElementById("bnbc-spar-diag-line-v241") : null;
    if (diagEl) diagEl.textContent = "요청 처리 중...";
    const prevOnErr = (typeof window !== "undefined") ? window.onerror : undefined;
    let capturedErr = "";
    if (typeof window !== "undefined") {
      window.onerror = function (msg) {
        capturedErr = String(msg || "알 수 없는 오류");
        if (typeof prevOnErr === "function") { try { prevOnErr.apply(this, arguments); } catch (_e) {} }
        return false;
      };
    }
    try {
      const r240 = actions.runRandomSparring();
      if (r240 && r240.ok === false && r240.reason) {
        console.warn("[BNBC v241] BB sparring blocked:", r240.reason);
      }
      return false;
    } catch (err240) {
      const errMsg = (err240 && err240.message) || capturedErr || "알 수 없는 오류";
      console.error("[BNBC v241] BB sparring click error:", err240);
      try {
        if (store) store.lastSparStatusV241 = { type: "error", msg: `BB 스파링 오류: ${errMsg}`, createdAt: Date.now() };
        render();
      } catch (_eR) {}
      showToast(`BB 스파링 오류: ${errMsg}`);
      if (targetBtn && origTxt) targetBtn.textContent = origTxt;
      return false;
    } finally {
      if (typeof window !== "undefined") window.onerror = prevOnErr;
      setTimeout(() => { _bbSparClickInFlightV241 = 0; }, 350);
    }
  }
  if (typeof window !== "undefined") {
    window.BNBC_CLICK_BB_SPAR_V241 = triggerBbSparringClickV241;
  }

  function bindEvents() {
    if (!containerEl || containerEl.__bnbcMmaBoundV115) return;
    containerEl.__bnbcMmaBoundV115 = true;
    eventsBound = true;
    containerEl.addEventListener("click", e => {
      try {
      const btn = (e && e.target && typeof e.target.closest === "function") ? e.target.closest("[data-act]") : null;
      if (!btn || btn.disabled) return;
      const act = btn.dataset.act;
      if (act === "tab") actions.switchTab(btn.dataset.tab);
      else if (act === "togglePresenceV210" && typeof window !== "undefined" && window.BNBC_MMA_PRESENCE) { window.BNBC_MMA_PRESENCE.toggleExpanded(); render(); }
      else if (act === "openPinLoginV210") {
        const loginBtn = (typeof document !== "undefined") ? document.querySelector("#v73-auth-btn, [data-act='openLogin'], .bnbc-login-btn") : null;
        if (loginBtn && typeof loginBtn.click === "function") loginBtn.click();
        else showToast("상단 로그인 버튼에서 닉네임과 PIN으로 로그인해 주세요.");
      }
      else if (act === "goGacha") { gachaBannerWeight = btn.dataset.wc; actions.switchTab("gacha"); }
      else if (act === "bannerWc") actions.setGachaBanner(btn.dataset.wc);
      else if (act === "openLegendOddsModal") openLegendOddsModalV140();
      else if (act === "pull") actions.runGacha(btn.dataset.mode, btn.dataset.pay);
      else if (act === "trayRoster") actions.trayToRoster(btn.dataset.tid, btn.dataset.rid);
      else if (act === "trayBench") actions.trayToBench(btn.dataset.tid);
      else if (act === "dismantleTray") actions.dismantleTray();
      else if (act === "benchSwap") actions.swapBenchToRoster(btn.dataset.bid, btn.dataset.rid);
      else if (act === "selectMatch") actions.selectFighterForMatch(btn.dataset.id);
      else if (act === "bbReg") actions.registerBbLiveFighter(btn.dataset.wc, btn.dataset.fid);
      else if (act === "bbCancel") actions.cancelBbLiveFighter(btn.dataset.wc, btn.dataset.fid || "");
      else if (act === "forceResyncV150") actions.forceResyncV150();
      else if (act === "bbWcFilter") { bbLiveWeightFilter = btn.dataset.wc || "ALL"; render(); }
      else if (act === "bbRefreshMatchups") { refreshBbLiveMatchupsV241({ manual: true, sourceBtn: btn }); }
      else if (act === "coachCmdV167" && typeof window !== "undefined" && window.MMACoachV167 && viewerState && viewerState.match) {
        const cmdId = btn.dataset.cmd || "";
        const side = btn.dataset.side || "A";
        const m = viewerState.match;
        const myF = side === "A" ? (m.sideA && m.sideA.fighter) : (m.sideB && m.sideB.fighter);
        const oppF = side === "A" ? (m.sideB && m.sideB.fighter) : (m.sideA && m.sideA.fighter);
        const _t175 = Number(viewerState.elapsedSec) || 0;
        const res = window.MMACoachV167.issueCommandV167(m.matchId || "live", side, cmdId, _t175, myF, oppF);
        if (res && res.ok) {
          // v175: 전 모드(평소 스파링 · BB 스파링 · BB LIVE 본인 출전) 실시간 잔여 타임라인 재시뮬레이션
          try {
            const { combat: _cb175, moves: _mv175 } = getEngines();
            if (_cb175 && typeof _cb175.resimulateFromCoachCommandV175 === "function" && !viewerState.revealed) {
              const _mod175 = window.MMACoachV167.getCombatModifiersV167(m.matchId || "live", side, _t175);
              const _curFrame175 = (typeof getActiveViewerFrame === "function") ? getActiveViewerFrame(_t175) : null;
              const _rs175 = _cb175.resimulateFromCoachCommandV175(m, _t175, side, _mod175, { movesDb: _mv175, stateAtT: _curFrame175 });
              if (_rs175 && _rs175.applied && _rs175.result) {
                const _prefix175 = Array.isArray(viewerState.timeline) ? viewerState.timeline.filter(f => (f.tSec || 0) <= _t175 + 0.01) : [];
                m.result = _rs175.result;
                const _fullTl175 = buildViewerTimeline(m);
                const _suffix175 = _fullTl175.filter(f => (f.tSec || 0) > _t175 + 0.01);
                viewerState.timeline = _prefix175.concat(_suffix175);
                viewerState.durationSec = getTimelineDurationSecV119(m, viewerState.timeline);
                renderedLogCount = -1;
              }
            }
          } catch (e) {}
          window.MMACoachV167.updateCoachHudDomV167(m.matchId || "live", side, viewerState.elapsedSec || 0);
          showToast(`작전 지시: ${res.state.commandName} (20초 유지)`);
        }
      }
      else if (act === "bbSwitchBout") switchBbLiveBoutV100(btn.dataset.mid);
      else if (act === "toggleForced") actions.toggleForcedInjury(btn.dataset.id);
      else if (act === "payRehab") actions.payRehab(btn.dataset.id);
      else if (act === "promote") actions.promoteFighter(btn.dataset.id);
      else if (act === "openH2hV157") { e.stopPropagation(); openH2hModalV157(btn.dataset.a, btn.dataset.b); }
      else if (act === "openCareerStats") { careerStatsModalFighterId = btn.dataset.id; render(); }
      else if (act === "closeCareerStats") { careerStatsModalFighterId = null; render(); }
      else if (act === "retirePreview") actions.openRetirePreview(btn.dataset.id);
      else if (act === "confirmEarlyRetire") actions.confirmEarlyRetire(btn.dataset.id);
      else if (act === "ceremonyRetire") actions.runCeremonyRetire(btn.dataset.id);
      else if (act === "claimHof") actions.claimHofTicket(btn.dataset.hid);
      else if (act === "claimLegendHof") actions.claimLegendHof(btn.dataset.wc || "LIGHT");
      else if (act === "release") actions.releaseFighter(btn.dataset.id);
      else if (act === "releaseBench") actions.releaseBenchFighter(btn.dataset.bid);
      else if (act === "reconcileSparQuotaV241") { actions.reconcileSparringQuotaV241(); }
      else if (act === "cancelPendingSparV241") { actions.cancelPendingSparringV241(btn.dataset.roomId || ""); }
      else if (act === "resendPendingSparV241") { actions.resendPendingSparringV241(btn.dataset.roomId || ""); }
      else if (act === "sendCornerChatV241" || act === "sendCornerPresetV241") {
        const chatMod = (typeof window !== "undefined") ? window.BNBC_SPARRING_LIVE_CHAT : null;
        if (!chatMod) return;
        const rid = btn.dataset.roomId || "DEFAULT";
        const corner = btn.dataset.corner || "red";
        let text = btn.dataset.text || "";
        if (act === "sendCornerChatV241") {
          const inp = (typeof document !== "undefined") ? document.querySelector(`.bnbc-corner-input-v241[data-room-id="${rid}"][data-corner="${corner}"]`) : null;
          text = inp ? inp.value : "";
          if (inp) inp.value = "";
        }
        chatMod.postEvent({ roomId: rid, kind: "chat", corner, payload: { text } }).then(r => {
          if (!r || !r.ok) { showToast((r && r.error) || "전송할 수 없습니다."); return; }
          render();
        });
      }
      else if (act === "clearStuckSparV241") {
        clearStuckSparringRoomV241();
      }
      else if (act === "skipToResultV241") {
        skipToResultV241();
      }
      else if (act === "jumpOctagonV241") {
        const cv = (typeof document !== "undefined") ? document.getElementById("mma-octagon-canvas") : null;
        if (cv && typeof cv.scrollIntoView === "function") {
          cv.scrollIntoView({ behavior: "smooth", block: "center" });
        } else {
          showToast("진행 중인 옥타곤 화면을 찾지 못했습니다.");
        }
      }
      else if (act === "syncSparEngineV241") {
        const eng = (typeof window !== "undefined") ? window.BNBC_SPARRING_ENGINE : null;
        if (!eng) { showToast("동기화 엔진이 준비되지 않았습니다."); return; }
        eng.runPollOnce().then(() => { render(); showToast("실시간 상태 동기화 완료"); }).catch(() => { render(); });
      }
      else if (act === "issueTacticalOrderV241") {
        const tac = (typeof window !== "undefined") ? window.BNBC_TACTICAL_ORDERS : null;
        if (!tac) { showToast("작전 명령 모듈이 준비되지 않았습니다."); return; }
        const rid = btn.dataset.roomId || (store.activeSparringRoomV241 && store.activeSparringRoomV241.roomId) || "DEFAULT";
        const corner = btn.dataset.corner || "A";
        const mode = btn.dataset.mode || "BB_SPARRING";
        const ordId = btn.dataset.orderId || "";
        const meObj = getMe();
        const gymN = (meObj && (meObj.gymName || meObj.nickname)) || "내 짐";
        const r = tac.issueOrder({ roomId: rid, mode, corner, gymName: gymN, orderId: ordId, round: 2 });
        if (!r.ok) { showToast(r.error || "작전 명령을 실행할 수 없습니다."); return; }
        if (store.activeSparringRoomV241 && store.activeSparringRoomV241.result && Array.isArray(store.activeSparringRoomV241.result.logs)) {
          store.activeSparringRoomV241.result.logs.push(r.logLine);
        }
        showToast(r.logLine);
        render();
      }
      else if (act === "randomSparring") {
        triggerBbSparringClickV241(e, btn);
      }
      else if (act === "forceSparringV177") {
        const res = actions.runRandomSparring({ bypassDailyLimit: true, isForced: true });
        if (res !== false && (!res || res.ok !== false)) {
          showToast("강제 도전 성사! (-100만 원 차감 · 즉시 실시간 PvP 시작)");
        }
      }
      else if (act === "acceptSparInviteV174" || act === "declineSparInviteV174") {
        const roomId = btn.getAttribute("data-room") || "";
        const accept = act === "acceptSparInviteV174";
        const br = getBridgeSafeV241();
        if (br && typeof br.respondSparringInviteV174 === "function" && roomId) {
          const _curU226 = (typeof br.getCurrentUser === "function") ? br.getCurrentUser() : null;
          const _nick226 = (_curU226 && _curU226.nickname) || String(store.currentUserId || "");
          const _pin226 = (_curU226 && _curU226.pin) || "";
          br.respondSparringInviteV174(roomId, _nick226, _pin226, accept ? "accept" : "decline", Date.now()).then(res => {
            showToast(res && res.ok ? (accept ? "스파링 신청을 수락했습니다!" : "스파링 신청을 거절했습니다.") : "실시간 스파링 RPC가 아직 준비되지 않았습니다.");
            if (typeof br.listSparringRoomsV174 === "function") br.listSparringRoomsV174(String(store.currentUserId || "")).then(() => render());
            else render();
          });
        }
      }
      else if (act === "casualSparring") actions.runCasualSparring();
      else if (act === "selectSparFighter" && btn.dataset && btn.dataset.id) {
        store.uiWeekly.selectedFighterId = btn.dataset.id;
        sparringSelectedOppKeyV103 = "AUTO";
        persist();
        render();
      }
      else if (act === "rankFilter") { unifiedRankFilterV105 = btn.dataset.wc || "ALL"; unifiedRankExpandedV105 = false; render(); }
      else if (act === "toggleDummyRank") {
        showDummyInRankV122 = false;
        render();
      }
      else if (act === "copyRosterCode") {
        if (!bridge || typeof bridge.exportRosterCode !== "function") {
          showToast("로스터 코드 기능을 사용할 수 없습니다.");
          return;
        }
        const me = getMe();
        const res = bridge.exportRosterCode(me);
        if (!res || !res.ok) { showToast((res && res.error) || "코드 생성 실패"); return; }
        const codeTxt = res.code;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          navigator.clipboard.writeText(codeTxt)
            .then(() => showToast(`내 로스터 코드 복사 완료! (선수 ${res.fighterCount}명 · PIN 미포함)`))
            .catch(() => { prompt("아래 BNBC1 코드를 복사해 단톡방에 붙여넣으세요 (PIN 미포함):", codeTxt); });
        } else {
          prompt("아래 BNBC1 코드를 복사해 단톡방에 붙여넣으세요 (PIN 미포함):", codeTxt);
        }
      }
      else if (act === "importRosterCode") {
        if (!bridge || typeof bridge.importRosterCodes !== "function") {
          showToast("코드 불러오기 기능을 사용할 수 없습니다.");
          return;
        }
        const raw = prompt("단톡방에서 받은 BNBC1:... 코드를 붙여넣으세요 (줄바꿈으로 여러 개 가능):");
        if (!raw) return;
        const res = bridge.importRosterCodes(raw);
        if (res && res.imported > 0) {
          render();
          showToast(`타 유저 코드 ${res.imported}건 불러오기 완료!${res.skipped ? ` (건너뜀 ${res.skipped}건)` : ""}`);
        } else {
          const reason = (res && res.errors && res.errors[0]) || "유효한 BNBC1: 코드가 아닙니다.";
          showToast(`불러오기 실패: ${reason}`);
        }
      }
      else if (act === "copyAuditLogs") {
        const list = (bridge && typeof bridge.scanAllAccountsAnomalies === "function")
          ? bridge.scanAllAccountsAnomalies((store && store.accounts) || {})
          : [];
        const txt = JSON.stringify({ version: "v138", scannedAt: new Date().toISOString(), count: list.length, logs: list }, null, 2);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(() => showToast(`감사 로그 ${list.length}건을 복사했습니다.`)).catch(() => showToast("클립보드 복사 실패"));
        } else {
          showToast(`감사 로그 ${list.length}건 확인됨`);
        }
      }
      else if (act === "copyDiagReport") {
        const _diagVer212 = (typeof window !== "undefined" && window.BNBC_BUILD_VERSION) || "v241";
        if (!bridge || typeof bridge.getDiagnosticsReport !== "function") {
          showToast("진단 기능을 사용할 수 없습니다.");
          return;
        }
        let rep = bridge.getDiagnosticsReport();
        try {
          const parsedRep = JSON.parse(rep);
          parsedRep.buildVersion = _diagVer212;
          parsedRep.automationHealth = (typeof window !== "undefined" && window.__BNBC_AUTOMATION_HEALTH)
            ? window.__BNBC_AUTOMATION_HEALTH
            : null;
          parsedRep.newsStatus = (typeof window !== "undefined" && window.__BNBC_NEWS_STATUS)
            ? window.__BNBC_NEWS_STATUS
            : { loaded: false, itemCount: 0, withThumbCount: 0, updatedAt: "", latestPublishedAt: "", isStaleOver24h: true, source: "none" };
          rep = JSON.stringify(parsedRep, null, 2);
        } catch (_eDiag) {}
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          navigator.clipboard.writeText(rep)
            .then(() => showToast("진단 JSON 복사 완료! (PIN 마스킹됨)"))
            .catch(() => { prompt("아래 진단 JSON을 복사하세요 (PIN 마스킹됨):", rep); });
        } else {
          prompt("아래 진단 JSON을 복사하세요 (PIN 마스킹됨):", rep);
        }
      }
      else if (act === "toggleRankDetailV205") {
        const dk = btn.getAttribute("data-dkey") || "";
        if (dk) {
          if (_expandedRankDetailKeysV205.has(dk)) _expandedRankDetailKeysV205.delete(dk);
          else _expandedRankDetailKeysV205.add(dk);
          render();
        }
        return;
      }
      else if (act === "retallyBbLiveV193") {
        try {
          const ran = checkAutoTallyBbLiveV176(Date.now(), { force: true, resetReplay: true, silent: true });
          showToast(ran ? "BB LIVE 멱등 재집계 완료! 중복 전적·ELO가 초기화 후 정확히 재계산되었습니다." : "재집계할 종료 경기가 없거나 이미 최신 상태입니다.");
          render();
        } catch (e) {
          showToast("BB LIVE 재집계 오류: " + (e && e.message || e));
        }
        return;
      }
      if (act === "syncRankCloud") {
        if (bridge && typeof bridge.syncFromCloud === "function") {
          isSyncingRankV122 = true;
          render();
          // v123: 반드시 DB Pull 먼저 수행 -> cashResetEpoch 반영 -> 그 다음 Push
          Promise.resolve(bridge.syncFromCloud())
            .then(() => {
              const hub = (bridge && typeof bridge.getHubAccounts === "function") ? bridge.getHubAccounts() : null;
              const cloudMe = hub && hub[store.currentUserId];
              const localMe = store.accounts && store.accounts[store.currentUserId];
              if (localMe) {
                if (cloudMe && cloudMe.cashResetEpoch && cloudMe.cashResetEpoch !== localMe.cashResetEpoch) {
                  localMe.cash = Number(cloudMe.cash);
                  localMe.cashResetEpoch = cloudMe.cashResetEpoch;
                } else if (localMe.cashResetEpoch !== CASH_RESET_EPOCH_V123 && typeof localMe.cash !== "number") {
                  localMe.cash = CASH_RESET_AMOUNT_V123;
                  localMe.cashResetEpoch = CASH_RESET_EPOCH_V123;
                }
              }
              persist();
            })
            .finally(() => {
              isSyncingRankV122 = false;
              render();
              showToast("Supabase 최신 PIN 유저 로스터를 동기화했습니다.");
            });
        } else {
          showToast("클라우드 동기화 브릿지가 연결되지 않았습니다.");
        }
      }
      else if (act === "toggleRankExpand") { unifiedRankExpandedV105 = !unifiedRankExpandedV105; render(); }
      else if (act === "viewerSpeed") {
        viewerState.mode = "REPLAY";
        viewerState.speed = Number(btn.dataset.spd) || 1;
        viewerState.paused = false;
        if (viewerState.match && !viewerState.match.isOfficial) {
          saveActiveMatchStateV98(viewerState.match, { isCompleted: isPlaybackComplete(), lastSpeed: viewerState.speed });
        }
        if (!viewerState.timeline.length) viewerState.timeline = buildViewerTimeline(viewerState.match);
        ensureViewerLoop();
        render();
      }
      else if (act === "viewerPause") {
        viewerState.paused = !viewerState.paused;
        render();
      }
      else if (act === "labCat") { skillLabCategory = btn.dataset.cat; render(); }
      else if (act === "learnMove") {
        const repSel = containerEl.querySelector("#mma-lab-replace");
        actions.learnMove(btn.dataset.mid, btn.dataset.pay, repSel ? repSel.value : null);
      }
      else if (act === "upSig") actions.upgradeSig(btn.dataset.pay);
      else if (act === "addSig") actions.addExtraSig(btn.dataset.mid);
      else if (act === "shiftPocket") actions.shiftPocket(btn.dataset.pk, btn.dataset.pay);
      else if (act === "drama") { if (btn.disabled || btn.getAttribute("aria-disabled") === "true") return; actions.chooseDrama(Number(btn.dataset.idx)); }
      else if (act === "claimMission") actions.claimMission(btn.dataset.mid);
      else if (act === "refreshQuizMission") actions.refreshQuizMission();
      else if (act === "refreshQuizLevelRewards") actions.refreshQuizLevelRewards();
      else if (act === "claimQuizLevelReward") actions.claimQuizLevelReward(btn.dataset.lv);
      else if (act === "claimBnbc") actions.claimBnbcBridgeRewards();
      else if (act === "statsRound") {
        statsRoundFilter = btn.dataset.rnd === "ALL" ? "ALL" : Number(btn.dataset.rnd) || 1;
        updateViewerDom();
      }
      else if (act === "toggleSound") {
        soundEnabled = !soundEnabled;
        if (typeof window !== "undefined" && window.MMAAudioEngine) {
          try {
            window.MMAAudioEngine.unlock();
            window.MMAAudioEngine.setMuted(!soundEnabled);
            if (!soundEnabled) window.MMAAudioEngine.stopAmbient();
            else window.MMAAudioEngine.startAmbient();
          } catch (_) {}
        }
        showToast(soundEnabled ? "관중 함성 · 라운드 벨 사운드 ON" : "모든 사운드 완전 무음(OFF)");
        render();
      }
      else if (act === "replayHist") {
        const h = loadMatchHistoryV98().find(x => x.matchId === btn.dataset.hid);
        if (h) {
          const m = hydrateMatchFromSnapshotV98(h);
          lastBellKey = "";
          viewerState.match = m;
          viewerState.timeline = buildViewerTimeline(m);
          viewerState.durationSec = getActiveDurationSecV105(m);
          viewerState.mode = "REPLAY";
          viewerState.speed = 5;
          viewerState.elapsedSec = 0;
          viewerState.paused = false;
          viewerState.revealed = false;
          lastSpoilerRevealed = false;
          renderedLogCount = -1;
          render();
          ensureViewerLoop();
          showToast("과거 경기 결정론적 다시보기 시작 (5x)");
        }
      }
      else if (act === "declareGrudge") actions.declareGrudge(btn.dataset.gid, btn.dataset.wc);
      else if (act === "respGrudge") actions.respondGrudge(btn.dataset.gid, btn.dataset.acc === "1");
      else if (act === "gymTier") actions.changeGymTier(Number(btn.dataset.tier));
      else if (act === "useGymRoom") {
        const rid = btn.dataset.rid;
        const fSel = containerEl.querySelector(`[data-room-fighter="${rid}"]`);
        const mSel = containerEl.querySelector(`[data-room-move="${rid}"]`);
        actions.useGymRoom(rid, fSel ? fSel.value : "", mSel ? mSel.value : "");
      }
      else if (act === "sideJob") actions.setSideJob(btn.dataset.job);
      else if (act === "sponsor") actions.signSponsor(btn.dataset.name, Number(btn.dataset.val));
      else if (act === "wakeUp") actions.wakeUp();
      else if (act === "resetSandbox") actions.resetLocalSandbox();
      } catch (_clickErrV241) {
        const _m240 = (_clickErrV241 && _clickErrV241.message) || "클릭 처리 오류";
        console.error("[BNBC v241] click handler error:", _clickErrV241);
        try { showToast(`오류: ${_m240}`); } catch (_eT) {}
      }
    });

    containerEl.addEventListener("input", e => {
      const inp = e.target && e.target.closest ? e.target.closest("[data-act='inputTauntV208']") : null;
      if (inp) {
        selectedSparTauntV208 = getSanitizedTauntV208(inp.value);
      }
    });
    containerEl.addEventListener("change", e => {
      const tSel = e.target && e.target.closest ? e.target.closest("[data-act='selectTauntPresetV208']") : null;
      if (tSel) {
        selectedSparTauntV208 = getSanitizedTauntV208(tSel.value);
        render();
        return;
      }
      const el = e.target;
      if (el.dataset.planId) actions.updateFighterPlan(el.dataset.planId, el.dataset.planField, el.value);
      else if (el.dataset.retireTarget) { retiringTargetFighterId = el.value; render(); }
      else if (el.dataset.tacticField) {
        const f = findMyFighter(store.uiWeekly.selectedFighterId);
        if (f) { f.tactic = f.tactic || {}; f.tactic[el.dataset.tacticField] = el.value; persist(); }
      } else if (el.dataset && el.dataset.act === "selectSparFighter") { store.uiWeekly.selectedFighterId = el.value; sparringSelectedOppKeyV103 = "AUTO"; persist(); render(); }
      else if (el.dataset && el.dataset.act === "selectSparOpp") { sparringSelectedOppKeyV103 = el.value; }
      else if (el.dataset && el.dataset.act === "selectCasualAiTier") { casualSelectedAiTierV105 = el.value; }
      else if (el.dataset && el.dataset.roomFighter) { gymRoomSelectedFighterV142[el.dataset.roomFighter] = el.value; render(); }
      else if (el.id === "mma-lab-fighter") { skillLabFighterId = el.value; render(); }
    });

    containerEl.addEventListener("input", e => {
      if (e.target.id === "mma-lab-search") {
        skillLabSearch = e.target.value;
        render();
        const inp = containerEl.querySelector("#mma-lab-search");
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }
    });
  }

  function runAutoRetireCheckV130() {
    try {
      const { gacha } = getEngines();
      if (!gacha || typeof gacha.processAutoRetirements !== "function") return 0;
      const me = getMe();
      if (!me) return 0;
      const res = gacha.processAutoRetirements(me);
      if (res && res.count > 0) {
        if (store.uiWeekly && !findMyFighter(store.uiWeekly.selectedFighterId)) {
          const rest = getMyFighters(me);
          store.uiWeekly.selectedFighterId = rest[0] ? rest[0].id : null;
        }
        persist();
        if (res.messages && res.messages.length) {
          showToast(res.messages[0]);
        }
      }
      return (res && res.count) || 0;
    } catch (e) {
      return 0;
    }
  }

  function mount(target, customBridge) {
    containerEl = typeof target === "string" ? document.querySelector(target) : target;
    if (!containerEl) throw new Error("[MMAGymUI] 마운트 대상 요소를 찾을 수 없습니다.");
    bridge = customBridge || null;
    const eng = getEngines();
    if (!eng.gacha || !eng.combat || !eng.pvp || !eng.content || eng.moves.length === 0) {
      containerEl.innerHTML = `<div style="padding:20px; color:#ff5c72;">[MMAGymUI] 필수 모듈(mma-moves/gacha/combat/pvp/content)이 모두 로드되지 않았습니다.</div>`;
      return;
    }
    // === v104: Destructive v100 scout reset migration retired — never wipe user data on upgrade/reload/new browser ===
    const curUserInfo = bridge && typeof bridge.getCurrentUser === "function" ? bridge.getCurrentUser() : null;
    const nextAuthState = !(bridge && (!curUserInfo || !curUserInfo.isAuthenticated));
    const nextOwnerKey = getOwnerKeyV98();
    const ownerChanged = mountedOwnerKey !== null && (mountedOwnerKey !== nextOwnerKey || mountedAuthState !== nextAuthState);
    if (ownerChanged) {
      stopViewerLoop();
      Object.assign(viewerState, {
        mode: "REPLAY", speed: 1, paused: false, elapsedSec: 0, durationSec: 900,
        lastTickMs: Date.now(), revealed: false, match: null, timeline: []
      });
      bbLiveSelectedMatchId = null;
      bbLiveCachedBracket = null;
      bbLiveAutoNotices = [];
      lastBellKey = "";
      bellBannerText = "";
      bellBannerUntilMs = 0;
      if (typeof lastSpoilerRevealed !== "undefined") lastSpoilerRevealed = false;
      if (typeof renderedLogCount !== "undefined") renderedLogCount = -1;
      if (typeof lastSparringGrowthV103 !== "undefined") lastSparringGrowthV103 = null;
      if (typeof playbackLogs !== "undefined") playbackLogs = [];
      if (typeof playbackIdx !== "undefined") playbackIdx = 0;
    }
    mountedOwnerKey = nextOwnerKey;
    mountedAuthState = nextAuthState;

    store = loadInitialStore();
    const meAcc = getMe();
    if (nextAuthState) {
      syncWeeklyPullLedgerV98(meAcc);
      meAcc.matchHistory = loadMatchHistoryV98();
      resumeActiveMatchIfPresentV98();
      auditBbLiveAutoReplacementV100({}, true);
    } else {
      meAcc.matchHistory = [];
    }
    bindEvents();
    runAutoRetireCheckV130();
    render();
    ensureViewerLoop();
    emitBbLiveStatusEventV100();
    function applyCloudAccountV154(serverAcc, updatedAtIso, toastMsg) {
      if (!serverAcc || typeof serverAcc !== "object" || !store || !store.accounts) return false;
      const curUid = store.currentUserId || (bridge && bridge.getCurrentUser ? bridge.getCurrentUser().userId : "");
      if (!curUid || curUid === "guest_preview") return false;
      const clean = JSON.parse(JSON.stringify(serverAcc));
      clean.userId = curUid;
      clean.isDefaultStarter = false;
      if (updatedAtIso) clean.updatedAt = updatedAtIso;
      store.accounts[curUid] = clean;
      try {
        const ok = sanitizeOwnerKeyV104(curUid);
        localStorage.setItem(getPerOwnerStoreKeyV104(ok), JSON.stringify(store));
      } catch (e) {}
      try {
        if (clean.bbLiveReg && typeof clean.bbLiveReg === "object") {
          const ok = sanitizeOwnerKeyV104(curUid);
          localStorage.setItem(getBbLiveRegKeyV100(ok), JSON.stringify(clean.bbLiveReg));
        }
      } catch (e) {}
      try {
        if (Array.isArray(clean.matchHistory)) {
          const ok = sanitizeOwnerKeyV104(curUid);
          localStorage.setItem(getHistoryStorageKeyV98(ok), JSON.stringify(clean.matchHistory));
        }
      } catch (e) {}
      cloudSyncLoadingV154 = false;
      cloudSyncErrorV154 = "";
      render();
      if (toastMsg) { try { showToast(toastMsg); } catch (eT) {} }
      return true;
    }
    function setCloudSyncStatusV154(loading, errMsg) {
      cloudSyncLoadingV154 = Boolean(loading);
      cloudSyncErrorV154 = String(errMsg || "");
      render();
    }
    return {
      render, getStore: () => store, getWedLiveClockState, getKstScheduleV98, syncWeeklyPullLedgerV98,
      openBbLiveFightTab: () => { activeSubTab = "fight"; render(); ensureViewerLoop(); },
      loadBbLiveRegV100, auditBbLiveAutoReplacementV100,
      enforceChampionRulesV156, isHealthyChampionLockedV156, normalizeFighterNameV122,
      normalizeFinishMethodV157, buildFinishCommentaryV157, recordH2hMatchV157, getH2hSummaryV157,
      applyCloudAccount: applyCloudAccountV154,
      setCloudSyncStatus: setCloudSyncStatusV154
    };
  }

  return { mount, getWedLiveClockState, mapElapsedToRound, getKstScheduleV98, getMediaDayStateKstV114, buildRichTimelineV96, buildViewerTimeline, getTimelineDurationSecV119, koParticleV119, syncWeeklyPullLedgerV98 };
});
