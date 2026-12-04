// Unified Learner Profile & Study Loop persistence (Practice, Solo, Academy, Live)

const STORAGE_KEY = 'a11yarcade_learner_profile_v1';
const UPDATE_EVENT = 'a11y-learner-profile-updated';

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayIso() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const UNLOCKABLE_REWARDS = [
  { id: 'BOSS_SLAYER_CPACC', label: 'CPACC Boss Slayer', title: 'Monolith Breaker', avatar: '🛡️', desc: 'Defeat the GigaCorp Compliance Monolith (CPACC)' },
  { id: 'BOSS_SLAYER_WAS', label: 'WAS Boss Slayer', title: 'Hydra Tamer', avatar: '🐉', desc: 'Defeat the Legacy SPA Hydration Hydra (WAS)' },
  { id: 'BOSS_SLAYER_ADS', label: 'ADS Boss Slayer', title: 'PDF/UA Grandmaster', avatar: '📜', desc: 'Defeat the Un-Tagged PDF Megolith (ADS)' },
  { id: 'MOCK_EXAM_PASS', label: 'IAAP Mock Passer', title: 'IAAP Exam Ready', avatar: '🎓', desc: 'Score 600+ on a Timed IAAP Mock Exam' },
  { id: 'MASTER_REDEMPTION', label: 'Redemption Master', title: 'Comeback Auditor', avatar: '🔥', desc: 'Redeem 3+ previously missed questions' },
  { id: 'STREAK_3D', label: '3-Day Study Streak', title: 'Daily Champion', avatar: '⚡', desc: 'Maintain a 3-day study streak' },
  { id: 'DOMAIN_80_PCT', label: 'Domain Specialist', title: 'Domain Ace', avatar: '🏆', desc: 'Hit 80%+ accuracy on 5+ questions in any domain' },
  { id: 'RAID_RUSH_HERO', label: 'MMO Raid Hero', title: 'Raid Vanguard', avatar: '⚔️', desc: 'Defeat an Accessibility Boss together in MMO Raid Rush' },
  { id: 'GIANT_SLAYER', label: 'Giant-Slayer', title: 'Giant-Slayer', avatar: '🎯', desc: 'Outscore an IAAP-Certified Champion in a head-to-head match' },
  { id: 'CROWN_DEFENDED', label: 'Crown Defended', title: 'Certified Champion', avatar: '👑', desc: 'Finish #1 overall while wearing an active Certification Bounty' }
];

function createDefaultProfile() {
  return {
    version: 2,
    xp: 0,
    dailyStreak: 0,
    bestStreak: 0,
    lastStudyDate: null,
    totalAnswered: 0,
    totalCorrect: 0,
    domainStats: {}, // { 'CPACC:1': { attempts, correct, cert, domain } }
    modeCounts: {},  // { PRACTICE: 12, SOLO_GRAND_PRIX: 5, ... }
    missedQuestions: {}, // { [questionId]: { ...full question snapshot } }
    masteredFromMissed: [], // string[] of questionIds remediated
    achievements: [], // string[] of UNLOCKABLE_REWARDS ids
    mockExamHistory: [], // [{ cert, total, correct, scaledScore, passed, timestamp }]
    equippedTitle: '',
    equippedAvatar: ''
  };
}

function evaluateAutoAchievements(profile) {
  if (!Array.isArray(profile.achievements)) profile.achievements = [];
  const grant = (id) => {
    if (!profile.achievements.includes(id)) profile.achievements.push(id);
  };
  if ((profile.bestStreak || 0) >= 3) grant('STREAK_3D');
  if ((profile.masteredFromMissed || []).length >= 3) grant('MASTER_REDEMPTION');
  const domainEntries = Object.values(profile.domainStats || {});
  if (domainEntries.some(d => (d.attempts || 0) >= 5 && (d.correct / d.attempts) >= 0.8)) {
    grant('DOMAIN_80_PCT');
  }
}

function isPlainObj(val) {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

function toSafeNonNegInt(val) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function getLearnerProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw);
    if (!isPlainObj(parsed)) return createDefaultProfile();
    return {
      ...createDefaultProfile(),
      xp: toSafeNonNegInt(parsed.xp),
      dailyStreak: toSafeNonNegInt(parsed.dailyStreak),
      bestStreak: toSafeNonNegInt(parsed.bestStreak),
      lastStudyDate: typeof parsed.lastStudyDate === 'string' ? parsed.lastStudyDate : null,
      totalAnswered: toSafeNonNegInt(parsed.totalAnswered),
      totalCorrect: toSafeNonNegInt(parsed.totalCorrect),
      domainStats: isPlainObj(parsed.domainStats) ? parsed.domainStats : {},
      modeCounts: isPlainObj(parsed.modeCounts) ? parsed.modeCounts : {},
      missedQuestions: isPlainObj(parsed.missedQuestions) ? parsed.missedQuestions : {},
      masteredFromMissed: Array.isArray(parsed.masteredFromMissed) ? parsed.masteredFromMissed : [],
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
      mockExamHistory: Array.isArray(parsed.mockExamHistory) ? parsed.mockExamHistory : [],
      equippedTitle: typeof parsed.equippedTitle === 'string' ? parsed.equippedTitle : '',
      equippedAvatar: typeof parsed.equippedAvatar === 'string' ? parsed.equippedAvatar : ''
    };
  } catch {
    return createDefaultProfile();
  }
}

