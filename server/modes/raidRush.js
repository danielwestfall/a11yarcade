// Mode 9: MMO Raid Rush — Real-Time Leaderless Co-Op Boss Fight
// Every participant fights simultaneously on their own screen with an MMO Raid Class (Breaker / Medic / Striker).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildBossShields } from '../banks.js';
import {
  buildMatchInsights,
  clearRoomTimers,
  humanPlayers,
  io,
  recordHumanGame,
  recordMatchRoundInsight,
  rooms
} from '../rooms.js';
import { gameStorage } from '../storage.js';
import { isValidChoiceId, safeAck } from '../lib/security.js';
import { sanitizeQuestionForPlayers } from '../lib/sanitize.js';

export const RAID_CLASSES = {
  BREAKER: { id: 'BREAKER', name: 'Shield Breaker', icon: '🛡️', desc: '2× Shield Damage' },
  MEDIC: { id: 'MEDIC', name: 'Accessibility Medic', icon: '💚', desc: 'Heals +25 Squad HP' },
  STRIKER: { id: 'STRIKER', name: 'Combo Striker', icon: '⚡', desc: '2× Overdrive & Crit DMG' }
};

const MAX_FEED = 30;
const OVERDRIVE_DURATION_MS = 15000;
const CHAOS_BANNER_DURATION_MS = 8000;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let BOSS_HEAL_EVENTS = [];
try {
  const raw = fs.readFileSync(path.join(__dirname, '..', '..', 'client', 'src', 'data', 'boss_heal_events.json'), 'utf-8');
  BOSS_HEAL_EVENTS = JSON.parse(raw);
} catch {
  BOSS_HEAL_EVENTS = [
    {
      id: 'cto-swap',
      icon: '👔',
      title: 'New CTO Swapped In!',
      text: "The new CTO doesn't know what WCAG stands for and asked why we can't just slap an overlay widget on it!",
      cert: 'ALL',
      healPct: 0.10
    }
  ];
}

function pickChaosEvent(cert, usedIds) {
  const targetCert = String(cert || 'CPACC').toUpperCase();
  const eligible = BOSS_HEAL_EVENTS.filter((ev) => ev.cert === 'ALL' || ev.cert === targetCert);
  const pool = eligible.length > 0 ? eligible : BOSS_HEAL_EVENTS;
  let fresh = pool.filter((ev) => !usedIds.has(ev.id));
  if (fresh.length === 0) {
    usedIds.clear();
    fresh = pool;
  }
  const chosen = fresh[Math.floor(Math.random() * fresh.length)];
  usedIds.add(chosen.id);
  return chosen;
}

function pushFeed(rr, entry) {
  rr.combatFeed.unshift({ ...entry, id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: Date.now() });
  if (rr.combatFeed.length > MAX_FEED) rr.combatFeed.length = MAX_FEED;
}

function nextQuestionForPlayer(room, player) {
  const pool = room.raidRush.questionPool?.length > 0 ? room.raidRush.questionPool : room.questions;
  if (!pool || pool.length === 0) return null;
  if (!Array.isArray(player.rrAnsweredIds)) player.rrAnsweredIds = [];
  let candidates = pool.filter((q) => !player.rrAnsweredIds.includes(q.id));
  if (candidates.length === 0) {
    player.rrAnsweredIds = [];
    candidates = pool;
  }
  const picked = candidates[Math.floor(Math.random() * candidates.length)];
  player.currentRrQuestion = picked;
  return picked;
}

function getPublicRaidState(room) {
  const rr = room.raidRush;
  const now = Date.now();
  const overdriveActive = rr.overdriveActiveUntil > now;
  const allShieldsBroken = Object.values(rr.shields).every((s) => s.hp <= 0);
  return {
    stage: rr.stage,
    boss: {
      id: rr.scenario?.id || 'boss-monolith-01',
      certification: rr.scenario?.certification || 'CPACC',
      name: rr.scenario?.name || 'The GigaCorp Compliance Monolith',
      title: rr.scenario?.title || 'Enterprise Accessibility Boss',
      avatar: rr.scenario?.avatar || '👾'
    },
    bossHp: rr.bossHp,
    maxBossHp: rr.maxBossHp,
    teamHp: rr.teamHp,
    maxTeamHp: rr.maxTeamHp,
    shields: rr.shields,
    allShieldsBroken,
    overdrive: rr.overdrive,
    overdriveActive,
    overdriveSecondsLeft: overdriveActive ? Math.ceil((rr.overdriveActiveUntil - now) / 1000) : 0,
    enrageTimeLeft: rr.enrageTimeLeft,
    maxEnrageTime: rr.maxEnrageTime,
    bossHealEvents: Boolean(room.settings?.bossHealEvents),
    activeChaosEvent: rr.activeChaosEvent && rr.activeChaosEvent.expiresAt > now ? rr.activeChaosEvent : null,
    combatFeed: rr.combatFeed.slice(0, 12),
    squad: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      isBot: Boolean(p.isBot),
      raidClass: p.raidClass || 'STRIKER',
      damageDealt: p.damageDealt || 0,
      healingDone: p.healingDone || 0,
      streak: p.streak || 0
    }))
  };
}

