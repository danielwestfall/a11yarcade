// Anonymous Multi-Round Runoff Group Voting for Live Lobbies
// Strictly anonymous: server NEVER emits voter identities — only aggregate tallies & progress counts.
import { VALID_GAME_MODES } from '../config.js';
import { humanPlayers, io, rooms } from '../rooms.js';
import { safeAck } from '../lib/security.js';

const ALL_BALLOT_MODES = Array.from(VALID_GAME_MODES);

function getEligibleVoterIds(room) {
  const ids = new Set(humanPlayers(room).map((p) => p.id));
  // If Host is not participating as a player, still allow Host to vote if room has <= 1 human players or always allow host?
  // Better: every human player in room.players + Host (if host isn't already in room.players) gets 1 anonymous vote!
  if (room.hostSocketId) ids.add(room.hostSocketId);
  return ids;
}

function broadcastVoteState(room) {
  const gv = room.gameVote;
  if (!gv) return;
  const eligible = getEligibleVoterIds(room);
  io.to(room.pin).emit('game-vote-state', {
    active: gv.active,
    round: gv.round,
    candidates: gv.candidates,
    timeLeft: gv.timeLeft,
    totalVoted: gv.votes.size,
    totalEligible: eligible.size,
    previousTally: gv.previousTally || null
  });
}

function finalizeVoteRound(room) {
  const gv = room.gameVote;
  if (!gv || !gv.active) return;
  if (gv.timer) {
    clearInterval(gv.timer);
    gv.timer = null;
  }
  if (room.status !== 'LOBBY') {
    gv.active = false;
    room.gameVote = null;
    return;
  }

  // Build aggregate counts (strictly anonymous — zero voter IDs in payload)
  const counts = {};
  for (const mode of gv.candidates) counts[mode] = 0;
  let totalCast = 0;
  for (const chosenMode of gv.votes.values()) {
    if (Object.hasOwn(counts, chosenMode)) {
      counts[chosenMode] += 1;
      totalCast += 1;
    }
  }

  const tally = gv.candidates
    .map((mode) => ({
      mode,
      votes: counts[mode] || 0,
      pct: totalCast > 0 ? Math.round(((counts[mode] || 0) / totalCast) * 100) : 0
    }))
    .sort((a, b) => b.votes - a.votes);

  // Edge case: 0 votes cast -> close vote cleanly without changing mode
  if (totalCast === 0) {
    gv.active = false;
    room.gameVote = null;
    io.to(room.pin).emit('game-vote-cancelled', { reason: 'No votes were cast before the timer expired.' });
    return;
  }

  const topVotes = tally[0].votes;
  const tiedAtTop = tally.filter((t) => t.votes === topVotes);
  const hasStrictMajority = tiedAtTop.length === 1 && topVotes > totalCast / 2;
  const loneLeaderInFinal = tiedAtTop.length === 1 && gv.candidates.length <= 2;

  if (hasStrictMajority || loneLeaderInFinal) {
    const winner = tally[0].mode;
    gv.active = false;
    room.gameVote = null;
    room.gameMode = winner;
    room.settings.gameMode = winner;
    io.to(room.pin).emit('game-mode-changed', { gameMode: winner });
    io.to(room.pin).emit('game-vote-winner', {
      winner,
      round: gv.round,
      tally,
      tiebreaker: false
    });
    return;
  }

  // Round 3 dead-heat tie -> transparent sudden-death tiebreaker among tied leaders so lobby never deadlocks
  if (gv.round >= 3) {
    const picked = tiedAtTop[Math.floor(Math.random() * tiedAtTop.length)].mode;
    gv.active = false;
    room.gameVote = null;
    room.gameMode = picked;
    room.settings.gameMode = picked;
    io.to(room.pin).emit('game-mode-changed', { gameMode: picked });
    io.to(room.pin).emit('game-vote-winner', {
      winner: picked,
      round: gv.round,
      tally,
      tiebreaker: true
    });
    return;
  }

  // Multi-Round Runoff Narrowing:
  // If 2+ games tied for 1st, advance all tied leaders (up to 3); otherwise advance top 2 contenders!
  let nextCandidates;
  if (tiedAtTop.length >= 2) {
    nextCandidates = tiedAtTop.slice(0, 3).map((t) => t.mode);
  } else {
    // 1st place didn't get >50%; narrow to top 2 (or top 3 if 2nd place is tied)
    const secondVotes = tally[1]?.votes ?? 0;
    const secondTied = tally.filter((t, idx) => idx > 0 && t.votes === secondVotes && secondVotes > 0);
    nextCandidates = [tally[0].mode, ...secondTied.slice(0, 2).map((t) => t.mode)];
  }

  gv.round += 1;
  gv.candidates = nextCandidates;
  gv.votes = new Map();
  gv.timeLeft = 20;
  gv.previousTally = tally;

  io.to(room.pin).emit('game-vote-runoff', {
    round: gv.round,
    candidates: nextCandidates,
    previousTally: tally,
    timeLeft: gv.timeLeft
  });
  broadcastVoteState(room);

  gv.timer = setInterval(() => {
    if (!rooms.has(room.pin) || !room.gameVote?.active) {
      clearInterval(gv.timer);
      return;
    }
    gv.timeLeft -= 1;
    io.to(room.pin).emit('game-vote-tick', { timeLeft: gv.timeLeft, round: gv.round });
    if (gv.timeLeft <= 0) {
      finalizeVoteRound(room);
    }
  }, 1000);
}

