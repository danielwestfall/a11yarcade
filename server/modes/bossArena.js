// Boss Arena: a top-down co-op battle (the Boss Raid and Raid Rush remix).
// The squad moves around the boss on a small arena. Question orbs pop up on the floor: walk onto
// one and answer it, and a right answer fires your role's ability. Where you stand matters:
// Breakers must be near a shield pylon, Strikers near the boss, Medics and Guardians near allies.
// The boss telegraphs every attack on the floor first, and everyone gets time and directions to step out.
// The server owns every position, question and hit; clients only send intents.
import { humanPlayers, io, recordHumanGame, rooms } from '../rooms.js';
import { isValidChoiceId, safeAck } from '../lib/security.js';
import { questionBank } from '../banks.js';
import { gameStorage } from '../storage.js';
import { sanitizeQuestionForPlayers } from '../lib/sanitize.js';

export const BA = {
  W: 15,
  H: 11,
  TICK_MS: 125,
  STEP_MS: 150,
  PICK_S: 20,
  PLAYER_HP: 100,
  ATTACK_DMG: 30,
  TELEGRAPH_MS: 3000,
  ATTACK_GAP_MS: 6500,
  FIRST_ATTACK_MS: 9000,
  ORB_LOCK_MS: 3000,
  QUESTION_MS: 25000,
  REVIVE_MS: 20000,
  WARD_MS: 15000,
  MAX_CHARGES: 2,
  RANGE_PYLON: 3,
  RANGE_BOSS: 2,
  RANGE_ALLY: 3,
  BREAK_DMG: 45,
  STRIKE_DMG: 35,
  STRIKE_COMBO: 5,
  STRIKE_COMBO_MAX: 25,
  BREAKER_CORE_DMG: 20,
  HEAL: 35,
  REVIVE_HP: 50,
  SELF_REVIVE_HP: 30,
  SHIELD_REDUCTION: 0.25, // core damage lost per standing shield
  ENRAGE_S: 300,
  RESULT_MS: 0
};

const STATUS = { PICK: 'BA_PICK', FIGHT: 'BA_FIGHT', OVER: 'BA_OVER' };

export const ROLES = {
  BREAKER: { id: 'BREAKER', name: 'Shield Breaker', icon: '🛡️', range: 'Stand within 3 tiles of a shield pylon.', does: `Hits the nearest shield pylon for ${BA.BREAK_DMG}. Once every shield is down, hits the boss.` },
  STRIKER: { id: 'STRIKER', name: 'Combo Striker', icon: '⚡', range: 'Stand within 2 tiles of the boss.', does: `Hits the boss for ${BA.STRIKE_DMG}, more with each right answer in a row. Standing shields soak some of it.` },
  MEDIC: { id: 'MEDIC', name: 'Accessibility Medic', icon: '💚', range: 'Stand within 3 tiles of hurt or downed allies.', does: `Heals everyone near you by ${BA.HEAL} and revives downed allies.` },
  GUARDIAN: { id: 'GUARDIAN', name: 'Guardian', icon: '🔰', range: 'Stand within 3 tiles of allies.', does: 'Gives you and everyone near you a ward that blocks the next boss hit.' }
};
const ROLE_ORDER = ['STRIKER', 'BREAKER', 'MEDIC', 'GUARDIAN'];

const MARKERS = [
  ['#f87171', 'Red', 'circle'], ['#38bdf8', 'Blue', 'square'], ['#facc15', 'Yellow', 'triangle'],
  ['#4ade80', 'Green', 'diamond'], ['#c084fc', 'Purple', 'star'], ['#fb923c', 'Orange', 'hexagon'],
  ['#f472b6', 'Pink', 'circle'], ['#e2e8f0', 'White', 'square'], ['#2dd4bf', 'Teal', 'triangle'],
  ['#a3e635', 'Lime', 'diamond'], ['#fda4af', 'Rose', 'star'], ['#93c5fd', 'Sky', 'hexagon']
];

// ---------------------------------------------------------------- arena layout

export const BOSS_BOX = { x: 6, y: 4, w: 3, h: 3 };
const PYLON_SPOTS = [{ x: 3, y: 2 }, { x: 11, y: 2 }, { x: 7, y: 9 }];
const SPAWNS = [[2, 9], [12, 9], [1, 5], [13, 5], [4, 9], [10, 9], [2, 7], [12, 7], [1, 3], [13, 3], [5, 1], [9, 1]];

