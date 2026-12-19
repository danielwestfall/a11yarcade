// Tangle Town client helpers: paths, directions and the words a screen reader hears.
// The server sends the map; these never decide anything, they only describe and suggest.

export function walkable(map, x, y) {
  if (!map || x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
  return map.tiles[y][x] !== '#';
}

export function zoneAt(map, x, y) {
  for (const z of map?.zones || []) {
    if (z.indoor) {
      if (x > z.x && x < z.x + z.w - 1 && y > z.y && y < z.y + z.h - 1) return z;
    } else if (x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h) return z;
  }
  return { id: 'streets', name: 'the streets', indoor: false };
}

export const chebyshev = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

// Steps along the shortest walkable route (4-way); Infinity if unreachable
export function pathLength(map, from, to) {
  if (!map) return Infinity;
  if (from.x === to.x && from.y === to.y) return 0;
  const W = map.width;
  const seen = new Map([[from.y * W + from.x, 0]]);
  const queue = [[from.x, from.y]];
  for (let i = 0; i < queue.length; i += 1) {
    const [x, y] = queue[i];
    const d = seen.get(y * W + x);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      const k = ny * W + nx;
      if (seen.has(k) || !walkable(map, nx, ny)) continue;
      if (Math.max(Math.abs(nx - to.x), Math.abs(ny - to.y)) <= 1) return d + 1;
      seen.set(k, d + 1);
      queue.push([nx, ny]);
    }
  }
  return Infinity;
}

// Compass words, north is up the screen
export function compass(dx, dy) {
  if (!dx && !dy) return 'right here';
  const ang = Math.atan2(dy, dx) * 180 / Math.PI; // 0 = east, 90 = south
  const dirs = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  return dirs[((Math.round(ang / 45) % 8) + 8) % 8];
}

export function describeOffset(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = Math.max(Math.abs(dx), Math.abs(dy));
  if (d <= 1) return 'right next to you';
  return `${d} steps ${compass(dx, dy)}`;
}

// Stereo pan from horizontal offset: hard left/right at 8 tiles
export const panFor = (dx) => Math.max(-1, Math.min(1, dx / 8));

export const STAGE_WORDS = {
  BARRIER: 'needs an audit',
  AUDITED: 'audited, fix under way',
  FIXED: 'fixed',
  TANGLED: 'tangled'
};

export function siteStatus(s) {
  if (s.stage === 'AUDITED') return `audited, fix step ${s.step} of ${s.steps - 1}`;
  if (s.stage === 'TANGLED') return `tangled${s.tiedName ? `, ${s.tiedName} is tied up here` : ''}${s.cleanupLeft ? `, cleared in ${s.cleanupLeft} seconds` : ''}`;
  return STAGE_WORDS[s.stage] || s.stage;
}

// Guided mode: the one next thing worth doing. Never suggests who to suspect.
export function guidedNext({ map, me, view, sites }) {
  if (!map || !me || !view) return null;
  if (me.status === 'TIED') return { text: 'You are tied up for the rest of the game. You can still read chat and talk in meetings.', target: null };
  if (me.status === 'EJECTED') return { text: 'You were voted out. You can watch the rest of the game.', target: null };
  const here = { x: view.x, y: view.y };
  const withDist = (list) => list
    .map((s) => ({ s, d: pathLength(map, here, s) }))
    .filter((x) => x.d < Infinity)
    .sort((a, b) => a.d - b.d);

  const tangle = withDist(sites.filter((s) => s.stage === 'TANGLED' && !s.reported))[0];
  if (tangle && tangle.d <= 6 && !me.isTangler) {
    return { text: `Unreported tangle at ${tangle.s.name}, ${describeOffset(here, tangle.s)}. Walk there and press R to report it.`, target: tangle.s.id };
  }
  if (me.isTangler) {
    const audited = withDist(sites.filter((s) => s.stage === 'AUDITED'))[0];
    if (audited && (me.readyAt || 0) <= Date.now()) {
      return { text: `${audited.s.name} is audited and open to a tangle, ${describeOffset(here, audited.s)}. Press Enter to walk there, then hold T for 4 seconds. Anyone nearby will hear it.`, target: audited.s.id };
    }
  }
  const open = sites.filter((s) => s.stage === 'BARRIER' || s.stage === 'AUDITED');
  const mine = withDist(open.filter((s) => s.role === me.role))[0];
  const any = withDist(open)[0];
  const pick = mine || any;
  if (!pick) return { text: 'Every open site is fixed or tangled. Stay with the crew and watch for tangles.', target: null };
  const where = pick.d <= 1 ? 'You are right beside it. Press E to work on it.' : `${pick.d} steps ${compass(pick.s.x - here.x, pick.s.y - here.y)}. Press Enter to walk there.`;
  return {
    text: `Next: ${pick.s.name}${pick === mine ? ', your specialty' : ''}, ${siteStatus(pick.s)}. ${where}`,
    target: pick.d <= 1 ? null : pick.s.id
  };
}
