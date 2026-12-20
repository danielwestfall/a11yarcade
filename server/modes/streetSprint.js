// Street Sprint: a street race around a downtown loop (the Grand Prix remix).
// Cars drive themselves; racers steer between three lanes to dodge obstacles, draft behind each
// other and fire nitro. At every curve the whole field gets the same question: the fastest correct
// answer takes the inside line and the lead, other correct answers gain ground, and wrong answers run wide.
// The server owns every position and question; clients only send lane changes, nitro and answers.
import { humanPlayers, io, recordHumanGame, rooms } from '../rooms.js';
import { isValidChoiceId, safeAck } from '../lib/security.js';
import { questionBank } from '../banks.js';
import { gameStorage } from '../storage.js';
import { sanitizeQuestionForPlayers } from '../lib/sanitize.js';
import {
  CURVES_PER_LAP, INSIDE_LANE, LANES, LANE_NAMES, OBSTACLE_TYPES, OUTSIDE_LANE, TRACK,
  curveName, curveStartS, generateObstacles, publicTrack, segmentAt
} from './streetSprintTrack.js';

export const SS = {
  TICK_MS: 100,
  COUNTDOWN_S: 3,
  BASE_SPEED: 42, // m/s
  DRAFT_BONUS: 6,
  DRAFT_MIN: 4,
  DRAFT_MAX: 30,
  NITRO_BONUS: 22,
  NITRO_MS: 2200,
  NITRO_MAX: 3,
  ACCEL: 14, // m/s² back up to speed
  BRAKE: 24,
  HIT_SPEED: 0.45, // speed kept after hitting an obstacle
  HIT_GRACE_MS: 1200,
  LANE_GAP_MS: 160,
  BRAKE_ZONE: 30, // the curve question fires this far before the curve
  CURVE_S: 15,
  RESULT_MS: 3500,
  ASSIST_LOOKAHEAD: 50,
  FINISH_GRACE_MS: 15000,
  INSIDE_GAP: 12, // how far ahead of the old leader the inside line puts you
  GAIN_SECOND: 18,
  GAIN_OTHER: 10,
  WIDE_SPEED: 0.6,
  MIN_CURVES: 4,
  MAX_CURVES: 12
};

const STATUS = { COUNTDOWN: 'SS_COUNTDOWN', RACE: 'SS_RACE', CURVE: 'SS_CURVE', RESULT: 'SS_RESULT', PODIUM: 'SS_PODIUM' };

const MARKERS = [
  ['#f87171', 'Red', 'circle'], ['#38bdf8', 'Blue', 'square'], ['#facc15', 'Yellow', 'triangle'],
  ['#4ade80', 'Green', 'diamond'], ['#c084fc', 'Purple', 'star'], ['#fb923c', 'Orange', 'hexagon'],
  ['#f472b6', 'Pink', 'circle'], ['#e2e8f0', 'White', 'square'], ['#2dd4bf', 'Teal', 'triangle'],
  ['#a3e635', 'Lime', 'diamond'], ['#fda4af', 'Rose', 'star'], ['#93c5fd', 'Sky', 'hexagon']
];

const usable = (q) => Array.isArray(q?.choices) && q.choices.length >= 2 && q.choices.some((c) => c.isCorrect);
const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const ordinal = (n) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

function racers(room) { return humanPlayers(room).filter((p) => p.ss && !p.ss.left); }
function stillRacing(room) { return racers(room).filter((p) => !p.ss.finished); }

// ---------------------------------------------------------------- state for clients

function carPublic(p, now) {
  const c = p.ss;
  return {
    id: p.id, s: Math.round(c.s * 10) / 10, lane: c.lane, v: Math.round(c.v), nitro: c.nitroUntil > now,
    charges: c.charges, finished: c.finished, rank: c.finishRank || null, drafting: c.drafting
  };
}

function standings(room) {
  return racers(room)
    .sort((a, b) => {
      if (a.ss.finishRank && b.ss.finishRank) return a.ss.finishRank - b.ss.finishRank;
      if (a.ss.finishRank) return -1;
      if (b.ss.finishRank) return 1;
      return b.ss.s - a.ss.s;
    })
    .map((p, i) => ({ id: p.id, name: p.nickname, place: i + 1, s: Math.round(p.ss.s), finished: p.ss.finished }));
}

