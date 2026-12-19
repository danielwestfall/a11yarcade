// Tangle Town engine tests: map, roles, movement, missions, tangles, tie-ups, proximity chat, meetings and wins.
// Runs the real engine against a fake Socket.IO, so it needs no server. Run: node test_tangle_town.js
import assert from 'assert/strict';
import { EventEmitter } from 'events';
import fs from 'fs';
import { bindIo, rooms } from './server/rooms.js';
import { registerTangleTownHandlers, tangleTownEngine, buildChatText, voiceLists, iceServers, buildQuestionPools, isBuiltQuestion, pickSites, __test } from './server/modes/tangleTown.js';
import { TILES, TOWN_W, TOWN_H, SITES, BELL, SPAWN, findPath, isWalkable, zoneAt, standingSpotNear } from './server/modes/tangleTownMap.js';
import { createModeStates, createPlayerState } from './server/roomFactory.js';

const historyFile = 'data/game_history.json';
const historyBackup = fs.existsSync(historyFile) ? fs.readFileSync(historyFile) : null;

// Fake io: records every emit per target
const sent = [];
bindIo({ to: (target) => ({ emit: (event, data) => sent.push({ target, event, data }) }) });
const lastTo = (target, event) => [...sent].reverse().find((m) => m.target === target && m.event === event)?.data;
const allTo = (target, event) => sent.filter((m) => m.target === target && m.event === event).map((m) => m.data);

function fakeSocket(id, pin) {
  const s = new EventEmitter();
  s.id = id; s.data = { roomPin: pin };
  registerTangleTownHandlers(s);
  s.ask = (ev, payload) => new Promise((r) => { s.emit(ev, payload, r); setTimeout(() => r(undefined), 50); });
  return s;
}

// ---- Map
assert.equal(TILES.length, TOWN_H);
assert.ok(TILES.every((r) => r.length === TOWN_W));
for (const s of SITES) {
  const spot = standingSpotNear(s, SPAWN);
  assert.ok(isWalkable(spot.x, spot.y), `${s.id} has a walkable spot`);
  assert.ok(findPath(SPAWN, spot).length > 0, `${s.id} is reachable from spawn`);
  assert.equal(zoneAt(s.x, s.y).id, s.zone, `${s.id} sits in its zone`);
}
assert.ok(findPath(SPAWN, standingSpotNear(BELL, SPAWN)).length > 0, 'bell is reachable');
assert.equal(pickSites('digital').every((s) => s.world === 'digital'), true);
assert.equal(pickSites('built').every((s) => s.world === 'built'), true);
assert.equal(pickSites('both').length, 6);
console.log('✓ map, sites and paths');

// ---- Question pools
const pools = buildQuestionPools('all');
assert.ok(pools.built.length >= 20, `built pool has questions (${pools.built.length})`);
assert.ok(pools.built.every((q) => q.certification === 'CPACC'), 'built questions stay CPACC');
assert.ok(pools.digital.every((q) => !isBuiltQuestion(q)));
assert.ok(buildQuestionPools('was').built.length >= 20, 'WAS rooms still get CPACC built questions');
console.log('✓ question pools');

// ---- A room with 5 humans
const pin = 'TT01';
const room = {
  pin, gameMode: 'TANGLE_TOWN', status: 'LOBBY', hostSocketId: 'host', players: new Map(), disconnectedPlayers: new Map(),
  settings: { gameMode: 'TANGLE_TOWN', certTrack: 'all', timeLimit: 20, ttWorld: 'both' }, botTimers: [], matchLog: [],
  ...createModeStates({ timeLimit: 20, targetDistance: 100, effectivePool: [], flawScenarios: [], brawlCards: [], boss: null })
};
const names = ['Ava', 'Ben', 'Cy', 'Dee', 'Eli'];
names.forEach((n, i) => room.players.set(`p${i}`, createPlayerState({ id: `p${i}`, nickname: n, avatar: '🙂' })));
rooms.set(pin, room);
const sockets = Object.fromEntries(names.map((_, i) => [`p${i}`, fakeSocket(`p${i}`, pin)]));
tangleTownEngine.start(room);
clearInterval(room.timer); room.timer = null;
const t = room.tangleTown;
const { tick } = __test;

