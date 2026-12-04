// High-Roller Gauntlet
import { buildMatchInsights, io, pickBotChoice, recordHumanGame, recordMatchRoundInsight, rooms, scheduleAutoAdvance, scheduleBotTimer } from '../rooms.js';
import { gameStorage } from '../storage.js';
import { isValidChoiceId, safeAck } from '../lib/security.js';
import { sanitizeQuestionForPlayers } from '../lib/sanitize.js';
import { evaluatePodiumBounties, evaluateRoundUpsetBounties } from '../lib/bounty.js';


// ========================================================
// ============= HIGH-ROLLER GAUNTLET ENGINE ==============
// ========================================================

function startHighRollerTeaser(room) {
  if (room.timer) clearInterval(room.timer);

  const q = room.questions[room.currentQuestionIndex];
  if (!q) {
    finishHighRollerGame(room);
    return;
  }

  room.status = 'HR_TEASER';
  room.highRoller.wagers.clear();
  room.highRoller.submissions.clear();
  room.highRoller.underdogTriggered = false;
  room.timeLeft = 15;

  // Ensure players have at least 100 chips to wager
  room.players.forEach(p => {
    if (typeof p.chips !== 'number' || p.chips <= 0) {
      p.chips = 1000;
    }
    p.currentWager = Math.min(p.chips, 100);
  });

  const isDoubleStakes = room.questions.length > 1 && room.currentQuestionIndex === room.questions.length - 1;
  room.highRoller.isDoubleStakes = isDoubleStakes;

  const teaserData = {
    questionIndex: room.currentQuestionIndex,
    totalQuestions: room.questions.length,
    isDoubleStakes,
    domain: q.domain,
    domainName: q.domainName,
    topic: q.topic || 'Accessibility Concept',
    difficulty: q.difficulty || 'medium',
    timeLimit: 15,
    players: Array.from(room.players.values()).map(p => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      chips: p.chips,
      isBot: Boolean(p.isBot)
    }))
  };

  io.to(room.pin).emit('hr-teaser', teaserData);

  room.timer = setInterval(() => {
    room.timeLeft -= 1;
    io.to(room.pin).emit('timer-tick', { timeLeft: room.timeLeft });

    if (room.timeLeft <= 0) {
      clearInterval(room.timer);
      revealHighRollerQuestion(room);
    }
  }, 1000);

  // Schedule AI Cadet wagers
  const bots = Array.from(room.players.values()).filter(p => p.isBot);
  bots.forEach((bot, idx) => {
    scheduleBotTimer(room, () => {
      if (room.status !== 'HR_TEASER' || room.highRoller.wagers.has(bot.id)) return;
      const maxBet = bot.chips || 1000;
      const pct = isDoubleStakes ? 0.45 : (0.15 + Math.random() * 0.25);
      const bet = Math.max(10, Math.min(maxBet, Math.round((maxBet * pct) / 10) * 10 || 100));
      bot.currentWager = bet;
      room.highRoller.wagers.set(bot.id, bet);
      io.to(room.pin).emit('hr-wager-update', {
        playerId: bot.id,
        wagerSubmitted: true,
        totalWagersPlaced: room.highRoller.wagers.size,
        totalPlayers: room.players.size
      });
      if (room.highRoller.wagers.size >= room.players.size && room.players.size > 0) {
        if (room.timer) clearInterval(room.timer);
        revealHighRollerQuestion(room);
      }
    }, 900 + idx * 500);
  });
}

function revealHighRollerQuestion(room) {
  if (room.timer) clearInterval(room.timer);
  room.status = 'HR_QUESTION';

  // Auto-fill default wager for any player who didn't submit
  room.players.forEach(p => {
    if (!room.highRoller.wagers.has(p.id)) {
      const fallbackBet = Math.min(p.chips, 100);
      p.currentWager = fallbackBet;
      room.highRoller.wagers.set(p.id, fallbackBet);
    }
  });

  const q = room.questions[room.currentQuestionIndex];
  const timeLimit = room.settings.timeLimit > 0 ? room.settings.timeLimit : 30;
  room.timeLeft = timeLimit;

  io.to(room.pin).emit('hr-question-started', {
    questionIndex: room.currentQuestionIndex,
    totalQuestions: room.questions.length,
    isDoubleStakes: Boolean(room.highRoller.isDoubleStakes),
    question: sanitizeQuestionForPlayers(q),
    timeLimit,
    totalPlayers: room.players.size,
    players: Array.from(room.players.values()).map(p => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      chips: p.chips,
      isBot: Boolean(p.isBot),
      wager: room.highRoller.wagers.get(p.id)
    }))
  });

  if (timeLimit > 0) {
    room.timer = setInterval(() => {
      room.timeLeft -= 1;
      io.to(room.pin).emit('timer-tick', { timeLeft: room.timeLeft });

      if (room.timeLeft <= 0) {
        clearInterval(room.timer);
        settleHighRollerRound(room);
      }
    }, 1000);
  }

  // Schedule AI Cadet answers
  const bots = Array.from(room.players.values()).filter(p => p.isBot);
  bots.forEach((bot, idx) => {
    scheduleBotTimer(room, () => {
      if (room.status !== 'HR_QUESTION' || room.highRoller.submissions.has(bot.id)) return;
      const currQ = room.questions[room.currentQuestionIndex];
      if (!currQ || currQ.id !== q.id) return;
      const picked = pickBotChoice(currQ.choices, bot.botAccuracy || 0.7);
      if (!picked) return;
      room.highRoller.submissions.set(bot.id, {
        choiceId: picked.id,
        isCorrect: Boolean(picked.isCorrect),
        submittedAt: Date.now()
      });
      io.to(room.pin).emit('answer-submitted-count', {
        answeredCount: room.highRoller.submissions.size,
        totalPlayers: room.players.size
      });
      if (room.highRoller.submissions.size >= room.players.size && room.players.size > 0) {
        if (room.timer) clearInterval(room.timer);
        settleHighRollerRound(room);
      }
    }, 1400 + idx * 800);
  });
}