function rosterPublic(room) {
  return racers(room).map((p) => ({ id: p.id, name: p.nickname, avatar: p.avatar, color: p.ss.color, colorName: p.ss.colorName, shape: p.ss.shape }));
}

function raceInfo(room) {
  const r = room.streetSprint;
  return {
    track: publicTrack(),
    laps: r.laps,
    raceLength: r.raceLength,
    curves: r.curves,
    obstacles: r.obstacles,
    roster: rosterPublic(room),
    status: room.status,
    quizCurves: r.quizCurves,
    curveIndex: r.nextCurve
  };
}

function emitTick(room) {
  const now = Date.now();
  io.to(room.pin).emit('ss-tick', { status: room.status, at: now, cars: racers(room).map((p) => carPublic(p, now)) });
}

// ---------------------------------------------------------------- start

function startStreetSprint(room) {
  if (room.timer) clearInterval(room.timer);
  const humans = humanPlayers(room);
  if (humans.length === 0) return;
  const quizCurves = Math.min(SS.MAX_CURVES, Math.max(SS.MIN_CURVES, Number(room.settings.questionCount) || 8));
  const laps = Math.ceil(quizCurves / CURVES_PER_LAP);
  const pool = (room.grandPrix?.questionPool?.length ? room.grandPrix.questionPool : questionBank).filter(usable);

  room.streetSprint = {
    laps,
    raceLength: laps * TRACK.lapLength,
    quizCurves,
    curves: Array.from({ length: laps * CURVES_PER_LAP }, (_, n) => ({ n, s: curveStartS(n), name: curveName(n), quiz: n < quizCurves })),
    obstacles: generateObstacles(laps),
    queue: shuffle(pool),
    used: new Set(),
    nextCurve: 0,
    curve: null,
    phaseTimer: null,
    countdown: SS.COUNTDOWN_S,
    finishedCount: 0,
    firstFinishAt: 0,
    lastTick: Date.now(),
    history: []
  };

  // Starting grid: two cars per row, staggered across lanes
  shuffle(humans).forEach((p, i) => {
    const [color, colorName, shape] = MARKERS[i % MARKERS.length];
    p.ss = {
      s: -Math.floor(i / 2) * 8 - (i % 2) * 4, lane: [1, 0, 2][i % 3], v: 0, color, colorName, shape,
      charges: 1, nitroUntil: 0, graceUntil: 0, laneAt: 0, assist: false, drafting: false,
      finished: false, finishRank: 0, finishedAt: 0, correct: 0, insideLines: 0, hits: 0, left: false
    };
    p.score = 0;
    p.finished = false;
  });

  room.status = STATUS.COUNTDOWN;
  io.to(room.pin).emit('ss-race-started', raceInfo(room));
  emitTick(room);
  room.timer = setInterval(() => tick(room), SS.TICK_MS);
}

// ---------------------------------------------------------------- tick

function obstacleAhead(r, car, lane, within) {
  return r.obstacles.find((o) => o.lane === lane && o.s > car.s && o.s - car.s <= within);
}