export const chebyshev = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
export function distToBoss(p) {
  const dx = Math.max(BOSS_BOX.x - p.x, 0, p.x - (BOSS_BOX.x + BOSS_BOX.w - 1));
  const dy = Math.max(BOSS_BOX.y - p.y, 0, p.y - (BOSS_BOX.y + BOSS_BOX.h - 1));
  return Math.max(dx, dy);
}
const inBoss = (x, y) => x >= BOSS_BOX.x && x < BOSS_BOX.x + BOSS_BOX.w && y >= BOSS_BOX.y && y < BOSS_BOX.y + BOSS_BOX.h;
const inBounds = (x, y) => x >= 0 && y >= 0 && x < BA.W && y < BA.H;

export function isWalkable(room, x, y) {
  if (!inBounds(x, y) || inBoss(x, y)) return false;
  return !room.bossArena.pylons.some((p) => p.x === x && p.y === y);
}

export function findPath(room, from, to) {
  if (from.x === to.x && from.y === to.y) return [];
  const key = (x, y) => y * BA.W + x;
  const prev = new Map([[key(from.x, from.y), null]]);
  const q = [from];
  while (q.length) {
    const c = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = c.x + dx;
      const ny = c.y + dy;
      const k = key(nx, ny);
      if (prev.has(k) || !isWalkable(room, nx, ny)) continue;
      prev.set(k, c);
      if (nx === to.x && ny === to.y) {
        const path = [];
        let cur = { x: nx, y: ny };
        while (cur && !(cur.x === from.x && cur.y === from.y)) { path.unshift(cur); cur = prev.get(key(cur.x, cur.y)); }
        return path;
      }
      q.push({ x: nx, y: ny });
    }
  }
  return [];
}

function compass(dx, dy) {
  const parts = [];
  if (dy) parts.push(`${Math.abs(dy)} ${dy < 0 ? 'north' : 'south'}`);
  if (dx) parts.push(`${Math.abs(dx)} ${dx < 0 ? 'west' : 'east'}`);
  return parts.join(' and ') || 'right here';
}

// ---------------------------------------------------------------- attacks

const ATTACKS = {
  SLAM: { name: 'Compliance Slam', hint: 'everything within 2 tiles of the boss' },
  SWEEP: { name: 'Legacy Sweep', hint: 'every other row' },
  BEAM: { name: 'Overlay Beam', hint: 'a wide column' },
  RAIN: { name: 'Red Tape Rain', hint: 'the square around each of you' }
};

export function attackTiles(room, kind, rand = Math.random) {
  const tiles = [];
  const add = (x, y) => { if (inBounds(x, y) && !inBoss(x, y)) tiles.push({ x, y }); };
  if (kind === 'SLAM') {
    for (let y = 0; y < BA.H; y += 1) for (let x = 0; x < BA.W; x += 1) { const d = distToBoss({ x, y }); if (d >= 1 && d <= 2) add(x, y); }
  } else if (kind === 'SWEEP') {
    const parity = rand() < 0.5 ? 0 : 1;
    for (let y = parity; y < BA.H; y += 2) for (let x = 0; x < BA.W; x += 1) add(x, y);
  } else if (kind === 'BEAM') {
    const alive = fighters(room).filter((p) => p.ba.status === 'UP');
    const target = alive[Math.floor(rand() * alive.length)];
    const cx = target ? target.ba.x : Math.floor(rand() * BA.W);
    for (let x = cx - 1; x <= cx + 1; x += 1) for (let y = 0; y < BA.H; y += 1) add(x, y);
  } else {
    const seen = new Set();
    for (const p of fighters(room).filter((f) => f.ba.status === 'UP')) {
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const k = `${p.ba.x + dx},${p.ba.y + dy}`;
        if (!seen.has(k)) { seen.add(k); add(p.ba.x + dx, p.ba.y + dy); }
      }
    }
  }
  return tiles;
}

function nearestSafe(room, p, tiles) {
  const danger = new Set(tiles.map((t) => `${t.x},${t.y}`));
  let best = null;
  for (let y = 0; y < BA.H; y += 1) {
    for (let x = 0; x < BA.W; x += 1) {
      if (danger.has(`${x},${y}`) || !isWalkable(room, x, y)) continue;
      const path = findPath(room, p.ba, { x, y });
      if (!path.length) continue;
      if (!best || path.length < best.path.length) best = { x, y, path };
    }
  }
  return best;
}

// ---------------------------------------------------------------- helpers

function fighters(room) { return humanPlayers(room).filter((p) => p.ba && !p.ba.left); }
const shieldsUp = (b) => b.pylons.filter((p) => p.hp > 0).length;
const roleName = (id) => ROLES[id]?.name || 'Fighter';

