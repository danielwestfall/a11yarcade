// Boss Arena drawing: a straight top-down arena, drawn in code until the art arrives
// (see docs/assets/boss-arena.md). Danger tiles use stripes and a "!" as well as color, and
// every fighter is a color, a shape, a role icon and a name.
const GLYPH = { circle: '●', square: '■', triangle: '▲', diamond: '◆', star: '★', hexagon: '⬢' };
const ROLE_ICON = { BREAKER: '🛡️', STRIKER: '⚡', MEDIC: '💚', GUARDIAN: '🔰' };

function label(ctx, text, x, y, { bg = 'rgba(2,6,23,0.85)', fg = '#f8fafc', size = 12 } = {}) {
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  const w = ctx.measureText(text).width + 8;
  ctx.fillStyle = bg;
  ctx.fillRect(x - w / 2, y - size - 3, w, size + 6);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

function bar(ctx, x, y, w, h, frac, color) {
  ctx.fillStyle = '#020617';
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = '#334155';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
}

export function drawArena(ctx, W, H, { arena, state, meId, t = 0, reducedMotion = false }) {
  const T = Math.min(W / arena.w, H / arena.h);
  const ox = (W - T * arena.w) / 2;
  const oy = (H - T * arena.h) / 2;
  const px = (x) => ox + x * T;
  const py = (y) => oy + y * T;

  // Floor
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < arena.h; y += 1) {
    for (let x = 0; x < arena.w; x += 1) {
      ctx.fillStyle = (x + y) % 2 ? '#1e3a2f' : '#234536';
      ctx.fillRect(px(x), py(y), T, T);
    }
  }
  ctx.strokeStyle = 'rgba(148,163,184,0.12)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= arena.w; x += 1) { ctx.beginPath(); ctx.moveTo(px(x), py(0)); ctx.lineTo(px(x), py(arena.h)); ctx.stroke(); }
  for (let y = 0; y <= arena.h; y += 1) { ctx.beginPath(); ctx.moveTo(px(0), py(y)); ctx.lineTo(px(arena.w), py(y)); ctx.stroke(); }

  // Telegraphed attack: red stripes, a "!" and a filling countdown
  if (state.telegraph) {
    const frac = 1 - state.telegraph.msLeft / 3000;
    for (const tile of state.telegraph.tiles) {
      const x = px(tile.x);
      const y = py(tile.y);
      ctx.fillStyle = 'rgba(220,38,38,0.45)';
      ctx.fillRect(x, y, T, T);
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, T, T); ctx.clip();
      ctx.strokeStyle = 'rgba(254,202,202,0.75)';
      ctx.lineWidth = 3;
      for (let k = -T; k < T * 2; k += 10) { ctx.beginPath(); ctx.moveTo(x + k, y); ctx.lineTo(x + k - T, y + T); ctx.stroke(); }
      ctx.restore();
      ctx.fillStyle = 'rgba(127,29,29,0.8)';
      ctx.fillRect(x, y + T - 5, T * Math.max(0, Math.min(1, frac)), 5);
      ctx.fillStyle = '#fff1f2';
      ctx.font = `900 ${T * 0.45}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', x + T / 2, y + T / 2);
    }
  }

  // Boss
  const bb = arena.bossBox;
  const bx = px(bb.x);
  const by = py(bb.y);
  const pulse = reducedMotion ? 0 : Math.sin(t / 300) * 3;
  ctx.fillStyle = state.boss.shielded ? '#4c1d95' : '#7f1d1d';
  ctx.strokeStyle = state.boss.shielded ? '#c4b5fd' : '#fecaca';
  ctx.lineWidth = 4;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(bx + 4 - pulse, by + 4 - pulse, bb.w * T - 8 + pulse * 2, bb.h * T - 8 + pulse * 2, 18); else ctx.rect(bx + 4, by + 4, bb.w * T - 8, bb.h * T - 8);
  ctx.fill(); ctx.stroke();
  if (state.boss.shielded) {
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = '#a78bfa';
    ctx.beginPath(); ctx.arc(bx + (bb.w * T) / 2, by + (bb.h * T) / 2, (bb.w * T) / 2 + 6, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.font = `${T * 1.5}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.boss.avatar || '👾', bx + (bb.w * T) / 2, by + (bb.h * T) / 2 - 4);
  bar(ctx, bx + 6, by + bb.h * T - 16, bb.w * T - 12, 8, state.boss.hp / state.boss.maxHp, '#ef4444');

  // Shield pylons
  for (const p of state.pylons) {
    const x = px(p.x) + T / 2;
    const y = py(p.y) + T / 2;
    const alive = p.hp > 0;
    ctx.fillStyle = alive ? '#7c3aed' : '#475569';
    ctx.strokeStyle = alive ? '#ede9fe' : '#1e293b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y - T * 0.42); ctx.lineTo(x + T * 0.3, y); ctx.lineTo(x, y + T * 0.42); ctx.lineTo(x - T * 0.3, y);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (!alive) {
      ctx.strokeStyle = '#f8fafc';
      ctx.beginPath(); ctx.moveTo(x - T * 0.2, y - T * 0.2); ctx.lineTo(x + T * 0.2, y + T * 0.2); ctx.moveTo(x + T * 0.2, y - T * 0.2); ctx.lineTo(x - T * 0.2, y + T * 0.2); ctx.stroke();
    }
    bar(ctx, x - T * 0.45, y + T * 0.46, T * 0.9, 6, p.hp / p.maxHp, '#a78bfa');
    label(ctx, alive ? p.name.split(' ')[0] : 'Broken', x, y - T * 0.48, { size: 11, bg: 'rgba(46,16,101,0.92)' });
  }

  // Question orbs
  for (const o of state.orbs) {
    const x = px(o.x) + T / 2;
    const y = py(o.y) + T / 2;
    const r = T * 0.3 + (reducedMotion ? 0 : Math.sin(t / 250 + o.x) * 2);
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, '#fef9c3');
    g.addColorStop(1, '#eab308');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#422006';
    ctx.font = `900 ${T * 0.38}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', x, y + 1);
  }

  // My ability range
  const me = state.squad.find((s) => s.id === meId);
  if (me && me.status === 'UP') {
    const r = me.role === 'STRIKER' ? arena.ranges.boss : me.role === 'BREAKER' ? arena.ranges.pylon : arena.ranges.ally;
    if (me.role !== 'STRIKER') {
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = 'rgba(250,204,21,0.7)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px(me.x - r), py(me.y - r), T * (r * 2 + 1), T * (r * 2 + 1));
      ctx.setLineDash([]);
    } else {
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = 'rgba(250,204,21,0.7)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px(bb.x - r), py(bb.y - r), T * (bb.w + r * 2), T * (bb.h + r * 2));
      ctx.setLineDash([]);
    }
  }

  // Fighters
  for (const s of [...state.squad].sort((a) => (a.id === meId ? 1 : -1))) {
    const x = px(s.x) + T / 2;
    const y = py(s.y) + T / 2;
    const down = s.status === 'DOWN';
    if (s.warded) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y, T * 0.46, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = down ? '#64748b' : s.color;
    ctx.strokeStyle = s.id === meId ? '#facc15' : '#020617';
    ctx.lineWidth = s.id === meId ? 4 : 2;
    ctx.beginPath(); ctx.arc(x, y, T * 0.36, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#020617';
    ctx.font = `900 ${T * 0.36}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(down ? '✕' : (GLYPH[s.shape] || '●'), x, y + 1);
    ctx.font = `${T * 0.3}px system-ui, sans-serif`;
    ctx.fillText(ROLE_ICON[s.role] || '', x + T * 0.34, y - T * 0.3);
    bar(ctx, x - T * 0.4, y + T * 0.4, T * 0.8, 5, s.hp / 100, s.hp > 50 ? '#22c55e' : s.hp > 25 ? '#f59e0b' : '#ef4444');
    label(ctx, `${s.id === meId ? 'YOU · ' : ''}${s.name}${down ? ` · DOWN ${s.reviveIn}s` : ''}`, x, y - T * 0.48, { size: 11, bg: s.id === meId ? 'rgba(113,63,18,0.95)' : 'rgba(2,6,23,0.85)' });
  }
}
