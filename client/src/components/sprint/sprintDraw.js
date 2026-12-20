// Street Sprint drawing: a top-down chase camera (or the whole track for the host screen) and an
// in-car cockpit view with a pseudo-3D road. Both are drawn in code so the game works before any
// art arrives (see docs/assets/street-sprint.md). Cars are dual-coded: color, shape and name.
import { LANE_W, curvatureAt, laneOffset, pointAt } from './trackGeometry';

const GLYPH = { circle: '●', square: '■', triangle: '▲', diamond: '◆', star: '★', hexagon: '⬢' };
const OB = {
  POTHOLE: { color: '#1f2937', ring: '#f59e0b', glyph: '◎', w: 2.2, h: 0.4 },
  CONES: { color: '#f97316', ring: '#fff7ed', glyph: '▲', w: 3, h: 1 },
  VAN: { color: '#e2e8f0', ring: '#334155', glyph: '▮', w: 3.6, h: 2.6 },
  SCOOTER: { color: '#22d3ee', ring: '#0f172a', glyph: '⚲', w: 1.4, h: 1.3 }
};
const OB_LABEL = { POTHOLE: 'Pothole', CONES: 'Cones', VAN: 'Van', SCOOTER: 'Scooter' };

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

// ------------------------------------------------------------------ top-down

