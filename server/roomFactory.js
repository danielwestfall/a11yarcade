// Single source of truth for room settings, question selection, per-mode state and player stats.
// Used by create-room, update-room-settings, return-to-lobby, join-room, AI cadets and GET /api/questions.
import {
  questionBank,
  policyFlawsBank,
  boundaryCardsBank,
  resolveBossScenario,
  buildBossShields,
  filterScenariosByCertAndDomain
} from './banks.js';
import { VALID_GAME_MODES } from './config.js';
import { selectDiverseRoundQuestions, shuffleFisherYates } from './lib/sanitize.js';

function toList(raw, lower = false) {
  if (!raw) return [];
  return (Array.isArray(raw) ? raw : String(raw).split(','))
    .map((s) => String(s).trim())
    .map((s) => (lower ? s.toLowerCase() : s))
    .filter(Boolean);
}

/** Filter the question bank by track, domain, sections and subjects (tags or topic). */
export function filterQuestionPool({ certTrack = 'all', domain = 'all', sections = [], subjects = [], difficulty = 'all' } = {}) {
  let pool = [...questionBank];
  const track = String(certTrack || 'all').toLowerCase();
  if (track !== 'all') pool = pool.filter((q) => q.certification?.toLowerCase() === track);
  if (domain && domain !== 'all') {
    const rawDomain = String(domain).trim().toLowerCase();
    if (rawDomain.includes(':')) {
      const [domCert, domNumStr] = rawDomain.split(':');
      const domNum = parseInt(domNumStr, 10);
      if (!Number.isNaN(domNum)) {
        pool = pool.filter((q) => q.certification?.toLowerCase() === domCert && q.domain === domNum);
      }
    } else {
      const domNum = parseInt(rawDomain, 10);
      if (!Number.isNaN(domNum)) {
        pool = pool.filter((q) => q.domain === domNum);
      }
    }
  }
  if (difficulty && difficulty !== 'all') pool = pool.filter((q) => q.difficulty === difficulty);
  const secList = toList(sections);
  if (secList.length > 0) {
    const secSet = new Set(secList);
    pool = pool.filter((q) => q.section_id && secSet.has(q.section_id));
  }
  const subList = toList(subjects, true);
  if (subList.length > 0) {
    const subSet = new Set(subList);
    pool = pool.filter((q) => {
      const qTags = (q.tags || []).map((t) => t.toLowerCase());
      const qTopic = (q.topic || '').toLowerCase();
      return qTags.some((t) => subSet.has(t)) || subSet.has(qTopic);
    });
  }
  return pool;
}

/**
 * Normalize host-supplied room settings. Fields missing from `raw` fall back to `previous`
 * (the room's current settings on update, or {} on create) and then to defaults.
 */
export function parseRoomSettings(raw, previous = {}) {
  const has = (k) => raw[k] !== undefined && raw[k] !== null && raw[k] !== '';
  const requestedMode = typeof raw.gameMode === 'string' ? raw.gameMode.toUpperCase() : previous.gameMode;
  const gameMode = VALID_GAME_MODES.has(requestedMode) ? requestedMode : (previous.gameMode || 'CLASSIC');
  const rawTime = typeof raw.timeLimit === 'number' && Number.isFinite(raw.timeLimit)
    ? Math.round(raw.timeLimit)
    : (previous.timeLimit ?? 20);
  return {
    gameMode,
    timeLimit: Math.min(600, Math.max(0, rawTime)),
    questionCount: Math.min(100, Math.max(1, parseInt(raw.questionCount, 10) || previous.questionCount || 10)),
    domain: has('domain') ? raw.domain : (previous.domain || 'all'),
    certTrack: String(raw.certTrack || raw.track || previous.certTrack || 'all').toLowerCase(),
    sections: toList(has('sections') ? raw.sections : (has('section') ? raw.section : previous.sections)),
    subjects: toList(has('subjects') ? raw.subjects : (has('subject') ? raw.subject : previous.subjects), true),
    bossHealEvents: has('bossHealEvents') ? Boolean(raw.bossHealEvents) : Boolean(previous.bossHealEvents),
    // Tangle Town question source: digital accessibility, the built environment, or both
    ttWorld: ['digital', 'built', 'both'].includes(raw.ttWorld) ? raw.ttWorld : (previous.ttWorld || 'both')
  };
}

/** Choose the round's questions; falls back to the whole track when filters match nothing. */
export function selectRoomQuestions({ certTrack, domain, sections, subjects, questionCount }) {
  const pool = filterQuestionPool({ certTrack, domain, sections, subjects });
  if (pool.length === 0) {
    let fallbackPool = filterQuestionPool({ certTrack });
    if (fallbackPool.length === 0) fallbackPool = [...questionBank];
    return {
      chosenQuestions: selectDiverseRoundQuestions(fallbackPool, questionCount),
      effectivePool: fallbackPool,
      poolWarning: 'No questions matched the selected section/subject filter. Falling back to active track pool.'
    };
  }
  return {
    chosenQuestions: selectDiverseRoundQuestions(pool, questionCount),
    effectivePool: pool,
    poolWarning: pool.length < questionCount
      ? `Selected section(s)/subject(s) only contain ${pool.length} question(s). Round size adjusted to ${pool.length}.`
      : null
  };
}

/** Scenario content for Flaw Finder, Boundary Brawl and Boss Raid for the given track/domain. */
export function selectModeContent({ certTrack, domain, questionCount, bossId }) {
  const fPool = filterScenariosByCertAndDomain(policyFlawsBank, certTrack, domain);
  const cPool = filterScenariosByCertAndDomain(boundaryCardsBank, certTrack, domain);
  return {
    flawScenarios: shuffleFisherYates(fPool).slice(0, Math.min(fPool.length, questionCount || 5)),
    brawlCards: shuffleFisherYates(cPool).slice(0, Math.min(cPool.length, questionCount || 6)),
    boss: resolveBossScenario(bossId, certTrack)
  };
}

