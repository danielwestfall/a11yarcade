// Server room layout for Inside Job (the Saboteur remix), kept apart so it can be unit tested.
import { ringBearings } from './geometry.js';

export const PATCH_COST = 2;
export const AUDIT_COST = 3;
export const STANDUP_COST = 4;

export function shortRackName(name = '') {
  return String(name).split(' (')[0].split(' & ')[0];
}

// Place everything on one ring: the alarm behind you, racks at the diagonals, crewmates in the gaps.
// Each item asks for a slot and takes the nearest free one, so nothing ever overlaps.
export function layoutServerRoom(rackIds, crewIds) {
  const n = rackIds.length + crewIds.length + 1;
  const slots = ringBearings(n);
  const free = new Set(slots.map((_, i) => i));
  const take = (want) => {
    const w = ((Math.round(want) % n) + n) % n;
    for (let d = 0; d < n; d += 1) {
      for (const i of [w + d, w - d]) {
        const k = ((i % n) + n) % n;
        if (free.has(k)) { free.delete(k); return slots[k]; }
      }
    }
    return 0;
  };
  const out = { alarm: take(n / 2), racks: {}, crew: {} };
  rackIds.forEach((id, i) => { out.racks[id] = take(n * ((2 * i + 1) / (2 * rackIds.length))); });
  crewIds.forEach((id) => { out.crew[id] = take([...free][0] ?? 0); });
  return out;
}

// The four racks every server room starts with (the live server sends its own copy with progress)
export const SERVER_RACKS = [
  { id: 'auth', name: 'Authentication & SSO (WCAG 3.3.8)' },
  { id: 'nav', name: 'Keyboard Landmarks & Focus (WCAG 2.4.7)' },
  { id: 'forms', name: 'Form Labels & Error Prevention (WCAG 3.3.2)' },
  { id: 'contrast', name: 'Color Contrast & Semantics (WCAG 1.4.3)' }
];

// "Play Inside Job" is remembered per device, for both Live and Solo Saboteur
const INSIDE_JOB_KEY = 'a11yarcade_inside_job';
export function readInsideJob() {
  try { return localStorage.getItem(INSIDE_JOB_KEY) === '1'; } catch { return false; }
}
export function saveInsideJob(on) {
  try { localStorage.setItem(INSIDE_JOB_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}
