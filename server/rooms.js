// In-memory room registry, timers, AI cadets and match insights
import { AI_CADET_PROFILES, ROOM_IDLE_TTL_MS } from './config.js';
import { gameStorage } from './storage.js';
import { createPlayerState } from './roomFactory.js';


// Socket.IO server, bound once at startup. ESM live binding: importers always see the bound instance.
export let io = null;
export function bindIo(server) {
  io = server;
}

// Game Rooms State Management
export const rooms = new Map();

export function generatePin() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 200; attempt++) {
    let pin = '';
    for (let i = 0; i < 4; i++) {
      pin += letters.charAt(Math.floor(Math.random() * letters.length));
    }
    if (!rooms.has(pin)) return pin;
  }
  throw new Error('Unable to allocate unique room PIN');
}

// Periodically evict stale rooms to prevent unbounded memory growth
export const roomSweeperInterval = setInterval(() => {
  const now = Date.now();
  for (const [pin, room] of rooms.entries()) {
    if (now - (room.lastActivityAt || now) > ROOM_IDLE_TTL_MS) {
      clearRoomTimers(room);
      io.to(pin).emit('host-disconnected');
      rooms.delete(pin);
      console.log(`Evicted idle room ${pin} after TTL expiration.`);
    }
  }
}, 15 * 60 * 1000);

roomSweeperInterval.unref();

export function clearRoomTimers(room) {
  if (!room) return;
  if (room.hostGraceTimer) {
    clearTimeout(room.hostGraceTimer);
    room.hostGraceTimer = null;
  }
  if (room.timer) {
    clearInterval(room.timer);
    room.timer = null;
  }
  if (room.streetSprint?.phaseTimer) {
    clearTimeout(room.streetSprint.phaseTimer);
    room.streetSprint.phaseTimer = null;
  }
  if (room.tangleTown?.resultTimer) {
    clearTimeout(room.tangleTown.resultTimer);
    room.tangleTown.resultTimer = null;
  }
  if (room.saboteur?.standupTimer) {
    clearInterval(room.saboteur.standupTimer);
    room.saboteur.standupTimer = null;
  }
  if (room.saboteur?.standupResumeTimeout) {
    clearTimeout(room.saboteur.standupResumeTimeout);
    room.saboteur.standupResumeTimeout = null;
  }
  if (room.boundaryBrawl?.activeChallenge?.timer) {
    clearInterval(room.boundaryBrawl.activeChallenge.timer);
    room.boundaryBrawl.activeChallenge.timer = null;
  }
  if (room.grandPrix?.pitTimers) {
    for (const timer of room.grandPrix.pitTimers.values()) {
      clearInterval(timer);
    }
    room.grandPrix.pitTimers.clear();
  }
  if (room.raidRush?.timer) {
    clearInterval(room.raidRush.timer);
    room.raidRush.timer = null;
  }
  if (room.gameVote?.timer) {
    clearInterval(room.gameVote.timer);
    room.gameVote.timer = null;
  }
  if (room.autoAdvanceTimer) {
    clearTimeout(room.autoAdvanceTimer);
    room.autoAdvanceTimer = null;
  }
  if (Array.isArray(room.botTimers)) {
    for (const t of room.botTimers) clearTimeout(t);
    room.botTimers = [];
  }
}

export function scheduleAutoAdvance(room, delaySeconds, fn) {
  if (!room || !room.settings?.autoAdvance) return null;
  if (room.autoAdvanceTimer) {
    clearTimeout(room.autoAdvanceTimer);
    room.autoAdvanceTimer = null;
  }
  const secs = Math.max(1, Math.round(Number(delaySeconds) || 5));
  io.to(room.pin).emit('auto-advance-countdown', { seconds: secs });
  const t = setTimeout(() => {
    if (room.autoAdvanceTimer === t) room.autoAdvanceTimer = null;
    if (!rooms.has(room.pin)) return;
    fn();
  }, secs * 1000);
  room.autoAdvanceTimer = t;
  return t;
}

export function scheduleBotTimer(room, fn, delayMs) {
  if (!room) return null;
  if (!Array.isArray(room.botTimers)) room.botTimers = [];
  const t = setTimeout(() => {
    room.botTimers = room.botTimers.filter(id => id !== t);
    if (!rooms.has(room.pin)) return;
    fn();
  }, delayMs);
  room.botTimers.push(t);
  return t;
}

export function syncAiCadets(room, enabled) {
  if (!room) return;
  for (const bot of AI_CADET_PROFILES) {
    if (enabled && !room.players.has(bot.id)) {
      room.players.set(bot.id, createPlayerState({
        id: bot.id,
        nickname: bot.nickname,
        avatar: bot.avatar,
        isBot: true,
        botAccuracy: bot.accuracy
      }));
    } else if (!enabled) {
      room.players.delete(bot.id);
    }
  }
}

/** Human (non-AI) participants. AI cadets only exist in some modes and never block completion. */
export function humanPlayers(room) {
  return Array.from(room.players.values()).filter((p) => !p.isBot);
}

/** True when every human racer has finished (AI cadets don't race in Grand Prix). */
export function allHumansFinished(room) {
  const humans = humanPlayers(room);
  return humans.length > 0 && humans.every((p) => p.finished);
}