function settleHighRollerRound(room) {
  if (room.timer) clearInterval(room.timer);
  room.status = 'HR_REVEAL';

  const q = room.questions[room.currentQuestionIndex];
  const correctChoice = q.choices.find(c => c.isCorrect);

  // Distribution
  const distribution = { A: 0, B: 0, C: 0, D: 0 };
  room.highRoller.submissions.forEach(sub => {
    if (Object.hasOwn(distribution, sub.choiceId)) {
      distribution[sub.choiceId] += 1;
    }
  });

  // Trap Card Underdog Multiplier:
  // If >= 50% of the room chose a wrong distractor option
  const totalSubs = room.highRoller.submissions.size;
  const correctSubs = Array.from(room.highRoller.submissions.values()).filter(s => s.isCorrect).length;
  const wrongSubs = totalSubs - correctSubs;

  const underdogTriggered = (totalSubs >= 2 && (wrongSubs / totalSubs) >= 0.50);
  const isDoubleStakes = Boolean(room.highRoller.isDoubleStakes);
  room.highRoller.underdogTriggered = underdogTriggered;

  recordMatchRoundInsight(room, {
    questionId: q.id,
    question: q.question,
    domain: q.domain,
    domainName: q.domainName,
    topic: q.topic,
    cpaccRef: q.cpaccRef,
    correctCount: correctSubs,
    totalCount: totalSubs
  });

  const results = [];
  room.players.forEach(p => {
    const wager = room.highRoller.wagers.get(p.id) || 100;
    const sub = room.highRoller.submissions.get(p.id);
    const isCorrect = sub ? sub.isCorrect : false;

    let chipDelta = 0;
    let bailoutAwarded = false;

    if (isCorrect) {
      if (isDoubleStakes && underdogTriggered) {
        chipDelta = Math.round(wager * 2.5);
      } else if (isDoubleStakes) {
        chipDelta = wager * 2;
      } else {
        chipDelta = underdogTriggered ? Math.round(wager * 1.5) : wager;
      }
      p.chips += chipDelta;
      p.score = p.chips;
    } else {
      chipDelta = -wager;
      p.chips = Math.max(0, p.chips - wager);
      if (p.chips <= 0) {
        p.chips = 250; // Bailout safety loan (250 chips)
        bailoutAwarded = true;
      }
      p.score = p.chips;

      // Log missed question (human players only)
      if (!p.isBot) {
        gameStorage.recordMissedQuestion({
          nickname: p.nickname,
          questionId: q.id,
          questionText: q.question,
          topic: q.topic,
          domain: q.domain,
          domainName: q.domainName,
          selectedChoiceId: sub ? sub.choiceId : 'NONE',
          correctChoiceId: correctChoice?.id,
          explanation: q.explanation,
          funNote: q.funNote,
          cpaccRef: q.cpaccRef
        });
      }
    }

    results.push({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      wager,
      isCorrect,
      choiceId: sub?.choiceId || null,
      chipDelta,
      chips: p.chips,
      bailoutAwarded
    });
  });

  const correctnessMap = new Map();
  room.players.forEach(p => {
    correctnessMap.set(p.id, Boolean(room.highRoller.submissions.get(p.id)?.isCorrect));
  });
  const roundBounties = evaluateRoundUpsetBounties(room, correctnessMap, {
    bonusChips: 100,
    reason: 'Outsmarted a Certified Champion at the High-Roller table!'
  });
  // Sync post-bounty chip totals into `results` so settlement payload matches `leaderboard`
  for (const award of roundBounties) {
    const entry = results.find((r) => r.id === award.claimerId);
    const full = room.players.get(award.claimerId);
    if (entry && full) {
      entry.bountyChips = (entry.bountyChips || 0) + award.amount;
      entry.chipDelta += award.amount;
      entry.chips = full.chips;
    }
  }

  const ranked = Array.from(room.players.values())
    .sort((a, b) => b.chips - a.chips)
    .map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      chips: p.chips,
      score: p.chips,
      bountiesClaimed: p.bountiesClaimed || 0,
      rank: idx + 1
    }));

  io.to(room.pin).emit('hr-round-settlement', {
    question: q,
    correctChoiceId: correctChoice?.id,
    underdogTriggered,
    isDoubleStakes,
    distribution,
    results,
    roundBounties,
    leaderboard: ranked,
    isLastQuestion: room.currentQuestionIndex >= room.questions.length - 1
  });

  if (room.settings?.autoAdvance) {
    scheduleAutoAdvance(room, 6, () => {
      if (room.status === 'HR_REVEAL') highRollerEngine.nextStage(room);
    });
  }
}

