// Top-down view of Tangle Town around the player. Drawn from server state only.
// Dual-coded: players have a color, a shape and a name; sites have a state icon and a label.
import { useEffect, useRef } from 'react';

const VIEW_W = 21;
const VIEW_H = 13;
const TILE_COLORS = { '#': '#334155', '.': '#14213d', ',': '#0f172a', _: '#1f2937', D: '#a16207' };
const STAGE_STYLE = {
  BARRIER: { fill: '#f97316', glyph: '!' },
  AUDITED: { fill: '#38bdf8', glyph: '⚒' },
  FIXED: { fill: '#22c55e', glyph: '✓' },
  TANGLED: { fill: '#ef4444', glyph: '✕' }
};

function shapePath(g, shape, x, y, r) {
  g.beginPath();
  if (shape === 'square') g.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
  else if (shape === 'triangle') { g.moveTo(x, y - r); g.lineTo(x + r, y + r * 0.8); g.lineTo(x - r, y + r * 0.8); g.closePath(); }
  else if (shape === 'diamond') { g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); }
  else if (shape === 'star') {
    for (let i = 0; i < 10; i += 1) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.45 : r;
      const px = x + Math.cos(a) * rr;
      const py = y + Math.sin(a) * rr;
      if (i) g.lineTo(px, py); else g.moveTo(px, py);
    }
    g.closePath();
  } else if (shape === 'hexagon') {
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i) g.lineTo(px, py); else g.moveTo(px, py);
    }
    g.closePath();
  } else g.arc(x, y, r * 0.9, 0, Math.PI * 2);
}

function label(g, text, x, y, size) {
  g.font = `700 ${size}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'top';
  const w = g.measureText(text).width + size * 0.6;
  g.fillStyle = 'rgba(2,6,23,0.85)';
  g.fillRect(x - w / 2, y, w, size * 1.35);
  g.fillStyle = '#ffffff';
  g.fillText(text, x, y + size * 0.15);
}

function drawTown(g, W, H, { map, view, sites, me, bell, full = false }) {
  g.fillStyle = '#020617';
  g.fillRect(0, 0, W, H);
  if (!map) return;
  const cols = full ? map.width : VIEW_W;
  const rows = full ? map.height : VIEW_H;
  const ts = Math.floor(Math.min(W / cols, H / rows));
  const ox = Math.floor((W - ts * cols) / 2);
  const oy = Math.floor((H - ts * rows) / 2);
  const cx = full ? 0 : view.x - Math.floor(cols / 2);
  const cy = full ? 0 : view.y - Math.floor(rows / 2);
  const toX = (x) => ox + (x - cx) * ts;
  const toY = (y) => oy + (y - cy) * ts;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = cx + c;
      const y = cy + r;
      const ch = map.tiles[y]?.[x];
      g.fillStyle = ch ? TILE_COLORS[ch] || '#0f172a' : '#020617';
      g.fillRect(ox + c * ts, oy + r * ts, ts, ts);
      if (ch === '_' && (x + y) % 2 === 0) { g.fillStyle = 'rgba(148,163,184,0.06)'; g.fillRect(ox + c * ts, oy + r * ts, ts, ts); }
    }
  }
  // Zone names, painted on the floor
  const fs = Math.max(11, Math.round(ts * (full ? 0.7 : 0.42)));
  for (const z of map.zones) {
    const zx = toX(z.x + z.w / 2);
    const zy = toY(z.y + (z.indoor ? 1 : 0.2));
    if (zx < -200 || zx > W + 200 || zy < -50 || zy > H + 50) continue;
    g.font = `800 ${fs}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.fillStyle = 'rgba(203,213,225,0.75)';
    g.fillText(z.name.toUpperCase(), zx, zy);
  }
  // Bell
  if (bell) {
    const bx = toX(bell.x) + ts / 2;
    const by = toY(bell.y) + ts / 2;
    g.fillStyle = '#facc15';
    g.beginPath(); g.arc(bx, by, ts * 0.32, Math.PI, 0); g.lineTo(bx + ts * 0.38, by + ts * 0.25); g.lineTo(bx - ts * 0.38, by + ts * 0.25); g.closePath(); g.fill();
    g.strokeStyle = '#020617'; g.lineWidth = 2; g.stroke();
    if (!full) label(g, 'Bell', bx, by + ts * 0.4, Math.max(11, ts * 0.32));
  }
  // Sites
  for (const s of sites || []) {
    const sx = toX(s.x) + ts / 2;
    const sy = toY(s.y) + ts / 2;
    if (sx < -ts || sx > W + ts || sy < -ts || sy > H + ts) continue;
    const st = STAGE_STYLE[s.stage] || STAGE_STYLE.BARRIER;
    const r = ts * 0.42;
    g.fillStyle = '#0b1220';
    g.fillRect(sx - r, sy - r, r * 2, r * 2);
    g.lineWidth = Math.max(2, ts * 0.08);
    g.strokeStyle = st.fill;
    g.strokeRect(sx - r, sy - r, r * 2, r * 2);
    // progress ring
    if (s.stage === 'AUDITED') {
      g.beginPath();
      g.arc(sx, sy, r * 1.25, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * s.step) / s.steps);
      g.strokeStyle = '#38bdf8';
      g.lineWidth = Math.max(3, ts * 0.12);
      g.stroke();
    }
    g.fillStyle = st.fill;
    g.font = `900 ${Math.round(r * 1.3)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(st.glyph, sx, sy + 1);
    if (!full) label(g, s.name, sx, sy + r * 1.45, Math.max(11, Math.round(ts * 0.3)));
  }
  if (full || !view) return;
  // Players in sight, then you
  const pr = ts * 0.36;
  for (const o of view.others || []) {
    const px = toX(o.x) + ts / 2;
    const py = toY(o.y) + ts / 2;
    shapePath(g, o.shape, px, py, pr);
    g.fillStyle = o.color;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = '#020617';
    g.stroke();
    if (o.status === 'TIED') {
      g.strokeStyle = '#facc15';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(px - pr, py - pr); g.lineTo(px + pr, py + pr); g.moveTo(px + pr, py - pr); g.lineTo(px - pr, py + pr); g.stroke();
    }
    label(g, `${o.name}${o.status === 'TIED' ? ' (tied up)' : ''}`, px, py - pr - ts * 0.45, Math.max(11, Math.round(ts * 0.3)));
  }
  const mx = toX(view.x) + ts / 2;
  const my = toY(view.y) + ts / 2;
  g.beginPath(); g.arc(mx, my, pr * 1.55, 0, Math.PI * 2); g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.stroke();
  shapePath(g, me?.shape, mx, my, pr);
  g.fillStyle = me?.color || '#ffffff';
  g.fill();
  g.strokeStyle = '#020617';
  g.lineWidth = 2;
  g.stroke();
  label(g, 'You', mx, my + pr * 1.7, Math.max(11, Math.round(ts * 0.3)));
}

export default function TownCanvas({ map, view, sites, me, full = false, label: aria, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(cv.clientWidth * dpr);
    const H = Math.round(cv.clientHeight * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    drawTown(cv.getContext('2d'), W, H, { map, view, sites, me, bell: map?.bell, full });
  });
  return <canvas ref={ref} className={`tt-canvas ${className}`} role="img" aria-label={aria} />;
}