function applyStrikeToBoss(rr, player, baseShieldDmg, baseBossDmg) {
  const now = Date.now();
  const overdriveMult = rr.overdriveActiveUntil > now ? 2 : 1;
  const activeShieldKeys = Object.keys(rr.shields).filter((k) => rr.shields[k].hp > 0);
  let totalBossDmg = 0;
  let totalShieldDmg = 0;
  let shatteredShieldName = null;

  if (activeShieldKeys.length > 0) {
    // Target the lowest-HP remaining shield so squad effort concentrates cleanly
    const targetKey = activeShieldKeys.sort((a, b) => rr.shields[a].hp - rr.shields[b].hp)[0];
    const shield = rr.shields[targetKey];
    const hitShield = Math.round(baseShieldDmg * overdriveMult);
    const actualShieldHit = Math.min(shield.hp, hitShield);
    const overflow = Math.max(0, hitShield - shield.hp);
    shield.hp = Math.max(0, shield.hp - actualShieldHit);
    totalShieldDmg = actualShieldHit;
    if (shield.hp === 0) {
      shatteredShieldName = shield.name;
    }
    totalBossDmg = Math.round(baseBossDmg * overdriveMult) + overflow;
  } else {
    // All shields broken -> Boss is EXPOSED (1.5x direct HP damage!)
    totalBossDmg = Math.round((baseShieldDmg + baseBossDmg) * 1.5 * overdriveMult);
  }

  rr.bossHp = Math.max(0, rr.bossHp - totalBossDmg);
  player.damageDealt = (player.damageDealt || 0) + totalBossDmg + totalShieldDmg;
  player.score = (player.score || 0) + totalBossDmg + totalShieldDmg;
  return { totalBossDmg, totalShieldDmg, shatteredShieldName, overdriveMult };
}

function finishRaidRush(room, won) {
  const rr = room.raidRush;
  if (!rr || rr.stage === 'VICTORY' || rr.stage === 'DEFEAT') return;
  if (rr.timer) {
    clearInterval(rr.timer);
    rr.timer = null;
  }
  rr.stage = won ? 'VICTORY' : 'DEFEAT';
  room.status = won ? 'RR_VICTORY' : 'RR_DEFEAT';

  const ranked = Array.from(room.players.values())
    .sort((a, b) => ((b.damageDealt || 0) + (b.healingDone || 0)) - ((a.damageDealt || 0) + (a.healingDone || 0)))
    .map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      isBot: Boolean(p.isBot),
      raidClass: p.raidClass || 'STRIKER',
      damageDealt: p.damageDealt || 0,
      healingDone: p.healingDone || 0,
      score: (p.damageDealt || 0) + (p.healingDone || 0),
      rank: idx + 1
    }));

  recordHumanGame(room, ranked, Math.max(1, room.matchLog?.length || 5));

  io.to(room.pin).emit('rr-game-finished', {
    won,
    state: getPublicRaidState(room),
    squadReport: ranked,
    matchInsights: buildMatchInsights(room)
  });
}

