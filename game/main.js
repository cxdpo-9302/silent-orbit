// Silent Orbit — entry loop, WebAudio synth, shot mode setup, and lifecycle orchestration.

window.SilentOrbit = window.SilentOrbit || {};

function createSoundEngine() {
  let ctx = null;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
    } catch (e) {
      return null;
    }
    return ctx;
  }

  function tone(freqStart, freqEnd, duration, type, gainPeak, delay) {
    const audio = ensureContext();
    if (!audio) return;
    const t0 = audio.currentTime + (delay || 0);
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  return {
    unlock: function () {
      ensureContext();
    },
    play: function (kind) {
      if (kind === 'select') {
        tone(520, 660, 0.07, 'triangle', 0.045, 0);
      } else if (kind === 'launch') {
        tone(170, 92, 0.34, 'sawtooth', 0.04, 0);
        tone(340, 510, 0.22, 'sine', 0.035, 0.04);
      } else if (kind === 'arrive') {
        tone(440, 587, 0.14, 'sine', 0.05, 0);
        tone(587, 659, 0.18, 'triangle', 0.04, 0.1);
      } else if (kind === 'scan') {
        tone(480, 960, 0.26, 'sine', 0.055, 0);
        tone(720, 540, 0.22, 'triangle', 0.04, 0.16);
      } else if (kind === 'deep') {
        tone(220, 440, 0.36, 'sine', 0.06, 0);
        tone(330, 660, 0.40, 'triangle', 0.045, 0.08);
        tone(660, 880, 0.30, 'sine', 0.04, 0.2);
      } else if (kind === 'confirm') {
        tone(523, 523, 0.12, 'sine', 0.055, 0);
        tone(659, 659, 0.14, 'sine', 0.055, 0.1);
        tone(784, 1046, 0.26, 'triangle', 0.055, 0.2);
      } else if (kind === 'alert') {
        tone(310, 210, 0.24, 'sawtooth', 0.05, 0);
        tone(240, 150, 0.32, 'sawtooth', 0.05, 0.22);
      }
    },
  };
}

function parseQueryParams() {
  const params = new URLSearchParams(window.location.search || '');
  const seed = window.SilentOrbit.config.parseSeed(params.get('seed'));
  const rawShot = (params.get('shot') || '').trim().toLowerCase();
  const shot = window.SilentOrbit.config.SHOT_MODES[rawShot] ? rawShot : null;
  return { seed, shot };
}

function init(overrideSeed, overrideShot) {
  const query = parseQueryParams();
  const seed = overrideSeed !== undefined ? window.SilentOrbit.config.parseSeed(overrideSeed) : query.seed;
  const shot = overrideShot !== undefined ? overrideShot : query.shot;

  const canvas = document.getElementById('orbital-canvas');
  const ctx = canvas.getContext('2d');
  const ui = {
    sidebar: document.getElementById('sidebar'),
    fuelValue: document.getElementById('fuel-value'),
    fuelMax: document.getElementById('fuel-max'),
    fuelBar: document.getElementById('fuel-bar'),
    powerValue: document.getElementById('power-value'),
    powerCell: document.getElementById('power-cell'),
    locationBadge: document.getElementById('location-badge'),
    contextPanel: document.getElementById('context-panel'),
    logList: document.getElementById('log-list'),
    seedBadge: document.getElementById('seed-badge'),
    muteBtn: document.getElementById('mute-btn'),
  };

  const state = window.SilentOrbit.world.createInitialState(seed);
  if (shot) {
    window.SilentOrbit.world.applyShotMode(state, shot);
  }

  const sfx = createSoundEngine();

  const app = {
    canvas,
    ctx,
    ui,
    state,
    layout: null,
    lastFrameMs: 0,
    rafId: 0,
    audioUnlocked: false,

    unlockAudio: function () {
      if (app.state.muted || app.state.shotMode) return;
      app.audioUnlocked = true;
      sfx.unlock();
    },

    playSfx: function (kind) {
      if (app.state.muted || !app.audioUnlocked) return;
      sfx.play(kind);
    },

    toggleMute: function () {
      app.state.muted = !app.state.muted;
      if (!app.state.muted) {
        app.audioUnlocked = true;
        sfx.unlock();
        sfx.play('select');
      }
      app.refreshSidebar();
    },

    resize: function () {
      const stage = canvas.parentElement;
      const w = Math.max(320, Math.floor(stage.clientWidth));
      const h = Math.max(320, Math.floor(stage.clientHeight));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      app.layout = window.SilentOrbit.render.computeMapLayout(w, h, app.state.seed);
      app.draw();
    },

    refreshSidebar: function () {
      window.SilentOrbit.render.renderSidebar(app.state, app.ui);
    },

    draw: function () {
      if (!app.layout) return;
      window.SilentOrbit.render.drawMap(app.ctx, app.state, app.layout);
    },

    confirmFlight: function () {
      if (app.state.frozen || app.state.transit || app.state.ending) return;
      if (!app.state.selectedDest) return;
      const res = window.SilentOrbit.world.flyTo(app.state, app.state.selectedDest);
      if (res.ok) {
        app.playSfx('launch');
        app.refreshSidebar();
      }
    },

    triggerNormalScan: function () {
      if (app.state.frozen) return;
      const res = window.SilentOrbit.world.normalScan(app.state);
      if (res.ok) {
        app.playSfx(res.discoveryId === 'vesper_source' ? 'confirm' : 'scan');
        app.refreshSidebar();
      }
    },

    triggerDeepScan: function () {
      if (app.state.frozen) return;
      const res = window.SilentOrbit.world.deepScan(app.state);
      if (res.ok) {
        app.playSfx('deep');
        app.refreshSidebar();
      }
    },

    dismissScanReveal: function () {
      if (app.state.frozen) return;
      app.state.scanWave = null;
      app.playSfx('select');
      app.refreshSidebar();
    },

    newRun: function () {
      const currentMuted = app.state.muted;
      const fresh = window.SilentOrbit.world.createInitialState(app.state.seed);
      fresh.muted = currentMuted;
      app.state = fresh;
      app.layout = window.SilentOrbit.render.computeMapLayout(
        app.layout.width,
        app.layout.height,
        app.state.seed
      );
      app.playSfx('select');
      app.refreshSidebar();
      app.draw();
    },
  };

  window.SilentOrbit.input.bindInput(app);
  window.addEventListener('resize', function () { app.resize(); });

  app.resize();
  app.refreshSidebar();

  function frame(nowMs) {
    if (!app.lastFrameMs) app.lastFrameMs = nowMs;
    const dt = Math.min(0.05, Math.max(0, (nowMs - app.lastFrameMs) / 1000));
    app.lastFrameMs = nowMs;

    if (!app.state.frozen) {
      app.state.clock += dt;
      const step = window.SilentOrbit.world.stepTransit(app.state, dt);
      if (step.arrived) {
        app.playSfx(app.state.ending ? (app.state.ending.type === 'stranded' ? 'alert' : 'confirm') : 'arrive');
        app.refreshSidebar();
      } else if (step.scanFinished) {
        app.refreshSidebar();
      }
    }

    app.draw();
    app.rafId = window.requestAnimationFrame(frame);
  }

  app.rafId = window.requestAnimationFrame(frame);
  window.SilentOrbit.app = app;
  return app;
}

window.SilentOrbit.main = {
  parseQueryParams,
  init,
};

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { init(); });
  } else {
    init();
  }
}
