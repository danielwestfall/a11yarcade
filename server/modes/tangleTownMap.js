// Tangle Town: the town map, mission sites and grid helpers. Pure data and functions, shared by the
// server engine and its tests; the client gets the map from the server when a game starts.

export const TOWN_W = 40;
export const TOWN_H = 24;

// Buildings have walls and one door. Everything outside a building is walkable street.
const BUILDINGS = [
  { id: 'office', name: 'Software office', x: 1, y: 1, w: 12, h: 8, door: [6, 8] },
  { id: 'townhall', name: 'Town hall', x: 15, y: 1, w: 10, h: 7, door: [19, 7] },
  { id: 'library', name: 'Library', x: 27, y: 1, w: 12, h: 8, door: [32, 8] },
  { id: 'clinic', name: 'Clinic', x: 1, y: 15, w: 12, h: 8, door: [6, 15] },
  { id: 'transit', name: 'Transit station', x: 27, y: 15, w: 12, h: 8, door: [32, 15] }
];

// Outdoor zones: Main Street is the plaza at the bottom middle; the rest is "the streets"
const OUTDOOR = [
  { id: 'mainstreet', name: 'Main Street', x: 14, y: 14, w: 12, h: 9 }
];

export const ROLES = {
  PROGRAMMER: { id: 'PROGRAMMER', name: 'Programmer' },
  LABORER: { id: 'LABORER', name: 'Laborer' },
  DESIGNER: { id: 'DESIGNER', name: 'Designer' },
  CAPTIONER: { id: 'CAPTIONER', name: 'Captioner' },
  PLANNER: { id: 'PLANNER', name: 'Access planner' }
};

// Mission sites. world: 'digital' (software, documents, web) or 'built' (streets, buildings, transit).
export const SITES = [
  {
    id: 'office-checkout', zone: 'office', world: 'digital', role: 'PROGRAMMER', x: 4, y: 3,
    name: 'Checkout page release',
    tangleText: 'quietly moved the release date up, so the unfixed version shipped',
    tiedText: 'pulling all-nighters on the rushed release'
  },
  {
    id: 'library-kiosk', zone: 'library', world: 'digital', role: 'CAPTIONER', x: 35, y: 3,
    name: 'Video kiosk captions',
    tangleText: 'swapped in unreviewed auto-captions',
    tiedText: 're-captioning every kiosk video by hand'
  },
  {
    id: 'clinic-intake', zone: 'clinic', world: 'digital', role: 'DESIGNER', x: 4, y: 20,
    name: 'Online intake form',
    tangleText: 'added a timed puzzle CAPTCHA to the form',
    tiedText: 'rebuilding the intake form from scratch'
  },
  {
    id: 'transit-app', zone: 'transit', world: 'digital', role: 'PROGRAMMER', x: 35, y: 20,
    name: 'Trip planner app',
    tangleText: 'shipped the trip planner with a map-only route view',
    tiedText: 'writing text directions for every route'
  },
  {
    id: 'townhall-statement', zone: 'townhall', world: 'digital', role: 'PLANNER', x: 23, y: 3,
    name: 'Town website accessibility statement',
    tangleText: 'backdated the statement and deleted the feedback contact',
    tiedText: 'answering a pile of complaints'
  },
  {
    id: 'main-curbcut', zone: 'mainstreet', world: 'built', role: 'LABORER', x: 19, y: 19,
    name: 'New sidewalk and curb cut',
    tangleText: 'slipped a bad additive into the concrete so it would not set',
    tiedText: 'digging out wet concrete and guiding people around the barrier'
  },
  {
    id: 'transit-signs', zone: 'transit', world: 'built', role: 'DESIGNER', x: 30, y: 20,
    name: 'Station wayfinding signs',
    tangleText: 'swapped the tactile signs for glossy, low-contrast ones',
    tiedText: 're-making every station sign'
  },
  {
    id: 'library-ramp', zone: 'library', world: 'built', role: 'LABORER', x: 30, y: 6,
    name: 'Library entrance ramp',
    tangleText: 'bolted a heavy manual door at the top of the new ramp',
    tiedText: 'rehanging the library doors'
  },
  {
    id: 'clinic-counter', zone: 'clinic', world: 'built', role: 'PLANNER', x: 9, y: 18,
    name: 'Clinic route to the service counter',
    tangleText: 'parked a display rack across the accessible route',
    tiedText: 'rearranging the whole waiting room'
  },
  {
    id: 'townhall-loop', zone: 'townhall', world: 'built', role: 'CAPTIONER', x: 17, y: 3,
    name: 'Meeting room hearing loop',
    tangleText: 'unplugged the hearing loop amplifier',
    tiedText: 'testing the hearing loop at every seat'
  }
];