assert.equal(room.status, 'TT_PLAY');
assert.equal(t.sites.length, 6);
assert.equal(t.sites[0].steps, 4, '5 players: audit + 3 fix steps');
const tangler = room.players.get(t.tanglerId);
const crew = [...room.players.values()].filter((p) => p.id !== t.tanglerId);
assert.equal(lastTo(tangler.id, 'tt-you').isTangler, true);
assert.equal(crew.every((p) => lastTo(p.id, 'tt-you').isTangler === false), true, 'only one Tangler, told privately');
assert.ok(!JSON.stringify(lastTo(pin, 'tt-game-started')).includes(t.tanglerId + '"isTangler'), 'public start has no secret');
const used = new Set(t.sites.map((s) => s.role));
assert.ok([...room.players.values()].every((p) => used.has(p.tt.role)), 'roles match sites in town');
console.log('✓ start, secret role, roles');

// ---- Movement: walls block, step rate limited, Go-to walks
const a = crew[0];
const sa = sockets[a.id];
a.tt.x = 1; a.tt.y = 10; a.tt.lastStep = 0;
sa.emit('tt-move', { dx: -1, dy: 0 });
assert.equal(a.tt.x, 1, 'fence blocks');
a.tt.lastStep = 0; sa.emit('tt-move', { dx: 1, dy: 0 });
assert.equal(a.tt.x, 2);
sa.emit('tt-move', { dx: 1, dy: 0 });
assert.equal(a.tt.x, 2, 'second step inside the rate limit is ignored');
sa.emit('tt-move', { dx: 1, dy: 1 });
const site = t.sites.find((s) => s.role === a.tt.role) || t.sites[0];
const go = await sa.ask('tt-goto', { target: site.id });
assert.equal(go.success, true);
for (let i = 0; i < go.steps + 1; i++) tick(room);
assert.ok(Math.max(Math.abs(a.tt.x - site.x), Math.abs(a.tt.y - site.y)) <= 1, 'Go-to arrives next to the site');
assert.ok(allTo(a.id, 'tt-arrived').length >= 1, 'arrival is announced');
console.log('✓ movement and Go-to');

// ---- Work a mission: audit then fix steps
async function answer(sock, p, right = true) {
  const w = await sock.ask('tt-work', {});
  assert.equal(w.success, true, w.error);
  p.tt.servedAt = 0; // skip the reading pace in tests
  const q = p.tt.question;
  const pick = right ? q.choices.find((c) => c.isCorrect) : q.choices.find((c) => !c.isCorrect);
  return sock.ask('tt-answer', { choiceId: pick.id });
}
assert.equal(a.tt.role === site.role, true, 'test crew member is the specialist');
const tooFast = await sa.ask('tt-work', {});
assert.equal(tooFast.success, true);
assert.equal((await sa.ask('tt-answer', { choiceId: a.tt.question.choices[0].id })).error, 'Too fast. Read the question first.');
let r = await answer(sa, a, false);
assert.equal(r.isCorrect, false);
assert.match((await sa.ask('tt-work', {})).error, /try .* again/, 'wrong answer locks the site briefly');
a.tt.lockUntil = {};
r = await answer(sa, a, true);
assert.equal(r.site.stage, 'AUDITED', 'specialist audits in one correct answer');
assert.equal(r.site.step, 1);
console.log('✓ audit, pacing and wrong-answer lock');