function finishHighRollerGame(room) {
  if (room.timer) clearInterval(room.timer);
  if (room.autoAdvanceTimer) {
    clearTimeout(room.autoAdvanceTimer);
    room.autoAdvanceTimer = null;
  }
  room.status = 'HR_PODIUM';

  const ranked = Array.from(room.players.values())
    .sort((a, b) => b.chips - a.chips)
    .map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      score: p.chips,
      chips: p.chips,
      isBot: Boolean(p.isBot),
      bountiesClaimed: p.bountiesClaimed || 0,
      rank: idx + 1
    }));

  const bountyOutcomes = evaluatePodiumBounties(room, ranked, { bonusPoints: 150, useChips: true });
  recordHumanGame(room, ranked, room.questions.length);

  io.to(room.pin).emit('hr-game-finished', {
    podium: ranked.slice(0, 3),
    allPlayers: ranked,
    matchInsights: buildMatchInsights(room),
    ...bountyOutcomes
  });
}

export function registerHighRollerHandlers(socket) {
  socket.on('hr-submit-wager', (rawPayload, callback) => {
    const { wager } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'HIGH_ROLLER' || room.status !== 'HR_TEASER') return;

    const player = room.players.get(socket.id);
    if (!player) return;

    const maxBet = player.chips || 1000;
    const parsedWager = parseInt(wager, 10);
    const bet = Math.max(10, Math.min(maxBet, Number.isNaN(parsedWager) ? 100 : parsedWager));
    player.currentWager = bet;
    room.highRoller.wagers.set(socket.id, bet);

    if (callback) callback({ success: true, wager: bet, remainingChips: player.chips });

    io.to(room.pin).emit('hr-wager-update', {
      playerId: socket.id,
      wagerSubmitted: true,
      totalWagersPlaced: room.highRoller.wagers.size,
      totalPlayers: room.players.size
    });

    // If all players wagered, advance immediately without waiting out the teaser clock
    if (room.highRoller.wagers.size >= room.players.size && room.players.size > 0) {
      if (room.timer) clearInterval(room.timer);
      revealHighRollerQuestion(room);
    }
  });

  socket.on('hr-submit-answer', (rawPayload, callback) => {
    const { choiceId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'HIGH_ROLLER' || room.status !== 'HR_QUESTION') return;

    const player = room.players.get(socket.id);
    if (!player) return;

    if (room.highRoller.submissions.has(socket.id)) {
      return safeAck(callback, { success: false, error: 'Already submitted your answer for this round!' });
    }

    const q = room.questions[room.currentQuestionIndex];
    if (!q) return;
    if (!isValidChoiceId(q, choiceId)) {
      return safeAck(callback, { success: false, error: 'Invalid choice.' });
    }
    const choice = q.choices.find(c => c.id === choiceId);
    const isCorrect = choice ? choice.isCorrect : false;

    room.highRoller.submissions.set(socket.id, {
      choiceId,
      isCorrect,
      submittedAt: Date.now()
    });

    safeAck(callback, { success: true, choiceId });

    io.to(room.pin).emit('answer-submitted-count', {
      answeredCount: room.highRoller.submissions.size,
      totalPlayers: room.players.size
    });

    if (room.highRoller.submissions.size >= room.players.size && room.players.size > 0) {
      if (room.timer) clearInterval(room.timer);
      settleHighRollerRound(room);
    }
  });
}

export const highRollerEngine = {
  start(room) {
    room.currentQuestionIndex = 0;
    room.highRoller.currentQuestionIndex = 0;
    startHighRollerTeaser(room);
  },
  nextStage(room) {
    if (room.autoAdvanceTimer) {
      clearTimeout(room.autoAdvanceTimer);
      room.autoAdvanceTimer = null;
    }
    if (room.status === 'HR_TEASER') {
      revealHighRollerQuestion(room);
    } else if (room.status === 'HR_REVEAL') {
      room.currentQuestionIndex += 1;
      if (room.currentQuestionIndex >= room.questions.length) finishHighRollerGame(room);
      else startHighRollerTeaser(room);
    }
  }
};
