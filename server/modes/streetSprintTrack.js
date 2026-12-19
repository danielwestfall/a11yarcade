// Street Sprint track: a downtown street circuit made of straights and right-hand curves.
// Distances are in meters along the racing line. Lanes are numbered left to right in the
// direction of travel: 0 left, 1 middle, 2 right. Every curve turns right, so lane 2 is the inside line.

export const LANES = 3;
export const INSIDE_LANE = 2;
export const OUTSIDE_LANE = 0;
export const LANE_NAMES = ['left lane', 'middle lane', 'right lane'];

const SEGMENTS = [
  { type: 'straight', len: 380, name: 'Main Street' },
  { type: 'curve', len: 110, turn: 90, name: 'Library Corner' },
  { type: 'straight', len: 220, name: 'Transit Avenue' },
  { type: 'curve', len: 110, turn: 90, name: 'Clinic Bend' },
  { type: 'straight', len: 380, name: 'Market Row' },
  { type: 'curve', len: 110, turn: 90, name: 'Town Hall Hairpin' },
  { type: 'straight', len: 220, name: 'Park Lane' },
  { type: 'curve', len: 110, turn: 90, name: 'Station Turn' }
];

export const TRACK = (() => {
  let s = 0;
  const segments = SEGMENTS.map((seg, i) => {
    const out = { ...seg, index: i, start: s, end: s + seg.len };
    s += seg.len;
    return out;
  });
  return { name: 'Downtown Loop', lapLength: s, segments, curves: segments.filter((g) => g.type === 'curve'), straights: segments.filter((g) => g.type === 'straight') };
})();

export const CURVES_PER_LAP = TRACK.curves.length;

/** Segment at a distance along the race (wraps every lap). */
export function segmentAt(s) {
  const d = ((s % TRACK.lapLength) + TRACK.lapLength) % TRACK.lapLength;
  return TRACK.segments.find((g) => d >= g.start && d < g.end) || TRACK.segments[0];
}

/** Absolute race distance where the nth curve of the race (0-based) starts. */
export function curveStartS(n) {
  const lap = Math.floor(n / CURVES_PER_LAP);
  return lap * TRACK.lapLength + TRACK.curves[n % CURVES_PER_LAP].start;
}

export function curveName(n) {
  return TRACK.curves[n % CURVES_PER_LAP].name;
}

export const OBSTACLE_TYPES = {
  POTHOLE: { name: 'pothole' },
  CONES: { name: 'traffic cones' },
  VAN: { name: 'double-parked van' },
  SCOOTER: { name: 'scooter left in the road' }
};

/**
 * Obstacles for every straight of every lap. Never more than one lane blocked at the same spot,
 * so there is always a way through, and never in the braking zone before a curve.
 */
export function generateObstacles(laps, rand = Math.random) {
  const types = Object.keys(OBSTACLE_TYPES);
  const list = [];
  for (let lap = 0; lap < laps; lap += 1) {
    for (const st of TRACK.straights) {
      // The first straight of lap 1 is the starting grid: keep its first 120 m clear
      const from = st.start + (lap === 0 && st.start === 0 ? 120 : 50);
      const to = st.end - 70;
      const count = st.len > 300 ? 3 : 2;
      const step = (to - from) / count;
      let lastLane = -1;
      for (let i = 0; i < count; i += 1) {
        let lane = Math.floor(rand() * LANES);
        if (lane === lastLane) lane = (lane + 1 + Math.floor(rand() * 2)) % LANES;
        lastLane = lane;
        const s = Math.round(lap * TRACK.lapLength + from + step * i + rand() * step * 0.6);
        list.push({ id: `o${list.length}`, s, lane, type: types[Math.floor(rand() * types.length)] });
      }
    }
  }
  return list.sort((a, b) => a.s - b.s);
}

export function publicTrack() {
  return {
    name: TRACK.name,
    lapLength: TRACK.lapLength,
    lanes: LANES,
    insideLane: INSIDE_LANE,
    segments: TRACK.segments.map(({ type, len, turn, name, start, end }) => ({ type, len, turn: turn || 0, name, start, end }))
  };
}