function startRaidRushGame(room) {
  clearRoomTimers(room);
  const rr = room.raidRush;
  const squadCount = Math.max(1, room.players.size);

  // Scale Boss HP and Shield HP cleanly to squad size so 1 player or 15 players both feel balanced!
  rr.maxBossHp = 450 + squadCount * 220;
  rr.bossHp = rr.maxBossHp;
  rr.maxTeamHp = 250;
  rr.teamHp = 250;
  rr.shields = buildBossShields(rr.scenario);
  for (const key of Object.keys(rr.shields)) {
    const scaled = 100 + squadCount * 45;
    rr.shields[key].maxHp = scaled;
    rr.shields[key].hp = scaled;
  }
  rr.overdrive = 0;
  rr.overdriveActiveUntil = 0;
  rr.maxEnrageTime = room.settings.timeLimit > 45 ? room.settings.timeLimit : 180;
  rr.enrageTimeLeft = rr.maxEnrageTime;
  rr.combatFeed = [];
  rr.stage = 'ACTIVE';
  rr.pulseCounter = 0;
  rr.usedChaosIds = new Set();
  rr.nextChaosPulse = 20 + Math.floor(Math.random() * 10);
  rr.activeChaosEvent = null;
  room.status = 'RR_ACTIVE';

  pushFeed(rr, {
    type: 'system',
    text: `⚔️ MMO Raid Rush started! Defeat ${rr.scenario?.name || 'the Boss'} together before Enrage!${room.settings?.bossHealEvents ? ' (🏢 Corporate Chaos ON — Boss can self-heal!)' : ''}`
  });

  // Assign default diverse classes to bots & serve initial individualized question to every player
  const botClasses = ['BREAKER', 'MEDIC', 'STRIKER'];
  let botIdx = 0;
  for (const p of room.players.values()) {
    p.damageDealt = 0;
    p.healingDone = 0;
    p.streak = 0;
    p.rrAnsweredIds = [];
    if (p.isBot) {
      p.raidClass = botClasses[botIdx % botClasses.length];
      botIdx += 1;
    } else if (!RAID_CLASSES[p.raidClass]) {
      p.raidClass = 'STRIKER';
    }
    const firstQ = nextQuestionForPlayer(room, p);
    if (!p.isBot && firstQ) {
      io.to(p.id).emit('rr-question', { question: sanitizeQuestionForPlayers(firstQ) });
    }
  }

  io.to(room.pin).emit('rr-game-started', {
    state: getPublicRaidState(room)
  });

  // 1-second MMO Raid Heartbeat (Enrage clock, Boss 20s AoE pulse, AI Cadet support ticks)
  rr.timer = setInterval(() => {
    if (!rooms.has(room.pin) || rr.stage !== 'ACTIVE') {
      clearInterval(rr.timer);
      rr.timer = null;
      return;
    }

    rr.enrageTimeLeft = Math.max(0, rr.enrageTimeLeft - 1);
    rr.pulseCounter += 1;

    // Corporate Chaos: random humorous organizational setbacks restore Boss HP when enabled
    if (
      room.settings?.bossHealEvents &&
      rr.bossHp > 0 &&
      rr.bossHp < rr.maxBossHp &&
      rr.pulseCounter >= (rr.nextChaosPulse || 24)
    ) {
      const ev = pickChaosEvent(rr.scenario?.certification, rr.usedChaosIds || (rr.usedChaosIds = new Set()));
      const healAmt = Math.min(rr.maxBossHp - rr.bossHp, Math.max(45, Math.round(rr.maxBossHp * (ev.healPct || 0.09))));
      if (healAmt > 0) {
        const now = Date.now();
        rr.bossHp = Math.min(rr.maxBossHp, rr.bossHp + healAmt);
        rr.activeChaosEvent = { ...ev, healAmt, triggeredAt: now, expiresAt: now + CHAOS_BANNER_DURATION_MS };
        pushFeed(rr, {
          type: 'chaos',
          text: `${ev.icon} CORPORATE CHAOS: ${ev.title} ${ev.text} (+${healAmt} Boss HP!)`
        });
      }
      rr.nextChaosPulse = rr.pulseCounter + 24 + Math.floor(Math.random() * 11);
    }

    // Boss AoE Pulse every 20 seconds -> gives Medics real value!
    if (rr.pulseCounter % 20 === 0 && rr.enrageTimeLeft > 0) {
      const pulseDmg = 10;
      rr.teamHp = Math.max(0, rr.teamHp - pulseDmg);
      pushFeed(rr, {
        type: 'boss',
        text: `💥 ${rr.scenario?.name || 'Boss'} unleashed a Compliance Audit Pulse! (-${pulseDmg} Squad HP)`
      });
    }

    // AI Cadets contribute every 5 seconds if toggled ON
    if (rr.pulseCounter % 5 === 0) {
      const bots = Array.from(room.players.values()).filter((p) => p.isBot);
      for (const bot of bots) {
        if (rr.bossHp <= 0) break;
        const hit = Math.random() < (bot.botAccuracy || 0.7);
        if (hit) {
          if (bot.raidClass === 'MEDIC') {
            const actualHeal = Math.min(15, rr.maxTeamHp - rr.teamHp);
            rr.teamHp = Math.min(rr.maxTeamHp, rr.teamHp + actualHeal);
            bot.healingDone = (bot.healingDone || 0) + actualHeal;
            applyStrikeToBoss(rr, bot, 15, 10);
            pushFeed(rr, { type: 'heal', text: `💚 ${bot.nickname} (Medic) patched Squad +${actualHeal} HP!` });
          } else {
            const res = applyStrikeToBoss(rr, bot, bot.raidClass === 'BREAKER' ? 35 : 20, 15);
            pushFeed(rr, { type: 'strike', text: `🤖 ${bot.nickname} dealt ${res.totalBossDmg + res.totalShieldDmg} DMG!` });
          }
        }
      }
    }

    if (rr.bossHp <= 0) {
      finishRaidRush(room, true);
      return;
    }
    if (rr.teamHp <= 0 || rr.enrageTimeLeft <= 0) {
      finishRaidRush(room, false);
      return;
    }

    io.to(room.pin).emit('rr-state-update', { state: getPublicRaidState(room) });
  }, 1000);
}

