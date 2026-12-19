// Tangle Town: a crew fixes inaccessible places around a top-down town while one secret Tangler
// sabotages fixes right beside them. A tangled mission ties up the crew member who owns that skill
// for the rest of the game. Meetings and votes decide who the Tangler is.
// The server owns every position, question, tangle and vote; clients only send intents.
import { humanPlayers, io, recordHumanGame, rooms } from '../rooms.js';
import { isValidChoiceId, safeAck } from '../lib/security.js';
import { questionBank } from '../banks.js';
import { gameStorage } from '../storage.js';
import { sanitizeQuestionForPlayers } from '../lib/sanitize.js';
import { filterQuestionPool } from '../roomFactory.js';
import {
  BELL, ROLES, SITES, SPAWN, chebyshev, findPath, isWalkable, publicMap, ringSpots, standingSpotNear, zoneAt
} from './tangleTownMap.js';

export const TT = {
  TICK_MS: 125,
  STEP_MIN_MS: 110,
  SIGHT: 5,
  HEARING: 9,
  WORK_RANGE: 1,
  TANGLE_RANGE: 2,
  REPORT_RANGE: 2,
  BELL_RANGE: 1,
  TANGLE_MS: 4000,
  TANGLE_COOLDOWN_MS: 45000,
  FIRST_TANGLE_MS: 30000,
  CLEANUP_MS: 60000,
  MEETING_S: 60,
  RESULT_MS: 4000,
  ANSWER_PACE_MS: 1500,
  WRONG_LOCK_MS: 3000,
  CREDITS_PER_STEP: 2,
  FOOTPRINT_MS: 15000,
  CHAT_GAP_MS: 900,
  CHAT_MAX: 160,
  DEFAULT_TIME_S: 480
};

const STATUS = { PLAY: 'TT_PLAY', MEETING: 'TT_MEETING', RESULT: 'TT_RESULT', PODIUM: 'TT_PODIUM' };

// Dual-coded player markers: a color and a shape, never color alone
const MARKERS = [
  ['#f87171', 'Red', 'circle'], ['#38bdf8', 'Blue', 'square'], ['#facc15', 'Yellow', 'triangle'],
  ['#4ade80', 'Green', 'diamond'], ['#c084fc', 'Purple', 'star'], ['#fb923c', 'Orange', 'hexagon'],
  ['#f472b6', 'Pink', 'circle'], ['#e2e8f0', 'White', 'square'], ['#2dd4bf', 'Teal', 'triangle'],
  ['#a3e635', 'Lime', 'diamond'], ['#fda4af', 'Rose', 'star'], ['#93c5fd', 'Sky', 'hexagon']
];

// Built-environment questions stay at CPACC Body of Knowledge depth
const BUILT_TAGS = new Set([
  'built-environment-accessibility', 'built-environment', 'universal-design', '7-principles-of-universal-design',
  'the-curb-cut-effect-', 'continuous-route', 'clear-wayfinding', 'door-and-lift-maintenance', 'integrated-entrance',
  'construction-detour', 'reachable-tactile-map', 'usable-elevator-controls', 'obstructing-furniture',
  'lighting-and-contrast', 'route-to-service-counter', 'restroom-access', 'emergency-information', 'reach-ranges',
  'size-and-space', 'space', 'mobility', 'transportation', 'physical-effort', 'low-physical-effort', 'equitable-use',
  'meeting-room-communication', 'barrier-removal', 'acaa'
]);
const BUILT_WORDS = /\b(ramp|curb|sidewalk|doorway|entrance|elevator|stairs?|restroom|parking|signage|wayfinding|building|service counter|reach range|transit|lighting|built environment|physical space|wheelchair)\b/i;

export function isBuiltQuestion(q) {
  if (String(q.certification || '').toUpperCase() !== 'CPACC') return false;
  return (q.tags || []).some((t) => BUILT_TAGS.has(t)) || BUILT_WORDS.test(`${q.question} ${q.topic || ''}`);
}

function usable(q) { return Array.isArray(q.choices) && q.choices.length >= 2 && q.choices.some((c) => c.isCorrect); }

export function buildQuestionPools(certTrack = 'all') {
  const track = filterQuestionPool({ certTrack }).filter(usable);
  const allBuilt = questionBank.filter((q) => usable(q) && isBuiltQuestion(q));
  const trackBuilt = track.filter(isBuiltQuestion);
  const digital = track.filter((q) => !isBuiltQuestion(q));
  return {
    built: trackBuilt.length >= 8 ? trackBuilt : allBuilt,
    digital: digital.length ? digital : questionBank.filter((q) => usable(q) && !isBuiltQuestion(q))
  };
}

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

export function pickSites(world) {
  const digital = SITES.filter((s) => s.world === 'digital');
  const built = SITES.filter((s) => s.world === 'built');
  if (world === 'digital') return digital;
  if (world === 'built') return built;
  return [...shuffle(digital).slice(0, 3), ...shuffle(built).slice(0, 3)];
}

const roleName = (id) => ROLES[id]?.name || 'Crew';
const nameOf = (room, id) => room.players.get(id)?.nickname || 'Someone';

// ---------------------------------------------------------------- visibility

// Indoors you see everyone in the same building. Outdoors you see within SIGHT tiles.
export function canSee(a, b) {
  const za = zoneAt(a.x, a.y);
  const zb = zoneAt(b.x, b.y);
  if (za.indoor || zb.indoor) return za.indoor && zb.indoor && za.id === zb.id;
  return chebyshev(a, b) <= TT.SIGHT;
}

function ttPlayers(room) { return humanPlayers(room).filter((p) => p.tt); }
function activePlayers(room) { return ttPlayers(room).filter((p) => p.tt.status === 'ACTIVE'); }
function activeCrew(room) { return activePlayers(room).filter((p) => p.id !== room.tangleTown.tanglerId); }

