// Saboteur in the Server Room
import { clearRoomTimers, humanPlayers, io, recordHumanGame, rooms } from '../rooms.js';
import { isValidChoiceId, safeAck } from '../lib/security.js';
import { questionBank } from '../banks.js';
import { sanitizeQuestionForPlayers } from '../lib/sanitize.js';


function pushTerminalLog(room, entry) {
  room.saboteur.terminalLogs.push(entry);
  if (room.saboteur.terminalLogs.length > 50) room.saboteur.terminalLogs = room.saboteur.terminalLogs.slice(-50);
}

// ========================================================
// ========= SABOTEUR IN THE SERVER ROOM ENGINE ===========
// ========================================================

function getSaboteurPublicTelemetry(room) {
  return {
    compliancePercent: room.saboteur.compliancePercent,
    serverTimeLeft: room.saboteur.serverTimeLeft,
    totalTime: room.saboteur.totalTime,
    subsystems: room.saboteur.subsystems,
    terminalLogs: room.saboteur.terminalLogs.slice(-10),
    players: Array.from(room.players.values()).map(p => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      score: p.score,
      patchesApplied: p.patchesApplied,
      isFrozen: p.isFrozen
    }))
  };
}

function startSaboteurGame(room) {
  if (room.timer) clearInterval(room.timer);

  // AI cadets can't sabotage or vote, so the secret role always goes to a human
  const playerList = humanPlayers(room);
  if (playerList.length === 0) return;

  // Secret role assignment: exactly 1 Saboteur
  const sabIndex = Math.floor(Math.random() * playerList.length);
  const sabPlayer = playerList[sabIndex];
  room.saboteur.saboteurId = sabPlayer.id;

  room.players.forEach(p => {
    p.isSaboteur = (p.id === sabPlayer.id);
    p.ap = 0;
    p.isFrozen = false;
    p.patchesApplied = 0;
    p.recentAnswers = [];
    p.currentSabQuestion = null;

    io.to(p.id).emit('sab-role-assigned', {
      isSaboteur: p.isSaboteur,
      saboteurName: p.isSaboteur ? p.nickname : null
    });
  });

  room.status = 'SAB_DRILL';
  room.saboteur.compliancePercent = 0;
  room.saboteur.serverTimeLeft = room.settings.timeLimit > 30 ? room.settings.timeLimit : 180;
  room.saboteur.totalTime = room.saboteur.serverTimeLeft;
  room.saboteur.terminalLogs = [
    { text: '🖥️ System Boot: Corporate Accessibility Subsystems Online.', type: 'info', timestamp: Date.now() },
    { text: '⚠️ Threat Warning: Saboteur detected on internal network.', type: 'alarm', timestamp: Date.now() }
  ];

  io.to(room.pin).emit('sab-game-started', getSaboteurPublicTelemetry(room));

  // Master server countdown clock
  room.timer = setInterval(() => {
    if (room.status === 'SAB_STANDUP') return; // Standup has its own timer

    room.saboteur.serverTimeLeft -= 1;
    io.to(room.pin).emit('sab-timer-tick', {
      timeLeft: room.saboteur.serverTimeLeft,
      compliancePercent: room.saboteur.compliancePercent
    });

    if (room.saboteur.serverTimeLeft <= 0) {
      clearInterval(room.timer);
      finishSaboteurGame(room, 'SABOTEUR_TIMEOUT', 'The server deadline expired before 100% compliance was reached! The Saboteur wins.');
    }
  }, 1000);
}

