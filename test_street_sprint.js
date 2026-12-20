// Street Sprint engine tests: track, countdown, lanes, obstacles, drafting, nitro, curve questions
// (fastest correct takes the inside line and the lead) and the finish. Runs the real engine against
// a fake Socket.IO, so it needs no server. Run: node test_street_sprint.js
import assert from 'assert/strict';
import { EventEmitter } from 'events';
import fs from 'fs';
import { bindIo, rooms } from './server/rooms.js';
import { registerStreetSprintHandlers, streetSprintEngine, SS, __test } from './server/modes/streetSprint.js';
import { TRACK, CURVES_PER_LAP, INSIDE_LANE, OUTSIDE_LANE, curveStartS, generateObstacles, segmentAt, publicTrack } from './server/modes/streetSprintTrack.js';
import { createModeStates, createPlayerState } from './server/roomFactory.js';
import { questionBank } from './server/banks.js';

const historyFile = 'data/game_history.json';
const historyBackup = fs.existsSync(historyFile) ? fs.readFileSync(historyFile) : null;

const sent = [];
bindIo({ to: (target) => ({ emit: (event, data) => sent.push({ target, event, data }) }) });
const lastTo = (target, event) => [...sent].reverse().find((m) => m.target === target && m.event === event)?.data;
const allTo = (target, event) => sent.filter((m) => m.target === target && m.event === event).map((m) => m.data);

function fakeSocket(id, pin) {
  const s = new EventEmitter();
  s.id = id; s.data = { roomPin: pin };
  registerStreetSprintHandlers(s);
  s.ask = (ev, payload) => new Promise((r) => { s.emit(ev, payload, r); setTimeout(() => r(undefined), 50); });
  return s;
}

