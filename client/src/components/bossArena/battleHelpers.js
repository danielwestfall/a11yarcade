// Boss Arena helpers on the client: distances, directions and the guided next step, in words.
export const chebyshev = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

export function distToBoss(box, p) {
  const dx = Math.max(box.x - p.x, 0, p.x - (box.x + box.w - 1));
  const dy = Math.max(box.y - p.y, 0, p.y - (box.y + box.h - 1));
  return Math.max(dx, dy);
}

export function compass(dx, dy) {
  const parts = [];
  if (dy) parts.push(`${Math.abs(dy)} ${dy < 0 ? 'north' : 'south'}`);
  if (dx) parts.push(`${Math.abs(dx)} ${dx < 0 ? 'west' : 'east'}`);
  return parts.join(' and ') || 'right here';
}

export const panFor = (dx) => Math.max(-1, Math.min(1, dx / 6));

/** Is my role in range of a useful target right now? */
export function inRange({ me, arena, state }) {
  if (!me || !arena || !state) return false;
  const { ranges, bossBox } = arena;
  const up = state.pylons.filter((p) => p.hp > 0);
  if (me.role === 'BREAKER') return up.some((p) => chebyshev(p, me) <= ranges.pylon) || (!up.length && distToBoss(bossBox, me) <= ranges.pylon);
  if (me.role === 'STRIKER') return distToBoss(bossBox, me) <= ranges.boss;
  if (me.role === 'MEDIC') return state.squad.some((o) => chebyshev(o, me) <= ranges.ally && (o.status === 'DOWN' || o.hp < 100));
  return true;
}

/** Where my role should stand, in words, with a go-to target. */
export function roleGoal({ me, arena, state }) {
  const { bossBox } = arena;
  if (me.role === 'BREAKER') {
    const up = state.pylons.filter((p) => p.hp > 0).sort((a, b) => chebyshev(a, me) - chebyshev(b, me));
    if (up.length) return { text: `${up[0].name} is ${compass(up[0].x - me.x, up[0].y - me.y)}`, target: `pylon:${up[0].id}` };
    return { text: 'Every shield is down. Get close to the boss', target: 'boss' };
  }
  if (me.role === 'STRIKER') {
    const cx = bossBox.x + 1;
    const cy = bossBox.y + 1;
    return { text: `The boss is ${compass(cx - me.x, cy - me.y)}`, target: 'boss' };
  }
  const hurt = state.squad.filter((o) => o.id !== me.id && (o.status === 'DOWN' || o.hp < 100)).sort((a, b) => (a.status === 'DOWN' ? -1 : 0) - (b.status === 'DOWN' ? -1 : 0) || chebyshev(a, me) - chebyshev(b, me));
  const ally = me.role === 'MEDIC' && hurt.length ? hurt[0] : state.squad.filter((o) => o.id !== me.id && o.status === 'UP').sort((a, b) => chebyshev(a, me) - chebyshev(b, me))[0];
  if (ally) return { text: `${me.role === 'MEDIC' && !hurt.length ? 'No one is hurt yet. Stay near ' : ''}${ally.name}${ally.status === 'DOWN' ? ' is down' : ''}, ${compass(ally.x - me.x, ally.y - me.y)}`, target: `ally:${ally.id}` };
  return { text: 'Stay close to the squad', target: null };
}

/** One next step, the Guided way. */
export function guidedNext({ me, arena, state, danger, question }) {
  if (!me || !arena || !state || state.status !== 'BA_FIGHT') return null;
  if (me.status === 'DOWN') return { text: `You are down. A Medic can revive you, or you get back up in ${me.reviveIn} seconds.` };
  if (danger?.inZone && state.telegraph) return { text: `Danger! ${state.telegraph.name} is coming. ${danger.safe ? `Safe ground is ${danger.safe.dir}. Press G to get there.` : 'Brace!'}`, target: 'safe' };
  if (question) return { text: 'Answer the question with the number keys.' };
  if (me.charges > 0) {
    if (inRange({ me, arena, state })) return { text: 'Your ability is charged and in range. Press F to fire.', fire: true };
    const g = roleGoal({ me, arena, state });
    return { text: `Charged, but out of range. ${g.text}. Press Enter to walk there.`, target: g.target };
  }
  const orb = [...state.orbs].sort((a, b) => chebyshev(a, me) - chebyshev(b, me))[0];
  if (orb) return { text: `Nearest question orb is ${compass(orb.x - me.x, orb.y - me.y)}. Press O or Enter to walk there.`, target: 'orb' };
  const g = roleGoal({ me, arena, state });
  return { text: `${g.text}.`, target: g.target };
}
