// Grand Prix: Apex Gambler
import { allHumansFinished, clearRoomTimers, io, recordHumanGame, rooms } from '../rooms.js';
import { gameStorage } from '../storage.js';
import { isValidChoiceId, safeAck } from '../lib/security.js';
import { questionBank } from '../banks.js';
import { sanitizeQuestionForPlayers } from '../lib/sanitize.js';


// ========================================================
// ============ GRAND PRIX: APEX GAMBLER ENGINE ===========
// ========================================================

function startGrandPrixRace(room) {
  room.status = 'GP_RACING';
  room.grandPrix.finishedCount = 0;
  room.grandPrix.podium = [];

  // Reset player distances and stats
  for (const p of room.players.values()) {
    p.distance = 0;
    p.gear = 1;
    p.streak = 0;
    p.inPit = false;
    p.pitTimeLeft = 0;
    if (p.pitTimer) clearInterval(p.pitTimer);
    p.questionsAnswered = 0;
    p.answeredQuestionIds = [];
    p.currentQuestion = null;
    p.finished = false;
    p.finishRank = null;
  }

  io.to(room.pin).emit('gp-race-started', {
    targetDistance: room.settings.targetDistance || 100,
    totalQuestions: room.settings.questionCount || 10,
    hazards: [
      { atMeter: 25, type: 'HAIRPIN', name: 'Hairpin Turn', rule: '3rd Gear Locked' },
      { atMeter: 50, type: 'SLIPSTREAM', name: 'Slipstream Zone', rule: '1.5x Reward within 15m of leader' },
      { atMeter: 80, type: 'FINAL_STRETCH', name: 'Final Straightaway', rule: 'Pit Stop Disabled' }
    ]
  });

  broadcastGrandPrixTelemetry(room, '🚦 The green flag has dropped! Choose your starting Gear!');
}

function broadcastGrandPrixTelemetry(room, commentary = '') {
  const playersList = Array.from(room.players.values())
    .sort((a, b) => b.distance - a.distance)
    .map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      distance: p.distance,
      rank: idx + 1,
      gear: p.currentGear,
      streak: p.streak,
      inPit: p.inPit,
      pitTimeLeft: p.pitTimeLeft,
      finished: p.finished,
      questionsAnswered: p.questionsAnswered
    }));

  io.to(room.pin).emit('gp-telemetry-update', {
    players: playersList,
    raceLeaderId: playersList[0]?.id || null,
    commentary,
    allFinished: room.grandPrix.finishedCount >= room.players.size
  });
}

function finishGrandPrixRace(room) {
  if (room.status === 'GP_PODIUM') return;
  clearRoomTimers(room);
  room.status = 'GP_PODIUM';
  const ranked = Array.from(room.players.values())
    .sort((a, b) => {
      if (a.finishRank && b.finishRank) return a.finishRank - b.finishRank;
      if (a.finishRank) return -1;
      if (b.finishRank) return 1;
      return b.distance - a.distance;
    })
    .map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      distance: p.distance,
      rank: idx + 1,
      questionsAnswered: p.questionsAnswered
    }));

  recordHumanGame(room, ranked, room.settings.questionCount || 10);

  io.to(room.pin).emit('gp-race-finished', {
    podium: ranked.slice(0, 3),
    allPlayers: ranked
  });
}