// ---- Proximity chat
const far = crew[1];
const FAR = site.x < 20 ? { x: 37, y: 12 } : { x: 2, y: 12 };
far.tt.x = FAR.x; far.tt.y = FAR.y; // street, far side of town
const near = crew[2];
const spotNear = standingSpotNear(site, a.tt);
near.tt.x = spotNear.x; near.tt.y = spotNear.y;
sent.length = 0;
assert.equal((await sa.ask('tt-chat', { text: 'anyone here?' })).success, true);
assert.ok(lastTo(near.id, 'tt-chat-msg'), 'nearby player gets chat');
assert.equal(lastTo(far.id, 'tt-chat-msg'), undefined, 'far player does not');
assert.equal(lastTo(pin, 'tt-chat-msg'), undefined, 'room and host do not');
a.tt.chatAt = 0;
await sa.ask('tt-chat', { phrase: 'SAW', playerId: near.id, siteId: site.id });
assert.equal(lastTo(near.id, 'tt-chat-msg').text, `I saw ${near.nickname} at ${site.name}.`);
assert.equal(buildChatText(room, { phrase: 'SAW', playerId: 'nobody', siteId: site.id }), null, 'bad blanks rejected');
assert.equal(buildChatText(room, { text: 'hi\u0007there' }).text, 'hi there');
console.log('✓ proximity chat and quick phrases');

// ---- The Tangler: range, cooldown, witnesses, tie-up
const ts = sockets[tangler.id];
tangler.tt.x = FAR.x; tangler.tt.y = FAR.y - 1;
assert.match((await ts.ask('tt-tangle-start', {})).error, /recharges/);
tangler.tt.cooldownUntil = 0;
assert.match((await ts.ask('tt-tangle-start', {})).error, /within 2 steps/);
assert.match((await sa.ask('tt-tangle-start', {})).error, /Only the Tangler/);
const spot = standingSpotNear(site, { x: site.x + 2, y: site.y + 2 });
tangler.tt.x = spot.x; tangler.tt.y = spot.y;
sent.length = 0;
assert.equal((await ts.ask('tt-tangle-start', {})).success, true);
assert.ok(lastTo(a.id, 'tt-tangle-sound'), 'nearby crew hear the tangle');
assert.equal(lastTo(far.id, 'tt-tangle-sound'), undefined, 'far crew do not');
// moving cancels it
tangler.tt.lastStep = 0;
ts.emit('tt-move', { dx: 0, dy: tangler.tt.y > site.y ? 1 : -1 });
assert.equal(tangler.tt.tangle, null, 'moving cancels a tangle');
tangler.tt.x = spot.x; tangler.tt.y = spot.y;
await ts.ask('tt-tangle-start', {});
tick(room);
assert.ok(lastTo(a.id, 'tt-witness'), 'crew in sight become witnesses');
tangler.tt.tangle.endsAt = Date.now() - 1;
tick(room);
assert.equal(site.stage, 'TANGLED');
assert.equal(a.tt.status, 'TIED', 'the specialist is tied up');
assert.ok(lastTo(a.id, 'tt-tied-up'));
assert.ok(site.evidence.footprints.includes(tangler.nickname), 'footprints include the Tangler');
assert.match((await sa.ask('tt-work', {})).error, /tied up/);
assert.match((await sa.ask('tt-chat', { text: 'help' })).error, /can read chat but not post/);
assert.match((await sa.ask('tt-report', {})).error, /cannot report/);
console.log('✓ tangle, witnesses, tie-up and limits');