function pushLog(room, text) {
  const b = room.bossArena;
  b.log.push({ text, at: Date.now() });
  if (b.log.length > 30) b.log.shift();
}

function publicState(room) {
  const b = room.bossArena;
  const now = Date.now();
  return {
    status: room.status,
    boss: { name: b.boss.name, title: b.boss.title, avatar: b.boss.avatar, hp: b.hp, maxHp: b.maxHp, shielded: shieldsUp(b) > 0 },
    pylons: b.pylons.map((p) => ({ id: p.id, name: p.name, x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp })),
    orbs: b.orbs.map((o) => ({ id: o.id, x: o.x, y: o.y })),
    telegraph: b.telegraph ? { kind: b.telegraph.kind, name: ATTACKS[b.telegraph.kind].name, tiles: b.telegraph.tiles, msLeft: Math.max(0, b.telegraph.at - now) } : null,
    timeLeft: b.timeLeft,
    pickLeft: room.status === STATUS.PICK ? Math.max(0, Math.ceil((b.pickEndsAt - now) / 1000)) : 0,
    squad: fighters(room).map((p) => ({
      id: p.id, name: p.nickname, avatar: p.avatar, role: p.ba.role, roleName: roleName(p.ba.role), color: p.ba.color, colorName: p.ba.colorName, shape: p.ba.shape,
      x: p.ba.x, y: p.ba.y, hp: p.ba.hp, status: p.ba.status, warded: p.ba.wardUntil > now, charges: p.ba.charges, busy: Boolean(p.ba.question), picked: p.ba.picked,
      reviveIn: p.ba.status === 'DOWN' ? Math.max(0, Math.ceil((p.ba.reviveAt - now) / 1000)) : 0, combo: p.ba.combo
    })),
    log: b.log.slice(-8)
  };
}

function arenaInfo(room) {
  const b = room.bossArena;
  return {
    w: BA.W, h: BA.H, bossBox: BOSS_BOX,
    boss: { name: b.boss.name, title: b.boss.title, avatar: b.boss.avatar, description: b.boss.description || '' },
    roles: Object.values(ROLES),
    ranges: { pylon: BA.RANGE_PYLON, boss: BA.RANGE_BOSS, ally: BA.RANGE_ALLY },
    attacks: Object.fromEntries(Object.entries(ATTACKS).map(([k, v]) => [k, v.name]))
  };
}

const emitState = (room) => io.to(room.pin).emit('ba-state', publicState(room));

// ---------------------------------------------------------------- start

const usable = (q) => Array.isArray(q?.choices) && q.choices.length >= 2 && q.choices.some((c) => c.isCorrect);
const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

function startBossArena(room) {
  if (room.timer) clearInterval(room.timer);
  const humans = humanPlayers(room);
  if (!humans.length) return;
  const n = humans.length;
  const scenario = room.bossRaid?.scenario || {};
  const shieldDefs = Object.entries(scenario.shields || { a: { name: 'Shield' }, b: { name: 'Shield' }, c: { name: 'Shield' } }).slice(0, 3);
  const shieldHp = 60 + 20 * n;
  const coreHp = 150 + 60 * n;
  const pool = (room.grandPrix?.questionPool?.length ? room.grandPrix.questionPool : questionBank).filter(usable);

  room.bossArena = {
    boss: { name: scenario.name || 'The Compliance Monolith', title: scenario.title || 'Accessibility Boss', avatar: scenario.avatar || '👾', description: scenario.description || '' },
    hp: coreHp,
    maxHp: coreHp,
    pylons: shieldDefs.map(([id, s], i) => ({ id, name: s.name || 'Shield', x: PYLON_SPOTS[i].x, y: PYLON_SPOTS[i].y, hp: shieldHp, maxHp: shieldHp })),
    orbs: [],
    orbSeq: 0,
    queue: shuffle(pool),
    pool,
    telegraph: null,
    nextAttackAt: 0,
    attackCount: 0,
    timeLeft: BA.ENRAGE_S,
    secondAt: 0,
    pickEndsAt: Date.now() + BA.PICK_S * 1000,
    lastTick: Date.now(),
    log: [],
    outcome: null
  };
  shuffle(humans).forEach((p, i) => {
    const [color, colorName, shape] = MARKERS[i % MARKERS.length];
    const [x, y] = SPAWNS[i % SPAWNS.length];
    p.ba = {
      x, y, role: ROLE_ORDER[i % ROLE_ORDER.length], picked: false, color, colorName, shape, hp: BA.PLAYER_HP, status: 'UP',
      path: [], lastStep: 0, question: null, questionAt: 0, orbLockUntil: 0, charges: 0, combo: 0, wardUntil: 0, reviveAt: 0,
      assist: false, damage: 0, healing: 0, wards: 0, revives: 0, correct: 0, answered: 0, hitsTaken: 0, left: false
    };
    p.score = 0;
  });
  room.status = STATUS.PICK;
  pushLog(room, `${room.bossArena.boss.name} blocks the way. Pick your roles!`);
  io.to(room.pin).emit('ba-started', { arena: arenaInfo(room), state: publicState(room) });
  room.timer = setInterval(() => tick(room), BA.TICK_MS);
}

