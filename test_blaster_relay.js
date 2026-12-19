// A11y-blaster co-op relay: host/join, two-way forwarding, isolation, closing and cleanup.
// Run: node test_blaster_relay.js
import { io } from './client/node_modules/socket.io-client/build/esm/index.js';
import { spawn } from 'child_process';
import assert from 'assert/strict';

const PORT = process.env.BLASTER_TEST_PORT || '3127';
const URL = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const connect = () => new Promise((res, rej) => {
  const s = io(URL, { reconnection: false, transports: ['websocket'] });
  s.once('connect', () => res(s));
  s.once('connect_error', rej);
});
const ask = (s, ev, payload) => new Promise((r) => s.emit(ev, payload, r));
const next = (s, ev, ms = 2000) => new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error(`timed out waiting for ${ev}`)), ms);
  s.once(ev, (d) => { clearTimeout(t); res(d); });
});
const silent = (s, ev, ms = 300) => new Promise((res, rej) => {
  const fn = () => rej(new Error(`unexpected ${ev}`));
  s.once(ev, fn);
  setTimeout(() => { s.off(ev, fn); res(); }, ms);
});

async function run() {
  const server = spawn('node', ['server/index.js'], { env: { ...process.env, PORT }, stdio: ['ignore', 'ignore', 'inherit'] });
  let failed = false;
  try {
    for (let i = 0; i < 40; i++) {
      try { const r = await fetch(`${URL}/api/health`); if (r.ok) break; } catch { /* starting */ }
      await sleep(150);
    }

    const host = await connect();
    const g1 = await connect();
    const g2 = await connect();
    const outsider = await connect();

    // Hosting
    assert.equal((await ask(host, 'blaster:host', { roomId: 'a11yblaster-abcde' })).ok, true, 'host opens room');
    assert.equal((await ask(outsider, 'blaster:host', { roomId: 'a11yblaster-abcde' })).error, 'unavailable-id', 'room id is taken');
    assert.equal((await ask(outsider, 'blaster:host', { roomId: '<script>' })).error, 'invalid-id', 'bad room id rejected');
    assert.equal((await ask(g1, 'blaster:join', { roomId: 'a11yblaster-zzzzz' })).error, 'peer-unavailable', 'missing room');
    console.log('✓ host / reject rules');

    // Joining: host hears about each new link
    const linkSeen1 = next(host, 'blaster:link');
    const j1 = await ask(g1, 'blaster:join', { roomId: 'A11YBLASTER-ABCDE' });
    assert.equal(j1.ok, true, 'guest 1 joins (case-insensitive)');
    assert.equal((await linkSeen1).linkId, j1.linkId);
    const linkSeen2 = next(host, 'blaster:link');
    const j2 = await ask(g2, 'blaster:join', { roomId: 'a11yblaster-abcde' });
    assert.equal((await linkSeen2).linkId, j2.linkId);
    console.log('✓ join notifies host');

    // Forwarding both ways, objects intact
    const atHost = next(host, 'blaster:data');
    g1.emit('blaster:send', { linkId: j1.linkId, data: { t: 'hi', name: 'Ada' } });
    assert.deepEqual(await atHost, { linkId: j1.linkId, data: { t: 'hi', name: 'Ada' } });
    const atG2 = next(g2, 'blaster:data');
    const notG1 = silent(g1, 'blaster:data');
    host.emit('blaster:send', { linkId: j2.linkId, data: { t: 'ps', l: [[0, 1.5, 2.5, 0.1, 'city']] } });
    assert.deepEqual((await atG2).data, { t: 'ps', l: [[0, 1.5, 2.5, 0.1, 'city']] });
    await notG1;
    console.log('✓ messages forwarded only along their own link');

    // A socket outside a link can't inject into it
    const noInject = silent(host, 'blaster:data');
    outsider.emit('blaster:send', { linkId: j1.linkId, data: { t: 'fix', id: 1 } });
    g2.emit('blaster:send', { linkId: j1.linkId, data: { t: 'fix', id: 1 } });
    await noInject;
    console.log('✓ outsiders and other guests cannot write to a link');

    // Guest leaving closes only its link
    const closedAtHost = next(host, 'blaster:closed');
    g1.disconnect();
    assert.equal((await closedAtHost).linkId, j1.linkId);
    console.log('✓ guest disconnect closes its link');

    // Host leaving closes the room for everyone
    const closedAtG2 = next(g2, 'blaster:closed');
    host.emit('blaster:leave');
    assert.equal((await closedAtG2).linkId, j2.linkId);
    assert.equal((await ask(outsider, 'blaster:join', { roomId: 'a11yblaster-abcde' })).error, 'peer-unavailable', 'room gone');
    assert.equal((await ask(outsider, 'blaster:host', { roomId: 'a11yblaster-abcde' })).ok, true, 'room id free again');
    console.log('✓ host leaving closes the room and frees the code');

    // Live Meeting Mode launch: host-only, shared with players already in the room and late joiners
    const arcadeHost = await connect();
    const created = await ask(arcadeHost, 'create-room', { gameMode: 'CLASSIC' });
    assert.equal(created.success, true, 'arcade room created');
    const early = await connect();
    assert.equal((await ask(early, 'join-room', { pin: created.pin, nickname: 'Early' })).success, true);
    assert.equal((await ask(early, 'launch-blaster', {})).success, false, 'players cannot launch');
    const earlyHeard = next(early, 'blaster-launched');
    const launched = await ask(arcadeHost, 'launch-blaster', {});
    assert.equal(launched.success, true);
    assert.match(launched.code, /^[A-HJKMNP-Z2-9]{5}$/, 'blaster-style room code');
    assert.equal((await earlyHeard).code, launched.code, 'player in room told');
    assert.equal((await ask(arcadeHost, 'launch-blaster', {})).code, launched.code, 'launching again keeps the code');
    const late = await connect();
    const lateHeard = next(late, 'blaster-launched');
    await ask(late, 'join-room', { pin: created.pin, nickname: 'Late' });
    assert.equal((await lateHeard).code, launched.code, 'late joiner told');
    const ended = next(early, 'blaster-ended');
    await ask(arcadeHost, 'end-blaster', {});
    await ended;
    console.log('✓ Live Meeting Mode launch reaches current and late players');

    for (const s of [host, g2, outsider, arcadeHost, early, late]) s.disconnect();
    console.log('\nAll A11y-blaster relay tests passed.');
  } catch (e) {
    failed = true;
    console.error('✗', e.message);
  } finally {
    server.kill();
  }
  process.exit(failed ? 1 : 0);
}

run();