function saveLearnerProfile(profile) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT, { detail: profile }));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

export function getLevelFromXp(xp = 0) {
  const safeXp = Math.max(0, Number(xp) || 0);
  const level = Math.floor(safeXp / 250) + 1;
  const xpIntoLevel = safeXp % 250;
  return {
    level,
    xpIntoLevel,
    xpForNextLevel: 250,
    progressPct: Math.round((xpIntoLevel / 250) * 100)
  };
}

export function recordQuestionAttempt({
  question,
  isCorrect,
  chosenId = null,
  chosenText = null,
  sourceMode = 'PRACTICE',
  xpBonus = 0
}) {
  if (!question) return getLearnerProfile();
  const profile = getLearnerProfile();
  const today = getTodayIso();
  const yesterday = getYesterdayIso();

  // Update daily streak
  if (profile.lastStudyDate !== today) {
    if (profile.lastStudyDate === yesterday) {
      profile.dailyStreak = (profile.dailyStreak || 0) + 1;
    } else {
      profile.dailyStreak = 1;
    }
    profile.bestStreak = Math.max(profile.bestStreak || 0, profile.dailyStreak);
    profile.lastStudyDate = today;
  }

  profile.totalAnswered += 1;
  if (isCorrect) profile.totalCorrect += 1;

  const baseXp = isCorrect ? 25 : 5;
  profile.xp += baseXp + Math.max(0, Number(xpBonus) || 0);

  const modeKey = String(sourceMode || 'PRACTICE').toUpperCase();
  profile.modeCounts[modeKey] = (profile.modeCounts[modeKey] || 0) + 1;

  const cert = String(question.certification || 'CPACC').toUpperCase();
  const domain = Number(question.domain) || 1;
  const domainKey = `${cert}:${domain}`;
  if (!profile.domainStats[domainKey]) {
    profile.domainStats[domainKey] = { cert, domain, attempts: 0, correct: 0 };
  }
  profile.domainStats[domainKey].attempts += 1;
  if (isCorrect) profile.domainStats[domainKey].correct += 1;

  const qId = String(question.id || question.questionId || `q-${Date.now()}`);
  const choices = Array.isArray(question.choices) ? question.choices : [];
  const correctChoice = choices.find((c) => c.isCorrect);
  const resolvedChosenText =
    chosenText || choices.find((c) => c.id === chosenId)?.text || (chosenId ? `Choice ${chosenId}` : 'Timed out / Skipped');

  if (!isCorrect) {
    const existing = profile.missedQuestions[qId];
    profile.missedQuestions[qId] = {
      questionId: qId,
      questionText: question.question || question.stem || 'Untitled Question',
      certification: cert,
      domain,
      domainName: question.domainName || `${cert} Domain ${domain}`,
      sectionId: question.section_id || question.sectionId || null,
      format: question.format || (choices.length === 2 ? 'true-false' : 'multiple-choice'),
      choices: choices.map((c) => ({ id: c.id, text: c.text, isCorrect: !!c.isCorrect })),
      correctChoiceId: correctChoice?.id || null,
      correctAnswer: correctChoice?.text || question.correctAnswer || '',
      userChoiceId: chosenId,
      userAnswer: resolvedChosenText,
      explanation: question.explanation || '',
      cpaccRef: question.cpaccRef || question.citation || '',
      citationUrl: question.citationUrl || null,
      sourceMode: modeKey,
      missedCount: (existing?.missedCount || 0) + 1,
      timestamp: Date.now()
    };
  } else if (profile.missedQuestions[qId]) {
    // Player got a previously missed question right!
    delete profile.missedQuestions[qId];
    if (!profile.masteredFromMissed.includes(qId)) {
      profile.masteredFromMissed.push(qId);
    }
    profile.xp += 15; // Mastery redemption bonus
  }

  evaluateAutoAchievements(profile);
  saveLearnerProfile(profile);
  return profile;
}

export function resolveMissedQuestion(questionId) {
  if (!questionId) return getLearnerProfile();
  const profile = getLearnerProfile();
  if (profile.missedQuestions[questionId]) {
    delete profile.missedQuestions[questionId];
    if (!profile.masteredFromMissed.includes(questionId)) {
      profile.masteredFromMissed.push(questionId);
    }
    profile.xp += 20;
    evaluateAutoAchievements(profile);
    saveLearnerProfile(profile);
  }
  return profile;
}