function beginFight(room, now = Date.now()) {
  const b = room.bossArena;
  room.status = STATUS.FIGHT;
  b.nextAttackAt = now + BA.FIRST_ATTACK_MS;
  b.secondAt = now + 1000;
  topUpOrbs(room);
  pushLog(room, 'The fight begins!');
  io.to(room.pin).emit('ba-fight', { roles: fighters(room).map((p) => ({ id: p.id, name: p.nickname, role: p.ba.role })) });
  emitState(room);
}

// ---------------------------------------------------------------- orbs and questions

function topUpOrbs(room) {
  const b = room.bossArena;
  const want = Math.max(2, Math.min(8, fighters(room).length + 1));
  let guard = 0;
  while (b.orbs.length < want && guard < 200) {
    guard += 1;
    const x = Math.floor(Math.random() * BA.W);
    const y = Math.floor(Math.random() * BA.H);
    if (!isWalkable(room, x, y) || distToBoss({ x, y }) < 1) continue;
    if (b.orbs.some((o) => o.x === x && o.y === y)) continue;
    if (fighters(room).some((p) => p.ba.x === x && p.ba.y === y)) continue;
    b.orbSeq += 1;
    b.orbs.push({ id: `orb${b.orbSeq}`, x, y });
  }
}

function nextQuestion(b) {
  if (!b.queue.length) b.queue = shuffle(b.pool);
  return b.queue.shift() || questionBank.find(usable);
}

function openOrb(room, p, orb, now = Date.now()) {
  const b = room.bossArena;
  b.orbs = b.orbs.filter((o) => o !== orb);
  const q = nextQuestion(b);
  p.ba.question = q;
  p.ba.questionAt = now;
  io.to(p.id).emit('ba-question', { orbId: orb.id, question: sanitizeQuestionForPlayers(q), timeLimit: BA.QUESTION_MS / 1000 });
  setTimeout(() => { if (rooms.has(room.pin) || room.__test) topUpOrbs(room); }, 1500);
}

function tryPickUp(room, p, now) {
  const b = room.bossArena;
  if (p.ba.status !== 'UP' || p.ba.question || p.ba.orbLockUntil > now || room.status !== STATUS.FIGHT) return false;
  const orb = b.orbs.find((o) => o.x === p.ba.x && o.y === p.ba.y);
  if (!orb) return false;
  openOrb(room, p, orb, now);
  return true;
}

// ---------------------------------------------------------------- abilities

function coreDamage(b, base) {
  return Math.round(base * (1 - BA.SHIELD_REDUCTION * shieldsUp(b)));
}

