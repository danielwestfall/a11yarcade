// The Boundary Line Brawl
import { boundaryCardsBank } from '../banks.js';
import { io, recordHumanGame, rooms, scheduleBotTimer } from '../rooms.js';
import { safeAck } from '../lib/security.js';
import { awardDirectBounty, evaluatePodiumBounties } from '../lib/bounty.js';


// ========================================================
// ========= THE BOUNDARY LINE BRAWL ENGINE ===============
// ========================================================

function startBoundaryBrawlGame(room) {
  if (room.timer) clearInterval(room.timer);

  room.status = 'BB_SCRAMBLE';
  room.boundaryBrawl.stage = 'BB_SCRAMBLE';
  room.boundaryBrawl.timeLeft = typeof room.settings.timeLimit === 'number' && room.settings.timeLimit > 20
    ? room.settings.timeLimit
    : 75;

  const sanitizedCards = room.boundaryBrawl.cards.map(c => ({
    id: c.id,
    title: c.title,
    domain: c.domain,
    domainName: c.domainName,
    description: c.description
  }));

  io.to(room.pin).emit('bb-game-started', {
    cards: sanitizedCards,
    placements: Array.from(room.boundaryBrawl.placements.values()),
    timeLeft: room.boundaryBrawl.timeLeft,
    totalTime: room.boundaryBrawl.totalTime
  });

  room.timer = setInterval(() => {
    room.boundaryBrawl.timeLeft -= 1;
    io.to(room.pin).emit('bb-timer-tick', { timeLeft: room.boundaryBrawl.timeLeft });

    if (room.boundaryBrawl.timeLeft <= 0) {
      clearInterval(room.timer);
      transitionToBoundaryChallengeStage(room);
    }
  }, 1000);
}

function transitionToBoundaryChallengeStage(room) {
  if (room.timer) clearInterval(room.timer);
  room.status = 'BB_CHALLENGE';
  room.boundaryBrawl.stage = 'BB_CHALLENGE';

  io.to(room.pin).emit('bb-scramble-ended', {
    placements: Array.from(room.boundaryBrawl.placements.values()),
    message: 'Placement scramble concluded! The Brawl begins. Slap a Challenge on any card to start a CPACC debate!'
  });
}

const isNeutral = (p, challenge) => p.id !== challenge.challenger?.id && p.id !== challenge.defender?.id;
const neutralHumanVoters = (room, challenge) => Array.from(room.players.values()).filter(p => !p.isBot && isNeutral(p, challenge));

function settleBoundaryChallenge(room) {
  const challenge = room.boundaryBrawl.activeChallenge;
  if (!challenge) return;

  const card = room.boundaryBrawl.cards.find(c => c.id === challenge.cardId) || boundaryCardsBank.find(c => c.id === challenge.cardId);
  const placement = room.boundaryBrawl.placements.get(challenge.cardId);

  const upCount = challenge.thumbsUp.size;
  const downCount = challenge.thumbsDown.size;
  // Neutral eligible human voters (exclude challenger, defender and AI cadets)
  const eligibleVoters = neutralHumanVoters(room, challenge).length;

  let arbiterVerdict = false;
  let defenderWasCorrect = Boolean(placement && card && placement.quadrant === card.quadrant);
  let roomOverthrew = downCount > upCount;

  // 2-Player IAAP Arbiter Tiebreaker: when no neutral jury exists and no jury votes were cast,
  // judge directly against the official IAAP BoK quadrant!
  if (eligibleVoters === 0 && upCount === 0 && downCount === 0 && card && placement) {
    arbiterVerdict = true;
    roomOverthrew = !defenderWasCorrect;
  }

  if (roomOverthrew) {
    const challengerPlayer = room.players.get(challenge.challenger.id);
    const defenderPlayerObj = room.players.get(challenge.defender.id);
    if (challengerPlayer) {
      challengerPlayer.score += arbiterVerdict ? 200 : 150;
      challengerPlayer.challengesWon = (challengerPlayer.challengesWon || 0) + 1;
      awardDirectBounty(room, challengerPlayer, defenderPlayerObj, {
        bonusPoints: 150,
        reason: 'Overthrew a Certified Champion in Boundary Brawl!'
      });
    }
    for (const vid of challenge.thumbsDown) {
      const v = room.players.get(vid);
      if (v) v.score += 50;
    }

    if (placement && card) {
      placement.quadrant = card.quadrant;
      placement.x = card.xPlacement;
      placement.y = card.yPlacement;
      placement.isVerified = true;
      placement.placedBy = challenge.challenger; // Claimed by challenger!
    }
  } else {
    const defenderPlayer = room.players.get(challenge.defender.id);
    if (defenderPlayer) {
      defenderPlayer.score += arbiterVerdict ? 150 : 200;
    }
    for (const vid of challenge.thumbsUp) {
      const v = room.players.get(vid);
      if (v) v.score += 50;
    }
    if (placement) {
      placement.isVerified = true;
    }
  }

  io.to(room.pin).emit('bb-challenge-settled', {
    winner: roomOverthrew ? 'CHALLENGER' : 'DEFENDER',
    arbiterVerdict,
    defenderWasCorrect,
    cardId: challenge.cardId,
    cardTitle: challenge.cardTitle,
    challenger: challenge.challenger,
    defender: challenge.defender,
    thumbsUpCount: upCount,
    thumbsDownCount: downCount,
    correctQuadrant: card?.quadrant,
    correctQuadrantName: card?.quadrantName,
    officialX: card?.xPlacement,
    officialY: card?.yPlacement,
    rationale: card?.rationale,
    cpaccRef: card?.cpaccRef,
    updatedPlacements: Array.from(room.boundaryBrawl.placements.values()),
    playerScores: Array.from(room.players.values()).map(p => ({ id: p.id, nickname: p.nickname, score: p.score }))
  });

  room.boundaryBrawl.settledChallenges.push({
    cardId: challenge.cardId,
    winner: roomOverthrew ? 'CHALLENGER' : 'DEFENDER',
    timestamp: Date.now()
  });

  room.boundaryBrawl.activeChallenge = null;
}

