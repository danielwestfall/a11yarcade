// Hot Potato Syndicate
import { finishGame } from './classic.js';
import { io, pickBotChoice, recordMatchRoundInsight, rooms, scheduleAutoAdvance, scheduleBotTimer } from '../rooms.js';
import { isValidChoiceId, safeAck } from '../lib/security.js';
import { sanitizeQuestionForPlayers, shuffleFisherYates } from '../lib/sanitize.js';
import { awardDirectBounty } from '../lib/bounty.js';


// ========================================================
// ============== HOT POTATO SYNDICATE ENGINE =============
// ========================================================

function startHotPotatoRound(room) {
  if (room.timer) clearInterval(room.timer);

  const q = room.questions[room.currentQuestionIndex];
  if (!q) {
    finishGame(room);
    return;
  }

  const playerList = Array.from(room.players.values());
  if (playerList.length === 0) return;

  // Determine Hot Seat player
  const activePlayer = playerList[room.hotPotato.hotSeatIndex % playerList.length];
  room.hotPotato.hotSeatPlayer = activePlayer;
  room.hotPotato.delegates = [];
  room.hotPotato.action = null;
  room.hotPotato.submissions.clear();
  room.status = 'HP_TEASER';
  room.timeLeft = 20;

  // Emit Teaser
  io.to(room.pin).emit('hp-teaser', {
    roundIndex: room.currentQuestionIndex,
    totalRounds: room.questions.length,
    activePlayer: {
      id: activePlayer.id,
      nickname: activePlayer.nickname,
      avatar: activePlayer.avatar,
      score: activePlayer.score,
      hotSeatStreak: activePlayer.hotSeatStreak || 0
    },
    conceptHeader: q.topic || q.domainName,
    domainName: q.domainName,
    baseValue: 100,
    decisionTimeLimit: 20,
    jackpotPot: room.hotPotato.jackpotPot
  });

  // Start 20s Teaser countdown
  room.timer = setInterval(() => {
    room.timeLeft -= 1;
    io.to(room.pin).emit('timer-tick', { timeLeft: room.timeLeft });

    if (room.timeLeft <= 0) {
      clearInterval(room.timer);
      // Default to PASS if active player ran out of time
      handleHotPotatoAction(room, activePlayer.id, 'PASS');
    }
  }, 1000);

  // If an AI Cadet is in the Hot Seat, auto-decide TAKE or PASS after a short pause
  if (activePlayer.isBot) {
    scheduleBotTimer(room, () => {
      if (room.status !== 'HP_TEASER' || room.hotPotato.hotSeatPlayer?.id !== activePlayer.id) return;
      if (room.timer) clearInterval(room.timer);
      const botChoice = Math.random() < 0.65 ? 'TAKE' : 'PASS';
      handleHotPotatoAction(room, activePlayer.id, botChoice);
    }, 1500);
  }
}