// ---------------------------------------------------------------- public state

function sitePublic(s) {
  return {
    id: s.id, name: s.name, zone: s.zone, world: s.world, role: s.role, roleName: roleName(s.role), x: s.x, y: s.y,
    stage: s.stage, step: s.step, steps: s.steps, credits: s.credits, needed: TT.CREDITS_PER_STEP,
    tiedName: s.tiedName || null, tiedText: s.stage === 'TANGLED' ? s.tiedText : null,
    reported: Boolean(s.reported), cleanupLeft: s.stage === 'TANGLED' ? Math.max(0, Math.ceil((s.cleanupEndsAt - Date.now()) / 1000)) : 0
  };
}

function meterOf(t) {
  const total = t.sites.reduce((n, s) => n + s.steps, 0);
  const done = t.sites.reduce((n, s) => n + (s.stage === 'FIXED' ? s.steps : s.stage === 'TANGLED' ? 0 : s.step), 0);
  return total ? Math.round((done / total) * 100) : 0;
}

function roster(room) {
  return ttPlayers(room).map((p) => ({
    id: p.id, name: p.nickname, avatar: p.avatar, color: p.tt.color, colorName: p.tt.colorName, shape: p.tt.shape,
    role: p.tt.role, roleName: roleName(p.tt.role), status: p.tt.status
  }));
}

function publicState(room) {
  const t = room.tangleTown;
  return {
    status: room.status,
    world: t.world,
    timeLeft: t.timeLeft,
    totalTime: t.totalTime,
    meter: meterOf(t),
    sites: t.sites.map(sitePublic),
    roster: roster(room),
    meeting: t.meeting ? meetingPublic(room) : null,
    log: t.log.slice(-8)
  };
}

function meetingPublic(room) {
  const m = room.tangleTown.meeting;
  return {
    reason: m.reason, calledBy: m.calledBy, siteName: m.siteName || null, evidence: m.evidence || null,
    timeLeft: m.timeLeft, voted: [...m.votes.keys()], chat: m.chat.slice(-40)
  };
}

function broadcastState(room) {
  io.to(room.pin).emit('tt-state', publicState(room));
}

function pushLog(room, text) {
  const t = room.tangleTown;
  t.log.push({ text, at: Date.now() });
  if (t.log.length > 40) t.log = t.log.slice(-40);
}

function sendPrivate(room, p) {
  const t = room.tangleTown;
  const isTangler = p.id === t.tanglerId;
  io.to(p.id).emit('tt-you', {
    id: p.id,
    role: p.tt.role,
    roleName: roleName(p.tt.role),
    isTangler,
    color: p.tt.color,
    colorName: p.tt.colorName,
    shape: p.tt.shape,
    status: p.tt.status,
    bellUsed: p.tt.bellUsed,
    tangleReadyIn: isTangler ? Math.max(0, Math.ceil((p.tt.cooldownUntil - Date.now()) / 1000)) : null
  });
}

// What one player sees this tick: themselves plus everyone in sight
function viewFor(room, p) {
  const others = [];
  for (const o of ttPlayers(room)) {
    if (o.id === p.id || o.tt.status === 'EJECTED' || o.tt.status === 'LEFT') continue;
    if (!canSee(p.tt, o.tt)) continue;
    others.push({
      id: o.id, name: o.nickname, avatar: o.avatar, x: o.tt.x, y: o.tt.y, color: o.tt.color, shape: o.tt.shape,
      status: o.tt.status, working: Boolean(o.tt.workSite)
    });
  }
  const z = zoneAt(p.tt.x, p.tt.y);
  return {
    x: p.tt.x, y: p.tt.y, zone: z.id, zoneName: z.name, walking: p.tt.path.length > 0,
    tangling: Boolean(p.tt.tangle), tangleLeftMs: p.tt.tangle ? Math.max(0, p.tt.tangle.endsAt - Date.now()) : 0,
    others
  };
}

// ---------------------------------------------------------------- game flow

function startTangleTown(room) {
  if (room.timer) clearInterval(room.timer);
  const humans = humanPlayers(room);
  if (humans.length === 0) return;
  const world = ['digital', 'built', 'both'].includes(room.settings.ttWorld) ? room.settings.ttWorld : 'both';
  const siteDefs = pickSites(world);
  const steps = humans.length < 5 ? 2 : 3;
  const totalTime = room.settings.timeLimit >= 240 ? room.settings.timeLimit : TT.DEFAULT_TIME_S;

  room.tangleTown = {
    world,
    pools: buildQuestionPools(room.settings.certTrack),
    sites: siteDefs.map((s) => ({ ...s, stage: 'BARRIER', step: 0, steps: steps + 1, credits: 0, contributors: new Set() })),
    tanglerId: null,
    timeLeft: totalTime,
    totalTime,
    tickCount: 0,
    meeting: null,
    resultTimer: null,
    footprints: new Map(),
    log: [],
    outcome: null
  };
  const t = room.tangleTown;

  // Roles: only roles that own a site in this town, spread as evenly as possible
  const roleIds = [...new Set(t.sites.map((s) => s.role))];
  const order = shuffle(humans);
  const tangler = order[Math.floor(Math.random() * order.length)];
  t.tanglerId = tangler.id;
  const spots = ringSpots(SPAWN, order.length);
  order.forEach((p, i) => {
    const [color, colorName, shape] = MARKERS[i % MARKERS.length];
    p.tt = {
      x: spots[i].x, y: spots[i].y, role: roleIds[i % roleIds.length], status: 'ACTIVE', color, colorName, shape,
      path: [], lastStep: 0, workSite: null, question: null, servedAt: 0, lockUntil: {}, seen: [],
      bellUsed: false, tangle: null, cooldownUntil: Date.now() + TT.FIRST_TANGLE_MS, chatAt: 0, tiedSite: null,
      correct: 0, fixes: 0
    };
    p.score = 0;
  });

  room.status = STATUS.PLAY;
  pushLog(room, 'The crew arrives in Tangle Town. One of you is the Tangler.');
  io.to(room.pin).emit('tt-game-started', { map: publicMap(), ...publicState(room) });
  order.forEach((p) => sendPrivate(room, p));

  room.timer = setInterval(() => tick(room), TT.TICK_MS);
  room.timer.unref?.();
}