export function registerGrandPrixHandlers(socket) {
  socket.on('gp-select-gear', (rawPayload, callback) => {
    const { gear } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.status !== 'GP_RACING') return;

    const player = room.players.get(socket.id);
    if (!player || player.finished) return;

    if (player.inPit) {
      return safeAck(callback, { success: false, error: `In Pit Stop! Wait ${player.pitTimeLeft}s` });
    }

    if (player.currentQuestion) {
      return safeAck(callback, { success: false, error: 'Finish or Pit Stop your active question before shifting gears!' });
    }

    const gearNum = Math.min(3, Math.max(1, parseInt(gear, 10) || 1));

    // Check Hairpin Turn (Meter 25 to 35): 3rd Gear is locked
    if (player.distance >= 25 && player.distance < 35 && gearNum === 3) {
      return safeAck(callback, { success: false, error: '⚠️ Hairpin Turn! 3rd Gear is locked out (Max 2nd Gear).' });
    }

    const difficultyTarget = gearNum === 1 ? 'easy' : gearNum === 2 ? 'medium' : 'hard';
    const gpPool = (room.grandPrix.questionPool && room.grandPrix.questionPool.length > 0)
      ? room.grandPrix.questionPool
      : questionBank;

    // Find question matching difficulty not yet answered by this player
    let candidateQuestions = gpPool.filter(
      q => q.difficulty === difficultyTarget && !player.answeredQuestionIds.includes(q.id)
    );

    // Fallback if difficulty exhausted
    if (candidateQuestions.length === 0) {
      candidateQuestions = gpPool.filter(
        q => !player.answeredQuestionIds.includes(q.id)
      );
    }
    // Loop over if all exhausted
    if (candidateQuestions.length === 0) {
      candidateQuestions = gpPool;
    }

    const chosenQuestion = candidateQuestions[Math.floor(Math.random() * candidateQuestions.length)];
    if (!chosenQuestion) {
      return safeAck(callback, { success: false, error: 'No questions available for this race.' });
    }
    player.currentQuestion = chosenQuestion;
    player.currentGear = gearNum;

    safeAck(callback, { success: true, gear: gearNum });

    socket.emit('gp-question-served', {
      question: sanitizeQuestionForPlayers(chosenQuestion),
      gear: gearNum,
      timeLimit: 60,
      allowPitStop: player.distance < 80 // Meter 80+ disables Pit Stop
    });
  });

  socket.on('gp-submit-answer', (rawPayload, callback) => {
    const { choiceId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.status !== 'GP_RACING') return;

    const player = room.players.get(socket.id);
    if (!player || player.finished || !player.currentQuestion) return;

    const q = player.currentQuestion;
    if (!isValidChoiceId(q, choiceId)) {
      return safeAck(callback, { success: false, error: 'Invalid choice.' });
    }
    const correctChoice = q.choices.find(c => c.isCorrect);
    const isCorrect = Boolean(correctChoice && correctChoice.id === choiceId);

    // Gear distance matrix:
    // Gear 1: +10 / -10
    // Gear 2: +25 / -25
    // Gear 3: +50 / -50
    const baseReward = player.currentGear === 1 ? 10 : player.currentGear === 2 ? 25 : 50;
    let delta = isCorrect ? baseReward : -baseReward;

    // Slipstream Bonus: at Meter 50+, if within 15m of leader
    const currentLeaderDist = Math.max(...Array.from(room.players.values()).map(p => p.distance));
    let slipstreamTriggered = false;
    if (isCorrect && player.distance >= 50 && (currentLeaderDist - player.distance <= 15) && (currentLeaderDist - player.distance > 0)) {
      delta = Math.round(delta * 1.5);
      slipstreamTriggered = true;
    }

    // Drift Streak: 3 consecutive correct = +10m Drafting Boost
    let driftTriggered = false;
    if (isCorrect) {
      player.streak += 1;
      if (player.streak % 3 === 0) {
        delta += 10;
        driftTriggered = true;
      }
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

    player.distance = Math.max(0, player.distance + delta);
    player.questionsAnswered += 1;
    player.answeredQuestionIds.push(q.id);
    player.currentQuestion = null;

    // Build ticker commentary
    const gearOrdinal = player.currentGear === 1 ? '1st' : player.currentGear === 2 ? '2nd' : '3rd';
    let commentary = '';
    if (isCorrect) {
      commentary = `🏎️ ${player.nickname} hit ${gearOrdinal} Gear (+${delta}m)!`;
      if (slipstreamTriggered) commentary += ` 🌪️ Slipstream boost applied!`;
      if (driftTriggered) commentary += ` ⚡ +10m Drift streak boost!`;
    } else {
      commentary = `💥 ${player.nickname} spun out in Gear ${player.currentGear} (${delta}m)!`;
    }

    // Check race completion for this player
    const targetDist = room.settings.targetDistance || 100;
    const maxQ = room.settings.questionCount || 10;
    if (player.distance >= targetDist || player.questionsAnswered >= maxQ) {
      player.finished = true;
      room.grandPrix.finishedCount += 1;
      player.finishRank = room.grandPrix.finishedCount;
      room.grandPrix.podium.push({
        id: player.id,
        nickname: player.nickname,
        avatar: player.avatar,
        distance: player.distance,
        rank: player.finishRank
      });
      commentary = `🏁 ${player.nickname} crossed the finish line in P${player.finishRank}!`;
    }

    safeAck(callback, {
      success: true,
      isCorrect,
      delta,
      newDistance: player.distance,
      streak: player.streak,
      explanation: q.explanation,
      funNote: q.funNote,
      correctChoiceId: correctChoice?.id ?? null,
      finished: player.finished
    });

    broadcastGrandPrixTelemetry(room, commentary);

    // If all players finished or top 3 finished in larger rooms
    if (allHumansFinished(room)) {
      finishGrandPrixRace(room);
    }
  });

  socket.on('gp-pit-stop', (data, callback) => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.status !== 'GP_RACING') return;

    const player = room.players.get(socket.id);
    if (!player || player.finished) return;

    if (player.distance >= 80) {
      return safeAck(callback, { success: false, error: 'Pit Lane is closed on the Final Straightaway (80m+)!' });
    }

    // Freeze times: Gear 1 = 5s, Gear 2 = 10s, Gear 3 = 20s
    const freezeTime = player.currentGear === 1 ? 5 : player.currentGear === 2 ? 10 : 20;
    player.inPit = true;
    player.pitTimeLeft = freezeTime;
    player.currentQuestion = null;

    if (!room.grandPrix.pitTimers) room.grandPrix.pitTimers = new Map();
    const existingPitTimer = room.grandPrix.pitTimers.get(socket.id);
    if (existingPitTimer) clearInterval(existingPitTimer);

    const pitInterval = setInterval(() => {
      if (room.status !== 'GP_RACING' || !room.players.has(socket.id)) {
        clearInterval(pitInterval);
        room.grandPrix.pitTimers.delete(socket.id);
        return;
      }
      player.pitTimeLeft -= 1;
      socket.emit('gp-pit-tick', { pitTimeLeft: player.pitTimeLeft });

      if (player.pitTimeLeft <= 0) {
        clearInterval(pitInterval);
        room.grandPrix.pitTimers.delete(socket.id);
        player.inPit = false;
        socket.emit('gp-pit-complete');
        broadcastGrandPrixTelemetry(room, `🔧 ${player.nickname} exited the Pit Lane and is back on track!`);
      }
    }, 1000);
    room.grandPrix.pitTimers.set(socket.id, pitInterval);

    safeAck(callback, { success: true, freezeTime });

    broadcastGrandPrixTelemetry(room, `🔧 ${player.nickname} pulled into the Pit Lane (Frozen for ${freezeTime}s)!`);
  });
}

export const grandPrixEngine = {
  start(room) {
    startGrandPrixRace(room);
  },
  onPlayerLeft(room) {
    if (room.status !== 'GP_RACING') return;
    broadcastGrandPrixTelemetry(room, `Player left the race.`);
    if (allHumansFinished(room)) finishGrandPrixRace(room);
  }
};
