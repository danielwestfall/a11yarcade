// Certification Bounty ("Giant-Slayer") System for Head-to-Head Modes
// Rewards non-certified learners when they outscore or beat players holding an active IAAP certification.
import { io } from '../rooms.js';

const VALID_CERTS = new Set(['CPACC', 'WAS', 'ADS']);

export function sanitizeHeldCerts(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    const clean = String(item || '').trim().toUpperCase();
    if (VALID_CERTS.has(clean) && !out.includes(clean)) {
      out.push(clean);
    }
  }
  return out;
}

/** True when a human player holds a certification matching the room's active track (or any cert in 'all'). */
export function hasActiveBounty(player, certTrack = 'all') {
  if (!player || player.isBot) return false;
  const certs = Array.isArray(player.heldCerts) ? player.heldCerts : [];
  if (certs.length === 0) return false;
  const track = String(certTrack || 'all').toUpperCase();
  if (track === 'ALL') return true;
  return certs.includes(track);
}

/** Emit a celebratory room-wide Certification Bounty claim banner. */
export function emitBountyClaimed(room, { claimer, champion, bonusAmount, unit = 'pts', reason }) {
  if (!room || !claimer || !champion) return;
  io.to(room.pin).emit('bounty-claimed', {
    claimerId: claimer.id,
    claimerNickname: claimer.nickname,
    claimerAvatar: claimer.avatar,
    championId: champion.id,
    championNickname: champion.nickname,
    championCerts: champion.heldCerts || [],
    bonusAmount,
    unit,
    reason,
    timestamp: Date.now()
  });
}

/**
 * Direct bounty claim (e.g., Boundary Brawl overthrow or Hot Potato delegated solve).
 * Only fires when `claimer` is non-certified for the track and `champion` has an active bounty.
 */
export function awardDirectBounty(room, claimer, champion, { bonusPoints = 100, reason = 'Certification Bounty Claimed!' } = {}) {
  if (!room || !claimer || !champion) return 0;
  if (claimer.isBot || claimer.id === champion.id) return 0;
  const track = room.settings?.certTrack || 'all';
  if (hasActiveBounty(claimer, track) || !hasActiveBounty(champion, track)) return 0;

  claimer.score = (claimer.score || 0) + bonusPoints;
  claimer.bountiesClaimed = (claimer.bountiesClaimed || 0) + 1;
  emitBountyClaimed(room, {
    claimer,
    champion,
    bonusAmount: bonusPoints,
    unit: 'pts',
    reason
  });
  return bonusPoints;
}

/**
 * Round Upset Bounty (Classic / High-Roller / Flaw Finder):
 * When at least one Certified Champion missed the round, non-certified humans who answered correctly
 * claim an upset bonus!
 */
export function evaluateRoundUpsetBounties(room, correctnessMap, { bonusPoints = 75, bonusChips = 0, reason = 'Round Upset Bounty!' } = {}) {
  if (!room || !(correctnessMap instanceof Map)) return [];
  const track = room.settings?.certTrack || 'all';
  const players = Array.from(room.players.values());

  const missedChampions = players.filter(
    (p) => hasActiveBounty(p, track) && correctnessMap.get(p.id) === false
  );
  if (missedChampions.length === 0) return [];

  const targetChamp = missedChampions[0];
  const awards = [];
  for (const p of players) {
    if (p.isBot || hasActiveBounty(p, track)) continue;
    if (correctnessMap.get(p.id) === true) {
      if (bonusChips > 0) {
        p.chips = (p.chips || 0) + bonusChips;
        p.score = p.chips;
      } else {
        p.score = (p.score || 0) + bonusPoints;
      }
      p.bountiesClaimed = (p.bountiesClaimed || 0) + 1;
      const amount = bonusChips > 0 ? bonusChips : bonusPoints;
      const unit = bonusChips > 0 ? 'chips' : 'pts';
      emitBountyClaimed(room, {
        claimer: p,
        champion: targetChamp,
        bonusAmount: amount,
        unit,
        reason
      });
      awards.push({ claimerId: p.id, championId: targetChamp.id, amount, unit });
    }
  }
  return awards;
}

/**
 * Final Podium Giant-Slayer & Crown-Defended evaluation:
 * - Non-certified human finishing ahead of any Certified Champion earns +150 Giant-Slayer bonus.
 * - Certified Champion finishing #1 overall defends their Crown!
 */
export function evaluatePodiumBounties(room, rankedPlayers, { bonusPoints = 150, useChips = false } = {}) {
  const track = room.settings?.certTrack || 'all';
  const champions = rankedPlayers.filter((rp) => {
    const full = room.players.get(rp.id);
    return hasActiveBounty(full, track);
  });
  if (champions.length === 0) {
    return { giantSlayerIds: [], crownDefendedIds: [], bountySummary: [] };
  }

  const minChampScore = Math.min(...champions.map((c) => c.score || 0));
  const giantSlayerIds = [];
  const bountySummary = [];

  for (const rp of rankedPlayers) {
    const full = room.players.get(rp.id);
    if (!full || full.isBot || hasActiveBounty(full, track)) continue;
    // Strictly outscore at least one Certified Champion (ties do NOT trigger Giant-Slayer)
    if ((rp.score || 0) > minChampScore) {
      const defeatedChamp = champions.find((c) => (rp.score || 0) > (c.score || 0)) || champions[champions.length - 1];
      if (useChips) {
        full.chips = (full.chips || 0) + bonusPoints;
        full.score = full.chips;
        rp.chips = full.chips;
        rp.score = full.chips;
      } else {
        full.score = (full.score || 0) + bonusPoints;
        rp.score = full.score;
      }
      full.bountiesClaimed = (full.bountiesClaimed || 0) + 1;
      giantSlayerIds.push(rp.id);
      bountySummary.push({
        type: 'GIANT_SLAYER',
        playerId: rp.id,
        nickname: rp.nickname,
        bonus: bonusPoints,
        unit: useChips ? 'chips' : 'pts',
        defeatedChampion: defeatedChamp.nickname
      });
    }
  }

  // Re-sort BEFORE awarding CROWN_DEFENDED so a Champion overtaken by Giant-Slayer payouts does not falsely defend the crown
  if (giantSlayerIds.length > 0) {
    rankedPlayers.sort((a, b) => (b.score || 0) - (a.score || 0));
    rankedPlayers.forEach((p, idx) => {
      p.rank = idx + 1;
    });
  }

  const crownDefendedIds = [];
  if (rankedPlayers[0]) {
    const winnerFull = room.players.get(rankedPlayers[0].id);
    if (hasActiveBounty(winnerFull, track)) {
      crownDefendedIds.push(winnerFull.id);
      bountySummary.push({
        type: 'CROWN_DEFENDED',
        playerId: winnerFull.id,
        nickname: winnerFull.nickname,
        certs: winnerFull.heldCerts || []
      });
    }
  }

  return { giantSlayerIds, crownDefendedIds, bountySummary };
}