export function onVoterLeft(room, socketId) {
  const gv = room?.gameVote;
  if (!gv || !gv.active || room.status !== 'LOBBY') return;
  gv.votes.delete(socketId);
  const eligible = getEligibleVoterIds(room);
  if (eligible.size === 0) {
    if (gv.timer) clearInterval(gv.timer);
    gv.timer = null;
    gv.active = false;
    room.gameVote = null;
    return;
  }
  broadcastVoteState(room);
  if (gv.votes.size >= eligible.size) {
    finalizeVoteRound(room);
  }
}

export function registerGameVoteHandlers(socket) {
  socket.on('start-game-vote', (rawPayload, callback) => {
    const payload = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.status !== 'LOBBY') {
      return safeAck(callback, { success: false, error: 'Game voting is only available in the Lobby.' });
    }
    const isHost = room.hostSocketId === socket.id;
    const canStart = isHost || (room.settings?.hostParticipates && room.players.has(socket.id));
    if (!canStart) {
      return safeAck(callback, { success: false, error: 'Only the Host (or any player in Play-Along mode) can start a group vote.' });
    }
    if (room.gameVote?.active) {
      return safeAck(callback, { success: false, error: 'An anonymous vote is already in progress.' });
    }

    const uniqueRequested = Array.isArray(payload.candidates)
      ? [...new Set(payload.candidates.map((m) => String(m || '').toUpperCase()).filter((m) => VALID_GAME_MODES.has(m)))]
      : [];
    const candidates = uniqueRequested.length >= 2 ? uniqueRequested : ALL_BALLOT_MODES;
    const duration = Math.min(60, Math.max(10, parseInt(payload.durationSec, 10) || 25));

    room.gameVote = {
      active: true,
      round: 1,
      candidates,
      votes: new Map(),
      timeLeft: duration,
      previousTally: null,
      timer: null
    };

    broadcastVoteState(room);
    room.gameVote.timer = setInterval(() => {
      if (!rooms.has(room.pin) || !room.gameVote?.active) {
        clearInterval(room.gameVote?.timer);
        return;
      }
      room.gameVote.timeLeft -= 1;
      io.to(room.pin).emit('game-vote-tick', { timeLeft: room.gameVote.timeLeft, round: room.gameVote.round });
      if (room.gameVote.timeLeft <= 0) {
        finalizeVoteRound(room);
      }
    }, 1000);

    safeAck(callback, { success: true, round: 1, candidates });
  });

  socket.on('cast-game-vote', (rawPayload, callback) => {
    const { gameMode } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.status !== 'LOBBY' || !room.gameVote?.active) {
      return safeAck(callback, { success: false, error: 'No active vote right now.' });
    }
    const eligible = getEligibleVoterIds(room);
    if (!eligible.has(socket.id)) {
      return safeAck(callback, { success: false, error: 'Only active human room participants can vote.' });
    }
    const choice = String(gameMode || '').toUpperCase();
    if (!room.gameVote.candidates.includes(choice)) {
      return safeAck(callback, { success: false, error: 'That game is not on the current ballot.' });
    }

    room.gameVote.votes.set(socket.id, choice);
    safeAck(callback, { success: true, gameMode: choice });

    broadcastVoteState(room);

    // Auto-close round as soon as every eligible human has voted!
    if (room.gameVote.votes.size >= eligible.size && eligible.size > 0) {
      finalizeVoteRound(room);
    }
  });

  socket.on('close-game-vote', (callback) => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.status !== 'LOBBY' || !room.gameVote?.active) {
      return safeAck(callback, { success: false, error: 'No active vote to close.' });
    }
    if (room.hostSocketId !== socket.id) {
      return safeAck(callback, { success: false, error: 'Only the Host can close the vote early.' });
    }
    finalizeVoteRound(room);
    safeAck(callback, { success: true });
  });
}