try {
  // ---- Track
  assert.equal(TRACK.lapLength, 1640);
  assert.equal(CURVES_PER_LAP, 4);
  assert.equal(curveStartS(0), 380);
  assert.equal(curveStartS(4), 1640 + 380);
  assert.equal(segmentAt(10).name, 'Main Street');
  assert.equal(segmentAt(400).type, 'curve');
  assert.equal(segmentAt(1640 + 10).name, 'Main Street', 'wraps every lap');
  assert.equal(publicTrack().segments.length, 8);
  for (let k = 0; k < 20; k += 1) {
    const obs = generateObstacles(3);
    assert.equal(obs.length, 3 * 10);
    for (const o of obs) {
      const seg = segmentAt(o.s);
      assert.equal(seg.type, 'straight', 'obstacles only on straights');
      const into = ((o.s % TRACK.lapLength) + TRACK.lapLength) % TRACK.lapLength;
      assert.ok(seg.end - into >= 60, 'no obstacles in the braking zone');
      assert.ok(o.s >= 120, 'starting grid is clear');
    }
    for (let i = 1; i < obs.length; i += 1) assert.ok(obs[i].s - obs[i - 1].s > 10 || obs[i].lane !== obs[i - 1].lane, 'never a wall of obstacles');
  }
  console.log('✓ track and obstacles');

  // ---- Room with 4 racers, 6 curve questions = 2 laps
  const pin = 'SS01';
  const pool = questionBank.filter((q) => q.choices?.some((c) => c.isCorrect)).slice(0, 40);
  const room = {
    pin, gameMode: 'STREET_SPRINT', status: 'LOBBY', hostSocketId: 'host', players: new Map(), disconnectedPlayers: new Map(),
    settings: { gameMode: 'STREET_SPRINT', certTrack: 'all', questionCount: 6 }, botTimers: [], matchLog: [],
    ...createModeStates({ timeLimit: 20, targetDistance: 100, effectivePool: pool, flawScenarios: [], brawlCards: [], boss: null })
  };
  const names = ['Ava', 'Ben', 'Cy', 'Dee'];
  names.forEach((n, i) => room.players.set(`p${i}`, createPlayerState({ id: `p${i}`, nickname: n, avatar: '🙂' })));
  rooms.set(pin, room);
  const S = names.map((_, i) => fakeSocket(`p${i}`, pin));
  const P = names.map((_, i) => room.players.get(`p${i}`));

  streetSprintEngine.start(room);
  clearInterval(room.timer); room.timer = null;
  const r = room.streetSprint;
  assert.equal(room.status, 'SS_COUNTDOWN');
  assert.equal(r.laps, 2);
  assert.equal(r.quizCurves, 6);
  assert.equal(r.curves.filter((c) => c.quiz).length, 6);
  const started = lastTo(pin, 'ss-race-started');
  assert.equal(started.roster.length, 4);
  assert.ok(started.roster.every((c) => c.color && c.shape), 'cars are dual-coded');
  console.log('✓ race starts with a countdown');

  let now = r.lastTick;
  const step = (ms = 100) => { now += ms; __test.tick(room, now); };
  // Lanes can be picked on the grid
  const before = P[0].ss.lane;
  const res = await S[0].ask('ss-lane', { dir: before === 0 ? 1 : -1 });
  assert.equal(res.success, true);
  for (let i = 0; i < 32; i += 1) step();
  assert.equal(room.status, 'SS_RACE');
  assert.ok(lastTo(pin, 'ss-go'));
  assert.deepEqual(allTo(pin, 'ss-countdown').map((c) => c.left), [2, 1]);
  console.log('✓ countdown and green light');

  // ---- Lane changes
  P[1].ss.lane = 0; P[1].ss.laneAt = 0;
  assert.equal((await S[1].ask('ss-lane', { dir: -1 })).edge, true, 'cannot leave the road');
  assert.equal((await S[1].ask('ss-lane', { dir: 1 })).lane, 1);
  assert.equal((await S[1].ask('ss-lane', { dir: 1 })).success, false, 'lane changes are paced');
  console.log('✓ lane changes');

  // ---- Obstacles, assist, drafting, nitro (on a cleared, hand-placed course)
  r.obstacles = [];
  r.nextCurve = r.quizCurves; // no curve questions while testing the straights
  P.forEach((p, i) => { p.ss.s = 100 + i * 100; p.ss.v = SS.BASE_SPEED; p.ss.lane = 1; });
  r.obstacles = [{ id: 'x1', s: 115, lane: 1, type: 'POTHOLE' }];
  step(); // Ava at 100 + 4.2
  step(); step(); step(); // passes 115
  assert.ok(P[0].ss.v < SS.BASE_SPEED * 0.6, 'hitting an obstacle slows you');
  assert.equal(lastTo('p0', 'ss-hit').name, 'pothole');
  assert.equal(P[0].ss.hits, 1);
  // Steering assist slides out of the way
  P[1].ss.assist = true;
  r.obstacles.push({ id: 'x2', s: P[1].ss.s + 30, lane: 1, type: 'CONES' });
  for (let i = 0; i < 10; i += 1) step();
  assert.notEqual(P[1].ss.lane, 1, 'assist changed lane');
  assert.equal(P[1].ss.hits, 0, 'assist avoided the cones');
  // Drafting: Cy right behind Dee in the same lane
  P[2].ss.lane = 2; P[3].ss.lane = 2; P[2].ss.s = 500; P[3].ss.s = 515; P[2].ss.v = SS.BASE_SPEED; P[3].ss.v = SS.BASE_SPEED;
  for (let i = 0; i < 10; i += 1) step();
  assert.equal(P[2].ss.drafting, true);
  assert.ok(P[2].ss.v > SS.BASE_SPEED, 'drafting is faster');
  // Nitro
  P[3].ss.lane = 0;
  const charges = P[3].ss.charges;
  const n1 = await S[3].ask('ss-nitro', {});
  assert.equal(n1.success, true);
  assert.equal(n1.charges, charges - 1);
  assert.equal((await S[3].ask('ss-nitro', {})).success, false, 'one nitro at a time');
  now = Date.now();
  r.lastTick = now;
  for (let i = 0; i < 15; i += 1) step();
  assert.ok(P[3].ss.v > SS.BASE_SPEED + 10, 'nitro is faster');
  console.log('✓ obstacles, steering assist, drafting and nitro');

  // ---- Curve question: the leader reaching the braking zone stops the field
  r.obstacles = [];
  r.nextCurve = 0;
  P.forEach((p, i) => { p.ss.s = 300 - i * 15; p.ss.v = SS.BASE_SPEED; p.ss.lane = 1; p.ss.nitroUntil = 0; });
  for (let i = 0; i < 30 && room.status === 'SS_RACE'; i += 1) step();
  assert.equal(room.status, 'SS_CURVE');
  const curveMsg = lastTo(pin, 'ss-curve');
  assert.equal(curveMsg.name, 'Library Corner');
  assert.ok(curveMsg.question.choices.every((c) => !('isCorrect' in c)), 'answers are not leaked');
  const heldS = P.map((p) => p.ss.s);
  step(); step();
  assert.deepEqual(P.map((p) => p.ss.s), heldS, 'the field holds during the question');
  assert.equal((await S[0].ask('ss-nitro', {})).success, false, 'no nitro during a curve');

  const q = r.curve.question;
  const right = q.choices.find((c) => c.isCorrect).id;
  const wrong = q.choices.find((c) => !c.isCorrect).id;
  // Dee (last place) answers right first, Ava (leader) right second, Ben wrong, Cy does not answer
  r.curve.askedAt = Date.now() - 2000;
  assert.equal((await S[3].ask('ss-answer', { choiceId: right })).success, true);
  r.curve.askedAt -= 1500;
  assert.equal((await S[0].ask('ss-answer', { choiceId: right })).success, true);
  assert.equal((await S[0].ask('ss-answer', { choiceId: wrong })).success, false, 'one answer per curve');
  assert.equal((await S[1].ask('ss-answer', { choiceId: wrong })).success, true);
  assert.equal(room.status, 'SS_CURVE', 'waits for everyone or the clock');
  assert.equal(lastTo(pin, 'ss-answered').count, 3);
  const leaderBefore = Math.max(...P.map((p) => p.ss.s));
  const result = __test.settleCurve(room);
  assert.equal(result.winnerId, 'p3', 'fastest correct answer wins the curve');
  assert.equal(P[3].ss.lane, INSIDE_LANE, 'winner takes the inside line');
  assert.ok(P[3].ss.s >= leaderBefore + SS.INSIDE_GAP - 0.01, 'winner takes the lead');
  assert.equal(__test.standings(room)[0].id, 'p3');
  assert.equal(P[1].ss.lane, OUTSIDE_LANE, 'wrong answers run wide');
  assert.equal(P[2].ss.lane, OUTSIDE_LANE, 'no answer runs wide');
  assert.ok(P[1].ss.v < SS.BASE_SPEED);
  assert.ok(P[3].ss.charges >= 2, 'winner earns nitro');
  assert.equal(room.status, 'SS_RESULT');
  assert.equal(result.order[0].id, 'p3');
  assert.equal(result.order[1].id, 'p0');
  assert.equal(result.correctChoiceId, right);
  assert.equal(r.nextCurve, 1);
  assert.ok(P[3].score > P[0].score && P[0].score > P[1].score);
  clearTimeout(r.phaseTimer); r.phaseTimer = null; room.status = 'SS_RACE';
  console.log('✓ curve: fastest correct takes the inside line and the lead');

  // Everyone answering settles the curve early
  P.forEach((p, i) => { p.ss.s = curveStartS(1) - SS.BRAKE_ZONE - 5 - i * 10; });
  for (let i = 0; i < 10 && room.status === 'SS_RACE'; i += 1) step();
  assert.equal(room.status, 'SS_CURVE');
  const q2 = r.curve.question;
  for (const s of S) await s.ask('ss-answer', { choiceId: q2.choices.find((c) => c.isCorrect).id });
  assert.equal(room.status, 'SS_RESULT', 'settles once everyone answered');
  clearTimeout(r.phaseTimer); r.phaseTimer = null; room.status = 'SS_RACE';
  console.log('✓ curve settles early when all racers answer');

  // Reconnect keeps a pending answer
  P.forEach((p, i) => { p.ss.s = curveStartS(2) - SS.BRAKE_ZONE - 5 - i * 10; });
  for (let i = 0; i < 10 && room.status === 'SS_RACE'; i += 1) step();
  assert.equal(room.status, 'SS_CURVE');
  await S[0].ask('ss-answer', { choiceId: r.curve.question.choices[0].id });
  const sync = await S[1].ask('ss-sync', {});
  assert.equal(sync.success, true);
  assert.equal(sync.curve.answered, false);
  assert.ok(sync.curve.question.choices.every((c) => !('isCorrect' in c)));
  __test.settleCurve(room);
  clearTimeout(r.phaseTimer); r.phaseTimer = null; room.status = 'SS_RACE';
  console.log('✓ sync during a curve');

  // ---- Finish
  r.nextCurve = r.quizCurves; // no more questions
  P.forEach((p, i) => { p.ss.s = r.raceLength - 20 - i * 30; p.ss.v = SS.BASE_SPEED; });
  for (let i = 0; i < 40 && room.status !== 'SS_PODIUM'; i += 1) step();
  assert.equal(room.status, 'SS_PODIUM');
  const fin = lastTo(pin, 'ss-race-finished');
  assert.deepEqual(fin.ranked.map((x) => x.id), ['p0', 'p1', 'p2', 'p3'], 'finish order decides the podium');
  assert.ok(fin.ranked.every((x) => x.finished));
  assert.equal(allTo(pin, 'ss-car-finished').length, 4);
  assert.equal(room.timer, null);
  console.log('✓ finish line and podium');

  // ---- Leaving mid-curve settles a curve that only waited on that racer
  const room2 = { ...room, pin: 'SS02', players: new Map(), status: 'LOBBY', streetSprint: null };
  ['Eve', 'Fay'].forEach((n, i) => room2.players.set(`q${i}`, createPlayerState({ id: `q${i}`, nickname: n, avatar: '🙂' })));
  rooms.set('SS02', room2);
  const Q0 = fakeSocket('q0', 'SS02');
  streetSprintEngine.start(room2);
  clearInterval(room2.timer); room2.timer = null;
  room2.status = 'SS_RACE';
  __test.startCurve(room2);
  await Q0.ask('ss-answer', { choiceId: room2.streetSprint.curve.question.choices[0].id });
  room2.players.delete('q1');
  streetSprintEngine.onPlayerLeft(room2, 'q1');
  await new Promise((res2) => setTimeout(res2, 20));
  assert.equal(room2.status, 'SS_RESULT');
  clearTimeout(room2.streetSprint.phaseTimer);
  console.log('✓ a racer leaving does not stall a curve');

  console.log('\nAll Street Sprint tests passed.');
} finally {
  for (const room of rooms.values()) {
    if (room.timer) clearInterval(room.timer);
    if (room.streetSprint?.phaseTimer) clearTimeout(room.streetSprint.phaseTimer);
  }
  if (historyBackup) fs.writeFileSync(historyFile, historyBackup);
}