function trackPath(ctx, g, offset, toScreen, step = 4) {
  ctx.beginPath();
  for (let s = 0; s <= g.lapLength; s += step) {
    const p = pointAt(g, s, offset);
    const [x, y] = toScreen(p.x, p.y);
    if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function drawTopDown(ctx, W, H, scene) {
  const { g, cars, meId, obstacles, curves, full } = scene;
  const me = cars.find((c) => c.id === meId);
  const b = g.bounds;
  const pad = 40;
  let scale;
  let cx;
  let cy;
  if (full || !me) {
    scale = Math.min((W - pad * 2) / (b.maxX - b.minX), (H - pad * 2) / (b.maxY - b.minY));
    cx = (b.minX + b.maxX) / 2;
    cy = (b.minY + b.maxY) / 2;
  } else {
    scale = 5;
    const p = pointAt(g, me.s, laneOffset(me.laneF));
    cx = p.x; cy = p.y;
  }
  const toScreen = (x, y) => [W / 2 + (x - cx) * scale, H / 2 + (y - cy) * scale];
  // On the whole-track map, widen the road so lanes and cars stay readable
  const latK = Math.max(1, 9 / (LANE_W * scale));

  // Town blocks and grass
  ctx.fillStyle = '#14532d';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#334155';
  const [ix, iy] = toScreen(b.minX + 30, b.minY + 30);
  const [ax, ay] = toScreen(b.maxX - 30, b.maxY - 30);
  ctx.fillRect(ix, iy, ax - ix, ay - iy);
  ctx.fillStyle = '#475569';
  for (let i = 0; i < 6; i += 1) {
    const bx = ix + ((ax - ix) / 6) * i + 6;
    ctx.fillRect(bx, iy + 10, (ax - ix) / 6 - 12, (ay - iy) / 2 - 15);
    ctx.fillRect(bx, iy + (ay - iy) / 2 + 5, (ax - ix) / 6 - 12, (ay - iy) / 2 - 15);
  }

  // Road: curb, asphalt, lane lines
  const roadW = LANE_W * 3 * scale * latK;
  ctx.lineJoin = 'round';
  trackPath(ctx, g, 0, toScreen);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = roadW + Math.max(4, scale * 1.6);
  ctx.stroke();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = roadW;
  ctx.stroke();
  ctx.setLineDash([Math.max(4, scale * 3), Math.max(4, scale * 3)]);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = Math.max(1, scale * 0.25);
  for (const off of [-LANE_W / 2, LANE_W / 2]) { trackPath(ctx, g, off * latK, toScreen); ctx.stroke(); }
  ctx.setLineDash([]);

  // Start and finish line
  const s0 = pointAt(g, 0, 0);
  ctx.save();
  const [sx, sy] = toScreen(s0.x, s0.y);
  ctx.translate(sx, sy);
  ctx.rotate(s0.h);
  const cell = Math.max(2, scale * 1.2);
  for (let i = -Math.ceil(roadW / 2 / cell); i < Math.ceil(roadW / 2 / cell); i += 1) {
    for (let j = 0; j < 2; j += 1) { ctx.fillStyle = (i + j) % 2 ? '#0f172a' : '#f8fafc'; ctx.fillRect(j * cell - cell, i * cell, cell, cell); }
  }
  ctx.restore();

  // Curve names
  const seen = new Set();
  for (const c of curves) {
    if (seen.has(c.name)) continue;
    seen.add(c.name);
    const p = pointAt(g, c.s + 55, -LANE_W * 3 * latK);
    const [x, y] = toScreen(p.x, p.y);
    if (x > -100 && x < W + 100 && y > -40 && y < H + 40) label(ctx, `${c.name}${c.quiz ? ' ?' : ''}`, x, y, { size: full ? 12 : 13, bg: 'rgba(30,27,75,0.9)' });
  }

  // Obstacles
  for (const o of obstacles) {
    if (me && !full && (o.s < me.s - 80 || o.s > me.s + 200)) continue;
    const p = pointAt(g, o.s, laneOffset(o.lane) * latK);
    const [x, y] = toScreen(p.x, p.y);
    const st = OB[o.type] || OB.CONES;
    const r = Math.max(4, scale * 1.6);
    ctx.fillStyle = st.color;
    ctx.strokeStyle = st.ring;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (!full) label(ctx, OB_LABEL[o.type], x, y - r - 2, { size: 11, bg: 'rgba(124,45,18,0.9)' });
  }

  // Cars
  for (const c of [...cars].sort((a) => (a.id === meId ? 1 : -1))) {
    const p = pointAt(g, Math.max(0, c.s), laneOffset(c.laneF) * latK);
    const [x, y] = toScreen(p.x, p.y);
    const L = Math.max(16, scale * 4.2);
    const Wd = Math.max(9, scale * 2.2);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p.h);
    if (c.nitro) { ctx.fillStyle = 'rgba(56,189,248,0.7)'; ctx.fillRect(-L / 2 - L * 0.6, -Wd / 4, L * 0.6, Wd / 2); }
    ctx.fillStyle = c.color;
    ctx.strokeStyle = c.id === meId ? '#facc15' : '#020617';
    ctx.lineWidth = c.id === meId ? 3 : 1.5;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-L / 2, -Wd / 2, L, Wd, 3); else ctx.rect(-L / 2, -Wd / 2, L, Wd);
    ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#020617';
    ctx.font = `700 ${Math.max(9, Wd * 0.9)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(GLYPH[c.shape] || '●', x, y + 1);
    if (!full || cars.length <= 12) label(ctx, c.id === meId ? `YOU · ${c.name}` : c.name, x, y - L / 2 - 4, { size: full ? 11 : 12, bg: c.id === meId ? 'rgba(113,63,18,0.95)' : 'rgba(2,6,23,0.85)' });
  }

  // Mini-map in the chase view
  if (!full && me) {
    const mw = 170;
    const mh = 110;
    const mx = W - mw - 10;
    const my = 10;
    ctx.fillStyle = 'rgba(2,6,23,0.8)';
    ctx.fillRect(mx, my, mw, mh);
    const ms = Math.min((mw - 20) / (b.maxX - b.minX), (mh - 20) / (b.maxY - b.minY));
    const mTo = (x, y) => [mx + mw / 2 + (x - (b.minX + b.maxX) / 2) * ms, my + mh / 2 + (y - (b.minY + b.maxY) / 2) * ms];
    trackPath(ctx, g, 0, mTo, 20);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3;
    ctx.stroke();
    for (const c of cars) {
      const p = pointAt(g, Math.max(0, c.s), 0);
      const [x, y] = mTo(p.x, p.y);
      ctx.fillStyle = c.color;
      ctx.beginPath(); ctx.arc(x, y, c.id === meId ? 5 : 3, 0, Math.PI * 2); ctx.fill();
      if (c.id === meId) { ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2; ctx.stroke(); }
    }
  }
}

// ------------------------------------------------------------------ cockpit

export function drawCockpit(ctx, W, H, scene) {
  const { g, cars, meId, obstacles, reducedMotion, curveActive } = scene;
  const me = cars.find((c) => c.id === meId);
  if (!me) { drawTopDown(ctx, W, H, { ...scene, full: true }); return; }
  const horizon = Math.round(H * 0.42);
  const f = W * 0.9;
  const camH = 1.5;
  const camX = laneOffset(me.laneF);
  const DZ = 2;
  const N = 110;
  const myH = pointAt(g, me.s, 0).h;

  // Sky and skyline, which slides as the road turns
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#0c1445');
  sky.addColorStop(1, '#f97316');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, horizon);
  const shift = ((myH / (Math.PI * 2)) * W * 2) % W;
  ctx.fillStyle = '#1e1b4b';
  for (let k = -1; k < 2; k += 1) {
    for (let i = 0; i < 14; i += 1) {
      const bw = W / 14;
      const hgt = 30 + ((i * 37) % 70);
      const x = k * W + i * bw - shift;
      ctx.fillRect(x, horizon - hgt, bw - 4, hgt);
      ctx.fillStyle = '#fde68a';
      for (let w = 0; w < 3; w += 1) ctx.fillRect(x + 6 + w * 10, horizon - hgt + 10, 4, 5);
      ctx.fillStyle = '#1e1b4b';
    }
  }
  ctx.fillStyle = '#166534';
  ctx.fillRect(0, horizon, W, H - horizon);

  // Road slices from far to near
  const xs = [0];
  let dh = 0;
  let x = 0;
  for (let i = 1; i <= N; i += 1) {
    dh += curvatureAt(g, me.s + i * DZ) * DZ;
    x += Math.sin(dh) * DZ;
    xs.push(x);
  }
  const proj = (z, lateral) => ({ x: W / 2 + ((lateral - camX) * f) / z, y: horizon + (camH * f) / z, k: f / z });
  for (let i = N; i >= 2; i -= 1) {
    const z1 = i * DZ;
    const z0 = (i - 1) * DZ;
    const a = proj(z1, xs[i]);
    const c = proj(z0, xs[i - 1]);
    const stripe = Math.floor((me.s + z1) / 6) % 2 === 0;
    const half = LANE_W * 1.5;
    const quad = (wa, wc, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(a.x - wa * a.k, a.y); ctx.lineTo(a.x + wa * a.k, a.y);
      ctx.lineTo(c.x + wc * c.k, c.y + 1); ctx.lineTo(c.x - wc * c.k, c.y + 1);
      ctx.closePath(); ctx.fill();
    };
    quad(half + 1.2, half + 1.2, stripe && !reducedMotion ? '#e2e8f0' : '#b91c1c');
    quad(half, half, stripe && !reducedMotion ? '#334155' : '#2b3748');
    if (stripe || reducedMotion) {
      for (const off of [-LANE_W / 2, LANE_W / 2]) {
        const lw = 0.15;
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(a.x + (off - lw) * a.k, a.y); ctx.lineTo(a.x + (off + lw) * a.k, a.y);
        ctx.lineTo(c.x + (off + lw) * c.k, c.y + 1); ctx.lineTo(c.x + (off - lw) * c.k, c.y + 1);
        ctx.closePath(); ctx.fill();
      }
    }
  }

  // Sprites: obstacles and other cars, far first
  const sprites = [];
  for (const o of obstacles) {
    const z = o.s - me.s;
    if (z > 3 && z < N * DZ) sprites.push({ z, kind: 'ob', o });
  }
  for (const c of cars) {
    if (c.id === meId) continue;
    const z = c.s - me.s;
    if (z > 6 && z < N * DZ) sprites.push({ z, kind: 'car', c });
  }
  sprites.sort((p, q) => q.z - p.z);
  for (const sp of sprites) {
    const i = Math.min(N, Math.max(1, Math.round(sp.z / DZ)));
    const lane = sp.kind === 'ob' ? sp.o.lane : sp.c.laneF;
    const p = proj(sp.z, xs[i] + laneOffset(lane));
    if (sp.kind === 'ob') {
      const st = OB[sp.o.type] || OB.CONES;
      const w = st.w * p.k;
      const h = Math.max(2, st.h * p.k);
      ctx.fillStyle = st.color;
      ctx.strokeStyle = st.ring;
      ctx.lineWidth = Math.max(1, p.k * 0.12);
      ctx.fillRect(p.x - w / 2, p.y - h, w, h);
      ctx.strokeRect(p.x - w / 2, p.y - h, w, h);
      if (sp.z < 90) label(ctx, OB_LABEL[sp.o.type], p.x, p.y - h - 4, { size: Math.min(16, 9 + p.k * 0.3), bg: 'rgba(124,45,18,0.9)' });
    } else {
      const w = 2.2 * p.k;
      const h = 1.5 * p.k;
      ctx.fillStyle = sp.c.color;
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = Math.max(1, p.k * 0.1);
      ctx.fillRect(p.x - w / 2, p.y - h, w, h);
      ctx.strokeRect(p.x - w / 2, p.y - h, w, h);
      ctx.fillStyle = '#020617';
      ctx.fillRect(p.x - w * 0.35, p.y - h * 0.9, w * 0.7, h * 0.35);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(p.x - w / 2 + 1, p.y - h * 0.4, w * 0.15, h * 0.15);
      ctx.fillRect(p.x + w / 2 - 1 - w * 0.15, p.y - h * 0.4, w * 0.15, h * 0.15);
      ctx.fillStyle = '#f8fafc';
      ctx.font = `700 ${Math.max(8, h * 0.5)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(GLYPH[sp.c.shape] || '●', p.x, p.y - h * 0.3);
      if (sp.z < 120) label(ctx, sp.c.name, p.x, p.y - h - 4, { size: Math.min(15, 9 + p.k * 0.25) });
      if (sp.c.nitro && !reducedMotion) { ctx.fillStyle = 'rgba(56,189,248,0.8)'; ctx.fillRect(p.x - w * 0.2, p.y - h * 0.15, w * 0.4, h * 0.25); }
    }
  }

  // Speed lines while nitro burns
  if (me.nitro && !reducedMotion) {
    ctx.strokeStyle = 'rgba(186,230,253,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 16; i += 1) {
      const ang = (i / 16) * Math.PI * 2 + ((scene.t / 90) % 1);
      ctx.beginPath();
      ctx.moveTo(W / 2 + Math.cos(ang) * W * 0.25, horizon + Math.sin(ang) * H * 0.18);
      ctx.lineTo(W / 2 + Math.cos(ang) * W * 0.6, horizon + Math.sin(ang) * H * 0.45);
      ctx.stroke();
    }
  }

  // Mirrors: cars level with you or just behind show at the bottom corners
  for (const c of cars) {
    if (c.id === meId) continue;
    const z = c.s - me.s;
    if (z > 6 || z < -20) continue;
    const side = c.laneF < me.laneF - 0.3 ? -1 : c.laneF > me.laneF + 0.3 ? 1 : 0;
    const x = side < 0 ? 130 : side > 0 ? W - 130 : W / 2;
    const y = side === 0 ? H * 0.68 : H * 0.62;
    label(ctx, `${side < 0 ? '◀ ' : ''}${c.name} ${z >= -2 ? (z > 2 ? 'just ahead' : 'beside') : `${Math.round(-z)} m behind`}${side > 0 ? ' ▶' : ''}`, x, y, { size: 14, bg: 'rgba(2,6,23,0.85)', fg: '#fde68a' });
  }

  // Hood and dashboard
  ctx.fillStyle = me.color;
  ctx.beginPath();
  ctx.moveTo(W * 0.12, H); ctx.quadraticCurveTo(W / 2, H * 0.74, W * 0.88, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(2,6,23,0.25)';
  ctx.fillRect(W / 2 - 3, H * 0.8, 6, H * 0.2);
  if (curveActive) {
    ctx.fillStyle = 'rgba(2,6,23,0.55)';
    ctx.fillRect(0, 0, W, H);
    label(ctx, 'CURVE AHEAD: ANSWER FOR THE INSIDE LINE', W / 2, H * 0.3, { size: 20, bg: 'rgba(124,45,18,0.95)' });
  }
}