/** Fire a stored charge if the role has a target in range. Returns the effect, or null when out of range. */
export function fireAbility(room, p, now = Date.now()) {
  const b = room.bossArena;
  const me = p.ba;
  const allies = fighters(room).filter((o) => chebyshev(o.ba, me) <= BA.RANGE_ALLY);
  let effect = null;
  if (me.role === 'BREAKER') {
    const pylon = b.pylons.filter((y) => y.hp > 0 && chebyshev(y, me) <= BA.RANGE_PYLON).sort((a, c) => chebyshev(a, me) - chebyshev(c, me))[0];
    if (pylon) {
      const dmg = Math.min(pylon.hp, BA.BREAK_DMG);
      pylon.hp -= dmg;
      me.damage += dmg;
      effect = { kind: 'BREAK', target: pylon.name, amount: dmg, shattered: pylon.hp === 0, text: `${p.nickname} cracked ${pylon.name} for ${dmg}${pylon.hp === 0 ? ' and shattered it!' : '.'}` };
      if (pylon.hp === 0) pushLog(room, `${pylon.name} is down!`);
    } else if (!shieldsUp(b) && distToBoss(me) <= BA.RANGE_PYLON) {
      const dmg = Math.min(b.hp, BA.BREAKER_CORE_DMG);
      b.hp -= dmg;
      me.damage += dmg;
      effect = { kind: 'STRIKE', target: b.boss.name, amount: dmg, text: `${p.nickname} smashed ${b.boss.name} for ${dmg}.` };
    }
  } else if (me.role === 'STRIKER') {
    if (distToBoss(me) <= BA.RANGE_BOSS) {
      const base = BA.STRIKE_DMG + Math.min(BA.STRIKE_COMBO_MAX, BA.STRIKE_COMBO * Math.max(0, me.combo - 1));
      const dmg = Math.min(b.hp, coreDamage(b, base));
      b.hp -= dmg;
      me.damage += dmg;
      effect = { kind: 'STRIKE', target: b.boss.name, amount: dmg, text: `${p.nickname} struck ${b.boss.name} for ${dmg}${shieldsUp(b) ? ' (shields soaked some)' : ''}.` };
    }
  } else if (me.role === 'MEDIC') {
    const hurt = allies.filter((o) => o.ba.status === 'DOWN' || o.ba.hp < BA.PLAYER_HP);
    if (hurt.length) {
      let healed = 0;
      const revived = [];
      for (const o of hurt) {
        if (o.ba.status === 'DOWN') { o.ba.status = 'UP'; o.ba.hp = BA.REVIVE_HP; revived.push(o.nickname); me.revives += 1; healed += BA.REVIVE_HP; io.to(o.id).emit('ba-revived', { by: p.nickname }); }
        else { const h = Math.min(BA.HEAL, BA.PLAYER_HP - o.ba.hp); o.ba.hp += h; healed += h; }
      }
      me.healing += healed;
      effect = { kind: 'HEAL', amount: healed, revived, text: `${p.nickname} healed ${hurt.length} ${hurt.length === 1 ? 'ally' : 'allies'}${revived.length ? ` and revived ${revived.join(', ')}` : ''}.` };
    }
  } else if (me.role === 'GUARDIAN') {
    const up = allies.filter((o) => o.ba.status === 'UP');
    for (const o of up) o.ba.wardUntil = now + BA.WARD_MS;
    me.wards += up.length;
    effect = { kind: 'WARD', amount: up.length, text: `${p.nickname} warded ${up.length === 1 ? 'themself' : `${up.length} fighters`} against the next hit.` };
  }
  if (!effect) return null;
  me.charges -= 1;
  p.score += effect.kind === 'WARD' ? 15 * effect.amount : effect.amount;
  io.to(room.pin).emit('ba-ability', { by: p.id, name: p.nickname, role: me.role, x: me.x, y: me.y, ...effect });
  if (b.hp <= 0) finish(room, true, `${b.boss.name} is defeated!`);
  return effect;
}

function rangeHint(room, p) {
  const b = room.bossArena;
  const me = p.ba;
  if (me.role === 'BREAKER') {
    const pylon = b.pylons.filter((y) => y.hp > 0).sort((a, c) => chebyshev(a, me) - chebyshev(c, me))[0];
    return pylon ? `Get within ${BA.RANGE_PYLON} tiles of ${pylon.name}, ${compass(pylon.x - me.x, pylon.y - me.y)}.` : `Get within ${BA.RANGE_PYLON} tiles of the boss.`;
  }
  if (me.role === 'STRIKER') return `Get within ${BA.RANGE_BOSS} tiles of the boss.`;
  if (me.role === 'MEDIC') return 'No one near you needs healing. Move close to a hurt or downed ally.';
  return 'Move closer to your allies.';
}

// ---------------------------------------------------------------- tick

