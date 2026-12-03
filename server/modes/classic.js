// Classic Kahoot Clash
import { buildMatchInsights, io, pickBotChoice, recordHumanGame, recordMatchRoundInsight, rooms, scheduleBotTimer } from '../rooms.js';
import { gameStorage } from '../storage.js';
import { isValidChoiceId, safeAck } from '../lib/security.js';
import { sanitizeQuestionForPlayers } from '../lib/sanitize.js';


// ========================================================
// ================= CLASSIC MODE ENGINE ==================
// ========================================================

function startQuestionRound(room) {
  if (room.timer) clearInterval(room.timer);

  const q = room.questions[room.currentQuestionIndex];
  if (!q) {
    finishGame(room);
    return;
  }

  room.status = 'QUESTION';
  room.answersThisRound.clear();
  room.timeLeft = room.settings.timeLimit;

  io.to(room.pin).emit('question-started', {
    questionIndex: room.currentQuestionIndex,
    totalQuestions: room.questions.length,
    question: sanitizeQuestionForPlayers(q),
    timeLimit: room.settings.timeLimit,
    answeredCount: 0,
    totalPlayers: room.players.size
  });

  if (room.settings.timeLimit > 0) {
    room.timer = setInterval(() => {
      room.timeLeft -= 1;
      io.to(room.pin).emit('timer-tick', { timeLeft: room.timeLeft });

      if (room.timeLeft <= 0) {
        clearInterval(room.timer);
        revealRoundResults(room);
      }
    }, 1000);
  }

  // Schedule AI Cadet responses if bots are present
  const bots = Array.from(room.players.values()).filter(p => p.isBot);
  bots.forEach((bot, idx) => {
    scheduleBotTimer(room, () => {
      if (room.status !== 'QUESTION' || room.answersThisRound.has(bot.id)) return;
      const currQ = room.questions[room.currentQuestionIndex];
      if (!currQ || currQ.id !== q.id) return;
      const picked = pickBotChoice(currQ.choices, bot.botAccuracy || 0.7);
      if (!picked) return;
      const isCorrect = Boolean(picked.isCorrect);
      let points = 0;
      if (isCorrect) {
        points = 500 + Math.round(250 + Math.random() * 200) + Math.min(bot.streak * 50, 250);
        bot.streak += 1;
        bot.score += points;
      } else {
        bot.streak = 0;
      }
      bot.answers[currQ.id] = { choiceId: picked.id, isCorrect, points };
      room.answersThisRound.set(bot.id, { choiceId: picked.id, isCorrect, points });
      io.to(room.pin).emit('answer-submitted-count', {
        answeredCount: room.answersThisRound.size,
        totalPlayers: room.players.size
      });
      if (room.answersThisRound.size >= room.players.size && room.players.size > 0) {
        if (room.timer) clearInterval(room.timer);
        revealRoundResults(room);
      }
    }, 1400 + idx * 900);
  });
}

function revealRoundResults(room) {
  room.status = 'REVEAL';
  const q = room.questions[room.currentQuestionIndex];
  const correctChoice = q.choices.find(c => c.isCorrect);

  const distribution = { A: 0, B: 0, C: 0, D: 0 };
  let roundCorrectCount = 0;
  for (const ans of room.answersThisRound.values()) {
    if (Object.hasOwn(distribution, ans.choiceId)) {
      distribution[ans.choiceId] += 1;
    }
    if (ans.isCorrect) roundCorrectCount += 1;
  }
  recordMatchRoundInsight(room, {
    questionId: q.id,
    question: q.question,
    domain: q.domain,
    domainName: q.domainName,
    topic: q.topic,
    cpaccRef: q.cpaccRef,
    correctCount: roundCorrectCount,
    totalCount: room.answersThisRound.size
  });

  const rankedPlayers = Array.from(room.players.values())
    .sort((a, b) => b.score - a.score)
    .map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      score: p.score,
      streak: p.streak,
      rank: idx + 1,
      roundPoints: room.answersThisRound.get(p.id)?.points || 0,
      roundCorrect: room.answersThisRound.get(p.id)?.isCorrect || false,
      chosen: room.answersThisRound.get(p.id)?.choiceId || null
    }));

  io.to(room.pin).emit('round-revealed', {
    question: q,
    correctChoiceId: correctChoice ? correctChoice.id : null,
    distribution,
    leaderboard: rankedPlayers
  });
}

