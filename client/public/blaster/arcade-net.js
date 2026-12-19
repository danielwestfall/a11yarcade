/* A11y-blaster co-op over the A11y Arcade server.
   Provides window.ArcadePeer, a small stand-in for the parts of the PeerJS API the game uses
   (new Peer(id), peer.connect(id), 'open' / 'connection' / 'data' / 'close' / 'error' events),
   relayed through the Arcade's Socket.IO server instead of a public matchmaking service. */
(function () {
  'use strict';
  if (window.ArcadePeer) return;

  function Emitter() { this._h = {}; }
  Emitter.prototype.on = function (ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return this; };
  Emitter.prototype._emit = function (ev, arg) {
    const list = (this._h[ev] || []).slice();
    for (const fn of list) { try { fn(arg); } catch (e) { console.error(e); } }
  };

  function Conn(peer, linkId) {
    Emitter.call(this);
    this.peer = peer;
    this.linkId = linkId;
    this.open = false;
  }
  Conn.prototype = Object.create(Emitter.prototype);
  Conn.prototype.send = function (data) {
    if (!this.open || this.linkId == null) return;
    this.peer.socket.emit('blaster:send', { linkId: this.linkId, data });
  };
  Conn.prototype.close = function () {
    if (this.linkId != null && this.peer.socket.connected) this.peer.socket.emit('blaster:close', { linkId: this.linkId });
    this._closed();
  };
  Conn.prototype._opened = function () {
    if (this.open) return;
    this.open = true;
    // PeerJS fires 'open' asynchronously, after the caller has attached its handlers.
    setTimeout(() => this._emit('open'), 0);
  };
  Conn.prototype._closed = function () {
    if (this._gone) return;
    this._gone = true;
    this.open = false;
    if (this.linkId != null) this.peer.conns.delete(this.linkId);
    setTimeout(() => this._emit('close'), 0);
  };

  function err(type) { const e = new Error(type); e.type = type; return e; }

  function ArcadePeer(id) {
    Emitter.call(this);
    if (typeof window.io !== 'function') throw err('browser-incompatible');
    this.id = id || null;
    this.conns = new Map();
    this.destroyed = false;
    const socket = window.io({ path: '/socket.io', transports: ['websocket', 'polling'], reconnection: false, timeout: 8000 });
    this.socket = socket;

    socket.on('connect', () => {
      if (!this.id) { this._emit('open', socket.id); return; }
      socket.emit('blaster:host', { roomId: this.id }, (res) => {
        if (res && res.ok) this._emit('open', this.id);
        else this._emit('error', err((res && res.error) || 'server-error'));
      });
    });
    socket.on('connect_error', () => this._emit('error', err('network')));
    socket.on('disconnect', () => {
      for (const c of [...this.conns.values()]) c._closed();
      if (!this.destroyed) this._emit('error', err('socket-closed'));
    });
    socket.on('blaster:link', ({ linkId }) => {
      const c = new Conn(this, linkId);
      this.conns.set(linkId, c);
      this._emit('connection', c);
      c._opened();
    });
    socket.on('blaster:data', ({ linkId, data }) => {
      const c = this.conns.get(linkId);
      if (c && c.open) c._emit('data', data);
    });
    socket.on('blaster:closed', ({ linkId }) => {
      const c = this.conns.get(linkId);
      if (c) c._closed();
    });
  }
  ArcadePeer.prototype = Object.create(Emitter.prototype);

  ArcadePeer.prototype.connect = function (roomId) {
    const c = new Conn(this, null);
    this.socket.emit('blaster:join', { roomId }, (res) => {
      if (res && res.ok) {
        c.linkId = res.linkId;
        this.conns.set(res.linkId, c);
        c._opened();
      } else {
        const type = (res && res.error) === 'room-full' ? 'room-full' : 'peer-unavailable';
        this._emit('error', err(type));
      }
    });
    return c;
  };

  ArcadePeer.prototype.destroy = function () {
    if (this.destroyed) return;
    this.destroyed = true;
    try { this.socket.emit('blaster:leave'); } catch { /* ignore */ }
    for (const c of [...this.conns.values()]) c._closed();
    try { this.socket.close(); } catch { /* ignore */ }
  };

  window.ArcadePeer = ArcadePeer;
})();