function tick(room, now = Date.now()) {
  const b = room.bossArena;
  if (!b || (!rooms.has(room.pin) && !room.__test)) { if (room.timer) clearInterval(room.timer); room.timer = null; return; }
  b.lastTick = now;
  if (room.status === STATUS.PICK) {
    if (now >= b.pickEndsAt || fighters(room).every((p) => p.ba.picked)) beginFight(room, now);
    else if (Math.floor((b.pickEndsAt - now) / 1000) !== b.lastPickSecond) { b.lastPickSecond = Math.floor((b.pickEndsAt - now) / 1000); emitState(room); }
    return;
  }
  if (room.status !== STATUS.FIGHT) return;

  for (const p of fighters(room)) {
    const me = p.ba;
    if (me.status === 'DOWN' && now >= me.reviveAt) {
      me.status = 'UP';
      me.hp = BA.SELF_REVIVE_HP;
      io.to(p.id).emit('ba-revived', { by: null });
    }
    if (me.question && now - me.questionAt > BA.QUESTION_MS) {
      me.question = null;
      io.to(p.id).emit('ba-question-expired', {});
    }
    if (me.status === 'UP' && me.path.length && now - me.lastStep >= BA.STEP_MS) {
      const next = me.path[0];
      if (isWalkable(room, next.x, next.y)) {
        me.x = next.x; me.y = next.y; me.lastStep = now; me.path.shift();
        if (!me.path.length) io.to(p.id).emit('ba-arrived', {});
        tryPickUp(room, p, now);
      } else me.path = [];
    }
  }

  // Boss attacks: telegraph, then resolve
  if (b.telegraph && now >= b.telegraph.at) resolveAttack(room, now);
  else if (!b.telegraph && now >= b.nextAttackAt) startTelegraph(room, now);

  if (now >= b.secondAt) {
    b.secondAt = now + 1000;
    b.timeLeft = Math.max(0, b.timeLeft - 1);
    if (b.timeLeft === 60) io.to(room.pin).emit('ba-enrage-warning', { timeLeft: 60 });
    if (b.timeLeft <= 0) { finish(room, false, `${b.boss.name} enraged. The squad ran out of time.`); return; }
  }
  if (room.status === STATUS.FIGHT) emitState(room);
}

const ATTACK_CYCLE = ['SLAM', 'SWEEP', 'RAIN', 'BEAM'];

function startTelegraph(room, now = Date.now(), kind = null) {
  const b = room.bossArena;
  const k = kind || ATTACK_CYCLE[b.attackCount % ATTACK_CYCLE.length];
  b.attackCount += 1;
  const tiles = attackTiles(room, k);
  b.telegraph = { kind: k, tiles, at: now + BA.TELEGRAPH_MS };
  const danger = new Set(tiles.map((t) => `${t.x},${t.y}`));
  io.to(room.pin).emit('ba-telegraph', { kind: k, name: ATTACKS[k].name, hint: ATTACKS[k].hint, tiles, ms: BA.TELEGRAPH_MS });
  for (const p of fighters(room)) {
    if (p.ba.status !== 'UP') continue;
    const inZone = danger.has(`${p.ba.x},${p.ba.y}`);
    const safe = inZone ? nearestSafe(room, p, tiles) : null;
    if (inZone && safe && p.ba.assist) p.ba.path = safe.path;
    io.to(p.id).emit('ba-danger', {
      name: ATTACKS[k].name,
      inZone,
      safe: safe ? { x: safe.x, y: safe.y, steps: safe.path.length, dir: compass(safe.x - p.ba.x, safe.y - p.ba.y) } : null,
      assisted: Boolean(inZone && safe && p.ba.assist)
    });
  }
}

function resolveAttack(room, now = Date.now()) {
  const b = room.bossArena;
  const t = b.telegraph;
  b.telegraph = null;
  b.nextAttackAt = now + BA.ATTACK_GAP_MS;
  const danger = new Set(t.tiles.map((x) => `${x.x},${x.y}`));
  const hits = [];
  for (const p of fighters(room)) {
    const me = p.ba;
    if (me.status !== 'UP' || !danger.has(`${me.x},${me.y}`)) continue;
    if (me.wardUntil > now) { me.wardUntil = 0; hits.push({ id: p.id, name: p.nickname, warded: true, dmg: 0 }); continue; }
    me.hp = Math.max(0, me.hp - BA.ATTACK_DMG);
    me.hitsTaken += 1;
    const down = me.hp === 0;
    if (down) { me.status = 'DOWN'; me.reviveAt = now + BA.REVIVE_MS; me.path = []; me.question = null; }
    hits.push({ id: p.id, name: p.nickname, warded: false, dmg: BA.ATTACK_DMG, down, hp: me.hp });
  }
  io.to(room.pin).emit('ba-attack', { kind: t.kind, name: ATTACKS[t.kind].name, tiles: t.tiles, hits });
  if (hits.some((h) => h.down)) pushLog(room, `${hits.filter((h) => h.down).map((h) => h.name).join(', ')} went down!`);
  const alive = fighters(room).filter((p) => p.ba.status === 'UP');
  if (fighters(room).length && !alive.length) finish(room, false, `The whole squad is down. ${b.boss.name} wins this round.`);
}

// ---------------------------------------------------------------- finish