// ---- Voice: proximity during play, tied-up players muted
for (const p of room.players.values()) await sockets[p.id].ask('tt-voice-join', {});
assert.ok(iceServers().length >= 1);
let vl = voiceLists(room, a);
assert.equal(vl.canSpeak, false, 'tied-up players cannot speak');
assert.equal(vl.speakTo.length, 0);
assert.ok(vl.hearFrom.includes(near.id), 'tied-up players can still hear people nearby');
vl = voiceLists(room, near);
assert.ok(!vl.hearFrom.includes(a.id), 'nobody hears a tied-up player');
assert.ok(!vl.speakTo.includes(far.id) && !vl.hearFrom.includes(far.id), 'voice does not reach players out of sight');
sent.length = 0;
near.tt.voiceKey = null;
__test.pushVoiceLists(room);
assert.ok(lastTo(near.id, 'tt-voice-lists'), 'lists are pushed to each voice player');
__test.pushVoiceLists(room);
assert.equal(allTo(near.id, 'tt-voice-lists').length, 1, 'unchanged lists are not re-sent');
sockets[near.id].emit('tt-voice-signal', { to: far.id, data: { sdp: 'x' } });
assert.equal(lastTo(far.id, 'tt-voice-signal').from, near.id, 'signaling is relayed');
sockets[near.id].emit('tt-voice-signal', { to: far.id, data: { blob: 'x'.repeat(13000) } });
assert.equal(allTo(far.id, 'tt-voice-signal').length, 1, 'oversized signals are dropped');
sent.length = 0;
sockets[a.id].emit('tt-voice-caption', { text: 'I am stuck' });
assert.equal(lastTo(near.id, 'tt-chat-msg'), undefined, 'tied-up players cannot caption-talk either');
near.tt.captionAt = 0;
sockets[near.id].emit('tt-voice-caption', { text: 'I see the tangle' });
assert.equal(lastTo(a.id, 'tt-chat-msg').caption, true, 'captions reach nearby listeners');
assert.equal(lastTo(far.id, 'tt-chat-msg'), undefined, 'captions do not reach far players');
console.log('✓ voice lists, relay and captions');

// ---- Report, meeting chat, vote out the Tangler
const ns = sockets[near.id];
assert.equal((await ns.ask('tt-report', {})).success, true);
assert.equal(room.status, 'TT_MEETING');
assert.ok(lastTo(pin, 'tt-meeting').meeting.evidence.footprints.length > 0, 'evidence is shared at the meeting');
near.tt.chatAt = 0;
await ns.ask('tt-chat', { phrase: 'SUS', playerId: tangler.id });
assert.ok(lastTo(pin, 'tt-chat-msg'), 'meeting chat reaches the whole room');
vl = voiceLists(room, far);
assert.ok(vl.hearFrom.includes(near.id) && !vl.hearFrom.includes(a.id), 'in meetings everyone hears active players, never tied-up ones');
assert.match((await sa.ask('tt-vote', { suspectId: tangler.id })).error, /Only active/);
for (const p of [...room.players.values()].filter((x) => x.tt.status === 'ACTIVE')) {
  await sockets[p.id].ask('tt-vote', { suspectId: p.id === tangler.id ? near.id : tangler.id });
}
assert.equal(room.status, 'TT_PODIUM');
const fin = lastTo(pin, 'tt-game-finished');
assert.equal(fin.crewWon, true);
assert.equal(fin.outcome, 'CREW_VOTE');
assert.equal(fin.tanglerName, tangler.nickname);
console.log('✓ report, meeting chat, vote and crew win');

// ---- Tangler wins when the crew is down to one active member
const room2 = { ...room, pin: 'TT02', status: 'LOBBY', players: new Map(), ...createModeStates({ timeLimit: 20, targetDistance: 100, effectivePool: [], flawScenarios: [], brawlCards: [], boss: null }) };
['A', 'B', 'C'].forEach((n, i) => room2.players.set(`q${i}`, createPlayerState({ id: `q${i}`, nickname: n, avatar: '🙂' })));
rooms.set('TT02', room2);
tangleTownEngine.start(room2);
clearInterval(room2.timer);
const crew2 = [...room2.players.values()].filter((p) => p.id !== room2.tangleTown.tanglerId);
assert.equal(room2.tangleTown.sites[0].steps, 3, 'small groups: audit + 2 fix steps');
crew2[0].tt.status = 'TIED';
assert.equal(__test.checkWin(room2), true);
assert.equal(lastTo('TT02', 'tt-game-finished').outcome, 'TANGLER_TIED');
console.log('✓ Tangler win when the crew is tied up');

rooms.delete(pin); rooms.delete('TT02');
if (historyBackup) fs.writeFileSync(historyFile, historyBackup);
console.log('\nAll Tangle Town tests passed.');
process.exit(0);