function tick(room, now = Date.now()) {
  const r = room.streetSprint;
  if (!r || (!rooms.has(room.pin) && !room.__test)) { if (room.timer) clearInterval(room.timer); room.timer = null; return; }
  const dt = Math.min(0.25, (now - r.lastTick) / 1000);
  r.lastTick = now;

  if (room.status === STATUS.COUNTDOWN) {
    r.countdownMs = (r.countdownMs ?? SS.COUNTDOWN_S * 1000) - dt * 1000;
    const left = Math.ceil(r.countdownMs / 1000);
    if (left !== r.countdown) {
      r.countdown = left;
      if (left > 0) io.to(room.pin).emit('ss-countdown', { left });
    }
    if (r.countdownMs <= 0) {
      room.status = STATUS.RACE;
      io.to(room.pin).emit('ss-go', {});
    }
    return;
  }
  if (room.status !== STATUS.RACE) return;

  const cars = stillRacing(room);
  for (const p of cars) {
    const c = p.ss;
    // Drafting: tuck in behind another car in your lane
    c.drafting = cars.some((o) => o !== p && o.ss.lane === c.lane && o.ss.s - c.s >= SS.DRAFT_MIN && o.ss.s - c.s <= SS.DRAFT_MAX);
    const target = SS.BASE_SPEED + (c.drafting ? SS.DRAFT_BONUS : 0) + (c.nitroUntil > now ? SS.NITRO_BONUS : 0);
    if (c.v < target) c.v = Math.min(target, c.v + SS.ACCEL * dt);
    else c.v = Math.max(target, c.v - SS.BRAKE * dt);

    // Steering assist: slide out of the way of an obstacle ahead
    if (c.assist && obstacleAhead(r, c, c.lane, SS.ASSIST_LOOKAHEAD)) {
      const free = [c.lane - 1, c.lane + 1].filter((l) => l >= 0 && l < LANES && !obstacleAhead(r, c, l, SS.ASSIST_LOOKAHEAD + 20));
      if (free.length) { c.lane = free[0]; c.laneAt = now; io.to(p.id).emit('ss-lane', { lane: c.lane, assist: true }); }
    }

    const prev = c.s;
    c.s += c.v * dt;
    for (const o of r.obstacles) {
      if (o.s <= prev) continue;
      if (o.s > c.s) break;
      if (o.lane === c.lane && c.graceUntil <= now) {
        c.v *= SS.HIT_SPEED;
        c.graceUntil = now + SS.HIT_GRACE_MS;
        c.hits += 1;
        io.to(p.id).emit('ss-hit', { type: o.type, name: OBSTACLE_TYPES[o.type].name, lane: o.lane });
      }
    }
    if (c.s >= r.raceLength) finishCar(room, p, now);
  }

  // The leader reaching a curve's braking zone stops the field for the curve question
  const leaderS = Math.max(-Infinity, ...stillRacing(room).map((p) => p.ss.s));
  if (r.nextCurve < r.quizCurves && leaderS >= curveStartS(r.nextCurve) - SS.BRAKE_ZONE) {
    startCurve(room, now);
  }

  emitTick(room);
  if (stillRacing(room).length === 0 || (r.firstFinishAt && now - r.firstFinishAt > SS.FINISH_GRACE_MS)) finishRace(room);
}

function finishCar(room, p, now) {
  const r = room.streetSprint;
  const c = p.ss;
  c.s = r.raceLength;
  c.finished = true;
  r.finishedCount += 1;
  c.finishRank = r.finishedCount;
  c.finishedAt = now;
  p.finished = true;
  if (!r.firstFinishAt) r.firstFinishAt = now;
  io.to(room.pin).emit('ss-car-finished', { id: p.id, name: p.nickname, rank: c.finishRank });
}

// ---------------------------------------------------------------- curves

function pickQuestion(r) {
  if (!r.queue.length) r.queue = shuffle([...r.used].map((id) => r.byId?.get(id)).filter(Boolean));
  const q = r.queue.shift() || questionBank.find(usable);
  r.byId = r.byId || new Map();
  r.byId.set(q.id, q);
  r.used.add(q.id);
  return q;
}

function startCurve(room, now = Date.now()) {
  const r = room.streetSprint;
  const n = r.nextCurve;
  const q = pickQuestion(r);
  r.curve = { n, name: curveName(n), question: q, askedAt: now, answers: new Map() };
  room.status = STATUS.CURVE;
  for (const p of racers(room)) p.ss.v = Math.min(p.ss.v, SS.BASE_SPEED * 0.7);
  io.to(room.pin).emit('ss-curve', {
    n, name: r.curve.name, lap: Math.floor(n / CURVES_PER_LAP) + 1, of: r.quizCurves,
    question: sanitizeQuestionForPlayers(q), timeLimit: SS.CURVE_S
  });
  r.phaseTimer = setTimeout(() => settleCurve(room), SS.CURVE_S * 1000);
}