function handleHotPotatoAction(room, activePlayerId, action) {
  room.hotPotato.action = action;
  const q = room.questions[room.currentQuestionIndex];

  if (action === 'TAKE') {
    // Active player answers alone
    room.status = 'HP_SOLO';
    room.timeLeft = 30;

    io.to(room.pin).emit('hp-solo-started', {
      activePlayerId,
      question: sanitizeQuestionForPlayers(q),
      timeLimit: 30
    });

    room.timer = setInterval(() => {
      room.timeLeft -= 1;
      io.to(room.pin).emit('timer-tick', { timeLeft: room.timeLeft });
      if (room.timeLeft <= 0) {
        clearInterval(room.timer);
        settleHotPotatoRound(room);
      }
    }, 1000);

    const hotPlayer = room.players.get(activePlayerId);
    if (hotPlayer?.isBot) {
      scheduleBotTimer(room, () => {
        if (room.status !== 'HP_SOLO' || room.hotPotato.submissions.has(hotPlayer.id)) return;
        const picked = pickBotChoice(q.choices, hotPlayer.botAccuracy || 0.7);
        if (!picked) return;
        room.hotPotato.submissions.set(hotPlayer.id, {
          choiceId: picked.id,
          isCorrect: Boolean(picked.isCorrect),
          submittedAt: Date.now()
        });
        if (room.timer) clearInterval(room.timer);
        settleHotPotatoRound(room);
      }, 1600);
    }
  } else {
    // PASS: Draft two delegates from other players
    room.status = 'HP_DELEGATES';
    room.timeLeft = 45;

    const candidates = Array.from(room.players.values()).filter(p => p.id !== activePlayerId);
    const shuffled = shuffleFisherYates(candidates);
    const delegateA = shuffled[0] || (room.players.get(activePlayerId) ? room.hotPotato.hotSeatPlayer : null);
    const delegateB = shuffled[1] || null;

    room.hotPotato.delegates = [delegateA, delegateB].filter(Boolean);

    if (room.hotPotato.delegates.length === 0) {
      if (room.timer) clearInterval(room.timer);
      settleHotPotatoRound(room);
      return;
    }

    io.to(room.pin).emit('hp-delegates-drafted', {
      delegateA: { id: delegateA.id, nickname: delegateA.nickname, avatar: delegateA.avatar },
      delegateB: delegateB ? { id: delegateB.id, nickname: delegateB.nickname, avatar: delegateB.avatar } : null,
      question: sanitizeQuestionForPlayers(q),
      timeLimit: 45
    });

    room.timer = setInterval(() => {
      room.timeLeft -= 1;
      io.to(room.pin).emit('timer-tick', { timeLeft: room.timeLeft });
      if (room.timeLeft <= 0) {
        clearInterval(room.timer);
        settleHotPotatoRound(room);
      }
    }, 1000);

    // Schedule AI Cadet delegate answers if any drafted delegate is a bot
    room.hotPotato.delegates.forEach((del, idx) => {
      if (!del?.isBot) return;
      scheduleBotTimer(room, () => {
        if (room.status !== 'HP_DELEGATES' || room.hotPotato.submissions.has(del.id)) return;
        const picked = pickBotChoice(q.choices, del.botAccuracy || 0.7);
        if (!picked) return;
        room.hotPotato.submissions.set(del.id, {
          choiceId: picked.id,
          isCorrect: Boolean(picked.isCorrect),
          submittedAt: Date.now()
        });
        if (room.hotPotato.submissions.size >= room.hotPotato.delegates.length) {
          if (room.timer) clearInterval(room.timer);
          settleHotPotatoRound(room);
        }
      }, 1500 + idx * 800);
    });
  }
}

const handleHpSubmitAnswer = (socket, choiceId, callback) => {
  const pin = socket.data.roomPin;
  const room = rooms.get(pin);
  if (!room || (room.status !== 'HP_SOLO' && room.status !== 'HP_DELEGATES')) {
    return callback && callback({ success: false, error: 'Not currently accepting Hot Potato answers!' });
  }

  const q = room.questions[room.currentQuestionIndex];
  if (!isValidChoiceId(q, choiceId)) {
    return callback && callback({ success: false, error: 'Invalid choice.' });
  }
  const correctChoice = q.choices.find(c => c.isCorrect);
  const isCorrect = correctChoice && correctChoice.id === choiceId;

  if (room.status === 'HP_SOLO') {
    if (socket.id !== room.hotPotato.hotSeatPlayer?.id) {
      return callback && callback({ success: false, error: 'Only the active player can answer in Solo mode.' });
    }
    if (room.hotPotato.submissions.has(socket.id)) {
      return callback && callback({ success: false, error: 'You have already submitted an answer!' });
    }
    room.hotPotato.submissions.set(socket.id, { choiceId, isCorrect, submittedAt: room.timeLeft });
    if (callback) callback({ success: true });
    if (room.timer) clearInterval(room.timer);
    settleHotPotatoRound(room);
  } else if (room.status === 'HP_DELEGATES') {
    const isDelegate = room.hotPotato.delegates.some(d => d.id === socket.id);
    if (!isDelegate) {
      return callback && callback({ success: false, error: 'You are not a drafted delegate this round!' });
    }
    if (room.hotPotato.submissions.has(socket.id)) {
      return callback && callback({ success: false, error: 'You have already submitted an answer!' });
    }

    room.hotPotato.submissions.set(socket.id, { choiceId, isCorrect, submittedAt: room.timeLeft });
    if (callback) callback({ success: true });

    // If all delegates submitted, settle immediately
    if (room.hotPotato.submissions.size >= room.hotPotato.delegates.length) {
      if (room.timer) clearInterval(room.timer);
      settleHotPotatoRound(room);
    }
  }
};

