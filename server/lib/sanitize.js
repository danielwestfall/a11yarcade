// Pure helpers: shuffling, round selection and public (answer-free) projections
import { hasActiveBounty } from './bounty.js';

export function shuffleFisherYates(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function sanitizeAvatar(avatar, fallback = '🐱') {
  if (typeof avatar !== 'string') return fallback;
  const trimmed = avatar.trim();
  if (!trimmed || trimmed.length > 16) return fallback;
  return trimmed;
}

export function sanitizePlayerPublic(p, certTrack = 'all', hostSocketId = null) {
  if (!p) return null;
  return {
    id: p.id,
    nickname: p.nickname,
    avatar: p.avatar,
    score: p.score || 0,
    streak: p.streak || 0,
    chips: p.chips ?? 1000,
    distance: p.distance || 0,
    gear: p.currentGear || p.gear || 1,
    inPit: Boolean(p.inPit),
    pitTimeLeft: p.pitTimeLeft || 0,
    finished: Boolean(p.finished),
    finishRank: p.finishRank || null,
    isFrozen: Boolean(p.isFrozen),
    patchesApplied: p.patchesApplied || 0,
    cardsPlaced: p.cardsPlaced || 0,
    damageDealt: p.damageDealt || 0,
    nodesCompleted: p.nodesCompleted || 0,
    isBot: Boolean(p.isBot),
    isHost: Boolean(hostSocketId && p.id === hostSocketId),
    hotSeatStreak: p.hotSeatStreak || 0,
    heldCerts: Array.isArray(p.heldCerts) ? p.heldCerts : [],
    hasBounty: hasActiveBounty(p, certTrack),
    bountiesClaimed: p.bountiesClaimed || 0,
    raidClass: p.raidClass || 'STRIKER',
    healingDone: p.healingDone || 0
  };
}

export function sanitizePlayerList(room) {
  const certTrack = room?.settings?.certTrack || 'all';
  const hostSocketId = room?.hostSocketId || null;
  return Array.from(room.players.values()).map((p) => sanitizePlayerPublic(p, certTrack, hostSocketId));
}

export function selectDiverseRoundQuestions(pool, count) {
  const shuffled = shuffleFisherYates(pool);
  const target = Math.min(Math.max(1, Number(count) || shuffled.length), shuffled.length);
  const picked = [];
  const seenGroups = new Set();
  const deferred = [];

  for (const q of shuffled) {
    const groupKey = q.variant_group_id || q.concept_id || q.id;
    if (!seenGroups.has(groupKey)) {
      seenGroups.add(groupKey);
      picked.push(q);
      if (picked.length >= target) break;
    } else {
      deferred.push(q);
    }
  }
  while (picked.length < target && deferred.length > 0) {
    picked.push(deferred.shift());
  }
  return picked;
}

export function sanitizeQuestionForPlayers(q) {
  return {
    id: q.id,
    domain: q.domain,
    domainName: q.domainName,
    topic: q.topic,
    type: q.type,
    difficulty: q.difficulty,
    question: q.question,
    choices: q.choices.map(c => ({
      id: c.id,
      text: c.text,
      shape: c.shape
    }))
  };
}