export const BELL = { x: 20, y: 4, zone: 'townhall' };
export const SPAWN = { x: 20, y: 10 };

function buildTiles() {
  const rows = Array.from({ length: TOWN_H }, () => Array.from({ length: TOWN_W }, () => ','));
  // Map edge is a fence
  for (let x = 0; x < TOWN_W; x += 1) { rows[0][x] = '#'; rows[TOWN_H - 1][x] = '#'; }
  for (let y = 0; y < TOWN_H; y += 1) { rows[y][0] = '#'; rows[y][TOWN_W - 1] = '#'; }
  for (const o of OUTDOOR) {
    for (let y = o.y; y < o.y + o.h; y += 1) for (let x = o.x; x < o.x + o.w; x += 1) if (rows[y][x] === ',') rows[y][x] = '_';
  }
  for (const b of BUILDINGS) {
    for (let y = b.y; y < b.y + b.h; y += 1) {
      for (let x = b.x; x < b.x + b.w; x += 1) {
        const edge = y === b.y || y === b.y + b.h - 1 || x === b.x || x === b.x + b.w - 1;
        rows[y][x] = edge ? '#' : '.';
      }
    }
    rows[b.door[1]][b.door[0]] = 'D';
  }
  return rows.map((r) => r.join(''));
}

export const TILES = buildTiles();

export function isWalkable(x, y) {
  if (x < 0 || y < 0 || x >= TOWN_W || y >= TOWN_H) return false;
  return TILES[y][x] !== '#';
}

export function zoneAt(x, y) {
  for (const b of BUILDINGS) {
    if (x > b.x && x < b.x + b.w - 1 && y > b.y && y < b.y + b.h - 1) return { id: b.id, name: b.name, indoor: true };
    if (x === b.door[0] && y === b.door[1]) return { id: b.id, name: `${b.name} door`, indoor: false, door: true };
  }
  for (const o of OUTDOOR) {
    if (x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h) return { id: o.id, name: o.name, indoor: false };
  }
  return { id: 'streets', name: 'the streets', indoor: false };
}

export const ZONES = [
  ...BUILDINGS.map((b) => ({ id: b.id, name: b.name, indoor: true, x: b.x, y: b.y, w: b.w, h: b.h, door: b.door })),
  ...OUTDOOR.map((o) => ({ id: o.id, name: o.name, indoor: false, x: o.x, y: o.y, w: o.w, h: o.h }))
];

export const chebyshev = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

// Shortest walkable path (4-way), excluding the start tile; [] when already there or unreachable
export function findPath(from, to) {
  if (from.x === to.x && from.y === to.y) return [];
  const key = (x, y) => y * TOWN_W + x;
  const prev = new Map([[key(from.x, from.y), null]]);
  const queue = [[from.x, from.y]];
  for (let i = 0; i < queue.length; i += 1) {
    const [x, y] = queue[i];
    if (x === to.x && y === to.y) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      const k = key(nx, ny);
      if (!prev.has(k) && isWalkable(nx, ny)) { prev.set(k, key(x, y)); queue.push([nx, ny]); }
    }
  }
  const end = key(to.x, to.y);
  if (!prev.has(end)) return [];
  const path = [];
  for (let k = end; k !== key(from.x, from.y); k = prev.get(k)) path.push({ x: k % TOWN_W, y: Math.floor(k / TOWN_W) });
  return path.reverse();
}

// A walkable tile next to a target (sites and the bell sit on furniture you stand beside)
export function standingSpotNear(target, from) {
  const options = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const x = target.x + dx;
      const y = target.y + dy;
      if ((dx || dy) && isWalkable(x, y)) options.push({ x, y });
    }
  }
  if (!options.length) return { x: target.x, y: target.y };
  return options.sort((a, b) => chebyshev(a, from) - chebyshev(b, from))[0];
}

// Spread players around a point without stacking them
export function ringSpots(center, n) {
  const spots = [];
  for (let r = 0; spots.length < n && r < 6; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const p = { x: center.x + dx, y: center.y + dy };
        if (isWalkable(p.x, p.y) && !zoneAt(p.x, p.y).indoor) spots.push(p);
        if (spots.length >= n) break;
      }
      if (spots.length >= n) break;
    }
  }
  while (spots.length < n) spots.push({ ...center });
  return spots;
}

export function publicMap() {
  return { width: TOWN_W, height: TOWN_H, tiles: TILES, zones: ZONES, bell: BELL, spawn: SPAWN };
}