function tick(room) {
  if (!rooms.has(room.pin)) { clearInterval(room.timer); return; }
  const t = room.tangleTown;
  if (!t || room.status === STATUS.PODIUM) return;
  t.tickCount += 1;
  const now = Date.now();
  if (t.tickCount % 4 === 0) pushVoiceLists(room);
  const second = t.tickCount % Math.round(1000 / TT.TICK_MS) === 0;

  if (room.status === STATUS.PLAY) {
    // Walk players along their Go-to paths, one tile per tick
    for (const p of ttPlayers(room)) {
      if (p.tt.status !== 'ACTIVE' || !p.tt.path.length) continue;
      const next = p.tt.path.shift();
      if (isWalkable(next.x, next.y)) { p.tt.x = next.x; p.tt.y = next.y; }
      else p.tt.path = [];
      if (!p.tt.path.length && p.tt.arriveSay) {
        io.to(p.id).emit('tt-arrived', { target: p.tt.arriveSay });
        p.tt.arriveSay = null;
      }
    }
    // Footprints: who was in which zone, and when
    for (const p of activePlayers(room)) {
      const z = zoneAt(p.tt.x, p.tt.y).id;
      if (!t.footprints.has(z)) t.footprints.set(z, new Map());
      t.footprints.get(z).set(p.id, now);
    }
    // Tangles in progress: whoever can see the Tangler is a witness
    for (const p of activePlayers(room)) {
      const tg = p.tt.tangle;
      if (!tg) continue;
      for (const o of activePlayers(room)) {
        if (o.id === p.id || tg.witnesses.has(o.id) || !canSee(o.tt, p.tt)) continue;
        tg.witnesses.add(o.id);
        o.tt.seen.push({ who: p.nickname, site: tg.siteName, at: now });
        io.to(o.id).emit('tt-witness', { name: p.nickname, color: p.tt.colorName, siteName: tg.siteName, x: p.tt.x, y: p.tt.y });
      }
      if (now >= tg.endsAt) completeTangle(room, p);
    }
    // Cleanups finish: the tangle is cleared and the site needs a fresh audit
    for (const s of t.sites) {
      if (s.stage === 'TANGLED' && now >= s.cleanupEndsAt) {
        s.stage = 'BARRIER'; s.step = 0; s.credits = 0; s.reported = false; s.evidence = null;
        pushLog(room, `${s.name} is cleared. It needs a fresh audit.`);
        broadcastState(room);
      }
    }
    for (const p of ttPlayers(room)) io.to(p.id).emit('tt-view', viewFor(room, p));
    if (second) {
      t.timeLeft -= 1;
      io.to(room.pin).emit('tt-clock', { timeLeft: t.timeLeft, meter: meterOf(t) });
      if (t.timeLeft % 5 === 0 && t.sites.some((s) => s.stage === 'TANGLED')) broadcastState(room); // keep cleanup countdowns fresh
      if (t.timeLeft <= 0) finish(room, 'TANGLER_TIME', 'The clock ran out before the town was fixed. The Tangler wins.');
    }
  } else if (room.status === STATUS.MEETING && second) {
    const m = t.meeting;
    m.timeLeft -= 1;
    io.to(room.pin).emit('tt-meeting-tick', { timeLeft: m.timeLeft, voted: [...m.votes.keys()] });
    if (m.timeLeft <= 0) settleMeeting(room);
  }
}

function cancelTangle(room, p, reason) {
  if (!p.tt.tangle) return;
  p.tt.tangle = null;
  io.to(p.id).emit('tt-tangle-cancelled', { reason });
}

function stopWork(p) { p.tt.workSite = null; p.tt.question = null; }

function completeTangle(room, tangler) {
  const t = room.tangleTown;
  const tg = tangler.tt.tangle;
  tangler.tt.tangle = null;
  const site = t.sites.find((s) => s.id === tg.siteId);
  if (!site || site.stage !== 'AUDITED') return;
  const now = Date.now();
  tangler.tt.cooldownUntil = now + TT.TANGLE_COOLDOWN_MS;

  // Footprints in that zone in the last 15 seconds become the evidence
  const prints = t.footprints.get(site.zone) || new Map();
  const evidence = [...prints.entries()]
    .filter(([, at]) => now - at <= TT.FOOTPRINT_MS)
    .map(([id]) => nameOf(room, id));

  // Tie up the site's specialist, else the closest active crew member
  const crew = activeCrew(room);
  const specialists = crew.filter((c) => c.tt.role === site.role);
  const pool = specialists.length ? specialists : crew;
  const victim = pool.sort((a, b) => chebyshev(a.tt, site) - chebyshev(b.tt, site))[0] || null;

  site.stage = 'TANGLED';
  site.step = 0;
  site.credits = 0;
  site.reported = false;
  site.tangledAt = now;
  site.cleanupEndsAt = now + TT.CLEANUP_MS;
  site.evidence = { minutesAgo: 0, footprints: evidence, at: now };
  site.tiedName = victim?.nickname || null;

  if (victim) {
    victim.tt.status = 'TIED';
    victim.tt.tiedSite = site.id;
    victim.tt.path = [];
    stopWork(victim);
    cancelTangle(room, victim, 'tied');
    const spot = standingSpotNear(site, victim.tt);
    victim.tt.x = spot.x;
    victim.tt.y = spot.y;
    io.to(victim.id).emit('tt-tied-up', { siteName: site.name, tiedText: site.tiedText, tangleText: site.tangleText });
    sendPrivate(room, victim);
  }
  for (const p of ttPlayers(room)) if (p.tt.workSite === site.id) stopWork(p);

  pushLog(room, `${site.name} was tangled: someone ${site.tangleText}.${victim ? ` ${victim.nickname} is tied up ${site.tiedText}.` : ''}`);
  io.to(room.pin).emit('tt-tangled', { siteId: site.id, siteName: site.name, x: site.x, y: site.y, tangleText: site.tangleText, victimName: victim?.nickname || null, tiedText: site.tiedText });
  sendPrivate(room, tangler);
  broadcastState(room);
  checkWin(room);
}

