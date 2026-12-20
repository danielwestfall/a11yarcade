// Boss Arena sounds, built on the arena kit's synth so the Arcade's mute and volume apply.
// Attack warnings tell you whether you are standing in the danger zone, and orbs hum from where they are.
import { createArenaAudio } from '../../arena/audio';

export function createBattleAudio() {
  const base = createArenaAudio();
  const { tone } = base;
  return {
    ...base,
    step() { tone({ f: 200, t: 0.03, v: 0.04, type: 'triangle' }); },
    bump() { tone({ f: 120, f2: 90, t: 0.08, v: 0.12, type: 'square', lp: 700 }); },
    orbHum(pan, near) { tone({ f: 523, t: 0.14, v: 0.03 + 0.07 * near, pan, type: 'sine' }); },
    pickup() { tone({ f: 784, f2: 1175, t: 0.14, v: 0.14, type: 'triangle' }); },
    // Telegraph: an urgent fast pulse if you are in the zone, a low rumble if you are safe
    telegraph(inZone, ms = 3000) {
      if (inZone) {
        const n = Math.floor(ms / 250);
        for (let i = 0; i < n; i += 1) tone({ f: 988, t: 0.08, v: 0.13 + (i / n) * 0.06, type: 'square', lp: 2600, delay: i * 0.25 });
      } else {
        tone({ f: 90, f2: 70, t: 0.9, v: 0.12, type: 'sawtooth', lp: 400 });
      }
    },
    impact() { tone({ f: 160, f2: 50, t: 0.4, v: 0.22, type: 'sawtooth', lp: 900 }); },
    hurt() { tone({ f: 300, f2: 120, t: 0.25, v: 0.2, type: 'square', lp: 1400 }); },
    blocked() { tone({ f: 1200, t: 0.06, v: 0.14, type: 'triangle' }); tone({ f: 1600, t: 0.1, v: 0.12, type: 'triangle', delay: 0.06 }); },
    down() { [392, 330, 262, 196].forEach((f, i) => tone({ f, t: 0.16, v: 0.15, type: 'triangle', delay: i * 0.12 })); },
    revive() { [262, 330, 392, 523].forEach((f, i) => tone({ f, t: 0.12, v: 0.14, type: 'triangle', delay: i * 0.08 })); },
    ability(kind, pan = 0) {
      if (kind === 'BREAK') { tone({ f: 600, f2: 200, t: 0.2, v: 0.18, pan, type: 'square', lp: 2500 }); tone({ f: 1400, t: 0.05, v: 0.1, pan, type: 'square', delay: 0.05 }); }
      else if (kind === 'STRIKE') tone({ f: 880, f2: 220, t: 0.18, v: 0.2, pan, type: 'sawtooth', lp: 3000 });
      else if (kind === 'HEAL') [523, 659, 784].forEach((f, i) => tone({ f, t: 0.12, v: 0.13, pan, type: 'sine', delay: i * 0.07 }));
      else tone({ f: 440, f2: 880, t: 0.3, v: 0.13, pan, type: 'triangle' });
    },
    shatter(pan = 0) { [1568, 1175, 880, 659].forEach((f, i) => tone({ f, t: 0.1, v: 0.16, pan, type: 'square', lp: 4000, delay: i * 0.05 })); },
    correct() { tone({ f: 660, t: 0.08, v: 0.15, type: 'triangle' }); tone({ f: 880, t: 0.12, v: 0.15, type: 'triangle', delay: 0.08 }); },
    wrong() { tone({ f: 220, f2: 160, t: 0.2, v: 0.14, type: 'triangle' }); },
    victory() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone({ f, t: 0.16, v: 0.15, type: 'square', lp: 3000, delay: i * 0.12 })); },
    defeat() { [392, 349, 311, 262].forEach((f, i) => tone({ f, t: 0.3, v: 0.14, type: 'triangle', delay: i * 0.25 })); }
  };
}
