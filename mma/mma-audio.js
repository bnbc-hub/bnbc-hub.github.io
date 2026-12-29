/**
 * mma-audio.js (v115)
 * Web Audio API procedural sound engine for BNBC MMA Octagon
 * - No external MP3 dependencies
 * - Pink/brown noise + multi-bandpass formant filters (350Hz~1800Hz)
 * - Crowd murmur ambient bed + crowdLevel 0~4 roar swells (Lv.2 0.8s, Lv.3 1.8s, Lv.4 3.0s)
 * - Round-end / finish bell synthesizer
 * - Persistent mute/volume via localStorage
 * - 250ms high-speed (5x / 15x) trigger cooldown
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MMAAudioEngine = factory(root);
  }
})(typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : this), function (root) {
  "use strict";

  const STORAGE_KEY = "bnbc_mma_audio_prefs_v113";
  const FORMANT_FREQS = [420, 780, 1220, 1680]; // 350Hz ~ 1800Hz crowd vocal formants
  const ROAR_DURATIONS = {
    0: 0.4,
    1: 0.55,
    2: 0.8,
    3: 1.8,
    4: 3.0
  };
  const HIGH_SPEED_COOLDOWN_MS = 250;

  function safeLocalStorage() {
    try {
      if (root && root.localStorage) return root.localStorage;
      if (typeof localStorage !== "undefined") return localStorage;
    } catch (e) {}
    return null;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function loadPrefs() {
    const ls = safeLocalStorage();
    if (!ls) return { muted: false, volume: 0.65 };
    try {
      const raw = ls.getItem(STORAGE_KEY);
      if (!raw) return { muted: false, volume: 0.65 };
      const p = JSON.parse(raw);
      return {
        muted: Boolean(p.muted),
        volume: typeof p.volume === "number" && Number.isFinite(p.volume) ? clamp(p.volume, 0, 1) : 0.65
      };
    } catch (e) {
      return { muted: false, volume: 0.65 };
    }
  }

  function savePrefs(prefs) {
    const ls = safeLocalStorage();
    if (!ls) return;
    try {
      ls.setItem(STORAGE_KEY, JSON.stringify({
        muted: Boolean(prefs.muted),
        volume: clamp(Number(prefs.volume) || 0, 0, 1)
      }));
    } catch (e) {}
  }

  function getAudioContextCtor() {
    if (!root) return null;
    return root.AudioContext || root.webkitAudioContext || null;
  }

  const state = {
    prefs: loadPrefs(),
    ctx: null,
    masterGain: null,
    ambientGain: null,
    ambientSources: [],
    pinkBuffer: null,
    brownBuffer: null,
    activeRoars: [],
    lastRoarTimeMs: 0,
    lastBellTimeMs: 0,
    ambientRunning: false
  };

  function ensureContext() {
    if (state.ctx) return state.ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    try {
      state.ctx = new Ctor();
      state.masterGain = state.ctx.createGain();
      state.masterGain.gain.setValueAtTime(state.prefs.muted ? 0 : state.prefs.volume, state.ctx.currentTime);
      state.masterGain.connect(state.ctx.destination);
      return state.ctx;
    } catch (e) {
      return null;
    }
  }

  function createNoiseBuffers(ctx) {
    if (state.pinkBuffer && state.brownBuffer) return;
    const sampleRate = ctx.sampleRate || 44100;
    const length = sampleRate * 4;

    // Pink noise (Voss-McCartney approximation)
    const pink = ctx.createBuffer(1, length, sampleRate);
    const pData = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
      b6 = white * 0.115926;
    }
    state.pinkBuffer = pink;

    // Brown noise (integrated white noise for low arena rumble)
    const brown = ctx.createBuffer(1, length, sampleRate);
    const rData = brown.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      rData[i] = clamp(lastOut * 2.5, -1, 1);
    }
    state.brownBuffer = brown;
  }

  function buildFormantBus(ctx, destination) {
    const input = ctx.createGain();
    FORMANT_FREQS.forEach((freq, idx) => {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(freq, ctx.currentTime);
      bp.Q.setValueAtTime(idx === 0 ? 1.4 : 2.1, ctx.currentTime);
      const bandGain = ctx.createGain();
      bandGain.gain.setValueAtTime(idx === 0 ? 0.34 : idx === 1 ? 0.42 : idx === 2 ? 0.28 : 0.18, ctx.currentTime);
      input.connect(bp);
      bp.connect(bandGain);
      bandGain.connect(destination);
    });
    return input;
  }

  function stopActiveRoars() {
    while (state.activeRoars.length > 0) {
      const node = state.activeRoars.pop();
      try {
        if (node && node.gain && state.ctx) {
          node.gain.gain.cancelScheduledValues(state.ctx.currentTime);
          node.gain.gain.setValueAtTime(0, state.ctx.currentTime);
        }
        if (node && node.src) node.src.stop(0);
      } catch (e) {}
    }
  }

  function applyMasterGainImmediate() {
    if (!state.ctx || !state.masterGain) return;
    const now = state.ctx.currentTime;
    const target = state.prefs.muted ? 0 : state.prefs.volume;
    try {
      state.masterGain.gain.cancelScheduledValues(now);
      state.masterGain.gain.setValueAtTime(target, now);
    } catch (e) {}
  }

  function unlock() {
    const ctx = ensureContext();
    if (!ctx) return false;
    if (ctx.state === "suspended" && typeof ctx.resume === "function") {
      ctx.resume().catch(function () {});
    }
    createNoiseBuffers(ctx);
    return true;
  }

  function startAmbient() {
    if (state.prefs.muted) return false;
    const ctx = ensureContext();
    if (!ctx || state.ambientRunning) return Boolean(ctx);
    createNoiseBuffers(ctx);

    const ambGain = ctx.createGain();
    ambGain.gain.setValueAtTime(0.16, ctx.currentTime);
    ambGain.connect(state.masterGain);
    state.ambientGain = ambGain;

    const formantIn = buildFormantBus(ctx, ambGain);

    const pinkSrc = ctx.createBufferSource();
    pinkSrc.buffer = state.pinkBuffer;
    pinkSrc.loop = true;
    pinkSrc.connect(formantIn);
    pinkSrc.start(0);

    const brownSrc = ctx.createBufferSource();
    brownSrc.buffer = state.brownBuffer;
    brownSrc.loop = true;
    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = "lowpass";
    lowFilter.frequency.setValueAtTime(340, ctx.currentTime);
    const brownGain = ctx.createGain();
    brownGain.gain.setValueAtTime(0.28, ctx.currentTime);
    brownSrc.connect(lowFilter);
    lowFilter.connect(brownGain);
    brownGain.connect(ambGain);
    brownSrc.start(0);

    state.ambientSources = [pinkSrc, brownSrc];
    state.ambientRunning = true;
    return true;
  }

  function stopAmbient() {
    while (state.ambientSources.length > 0) {
      const s = state.ambientSources.pop();
      try { s.stop(0); } catch (e) {}
      try { s.disconnect(); } catch (e) {}
    }
    state.ambientRunning = false;
    if (state.ambientGain) {
      try {
        if (state.ctx) {
          state.ambientGain.gain.cancelScheduledValues(state.ctx.currentTime);
          state.ambientGain.gain.setValueAtTime(0, state.ctx.currentTime);
        }
        state.ambientGain.disconnect();
      } catch (e) {}
    }
    state.ambientGain = null;
  }

  function triggerCrowd(level, opts) {
    const lv = clamp(Math.round(Number(level) || 0), 0, 4);
    if (state.prefs.muted || state.prefs.volume <= 0) {
      return { played: false, reason: "MUTED", level: lv };
    }
    const speed = opts && typeof opts.speed === "number" ? opts.speed : 1;
    const nowMs = Date.now();
    if (speed >= 5 && (nowMs - state.lastRoarTimeMs) < HIGH_SPEED_COOLDOWN_MS) {
      return { played: false, reason: "COOLDOWN", level: lv, cooldownMs: HIGH_SPEED_COOLDOWN_MS };
    }
    state.lastRoarTimeMs = nowMs;

    const ctx = ensureContext();
    if (!ctx) {
      return { played: false, reason: "NO_WEB_AUDIO", level: lv };
    }
    if (ctx.state === "suspended" && typeof ctx.resume === "function") {
      ctx.resume().catch(function () {});
    }
    createNoiseBuffers(ctx);

    const dur = ROAR_DURATIONS[lv] || 0.8;
    const peak = lv === 0 ? 0.08 : lv === 1 ? 0.16 : lv === 2 ? 0.34 : lv === 3 ? 0.56 : 0.78;
    const now = ctx.currentTime;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(peak, now + Math.min(0.28, dur * 0.25));
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);
    env.connect(state.masterGain);

    const bus = buildFormantBus(ctx, env);
    const src = ctx.createBufferSource();
    src.buffer = lv >= 3 ? state.pinkBuffer : state.brownBuffer;
    src.loop = true;
    src.connect(bus);
    src.start(now);
    src.stop(now + dur + 0.04);

    const record = { src, gain: env, bus };
    state.activeRoars.push(record);
    src.onended = function () {
      const idx = state.activeRoars.indexOf(record);
      if (idx !== -1) state.activeRoars.splice(idx, 1);
      try { src.disconnect(); } catch (e) {}
      try { bus.disconnect(); } catch (e) {}
      try { env.disconnect(); } catch (e) {}
    };
    if (state.activeRoars.length > 6) {
      const old = state.activeRoars.shift();
      try { old.src.stop(0); } catch (e) {}
      try { old.src.disconnect(); } catch (e) {}
      try { if (old.bus) old.bus.disconnect(); } catch (e) {}
      try { if (old.gain) old.gain.disconnect(); } catch (e) {}
    }

    if (lv >= 4 && opts && opts.withBell) {
      playBell("FINISH");
    }

    return { played: true, level: lv, durationSec: dur };
  }

  function playBell(kind) {
    if (state.prefs.muted || state.prefs.volume <= 0) {
      return { played: false, reason: "MUTED" };
    }
    const nowMs = Date.now();
    if (nowMs - state.lastBellTimeMs < 180) {
      return { played: false, reason: "COOLDOWN" };
    }
    state.lastBellTimeMs = nowMs;

    const ctx = ensureContext();
    if (!ctx) return { played: false, reason: "NO_WEB_AUDIO" };
    if (ctx.state === "suspended" && typeof ctx.resume === "function") {
      ctx.resume().catch(function () {});
    }

    const strikes = kind === "FINISH" ? 3 : 1;
    const now = ctx.currentTime;
    for (let s = 0; s < strikes; s++) {
      const start = now + s * 0.22;
      [620, 1245, 1890].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx === 0 ? "triangle" : "sine";
        osc.frequency.setValueAtTime(freq, start);
        const amp = idx === 0 ? 0.28 : idx === 1 ? 0.14 : 0.07;
        g.gain.setValueAtTime(amp, start);
        g.gain.exponentialRampToValueAtTime(0.0008, start + 0.95);
        osc.connect(g);
        g.connect(state.masterGain);
        osc.onended = function () {
          try { osc.disconnect(); } catch (e) {}
          try { g.disconnect(); } catch (e) {}
        };
        osc.start(start);
        osc.stop(start + 1.0);
      });
    }
    return { played: true, kind: kind || "ROUND_END", strikes };
  }


  function playFoulAlert(isDeduction = false) {
    if (state.prefs.muted || state.prefs.volume <= 0) {
      return { played: false, reason: "MUTED", isDeduction: Boolean(isDeduction) };
    }
    const ctx = ensureContext();
    if (!ctx) return { played: false, reason: "NO_CTX", isDeduction: Boolean(isDeduction) };
    const now = ctx.currentTime;
    try {
      // Referee short stop tone
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = isDeduction ? "sawtooth" : "triangle";
      osc.frequency.setValueAtTime(isDeduction ? 620 : 880, now);
      osc.frequency.exponentialRampToValueAtTime(isDeduction ? 310 : 660, now + 0.22);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(g);
      g.connect(state.masterGain || ctx.destination);
      osc.start(now);
      osc.stop(now + 0.30);
      // Crowd murmur / boo burst
      triggerCrowd(isDeduction ? 3 : 2, { speed: 1 });
      return { played: true, isDeduction: Boolean(isDeduction) };
    } catch (e) {
      return { played: false, reason: "ERR", isDeduction: Boolean(isDeduction) };
    }
  }

  function setMuted(flag) {
    state.prefs.muted = Boolean(flag);
    savePrefs(state.prefs);
    applyMasterGainImmediate();
    if (state.prefs.muted) {
      stopActiveRoars();
      stopAmbient();
    }
    return state.prefs.muted;
  }

  function isMuted() {
    return Boolean(state.prefs.muted);
  }

  function setVolume(vol) {
    state.prefs.volume = clamp(Number(vol) || 0, 0, 1);
    savePrefs(state.prefs);
    applyMasterGainImmediate();
    return state.prefs.volume;
  }

  function getVolume() {
    return state.prefs.volume;
  }

  function getStatus() {
    return {
      muted: state.prefs.muted,
      volume: state.prefs.volume,
      ambientRunning: state.ambientRunning,
      hasAudioContext: Boolean(getAudioContextCtor()),
      storageKey: STORAGE_KEY,
      formantFreqs: FORMANT_FREQS.slice(),
      roarDurations: Object.assign({}, ROAR_DURATIONS),
      highSpeedCooldownMs: HIGH_SPEED_COOLDOWN_MS
    };
  }

  return {
    STORAGE_KEY,
    FORMANT_FREQS,
    ROAR_DURATIONS,
    HIGH_SPEED_COOLDOWN_MS,
    unlock,
    startAmbient,
    stopAmbient,
    triggerCrowd,
    playBell,
    playFoulAlert,
    setMuted,
    isMuted,
    setVolume,
    getVolume,
    getStatus
  };
});
