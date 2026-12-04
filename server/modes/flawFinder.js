// Flaw Finder: Heatmap Sniping
import { gameStorage } from '../storage.js';
import { io, pickBotChoice, recordHumanGame, rooms, scheduleAutoAdvance, scheduleBotTimer } from '../rooms.js';
import { safeAck } from '../lib/security.js';
import { evaluatePodiumBounties, evaluateRoundUpsetBounties } from '../lib/bounty.js';


// ========================================================
// ============== FLAW FINDER ENGINE (HEATMAP) ============
// ========================================================

function startFlawFinderRound(room) {
  if (room.timer) clearInterval(room.timer);

  const s = room.flawFinder.scenarios[room.flawFinder.currentScenarioIndex];
  if (!s) {
    finishFlawFinderGame(room);
    return;
  }

  room.status = 'FF_SNIPING';
  room.flawFinder.stage = 'FF_SNIPING';
  room.flawFinder.submissions.clear();
  const timeLimit = room.settings.timeLimit > 0 ? room.settings.timeLimit : 30;
  room.timeLeft = timeLimit;

  // Sanitize scenario to hide isFlaw & explanation
  const sanitized = {
    id: s.id,
    title: s.title,
    domain: s.domain,
    domainName: s.domainName,
    topic: s.topic,
    context: s.context,
    sentences: s.sentences.map(sent => ({
      id: sent.id,
      text: sent.text
    }))
  };

  io.to(room.pin).emit('ff-round-started', {
    scenarioIndex: room.flawFinder.currentScenarioIndex,
    totalScenarios: room.flawFinder.scenarios.length,
    scenario: sanitized,
    timeLimit,
    totalPlayers: room.players.size,
    snipesLocked: 0
  });

  if (timeLimit > 0) {
    room.timer = setInterval(() => {
      room.timeLeft -= 1;
      io.to(room.pin).emit('timer-tick', { timeLeft: room.timeLeft });

      if (room.timeLeft <= 0) {
        clearInterval(room.timer);
        revealFlawFinderHeatmap(room);
      }
    }, 1000);
  }

  // Schedule AI Cadet snipes
  const bots = Array.from(room.players.values()).filter(p => p.isBot);
  bots.forEach((bot, idx) => {
    scheduleBotTimer(room, () => {
      if (room.status !== 'FF_SNIPING' || room.flawFinder.submissions.has(bot.id)) return;
      const currS = room.flawFinder.scenarios[room.flawFinder.currentScenarioIndex];
      if (!currS || currS.id !== s.id) return;
      const picked = pickBotChoice(currS.sentences, bot.botAccuracy || 0.7, (sent) => sent.isFlaw);
      if (!picked) return;
      room.flawFinder.submissions.set(bot.id, {
        sentenceId: picked.id,
        isFlaw: Boolean(picked.isFlaw),
        submittedAt: Date.now()
      });
      io.to(room.pin).emit('ff-snipe-count', {
        snipesLocked: room.flawFinder.submissions.size,
        totalPlayers: room.players.size
      });
      if (room.flawFinder.submissions.size >= room.players.size && room.players.size > 0) {
        if (room.timer) clearInterval(room.timer);
        revealFlawFinderHeatmap(room);
      }
    }, 1600 + idx * 900);
  });
}

function revealFlawFinderHeatmap(room) {
  if (room.timer) clearInterval(room.timer);
  room.status = 'FF_HEATMAP';
  room.flawFinder.stage = 'FF_HEATMAP';

  const s = room.flawFinder.scenarios[room.flawFinder.currentScenarioIndex];
  const totalSubmissions = room.flawFinder.submissions.size;
  const correctCount = Array.from(room.flawFinder.submissions.values()).filter(sub => sub.isFlaw).length;

  // Deadshot Bonus: if <= 40% of the room correctly spotted the flaw (and room has >= 2 players)
  const deadshotTriggered = totalSubmissions >= 2 && (correctCount / totalSubmissions) <= 0.40;

  // Compute sentence heatmap votes and percentages
  const sentenceVotes = {};
  s.sentences.forEach(sent => {
    sentenceVotes[sent.id] = 0;
  });
  room.flawFinder.submissions.forEach(sub => {
    if (sentenceVotes[sub.sentenceId] !== undefined) {
      sentenceVotes[sub.sentenceId] += 1;
    }
  });

  const heatmap = s.sentences.map(sent => {
    const votes = sentenceVotes[sent.id] || 0;
    const percentage = totalSubmissions > 0 ? Math.round((votes / totalSubmissions) * 100) : 0;
    return {
      id: sent.id,
      text: sent.text,
      isFlaw: sent.isFlaw,
      explanation: sent.explanation,
      votes,
      percentage
    };
  });

  // Settle points and record missed questions
  const results = [];
  room.players.forEach(p => {
    const sub = room.flawFinder.submissions.get(p.id);
    const isCorrect = sub ? sub.isFlaw : false;
    const targetedId = sub ? sub.sentenceId : null;

    let roundPoints = 0;
    if (isCorrect) {
      roundPoints = deadshotTriggered ? 300 : 200;
      p.score += roundPoints;
      p.streak += 1;
    } else {
      p.streak = 0;
      // Log missed question / scenario (humans only: never pollute study data with AI cadets)
      if (!p.isBot) {
        const flawSentence = s.sentences.find(sent => sent.isFlaw);
        gameStorage.recordMissedQuestion({
          nickname: p.nickname,
          questionId: `${s.id}-${s.domain}`,
          questionText: s.title + ': ' + s.context,
          topic: s.topic,
          domain: s.domain,
          domainName: s.domainName,
          selectedChoiceId: targetedId || 'TIMEOUT',
          correctChoiceId: flawSentence?.id,
          explanation: s.flawSummary,
          funNote: `Targeted Sentence: "${s.sentences.find(sent => sent.id === targetedId)?.text.slice(0, 50) || 'None'}..."`,
          cpaccRef: s.cpaccRef
        });
      }
    }

    results.push({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      targetedId,
      isCorrect,
      roundPoints,
      totalScore: p.score,
      deadshotAwarded: isCorrect && deadshotTriggered
    });
  });

  const correctnessMap = new Map();
  room.players.forEach(p => {
    correctnessMap.set(p.id, Boolean(room.flawFinder.submissions.get(p.id)?.isFlaw));
  });
  const roundBounties = evaluateRoundUpsetBounties(room, correctnessMap, {
    bonusPoints: 75,
    reason: 'Spotted a policy flaw a Certified Champion missed!'
  });
  // Sync post-bounty point totals into `results` so heatmap reveal matches `leaderboard`
  for (const award of roundBounties) {
    const entry = results.find((r) => r.id === award.claimerId);
    const full = room.players.get(award.claimerId);
    if (entry && full) {
      entry.bountyPoints = (entry.bountyPoints || 0) + award.amount;
      entry.roundPoints += award.amount;
      entry.totalScore = full.score;
    }
  }

  const rankedPlayers = Array.from(room.players.values())
    .sort((a, b) => b.score - a.score)
    .map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      score: p.score,
      streak: p.streak,
      bountiesClaimed: p.bountiesClaimed || 0,
      rank: idx + 1
    }));

  io.to(room.pin).emit('ff-heatmap-reveal', {
    scenario: s,
    flawedSentenceId: s.sentences.find(sent => sent.isFlaw)?.id,
    heatmap,
    deadshotTriggered,
    results,
    roundBounties,
    leaderboard: rankedPlayers,
    isLastScenario: room.flawFinder.currentScenarioIndex >= room.flawFinder.scenarios.length - 1
  });

  if (room.settings?.autoAdvance) {
    scheduleAutoAdvance(room, 6, () => {
      if (room.status === 'FF_HEATMAP') flawFinderEngine.nextStage(room);
    });
  }
}