export function registerRaidRushHandlers(socket) {
  socket.on('rr-select-class', (rawPayload, callback) => {
    const { raidClass } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room) return safeAck(callback, { success: false, error: 'Room not found.' });
    const player = room.players.get(socket.id);
    if (!player) return safeAck(callback, { success: false, error: 'Only active raiders can select a class.' });
    const cleanClass = String(raidClass || '').toUpperCase();
    if (!RAID_CLASSES[cleanClass]) {
      return safeAck(callback, { success: false, error: 'Invalid Raid Class.' });
    }
    player.raidClass = cleanClass;
    safeAck(callback, { success: true, raidClass: cleanClass });
    if (room.gameMode === 'RAID_RUSH' && room.raidRush?.stage === 'ACTIVE') {
      io.to(pin).emit('rr-state-update', { state: getPublicRaidState(room) });
    }
  });

  socket.on('rr-request-state', () => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'RAID_RUSH' || !room.raidRush) return;
    if (room.status !== 'RR_ACTIVE' || room.raidRush.stage !== 'ACTIVE') return;
    socket.emit('rr-state-update', { state: getPublicRaidState(room) });
    const player = room.players.get(socket.id);
    if (player) {
      const q = player.currentRrQuestion || nextQuestionForPlayer(room, player);
      if (q) socket.emit('rr-question', { question: sanitizeQuestionForPlayers(q) });
    }
  });

  socket.on('rr-submit-answer', (rawPayload, callback) => {
    const { choiceId, questionId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'RAID_RUSH' || room.status !== 'RR_ACTIVE' || room.raidRush?.stage !== 'ACTIVE') {
      return safeAck(callback, { success: false, error: 'Raid Rush is not active.' });
    }

    const player = room.players.get(socket.id);
    if (!player || !player.currentRrQuestion) {
      return safeAck(callback, { success: false, error: 'No active question ready.' });
    }

    const q = player.currentRrQuestion;
    if (questionId && questionId !== q.id) {
      return safeAck(callback, { success: false, error: 'Question already answered or rotated.' });
    }
    if (!isValidChoiceId(q, choiceId)) {
      return safeAck(callback, { success: false, error: 'Invalid choice.' });
    }

    const rr = room.raidRush;
    const correctChoice = q.choices.find((c) => c.isCorrect);
    const isCorrect = Boolean(correctChoice && correctChoice.id === choiceId);
    if (!Array.isArray(player.rrAnsweredIds)) player.rrAnsweredIds = [];
    player.rrAnsweredIds.push(q.id);

    recordMatchRoundInsight(room, {
      questionId: q.id,
      question: q.question,
      domain: q.domain,
      domainName: q.domainName,
      topic: q.topic,
      cpaccRef: q.cpaccRef,
      correctCount: isCorrect ? 1 : 0,
      totalCount: 1
    });

    let feedback = {
      isCorrect,
      correctChoiceId: correctChoice?.id || null,
      explanation: q.explanation,
      damageDealt: 0,
      healed: 0,
      overdriveTriggered: false,
      shatteredShieldName: null
    };

    const roleKey = RAID_CLASSES[player.raidClass] ? player.raidClass : 'STRIKER';
    if (isCorrect) {
      player.streak = (player.streak || 0) + 1;
      const streakBonus = Math.min(player.streak * 5, 25);

      if (roleKey === 'BREAKER') {
        const res = applyStrikeToBoss(rr, player, 60 + streakBonus, 25);
        feedback.damageDealt = res.totalBossDmg + res.totalShieldDmg;
        feedback.shatteredShieldName = res.shatteredShieldName;
        rr.overdrive = Math.min(100, rr.overdrive + 10);
        pushFeed(rr, {
          type: 'strike',
          text: `🛡️ ${player.nickname} (Breaker) smashed for ${feedback.damageDealt} DMG!${res.shatteredShieldName ? ` 💥 ${res.shatteredShieldName} SHATTERED!` : ''}`
        });
      } else if (roleKey === 'MEDIC') {
        const actualHeal = Math.min(25, rr.maxTeamHp - rr.teamHp);
        rr.teamHp = Math.min(rr.maxTeamHp, rr.teamHp + actualHeal);
        player.healingDone = (player.healingDone || 0) + actualHeal;
        const res = applyStrikeToBoss(rr, player, 25, 15);
        feedback.damageDealt = res.totalBossDmg + res.totalShieldDmg;
        feedback.healed = actualHeal;
        feedback.shatteredShieldName = res.shatteredShieldName;
        rr.overdrive = Math.min(100, rr.overdrive + 12);
        pushFeed(rr, {
          type: 'heal',
          text: actualHeal > 0
            ? `💚 ${player.nickname} (Medic) restored +${actualHeal} Squad HP & dealt ${feedback.damageDealt} DMG!`
            : `💚 ${player.nickname} (Medic) reinforced full Squad HP & dealt ${feedback.damageDealt} DMG!`
        });
      } else {
        // STRIKER
        const res = applyStrikeToBoss(rr, player, 35, 35 + streakBonus);
        feedback.damageDealt = res.totalBossDmg + res.totalShieldDmg;
        feedback.shatteredShieldName = res.shatteredShieldName;
        rr.overdrive = Math.min(100, rr.overdrive + 25);
        pushFeed(rr, {
          type: 'strike',
          text: `⚡ ${player.nickname} (Striker) crit for ${feedback.damageDealt} DMG! (Streak ×${player.streak})`
        });
      }

      // Trigger 15s Room-Wide 2× OVERDRIVE BURST!
      if (rr.overdrive >= 100 && rr.overdriveActiveUntil <= Date.now()) {
        rr.overdrive = 0;
        rr.overdriveActiveUntil = Date.now() + OVERDRIVE_DURATION_MS;
        feedback.overdriveTriggered = true;
        pushFeed(rr, {
          type: 'overdrive',
          text: '🔥 SQUAD OVERDRIVE ACTIVATED! ALL DAMAGE DOUBLED (2×) FOR 15 SECONDS!'
        });
      }
    } else {
      player.streak = 0;
      const counterDmg = 15;
      rr.teamHp = Math.max(0, rr.teamHp - counterDmg);
      pushFeed(rr, {
        type: 'boss',
        text: `⚠️ Boss countered ${player.nickname}'s missed audit (-${counterDmg} Squad HP)`
      });
      if (!player.isBot) {
        gameStorage.recordMissedQuestion({
          nickname: player.nickname,
          questionId: q.id,
          questionText: q.question,
          topic: q.topic,
          domain: q.domain,
          domainName: q.domainName,
          selectedChoiceId: choiceId,
          correctChoiceId: correctChoice?.id,
          explanation: q.explanation,
          funNote: q.funNote,
          cpaccRef: q.cpaccRef
        });
      }
    }

    safeAck(callback, { success: true, ...feedback });

    if (rr.bossHp <= 0) {
      finishRaidRush(room, true);
      return;
    }
    if (rr.teamHp <= 0) {
      finishRaidRush(room, false);
      return;
    }

    // Immediately serve this player's next question & broadcast updated raid HUD
    const nextQ = nextQuestionForPlayer(room, player);
    if (nextQ) {
      socket.emit('rr-question', { question: sanitizeQuestionForPlayers(nextQ) });
    }
    io.to(pin).emit('rr-state-update', { state: getPublicRaidState(room) });
  });
}

export const raidRushEngine = {
  start(room) {
    startRaidRushGame(room);
  },
  nextStage() {
    // Leaderless real-time raid — no manual stage advancement required!
  },
  onPlayerLeft(room) {
    if (room.raidRush?.stage === 'ACTIVE' && humanPlayers(room).length === 0) {
      finishRaidRush(room, false);
    }
  },
  onPlayerRejoined(room, socket, player) {
    if (room.status === 'RR_ACTIVE' && room.raidRush?.stage === 'ACTIVE') {
      socket.emit('rr-game-started', { state: getPublicRaidState(room) });
      if (player) {
        const q = player.currentRrQuestion || nextQuestionForPlayer(room, player);
        if (q) socket.emit('rr-question', { question: sanitizeQuestionForPlayers(q) });
      }
    }
  }
};