function finish(room, won, reason) {
  const b = room.bossArena;
  if (room.status === STATUS.OVER) return;
  if (room.timer) { clearInterval(room.timer); room.timer = null; }
  room.status = STATUS.OVER;
  b.outcome = won ? 'VICTORY' : 'DEFEAT';
  b.telegraph = null;
  for (const p of fighters(room)) if (won) p.score += 300;
  const ranked = fighters(room)
    .sort((a, c) => c.score - a.score)
    .map((p, i) => ({
      id: p.id, nickname: p.nickname, avatar: p.avatar, score: p.score, rank: i + 1, role: p.ba.role, roleName: roleName(p.ba.role),
      damage: p.ba.damage, healing: p.ba.healing, wards: p.ba.wards, revives: p.ba.revives, correct: p.ba.correct, answered: p.ba.answered
    }));
  recordHumanGame(room, ranked, ranked.reduce((n, p) => n + p.answered, 0));
  io.to(room.pin).emit('ba-finished', { won, reason, ranked, boss: b.boss, hp: b.hp, maxHp: b.maxHp });
}

// ---------------------------------------------------------------- handlers

function ctx(socket) {
  const room = rooms.get(socket.data.roomPin);
  if (!room || room.gameMode !== 'BOSS_ARENA' || !room.bossArena) return {};
  const p = room.players.get(socket.id);
  return { room, b: room.bossArena, p: p?.ba ? p : null };
}
const fail = (cb, error) => safeAck(cb, { success: false, error });

