// ArenaStage: the shared first-person arena from A11y-blaster, for Arcade minigames.
// Targets stand in a ring around the player. Turn, aim at the next target, and blast.
// Accessible by design:
//  - every action is a real button as well as a key, so mouse, touch, switch and keyboard all work
//  - the sonar beacon pans toward the focused target and double-pings when a blast will hit
//  - screen reader mode snaps aim straight to targets and narrates where each one is
//  - reduced motion turns in steps instead of smooth spins, and skips screen shake
//  - targets are dual-coded: shape, color and a text label, never color alone
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, forwardRef } from 'react';
import { buildKeyIndex, keyLabel, LAYOUTS } from './keymaps';
import { SHAPES } from './shapes';
import { describeDirection, inCone, nextTargetFrom, panFor, relativeAngle, wrapAngle } from './geometry';
import './arena.css';

const SKYLINE = `${import.meta.env.BASE_URL}blaster/assets/skyline.jpg`;
const TURN_SPEED = 1.7; // rad/s while a turn key is held
const STEP_TURN = Math.PI / 6; // reduced motion / screen reader: 30 degree steps
const FIRE_COOLDOWN_MS = 350;


function drawShape(g, shape, x, y, r) {
  g.beginPath();
  if (shape === 'triangle') { g.moveTo(x, y - r); g.lineTo(x + r * 0.95, y + r * 0.75); g.lineTo(x - r * 0.95, y + r * 0.75); g.closePath(); }
  else if (shape === 'diamond') { g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); }
  else if (shape === 'square') { g.rect(x - r * 0.82, y - r * 0.82, r * 1.64, r * 1.64); }
  else { g.arc(x, y, r * 0.9, 0, Math.PI * 2); }
}

// Server room backdrop: rows of racks with status lights, scrolled with heading. Lights hold still in reduced motion.
const LED = ['#22c55e', '#38bdf8', '#facc15'];
function drawServerRoom(g, W, H, horizon, heading, fov, now) {
  const wall = g.createLinearGradient(0, 0, 0, horizon);
  wall.addColorStop(0, '#050a18');
  wall.addColorStop(1, '#13204a');
  g.fillStyle = wall;
  g.fillRect(0, 0, W, horizon);
  const step = Math.PI / 12; // a rack every 15 degrees all the way round
  const pxPerRad = W / fov;
  const rackW = step * pxPerRad * 0.82;
  const rackH = horizon * 0.72;
  const first = Math.floor((heading - fov / 2) / step) - 1;
  const last = Math.ceil((heading + fov / 2) / step) + 1;
  const tick = Math.floor(now / 450);
  for (let i = first; i <= last; i += 1) {
    const x = W / 2 + (i * step - heading) * pxPerRad - rackW / 2;
    g.fillStyle = '#0a1124';
    g.fillRect(x, horizon - rackH, rackW, rackH);
    g.strokeStyle = '#26365f';
    g.lineWidth = 2;
    g.strokeRect(x, horizon - rackH, rackW, rackH);
    const rows = 9;
    for (let r = 0; r < rows; r += 1) {
      const y = horizon - rackH + (r + 0.6) * (rackH / rows);
      g.fillStyle = '#16213f';
      g.fillRect(x + rackW * 0.1, y - rackH / rows * 0.3, rackW * 0.8, rackH / rows * 0.5);
      const k = ((i * 7 + r * 3 + tick) % 5 + 5) % 5;
      if (k < 3) {
        g.fillStyle = LED[k];
        g.fillRect(x + rackW * 0.78, y - 2, Math.max(3, rackW * 0.06), 4);
      }
    }
  }
  const floor = g.createLinearGradient(0, horizon, 0, H);
  floor.addColorStop(0, '#111a33');
  floor.addColorStop(1, '#04060d');
  g.fillStyle = floor;
  g.fillRect(0, horizon, W, H - horizon);
  g.strokeStyle = 'rgba(56,189,248,0.18)';
  g.lineWidth = 1;
  for (let j = 1; j < 7; j += 1) {
    const y = horizon + (H - horizon) * ((j / 7) ** 1.6);
    g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
  }
}

