// A11y-blaster co-op relay.
// A11y-blaster is host-authoritative: the hosting player's browser runs the shared city and every
// guest talks only to the host. This relay gives each guest a private link to the host through the
// Arcade's own Socket.IO server, so co-op works on networks that block peer-to-peer and needs no
// third-party matchmaking service. The relay never reads game messages; it only forwards them.
import { safeAck } from '../lib/security.js';

const ROOM_ID_RE = /^[a-z0-9-]{4,40}$/;
const MAX_LINKS_PER_ROOM = 12; // the game caps itself at 10 players; a little slack for reconnects
const MAX_ROOMS = 500;
const MSG_RATE_PER_SEC = 400; // a host with 9 guests sends ~200 msgs/s (positions + traffic)
const MSG_BURST = 800;

const roomsById = new Map(); // roomId -> { hostId, links: Set<linkId> }
const links = new Map(); // linkId -> { roomId, hostId, guestId }
const socketsState = new Map(); // socketId -> { socket, hosting: roomId|null, linkIds: Set, tokens, last }
let nextLinkId = 1;

function stateFor(socket) {
  let s = socketsState.get(socket.id);
  if (!s) {
    s = { socket, hosting: null, linkIds: new Set(), tokens: MSG_BURST, last: Date.now() };
    socketsState.set(socket.id, s);
  }
  return s;
}

function allowMessage(s) {
  const now = Date.now();
  s.tokens = Math.min(MSG_BURST, s.tokens + ((now - s.last) / 1000) * MSG_RATE_PER_SEC);
  s.last = now;
  if (s.tokens < 1) return false;
  s.tokens -= 1;
  return true;
}

function closeLink(linkId, notify = true) {
  const L = links.get(linkId);
  if (!L) return;
  links.delete(linkId);
  const room = roomsById.get(L.roomId);
  if (room) room.links.delete(linkId);
  for (const sid of [L.hostId, L.guestId]) {
    const s = socketsState.get(sid);
    if (!s) continue;
    s.linkIds.delete(linkId);
    if (notify) s.socket.emit('blaster:closed', { linkId });
  }
}

function closeRoom(roomId) {
  const room = roomsById.get(roomId);
  if (!room) return;
  for (const linkId of [...room.links]) closeLink(linkId);
  roomsById.delete(roomId);
  const host = socketsState.get(room.hostId);
  if (host && host.hosting === roomId) host.hosting = null;
}

function cleanupSocket(socketId) {
  const s = socketsState.get(socketId);
  if (!s) return;
  if (s.hosting) closeRoom(s.hosting);
  for (const linkId of [...s.linkIds]) closeLink(linkId);
  socketsState.delete(socketId);
}

export function registerBlasterHandlers(socket) {
  socket.on('blaster:host', (payload, callback) => {
    const roomId = typeof payload?.roomId === 'string' ? payload.roomId.toLowerCase() : '';
    if (!ROOM_ID_RE.test(roomId)) return safeAck(callback, { ok: false, error: 'invalid-id' });
    const s = stateFor(socket);
    if (s.hosting) return safeAck(callback, { ok: false, error: 'already-hosting' });
    if (roomsById.has(roomId)) return safeAck(callback, { ok: false, error: 'unavailable-id' });
    if (roomsById.size >= MAX_ROOMS) return safeAck(callback, { ok: false, error: 'server-error' });
    roomsById.set(roomId, { hostId: socket.id, links: new Set() });
    s.hosting = roomId;
    safeAck(callback, { ok: true });
  });

  socket.on('blaster:join', (payload, callback) => {
    const roomId = typeof payload?.roomId === 'string' ? payload.roomId.toLowerCase() : '';
    const room = ROOM_ID_RE.test(roomId) ? roomsById.get(roomId) : null;
    if (!room) return safeAck(callback, { ok: false, error: 'peer-unavailable' });
    if (room.hostId === socket.id) return safeAck(callback, { ok: false, error: 'peer-unavailable' });
    if (room.links.size >= MAX_LINKS_PER_ROOM) return safeAck(callback, { ok: false, error: 'room-full' });
    const host = socketsState.get(room.hostId);
    if (!host) return safeAck(callback, { ok: false, error: 'peer-unavailable' });
    const s = stateFor(socket);
    if (s.linkIds.size >= 2) return safeAck(callback, { ok: false, error: 'too-many-links' });
    const linkId = nextLinkId++;
    links.set(linkId, { roomId, hostId: room.hostId, guestId: socket.id });
    room.links.add(linkId);
    s.linkIds.add(linkId);
    host.linkIds.add(linkId);
    host.socket.emit('blaster:link', { linkId });
    safeAck(callback, { ok: true, linkId });
  });

  socket.on('blaster:send', (payload) => {
    const linkId = payload?.linkId;
    const L = Number.isInteger(linkId) ? links.get(linkId) : null;
    if (!L) return;
    let to;
    if (L.hostId === socket.id) to = L.guestId;
    else if (L.guestId === socket.id) to = L.hostId;
    else return;
    const s = socketsState.get(socket.id);
    if (!s || !allowMessage(s)) return;
    const target = socketsState.get(to);
    if (target) target.socket.emit('blaster:data', { linkId, data: payload.data });
  });

  socket.on('blaster:close', (payload) => {
    const linkId = payload?.linkId;
    const L = Number.isInteger(linkId) ? links.get(linkId) : null;
    if (L && (L.hostId === socket.id || L.guestId === socket.id)) closeLink(linkId);
  });

  socket.on('blaster:leave', () => cleanupSocket(socket.id));
  socket.on('disconnect', () => cleanupSocket(socket.id));
}

// Exposed for tests and health checks
export function blasterRelayStats() {
  return { rooms: roomsById.size, links: links.size, sockets: socketsState.size };
}