/**
 * AI cadet answer: the correct option with probability `accuracy`, otherwise a random wrong one.
 * `isRight` decides which options count as correct (choices, flaw sentences, ...).
 */
export function pickBotChoice(options, accuracy = 0.7, isRight = (o) => o.isCorrect) {
  const right = options.find(isRight);
  const wrong = options.filter((o) => !isRight(o));
  if (Math.random() < accuracy && right) return right;
  return wrong[Math.floor(Math.random() * wrong.length)] || right || null;
}

/** Persist a finished match for human players only (AI cadets never reach the leaderboard). */
export function recordHumanGame(room, ranked, questionsCount) {
  const humans = ranked.filter((p) => !p.isBot && !room.players.get(p.id)?.isBot);
  if (humans.length === 0) return;
  gameStorage.recordGame({ roomPin: room.pin, gameMode: room.gameMode, players: humans, questionsCount });
}

const MAX_MATCH_LOG = 200;

export function recordMatchRoundInsight(room, entry) {
  if (!room) return;
  if (!Array.isArray(room.matchLog)) room.matchLog = [];
  room.matchLog.push(entry);
  if (room.matchLog.length > MAX_MATCH_LOG) room.matchLog = room.matchLog.slice(-MAX_MATCH_LOG);
}

export function buildMatchInsights(room) {
  const rounds = Array.isArray(room?.matchLog) ? room.matchLog : [];
  const byDomain = {};
  let totalAnswers = 0;
  let totalCorrect = 0;
  for (const r of rounds) {
    const domKey = r.domainName || `Domain ${r.domain || 1}`;
    if (!byDomain[domKey]) {
      byDomain[domKey] = { domainName: domKey, correct: 0, total: 0 };
    }
    byDomain[domKey].correct += r.correctCount || 0;
    byDomain[domKey].total += r.totalCount || 0;
    totalCorrect += r.correctCount || 0;
    totalAnswers += r.totalCount || 0;
  }
  const domainBreakdown = Object.values(byDomain).map(d => ({
    ...d,
    accuracyPct: d.total > 0 ? Math.round((d.correct / d.total) * 100) : 0
  }));
  const topMissed = rounds
    .filter(r => (r.totalCount || 0) > 0 && (r.correctCount || 0) < (r.totalCount || 0))
    .map(r => ({
      question: r.question,
      domainName: r.domainName,
      topic: r.topic || '',
      cpaccRef: r.cpaccRef || '',
      accuracyPct: Math.round(((r.correctCount || 0) / r.totalCount) * 100),
      correctCount: r.correctCount || 0,
      totalCount: r.totalCount || 0
    }))
    .sort((a, b) => a.accuracyPct - b.accuracyPct)
    .slice(0, 6);

  return {
    roomPin: room?.pin || '',
    gameMode: room?.gameMode || 'CLASSIC',
    certTrack: room?.settings?.certTrack || 'all',
    totalRounds: rounds.length,
    overallAccuracyPct: totalAnswers > 0 ? Math.round((totalCorrect / totalAnswers) * 100) : 0,
    domainBreakdown,
    topMissed
  };
}

// Per-round state is keyed by socket.id; move it to the new socket on reconnect so
// "already answered / already wagered / already attempted" guards survive a reconnect.
export function remapSocketKeyedState(room, oldId, newId) {
  if (!oldId || oldId === newId) return;
  const moveMapKey = (m) => { if (m instanceof Map && m.has(oldId)) { m.set(newId, m.get(oldId)); m.delete(oldId); } };
  const moveSet = (st) => { if (st instanceof Set && st.has(oldId)) { st.delete(oldId); st.add(newId); } };
  moveMapKey(room.answersThisRound);
  moveMapKey(room.hotPotato?.submissions);
  moveMapKey(room.highRoller?.wagers);
  moveMapKey(room.highRoller?.submissions);
  moveMapKey(room.flawFinder?.submissions);
  moveMapKey(room.bossRaid?.combatSubmissions);
  moveSet(room.bossRaid?.capstoneAttemptedBy);
  moveMapKey(room.saboteur?.activeStandup?.votes);
  moveMapKey(room.gameVote?.votes);
  if (room.saboteur && room.saboteur.saboteurId === oldId) room.saboteur.saboteurId = newId;
  if (room.streetSprint?.curve) moveMapKey(room.streetSprint.curve.answers);
  if (room.tangleTown) {
    if (room.tangleTown.tanglerId === oldId) room.tangleTown.tanglerId = newId;
    moveMapKey(room.tangleTown.meeting?.votes);
    for (const s of room.tangleTown.sites || []) moveSet(s.contributors);
  }
  const ch = room.boundaryBrawl?.activeChallenge;
  if (ch) { moveSet(ch.thumbsUp); moveSet(ch.thumbsDown); }
  for (const pl of room.boundaryBrawl?.placements?.values?.() || []) {
    if (pl.placedBy?.id === oldId) pl.placedBy = { ...pl.placedBy, id: newId };
  }
  if (ch?.challenger?.id === oldId) ch.challenger = { ...ch.challenger, id: newId };
  if (ch?.defender?.id === oldId) ch.defender = { ...ch.defender, id: newId };
}
