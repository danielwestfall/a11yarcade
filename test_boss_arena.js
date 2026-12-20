// Boss Arena engine tests: roles, movement, orbs and questions, every role ability and its range,
// telegraphed attacks, wards, downs and revives, auto-dodge, victory and defeat.
// Runs the real engine against a fake Socket.IO, so it needs no server. Run: node test_boss_arena.js
import assert from 'assert/strict';
import { EventEmitter } from 'events';
import fs from 'fs';
import { bindIo, rooms } from './server/rooms.js';
import { BA, BOSS_BOX, ROLES, registerBossArenaHandlers, bossArenaEngine, distToBoss, isWalkable, findPath, __test } from './server/modes/bossArena.js';
import { createModeStates, createPlayerState } from './server/roomFactory.js';
import { questionBank, bossRaidsBank } from './server/banks.js';

const historyFile = 'data/game_history.json';
const historyBackup = fs.existsSync(historyFile) ? fs.readFileSync(historyFile) : null;

const sent = [];
bindIo({ to: (target) => ({ emit: (event, data) => sent.push({ target, event, data }) }) });
const lastTo = (target, event) => [...sent].reverse().find((m) => m.target === target && m.event === event)?.data;

function fakeSocket(id, pin) {
  const s = new EventEmitter();
  s.id = id; s.data = { roomPin: pin };
  registerBossArenaHandlers(s);
  s.ask = (ev, payload) => new Promise((r) => { s.emit(ev, payload, r); setTimeout(() => r(undefined), 50); });
  return s;
}

function makeRoom(pin, names) {
  const pool = questionBank.filter((q) => q.choices?.some((c) => c.isCorrect)).slice(0, 40);
  const room = {
    pin, gameMode: 'BOSS_ARENA', status: 'LOBBY', hostSocketId: 'host', players: new Map(), disconnectedPlayers: new Map(),
    settings: { gameMode: 'BOSS_ARENA', certTrack: 'all', questionCount: 10 }, botTimers: [], matchLog: [],
    ...createModeStates({ timeLimit: 20, targetDistance: 100, effectivePool: pool, flawScenarios: [], brawlCards: [], boss: bossRaidsBank[0] })
  };
  names.forEach((n, i) => room.players.set(`${pin}p${i}`, createPlayerState({ id: `${pin}p${i}`, nickname: n, avatar: '🙂' })));
  rooms.set(pin, room);
  return room;
}

const rightOf = (q) => q.choices.find((c) => c.isCorrect).id;
const wrongOf = (q) => q.choices.find((c) => !c.isCorrect).id;