function wrapText(g, text, maxW) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (g.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
    if (lines.length === 3) break;
  }
  if (line && lines.length < 3) lines.push(line);
  return lines;
}

const ArenaStage = forwardRef(function ArenaStage({
  targets,
  onHit,
  onMiss,
  announcer,
  audio,
  layout = 'standard',
  keyOverrides,
  srMode = false,
  reducedMotion = false,
  fovDeg = 100,
  coneDeg = 8,
  sonar = true,
  disabled = false,
  label = 'Arena',
  hint,
  scene = 'skyline'
}, ref) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const headingRef = useRef(0);
  const turnToRef = useRef(null);
  const heldRef = useRef({ left: false, right: false });
  const focusIdRef = useRef(null);
  const lastFireRef = useRef(0);
  const sonarTRef = useRef(0);
  const shakeRef = useRef(0);
  const targetsRef = useRef(targets);
  const skyRef = useRef(null);
  const [summary, setSummary] = useState('');

  const fov = (fovDeg * Math.PI) / 180;
  const cone = (coneDeg * Math.PI) / 180;
  const snapMode = srMode || reducedMotion;
  const keyIndex = useMemo(() => buildKeyIndex(layout, keyOverrides || {}), [layout, keyOverrides]);

  useEffect(() => { targetsRef.current = targets; }, [targets]);

  useEffect(() => {
    const img = new Image();
    img.src = SKYLINE;
    img.onload = () => { skyRef.current = img; };
  }, []);

  const live = useCallback(() => targetsRef.current.filter((t) => !t.done), []);

  const targetInSights = useCallback(() => {
    const h = headingRef.current;
    let best = null;
    for (const t of live()) {
      const rel = Math.abs(relativeAngle(t.bearing, h));
      if (rel <= cone && (!best || rel < best.rel)) best = { t, rel };
    }
    return best ? best.t : null;
  }, [cone, live]);

  const describe = useCallback((t) => {
    const rel = relativeAngle(t.bearing, headingRef.current);
    const shape = SHAPES[t.shape]?.name;
    return `${t.label}${shape ? `, ${shape}` : ''}, ${describeDirection(rel)}`;
  }, []);

  const aimAt = useCallback((t, say = true) => {
    if (!t) return;
    focusIdRef.current = t.id;
    if (snapMode) { headingRef.current = t.bearing; turnToRef.current = null; }
    else turnToRef.current = t.bearing;
    if (say) {
      const n = live().length;
      announcer?.say(`${snapMode ? 'Aimed at' : 'Turning to'} ${t.label}${SHAPES[t.shape] ? `, ${SHAPES[t.shape].name}` : ''}. ${n} target${n === 1 ? '' : 's'} left.`);
    }
  }, [announcer, live, snapMode]);

  const cycle = useCallback((dir) => {
    const t = nextTargetFrom(targetsRef.current, headingRef.current, focusIdRef.current, dir);
    if (!t) { announcer?.say('No targets left.'); return; }
    aimAt(t);
  }, [aimAt, announcer]);

  const scan = useCallback(() => {
    const l = live();
    if (!l.length) { announcer?.say('Nothing left to blast here.'); return; }
    const sorted = [...l].sort((a, b) => Math.abs(relativeAngle(a.bearing, headingRef.current)) - Math.abs(relativeAngle(b.bearing, headingRef.current)));
    announcer?.say(`${l.length} target${l.length === 1 ? '' : 's'}. ${sorted.map(describe).join('. ')}.`);
  }, [announcer, describe, live]);

  const fire = useCallback(() => {
    if (disabled) return;
    const now = performance.now();
    if (now - lastFireRef.current < FIRE_COOLDOWN_MS) return;
    lastFireRef.current = now;
    audio?.fire();
    const t = targetInSights();
    if (t) {
      audio?.hit(panFor(relativeAngle(t.bearing, headingRef.current)));
      onHit?.(t);
    } else {
      if (!reducedMotion) shakeRef.current = 0.18;
      audio?.miss();
      onMiss?.();
    }
  }, [audio, disabled, onHit, onMiss, reducedMotion, targetInSights]);

  const turnStep = useCallback((dir) => {
    headingRef.current = wrapAngle(headingRef.current + dir * STEP_TURN);
    turnToRef.current = null;
    audio?.turnTick(dir * 0.5);
    const t = targetInSights();
    if (t) { announcer?.say(`${t.label} in your sights.`); return; }
    // Say where the nearest target is, so a step turn is never silent
    const l = live();
    if (!l.length) return;
    const near = [...l].sort((a, b) => Math.abs(relativeAngle(a.bearing, headingRef.current)) - Math.abs(relativeAngle(b.bearing, headingRef.current)))[0];
    announcer?.say(`Nothing in your sights. Nearest: ${describe(near)}.`);
  }, [announcer, audio, describe, live, targetInSights]);

  useImperativeHandle(ref, () => ({
    focus: () => wrapRef.current?.focus(),
    aimAt: (id) => aimAt(targetsRef.current.find((t) => t.id === id)),
    getHeading: () => headingRef.current,
    scan
  }), [aimAt, scan]);

  // Keyboard: only while the arena has focus, so Tab and the page keep working
  const onKeyDown = (e) => {
    const action = keyIndex.get(e.code);
    if (!action || disabled) return;
    e.preventDefault();
    if (e.repeat && action !== 'turnLeft' && action !== 'turnRight') return;
    audio?.unlock();
    switch (action) {
      case 'turnLeft': if (snapMode) { if (!e.repeat) turnStep(-1); } else heldRef.current.left = true; break;
      case 'turnRight': if (snapMode) { if (!e.repeat) turnStep(1); } else heldRef.current.right = true; break;
      case 'nextTarget': cycle(1); break;
      case 'prevTarget': cycle(-1); break;
      case 'fire': fire(); break;
      case 'scan': scan(); break;
      case 'repeat': announcer?.repeat(); break;
      default:
    }
  };
  const onKeyUp = (e) => {
    const action = keyIndex.get(e.code);
    if (action === 'turnLeft') heldRef.current.left = false;
    if (action === 'turnRight') heldRef.current.right = false;
  };

  // Loop: turning, sonar and drawing
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastSummary = '';
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const h0 = headingRef.current;
      const held = heldRef.current;
      if (held.left || held.right) { turnToRef.current = null; headingRef.current = wrapAngle(h0 + (held.right - held.left) * TURN_SPEED * dt); }
      else if (turnToRef.current !== null) {
        const d = relativeAngle(turnToRef.current, h0);
        const stepMax = TURN_SPEED * 2.2 * dt;
        if (Math.abs(d) <= stepMax) { headingRef.current = turnToRef.current; turnToRef.current = null; }
        else headingRef.current = wrapAngle(h0 + Math.sign(d) * stepMax);
      }

      // Sonar toward the focused target, or the nearest live one
      const l = targetsRef.current.filter((t) => !t.done);
      let focus = l.find((t) => t.id === focusIdRef.current);
      if (!focus && l.length) focus = [...l].sort((a, b) => Math.abs(relativeAngle(a.bearing, headingRef.current)) - Math.abs(relativeAngle(b.bearing, headingRef.current)))[0];
      if (sonar && audio && focus && !disabled) {
        sonarTRef.current -= dt;
        if (sonarTRef.current <= 0) {
          const rel = relativeAngle(focus.bearing, headingRef.current);
          const on = inCone(rel, cone);
          audio.sonar(rel, { onTarget: on });
          sonarTRef.current = on ? 0.9 : audio.sonarInterval(rel);
        }
      }

      draw(focus, now);
      const inSight = l.find((t) => inCone(relativeAngle(t.bearing, headingRef.current), cone));
      const s = `${label}. ${l.length} target${l.length === 1 ? '' : 's'} left.${inSight ? ` ${inSight.label} is in your sights.` : ''}`;
      if (s !== lastSummary) { lastSummary = s; setSummary(s); }
      raf = requestAnimationFrame(frame);
    };

    const draw = (focus, now) => {
      const cv = canvasRef.current;
      if (!cv) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.round(cv.clientWidth * dpr);
      const H = Math.round(cv.clientHeight * dpr);
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const g = cv.getContext('2d');
      const heading = headingRef.current;
      let shake = 0;
      if (shakeRef.current > 0) { shakeRef.current -= 1 / 60; shake = (Math.random() - 0.5) * 10 * dpr; }
      g.save();
      g.translate(shake, 0);

      // Sky panorama: one image width = 180 degrees, scrolled with heading
      const horizon = H * 0.62;
      const sky = skyRef.current;
      if (scene === 'serverRoom') {
        drawServerRoom(g, W, H, horizon, heading, fov, reducedMotion ? 0 : now);
      } else if (sky) {
        const tileW = (sky.width / sky.height) * horizon;
        const pxPerRad = W / fov;
        const span = Math.PI;
        const scale = (pxPerRad * span) / tileW;
        const tw = tileW * scale;
        let x0 = -((heading / span) * tw) % tw;
        if (x0 > 0) x0 -= tw;
        for (let x = x0 - tw; x < W + tw; x += tw) g.drawImage(sky, x, 0, tw, horizon);
      } else {
        const grad = g.createLinearGradient(0, 0, 0, horizon);
        grad.addColorStop(0, '#2b1155');
        grad.addColorStop(1, '#f06a5a');
        g.fillStyle = grad;
        g.fillRect(0, 0, W, horizon);
      }
      if (scene !== 'serverRoom') {
        const ground = g.createLinearGradient(0, horizon, 0, H);
        ground.addColorStop(0, '#3a2a4a');
        ground.addColorStop(1, '#140d22');
        g.fillStyle = ground;
        g.fillRect(0, horizon, W, H - horizon);
      }

      // Targets
      const r = Math.min(W, H) * 0.1;
      const font = Math.round(Math.max(14 * dpr, r * 0.36));
      g.font = `700 ${font}px "Space Grotesk", system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'top';
      for (const t of targetsRef.current) {
        const rel = relativeAngle(t.bearing, heading);
        if (Math.abs(rel) > fov / 2 + 0.2) continue;
        const x = W / 2 + (rel / (fov / 2)) * (W / 2);
        const y = horizon - r * 1.4;
        g.globalAlpha = t.done ? 0.45 : 1;
        // post
        g.fillStyle = '#0b0716';
        g.fillRect(x - r * 0.08, y + r * 0.8, r * 0.16, horizon - y);
        drawShape(g, t.shape, x, y, r);
        g.fillStyle = t.color || '#38bdf8';
        g.fill();
        g.lineWidth = Math.max(3, r * 0.12);
        g.strokeStyle = t.id === focus?.id && !t.done ? '#facc15' : '#090d16';
        g.stroke();
        if (t.done) {
          g.strokeStyle = '#ffffff';
          g.lineWidth = r * 0.18;
          g.beginPath(); g.moveTo(x - r * 0.4, y); g.lineTo(x - r * 0.1, y + r * 0.35); g.lineTo(x + r * 0.45, y - r * 0.35); g.stroke();
        }
        // label plate (full strength even when fixed, so it stays readable)
        g.globalAlpha = 1;
        const lines = wrapText(g, t.done ? (t.doneLabel || `Fixed: ${t.label}`) : t.label, r * 3.4);
        const lh = font * 1.2;
        const pw = Math.max(...lines.map((ln) => g.measureText(ln).width)) + font;
        const py = horizon + r * 0.25;
        g.fillStyle = 'rgba(9,13,22,0.88)';
        g.fillRect(x - pw / 2, py, pw, lines.length * lh + font * 0.4);
        g.fillStyle = '#ffffff';
        lines.forEach((ln, i) => g.fillText(ln, x, py + font * 0.2 + i * lh));
        g.globalAlpha = 1;
      }

      // Edge arrows for targets out of view
      g.font = `800 ${Math.round(16 * dpr)}px system-ui, sans-serif`;
      for (const t of targetsRef.current) {
        if (t.done) continue;
        const rel = relativeAngle(t.bearing, heading);
        if (Math.abs(rel) <= fov / 2) continue;
        const left = rel < 0;
        const ax = left ? 18 * dpr : W - 18 * dpr;
        const ay = horizon - r * 1.4;
        g.fillStyle = t.color || '#38bdf8';
        g.strokeStyle = '#090d16';
        g.lineWidth = 3 * dpr;
        g.beginPath();
        g.moveTo(ax + (left ? -8 : 8) * dpr, ay);
        g.lineTo(ax + (left ? 10 : -10) * dpr, ay - 12 * dpr);
        g.lineTo(ax + (left ? 10 : -10) * dpr, ay + 12 * dpr);
        g.closePath();
        g.fill();
        g.stroke();
      }

      // Crosshair
      const cx = W / 2;
      const cy = horizon - r * 1.4;
      const onT = !!focus && inCone(relativeAngle(focus.bearing, heading), cone);
      g.strokeStyle = onT ? '#facc15' : '#ffffff';
      g.lineWidth = 3 * dpr;
      g.beginPath();
      g.arc(cx, cy, r * 1.25, 0, Math.PI * 2);
      g.moveTo(cx - r * 1.6, cy); g.lineTo(cx - r * 0.9, cy);
      g.moveTo(cx + r * 0.9, cy); g.lineTo(cx + r * 1.6, cy);
      g.stroke();
      g.restore();
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [audio, cone, disabled, fov, label, sonar, scene, reducedMotion]);

  const layoutHint = LAYOUTS[layout]?.label || '';
  const keysFor = (action) => [...keyIndex].filter(([, a]) => a === action).map(([c]) => keyLabel(c));
  const keyHint = [
    ['turnLeft', 'turn left'], ['turnRight', 'turn right'], ['nextTarget', 'next target'],
    ['fire', 'blast'], ['scan', 'scan'], ['repeat', 'repeat']
  ].map(([a, what]) => { const k = keysFor(a); return k.length ? `${k.join(' or ')} to ${what}` : null; }).filter(Boolean).join(', ');

  return (
    <div className="arena">
      <div
        ref={wrapRef}
        className="arena__stage"
        tabIndex={0}
        role="group"
        aria-roledescription="arena"
        aria-label={`${label}. ${hint || `Press ${keyHint}.`}`}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={() => { heldRef.current.left = false; heldRef.current.right = false; }}
        onPointerDown={() => audio?.unlock()}
      >
        <canvas ref={canvasRef} className="arena__canvas" role="img" aria-label={summary} />
      </div>
      <div className="arena__controls" role="group" aria-label="Arena controls">
        {!srMode && layout !== 'twoSwitch' && (
          <button type="button" className="arena__btn" onClick={() => turnStep(-1)} disabled={disabled}>◀ Turn left</button>
        )}
        <button type="button" className="arena__btn" onClick={() => cycle(1)} disabled={disabled}>Next target</button>
        <button type="button" className="arena__btn arena__btn--fire" onClick={fire} disabled={disabled}>Blast</button>
        <button type="button" className="arena__btn" onClick={scan} disabled={disabled}>Scan</button>
        {!srMode && layout !== 'twoSwitch' && (
          <button type="button" className="arena__btn" onClick={() => turnStep(1)} disabled={disabled}>Turn right ▶</button>
        )}
      </div>
      <p className="arena__hint">{layoutHint}: press {keyHint}. Click or Tab into the arena first so it hears your keys.</p>
    </div>
  );
});

export default ArenaStage;