function settleHotPotatoRound(room) {
  room.status = 'HP_SETTLEMENT';
  const q = room.questions[room.currentQuestionIndex];
  const action = room.hotPotato.action;
  const activePlayer = room.players.get(room.hotPotato.hotSeatPlayer?.id) || room.hotPotato.hotSeatPlayer || { id: 'unknown', nickname: 'HotSeat', avatar: '🥔', score: 0 };
  const delegates = room.hotPotato.delegates.map(d => room.players.get(d.id) || d).filter(Boolean);
  const pointDeltas = {};
  const submissions = {};

  for (const [id, sub] of room.hotPotato.submissions.entries()) {
    submissions[id] = sub;
  }

  let outcomeType = '';
  let dividendPerSpectator = 0;
  let heroStreakBonus = 0;

  if (action === 'TAKE') {
    const sub = room.hotPotato.submissions.get(activePlayer.id);
    const isCorrect = sub && sub.isCorrect;
    if (isCorrect) {
      outcomeType = 'SOLO_CORRECT';
      if (activePlayer) {
        activePlayer.hotSeatStreak = (activePlayer.hotSeatStreak || 0) + 1;
        heroStreakBonus = activePlayer.hotSeatStreak >= 2 ? 50 : 0;
        const totalAward = 100 + heroStreakBonus;
        pointDeltas[activePlayer.id] = totalAward;
        activePlayer.score = (activePlayer.score || 0) + totalAward;
      }
    } else {
      outcomeType = 'SOLO_WRONG';
      const penalty = room.settings.blunderPenalty ? -50 : 0;
      pointDeltas[activePlayer.id] = penalty;
      if (activePlayer) {
        activePlayer.hotSeatStreak = 0;
        activePlayer.score = Math.max(0, (activePlayer.score || 0) + penalty);
      }
    }
  } else {
    // PASS resets personal Hot Seat Hero streak
    if (activePlayer) activePlayer.hotSeatStreak = 0;
    // PASS: Evaluate delegates
    const correctDelegates = delegates.filter(d => room.hotPotato.submissions.get(d.id)?.isCorrect);
    const correctCount = correctDelegates.length;

    if (correctCount >= 2 || (delegates.length === 1 && correctCount === 1)) {
      // Both Correct (Best Case for Active Player)
      outcomeType = 'BOTH_CORRECT';
      pointDeltas[activePlayer.id] = 100;
      if (activePlayer) activePlayer.score = (activePlayer.score || 0) + 100;
      delegates.forEach(d => {
        pointDeltas[d.id] = 50;
        d.score += 50;
      });
    } else if (correctCount === 1 && delegates.length > 1) {
      // Only 1 Correct (Muddled)
      outcomeType = 'ONE_CORRECT';
      pointDeltas[activePlayer.id] = 50;
      if (activePlayer) activePlayer.score = (activePlayer.score || 0) + 50;
      delegates.forEach(d => {
        const correct = room.hotPotato.submissions.get(d.id)?.isCorrect;
        pointDeltas[d.id] = correct ? 50 : 0;
        if (correct) d.score += 50;
      });
    } else {
      // Neither Correct (TOTAL BACKFIRE -> SOCIAL DIVIDEND!)
      outcomeType = 'NEITHER_CORRECT';
      const blunderFee = room.settings.blunderPenalty ? -20 : 0;
      pointDeltas[activePlayer.id] = blunderFee;
      if (activePlayer) activePlayer.score = Math.max(0, (activePlayer.score || 0) + blunderFee);

      delegates.forEach(d => {
        pointDeltas[d.id] = 0;
      });

      // Dividend Payout to Spectators
      const activeAndDelIds = new Set([activePlayer.id, ...delegates.map(d => d.id)]);
      const spectators = Array.from(room.players.values()).filter(p => !activeAndDelIds.has(p.id));

      if (spectators.length > 0) {
        const totalPot = 100 + room.hotPotato.jackpotPot;
        dividendPerSpectator = Math.floor(totalPot / spectators.length);
        spectators.forEach(s => {
          pointDeltas[s.id] = dividendPerSpectator;
          s.score += dividendPerSpectator;
        });
        room.hotPotato.jackpotPot = 0; // cleared pot
      } else {
        // No spectators (room too small): Rollover 100 to jackpot pot
        room.hotPotato.jackpotPot += 100;
      }
    }
    // Certification Bounty: non-certified delegates who solve a ticket passed by a Certified Champion earn +75 pts!
    correctDelegates.forEach(d => {
      const bountyPts = awardDirectBounty(room, d, activePlayer, {
        bonusPoints: 75,
        reason: 'Solved a Hot Potato ticket passed by a Certified Champion!'
      });
      if (bountyPts > 0) {
        pointDeltas[d.id] = (pointDeltas[d.id] || 0) + bountyPts;
      }
    });
  }

  const rankedPlayers = Array.from(room.players.values())
    .sort((a, b) => b.score - a.score)
    .map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      score: p.score,
      rank: idx + 1,
      delta: pointDeltas[p.id] || 0
    }));

  const hpSubValues = Object.values(submissions);
  recordMatchRoundInsight(room, {
    questionId: q?.id,
    question: q?.question || '',
    domain: q?.domain,
    domainName: q?.domainName,
    topic: q?.topic,
    cpaccRef: q?.cpaccRef,
    correctCount: hpSubValues.filter(s => s.isCorrect).length,
    totalCount: hpSubValues.length
  });

  io.to(room.pin).emit('hp-round-settlement', {
    question: q,
    actionTaken: action,
    activePlayer: {
      id: activePlayer.id,
      nickname: activePlayer.nickname,
      avatar: activePlayer.avatar,
      hotSeatStreak: activePlayer.hotSeatStreak || 0
    },
    delegates: delegates.map(d => ({ id: d.id, nickname: d.nickname, avatar: d.avatar })),
    submissions,
    outcomeType,
    pointDeltas,
    heroStreakBonus,
    hotSeatStreak: activePlayer.hotSeatStreak || 0,
    dividendPerSpectator,
    jackpotPot: room.hotPotato.jackpotPot,
    leaderboard: rankedPlayers
  });

  if (room.settings?.autoAdvance) {
    scheduleAutoAdvance(room, 6, () => {
      if (room.status === 'HP_SETTLEMENT') hotPotatoEngine.nextStage(room);
    });
  }
}