try {
  // ---- Start and role pick
  const room = makeRoom('BA01', ['Ava', 'Ben', 'Cy', 'Dee']);
  const S = [0, 1, 2, 3].map((i) => fakeSocket(`BA01p${i}`, 'BA01'));
  const P = [0, 1, 2, 3].map((i) => room.players.get(`BA01p${i}`));
  bossArenaEngine.start(room);
  clearInterval(room.timer); room.timer = null;
  const b = room.bossArena;
  assert.equal(room.status, 'BA_PICK');
  assert.equal(b.pylons.length, 3);
  assert.equal(b.pylons[0].name, Object.values(bossRaidsBank[0].shields)[0].name, 'pylons are the boss scenario shields');
  assert.equal(b.maxHp, 150 + 60 * 4);
  assert.ok(P.every((p) => isWalkable(room, p.ba.x, p.ba.y)), 'spawns are walkable');
  const started = lastTo('BA01', 'ba-started');
  assert.equal(started.arena.roles.length, 4);
  const roles = ['BREAKER', 'STRIKER', 'MEDIC', 'GUARDIAN'];
  for (let i = 0; i < 4; i += 1) assert.equal((await S[i].ask('ba-pick-role', { role: roles[i] })).success, true);
  assert.equal((await S[0].ask('ba-pick-role', { role: 'WIZARD' })).success, false);
  __test.tick(room);
  assert.equal(room.status, 'BA_FIGHT', 'fight starts once everyone picked');
  assert.equal((await S[0].ask('ba-pick-role', { role: 'MEDIC' })).success, false, 'roles lock');
  assert.ok(b.orbs.length >= 2, 'orbs spawn');
  assert.ok(b.orbs.every((o) => isWalkable(room, o.x, o.y) && distToBoss(o) >= 1));
  console.log('✓ start, roles and orbs');

  // ---- Movement
  const [ava, ben, cy, dee] = P;
  ava.ba.x = 0; ava.ba.y = 0; ava.ba.lastStep = 0;
  assert.equal((await S[0].ask('ba-move', { dx: -1 })).bump, true, 'walls block');
  ava.ba.lastStep = 0;
  assert.equal((await S[0].ask('ba-move', { dx: 1 })).x, 1);
  ava.ba.lastStep = 0;
  assert.equal((await S[0].ask('ba-move', { dx: 1 })).success, true);
  assert.equal((await S[0].ask('ba-move', { dx: 1 })).success, false, 'moves are paced');
  assert.ok(findPath(room, { x: 0, y: 5 }, { x: 14, y: 5 }).length > 14, 'paths go around the boss');
  assert.ok(findPath(room, { x: 0, y: 5 }, { x: 14, y: 5 }).every((t) => !(t.x >= BOSS_BOX.x && t.x < BOSS_BOX.x + 3 && t.y >= BOSS_BOX.y && t.y < BOSS_BOX.y + 3)));
  console.log('✓ movement and paths');

  // ---- Orb pickup opens a private question; right answer fires the ability in range
  const pylon = b.pylons[0];
  b.orbs = [{ id: 'orbT', x: pylon.x + 1, y: pylon.y }];
  ava.ba.x = pylon.x + 2; ava.ba.y = pylon.y; ava.ba.lastStep = 0;
  const mv = await S[0].ask('ba-move', { dx: -1 });
  assert.equal(mv.picked, true);
  const qmsg = lastTo('BA01p0', 'ba-question');
  assert.ok(qmsg.question.choices.every((c) => !('isCorrect' in c)), 'answers are not leaked');
  const hp0 = pylon.hp;
  const a1 = await S[0].ask('ba-answer', { choiceId: rightOf(ava.ba.question) });
  assert.equal(a1.isCorrect, true);
  assert.equal(a1.effect.kind, 'BREAK');
  assert.equal(pylon.hp, hp0 - BA.BREAK_DMG, 'breaker cracks the pylon');
  assert.equal(ava.ba.charges, 0);
  // Out of range stores the charge; F fires it once in range
  ava.ba.x = 0; ava.ba.y = 10;
  b.orbs = [{ id: 'orbU', x: 1, y: 10 }];
  ava.ba.lastStep = 0;
  await S[0].ask('ba-move', { dx: 1 });
  const a2 = await S[0].ask('ba-answer', { choiceId: rightOf(ava.ba.question) });
  assert.equal(a2.effect, null);
  assert.equal(a2.charges, 1, 'charge stored');
  assert.match(a2.hint, /Get within 3 tiles/);
  assert.equal((await S[0].ask('ba-fire', {})).outOfRange, true);
  ava.ba.x = pylon.x; ava.ba.y = pylon.y + 2;
  assert.equal((await S[0].ask('ba-fire', {})).success, true);
  assert.equal(ava.ba.charges, 0);
  // Wrong answers lock orbs briefly
  b.orbs = [{ id: 'orbV', x: 2, y: 10 }];
  ava.ba.x = 1; ava.ba.y = 10; ava.ba.lastStep = 0;
  await S[0].ask('ba-move', { dx: 1 });
  const a3 = await S[0].ask('ba-answer', { choiceId: wrongOf(ava.ba.question) });
  assert.equal(a3.isCorrect, false);
  assert.ok(ava.ba.orbLockUntil > Date.now());
  b.orbs = [{ id: 'orbW', x: 3, y: 10 }];
  ava.ba.lastStep = 0;
  assert.equal((await S[0].ask('ba-move', { dx: 1 })).picked, false, 'locked out after a wrong answer');
  console.log('✓ orbs, questions, charges and range');

  // ---- Striker: shields soak damage
  ben.ba.x = BOSS_BOX.x - 1; ben.ba.y = BOSS_BOX.y; ben.ba.charges = 1; ben.ba.combo = 1;
  const hpBefore = b.hp;
  const st = __test.fireAbility(room, ben);
  assert.equal(st.kind, 'STRIKE');
  const up = b.pylons.filter((y) => y.hp > 0).length;
  assert.equal(hpBefore - b.hp, Math.round(BA.STRIKE_DMG * (1 - 0.25 * up)), 'standing shields reduce core damage');
  ben.ba.x = 0; ben.ba.y = 0; ben.ba.charges = 1;
  assert.equal(__test.fireAbility(room, ben), null, 'striker must be near the boss');
  console.log('✓ striker range and shield soak');

  // ---- Attacks: telegraph, hit, ward, down, self-revive, medic revive
  cy.ba.x = 1; cy.ba.y = 1; dee.ba.x = 2; dee.ba.y = 1; ava.ba.x = 13; ava.ba.y = 9; ben.ba.x = 13; ben.ba.y = 1;
  [ava, ben, cy, dee].forEach((p) => { p.ba.hp = 100; p.ba.status = 'UP'; p.ba.path = []; p.ba.wardUntil = 0; });
  dee.ba.charges = 1;
  const ward = __test.fireAbility(room, dee);
  assert.equal(ward.kind, 'WARD');
  assert.ok(cy.ba.wardUntil > Date.now() && dee.ba.wardUntil > Date.now(), 'guardian wards self and nearby allies');
  assert.equal(ava.ba.wardUntil, 0, 'far allies are not warded');
  __test.startTelegraph(room, Date.now(), 'RAIN');
  const tele = lastTo('BA01', 'ba-telegraph');
  assert.equal(tele.name, 'Red Tape Rain');
  const dangerAva = lastTo('BA01p0', 'ba-danger');
  assert.equal(dangerAva.inZone, true);
  assert.ok(dangerAva.safe && dangerAva.safe.steps >= 1, 'a safe tile and direction are given');
  assert.match(dangerAva.safe.dir, /north|south|east|west/);
  __test.resolveAttack(room);
  const atk = lastTo('BA01', 'ba-attack');
  assert.equal(atk.hits.find((h) => h.id === cy.id).warded, true, 'ward blocks the hit');
  assert.equal(cy.ba.hp, 100);
  assert.equal(ava.ba.hp, 100 - BA.ATTACK_DMG);
  assert.equal(cy.ba.wardUntil, 0, 'ward is used up');
  // Auto-dodge walks you out
  ava.ba.assist = true;
  __test.startTelegraph(room, Date.now(), 'RAIN');
  assert.equal(lastTo('BA01p0', 'ba-danger').assisted, true);
  assert.ok(ava.ba.path.length > 0);
  let t = Date.now();
  for (let i = 0; i < 20; i += 1) { t += BA.STEP_MS + 5; __test.tick(room, Math.min(t, room.bossArena.telegraph ? room.bossArena.telegraph.at - 1 : t)); }
  const safeSet = new Set(room.bossArena.telegraph.tiles.map((x) => `${x.x},${x.y}`));
  assert.equal(safeSet.has(`${ava.ba.x},${ava.ba.y}`), false, 'auto-dodge reached a safe tile');
  ava.ba.assist = false;
  room.bossArena.telegraph = null;
  // Down and revives
  ben.ba.hp = 10;
  __test.startTelegraph(room, Date.now(), 'RAIN');
  __test.resolveAttack(room);
  assert.equal(ben.ba.status, 'DOWN');
  assert.equal((await S[1].ask('ba-move', { dx: -1 })).success, false, 'downed fighters cannot move');
  cy.ba.role = 'MEDIC'; cy.ba.x = ben.ba.x - 1; cy.ba.y = ben.ba.y; cy.ba.charges = 1;
  const heal = __test.fireAbility(room, cy);
  assert.equal(heal.kind, 'HEAL');
  assert.deepEqual(heal.revived, ['Ben']);
  assert.equal(ben.ba.status, 'UP');
  assert.equal(ben.ba.hp, BA.REVIVE_HP);
  ben.ba.hp = 10;
  __test.startTelegraph(room, Date.now(), 'RAIN');
  __test.resolveAttack(room);
  assert.equal(ben.ba.status, 'DOWN');
  ben.ba.reviveAt = Date.now() - 1;
  room.bossArena.nextAttackAt = Date.now() + 99999;
  __test.tick(room);
  assert.equal(ben.ba.status, 'UP', 'downed fighters get back up on their own');
  assert.equal(ben.ba.hp, BA.SELF_REVIVE_HP);
  console.log('✓ telegraphs, wards, auto-dodge, downs and revives');

  // ---- Attack patterns always leave somewhere safe
  for (const kind of ['SLAM', 'SWEEP', 'BEAM', 'RAIN']) {
    const tiles = __test.attackTiles(room, kind);
    assert.ok(tiles.length > 0, `${kind} hits something`);
    for (const p of P) assert.ok(__test.nearestSafe(room, p, tiles), `${kind} leaves a safe tile for ${p.nickname}`);
  }
  console.log('✓ every attack leaves a way out');

  // ---- Sync during a question keeps answers hidden
  b.orbs = [{ id: 'orbX', x: 6, y: 1 }];
  ava.ba.x = 5; ava.ba.y = 1; ava.ba.lastStep = 0; ava.ba.orbLockUntil = 0;
  await S[0].ask('ba-move', { dx: 1 });
  const sync = await S[0].ask('ba-sync', {});
  assert.ok(sync.question.question.choices.every((c) => !('isCorrect' in c)));
  ava.ba.question = null;
  console.log('✓ sync');

  // ---- Victory
  b.pylons.forEach((y) => { y.hp = 0; });
  b.hp = 10;
  ben.ba.role = 'STRIKER'; ben.ba.x = BOSS_BOX.x - 1; ben.ba.y = BOSS_BOX.y + 1; ben.ba.charges = 1; ben.ba.status = 'UP';
  __test.fireAbility(room, ben);
  assert.equal(room.status, 'BA_OVER');
  const fin = lastTo('BA01', 'ba-finished');
  assert.equal(fin.won, true);
  assert.equal(fin.ranked.length, 4);
  console.log('✓ victory');

  // ---- Defeat when the whole squad is down, and by enrage
  const r2 = makeRoom('BA02', ['Eve']);
  fakeSocket('BA02p0', 'BA02');
  bossArenaEngine.start(r2);
  clearInterval(r2.timer); r2.timer = null;
  __test.beginFight(r2);
  const eve = r2.players.get('BA02p0');
  eve.ba.hp = 5;
  __test.startTelegraph(r2, Date.now(), 'RAIN');
  __test.resolveAttack(r2);
  assert.equal(r2.status, 'BA_OVER');
  assert.equal(lastTo('BA02', 'ba-finished').won, false);
  const r3 = makeRoom('BA03', ['Fay']);
  bossArenaEngine.start(r3);
  clearInterval(r3.timer); r3.timer = null;
  __test.beginFight(r3);
  r3.bossArena.timeLeft = 1;
  r3.bossArena.secondAt = 0;
  r3.bossArena.nextAttackAt = Date.now() + 99999;
  __test.tick(r3);
  assert.equal(r3.status, 'BA_OVER');
  assert.match(lastTo('BA03', 'ba-finished').reason, /enraged/);
  console.log('✓ defeat by wipe and by enrage');
  assert.ok(Object.keys(ROLES).length === 4);

  console.log('\nAll Boss Arena tests passed.');
} finally {
  for (const r of rooms.values()) if (r.timer) clearInterval(r.timer);
  if (historyBackup) fs.writeFileSync(historyFile, historyBackup);
}