const SABOTEUR_SUBSYSTEMS = [
  { id: 'auth', name: 'Authentication & SSO (WCAG 3.3.8)' },
  { id: 'nav', name: 'Keyboard Landmarks & Focus (WCAG 2.4.7)' },
  { id: 'forms', name: 'Form Labels & Error Prevention (WCAG 3.3.2)' },
  { id: 'contrast', name: 'Color Contrast & Semantics (WCAG 1.4.3)' }
];

/** Fresh per-mode game state. Content (pools, scenarios, cards, boss) is passed in so it can be preserved. */
export function createModeStates({ timeLimit, targetDistance, effectivePool, flawScenarios, brawlCards, boss }) {
  const saboteurTime = timeLimit > 30 ? timeLimit : 180;
  const brawlTime = timeLimit > 20 ? timeLimit : 75;
  return {
    hotPotato: { hotSeatIndex: 0, hotSeatPlayer: null, delegates: [], action: null, submissions: new Map(), jackpotPot: 0 },
    grandPrix: { targetDistance, questionPool: effectivePool, pitTimers: new Map(), finishedCount: 0, podium: [] },
    highRoller: { currentQuestionIndex: 0, wagers: new Map(), submissions: new Map(), stage: 'HR_TEASER', underdogTriggered: false },
    flawFinder: { currentScenarioIndex: 0, scenarios: flawScenarios, submissions: new Map(), stage: 'FF_SNIPING' },
    saboteur: {
      compliancePercent: 0,
      serverTimeLeft: saboteurTime,
      totalTime: saboteurTime,
      saboteurId: null,
      activeStandup: null,
      standupTimer: null,
      standupResumeTimeout: null,
      terminalLogs: [],
      questionPool: effectivePool,
      subsystems: SABOTEUR_SUBSYSTEMS.map((s) => ({ ...s, progress: 0 }))
    },
    boundaryBrawl: {
      stage: 'BB_SCRAMBLE', // 'BB_SCRAMBLE' | 'BB_CHALLENGE' | 'BB_PODIUM'
      timeLeft: brawlTime,
      totalTime: brawlTime,
      cards: brawlCards,
      placements: new Map(),
      activeChallenge: null,
      settledChallenges: []
    },
    bossRaid: {
      stage: 'TECH_TREE',
      scenario: boss,
      bossHp: boss ? boss.maxHp : 500,
      maxBossHp: boss ? boss.maxHp : 500,
      teamHp: boss ? boss.maxTeamHp : 200,
      maxTeamHp: boss ? boss.maxTeamHp : 200,
      shields: buildBossShields(boss),
      completedNodeIds: new Set(),
      capstoneAttemptedBy: new Set(),
      activeBuffs: [],
      activeNode: null,
      activeQuestion: null,
      combatSubmissions: new Map(),
      combatTimeLeft: 45,
      turnNumber: 0,
      logs: []
    },
    tangleTown: null, // built when a Tangle Town game starts
    streetSprint: null, // built when a Street Sprint race starts
    bossArena: null, // built when a Boss Arena fight starts
    raidRush: {
      stage: 'LOBBY',
      scenario: boss,
      bossHp: boss ? boss.maxHp : 500,
      maxBossHp: boss ? boss.maxHp : 500,
      teamHp: 250,
      maxTeamHp: 250,
      shields: buildBossShields(boss),
      overdrive: 0,
      overdriveActiveUntil: 0,
      enrageTimeLeft: 180,
      maxEnrageTime: 180,
      combatFeed: [],
      questionPool: effectivePool,
      timer: null,
      pulseCounter: 0
    }
  };
}

/** Rebuild every mode's state in place, keeping the room's chosen content (used by return-to-lobby). */
export function resetModeStates(room) {
  Object.assign(room, createModeStates({
    timeLimit: room.settings.timeLimit,
    targetDistance: room.settings.targetDistance,
    effectivePool: room.grandPrix?.questionPool || room.saboteur?.questionPool || [],
    flawScenarios: room.flawFinder?.scenarios || [],
    brawlCards: room.boundaryBrawl?.cards || [],
    boss: room.bossRaid?.scenario || null
  }));
}

/** Per-game player statistics; reset between matches. */
export function freshPlayerStats() {
  return {
    score: 0,
    streak: 0,
    hotSeatStreak: 0,
    answers: {},
    chips: 1000,
    currentWager: 100,
    // Grand Prix
    distance: 0,
    gear: 1,
    currentGear: 1,
    inPit: false,
    pitTimeLeft: 0,
    questionsAnswered: 0,
    answeredQuestionIds: [],
    currentQuestion: null,
    finished: false,
    finishRank: null,
    // Saboteur
    ap: 0,
    isSaboteur: false,
    isFrozen: false,
    patchesApplied: 0,
    recentAnswers: [],
    currentSabQuestion: null,
    // Boundary Brawl
    cardsPlaced: 0,
    challengesInitiated: 0,
    challengesWon: 0,
    // Boss Raid & Raid Rush
    damageDealt: 0,
    nodesCompleted: 0,
    healingDone: 0,
    raidClass: 'STRIKER',
    rrAnsweredIds: [],
    currentRrQuestion: null,
    // Certification Bounty
    bountiesClaimed: 0
  };
}

/** A new room participant (human or AI cadet). */
export function createPlayerState({ id, nickname, avatar, ...extra }) {
  return { id, nickname, avatar, ...freshPlayerStats(), ...extra };
}