function settleCurve(room, now = Date.now()) {
  const r = room.streetSprint;
  const cv = r.curve;
  if (!cv || room.status !== STATUS.CURVE) return;
  if (r.phaseTimer) { clearTimeout(r.phaseTimer); r.phaseTimer = null; }
  const q = cv.question;
  const correctChoice = q.choices.find((c) => c.isCorrect);
  const field = racers(room).filter((p) => !p.ss.finished);
  const leaderS = Math.max(...field.map((p) => p.ss.s));
  const correct = field.filter((p) => cv.answers.get(p.id)?.correct).sort((a, b) => cv.answers.get(a.id).ms - cv.answers.get(b.id).ms);

  const order = [];
  correct.forEach((p, i) => {
    const c = p.ss;
    const a = cv.answers.get(p.id);
    c.correct += 1;
    c.charges = Math.min(SS.NITRO_MAX, c.charges + (i === 0 ? 2 : 1));
    if (i === 0) {
      // Placed after everyone else's gains below, so the winner always comes out in front
      c.lane = INSIDE_LANE;
      c.insideLines += 1;
      c.v = SS.BASE_SPEED + 8;
      p.score += 150;
    } else {
      c.s += i === 1 ? SS.GAIN_SECOND : SS.GAIN_OTHER;
      p.score += Math.max(40, 100 - 10 * i);
    }
    order.push({ id: p.id, name: p.nickname, ms: a.ms, correct: true, line: i === 0 ? 'inside' : 'clean' });
  });
  for (const p of field) {
    if (cv.answers.get(p.id)?.correct) continue;
    const a = cv.answers.get(p.id);
    p.ss.lane = OUTSIDE_LANE;
    p.ss.v = SS.BASE_SPEED * SS.WIDE_SPEED;
    order.push({ id: p.id, name: p.nickname, ms: a?.ms ?? null, correct: false, line: 'wide', answered: Boolean(a) });
  }

  const winner = correct[0];
  if (winner) {
    const front = Math.max(leaderS, ...field.filter((p) => p !== winner).map((p) => p.ss.s));
    winner.ss.s = Math.max(winner.ss.s, front + SS.INSIDE_GAP);
  }
  const result = {
    n: cv.n, name: cv.name, correctChoiceId: correctChoice?.id ?? null, correctText: correctChoice?.text || '',
    explanation: q.explanation || '', winnerId: winner?.id || null, winnerName: winner?.nickname || null,
    order, standings: standings(room)
  };
  r.history.push({ n: cv.n, winnerId: result.winnerId });
  r.curve = null;
  r.nextCurve += 1;
  room.status = STATUS.RESULT;
  io.to(room.pin).emit('ss-curve-result', result);
  emitTick(room);
  r.phaseTimer = setTimeout(() => {
    r.phaseTimer = null;
    if (room.status !== STATUS.RESULT) return;
    r.lastTick = Date.now();
    room.status = STATUS.RACE;
    io.to(room.pin).emit('ss-go', { after: cv.n });
  }, SS.RESULT_MS);
  return result;
}

// ---------------------------------------------------------------- finish

function finishRace(room) {
  const r = room.streetSprint;
  if (room.status === STATUS.PODIUM) return;
  if (room.timer) { clearInterval(room.timer); room.timer = null; }
  if (r.phaseTimer) { clearTimeout(r.phaseTimer); r.phaseTimer = null; }
  room.status = STATUS.PODIUM;
  const st = standings(room);
  const field = st.length;
  const ranked = st.map((row) => {
    const p = room.players.get(row.id);
    p.score += Math.max(0, (field - row.place) * 50) + (row.place === 1 ? 200 : 0);
    return {
      id: p.id, nickname: p.nickname, avatar: p.avatar, rank: row.place, score: p.score, distance: Math.round(p.ss.s),
      correct: p.ss.correct, insideLines: p.ss.insideLines, hits: p.ss.hits, finished: p.ss.finished
    };
  });
  recordHumanGame(room, ranked, r.quizCurves);
  io.to(room.pin).emit('ss-race-finished', { ranked });
}

// ---------------------------------------------------------------- handlers

function ctx(socket) {
  const room = rooms.get(socket.data.roomPin);
  if (!room || room.gameMode !== 'STREET_SPRINT' || !room.streetSprint) return {};
  const p = room.players.get(socket.id);
  return { room, r: room.streetSprint, p: p?.ss ? p : null };
}
const fail = (cb, error) => safeAck(cb, { success: false, error });