function checkWin(room) {
  const t = room.tangleTown;
  if (room.status === STATUS.PODIUM) return true;
  if (t.sites.every((s) => s.stage === 'FIXED')) {
    finish(room, 'CREW_FIXED', 'Every site in town is accessible. The crew wins!');
    return true;
  }
  const tanglerHere = room.players.get(t.tanglerId);
  if (!tanglerHere || tanglerHere.tt?.status !== 'ACTIVE') return false;
  if (activeCrew(room).length <= 1) {
    finish(room, 'TANGLER_TIED', 'Too much of the crew is tied up to finish the town. The Tangler wins.');
    return true;
  }
  return false;
}

function finish(room, outcome, reason) {
  const t = room.tangleTown;
  if (room.status === STATUS.PODIUM) return;
  if (room.timer) { clearInterval(room.timer); room.timer = null; }
  if (t.resultTimer) { clearTimeout(t.resultTimer); t.resultTimer = null; }
  room.status = STATUS.PODIUM;
  t.outcome = outcome;
  const crewWon = outcome.startsWith('CREW');
  for (const p of ttPlayers(room)) {
    const isTangler = p.id === t.tanglerId;
    if (crewWon && !isTangler) p.score += 300;
    if (!crewWon && isTangler) p.score += 400;
  }
  const ranked = ttPlayers(room)
    .sort((a, b) => b.score - a.score)
    .map((p, i) => ({
      id: p.id, nickname: p.nickname, avatar: p.avatar, score: p.score, rank: i + 1,
      isTangler: p.id === t.tanglerId, role: roleName(p.tt.role), status: p.tt.status, fixes: p.tt.fixes, correct: p.tt.correct
    }));
  recordHumanGame(room, ranked, ranked.reduce((n, p) => n + p.correct, 0));
  io.to(room.pin).emit('tt-game-finished', { outcome, reason, crewWon, tanglerName: nameOf(room, t.tanglerId), ranked, sites: t.sites.map(sitePublic) });
}

// ---------------------------------------------------------------- meetings

function startMeeting(room, { reason, caller, site }) {
  const t = room.tangleTown;
  for (const p of ttPlayers(room)) { p.tt.path = []; stopWork(p); cancelTangle(room, p, 'meeting'); }
  if (site) site.reported = true;
  t.meeting = {
    reason,
    calledBy: caller.nickname,
    siteName: site?.name || null,
    evidence: site?.evidence
      ? { siteName: site.name, tangleText: site.tangleText, secondsAgo: Math.round((Date.now() - site.evidence.at) / 1000), footprints: site.evidence.footprints, tiedName: site.tiedName }
      : null,
    timeLeft: TT.MEETING_S,
    votes: new Map(),
    chat: []
  };
  room.status = STATUS.MEETING;
  pushLog(room, reason === 'REPORT' ? `${caller.nickname} reported the tangle at ${site.name}.` : `${caller.nickname} rang the town hall bell.`);
  io.to(room.pin).emit('tt-meeting', publicState(room));
}

function settleMeeting(room) {
  const t = room.tangleTown;
  const m = t.meeting;
  if (!m || room.status !== STATUS.MEETING) return;
  const counts = new Map();
  for (const [voterId, suspect] of m.votes) {
    const voter = room.players.get(voterId);
    if (!voter?.tt || voter.tt.status !== 'ACTIVE' || suspect === 'SKIP') continue;
    const target = room.players.get(suspect);
    if (!target?.tt || target.tt.status !== 'ACTIVE') continue;
    counts.set(suspect, (counts.get(suspect) || 0) + 1);
  }
  let top = null;
  let best = 0;
  let tie = false;
  for (const [id, n] of counts) {
    if (n > best) { best = n; top = id; tie = false; } else if (n === best) tie = true;
  }
  const skips = [...m.votes.values()].filter((v) => v === 'SKIP').length;
  const ejected = !tie && top && best > skips ? room.players.get(top) : null;
  const tally = [...counts.entries()].map(([id, n]) => ({ name: nameOf(room, id), votes: n }));
  t.meeting = null;

  if (ejected) {
    ejected.tt.status = 'EJECTED';
    const wasTangler = ejected.id === t.tanglerId;
    pushLog(room, `${ejected.nickname} was voted out${wasTangler ? ' and was the Tangler!' : ', but was not the Tangler.'}`);
    io.to(room.pin).emit('tt-meeting-result', { ejectedName: ejected.nickname, wasTangler, tally, skips });
    sendPrivate(room, ejected);
    if (wasTangler) { finish(room, 'CREW_VOTE', `The crew caught the Tangler: ${ejected.nickname}!`); return; }
  } else {
    pushLog(room, 'No one was voted out.');
    io.to(room.pin).emit('tt-meeting-result', { ejectedName: null, wasTangler: false, tally, skips });
  }
  if (checkWin(room)) return;

  // Everyone still active regroups outside town hall; the Tangler's tool recharges
  room.status = STATUS.RESULT;
  const active = activePlayers(room);
  ringSpots(SPAWN, active.length).forEach((spot, i) => { active[i].tt.x = spot.x; active[i].tt.y = spot.y; });
  const tangler = room.players.get(t.tanglerId);
  if (tangler?.tt) tangler.tt.cooldownUntil = Date.now() + TT.RESULT_MS + TT.FIRST_TANGLE_MS;
  t.resultTimer = setTimeout(() => {
    t.resultTimer = null;
    if (room.status !== STATUS.RESULT) return;
    room.status = STATUS.PLAY;
    broadcastState(room);
    if (tangler?.tt) sendPrivate(room, tangler);
  }, TT.RESULT_MS);
  t.resultTimer.unref?.();
  broadcastState(room);
}

