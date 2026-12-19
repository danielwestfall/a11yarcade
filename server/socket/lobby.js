// Room sessions: create, reclaim, join, stop hosting and disconnect handling
import crypto from 'crypto';
import { sendBlasterLaunchTo } from './blasterLaunch.js';
import { HOST_RECONNECT_GRACE_MS, MAX_ROOMS } from '../config.js';
import { checkAuthRateLimit, checkPinGuessBudget, getClientIp, safeAck } from '../lib/security.js';
import { clearRoomTimers, generatePin, humanPlayers, io, remapSocketKeyedState, rooms, syncAiCadets } from '../rooms.js';
import { createModeStates, createPlayerState, parseRoomSettings, selectModeContent, selectRoomQuestions } from '../roomFactory.js';
import { gameStorage } from '../storage.js';
import { sanitizeAvatar, sanitizePlayerList, sanitizePlayerPublic } from '../lib/sanitize.js';
import { sanitizeHeldCerts } from '../lib/bounty.js';
import { engineFor } from '../modes/index.js';
import { onVoterLeft } from './gameVote.js';

/** Cleanly detach a socket from any previous room before it creates or joins another. */
function detachSocketFromPreviousRoom(sock) {
  const prevPin = sock.data.roomPin;
  if (!prevPin) return;
  const prevRoom = rooms.get(prevPin);
  if (prevRoom) {
    if (sock.data.isHost && prevRoom.hostSocketId === sock.id) {
      clearRoomTimers(prevRoom);
      io.to(prevPin).emit('host-disconnected');
      rooms.delete(prevPin);
    } else if (prevRoom.players.has(sock.id)) {
      const pitT = prevRoom.grandPrix?.pitTimers?.get(sock.id);
      if (pitT) {
        clearInterval(pitT);
        prevRoom.grandPrix.pitTimers.delete(sock.id);
      }
      prevRoom.players.delete(sock.id);
      prevRoom.answersThisRound.delete(sock.id);
      io.to(prevPin).emit('player-list-update', sanitizePlayerList(prevRoom));
      onVoterLeft(prevRoom, sock.id);
    }
  }
  sock.leave(prevPin);
  sock.data.roomPin = null;
  sock.data.isHost = false;
  sock.data.isPlayer = false;
}

/** Registered host nicknames need their PIN (same guess budget as join/auth). Returns an error string or null. */
function verifyRegisteredHost(socket, hostNick, settings) {
  const rawHostPin = settings.hostPin ?? settings.userPin;
  const hostPin = typeof rawHostPin === 'string' || typeof rawHostPin === 'number' ? String(rawHostPin).trim() : '';
  if (!gameStorage.isUserRegistered(hostNick)) return null;
  if (!hostPin) {
    return `Nickname '${hostNick}' is registered. Provide your 4-digit PIN or choose another host nickname.`;
  }
  const hostIpKey = `pin-ip:${getClientIp(socket)}`;
  if (!checkAuthRateLimit(hostIpKey, 60, 5 * 60 * 1000) || !checkPinGuessBudget(hostNick)) {
    return 'Too many passcode attempts. Please wait a few minutes.';
  }
  const authResult = gameStorage.registerOrVerifyUser({ nickname: hostNick, pin: hostPin, avatar: settings.hostAvatar || '👑' });
  return authResult.success ? null : authResult.error;
}