export function registerStreetSprintHandlers(socket) {
  socket.on('ss-lane', (raw, cb) => {
    const { room, p } = ctx(socket);
    if (!p || p.ss.finished) return fail(cb, 'You are not racing.');
    if (![STATUS.RACE, STATUS.COUNTDOWN].includes(room.status)) return fail(cb, 'Wait for the green light.');
    const now = Date.now();
    if (now - p.ss.laneAt < SS.LANE_GAP_MS) return fail(cb, 'Too fast.');
    const dir = Number(raw?.dir) < 0 ? -1 : 1;
    const lane = p.ss.lane + dir;
    if (lane < 0 || lane >= LANES) return safeAck(cb, { success: false, error: `You are already in the ${LANE_NAMES[p.ss.lane]}.`, edge: true });
    p.ss.lane = lane;
    p.ss.laneAt = now;
    safeAck(cb, { success: true, lane });
  });

  socket.on('ss-nitro', (_raw, cb) => {
    const { room, p } = ctx(socket);
    if (!p || p.ss.finished) return fail(cb, 'You are not racing.');
    if (room.status !== STATUS.RACE) return fail(cb, 'Nitro works on the straights.');
    const now = Date.now();
    if (p.ss.nitroUntil > now) return fail(cb, 'Nitro is already burning.');
    if (p.ss.charges < 1) return fail(cb, 'No nitro left. Answer curve questions correctly to earn more.');
    p.ss.charges -= 1;
    p.ss.nitroUntil = now + SS.NITRO_MS;
    safeAck(cb, { success: true, charges: p.ss.charges });
  });

  socket.on('ss-assist', (raw, cb) => {
    const { p } = ctx(socket);
    if (!p) return fail(cb, 'You are not racing.');
    p.ss.assist = Boolean(raw?.on);
    safeAck(cb, { success: true, assist: p.ss.assist });
  });

  socket.on('ss-answer', (raw, cb) => {
    const { room, r, p } = ctx(socket);
    if (!p || p.ss.finished) return fail(cb, 'You are not racing.');
    if (room.status !== STATUS.CURVE || !r.curve) return fail(cb, 'No curve question right now.');
    if (r.curve.answers.has(p.id)) return fail(cb, 'You already answered this curve.');
    const q = r.curve.question;
    if (!isValidChoiceId(q, raw?.choiceId)) return fail(cb, 'Invalid choice.');
    const correctChoice = q.choices.find((c) => c.isCorrect);
    const correct = Boolean(correctChoice && correctChoice.id === raw.choiceId);
    const ms = Date.now() - r.curve.askedAt;
    r.curve.answers.set(p.id, { choiceId: raw.choiceId, correct, ms });
    if (!correct) {
      gameStorage.recordMissedQuestion({
        nickname: p.nickname, questionId: q.id, questionText: q.question, topic: q.topic, domain: q.domain,
        domainName: q.domainName, selectedChoiceId: raw.choiceId, correctChoiceId: correctChoice?.id ?? null,
        explanation: q.explanation, funNote: q.funNote, cpaccRef: q.cpaccRef
      });
    }
    // The result is revealed for everyone at once, so nobody learns the answer early
    safeAck(cb, { success: true, ms });
    const field = racers(room).filter((o) => !o.ss.finished);
    io.to(room.pin).emit('ss-answered', { count: r.curve.answers.size, total: field.length });
    if (field.every((o) => r.curve.answers.has(o.id))) settleCurve(room);
  });

  socket.on('ss-sync', (_raw, cb) => {
    const { room, p } = ctx(socket);
    if (!room) return fail(cb, 'No race.');
    const r = room.streetSprint;
    const now = Date.now();
    safeAck(cb, {
      success: true,
      info: raceInfo(room),
      cars: racers(room).map((o) => carPublic(o, now)),
      curve: r.curve ? { n: r.curve.n, name: r.curve.name, question: sanitizeQuestionForPlayers(r.curve.question), timeLeft: Math.max(0, SS.CURVE_S - Math.round((now - r.curve.askedAt) / 1000)), answered: p ? r.curve.answers.has(p.id) : false } : null,
      assist: p?.ss.assist || false
    });
  });
}

export const streetSprintEngine = {
  start(room) { startStreetSprint(room); },
  onPlayerLeft(room) {
    // The player is already gone from the room; settle a curve that was only waiting on them
    const r = room.streetSprint;
    if (!r || room.status !== STATUS.CURVE || !r.curve) return;
    const field = racers(room).filter((o) => !o.ss.finished);
    if (field.every((o) => r.curve.answers.has(o.id))) setTimeout(() => settleCurve(room), 0);
  },
  onPlayerRejoined(room, socket, player) {
    if (!room.streetSprint || !player?.ss || room.status === 'LOBBY') return;
    socket.emit('ss-race-started', raceInfo(room));
  }
};

export const __test = { tick, startCurve, settleCurve, finishRace, standings, STATUS, segmentAt };