function settleEmergencyStandup(room) {
  if (room.saboteur.standupTimer) {
    clearInterval(room.saboteur.standupTimer);
    room.saboteur.standupTimer = null;
  }
  if (!room.saboteur.activeStandup) return;

  const votes = room.saboteur.activeStandup.votes;
  const voteCounts = Object.create(null);
  votes.forEach(suspectId => {
    const candidate = typeof suspectId === 'string' && suspectId !== 'SKIP' ? room.players.get(suspectId) : null;
    if (candidate && !candidate.isFrozen) {
      voteCounts[suspectId] = (voteCounts[suspectId] || 0) + 1;
    }
  });

  let topSuspectId = null;
  let maxVotes = 0;
  let isTie = false;

  Object.entries(voteCounts).forEach(([suspectId, count]) => {
    if (count > maxVotes) {
      maxVotes = count;
      topSuspectId = suspectId;
      isTie = false;
    } else if (count === maxVotes) {
      isTie = true;
    }
  });

  const ejectedPlayer = (!isTie && topSuspectId) ? room.players.get(topSuspectId) : null;

  if (ejectedPlayer) {
    ejectedPlayer.isFrozen = true;
    const wasSaboteur = !!ejectedPlayer.isSaboteur;

    if (wasSaboteur) {
      finishSaboteurGame(room, 'AUDITORS_VOTED_SABOTEUR', `The Auditors successfully identified and ejected the Saboteur (${ejectedPlayer.nickname})!`);
      return;
    } else {
      pushTerminalLog(room, {
        text: `❌ ${ejectedPlayer.nickname} was ejected, but was an INNOCENT AUDITOR!`,
        type: 'alarm',
        timestamp: Date.now()
      });

      io.to(room.pin).emit('sab-standup-settled', {
        ejectedNickname: ejectedPlayer.nickname,
        ejectedAvatar: ejectedPlayer.avatar,
        wasSaboteur: false,
        message: `${ejectedPlayer.nickname} was ejected, but was an innocent compliance auditor! The Saboteur remains active.`
      });
    }
  } else {
    io.to(room.pin).emit('sab-standup-settled', {
      ejectedNickname: null,
      wasSaboteur: false,
      message: 'No consensus reached. No player was ejected from the server room.'
    });
  }

  room.saboteur.activeStandup = null;
  room.status = 'SAB_DRILL';

  if (room.saboteur.standupResumeTimeout) clearTimeout(room.saboteur.standupResumeTimeout);
  room.saboteur.standupResumeTimeout = setTimeout(() => {
    room.saboteur.standupResumeTimeout = null;
    if (room.status === 'SAB_DRILL') {
      io.to(room.pin).emit('sab-resume-drill', getSaboteurPublicTelemetry(room));
    }
  }, 4000);
}

function finishSaboteurGame(room, outcome, reason) {
  if (room.status === 'SAB_PODIUM') return;
  clearRoomTimers(room);
  room.status = 'SAB_PODIUM';

  const sabPlayer = Array.from(room.players.values()).find(p => p.isSaboteur);

  const ranked = Array.from(room.players.values())
    .sort((a, b) => b.score - a.score)
    .map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      score: p.score,
      patchesApplied: p.patchesApplied,
      isSaboteur: p.isSaboteur,
      rank: idx + 1
    }));

  recordHumanGame(room, ranked, room.saboteur.compliancePercent);

  io.to(room.pin).emit('sab-game-finished', {
    outcome,
    reason,
    saboteurNickname: sabPlayer?.nickname,
    saboteurAvatar: sabPlayer?.avatar,
    allPlayers: ranked
  });
}