export function registerLobbyHandlers(socket) {
  socket.on('create-room', (rawSettings, callback) => {
    const settings = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
    detachSocketFromPreviousRoom(socket);

    if (rooms.size >= MAX_ROOMS) {
      return safeAck(callback, { success: false, error: 'Server room capacity reached. Please try again shortly.' });
    }

    let pin;
    try {
      pin = generatePin();
    } catch {
      return safeAck(callback, { success: false, error: 'Unable to generate a room PIN right now.' });
    }

    const parsed = parseRoomSettings(settings);
    const { chosenQuestions, effectivePool, poolWarning } = selectRoomQuestions(parsed);
    const { flawScenarios, brawlCards, boss } = selectModeContent({ ...parsed, bossId: settings.bossId });

    const hostParticipates = Boolean(settings.hostParticipates);
    let hostNick = (typeof settings.hostNickname === 'string' ? settings.hostNickname : 'Host (Player)').trim().slice(0, 18);
    if (hostParticipates) {
      if (!gameStorage.isSafeNickname(hostNick)) {
        hostNick = 'Host (Player)';
      }
      const authError = verifyRegisteredHost(socket, hostNick, settings);
      if (authError) return safeAck(callback, { success: false, error: authError });
    }

    const hostToken = crypto.randomBytes(16).toString('hex');
    const addAiBots = Boolean(settings.addAiBots);
    const autoAdvance = settings.autoAdvance !== undefined ? Boolean(settings.autoAdvance) : hostParticipates;
    const hostHeldCerts = sanitizeHeldCerts(settings.hostHeldCerts || settings.heldCerts);
    const targetDistance = Math.min(500, Math.max(50, parseInt(settings.targetDistance, 10) || 100));
    const room = {
      pin,
      hostSocketId: socket.id,
      hostToken,
      hostGraceTimer: null,
      autoAdvanceTimer: null,
      gameVote: null,
      botTimers: [],
      matchLog: [],
      lastActivityAt: Date.now(),
      gameMode: parsed.gameMode,
      settings: {
        gameMode: parsed.gameMode,
        certTrack: parsed.certTrack,
        bossId: boss?.id || 'boss-monolith-01',
        addAiBots,
        timeLimit: parsed.timeLimit,
        questionCount: chosenQuestions.length,
        domain: parsed.domain,
        sections: parsed.sections,
        subjects: parsed.subjects,
        poolWarning,
        blunderPenalty: settings.blunderPenalty !== false, // for Hot Potato
        ttWorld: parsed.ttWorld,
        targetDistance,
        hostParticipates,
        autoAdvance
      },
      status: 'LOBBY',
      players: new Map(),
      disconnectedPlayers: new Map(),
      questions: chosenQuestions,
      currentQuestionIndex: -1,
      timer: null,
      timeLeft: parsed.timeLimit,
      answersThisRound: new Map(),
      ...createModeStates({ timeLimit: parsed.timeLimit, targetDistance, effectivePool, flawScenarios, brawlCards, boss })
    };

    if (addAiBots) {
      syncAiCadets(room, true);
    }

    if (hostParticipates) {
      room.players.set(socket.id, createPlayerState({
        id: socket.id,
        nickname: hostNick,
        avatar: sanitizeAvatar(settings.hostAvatar, '👑'),
        heldCerts: hostHeldCerts
      }));
      socket.data.isPlayer = true;
    }

    rooms.set(pin, room);
    socket.join(pin);
    socket.data.isHost = true;
    socket.data.roomPin = pin;

    console.log(`Room created: ${pin} (Mode: ${parsed.gameMode}, Track: ${parsed.certTrack}, HostPlaying: ${hostParticipates}) by host ${socket.id}`);

    const publicPlayers = sanitizePlayerList(room);
    if (hostParticipates) {
      io.to(pin).emit('player-list-update', publicPlayers);
    }

    safeAck(callback, {
      success: true,
      pin,
      hostToken,
      gameMode: parsed.gameMode,
      questionCount: chosenQuestions.length,
      settings: room.settings,
      players: publicPlayers
    });
  });

socket.on('reclaim-host', (rawPayload, callback) => {
    const { pin, hostToken } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const cleanPin = String(pin || '').trim().toUpperCase();
    const room = rooms.get(cleanPin);
    if (!room || !hostToken || typeof hostToken !== 'string') {
      return safeAck(callback, { success: false, error: 'Room not found or invalid host token.' });
    }
    const expectedBuf = Buffer.from(room.hostToken || '', 'utf8');
    const providedBuf = Buffer.from(hostToken, 'utf8');
    if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
      return safeAck(callback, { success: false, error: 'Host authentication failed.' });
    }

    if (room.hostGraceTimer) {
      clearTimeout(room.hostGraceTimer);
      room.hostGraceTimer = null;
    }
    const prevHostId = room.hostSocketId;
    if (room.settings?.hostParticipates && prevHostId && prevHostId !== socket.id && room.players.has(prevHostId)) {
      const hostPlayer = room.players.get(prevHostId);
      room.players.delete(prevHostId);
      hostPlayer.id = socket.id;
      room.players.set(socket.id, hostPlayer);
      remapSocketKeyedState(room, prevHostId, socket.id);
      socket.data.isPlayer = true;
    }
    room.hostSocketId = socket.id;
    room.lastActivityAt = Date.now();
    socket.join(cleanPin);
    socket.data.isHost = true;
    socket.data.roomPin = cleanPin;

    io.to(cleanPin).emit('host-reconnected', { pin: cleanPin });
    if (room.settings?.hostParticipates) {
      io.to(cleanPin).emit('player-list-update', sanitizePlayerList(room));
    }
    console.log(`Host reclaimed room ${cleanPin} within grace window (${socket.id})`);
    safeAck(callback, {
      success: true,
      pin: cleanPin,
      gameMode: room.gameMode,
      status: room.status,
      settings: room.settings,
      players: sanitizePlayerList(room)
    });

    if (room.status !== 'LOBBY') {
      engineFor(room).onPlayerRejoined?.(room, socket, room.players.get(socket.id) || null);
    }
  });

