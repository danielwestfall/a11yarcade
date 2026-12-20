// Street Sprint sounds, built on the arena kit's synth so the Arcade's mute and volume apply.
// The engine hum follows your speed. Obstacle warnings beep from the lane they are in, faster as
// they get close, and higher when they are in your lane.
import { createArenaAudio } from '../../arena/audio';

export function createSprintAudio() {
  const base = createArenaAudio();
  const { tone } = base;
  let engine = null;

  function engineStart() {
    if (engine) return;
    const bus = base.bus();
    if (!bus) return;
    const { ctx, out } = bus;
    const os = ctx.createOscillator();
    const os2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    os.type = 'sawtooth';
    os2.type = 'square';
    lp.type = 'lowpass';
    lp.frequency.value = 500;
    g.gain.value = 0.0001;
    os.connect(lp); os2.connect(lp); lp.connect(g); g.connect(out);
    os.start(); os2.start();
    engine = { ctx, os, os2, lp, g };
  }

  return {
    ...base,
    engineStart,
    // v: meters per second. on: false fades it out.
    engineSet(v, { nitro = false, on = true } = {}) {
      if (on) engineStart();
      if (!engine) return;
      const t = engine.ctx.currentTime;
      const f = 45 + Math.max(0, v) * 2.1;
      engine.os.frequency.setTargetAtTime(f, t, 0.08);
      engine.os2.frequency.setTargetAtTime(f / 2, t, 0.08);
      engine.lp.frequency.setTargetAtTime(nitro ? 1600 : 500 + v * 10, t, 0.1);
      engine.g.gain.setTargetAtTime(on ? 0.045 : 0.0001, t, 0.15);
    },
    engineStop() {
      if (!engine) return;
      try { engine.os.stop(); engine.os2.stop(); } catch { /* ignore */ }
      engine = null;
    },
    // An obstacle ahead. pan: -1 left .. 1 right. near 0..1. mine: it is in your lane.
    warn(pan, near, mine) {
      tone({ f: mine ? 990 : 560, t: 0.06, v: 0.05 + 0.12 * near, pan, type: mine ? 'square' : 'triangle', lp: 3000 });
    },
    lane(pan) { tone({ f: 700, f2: 900, t: 0.06, v: 0.08, pan, type: 'triangle' }); },
    edge() { tone({ f: 150, t: 0.08, v: 0.12, type: 'square', lp: 600 }); },
    crash(pan = 0) { tone({ f: 200, f2: 60, t: 0.35, v: 0.22, pan, type: 'sawtooth', lp: 900 }); tone({ f: 90, t: 0.2, v: 0.2, pan, type: 'square', lp: 400, delay: 0.03 }); },
    nitro() { tone({ f: 300, f2: 1400, t: 0.5, v: 0.14, type: 'sawtooth', lp: 2500 }); },
    whoosh(pan = 0) { tone({ f: 900, f2: 300, t: 0.3, v: 0.08, pan, type: 'sawtooth', lp: 1200 }); },
    countdown(go = false) { tone({ f: go ? 880 : 440, t: go ? 0.45 : 0.18, v: 0.16, type: 'square', lp: 2000 }); },
    curve() { [523, 659, 784].forEach((f, i) => tone({ f, t: 0.1, v: 0.14, type: 'triangle', delay: i * 0.07 })); },
    lockIn() { tone({ f: 1046, t: 0.05, v: 0.1, type: 'square' }); },
    correct() { tone({ f: 660, t: 0.08, v: 0.15, type: 'triangle' }); tone({ f: 880, t: 0.12, v: 0.15, type: 'triangle', delay: 0.08 }); },
    wrong() { tone({ f: 220, f2: 160, t: 0.22, v: 0.14, type: 'triangle' }); },
    insideLine() { [659, 784, 988, 1318].forEach((f, i) => tone({ f, t: 0.14, v: 0.15, type: 'square', lp: 3000, delay: i * 0.08 })); },
    lap() { tone({ f: 784, t: 0.12, v: 0.14, type: 'triangle' }); tone({ f: 1046, t: 0.2, v: 0.14, type: 'triangle', delay: 0.12 }); },
    finish() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone({ f, t: 0.16, v: 0.15, type: 'square', lp: 3000, delay: i * 0.12 })); },
    close() { this.engineStop(); base.close(); }
  };
}