export function finishGame(room) {
  if (room.timer) clearInterval(room.timer);
  room.status = 'PODIUM';

  const ranked = Array.from(room.players.values())
    .sort((a, b) => b.score - a.score)
    .map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      score: p.score,
      streak: p.streak,
      isBot: Boolean(p.isBot),
      rank: idx + 1
    }));

  recordHumanGame(room, ranked, room.questions?.length || (room.settings.questionCount || 10));

  io.to(room.pin).emit('game-finished', {
    podium: ranked.slice(0, 3),
    allPlayers: ranked,
    matchInsights: buildMatchInsights(room)
  });
}

export function registerClassicHandlers(socket) {
  socket.on('submit-answer', (rawPayload, callback) => {
    const { choiceId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.status !== 'QUESTION') {
      return safeAck(callback, { success: false, error: 'Not currently accepting answers' });
    }

    const player = room.players.get(socket.id);
    if (!player) return;
    const q = room.questions[room.currentQuestionIndex];
    if (!q) return;
    if (room.answersThisRound.has(socket.id) || Object.hasOwn(player.answers, q.id)) {
      return safeAck(callback, { success: false, error: 'Already answered this round!' });
    }
    if (!isValidChoiceId(q, choiceId)) {
      return safeAck(callback, { success: false, error: 'Invalid choice.' });
    }
    const correctChoice = q.choices.find(c => c.isCorrect);
    const isCorrect = Boolean(correctChoice && correctChoice.id === choiceId);

    let points = 0;
    if (isCorrect) {
      const timeLimit = room.settings.timeLimit || 20;
      const timeSpentRatio = timeLimit > 0 ? (timeLimit - room.timeLeft) / timeLimit : 0.5;
      const speedScore = Math.round(500 * (1 - (timeSpentRatio / 2)));
      const baseScore = 500;
      const streakBonus = Math.min(player.streak * 50, 250);
      points = baseScore + speedScore + streakBonus;

      player.streak += 1;
      player.score += points;
    } else {
      player.streak = 0;
      gameStorage.recordMissedQuestion({
        nickname: player.nickname,
        questionId: q.id,
        questionText: q.question,
        topic: q.topic,
        domain: q.domain,
        domainName: q.domainName,
        selectedChoiceId: choiceId,
        correctChoiceId: correctChoice ? correctChoice.id : null,
        explanation: q.explanation,
        funNote: q.funNote,
        cpaccRef: q.cpaccRef
      });
    }

    const answerRecord = {
      choiceId,
      isCorrect,
      points,
      streak: player.streak,
      timeRemaining: room.timeLeft
    };

    room.answersThisRound.set(socket.id, answerRecord);
    player.answers[q.id] = answerRecord;

    if (callback) {
      callback({ success: true, recorded: true });
    }

    io.to(room.pin).emit('answer-submitted-count', {
      answeredCount: room.answersThisRound.size,
      totalPlayers: room.players.size
    });

    if (room.answersThisRound.size >= room.players.size && room.players.size > 0) {
      if (room.timer) clearInterval(room.timer);
      revealRoundResults(room);
    }
  });
}

function emitClassicLeaderboard(room) {
  room.status = 'LEADERBOARD';
  const ranked = Array.from(room.players.values())
    .sort((a, b) => b.score - a.score)
    .map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      score: p.score,
      streak: p.streak,
      rank: idx + 1
    }));
  io.to(room.pin).emit('show-leaderboard', {
    leaderboard: ranked,
    isLastQuestion: room.currentQuestionIndex >= room.questions.length - 1
  });
}

export const classicEngine = {
  start(room) {
    room.currentQuestionIndex = 0;
    startQuestionRound(room);
  },
  nextStage(room) {
    if (room.status === 'REVEAL') {
      emitClassicLeaderboard(room);
    } else if (room.status === 'LEADERBOARD') {
      room.currentQuestionIndex += 1;
      if (room.currentQuestionIndex >= room.questions.length) finishGame(room);
      else startQuestionRound(room);
    }
  },
  onPlayerLeft(room) {
    if (room.status === 'QUESTION' && room.answersThisRound.size >= room.players.size && room.players.size > 0) {
      if (room.timer) clearInterval(room.timer);
      revealRoundResults(room);
    }
  },
  onPlayerRejoined(room, socket) {
    if (room.status !== 'QUESTION') return;
    const q = room.questions[room.currentQuestionIndex];
    if (!q) return;
    socket.emit('question-started', {
      questionIndex: room.currentQuestionIndex,
      totalQuestions: room.questions.length,
      question: sanitizeQuestionForPlayers(q),
      timeLimit: room.timeLeft,
      answeredCount: room.answersThisRound.size,
      totalPlayers: room.players.size
    });
  }
};
