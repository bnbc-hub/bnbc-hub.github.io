/*!
 * BNBC Octagon VFX Engine v237
 * Lightweight 60fps Canvas 2D effects registry (31 presets, zero innerHTML, particle cap <= 180)
 * Shared by: 평소 스파링 / BB 스파링 / BB LIVE
 */
(function (global) {
  "use strict";

  const MAX_PARTICLES = 180;
  const MAX_RINGS = 24;
  const MAX_FLASHES = 6;
  const MAX_DT = 0.05;

  const FX_REGISTRY = {
    // 1. 타격 계열 (8종)
    jab_spark:            { category: "strike",    label: "잽 스냅 스파크",       color: "#f8fafc", accent: "#38bdf8", durationMs: 260, particleCount: 8,  ring: false, shape: "spark" },
    hook_arc:             { category: "strike",    label: "훅 아크 트레일",       color: "#fbbf24", accent: "#f97316", durationMs: 360, particleCount: 12, ring: true,  shape: "arc" },
    uppercut_streak:      { category: "strike",    label: "어퍼컷 라이징 스트릭", color: "#fde047", accent: "#ef4444", durationMs: 420, particleCount: 14, ring: true,  shape: "rise" },
    headkick_fan:         { category: "strike",    label: "헤드킥 부채꼴 잔상",   color: "#fb923c", accent: "#dc2626", durationMs: 460, particleCount: 16, ring: true,  shape: "arc" },
    spinning_vortex:      { category: "strike",    label: "스피닝 백피스트 소용돌이", color: "#a78bfa", accent: "#f59e0b", durationMs: 500, particleCount: 18, ring: true, shape: "vortex" },
    flying_knee_flash:    { category: "strike",    label: "플라잉 니 상승 섬광",  color: "#fef08a", accent: "#f43f5e", durationMs: 520, particleCount: 18, ring: true,  shape: "rise" },
    elbow_cut_spark:      { category: "strike",    label: "엘보 컷 스파크",       color: "#f87171", accent: "#fef2f2", durationMs: 380, particleCount: 14, ring: false, shape: "slash" },
    body_shock_wave:      { category: "strike",    label: "바디샷 충격 파동",     color: "#f59e0b", accent: "#fde68a", durationMs: 440, particleCount: 10, ring: true,  shape: "ring" },

    // 2. 방어/카운터 계열 (5종)
    just_guard_ring:      { category: "defense",   label: "저스트 가드 실드 링",  color: "#60a5fa", accent: "#e0f2fe", durationMs: 380, particleCount: 10, ring: true,  shape: "ring" },
    slip_afterimage:      { category: "defense",   label: "슬립/위빙 잔상",       color: "#93c5fd", accent: "#cbd5e1", durationMs: 340, particleCount: 8,  ring: false, shape: "ghost" },
    check_kick_spark:     { category: "defense",   label: "체크 킥 스파크",       color: "#e2e8f0", accent: "#fbbf24", durationMs: 320, particleCount: 10, ring: false, shape: "spark" },
    counter_cross_flash:  { category: "defense",   label: "카운터 크로스 섬광",   color: "#fde047", accent: "#38bdf8", durationMs: 480, particleCount: 16, ring: true,  shape: "slash" },
    parry_ring:           { category: "defense",   label: "패링 링",              color: "#34d399", accent: "#d1fae5", durationMs: 350, particleCount: 9,  ring: true,  shape: "ring" },

    // 3. 그래플링/서브미션 계열 (6종)
    td_slam_wave:         { category: "grapple",   label: "테이크다운 슬램 충격파", color: "#d6d3d1", accent: "#f59e0b", durationMs: 560, particleCount: 18, ring: true, shape: "dust" },
    double_leg_dust:      { category: "grapple",   label: "더블렉 돌진 먼지",     color: "#cbd5e1", accent: "#94a3b8", durationMs: 420, particleCount: 12, ring: false, shape: "dust" },
    clinch_pressure_ring: { category: "grapple",   label: "케이지 클린치 압박 링", color: "#fb923c", accent: "#fed7aa", durationMs: 480, particleCount: 8,  ring: true,  shape: "ring" },
    mount_gnp_dust:       { category: "grapple",   label: "마운트 파운딩 버스트", color: "#fca5a5", accent: "#d6d3d1", durationMs: 420, particleCount: 14, ring: true,  shape: "dust" },
    sub_lock_aura:        { category: "grapple",   label: "서브미션 락 오라",     color: "#c084fc", accent: "#fbbf24", durationMs: 650, particleCount: 16, ring: true,  shape: "vortex" },
    tapout_pulse_ring:    { category: "grapple",   label: "탭아웃 심박 링",       color: "#f472b6", accent: "#fde68a", durationMs: 700, particleCount: 12, ring: true,  shape: "ring" },

    // 4. 감정/상태 계열 (6종)
    rage_fire_aura:          { category: "state",  label: "RAGE MODE 붉은 화염 오라", color: "#ef4444", accent: "#f97316", durationMs: 750, particleCount: 18, ring: true, shape: "rise" },
    low_stam_sweat_vignette: { category: "state",  label: "저체력 땀방울+비네트",     color: "#38bdf8", accent: "#0f172a", durationMs: 600, particleCount: 10, ring: false, shape: "sweat" },
    combo_gold_spark:        { category: "state",  label: "연타 콤보 황금 스파크",    color: "#fbbf24", accent: "#fef08a", durationMs: 440, particleCount: 16, ring: true, shape: "spark" },
    momentum_rise_aura:      { category: "state",  label: "모멘텀 업 상승 기운",      color: "#22d3ee", accent: "#fde047", durationMs: 520, particleCount: 14, ring: true, shape: "rise" },
    groggy_dizzy_ring:       { category: "state",  label: "출혈/그로기 디지 링",      color: "#facc15", accent: "#ef4444", durationMs: 680, particleCount: 10, ring: true, shape: "vortex" },
    recovery_mint_wave:      { category: "state",  label: "회복 브레스 민트 웨이브",  color: "#34d399", accent: "#a7f3d0", durationMs: 560, particleCount: 10, ring: true, shape: "ring" },

    // 5. 경기/연출 계열 (6종)
    round_bell_flash:        { category: "arena",  label: "라운드 시작 벨 플래시",    color: "#fef08a", accent: "#ffffff", durationMs: 380, particleCount: 12, ring: true,  shape: "ring" },
    crowd_flashbulb:         { category: "arena",  label: "관중석 카메라 플래시벌브",  color: "#ffffff", accent: "#fef9c3", durationMs: 320, particleCount: 10, ring: false, shape: "spark" },
    ko_black_gold_shockwave: { category: "arena",  label: "KO/TKO 블랙&골드 쇼크웨이브", color: "#fbbf24", accent: "#111827", durationMs: 900, particleCount: 24, ring: true, shape: "ring" },
    title_spotlight_duotone: { category: "arena",  label: "타이틀전 금·적 스포트라이트", color: "#fbbf24", accent: "#dc2626", durationMs: 850, particleCount: 16, ring: true, shape: "rise" },
    victory_confetti:        { category: "arena",  label: "승리 콘페티/황금 분진",    color: "#fde047", accent: "#ef4444", durationMs: 1400, particleCount: 26, ring: false, shape: "confetti" },
    signature_slash_glow:    { category: "arena",  label: "시그니처 전용 슬래시+글로우", color: "#fde047", accent: "#ef4444", durationMs: 900, particleCount: 24, ring: true, shape: "slash" }
  };

  const state = {
    particles: [],
    rings: [],
    flashes: [],
    banner: null,
    hitstopRemain: 0,
    shakeRemain: 0,
    shakeIntensity: 0,
    totalTriggered: 0,
    lastType: ""
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function listFx() {
    return Object.keys(FX_REGISTRY).map(function (k) {
      return Object.assign({ id: k }, FX_REGISTRY[k]);
    });
  }

  function pushParticle(p) {
    if (state.particles.length >= MAX_PARTICLES) {
      state.particles.shift();
    }
    state.particles.push(p);
  }

  function pushRing(r) {
    if (state.rings.length >= MAX_RINGS) state.rings.shift();
    state.rings.push(r);
  }

  function pushFlash(f) {
    if (state.flashes.length >= MAX_FLASHES) state.flashes.shift();
    state.flashes.push(f);
  }

  function trigger(type, opts) {
    const spec = FX_REGISTRY[type];
    if (!spec) return false;
    const o = opts || {};
    const x = Number.isFinite(o.x) ? o.x : 380;
    const y = Number.isFinite(o.y) ? o.y : 225;
    const lifeSec = Math.max(0.18, (o.durationMs || spec.durationMs) / 1000);
    const count = Math.min(28, Math.max(1, Math.round(o.count || spec.particleCount)));
    const mainColor = o.color || spec.color;
    const accentColor = o.accent || spec.accent;

    state.totalTriggered++;
    state.lastType = type;

    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = spec.shape === "confetti"
        ? (60 + Math.random() * 140)
        : (spec.shape === "rise" ? (45 + Math.random() * 110) : (55 + Math.random() * 185));
      let vx = Math.cos(ang) * spd;
      let vy = Math.sin(ang) * spd;
      if (spec.shape === "rise") vy = -Math.abs(vy) - 45;
      if (spec.shape === "confetti") vy = -80 - Math.random() * 120;
      if (spec.shape === "sweat") { vx *= 0.45; vy = -25 + Math.random() * 65; }
      pushParticle({
        x: spec.shape === "confetti" ? (120 + Math.random() * 520) : x + (Math.random() - 0.5) * 14,
        y: spec.shape === "confetti" ? (20 + Math.random() * 60) : y + (Math.random() - 0.5) * 14,
        vx: vx,
        vy: vy,
        size: spec.shape === "confetti" ? (4 + Math.random() * 4) : (2 + Math.random() * 3.8),
        color: (i % 2 === 0) ? mainColor : accentColor,
        life: lifeSec * (0.65 + Math.random() * 0.45),
        maxLife: lifeSec,
        shape: spec.shape,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10
      });
    }

    if (spec.ring || o.ring) {
      pushRing({
        x: x,
        y: y,
        r: o.startRadius || 12,
        maxR: o.maxRadius || (type === "ko_black_gold_shockwave" ? 190 : 108),
        color: mainColor,
        accent: accentColor,
        life: lifeSec,
        maxLife: lifeSec,
        lineWidth: (type === "ko_black_gold_shockwave" || type === "signature_slash_glow") ? 5 : 2.8
      });
    }

    if (type === "crowd_flashbulb" || type === "round_bell_flash" || type === "counter_cross_flash" || type === "signature_slash_glow" || type === "ko_black_gold_shockwave") {
      pushFlash({
        color: type === "ko_black_gold_shockwave" ? "#fbbf24" : mainColor,
        alpha: type === "crowd_flashbulb" ? 0.24 : 0.30,
        life: 0.24,
        maxLife: 0.24
      });
    }

    if (o.shake) {
      state.shakeRemain = Math.max(state.shakeRemain, Number(o.shakeMs || 220) / 1000);
      state.shakeIntensity = Math.max(state.shakeIntensity, Number(o.shake || 5));
    }
    return true;
  }

  function triggerSignature(opts) {
    const o = opts || {};
    const fighterName = String(o.fighterName || "FIGHTER");
    const moveName = String(o.moveName || "SIGNATURE MOVE");
    const accent = o.accent || "#ef4444";
    const x = Number.isFinite(o.x) ? o.x : 380;
    const y = Number.isFinite(o.y) ? o.y : 225;

    trigger("signature_slash_glow", { x: x, y: y, color: "#fde047", accent: accent, shake: 7.5, shakeMs: 280 });
    trigger("crowd_flashbulb", { x: x, y: y });
    state.hitstopRemain = Math.max(state.hitstopRemain, clamp(Number(o.hitstopMs || 55), 40, 70) / 1000);
    triggerImpact(o.targetSide || "B", 1.25);
    state.banner = {
      text: "★ SIGNATURE · " + fighterName + " — " + moveName + "!",
      sub: o.sub || "고유 시그니처 기술 발동!",
      accent: accent,
      life: 1.6,
      maxLife: 1.6
    };
    return true;
  }

  function triggerFromEvent(ev, meta) {
    if (!ev) return false;
    const m = meta || {};
    const x = Number.isFinite(m.x) ? m.x : 380;
    const y = Number.isFinite(m.y) ? m.y : 225;
    if (ev.isSig || ev.kind === "sig") {
      return triggerSignature({
        fighterName: m.fighterName || ev.actorName || "FIGHTER",
        moveName: m.moveName || ev.moveName || "시그니처",
        x: x,
        y: y
      });
    }
    const txt = String(ev.text || "");
    if (/KO|TKO|다운|쓰러지/i.test(txt)) return trigger("ko_black_gold_shockwave", { x: x, y: y, shake: 8, shakeMs: 320 });
    if (/탭아웃|SUB|초크|암바/i.test(txt)) return trigger("sub_lock_aura", { x: x, y: y });
    if (/테이크다운|슬램/i.test(txt)) return trigger("td_slam_wave", { x: x, y: y, shake: 5, shakeMs: 180 });
    if (/클린치/i.test(txt)) return trigger("clinch_pressure_ring", { x: x, y: y });
    if (/파운딩|마운트/i.test(txt)) return trigger("mount_gnp_dust", { x: x, y: y });
    if (/카운터/i.test(txt)) return trigger("counter_cross_flash", { x: x, y: y, shake: 4, shakeMs: 140 });
    if (/가드|방어|막아/i.test(txt)) return trigger("just_guard_ring", { x: x, y: y });
    if (/슬립|회피|피했/i.test(txt)) return trigger("slip_afterimage", { x: x, y: y });
    if (/체크/i.test(txt)) return trigger("check_kick_spark", { x: x, y: y });
    if (/플라잉 니|니킥/i.test(txt)) return trigger("flying_knee_flash", { x: x, y: y, shake: 5, shakeMs: 160 });
    if (/스피닝|백피스트/i.test(txt)) return trigger("spinning_vortex", { x: x, y: y });
    if (/헤드킥|하이킥/i.test(txt)) return trigger("headkick_fan", { x: x, y: y, shake: 4, shakeMs: 140 });
    if (/엘보/i.test(txt)) return trigger("elbow_cut_spark", { x: x, y: y });
    if (/어퍼컷/i.test(txt)) return trigger("uppercut_streak", { x: x, y: y });
    if (/바디/i.test(txt)) return trigger("body_shock_wave", { x: x, y: y });
    if (/훅/i.test(txt)) return trigger("hook_arc", { x: x, y: y });
    if (/RAGE|분노/i.test(txt)) return trigger("rage_fire_aura", { x: x, y: y });
    return trigger("jab_spark", { x: x, y: y });
  }


  // === v237 60fps Dynamic Motion Physics (ease-out / spring / zoom pulse / squash & stretch) ===
  const motionState = {
    t: 0,
    zoom: 1,
    zoomTarget: 1,
    zoomVel: 0,
    recoilA: 0,
    recoilB: 0,
    velA: 0,
    velB: 0,
    squashA: 1,
    squashB: 1,
    attackPhaseA: 0,
    attackPhaseB: 0,
    shadowScaleA: 1,
    shadowScaleB: 1,
    breathA: 0,
    breathB: 0,
    bobA: 0,
    bobB: 0
  };

  function easeOutCubic(x) {
    const t = clamp(x, 0, 1);
    return 1 - Math.pow(1 - t, 3);
  }

  function triggerImpact(side, power) {
    const p = clamp(Number(power) || 0.6, 0.2, 1.5);
    motionState.zoomTarget = 1 + 0.032 * p;
    if (side === "A" || side === "red") {
      motionState.velA += 14 * p;
      motionState.squashA = 1 - 0.14 * Math.min(1, p);
      motionState.attackPhaseB = 1.0;
    } else {
      motionState.velB += 14 * p;
      motionState.squashB = 1 - 0.14 * Math.min(1, p);
      motionState.attackPhaseA = 1.0;
    }
  }

  function stepMotion(rawDt) {
    const dt = (Number.isFinite(rawDt) && rawDt > 0) ? Math.min(MAX_DT, rawDt) : 0;
    if (dt <= 0) return motionState;
    motionState.t += dt;
    // Breathing & footwork bounce (zero allocations)
    motionState.breathA = Math.sin(motionState.t * 3.1) * 1.4;
    motionState.breathB = Math.sin(motionState.t * 3.1 + 1.4) * 1.4;
    motionState.bobA = Math.abs(Math.sin(motionState.t * 6.2)) * 2.1;
    motionState.bobB = Math.abs(Math.sin(motionState.t * 6.2 + 1.1)) * 2.1;
    // Spring camera zoom pulse back to 1.0
    const zForce = (motionState.zoomTarget - motionState.zoom) * 120;
    motionState.zoomVel = (motionState.zoomVel + zForce * dt) * Math.pow(0.08, dt);
    motionState.zoom = clamp(motionState.zoom + motionState.zoomVel * dt, 0.99, 1.06);
    motionState.zoomTarget += (1.0 - motionState.zoomTarget) * Math.min(1, dt * 8);
    // Knockback/recoil springs
    const damp = Math.pow(0.04, dt);
    motionState.velA = (motionState.velA - motionState.recoilA * 90 * dt) * damp;
    motionState.recoilA = clamp(motionState.recoilA + motionState.velA * dt, -18, 22);
    motionState.velB = (motionState.velB - motionState.recoilB * 90 * dt) * damp;
    motionState.recoilB = clamp(motionState.recoilB + motionState.velB * dt, -18, 22);
    // Squash & stretch recovery
    motionState.squashA += (1 - motionState.squashA) * Math.min(1, dt * 14);
    motionState.squashB += (1 - motionState.squashB) * Math.min(1, dt * 14);
    // Attack phase wind-up -> snap -> follow-through decay
    motionState.attackPhaseA = Math.max(0, motionState.attackPhaseA - dt * 3.6);
    motionState.attackPhaseB = Math.max(0, motionState.attackPhaseB - dt * 3.6);
    // Grounded dynamic shadow scale
    motionState.shadowScaleA = clamp(1 - motionState.bobA * 0.04, 0.85, 1.05);
    motionState.shadowScaleB = clamp(1 - motionState.bobB * 0.04, 0.85, 1.05);
    return motionState;
  }

  function getMotionState() {
    return motionState;
  }

  function step(rawDt) {
    const dt = (Number.isFinite(rawDt) && rawDt > 0) ? Math.min(MAX_DT, rawDt) : 0;
    if (dt <= 0) return;
    stepMotion(dt);

    if (state.hitstopRemain > 0) {
      state.hitstopRemain = Math.max(0, state.hitstopRemain - dt);
    }
    if (state.shakeRemain > 0) {
      state.shakeRemain = Math.max(0, state.shakeRemain - dt);
      if (state.shakeRemain === 0) state.shakeIntensity = 0;
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      if (p.life <= 0) { state.particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.shape === "confetti" || p.shape === "sweat") p.vy += 260 * dt;
      else if (p.shape === "dust") { p.vx *= 0.94; p.vy *= 0.94; }
      else { p.vx *= 0.96; p.vy *= 0.96; }
      p.rot += p.vRot * dt;
    }

    for (let i = state.rings.length - 1; i >= 0; i--) {
      const r = state.rings[i];
      r.life -= dt;
      if (r.life <= 0) { state.rings.splice(i, 1); continue; }
      const prog = 1 - (r.life / r.maxLife);
      r.r = 12 + (r.maxR - 12) * prog;
    }

    for (let i = state.flashes.length - 1; i >= 0; i--) {
      const f = state.flashes[i];
      f.life -= dt;
      if (f.life <= 0) state.flashes.splice(i, 1);
    }

    if (state.banner) {
      state.banner.life -= dt;
      if (state.banner.life <= 0) state.banner = null;
    }
  }

  function render(ctx, width, height) {
    if (!ctx) return;
    const w = width || 760;
    const h = height || 420;

    ctx.save();
    if (motionState.zoom > 1.001) {
      ctx.translate(w / 2, h / 2);
      ctx.scale(motionState.zoom, motionState.zoom);
      ctx.translate(-w / 2, -h / 2);
    }
    if (state.shakeRemain > 0 && state.shakeIntensity > 0) {
      const ox = (Math.random() - 0.5) * 2 * state.shakeIntensity;
      const oy = (Math.random() - 0.5) * 2 * state.shakeIntensity;
      ctx.translate(ox, oy);
    }

    // Rings
    for (let i = 0; i < state.rings.length; i++) {
      const r = state.rings[i];
      const alpha = clamp(r.life / r.maxLife, 0, 1);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = alpha * 0.78;
      ctx.lineWidth = r.lineWidth;
      ctx.stroke();
    }

    // Particles
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.shape === "confetti" || p.shape === "slash") {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Screen flashes
    for (let i = 0; i < state.flashes.length; i++) {
      const f = state.flashes[i];
      ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1) * f.alpha;
      ctx.fillStyle = f.color;
      ctx.fillRect(0, 0, w, h);
    }

    // Signature cut-in banner (1.6s slide in/out)
    if (state.banner) {
      const b = state.banner;
      const elapsed = b.maxLife - b.life;
      const slideIn = clamp(elapsed / 0.16, 0, 1);
      const slideOut = clamp(b.life / 0.22, 0, 1);
      const alpha = Math.min(slideIn, slideOut);
      const bh = 42;
      const bw = Math.min(w - 32, 520);
      const bx = (w - bw) / 2;
      const by = 16 - (1 - slideIn) * 28;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(11, 17, 32, 0.94)";
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = b.accent || "#ef4444";
      ctx.fillRect(bx, by, 6, bh);
      ctx.fillStyle = "#fde047";
      ctx.font = "900 14px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(b.text, bx + bw / 2, by + bh / 2);
    }

    ctx.restore();
  }

  function clear() {
    state.particles.length = 0;
    state.rings.length = 0;
    state.flashes.length = 0;
    state.banner = null;
    state.hitstopRemain = 0;
    state.shakeRemain = 0;
    state.shakeIntensity = 0;
  }

  function getStats() {
    return {
      fxCount: Object.keys(FX_REGISTRY).length,
      maxParticles: MAX_PARTICLES,
      activeParticles: state.particles.length,
      activeRings: state.rings.length,
      hitstopActive: state.hitstopRemain > 0,
      bannerActive: Boolean(state.banner),
      totalTriggered: state.totalTriggered,
      lastType: state.lastType
    };
  }

  global.BNBC_OCTAGON_FX = {
    FX_REGISTRY: FX_REGISTRY,
    MAX_PARTICLES: MAX_PARTICLES,
    listFx: listFx,
    trigger: trigger,
    triggerSignature: triggerSignature,
    triggerFromEvent: triggerFromEvent,
    step: step,
    render: render,
    clear: clear,
    getStats: getStats,
    motion: { easeOutCubic: easeOutCubic, triggerImpact: triggerImpact, step: stepMotion, getState: getMotionState }
  };
})(typeof window !== "undefined" ? window : globalThis);
