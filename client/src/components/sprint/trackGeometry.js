// Street Sprint track geometry on the client: turns the server's segment list into positions.
// Coordinates are meters with y pointing down (screen style). Heading 0 points east, and a right
// turn adds to the heading. Lanes are 0 left, 1 middle, 2 right in the direction of travel.

export const LANE_W = 5; // meters per lane as drawn
export const LANE_LABELS = ['left lane', 'middle lane', 'right lane'];
export const LANE_SHORT = ['Left', 'Middle', 'Right'];

export function buildTrack(track) {
  let x = 0;
  let y = 0;
  let h = 0;
  const segs = track.segments.map((seg) => {
    const out = { ...seg, x0: x, y0: y, h0: h };
    if (seg.type === 'curve') {
      const turn = (seg.turn * Math.PI) / 180;
      out.r = seg.len / turn;
      out.turnRad = turn;
      out.cx = x - Math.sin(h) * out.r; // center sits to the right of the heading
      out.cy = y + Math.cos(h) * out.r;
      h += turn;
      x = out.cx + Math.sin(h) * out.r;
      y = out.cy - Math.cos(h) * out.r;
    } else {
      x += Math.cos(h) * seg.len;
      y += Math.sin(h) * seg.len;
    }
    return out;
  });
  const lapLength = track.lapLength;
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const g = { segs, lapLength, lanes: track.lanes, insideLane: track.insideLane, bounds };
  for (let s = 0; s < lapLength; s += 10) {
    const p = pointAt(g, s, 0);
    bounds.minX = Math.min(bounds.minX, p.x); bounds.maxX = Math.max(bounds.maxX, p.x);
    bounds.minY = Math.min(bounds.minY, p.y); bounds.maxY = Math.max(bounds.maxY, p.y);
  }
  return g;
}

export function laneOffset(lane) { return (lane - 1) * LANE_W; }

export function segmentAt(g, s) {
  const d = ((s % g.lapLength) + g.lapLength) % g.lapLength;
  const seg = g.segs.find((q) => d >= q.start && d < q.end) || g.segs[0];
  return { seg, d: d - seg.start };
}

/** Position and heading at race distance s, offset sideways (meters, + is right). */
export function pointAt(g, s, offset = 0) {
  const { seg, d } = segmentAt(g, s);
  let x;
  let y;
  let h;
  if (seg.type === 'curve') {
    h = seg.h0 + d / seg.r;
    x = seg.cx + Math.sin(h) * seg.r;
    y = seg.cy - Math.cos(h) * seg.r;
  } else {
    h = seg.h0;
    x = seg.x0 + Math.cos(h) * d;
    y = seg.y0 + Math.sin(h) * d;
  }
  return { x: x - Math.sin(h) * offset, y: y + Math.cos(h) * offset, h };
}

/** Heading change per meter at s (0 on straights). */
export function curvatureAt(g, s) {
  const { seg } = segmentAt(g, s);
  return seg.type === 'curve' ? 1 / seg.r : 0;
}

export function lapOf(g, s) { return Math.max(1, Math.floor(Math.max(0, s) / g.lapLength) + 1); }

export function ordinal(n) {
  const m = n % 100;
  if (m >= 11 && m <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
}

/** Where the race stands for one car, in words. */
export function describeRace({ g, me, cars, curves, raceLength }) {
  if (!me) return '';
  const order = [...cars].sort((a, b) => (a.rank && b.rank ? a.rank - b.rank : a.rank ? -1 : b.rank ? 1 : b.s - a.s));
  const place = order.findIndex((c) => c.id === me.id) + 1;
  const laps = Math.round(raceLength / g.lapLength);
  const next = curves.find((c) => c.s > me.s);
  const nextText = next ? `${Math.max(0, Math.round(next.s - me.s))} meters to ${next.name}${next.quiz ? ', a question curve' : ''}` : `${Math.max(0, Math.round(raceLength - me.s))} meters to the finish`;
  return `${ordinal(place)} of ${cars.length}. Lap ${Math.min(laps, lapOf(g, me.s))} of ${laps}. ${LANE_LABELS[me.lane]}. ${nextText}. Nitro: ${me.charges}.`;
}

/** Racers close to you, nearest first, in words. */
export function describeNear({ me, cars, roster, within = 60 }) {
  if (!me) return '';
  const names = new Map(roster.map((r) => [r.id, r]));
  const near = cars
    .filter((c) => c.id !== me.id && Math.abs(c.s - me.s) <= within)
    .sort((a, b) => Math.abs(a.s - me.s) - Math.abs(b.s - me.s))
    .map((c) => {
      const r = names.get(c.id);
      const d = Math.round(c.s - me.s);
      return `${r?.name || 'A racer'} (${r?.colorName || ''}), ${Math.abs(d)} meters ${d >= 0 ? 'ahead' : 'behind'}, ${LANE_LABELS[c.lane]}`;
    });
  return near.length ? near.join('. ') : `No one within ${within} meters.`;
}

/** Obstacles in the road ahead, nearest first. */
export function obstaclesAhead({ me, obstacles, within = 120 }) {
  if (!me) return [];
  return obstacles.filter((o) => o.s > me.s && o.s - me.s <= within);
}

export const OBSTACLE_NAMES = { POTHOLE: 'pothole', CONES: 'traffic cones', VAN: 'double-parked van', SCOOTER: 'scooter in the road' };

/** Which lanes are clear at the next obstacle in your lane, for "move left/right" advice. */
export function dodgeAdvice(me, obstacles, within = 120) {
  const block = obstacles.find((o) => o.lane === me.lane && o.s > me.s && o.s - me.s <= within);
  if (!block) return null;
  const blockedNear = (lane) => obstacles.some((o) => o.lane === lane && Math.abs(o.s - block.s) < 25);
  const options = [me.lane - 1, me.lane + 1].filter((l) => l >= 0 && l <= 2 && !blockedNear(l));
  const dir = options.length ? (options[0] < me.lane ? 'left' : 'right') : null;
  return { block, dist: Math.round(block.s - me.s), dir };
}