export function registerBossArenaHandlers(socket) {
  socket.on('ba-pick-role', (raw, cb) => {
    const { room, p } = ctx(socket);
    if (!p) return fail(cb, 'You are not in this fight.');
    if (room.status !== STATUS.PICK) return fail(cb, 'Roles are locked once the fight starts.');
    const role = String(raw?.role || '').toUpperCase();
    if (!ROLES[role]) return fail(cb, 'Unknown role.');
    p.ba.role = role;
    p.ba.picked = true;
    safeAck(cb, { success: true, role });
    emitState(room);
  });

  socket.on('ba-move', (raw, cb) => {
    const { room, p } = ctx(socket);
    if (!p || room.status !== STATUS.FIGHT) return fail(cb, 'Not now.');
    if (p.ba.status !== 'UP') return fail(cb, 'You are down. Wait for a Medic or get back up on your own.');
    const now = Date.now();
    if (now - p.ba.lastStep < BA.STEP_MS - 30) return fail(cb, 'Too fast.');
    const dx = Math.sign(Number(raw?.dx) || 0);
    const dy = dx ? 0 : Math.sign(Number(raw?.dy) || 0);
    p.ba.path = [];
    const nx = p.ba.x + dx;
    const ny = p.ba.y + dy;
    if (!isWalkable(room, nx, ny)) return safeAck(cb, { success: false, bump: true, error: inBoss(nx, ny) ? 'The boss is in the way.' : 'Blocked.' });
    p.ba.x = nx; p.ba.y = ny; p.ba.lastStep = now;
    const picked = tryPickUp(room, p, now);
    safeAck(cb, { success: true, x: nx, y: ny, picked });
  });

  socket.on('ba-goto', (raw, cb) => {
    const { room, b, p } = ctx(socket);
    if (!p || room.status !== STATUS.FIGHT) return fail(cb, 'Not now.');
    if (p.ba.status !== 'UP') return fail(cb, 'You are down.');
    const target = String(raw?.target || '');
    let spot = null;
    let label = '';
    const reachable = (cands) => cands.map((c) => ({ c, path: findPath(room, p.ba, c) })).filter((x) => x.path.length || (x.c.x === p.ba.x && x.c.y === p.ba.y)).sort((a, c) => a.path.length - c.path.length)[0];
    const ringAround = (cx, cy, r, fn = (x, y) => chebyshev({ x, y }, { x: cx, y: cy }) <= r) => {
      const out = [];
      for (let y = 0; y < BA.H; y += 1) for (let x = 0; x < BA.W; x += 1) if (fn(x, y) && isWalkable(room, x, y)) out.push({ x, y });
      return out;
    };
    if (target === 'orb') {
      const best = reachable(b.orbs.map((o) => ({ x: o.x, y: o.y })));
      if (best) { spot = best.c; label = 'the nearest question orb'; }
    } else if (target === 'boss') {
      const best = reachable(ringAround(0, 0, 0, (x, y) => distToBoss({ x, y }) === 1));
      if (best) { spot = best.c; label = 'the boss'; }
    } else if (target.startsWith('pylon:')) {
      const py = b.pylons.find((y) => y.id === target.slice(6));
      const best = py && reachable(ringAround(py.x, py.y, 1));
      if (best) { spot = best.c; label = py.name; }
    } else if (target.startsWith('ally:')) {
      const o = room.players.get(target.slice(5));
      const best = o?.ba && reachable(ringAround(o.ba.x, o.ba.y, 1));
      if (best) { spot = best.c; label = o.nickname; }
    } else if (target === 'safe' && b.telegraph) {
      const safe = nearestSafe(room, p, b.telegraph.tiles);
      if (safe) { spot = { x: safe.x, y: safe.y }; label = 'safety'; }
    }
    if (!spot) return fail(cb, 'No way to get there right now.');
    p.ba.path = findPath(room, p.ba, spot);
    safeAck(cb, { success: true, steps: p.ba.path.length, label });
  });

  socket.on('ba-stop', () => { const { p } = ctx(socket); if (p) p.ba.path = []; });

  socket.on('ba-assist', (raw, cb) => {
    const { p } = ctx(socket);
    if (!p) return fail(cb, 'You are not in this fight.');
    p.ba.assist = Boolean(raw?.on);
    safeAck(cb, { success: true, assist: p.ba.assist });
  });

  socket.on('ba-answer', (raw, cb) => {
    const { room, p } = ctx(socket);
    if (!p || room.status !== STATUS.FIGHT) return fail(cb, 'Not now.');
    const q = p.ba.question;
    if (!q) return fail(cb, 'No open question. Walk onto a question orb.');
    if (!isValidChoiceId(q, raw?.choiceId)) return fail(cb, 'Invalid choice.');
    const correctChoice = q.choices.find((c) => c.isCorrect);
    const isCorrect = Boolean(correctChoice && correctChoice.id === raw.choiceId);
    p.ba.question = null;
    p.ba.answered += 1;
    let effect = null;
    if (isCorrect) {
      p.ba.correct += 1;
      p.ba.combo += 1;
      p.ba.charges = Math.min(BA.MAX_CHARGES, p.ba.charges + 1);
      if (p.ba.status === 'UP') effect = fireAbility(room, p);
    } else {
      p.ba.combo = 0;
      p.ba.orbLockUntil = Date.now() + BA.ORB_LOCK_MS;
      gameStorage.recordMissedQuestion({
        nickname: p.nickname, questionId: q.id, questionText: q.question, topic: q.topic, domain: q.domain,
        domainName: q.domainName, selectedChoiceId: raw.choiceId, correctChoiceId: correctChoice?.id ?? null,
        explanation: q.explanation, funNote: q.funNote, cpaccRef: q.cpaccRef
      });
    }
    safeAck(cb, {
      success: true, isCorrect, correctChoiceId: correctChoice?.id ?? null, explanation: q.explanation || '',
      effect, charges: p.ba.charges, hint: isCorrect && !effect ? rangeHint(room, p) : null, combo: p.ba.combo
    });
    if (room.status === STATUS.FIGHT) emitState(room);
  });

  socket.on('ba-fire', (_raw, cb) => {
    const { room, p } = ctx(socket);
    if (!p || room.status !== STATUS.FIGHT) return fail(cb, 'Not now.');
    if (p.ba.status !== 'UP') return fail(cb, 'You are down.');
    if (p.ba.charges < 1) return fail(cb, 'No charge stored. Answer a question orb correctly to charge your ability.');
    const effect = fireAbility(room, p);
    if (!effect) return safeAck(cb, { success: false, error: `Out of range. ${rangeHint(room, p)}`, outOfRange: true });
    safeAck(cb, { success: true, effect, charges: p.ba.charges });
  });

  socket.on('ba-sync', (_raw, cb) => {
    const { room, p } = ctx(socket);
    if (!room) return fail(cb, 'No fight.');
    safeAck(cb, {
      success: true, arena: arenaInfo(room), state: publicState(room), assist: p?.ba.assist || false,
      question: p?.ba.question ? { question: sanitizeQuestionForPlayers(p.ba.question), timeLimit: Math.max(1, Math.round((BA.QUESTION_MS - (Date.now() - p.ba.questionAt)) / 1000)) } : null
    });
  });
}

export const bossArenaEngine = {
  start(room) { startBossArena(room); },
  onPlayerLeft(room) {
    if (!room.bossArena || room.status !== STATUS.FIGHT) return;
    if (!fighters(room).length) finish(room, false, 'Everyone left the arena.');
  },
  onPlayerRejoined(room, socket, player) {
    if (!room.bossArena || !player?.ba || room.status === 'LOBBY') return;
    socket.emit('ba-started', { arena: arenaInfo(room), state: publicState(room) });
  }
};

export const __test = { tick, startTelegraph, resolveAttack, beginFight, fireAbility, attackTiles, nearestSafe, publicState, topUpOrbs, openOrb, STATUS };
