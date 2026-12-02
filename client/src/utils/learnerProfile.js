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

function createDefaultProfile() {
  return {
    version: 1,
    xp: 0,
    dailyStreak: 0,
    bestStreak: 0,
    lastStudyDate: null,
    totalAnswered: 0,
    totalCorrect: 0,
    domainStats: {}, // { 'CPACC:1': { attempts, correct, cert, domain } }
    modeCounts: {},  // { PRACTICE: 12, SOLO_GRAND_PRIX: 5, ... }
    missedQuestions: {}, // { [questionId]: { ...full question snapshot } }
    masteredFromMissed: [] // string[] of questionIds remediated
  };
}

export function getLearnerProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw);
    return {
      ...createDefaultProfile(),
      ...parsed,
      domainStats: parsed.domainStats && typeof parsed.domainStats === 'object' ? parsed.domainStats : {},
      modeCounts: parsed.modeCounts && typeof parsed.modeCounts === 'object' ? parsed.modeCounts : {},
      missedQuestions: parsed.missedQuestions && typeof parsed.missedQuestions === 'object' ? parsed.missedQuestions : {},
      masteredFromMissed: Array.isArray(parsed.masteredFromMissed) ? parsed.masteredFromMissed : []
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
    saveLearnerProfile(profile);
  }
  return profile;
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
