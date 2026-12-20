// Arena audio: a small Web Audio synth with A11y-blaster's sonar beacon and core effects.
// Respects the Arcade's global mute and volume (soundManager).
import { soundManager } from '../utils/sound';
import { panFor, wrapAngle } from './geometry';

export function createArenaAudio() {
  let ctx = null;
  let out = null;

  function ensure() {
    if (soundManager.getMuted()) return null;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.ratio.value = 4;
        comp.connect(ctx.destination);
        out = ctx.createGain();
        out.connect(comp);
      }
      if (ctx.state === 'suspended') ctx.resume();
      out.gain.setValueAtTime(Math.max(0, Math.min(1, soundManager.getVolume?.() ?? 0.7)), ctx.currentTime);
      return ctx;
    } catch {
      return null;
    }
  }

  function tone({ f = 440, f2, type = 'square', t = 0.1, v = 0.2, pan = 0, delay = 0, lp } = {}) {
    const c = ensure();
    if (!c) return;
    const at = c.currentTime + delay;
    const os = c.createOscillator();
    const g = c.createGain();
    os.type = type;
    os.frequency.setValueAtTime(f, at);
    if (f2) os.frequency.exponentialRampToValueAtTime(Math.max(20, f2), at + t);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + t);
    let node = os;
    if (lp) {
      const fl = c.createBiquadFilter();
      fl.type = 'lowpass';
      fl.frequency.setValueAtTime(lp, at);
      node.connect(fl);
      node = fl;
    }
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), at);
      node.connect(p);
      p.connect(g);
    } else node.connect(g);
    g.connect(out);
    os.start(at);
    os.stop(at + t + 0.05);
  }

  return {
    unlock: ensure,
    tone,
    // Sonar beacon toward a target. rel: relative angle. closeness 0..1 (1 = in the crosshair).
    // Pans left/right, sounds low and muffled when the target is behind, and double-pings when a blast will hit.
    sonar(rel, { onTarget = false } = {}) {
      const r = wrapAngle(rel);
      const behind = Math.abs(r) > Math.PI / 2;
      const pan = panFor(r);
      if (onTarget) {
        tone({ f: 1046, t: 0.07, v: 0.16, pan: 0, type: 'sine' });
        tone({ f: 1046, t: 0.07, v: 0.16, pan: 0, type: 'sine', delay: 0.09 });
        return;
      }
      tone({ f: behind ? 330 : 784, t: 0.12, v: 0.14, pan, type: 'sine', lp: behind ? 900 : undefined });
    },
    // How often to ping: faster as the target nears the crosshair
    sonarInterval(rel) {
      const a = Math.abs(wrapAngle(rel)) / Math.PI;
      return 0.25 + a * 1.1;
    },
    fire() { tone({ f: 880, f2: 220, t: 0.16, v: 0.18, type: 'sawtooth', lp: 3000 }); },
    hit(pan = 0) { tone({ f: 523, t: 0.09, v: 0.2, pan }); tone({ f: 784, t: 0.14, v: 0.2, pan, delay: 0.08 }); },
    miss() { tone({ f: 196, f2: 140, t: 0.18, v: 0.16, type: 'triangle' }); },
    fix(pan = 0) {
      [523, 659, 784, 1046].forEach((f, i) => tone({ f, t: 0.12, v: 0.16, pan, type: 'triangle', delay: i * 0.07 }));
    },
    hurt() { tone({ f: 160, f2: 70, t: 0.25, v: 0.22, type: 'sawtooth', lp: 1200 }); },
    // Alarm from a direction: a two-tone siren, muffled when it comes from behind
    alarm(rel = 0) {
      const r = wrapAngle(rel);
      const behind = Math.abs(r) > Math.PI / 2;
      const pan = panFor(r);
      [0, 0.22, 0.44].forEach((d) => {
        tone({ f: 988, t: 0.11, v: 0.2, pan, type: 'square', delay: d, lp: behind ? 1100 : 2600 });
        tone({ f: 740, t: 0.11, v: 0.2, pan, type: 'square', delay: d + 0.11, lp: behind ? 1100 : 2600 });
      });
    },
    turnTick(pan = 0) { tone({ f: 1400, t: 0.02, v: 0.05, pan, type: 'square' }); },
    // The context and master bus, for games that need a continuous sound (such as an engine)
    bus() { const c = ensure(); return c ? { ctx: c, out } : null; },
    close() { try { ctx?.close(); } catch { /* ignore */ } ctx = null; }
  };
}
