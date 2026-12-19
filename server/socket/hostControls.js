// Host-only controls: game mode, settings, AI cadets, restart, start and stage advance
import { VALID_GAME_MODES } from '../config.js';
import { clearRoomTimers, io, rooms, syncAiCadets } from '../rooms.js';
import { createModeStates, freshPlayerStats, parseRoomSettings, resetModeStates, selectModeContent, selectRoomQuestions } from '../roomFactory.js';
import { safeAck } from '../lib/security.js';
import { sanitizePlayerList } from '../lib/sanitize.js';
import { engineFor } from '../modes/index.js';

export function registerHostControlHandlers(socket) {
socket.on('change-game-mode', (rawPayload, callback) => {
    const { gameMode } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id || room.status !== 'LOBBY') return;
    const nextMode = typeof gameMode === 'string' ? gameMode.toUpperCase() : '';
    if (!VALID_GAME_MODES.has(nextMode)) {
      return safeAck(callback, { success: false, error: 'Invalid game mode.' });
    }
    room.gameMode = nextMode;
    room.settings.gameMode = nextMode;
    room.lastActivityAt = Date.now();
    io.to(pin).emit('game-mode-changed', { gameMode: nextMode });
    console.log(`Host changed room ${pin} game mode to ${nextMode}`);
    safeAck(callback, { success: true, gameMode: nextMode });
  });

  socket.on('update-room-settings', (rawSettings, callback) => {
    const newSettings = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id) {
      return safeAck(callback, { success: false, error: 'Unauthorized or room not found' });
    }

    // Swapping mode/questions under a running match soft-locks it (the new engine can't resume the old state)
    if (room.status !== 'LOBBY') {
      return safeAck(callback, { success: false, error: 'Return to the Lobby to change match settings.' });
    }

    room.lastActivityAt = Date.now();
    const parsed = parseRoomSettings(newSettings, room.settings);
    const { chosenQuestions, effectivePool, poolWarning } = selectRoomQuestions(parsed);
    const bossId = newSettings.bossId !== undefined ? newSettings.bossId : room.settings.bossId;
    const content = selectModeContent({ ...parsed, bossId });
    const nextAddAiBots = newSettings.addAiBots !== undefined ? Boolean(newSettings.addAiBots) : Boolean(room.settings.addAiBots);
    const nextAutoAdvance = newSettings.autoAdvance !== undefined ? Boolean(newSettings.autoAdvance) : Boolean(room.settings.autoAdvance);

    room.gameMode = parsed.gameMode;
    room.questions = chosenQuestions;
    room.timeLeft = parsed.timeLimit;
    room.settings = {
      ...room.settings,
      gameMode: parsed.gameMode,
      certTrack: parsed.certTrack,
      bossId: content.boss?.id || room.settings.bossId || 'boss-monolith-01',
      addAiBots: nextAddAiBots,
      autoAdvance: nextAutoAdvance,
      timeLimit: parsed.timeLimit,
      questionCount: chosenQuestions.length,
      domain: parsed.domain,
      sections: parsed.sections,
      subjects: parsed.subjects,
      ttWorld: parsed.ttWorld,
      poolWarning
    };

    // Lobby only (guarded above), so every mode's state can simply be rebuilt from the new content
    Object.assign(room, createModeStates({
      timeLimit: parsed.timeLimit,
      targetDistance: room.settings.targetDistance,
      effectivePool,
      flawScenarios: content.flawScenarios,
      brawlCards: content.brawlCards,
      boss: content.boss || room.bossRaid.scenario
    }));
    if (newSettings.addAiBots !== undefined) {
      syncAiCadets(room, nextAddAiBots);
    }
    if (newSettings.addAiBots !== undefined || newSettings.certTrack !== undefined || newSettings.track !== undefined) {
      io.to(pin).emit('player-list-update', sanitizePlayerList(room));
    }

    io.to(pin).emit('room-settings-updated', {
      settings: room.settings,
      gameMode: room.gameMode,
      questionCount: chosenQuestions.length
    });

    console.log(`Host updated settings for room ${pin}: Mode=${parsed.gameMode}, Track=${parsed.certTrack}, QCount=${chosenQuestions.length}, Time=${parsed.timeLimit}`);

    safeAck(callback, {
      success: true,
      settings: room.settings,
      questionCount: chosenQuestions.length
    });
  });

socket.on('toggle-ai-bots', (rawPayload, callback) => {
    const { enabled } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id) {
      return safeAck(callback, { success: false, error: 'Unauthorized or room not found' });
    }
    if (room.status !== 'LOBBY') {
      return safeAck(callback, { success: false, error: 'AI Cadets can only be toggled in the Lobby.' });
    }
    const nextEnabled = Boolean(enabled);
    room.settings.addAiBots = nextEnabled;
    syncAiCadets(room, nextEnabled);
    const publicPlayers = sanitizePlayerList(room);
    io.to(pin).emit('player-list-update', publicPlayers);
    io.to(pin).emit('room-settings-updated', {
      settings: room.settings,
      gameMode: room.gameMode,
      questionCount: room.questions.length
    });
    safeAck(callback, { success: true, addAiBots: nextEnabled, players: publicPlayers });
  });

socket.on('return-to-lobby', (callback) => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id) {
      return safeAck(callback, { success: false, error: 'Unauthorized or room not found' });
    }

    clearRoomTimers(room);
    room.lastActivityAt = Date.now();
    for (const p of room.players.values()) {
      Object.assign(p, freshPlayerStats());
    }

    room.status = 'LOBBY';
    room.currentQuestionIndex = -1;
    room.answersThisRound.clear();
    room.disconnectedPlayers.clear();
    room.matchLog = [];
    room.gameVote = null;
    room.timeLeft = room.settings.timeLimit;
    // Fresh per-mode state, keeping the room's chosen questions, scenarios, cards and boss
    resetModeStates(room);

    const publicPlayers = sanitizePlayerList(room);
    io.to(pin).emit('room-returned-to-lobby', {
      settings: room.settings,
      gameMode: room.gameMode,
      players: publicPlayers
    });
    io.to(pin).emit('player-list-update', publicPlayers);

    console.log(`Host returned room ${pin} to LOBBY.`);
    safeAck(callback, { success: true });
  });

  socket.on('start-game', () => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id || room.status !== 'LOBBY') return;
    if (room.gameVote) {
      if (room.gameVote.timer) clearInterval(room.gameVote.timer);
      room.gameVote.active = false;
      room.gameVote = null;
      io.to(pin).emit('game-vote-cancelled', { reason: 'Match started by Host.' });
    }
    room.lastActivityAt = Date.now();
    engineFor(room).start(room);
  });

  socket.on('next-stage', () => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id) return;
    engineFor(room).nextStage?.(room);
  });
}
