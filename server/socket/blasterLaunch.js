// Live Meeting Mode -> A11y-blaster: the host opens one shared blaster city for the whole room.
// The Arcade room stays open in its own tab; players get a link that joins the host's blaster room.
import crypto from 'crypto';
import { io, rooms } from '../rooms.js';
import { safeAck } from '../lib/security.js';

// Same alphabet and length as A11y-blaster's own room codes (no 0/O, 1/I/L)
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LAUNCH_TTL_MS = 3 * 60 * 60 * 1000;

function newBlasterCode() {
  let out = '';
  for (const b of crypto.randomBytes(5)) out += CODE_CHARS[b % CODE_CHARS.length];
  return out;
}

export function currentBlasterLaunch(room) {
  const l = room?.blasterLaunch;
  if (!l || Date.now() - l.at > LAUNCH_TTL_MS) return null;
  return l;
}

// Tell one player socket (late joiner / reconnect) about a launch that is already running
export function sendBlasterLaunchTo(socket, room) {
  const l = currentBlasterLaunch(room);
  if (l) socket.emit('blaster-launched', { code: l.code });
}

export function registerBlasterLaunchHandlers(socket) {
  socket.on('launch-blaster', (_payload, callback) => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id) {
      return safeAck(callback, { success: false, error: 'Only the host can launch A11y-blaster.' });
    }
    if (room.status !== 'LOBBY') {
      return safeAck(callback, { success: false, error: 'Finish or end the current game first.' });
    }
    const existing = currentBlasterLaunch(room);
    const launch = existing || { code: newBlasterCode(), at: Date.now() };
    room.blasterLaunch = launch;
    room.lastActivityAt = Date.now();
    io.to(pin).emit('blaster-launched', { code: launch.code });
    safeAck(callback, { success: true, code: launch.code });
  });

  socket.on('end-blaster', (_payload, callback) => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id) return safeAck(callback, { success: false });
    room.blasterLaunch = null;
    io.to(pin).emit('blaster-ended');
    safeAck(callback, { success: true });
  });
}