// ---------------------------------------------------------------- chat

// Quick phrases: one tap, blanks filled from pick lists. The server writes the text.
export const QUICK_PHRASES = {
  SAW: { text: 'I saw {player} at {site}.', needs: ['player', 'site'] },
  HELP: { text: 'Help me at {site}!', needs: ['site'] },
  WAS_AT: { text: 'I was at {site}.', needs: ['site'] },
  TRUST: { text: 'I trust {player}.', needs: ['player'] },
  SUS: { text: '{player} is suspicious.', needs: ['player'] },
  WHERE: { text: 'Where is everyone?', needs: [] },
  WITH_ME: { text: '{player} was with me.', needs: ['player'] },
  SKIP: { text: "I'm skipping this vote.", needs: [] },
  NOT_ME: { text: "It wasn't me!", needs: [] }
};

export function buildChatText(room, payload) {
  const t = room.tangleTown;
  if (payload && typeof payload.phrase === 'string') {
    const def = QUICK_PHRASES[payload.phrase];
    if (!def) return null;
    let text = def.text;
    if (def.needs.includes('player')) {
      const target = room.players.get(payload.playerId);
      if (!target?.tt) return null;
      text = text.replace('{player}', target.nickname);
    }
    if (def.needs.includes('site')) {
      const site = SITES.find((s) => s.id === payload.siteId) || (payload.siteId === 'townhall-bell' ? { name: 'the town hall bell' } : null);
      if (!site) return null;
      text = text.replace('{site}', site.name);
    }
    return { text, phrase: payload.phrase };
  }
  const raw = typeof payload?.text === 'string' ? payload.text : '';
  // eslint-disable-next-line no-control-regex
  const text = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TT.CHAT_MAX);
  if (!text || !t) return null;
  return { text, phrase: null };
}

// ---------------------------------------------------------------- voice
// Peer-to-peer push-to-talk. The server relays signaling and tells each player who may hear them
// (speakTo) and whom they may hear (hearFrom). Honest clients gate both sides, so a tied-up or
// voted-out player is muted for everyone, and during play voice only reaches players in sight.

export function iceServers() {
  try {
    if (process.env.TT_ICE_SERVERS) {
      const list = JSON.parse(process.env.TT_ICE_SERVERS);
      if (Array.isArray(list) && list.length) return list;
    }
  } catch { /* fall back */ }
  const list = [{ urls: 'stun:stun.l.google.com:19302' }];
  if (process.env.TURN_URL) {
    list.push({ urls: process.env.TURN_URL, username: process.env.TURN_USERNAME || '', credential: process.env.TURN_CREDENTIAL || '' });
  }
  return list;
}

// Who can hear whom right now
export function voiceLists(room, p) {
  const empty = { canSpeak: false, speakTo: [], hearFrom: [] };
  if (!p?.tt || !p.tt.voice) return empty;
  const meeting = room.status === STATUS.MEETING || room.status === STATUS.RESULT;
  const play = room.status === STATUS.PLAY;
  if (!meeting && !play) return empty;
  const others = ttPlayers(room).filter((o) => o.id !== p.id && o.tt.voice && o.tt.status !== 'LEFT');
  const hears = (speaker, listener) => {
    if (speaker.tt.status !== 'ACTIVE') return false;
    if (meeting) return true;
    if (listener.tt.status === 'EJECTED') return false;
    return canSee(speaker.tt, listener.tt);
  };
  return {
    canSpeak: p.tt.status === 'ACTIVE',
    speakTo: others.filter((o) => hears(p, o)).map((o) => o.id),
    hearFrom: others.filter((o) => hears(o, p)).map((o) => o.id)
  };
}

function pushVoiceLists(room) {
  for (const p of ttPlayers(room)) {
    if (!p.tt.voice) continue;
    const lists = voiceLists(room, p);
    const key = JSON.stringify(lists);
    if (key === p.tt.voiceKey) continue;
    p.tt.voiceKey = key;
    io.to(p.id).emit('tt-voice-lists', lists);
  }
}

// ---------------------------------------------------------------- socket handlers

function ctx(socket) {
  const room = rooms.get(socket.data.roomPin);
  if (!room || room.gameMode !== 'TANGLE_TOWN' || !room.tangleTown) return {};
  const p = room.players.get(socket.id);
  return { room, t: room.tangleTown, p: p?.tt ? p : null };
}

const fail = (cb, error) => safeAck(cb, { success: false, error });