export function recordAchievement(achievementId) {
  if (!achievementId) return getLearnerProfile();
  const profile = getLearnerProfile();
  if (!profile.achievements.includes(achievementId)) {
    profile.achievements.push(achievementId);
    profile.xp += 100;
    saveLearnerProfile(profile);
  }
  return profile;
}

export function recordMockExamResult({ cert, total, correct, scaledScore, passed, durationSec }) {
  const profile = getLearnerProfile();
  const today = getTodayIso();
  const yesterday = getYesterdayIso();
  if (profile.lastStudyDate !== today) {
    profile.dailyStreak = profile.lastStudyDate === yesterday ? (profile.dailyStreak || 0) + 1 : 1;
    profile.bestStreak = Math.max(profile.bestStreak || 0, profile.dailyStreak);
    profile.lastStudyDate = today;
  }
  profile.mockExamHistory = [
    {
      cert: String(cert || 'CPACC').toUpperCase(),
      total: Number(total) || 0,
      correct: Number(correct) || 0,
      scaledScore: Number(scaledScore) || 200,
      passed: Boolean(passed),
      durationSec: Number(durationSec) || 0,
      timestamp: Date.now()
    },
    ...(profile.mockExamHistory || [])
  ].slice(0, 20);
  profile.xp += passed ? 150 : 60;
  profile.modeCounts.MOCK_EXAM = (profile.modeCounts.MOCK_EXAM || 0) + 1;
  if (passed && !profile.achievements.includes('MOCK_EXAM_PASS')) {
    profile.achievements.push('MOCK_EXAM_PASS');
  }
  evaluateAutoAchievements(profile);
  saveLearnerProfile(profile);
  return profile;
}

export function getUnlockedRewards(profileInput = null) {
  const profile = profileInput || getLearnerProfile();
  const unlockedIds = new Set(profile.achievements || []);
  return UNLOCKABLE_REWARDS.map(r => ({
    ...r,
    unlocked: unlockedIds.has(r.id)
  }));
}


export function buildWeakSpotDrill(allQuestions, count = 10) {
  const pool = Array.isArray(allQuestions) ? allQuestions : [];
  if (pool.length === 0) return [];
  const profile = getLearnerProfile();
  const byId = new Map(pool.map(q => [String(q.id), q]));
  const picked = [];
  const usedIds = new Set();
  const usedGroups = new Set();

  const tryAdd = (q) => {
    if (!q) return false;
    const id = String(q.id);
    const grp = q.variant_group_id || q.concept_id || id;
    if (usedIds.has(id) || usedGroups.has(grp)) return false;
    usedIds.add(id);
    usedGroups.add(grp);
    picked.push(q);
    return true;
  };

  // 1. Prioritize currently missed questions (sorted by highest missedCount & recency)
  const missedList = Object.values(profile.missedQuestions || {}).sort(
    (a, b) => (b.missedCount || 1) - (a.missedCount || 1) || (b.timestamp || 0) - (a.timestamp || 0)
  );
  for (const m of missedList) {
    if (picked.length >= count) break;
    const match = byId.get(String(m.questionId));
    if (match) tryAdd(match);
  }

  // 2. Fill from lowest-accuracy domainStats
  if (picked.length < count) {
    const weakDomains = Object.values(profile.domainStats || {})
      .filter(d => (d.attempts || 0) > 0)
      .sort((a, b) => (a.correct / a.attempts) - (b.correct / b.attempts));
    for (const wd of weakDomains) {
      if (picked.length >= count) break;
      const domQuestions = pool
        .filter(q => String(q.certification || 'CPACC').toUpperCase() === wd.cert && Number(q.domain) === Number(wd.domain))
        .sort(() => Math.random() - 0.5);
      for (const q of domQuestions) {
        if (picked.length >= count) break;
        tryAdd(q);
      }
    }
  }

  // 3. Fill remainder with diverse random questions across all tracks
  if (picked.length < count) {
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    for (const q of shuffled) {
      if (picked.length >= count) break;
      tryAdd(q);
    }
  }

  return picked;
}

export function getLocalMissedQuestions() {
  const profile = getLearnerProfile();
  return Object.values(profile.missedQuestions).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
}

export function recordAcademyMilestone(moduleId, xpEarned = 50) {
  const profile = getLearnerProfile();
  const today = getTodayIso();
  const yesterday = getYesterdayIso();
  if (profile.lastStudyDate !== today) {
    profile.dailyStreak = profile.lastStudyDate === yesterday ? (profile.dailyStreak || 0) + 1 : 1;
    profile.bestStreak = Math.max(profile.bestStreak || 0, profile.dailyStreak);
    profile.lastStudyDate = today;
  }
  profile.xp += Math.max(0, Number(xpEarned) || 0);
  profile.modeCounts.ACADEMY = (profile.modeCounts.ACADEMY || 0) + 1;
  saveLearnerProfile(profile);
  return profile;
}

export function subscribeLearnerProfile(callback) {
  const handler = (e) => callback(e?.detail || getLearnerProfile());
  window.addEventListener(UPDATE_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(UPDATE_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}
