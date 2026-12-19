// Tangle Town sounds, built on the arena kit's synth so the Arcade's mute and volume apply.
// Every sound that carries game information is panned toward where it happens.
import { createArenaAudio } from '../../arena/audio';

export function createTownAudio() {
  const base = createArenaAudio();
  const { tone } = base;
  let grindStop = 0;

  return {
    ...base,
    step(pan = 0) { tone({ f: 180, t: 0.03, v: 0.05, pan, type: 'triangle' }); },
    bump() { tone({ f: 120, f2: 90, t: 0.08, v: 0.12, type: 'square', lp: 700 }); },
    // Someone else's footstep, quieter with distance
    footstep(pan = 0, near = 1) { tone({ f: 240, t: 0.025, v: 0.03 + 0.05 * near, pan, type: 'triangle', lp: 1200 }); },
    // A site's work hum, so you can find sites by ear
    siteHum(pan = 0, near = 1, kind = 'open') {
      const f = kind === 'fixed' ? 660 : kind === 'tangled' ? 150 : 392;
      tone({ f, t: 0.18, v: 0.02 + 0.06 * near, pan, type: 'sine', lp: 1500 });
    },
    // The tangle: a rising, grinding sound for the whole hold, panned to the Tangler
    tangleGrind(pan = 0, ms = 4000, muffled = false) {
      const now = performance.now();
      grindStop = now + ms;
      const steps = Math.floor(ms / 250);
      for (let i = 0; i < steps; i += 1) {
        tone({ f: 110 + i * 12, f2: 90 + i * 12, t: 0.22, v: muffled ? 0.07 : 0.13, pan, type: 'sawtooth', lp: muffled ? 500 : 1400, delay: i * 0.25 });
      }
    },
    stopGrind() { grindStop = 0; },
    get grinding() { return performance.now() < grindStop; },
    snap(pan = 0) {
      tone({ f: 900, f2: 120, t: 0.2, v: 0.2, pan, type: 'square', lp: 2500 });
      [0.25, 0.47].forEach((d) => { tone({ f: 988, t: 0.1, v: 0.15, pan, type: 'square', delay: d }); tone({ f: 740, t: 0.1, v: 0.15, pan, type: 'square', delay: d + 0.11 }); });
    },
    fixed(pan = 0) { [523, 659, 784, 1046].forEach((f, i) => tone({ f, t: 0.14, v: 0.14, pan, type: 'triangle', delay: i * 0.08 })); },
    correct() { tone({ f: 660, t: 0.08, v: 0.15, type: 'triangle' }); tone({ f: 880, t: 0.12, v: 0.15, type: 'triangle', delay: 0.08 }); },
    wrong() { tone({ f: 220, f2: 160, t: 0.2, v: 0.14, type: 'triangle' }); },
    witness(pan = 0) { tone({ f: 1200, t: 0.06, v: 0.12, pan, type: 'sine' }); tone({ f: 1500, t: 0.08, v: 0.12, pan, type: 'sine', delay: 0.08 }); },
    bell() { [0, 0.5, 1].forEach((d) => tone({ f: 523, t: 0.6, v: 0.18, type: 'sine', delay: d })); },
    chat() { tone({ f: 1320, t: 0.04, v: 0.06, type: 'sine' }); }
  };
}