export function registerTangleTownHandlers(socket) {
  socket.on('tt-move', (raw) => {
    const { room, p } = ctx(socket);
    if (!p || room.status !== STATUS.PLAY || p.tt.status !== 'ACTIVE') return;
    const dx = Math.sign(Number(raw?.dx) || 0);
    const dy = Math.sign(Number(raw?.dy) || 0);
    if ((dx && dy) || (!dx && !dy)) return;
    const now = Date.now();
    if (now - p.tt.lastStep < TT.STEP_MIN_MS) return;
    p.tt.lastStep = now;
    p.tt.path = [];
    p.tt.arriveSay = null;
    cancelTangle(room, p, 'moved');
    if (p.tt.workSite) stopWork(p);
    const nx = p.tt.x + dx;
    const ny = p.tt.y + dy;
    if (isWalkable(nx, ny)) { p.tt.x = nx; p.tt.y = ny; }
    else io.to(p.id).emit('tt-bump', { x: nx, y: ny });
  });

  // Go-to travel: walk the shortest route to a site, the bell, a zone or a visible player
  socket.on('tt-goto', (raw, cb) => {
    const { room, t, p } = ctx(socket);
    if (!p || room.status !== STATUS.PLAY || p.tt.status !== 'ACTIVE') return fail(cb, 'You cannot travel right now.');
    const target = String(raw?.target || '');
    let dest = null;
    let label = '';
    const site = t.sites.find((s) => s.id === target);
    if (site) { dest = standingSpotNear(site, p.tt); label = site.name; }
    else if (target === 'bell') { dest = standingSpotNear(BELL, p.tt); label = 'the town hall bell'; }
    else if (target.startsWith('zone:')) {
      const zoneId = target.slice(5);
      const zoneSites = t.sites.filter((s) => s.zone === zoneId);
      const anchor = zoneSites[0] || (zoneId === 'townhall' ? BELL : null) || (zoneId === 'streets' ? SPAWN : null);
      if (anchor) { dest = standingSpotNear(anchor, p.tt); label = zoneAt(anchor.x, anchor.y).name; }
    }
    if (!dest) return fail(cb, 'Unknown destination.');
    const path = findPath(p.tt, dest);
    cancelTangle(room, p, 'moved');
    if (p.tt.workSite) stopWork(p);
    p.tt.path = path;
    p.tt.arriveSay = label;
    if (!path.length) io.to(p.id).emit('tt-arrived', { target: label });
    safeAck(cb, { success: true, steps: path.length, label });
  });

  socket.on('tt-stop', () => {
    const { p } = ctx(socket);
    if (p) { p.tt.path = []; p.tt.arriveSay = null; }
  });

  socket.on('tt-work', (raw, cb) => {
    const { room, t, p } = ctx(socket);
    if (!p || room.status !== STATUS.PLAY) return fail(cb, 'Not now.');
    if (p.tt.status !== 'ACTIVE') return fail(cb, 'You are tied up and cannot work on missions.');
    const site = t.sites.find((s) => s.id === raw?.siteId) || t.sites.find((s) => chebyshev(s, p.tt) <= TT.WORK_RANGE);
    if (!site || chebyshev(site, p.tt) > TT.WORK_RANGE) return fail(cb, 'Stand next to a mission site to work on it.');
    if (site.stage === 'FIXED') return fail(cb, `${site.name} is already fixed.`);
    if (site.stage === 'TANGLED') return fail(cb, `${site.name} is tangled. It is being cleaned up.`);
    const lockLeft = (p.tt.lockUntil[site.id] || 0) - Date.now();
    if (lockLeft > 0) return fail(cb, `Take a breath. You can try ${site.name} again in ${Math.ceil(lockLeft / 1000)} seconds.`);
    cancelTangle(room, p, 'working');
    p.tt.path = [];

    if (!p.tt.question || p.tt.workSite !== site.id) {
      const pool = t.pools[site.world] || [];
      const recent = new Set(p.tt.recentQ || []);
      const fresh = pool.filter((q) => !recent.has(q.id));
      const from = fresh.length ? fresh : pool;
      const q = from[Math.floor(Math.random() * from.length)];
      if (!q) return fail(cb, 'No questions are available for this site.');
      p.tt.question = q;
      p.tt.recentQ = [...(p.tt.recentQ || []), q.id].slice(-30);
      p.tt.servedAt = Date.now();
      p.tt.workSite = site.id;
    }
    const specialist = p.tt.role === site.role;
    safeAck(cb, {
      success: true,
      site: sitePublic(site),
      stage: site.stage === 'BARRIER' ? 'audit' : 'fix',
      specialist,
      credit: specialist ? TT.CREDITS_PER_STEP : 1,
      question: sanitizeQuestionForPlayers(p.tt.question)
    });
  });

  socket.on('tt-answer', (raw, cb) => {
    const { room, t, p } = ctx(socket);
    if (!p || room.status !== STATUS.PLAY || p.tt.status !== 'ACTIVE' || !p.tt.question) return fail(cb, 'No question is open.');
    const site = t.sites.find((s) => s.id === p.tt.workSite);
    const q = p.tt.question;
    if (!site || chebyshev(site, p.tt) > TT.WORK_RANGE) { stopWork(p); return fail(cb, 'You walked away from the site.'); }
    if (!isValidChoiceId(q, raw?.choiceId)) return fail(cb, 'Invalid choice.');
    if (Date.now() - p.tt.servedAt < TT.ANSWER_PACE_MS) return fail(cb, 'Too fast. Read the question first.');
    const correct = q.choices.find((c) => c.isCorrect);
    const isCorrect = correct?.id === raw.choiceId;
    stopWork(p);
    let finished = false;
    if (isCorrect && (site.stage === 'BARRIER' || site.stage === 'AUDITED')) {
      p.tt.correct += 1;
      p.score += 100;
      site.credits += p.tt.role === site.role ? TT.CREDITS_PER_STEP : 1;
      site.contributors.add(p.id);
      if (site.credits >= TT.CREDITS_PER_STEP) {
        site.credits = 0;
        site.step += 1;
        if (site.stage === 'BARRIER') { site.stage = 'AUDITED'; pushLog(room, `${site.name} was audited. The fix is under way.`); }
        if (site.step >= site.steps) {
          site.stage = 'FIXED';
          finished = true;
          p.tt.fixes += 1;
          for (const id of site.contributors) { const c = room.players.get(id); if (c) c.score += 150; }
          pushLog(room, `${site.name} is fixed and accessible!`);
          io.to(room.pin).emit('tt-fixed', { siteId: site.id, siteName: site.name, x: site.x, y: site.y });
        }
      }
      broadcastState(room);
    } else if (!isCorrect) {
      p.tt.lockUntil[site.id] = Date.now() + TT.WRONG_LOCK_MS;
      gameStorage.recordMissedQuestion({
        nickname: p.nickname, questionId: q.id, questionText: q.question, topic: q.topic, domain: q.domain,
        domainName: q.domainName, selectedChoiceId: raw.choiceId, correctChoiceId: correct?.id || null,
        explanation: q.explanation, funNote: q.funNote, cpaccRef: q.cpaccRef
      });
    }
    safeAck(cb, {
      success: true, isCorrect, correctChoiceId: correct?.id, explanation: q.explanation || '',
      questionId: q.id, site: sitePublic(site), finished, lockSeconds: isCorrect ? 0 : TT.WRONG_LOCK_MS / 1000
    });
    if (finished) checkWin(room);
  });

  // The Tangler holds (or toggles) Tangle for 4 seconds right beside an audited site
  socket.on('tt-tangle-start', (raw, cb) => {
    const { room, t, p } = ctx(socket);
    if (!p || room.status !== STATUS.PLAY || p.tt.status !== 'ACTIVE') return fail(cb, 'Not now.');
    if (p.id !== t.tanglerId) return fail(cb, 'Only the Tangler can do that.');
    if (p.tt.tangle) return fail(cb, 'Already tangling.');
    const wait = p.tt.cooldownUntil - Date.now();
    if (wait > 0) return fail(cb, `Your tangle kit recharges in ${Math.ceil(wait / 1000)} seconds.`);
    const site = t.sites
      .filter((s) => s.stage === 'AUDITED' && chebyshev(s, p.tt) <= TT.TANGLE_RANGE)
      .sort((a, b) => chebyshev(a, p.tt) - chebyshev(b, p.tt))[0];
    if (!site) return fail(cb, 'Get within 2 steps of a site that has been audited but not yet fixed.');
    p.tt.path = [];
    stopWork(p);
    p.tt.tangle = { siteId: site.id, siteName: site.name, endsAt: Date.now() + TT.TANGLE_MS, witnesses: new Set() };
    // Everyone in earshot hears the tangling sound from where the Tangler stands
    for (const o of ttPlayers(room)) {
      if (o.id === p.id || o.tt.status === 'EJECTED') continue;
      const sameZone = zoneAt(o.tt.x, o.tt.y).id === zoneAt(p.tt.x, p.tt.y).id;
      if (sameZone || chebyshev(o.tt, p.tt) <= TT.HEARING) {
        io.to(o.id).emit('tt-tangle-sound', { x: p.tt.x, y: p.tt.y, ms: TT.TANGLE_MS, zoneName: zoneAt(p.tt.x, p.tt.y).name, muffled: !sameZone });
      }
    }
    safeAck(cb, { success: true, siteName: site.name, ms: TT.TANGLE_MS });
  });

  socket.on('tt-tangle-cancel', () => {
    const { room, p } = ctx(socket);
    if (p) cancelTangle(room, p, 'stopped');
  });

  socket.on('tt-report', (raw, cb) => {
    const { room, t, p } = ctx(socket);
    if (!p || room.status !== STATUS.PLAY) return fail(cb, 'Not now.');
    if (p.tt.status !== 'ACTIVE') return fail(cb, 'Tied-up players cannot report.');
    const site = t.sites.find((s) => s.stage === 'TANGLED' && !s.reported && chebyshev(s, p.tt) <= TT.REPORT_RANGE);
    if (!site) return fail(cb, 'There is no unreported tangle next to you.');
    safeAck(cb, { success: true });
    startMeeting(room, { reason: 'REPORT', caller: p, site });
  });

  socket.on('tt-ring-bell', (raw, cb) => {
    const { room, p } = ctx(socket);
    if (!p || room.status !== STATUS.PLAY) return fail(cb, 'Not now.');
    if (p.tt.status !== 'ACTIVE') return fail(cb, 'Tied-up players cannot ring the bell.');
    if (p.tt.bellUsed) return fail(cb, 'You have already rung the bell this game.');
    if (chebyshev(BELL, p.tt) > TT.BELL_RANGE) return fail(cb, 'Stand next to the town hall bell to ring it.');
    p.tt.bellUsed = true;
    safeAck(cb, { success: true });
    sendPrivate(room, p);
    startMeeting(room, { reason: 'BELL', caller: p });
  });

  socket.on('tt-vote', (raw, cb) => {
    const { room, t, p } = ctx(socket);
    if (!p || room.status !== STATUS.MEETING || !t.meeting) return fail(cb, 'There is no vote right now.');
    if (p.tt.status !== 'ACTIVE') return fail(cb, 'Only active players can vote.');
    const suspect = raw?.suspectId === 'SKIP' ? 'SKIP' : String(raw?.suspectId || '');
    if (suspect !== 'SKIP' && room.players.get(suspect)?.tt?.status !== 'ACTIVE') return fail(cb, 'You can only vote for an active player.');
    t.meeting.votes.set(p.id, suspect);
    safeAck(cb, { success: true });
    io.to(room.pin).emit('tt-meeting-tick', { timeLeft: t.meeting.timeLeft, voted: [...t.meeting.votes.keys()] });
    if (t.meeting.votes.size >= activePlayers(room).length) settleMeeting(room);
  });

  // Chat: room-wide in meetings; during play it only reaches players who can see you
  socket.on('tt-chat', (raw, cb) => {
    const { room, t, p } = ctx(socket);
    if (!p) return fail(cb, 'Not in this game.');
    if (p.tt.status !== 'ACTIVE') return fail(cb, 'Tied-up and voted-out players can read chat but not post.');
    if (room.status !== STATUS.PLAY && room.status !== STATUS.MEETING) return fail(cb, 'Chat is closed right now.');
    const now = Date.now();
    if (now - p.tt.chatAt < TT.CHAT_GAP_MS) return fail(cb, 'Slow down a little.');
    const built = buildChatText(room, raw);
    if (!built) return fail(cb, 'Nothing to send.');
    p.tt.chatAt = now;
    const msg = {
      id: `${now}-${p.id.slice(-4)}`, fromId: p.id, name: p.nickname, color: p.tt.color, colorName: p.tt.colorName,
      shape: p.tt.shape, text: built.text, phrase: built.phrase, at: now,
      scope: room.status === STATUS.MEETING ? 'meeting' : 'nearby'
    };
    if (room.status === STATUS.MEETING) {
      t.meeting.chat.push(msg);
      io.to(room.pin).emit('tt-chat-msg', msg);
    } else {
      for (const o of ttPlayers(room)) {
        if (o.id === p.id || (o.tt.status !== 'EJECTED' && canSee(p.tt, o.tt))) io.to(o.id).emit('tt-chat-msg', msg);
      }
    }
    safeAck(cb, { success: true });
  });

  socket.on('tt-voice-join', (raw, cb) => {
    const { room, p } = ctx(socket);
    if (!p) return fail(cb, 'Not in this game.');
    p.tt.voice = true;
    p.tt.voiceKey = null;
    const peers = ttPlayers(room).filter((o) => o.id !== p.id && o.tt.voice).map((o) => o.id);
    for (const id of peers) io.to(id).emit('tt-voice-peer', { id: p.id, name: p.nickname, joined: true });
    safeAck(cb, { success: true, iceServers: iceServers(), peers });
    pushVoiceLists(room);
  });

  socket.on('tt-voice-leave', () => {
    const { room, p } = ctx(socket);
    if (!p?.tt.voice) return;
    p.tt.voice = false;
    for (const o of ttPlayers(room)) if (o.id !== p.id && o.tt.voice) io.to(o.id).emit('tt-voice-peer', { id: p.id, joined: false });
    pushVoiceLists(room);
  });

  // Relay WebRTC offers, answers and candidates between two voice players in the same game
  socket.on('tt-voice-signal', (raw) => {
    const { room, p } = ctx(socket);
    if (!p?.tt.voice || !raw || typeof raw !== 'object') return;
    const to = room.players.get(raw.to);
    if (!to?.tt?.voice || to.id === p.id) return;
    const data = raw.data;
    if (!data || typeof data !== 'object') return;
    const size = JSON.stringify(data).length;
    if (size > 12000) return;
    const now = Date.now();
    p.tt.sigWindow = (p.tt.sigWindow || []).filter((at) => now - at < 1000);
    if (p.tt.sigWindow.length > 60) return;
    p.tt.sigWindow.push(now);
    io.to(to.id).emit('tt-voice-signal', { from: p.id, data });
  });

  // Live captions of what someone says, delivered to exactly the people who can hear them
  socket.on('tt-voice-caption', (raw) => {
    const { room, p } = ctx(socket);
    if (!p?.tt.voice || p.tt.status !== 'ACTIVE') return;
    const text = buildChatText(room, { text: raw?.text })?.text;
    if (!text) return;
    const now = Date.now();
    if (now - (p.tt.captionAt || 0) < 500) return;
    p.tt.captionAt = now;
    const msg = {
      id: `${now}-c${p.id.slice(-4)}`, fromId: p.id, name: p.nickname, color: p.tt.color, colorName: p.tt.colorName,
      shape: p.tt.shape, text, phrase: null, caption: true, at: now,
      scope: room.status === STATUS.PLAY ? 'nearby' : 'meeting'
    };
    const { speakTo } = voiceLists(room, p);
    const listeners = new Set(speakTo);
    // Captions also reach listeners who read along without voice turned on
    for (const o of ttPlayers(room)) {
      if (o.id === p.id) continue;
      const meeting = room.status !== STATUS.PLAY;
      if (meeting || (o.tt.status !== 'EJECTED' && canSee(p.tt, o.tt))) listeners.add(o.id);
    }
    if (room.status === STATUS.MEETING && room.tangleTown.meeting) room.tangleTown.meeting.chat.push(msg);
    for (const id of listeners) io.to(id).emit('tt-chat-msg', msg);
    io.to(p.id).emit('tt-chat-msg', msg);
    if (room.status !== STATUS.PLAY) io.to(room.hostSocketId).emit('tt-chat-msg', msg);
  });

  // Full snapshot on demand (screen reader "where am I", reconnects)
  socket.on('tt-sync', (raw, cb) => {
    const { room, p } = ctx(socket);
    if (!room) return fail(cb, 'No game.');
    safeAck(cb, { success: true, map: publicMap(), state: publicState(room), view: p ? viewFor(room, p) : null });
    if (p) sendPrivate(room, p);
  });
}

export const tangleTownEngine = {
  start(room) { startTangleTown(room); },
  onPlayerLeft(room, socketId) {
    const p = room.players.get(socketId);
    if (p?.tt) { p.tt.path = []; stopWork(p); p.tt.tangle = null; }
  },
  onPlayerRejoined(room, socket, player) {
    if (!room.tangleTown || !player?.tt || room.status === 'LOBBY') return;
    socket.emit('tt-game-started', { map: publicMap(), ...publicState(room) });
    sendPrivate(room, player);
  }
};

// Exposed for tests
export const __test = { tick, pushVoiceLists, canSee, meterOf, settleMeeting, startMeeting, completeTangle, checkWin, viewFor, publicState, STATUS };