function finishBoundaryBrawlGame(room) {
  if (room.timer) clearInterval(room.timer);
  if (room.boundaryBrawl.activeChallenge?.timer) {
    clearInterval(room.boundaryBrawl.activeChallenge.timer);
  }
  room.status = 'BB_PODIUM';
  room.boundaryBrawl.stage = 'BB_PODIUM';

  const ranked = Array.from(room.players.values())
    .sort((a, b) => b.score - a.score)
    .map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      score: p.score,
      cardsPlaced: p.cardsPlaced || 0,
      challengesWon: p.challengesWon || 0,
      bountiesClaimed: p.bountiesClaimed || 0,
      rank: idx + 1
    }));

  const bountyOutcomes = evaluatePodiumBounties(room, ranked, { bonusPoints: 150 });
  recordHumanGame(room, ranked, room.boundaryBrawl.cards.length);

  io.to(room.pin).emit('bb-game-finished', {
    podium: ranked.slice(0, 3),
    allPlayers: ranked,
    finalPlacements: Array.from(room.boundaryBrawl.placements.values()),
    ...bountyOutcomes
  });
}

export function registerBoundaryBrawlHandlers(socket) {
  socket.on('bb-place-card', (rawPayload, callback) => {
    const { cardId, quadrant, x, y } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'BOUNDARY_BRAWL') return;
    if (room.status !== 'BB_SCRAMBLE' && room.status !== 'BB_CHALLENGE') {
      return safeAck(callback, { success: false, error: 'Card placement is only allowed during active Brawl phases.' });
    }

    if (room.boundaryBrawl.activeChallenge && room.boundaryBrawl.activeChallenge.cardId === cardId) {
      return safeAck(callback, { success: false, error: 'Card is currently locked in an active challenge debate!' });
    }

    const player = room.players.get(socket.id);
    if (!player) return;

    const card = room.boundaryBrawl.cards.find(c => c.id === cardId);
    if (!card) {
      return safeAck(callback, { success: false, error: 'Card is not in the active deck.' });
    }
    if (room.boundaryBrawl.placements.get(cardId)?.isVerified) {
      return safeAck(callback, { success: false, error: 'This card has been verified and is locked.' });
    }

    const clampedX = typeof x === 'number' ? Math.max(5, Math.min(95, Math.round(x))) : 50;
    const clampedY = typeof y === 'number' ? Math.max(5, Math.min(95, Math.round(y))) : 50;

    const isFirstPlacement = !room.boundaryBrawl.placements.has(cardId);
    if (isFirstPlacement) {
      player.cardsPlaced = (player.cardsPlaced || 0) + 1;
      player.score += 50; // Placement reward
    }

    const placement = {
      cardId,
      title: card.title,
      description: card.description,
      domain: card.domain,
      domainName: card.domainName,
      quadrant: ['Q1', 'Q2', 'Q3', 'Q4'].includes(quadrant) ? quadrant : 'Q1',
      x: clampedX,
      y: clampedY,
      placedBy: {
        id: player.id,
        nickname: player.nickname,
        avatar: player.avatar
      },
      isVerified: false,
      timestamp: Date.now()
    };

    room.boundaryBrawl.placements.set(cardId, placement);

    io.to(room.pin).emit('bb-card-moved', {
      placement,
      placements: Array.from(room.boundaryBrawl.placements.values()),
      playerScores: Array.from(room.players.values()).map(p => ({ id: p.id, nickname: p.nickname, score: p.score }))
    });

    safeAck(callback, { success: true, placement });
  });

  socket.on('bb-challenge-card', (rawPayload, callback) => {
    const { cardId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'BOUNDARY_BRAWL') return;
    if (room.status !== 'BB_CHALLENGE' && room.status !== 'BB_SCRAMBLE') {
      return safeAck(callback, { success: false, error: 'Challenges are not active right now.' });
    }

    if (room.boundaryBrawl.activeChallenge) {
      return safeAck(callback, { success: false, error: 'A debate challenge is already active in the arena!' });
    }

    const placement = room.boundaryBrawl.placements.get(cardId);
    if (!placement) {
      return safeAck(callback, { success: false, error: 'This card has not been placed on the matrix yet!' });
    }
    if (placement.isVerified) {
      return safeAck(callback, { success: false, error: 'This card has already been verified and settled!' });
    }

    const challenger = room.players.get(socket.id);
    if (!challenger) return;

    if (placement.placedBy.id === challenger.id) {
      return safeAck(callback, { success: false, error: 'You cannot challenge your own card placement!' });
    }

    const card = room.boundaryBrawl.cards.find(c => c.id === cardId);
    if (!card) return;

    challenger.challengesInitiated = (challenger.challengesInitiated || 0) + 1;

    const challenge = {
      cardId,
      cardTitle: card.title,
      cardDescription: card.description,
      currentQuadrant: placement.quadrant,
      challenger: {
        id: challenger.id,
        nickname: challenger.nickname,
        avatar: challenger.avatar
      },
      defender: placement.placedBy,
      thumbsUp: new Set(),   // Defend placement
      thumbsDown: new Set(), // Overthrow placement
      timeLeft: 20
    };

    room.boundaryBrawl.activeChallenge = challenge;

    io.to(room.pin).emit('bb-challenge-started', {
      challenge: {
        cardId: challenge.cardId,
        cardTitle: challenge.cardTitle,
        cardDescription: challenge.cardDescription,
        currentQuadrant: challenge.currentQuadrant,
        challenger: challenge.challenger,
        defender: challenge.defender,
        timeLeft: 20,
        thumbsUpCount: 0,
        thumbsDownCount: 0
      }
    });

    if (callback) callback({ success: true });

    challenge.timer = setInterval(() => {
      challenge.timeLeft -= 1;
      io.to(room.pin).emit('bb-challenge-tick', { timeLeft: challenge.timeLeft });

      if (challenge.timeLeft <= 0) {
        clearInterval(challenge.timer);
        settleBoundaryChallenge(room);
      }
    }, 1000);

    // AI cadets vote only when neutral humans also vote, so a 2-human duel still goes to the IAAP Arbiter tiebreaker
    const botVoters = neutralHumanVoters(room, challenge).length > 0
      ? Array.from(room.players.values()).filter(p => p.isBot && isNeutral(p, challenge))
      : [];
    botVoters.forEach((bot, idx) => {
      scheduleBotTimer(room, () => {
        const active = room.boundaryBrawl.activeChallenge;
        if (!active || active.cardId !== challenge.cardId) return;
        const cardObj = room.boundaryBrawl.cards.find(c => c.id === active.cardId);
        const placedObj = room.boundaryBrawl.placements.get(active.cardId);
        const isAccuratePlacement = Boolean(cardObj && placedObj && placedObj.quadrant === cardObj.quadrant);
        const botSeesTruth = Math.random() < (bot.botAccuracy || 0.72);
        const voteUp = botSeesTruth ? isAccuratePlacement : !isAccuratePlacement;
        if (voteUp) {
          active.thumbsUp.add(bot.id);
          active.thumbsDown.delete(bot.id);
        } else {
          active.thumbsDown.add(bot.id);
          active.thumbsUp.delete(bot.id);
        }
        io.to(room.pin).emit('bb-vote-update', {
          thumbsUpCount: active.thumbsUp.size,
          thumbsDownCount: active.thumbsDown.size
        });
      }, 1400 + idx * 900);
    });
  });

  socket.on('bb-cast-emoji-vote', (rawPayload, callback) => {
    const { vote } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'BOUNDARY_BRAWL') return;
    if (!room.players.has(socket.id)) {
      return safeAck(callback, { success: false, error: 'Only active players can vote on debates.' });
    }

    const challenge = room.boundaryBrawl.activeChallenge;
    if (!challenge) {
      return safeAck(callback, { success: false, error: 'No active challenge debate right now.' });
    }
    if (socket.id === challenge.challenger?.id || socket.id === challenge.defender?.id) {
      return safeAck(callback, { success: false, error: 'Challenger and defender cannot vote on their own debate.' });
    }

    if (vote === 'UP') {
      challenge.thumbsUp.add(socket.id);
      challenge.thumbsDown.delete(socket.id);
    } else if (vote === 'DOWN') {
      challenge.thumbsDown.add(socket.id);
      challenge.thumbsUp.delete(socket.id);
    } else {
      return safeAck(callback, { success: false, error: 'Invalid vote choice.' });
    }

    io.to(room.pin).emit('bb-vote-update', {
      thumbsUpCount: challenge.thumbsUp.size,
      thumbsDownCount: challenge.thumbsDown.size
    });

    safeAck(callback, { success: true, vote });
  });
}

export const boundaryBrawlEngine = {
  start(room) {
    startBoundaryBrawlGame(room);
  },
  nextStage(room) {
    if (room.boundaryBrawl.stage === 'BB_SCRAMBLE') {
      if (room.timer) clearInterval(room.timer);
      transitionToBoundaryChallengeStage(room);
    } else if (room.boundaryBrawl.stage === 'BB_CHALLENGE') {
      finishBoundaryBrawlGame(room);
    }
  }
};