export function registerSaboteurHandlers(socket) {
  socket.on('sab-request-question', (callback) => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'SABOTEUR' || room.status !== 'SAB_DRILL') return;

    const player = room.players.get(socket.id);
    if (!player || player.isFrozen) return;

    if (player.currentSabQuestion) {
      const activeQ = player.currentSabQuestion;
      const apReward = activeQ.difficulty === 'hard' ? 3 : activeQ.difficulty === 'medium' ? 2 : 1;
      const payload = {
        question: sanitizeQuestionForPlayers(activeQ),
        apReward,
        currentAP: player.ap
      };
      safeAck(callback, payload);
      return;
    }

    const pool = (room.saboteur.questionPool && room.saboteur.questionPool.length > 0)
      ? room.saboteur.questionPool
      : questionBank;
    const randomQ = pool[Math.floor(Math.random() * pool.length)];
    if (!randomQ) return;
    player.currentSabQuestion = randomQ;
    player.sabQuestionServedAt = Date.now();

    const apReward = randomQ.difficulty === 'hard' ? 3 : randomQ.difficulty === 'medium' ? 2 : 1;

    const payload = {
      question: sanitizeQuestionForPlayers(randomQ),
      apReward,
      currentAP: player.ap
    };

    safeAck(callback, payload);
  });

  socket.on('sab-submit-answer', (rawPayload, callback) => {
    const { choiceId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'SABOTEUR' || room.status !== 'SAB_DRILL') return;

    const player = room.players.get(socket.id);
    if (!player || player.isFrozen || !player.currentSabQuestion) return;

    const q = player.currentSabQuestion;
    if (!isValidChoiceId(q, choiceId)) {
      return safeAck(callback, { success: false, error: 'Invalid choice.' });
    }
    // Pacing: no human reads and answers a drill in < 1.5s; blocks scripted AP farming
    if (player.sabQuestionServedAt && Date.now() - player.sabQuestionServedAt < 1500) {
      return safeAck(callback, { success: false, error: 'Too fast — read the question first.' });
    }
    const correctChoice = q.choices.find(c => c.isCorrect);
    const isCorrect = Boolean(correctChoice && correctChoice.id === choiceId);

    const apReward = q.difficulty === 'hard' ? 3 : q.difficulty === 'medium' ? 2 : 1;
    const points = q.difficulty === 'hard' ? 250 : q.difficulty === 'medium' ? 150 : 100;

    if (isCorrect) {
      player.ap += apReward;
      player.score += points;
      player.streak += 1;
    } else {
      player.streak = 0;
    }

    player.recentAnswers.push({ isCorrect, timestamp: Date.now() });
    if (player.recentAnswers.length > 5) player.recentAnswers.shift();
    player.currentSabQuestion = null;

    const res = {
      success: true,
      isCorrect,
      correctChoiceId: correctChoice?.id,
      explanation: q.explanation,
      apEarned: isCorrect ? apReward : 0,
      currentAP: player.ap,
      score: player.score
    };

    if (callback) callback(res);
  });

  socket.on('sab-apply-patch', (rawPayload, callback) => {
    const { subsystemId, isSabotage } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'SABOTEUR' || room.status !== 'SAB_DRILL') return;

    const player = room.players.get(socket.id);
    if (!player || player.isFrozen) return;

    if (player.ap < 2) {
      return safeAck(callback, { success: false, error: 'Insufficient AP! Need 2 AP to apply a patch.' });
    }

    player.ap -= 2;
    const subsystem = room.saboteur.subsystems.find(s => s.id === subsystemId) || room.saboteur.subsystems[0];

    if (isSabotage && player.isSaboteur) {
      // Sabotage Glitch Exploit
      room.saboteur.compliancePercent = Math.max(0, room.saboteur.compliancePercent - 5);
      if (subsystem) subsystem.progress = Math.max(0, subsystem.progress - 5);

      pushTerminalLog(room, {
        text: `⚠️ [INTEGRITY CORRUPTED] Critical glitch injected into ${subsystem?.name || 'Subsystem'} (-5% Compliance)`,
        type: 'glitch',
        timestamp: Date.now()
      });

      safeAck(callback, { success: true, action: 'SABOTAGE', remainingAP: player.ap });
    } else {
      // Legitimate Patch
      player.patchesApplied += 1;
      player.score += 75;
      room.saboteur.compliancePercent = Math.min(100, room.saboteur.compliancePercent + 5);
      if (subsystem) subsystem.progress = Math.min(100, subsystem.progress + 20);

      pushTerminalLog(room, {
        text: `✓ ${player.nickname} patched ${subsystem?.name || 'Subsystem'} (+5% Compliance)`,
        type: 'patch',
        timestamp: Date.now()
      });

      safeAck(callback, { success: true, action: 'PATCH', remainingAP: player.ap });
    }

    io.to(room.pin).emit('sab-telemetry-update', getSaboteurPublicTelemetry(room));

    // Check 100% compliance win condition
    if (room.saboteur.compliancePercent >= 100) {
      finishSaboteurGame(room, 'AUDITORS_COMPLIANCE', '100% Subsystem Compliance Achieved! The Auditors secured the infrastructure!');
    }
  });

  socket.on('sab-run-audit-ping', (rawPayload, callback) => {
    const { targetPlayerId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'SABOTEUR' || room.status !== 'SAB_DRILL') return;

    const player = room.players.get(socket.id);
    if (!player || player.isFrozen) return;

    if (player.ap < 3) {
      return callback && callback({ success: false, error: 'Insufficient AP! Need 3 AP to run Audit Ping.' });
    }

    const target = room.players.get(targetPlayerId);
    if (!target) {
      return callback && callback({ success: false, error: 'Target player not found.' });
    }

    player.ap -= 3;
    const recent = target.recentAnswers || [];
    const correctCount = recent.filter(a => a.isCorrect).length;
    const accuracy = recent.length > 0 ? Math.round((correctCount / recent.length) * 100) : 100;

    let suspicion = 'LOW';
    if (recent.length >= 2) {
      if (accuracy <= 33) suspicion = 'HIGH';
      else if (accuracy <= 66) suspicion = 'MEDIUM';
    }

    pushTerminalLog(room, {
      text: `📡 Audit Ping pinged ${target.nickname}: Accuracy Log ${accuracy}% (${suspicion} Suspicion)`,
      type: 'audit',
      timestamp: Date.now()
    });

    if (callback) {
      callback({
        success: true,
        targetNickname: target.nickname,
        targetAvatar: target.avatar,
        answersCount: recent.length,
        accuracy,
        suspicion,
        remainingAP: player.ap
      });
    }

    io.to(room.pin).emit('sab-telemetry-update', getSaboteurPublicTelemetry(room));
  });

  socket.on('sab-call-standup', (callback) => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'SABOTEUR' || room.status !== 'SAB_DRILL') return;

    const player = room.players.get(socket.id);
    if (!player || player.isFrozen) return;

    if (player.ap < 4) {
      return callback && callback({ success: false, error: 'Insufficient AP! Need 4 AP to call Emergency Standup.' });
    }

    player.ap -= 4;
    room.status = 'SAB_STANDUP';

    room.saboteur.activeStandup = {
      initiatorId: player.id,
      initiatorNickname: player.nickname,
      timeLeft: 45,
      votes: new Map()
    };

    pushTerminalLog(room, {
      text: `🚨 ${player.nickname} TRIGGERED AN EMERGENCY COMPLIANCE STANDUP!`,
      type: 'alarm',
      timestamp: Date.now()
    });

    io.to(room.pin).emit('sab-emergency-standup', {
      initiatorNickname: player.nickname,
      timeLeft: 45,
      players: Array.from(room.players.values()).filter(p => !p.isFrozen).map(p => ({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        patchesApplied: p.patchesApplied
      }))
    });

    if (callback) callback({ success: true, remainingAP: player.ap });

    // Standup 45s countdown timer
    if (room.saboteur.standupTimer) clearInterval(room.saboteur.standupTimer);
    room.saboteur.standupTimer = setInterval(() => {
      if (!room.saboteur.activeStandup) {
        clearInterval(room.saboteur.standupTimer);
        return;
      }

      room.saboteur.activeStandup.timeLeft -= 1;
      io.to(room.pin).emit('sab-standup-tick', { timeLeft: room.saboteur.activeStandup.timeLeft });

      if (room.saboteur.activeStandup.timeLeft <= 0) {
        clearInterval(room.saboteur.standupTimer);
        settleEmergencyStandup(room);
      }
    }, 1000);
  });

  socket.on('sab-cast-vote', (rawPayload, callback) => {
    const { suspectId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.status !== 'SAB_STANDUP' || !room.saboteur.activeStandup) return;

    const player = room.players.get(socket.id);
    if (!player || player.isFrozen) return;

    room.saboteur.activeStandup.votes.set(socket.id, suspectId);
    safeAck(callback, { success: true });

    // Settle once every non-frozen human has voted
    const activeCount = humanPlayers(room).filter(p => !p.isFrozen).length;
    if (activeCount > 0 && room.saboteur.activeStandup.votes.size >= activeCount) {
      settleEmergencyStandup(room);
    }
  });
}

export const saboteurEngine = {
  start(room) {
    startSaboteurGame(room);
  },
  onPlayerRejoined(room, socket, player) {
    // Secret role is only ever sent privately; resend it so a reconnecting player keeps their role UI
    if (!player || room.status === 'SAB_PODIUM' || room.status === 'LOBBY') return;
    socket.emit('sab-role-assigned', {
      isSaboteur: Boolean(player.isSaboteur),
      saboteurName: player.isSaboteur ? player.nickname : null
    });
  }
};