socket.on('join-room', (rawPayload, callback) => {
    const { pin, nickname, avatar, userPin } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const cleanPin = String(pin || '').trim().toUpperCase();
    const room = rooms.get(cleanPin);

    if (!room) {
      return safeAck(callback, { success: false, error: 'Room not found. Check the PIN code!' });
    }

    room.lastActivityAt = Date.now();
    if (nickname !== undefined && typeof nickname !== 'string') {
      return safeAck(callback, { success: false, error: 'Please choose a valid nickname.' });
    }
    const cleanNick = (typeof nickname === 'string' && nickname.trim() ? nickname : 'Anonymous Player').trim().slice(0, 18);
    if (!gameStorage.isSafeNickname(cleanNick)) {
      return safeAck(callback, { success: false, error: 'Please choose a valid nickname.' });
    }
    const safeAvatar = sanitizeAvatar(avatar, '🐱');

    // Seat-ownership proof for reconnects: the per-session rejoinToken issued at first join
    const reconnectedEntry = room.disconnectedPlayers?.get(cleanNick.toLowerCase());
    const providedToken = typeof rawPayload?.rejoinToken === 'string' ? rawPayload.rejoinToken : '';
    const expectedToken = reconnectedEntry?.player?.rejoinToken || '';
    const tokenOk = Boolean(providedToken && expectedToken && providedToken.length === expectedToken.length &&
      crypto.timingSafeEqual(Buffer.from(providedToken), Buffer.from(expectedToken)));

    // If nickname is registered in DB, require valid userPin (a valid rejoinToken already proves ownership)
    const isRegistered = gameStorage.isUserRegistered(cleanNick);
    if (isRegistered && !userPin && !tokenOk) {
      return safeAck(callback, { success: false, error: `Nickname '${cleanNick}' is registered. 4-digit PIN required.` });
    }
    // A disconnected guest's seat can't be claimed (or its nickname registered) without the seat's token
    if (reconnectedEntry && !tokenOk && !isRegistered) {
      return safeAck(callback, { success: false, error: 'That nickname belongs to a player who is reconnecting. Pick another nickname.' });
    }

    // Check Passcode verification if userPin provided (unified IP + nickname rate-limit budget)
    if (userPin && !tokenOk) {
      const rateKey = `pin-ip:${getClientIp(socket)}`;
      if (!checkAuthRateLimit(rateKey, 60, 5 * 60 * 1000) || !checkPinGuessBudget(cleanNick)) {
        return safeAck(callback, { success: false, error: 'Too many passcode attempts. Please wait a few minutes.' });
      }
      const authResult = gameStorage.registerOrVerifyUser({ nickname: cleanNick, pin: userPin, avatar: safeAvatar });
      if (!authResult.success) {
        return safeAck(callback, { success: false, error: authResult.error });
      }
    }

    // Reconnect: valid seat token, or a verified PIN for a nickname registered BEFORE this join
    const isReconnecting = Boolean(reconnectedEntry && (tokenOk || (isRegistered && userPin)));

    if (room.status !== 'LOBBY' && !isReconnecting) {
      return safeAck(callback, { success: false, error: 'Game is already in progress!' });
    }

    if (socket.data.roomPin && socket.data.roomPin !== cleanPin) {
      detachSocketFromPreviousRoom(socket);
    }

    if (isReconnecting) {
      const restoredPlayer = reconnectedEntry.player;
      const oldSocketId = restoredPlayer.id;
      restoredPlayer.id = socket.id;
      remapSocketKeyedState(room, oldSocketId, socket.id);
      if (restoredPlayer.inPit && !room.grandPrix?.pitTimers?.has(socket.id)) {
        restoredPlayer.inPit = false; // pit interval died with the old socket; don't soft-lock
        restoredPlayer.pitTimeLeft = 0;
      }
      if (avatar) restoredPlayer.avatar = safeAvatar;

      room.players.set(socket.id, restoredPlayer);
      room.disconnectedPlayers.delete(cleanNick.toLowerCase());

      socket.join(cleanPin);
      socket.data.isPlayer = true;
      socket.data.roomPin = cleanPin;

      console.log(`Player ${cleanNick} reconnected to room ${cleanPin} (Mode: ${room.gameMode})`);

      const publicPlayers = sanitizePlayerList(room);
      io.to(cleanPin).emit('player-list-update', publicPlayers);

      safeAck(callback, {
        success: true,
        pin: cleanPin,
        reconnected: true,
        gameMode: room.gameMode,
        status: room.status,
        player: sanitizePlayerPublic(restoredPlayer, room.settings?.certTrack, room.hostSocketId),
        rejoinToken: restoredPlayer.rejoinToken,
        players: publicPlayers
      });

      // Each mode re-sends whatever private/in-flight state a rejoining player needs
      engineFor(room).onPlayerRejoined?.(room, socket, restoredPlayer);
      sendBlasterLaunchTo(socket, room);
      return;
    }

    let finalNick = cleanNick;
    let count = 2;
    const existingNicks = Array.from(room.players.values()).map(p => p.nickname.toLowerCase());
    while (existingNicks.includes(finalNick.toLowerCase())) {
      finalNick = `${cleanNick} (${count++})`;
    }

    const player = createPlayerState({
      id: socket.id,
      nickname: finalNick,
      avatar: safeAvatar,
      heldCerts: sanitizeHeldCerts(rawPayload?.heldCerts),
      rejoinToken: crypto.randomBytes(16).toString('hex')
    });

    room.players.set(socket.id, player);
    socket.join(cleanPin);
    socket.data.isPlayer = true;
    socket.data.roomPin = cleanPin;

    console.log(`Player ${finalNick} joined room ${cleanPin} (${room.gameMode})`);

    safeAck(callback, {
      success: true,
      player: sanitizePlayerPublic(player, room.settings?.certTrack),
      rejoinToken: player.rejoinToken,
      gameMode: room.gameMode,
      roomSettings: room.settings
    });

    // Broadcast sanitized public player list
    io.to(cleanPin).emit('player-list-update', sanitizePlayerList(room));
    sendBlasterLaunchTo(socket, room);
  });