export function registerHotPotatoHandlers(socket) {
  socket.on('hp-choose-action', (rawPayload, callback) => {
    const { action } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.status !== 'HP_TEASER') return;
    if (room.hotPotato.hotSeatPlayer?.id !== socket.id) {
      return safeAck(callback, { success: false, error: 'Only the active player can choose Take or Pass!' });
    }

    if (room.timer) clearInterval(room.timer);
    handleHotPotatoAction(room, socket.id, action);
    safeAck(callback, { success: true, action });
  });

  // 'hp-submit-delegate-answer' is a legacy alias of 'hp-submit-answer' (same validation path)
  for (const event of ['hp-submit-answer', 'hp-submit-delegate-answer']) {
    socket.on(event, (rawPayload, callback) => {
      const { choiceId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
      handleHpSubmitAnswer(socket, choiceId, callback);
    });
  }
}

export const hotPotatoEngine = {
  start(room) {
    room.currentQuestionIndex = 0;
    room.hotPotato.hotSeatIndex = 0;
    startHotPotatoRound(room);
  },
  nextStage(room) {
    if (room.autoAdvanceTimer) {
      clearTimeout(room.autoAdvanceTimer);
      room.autoAdvanceTimer = null;
    }
    if (room.status !== 'HP_SETTLEMENT') return;
    room.currentQuestionIndex += 1;
    room.hotPotato.hotSeatIndex += 1;
    if (room.currentQuestionIndex >= room.questions.length) finishGame(room);
    else startHotPotatoRound(room);
  },
  onPlayerLeft(room, socketId) {
    const hp = room.hotPotato;
    if (room.status === 'HP_TEASER' && hp.hotSeatPlayer?.id === socketId) {
      console.log(`Hot Seat player disconnected during teaser in room ${room.pin}. Defaulting to PASS.`);
      if (room.timer) clearInterval(room.timer);
      handleHotPotatoAction(room, socketId, 'PASS');
    } else if (room.status === 'HP_SOLO' && hp.hotSeatPlayer?.id === socketId) {
      console.log(`Hot Seat player disconnected during solo in room ${room.pin}. Settling round.`);
      if (room.timer) clearInterval(room.timer);
      settleHotPotatoRound(room);
    } else if (room.status === 'HP_DELEGATES' && hp.delegates.some(d => d.id === socketId)) {
      console.log(`Delegate disconnected during delegates round in room ${room.pin}.`);
      hp.delegates = hp.delegates.filter(d => d.id !== socketId);
      if (hp.delegates.length === 0 || hp.submissions.size >= hp.delegates.length) {
        if (room.timer) clearInterval(room.timer);
        settleHotPotatoRound(room);
      }
    }
  }
};
