// Arena kit unit tests: geometry, key layouts and the answer arming guard.
// Run: node test_arena_kit.js
import assert from 'assert/strict';
import { clockOf, describeDirection, inCone, nextTargetFrom, panFor, relativeAngle, ringBearings, wrapAngle } from './client/src/arena/geometry.js';
import { ACTIONS, LAYOUTS, buildKeyIndex, rebind } from './client/src/arena/keymaps.js';
import { createArmingGuard } from './client/src/arena/arming.js';
import { layoutServerRoom, SERVER_RACKS, shortRackName } from './client/src/arena/serverRoom.js';

const PI = Math.PI;
const close = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);

// Geometry
close(wrapAngle(3 * PI), PI);
close(wrapAngle(-PI / 2 - 2 * PI), -PI / 2);
close(relativeAngle(0.1, -0.1), 0.2);
close(relativeAngle(-PI + 0.1, PI - 0.1), 0.2, 1e-9);
assert.equal(clockOf(0), 12);
assert.equal(clockOf(PI / 2), 3);
assert.equal(clockOf(-PI / 2), 9);
assert.equal(clockOf(PI), 6);
assert.equal(describeDirection(0.02), 'straight ahead');
assert.match(describeDirection(PI / 2), /to your right, at 3 o'clock/);
assert.match(describeDirection(-0.3), /slightly to your left/);
assert.match(describeDirection(PI * 0.95), /behind you/);
close(panFor(PI / 2), 1);
close(panFor(-PI / 2), -1);
assert.ok(inCone(0.05, 0.1) && !inCone(0.2, 0.1));
const ring = ringBearings(4);
assert.equal(ring.length, 4);
close(ring[1], PI / 2);
const arc = ringBearings(3, PI / 2);
close(arc[0], -PI / 4); close(arc[2], PI / 4);
console.log('✓ geometry');

// Target cycling: clockwise from heading, skips done targets, wraps
const T = [{ id: 'a', bearing: -1 }, { id: 'b', bearing: 0.5 }, { id: 'c', bearing: 2, done: true }, { id: 'd', bearing: 2.5 }];
assert.equal(nextTargetFrom(T, 0, null, 1).id, 'b');
assert.equal(nextTargetFrom(T, 0, 'b', 1).id, 'd');
assert.equal(nextTargetFrom(T, 0, 'd', 1).id, 'a', 'wraps around');
assert.equal(nextTargetFrom(T, 0, null, -1).id, 'a');
assert.equal(nextTargetFrom([{ id: 'x', bearing: 0, done: true }], 0, null), null);
console.log('✓ target cycling');

// Layouts: every action has a label, Escape/Tab never bound, no key does two things
for (const [id, layout] of Object.entries(LAYOUTS)) {
  const seen = new Map();
  for (const a of ACTIONS) for (const code of layout.keys[a.id] || []) {
    assert.ok(!['Escape', 'Tab'].includes(code), `${id} binds a reserved key`);
    assert.ok(!seen.has(code), `${id}: ${code} bound to ${seen.get(code)} and ${a.id}`);
    seen.set(code, a.id);
  }
}
assert.equal(buildKeyIndex('standard').get('Space'), 'fire');
assert.equal(buildKeyIndex('twoSwitch').get('Space'), 'nextTarget');
assert.equal(buildKeyIndex('twoSwitch').get('Enter'), 'fire');
const r = rebind({}, 'standard', 'scan', 'KeyF');
assert.equal(r.moved, 'fire', 'moving a key reports where it came from');
assert.equal(buildKeyIndex('standard', r.overrides).get('KeyF'), 'scan');
assert.equal(rebind({}, 'standard', 'fire', 'Escape').refused, true);
console.log('✓ key layouts');

// Arming guard
let now = 0;
const g = createArmingGuard(900, () => now);
g.open();
g.press(); now = 100;
assert.equal(g.accept(), false, 'press before unlock never counts');
now = 950;
assert.equal(g.accept(), false, 'held from before unlock still does not count');
g.press();
assert.equal(g.accept(), true, 'fresh press after unlock counts');
g.close();
assert.equal(g.accept(), false);
console.log('✓ arming guard');

// Inside Job server room: every item gets its own slot, the alarm is behind you
for (const crewCount of [0, 1, 3, 7, 11]) {
  const crew = Array.from({ length: crewCount }, (_, i) => `p${i}`);
  const room = layoutServerRoom(SERVER_RACKS.map((r) => r.id), crew);
  const all = [room.alarm, ...Object.values(room.racks), ...Object.values(room.crew)];
  assert.equal(all.length, SERVER_RACKS.length + crewCount + 1);
  const minGap = Math.min(...all.flatMap((a, i) => all.slice(i + 1).map((b) => Math.abs(relativeAngle(a, b)))));
  assert.ok(minGap > 0.3, `items are spread apart with ${crewCount} crew (gap ${minGap.toFixed(2)})`);
  assert.ok(Math.abs(room.alarm) > PI * 0.7, 'alarm stands behind the player');
}
assert.equal(shortRackName('Authentication & SSO (WCAG 3.3.8)'), 'Authentication');
assert.equal(shortRackName('Color Contrast & Semantics (WCAG 1.4.3)'), 'Color Contrast');
console.log('✓ inside job server room');

console.log('\nAll arena kit tests passed.');
