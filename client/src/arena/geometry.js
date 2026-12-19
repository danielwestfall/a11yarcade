// Arena geometry: angles are radians, 0 = straight ahead, positive = clockwise (to the right).
export const TAU = Math.PI * 2;

// Wrap to (-PI, PI]
export function wrapAngle(a) {
  let x = a % TAU;
  if (x > Math.PI) x -= TAU;
  if (x <= -Math.PI) x += TAU;
  return x;
}

// Signed angle from the player's heading to a target bearing, in (-PI, PI]
export function relativeAngle(bearing, heading) {
  return wrapAngle(bearing - heading);
}

// Clock position the way a sighted guide would say it: 12 is straight ahead, 3 is right, 6 is behind
export function clockOf(rel) {
  const h = Math.round(wrapAngle(rel) / (TAU / 12));
  const c = ((h % 12) + 12) % 12;
  return c === 0 ? 12 : c;
}

export function describeDirection(rel) {
  const deg = Math.abs(wrapAngle(rel)) * 180 / Math.PI;
  if (deg < 6) return 'straight ahead';
  if (deg > 150) return "behind you, at 6 o'clock";
  const side = wrapAngle(rel) > 0 ? 'right' : 'left';
  return `${deg < 45 ? 'slightly ' : ''}to your ${side}, at ${clockOf(rel)} o'clock`;
}

// Stereo pan for a relative angle: hard left/right at 90 degrees, folding back toward center behind
export function panFor(rel) {
  return Math.max(-1, Math.min(1, Math.sin(wrapAngle(rel))));
}

// Is the target within the blaster's hit cone?
export function inCone(rel, halfWidth) {
  return Math.abs(wrapAngle(rel)) <= halfWidth;
}

// Spread n targets evenly around the player, starting ahead and alternating sides
export function ringBearings(n, spread = TAU) {
  if (n <= 0) return [];
  if (spread >= TAU - 1e-6) return Array.from({ length: n }, (_, i) => wrapAngle((i * TAU) / n));
  const step = n === 1 ? 0 : spread / (n - 1);
  return Array.from({ length: n }, (_, i) => wrapAngle(-spread / 2 + i * step));
}

// Next target clockwise (dir 1) or counter-clockwise (dir -1) from the current heading
export function nextTargetFrom(targets, heading, currentId, dir = 1) {
  const live = targets.filter((t) => !t.done);
  if (!live.length) return null;
  const sorted = live
    .map((t) => ({ t, rel: relativeAngle(t.bearing, heading) }))
    .sort((a, b) => (dir > 0 ? a.rel - b.rel : b.rel - a.rel));
  const idx = sorted.findIndex((x) => x.t.id === currentId);
  if (idx === -1) {
    const ahead = sorted.find((x) => (dir > 0 ? x.rel > 0.01 : x.rel < -0.01));
    return (ahead || sorted[0]).t;
  }
  return sorted[(idx + 1) % sorted.length].t;
}