function finishFlawFinderGame(room) {
  if (room.timer) clearInterval(room.timer);
  if (room.autoAdvanceTimer) {
    clearTimeout(room.autoAdvanceTimer);
    room.autoAdvanceTimer = null;
  }
  room.status = 'FF_PODIUM';

  const ranked = Array.from(room.players.values())
    .sort((a, b) => b.score - a.score)
    .map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      score: p.score,
      bountiesClaimed: p.bountiesClaimed || 0,
      rank: idx + 1
    }));

  const bountyOutcomes = evaluatePodiumBounties(room, ranked, { bonusPoints: 150 });
  recordHumanGame(room, ranked, room.flawFinder.scenarios.length);

  io.to(room.pin).emit('ff-game-finished', {
    podium: ranked.slice(0, 3),
    allPlayers: ranked,
    ...bountyOutcomes
  });
}

export function registerFlawFinderHandlers(socket) {
  socket.on('ff-submit-snipe', (rawPayload, callback) => {
    const { sentenceId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'FLAW_FINDER' || room.status !== 'FF_SNIPING') {
      return safeAck(callback, { success: false, error: 'Round is not currently accepting snipes.' });
    }

    const player = room.players.get(socket.id);
    if (!player) {
      return safeAck(callback, { success: false, error: 'Player not found in room.' });
    }

    if (room.flawFinder.submissions.has(socket.id)) {
      return safeAck(callback, { success: false, error: 'You have already locked in your snipe for this policy!' });
    }

    const s = room.flawFinder.scenarios[room.flawFinder.currentScenarioIndex];
    if (!s) return;

    const targetSentence = s.sentences.find(sent => sent.id === sentenceId);
    if (!targetSentence) {
      return safeAck(callback, { success: false, error: 'Invalid sentence ID' });
    }

    const isFlaw = !!targetSentence.isFlaw;
    room.flawFinder.submissions.set(socket.id, {
      sentenceId,
      isFlaw,
      timeRemaining: room.timeLeft
    });

    // Never reveal isFlaw while round is still open (anti-cheat)
    safeAck(callback, { success: true, sentenceId, locked: true });

    io.to(room.pin).emit('ff-snipe-count', {
      snipesLocked: room.flawFinder.submissions.size,
      totalPlayers: room.players.size
    });

    // Advance when all players locked in
    if (room.flawFinder.submissions.size >= room.players.size && room.players.size > 0) {
      if (room.timer) clearInterval(room.timer);
      revealFlawFinderHeatmap(room);
    }
  });
}

export const flawFinderEngine = {
  start(room) {
    room.currentQuestionIndex = 0;
    room.flawFinder.currentScenarioIndex = 0;
    startFlawFinderRound(room);
  },
  nextStage(room) {
    if (room.autoAdvanceTimer) {
      clearTimeout(room.autoAdvanceTimer);
      room.autoAdvanceTimer = null;
    }
    if (room.status === 'FF_SNIPING') {
      revealFlawFinderHeatmap(room);
    } else if (room.status === 'FF_HEATMAP') {
      room.flawFinder.currentScenarioIndex += 1;
      if (room.flawFinder.currentScenarioIndex >= room.flawFinder.scenarios.length) finishFlawFinderGame(room);
      else startFlawFinderRound(room);
    }
  }
};