socket.on('stop-hosting', (callback) => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id) {
      return safeAck(callback, { success: false, error: 'Unauthorized or room not found' });
    }

    clearRoomTimers(room);
    io.to(pin).emit('host-disconnected');
    rooms.delete(pin);
    socket.leave(pin);
    socket.data.isHost = false;
    socket.data.isPlayer = false;
    socket.data.roomPin = null;

    console.log(`Host explicitly stopped hosting room ${pin}. Room deleted.`);
    safeAck(callback, { success: true });
  });

socket.on('disconnect', () => {
    const pin = socket.data.roomPin;
    if (!pin) return;
    const room = rooms.get(pin);
    if (!room) return;

    if (socket.data.isHost) {
      // Only start grace period if this socket is still the active host
      if (room.hostSocketId !== socket.id) return;
      const remainingHumans = humanPlayers(room).filter(p => p.id !== socket.id).length;
      console.log(`Host disconnected from room ${pin} (${remainingHumans} active human players)`);
      if (remainingHumans === 0) {
        clearRoomTimers(room);
        rooms.delete(pin);
      } else {
        io.to(pin).emit('host-reconnecting', { graceSeconds: Math.round(HOST_RECONNECT_GRACE_MS / 1000) });
        if (room.hostGraceTimer) clearTimeout(room.hostGraceTimer);
        room.hostGraceTimer = setTimeout(() => {
          const stillRoom = rooms.get(pin);
          if (!stillRoom || stillRoom.hostSocketId !== socket.id) return;
          console.log(`Host grace window expired for room ${pin}. Closing room.`);
          io.to(pin).emit('host-disconnected');
          clearRoomTimers(stillRoom);
          rooms.delete(pin);
        }, HOST_RECONNECT_GRACE_MS);
      }
    } else if (socket.data.isPlayer) {
      console.log(`Player ${socket.id} left room ${pin}`);
      const player = room.players.get(socket.id);
      const pitT = room.grandPrix?.pitTimers?.get(socket.id);
      if (pitT) {
        clearInterval(pitT);
        room.grandPrix.pitTimers.delete(socket.id);
      }
      if (player) {
        // Preserve session for reconnection if game is in progress
        if (room.status !== 'LOBBY') {
          if (!room.disconnectedPlayers) room.disconnectedPlayers = new Map();
          room.disconnectedPlayers.set(player.nickname.toLowerCase(), {
            player,
            disconnectTime: Date.now()
          });
        }
      }

      room.players.delete(socket.id);
      room.answersThisRound.delete(socket.id);
      io.to(pin).emit('player-list-update', sanitizePlayerList(room));

      onVoterLeft(room, socket.id);
      engineFor(room).onPlayerLeft?.(room, socket.id);
    }
  });
}
