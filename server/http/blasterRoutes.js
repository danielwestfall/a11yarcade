// A11y-blaster REST endpoints: exam-bank questions for its quizzes, server-side grading
// (answer keys never leave the server ahead of an answer), missed-question logging and scores.
import { questionBank } from '../banks.js';
import { checkAuthRateLimit, checkPinGuessBudget, getClientIp } from '../lib/security.js';
import { gameStorage } from '../storage.js';
import { filterQuestionPool } from '../roomFactory.js';

const TRACKS = new Set(['cpacc', 'was', 'ads', 'all']);

// Blaster barriers are either physical ('phys') or digital ('web'); lean the question toward the same world.
const TOPIC_TAGS = {
  web: new Set(['keyboard', 'wcag', 'screen-reader', 'aria', 'captions', 'forms', 'focus', 'focus-management',
    'semantic-html', 'dialog', 'low-vision', 'accessible-name', 'custom-controls', 'dynamic-content', 'accessibility-tree']),
  phys: new Set(['built-environment-accessibility', 'universal-design', 'accommodation-vs-ud', 'assistive-technology',
    'end-user-impact', 'crpd-accessibility', 'cpacc-demographics-context', 'udl', 'accessibility-benefits'])
};

const MAX_FIXED = 400; // biggest district is well under this
const SCORE_PER_FIX = 100;
const SCORE_PER_RIGHT = 50;

const byId = () => {
  const m = new Map();
  for (const q of questionBank) m.set(q.id, q);
  return m;
};
let questionIndex = null;
function findQuestion(id) {
  if (!questionIndex || questionIndex.size !== questionBank.length) questionIndex = byId();
  return questionIndex.get(id) || null;
}

function cleanNickname(value) {
  const nick = typeof value === 'string' ? value.trim().slice(0, 18) : '';
  return nick && gameStorage.isSafeNickname(nick) ? nick : '';
}

function toInt(value, min, max) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function pickBlasterQuestion(track, topic, excludeIds = new Set()) {
  const pool = filterQuestionPool({ certTrack: track }).filter((q) => Array.isArray(q.choices) && q.choices.length >= 2);
  const fresh = pool.filter((q) => !excludeIds.has(q.id));
  const base = fresh.length ? fresh : pool;
  const tags = TOPIC_TAGS[topic];
  const themed = tags ? base.filter((q) => (q.tags || []).some((t) => tags.has(t))) : [];
  const from = themed.length ? themed : base;
  return from.length ? from[Math.floor(Math.random() * from.length)] : null;
}

export function registerBlasterRoutes(app) {
  // One question, without its answer key
  app.get('/api/blaster/question', (req, res) => {
    const track = String(req.query.track || 'cpacc').toLowerCase();
    if (!TRACKS.has(track)) return res.status(400).json({ success: false, error: 'Unknown track.' });
    const topic = req.query.topic === 'web' || req.query.topic === 'phys' ? req.query.topic : '';
    const exclude = new Set(String(req.query.exclude || '').split(',').filter(Boolean).slice(0, 200));
    const q = pickBlasterQuestion(track, topic, exclude);
    if (!q) return res.status(404).json({ success: false, error: 'No questions for that track.' });
    res.json({
      success: true,
      question: {
        id: q.id,
        stem: q.question,
        certification: q.certification,
        topic: q.topic,
        choices: q.choices.map((c) => ({ id: c.id, text: c.text }))
      }
    });
  });

  // Grade an answer; log a miss to the study hub when we know who missed it
  app.post('/api/blaster/check', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (!checkAuthRateLimit(`blaster-check:${getClientIp(req)}`, 300, 5 * 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many answers. Take a breath.' });
    }
    const q = typeof body.id === 'string' ? findQuestion(body.id) : null;
    if (!q) return res.status(404).json({ success: false, error: 'Question not found.' });
    const choice = q.choices.find((c) => c.id === body.choice);
    if (!choice) return res.status(400).json({ success: false, error: 'Unknown choice.' });
    const right = q.choices.find((c) => c.isCorrect) || q.choices.find((c) => c.id === q.correctAnswer);
    const correct = !!choice.isCorrect;
    const nickname = cleanNickname(body.nickname);
    if (!correct && nickname) {
      gameStorage.recordMissedQuestion({
        nickname,
        questionId: q.id,
        questionText: q.question,
        topic: q.topic,
        domain: q.domain,
        domainName: q.domainName,
        selectedChoiceId: choice.id,
        correctChoiceId: right?.id,
        explanation: q.explanation,
        funNote: q.funNote,
        cpaccRef: q.cpaccRef
      });
    }
    res.json({
      success: true,
      correct,
      answer: right ? { id: right.id, text: right.text } : null,
      explanation: q.explanation || '',
      citation: q.cpaccRef || q.citation || ''
    });
  });

  // Finished city: add it to the weekly and all-time leaderboards
  app.post('/api/blaster/result', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const nickname = cleanNickname(body.nickname);
    if (!nickname) return res.status(400).json({ success: false, error: 'Add a name to save your score.' });
    if (!checkAuthRateLimit(`blaster-result:${getClientIp(req)}`, 20, 60 * 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many results saved from here. Try again later.' });
    }
    // A name someone registered with a passcode needs that passcode, same as joining a live room
    if (gameStorage.isUserRegistered(nickname)) {
      const pin = typeof body.pin === 'string' || typeof body.pin === 'number' ? String(body.pin) : '';
      if (!pin) return res.status(401).json({ success: false, error: 'That name has a passcode. Enter it to save your score.', needsPin: true });
      if (!checkPinGuessBudget(nickname) || !gameStorage.getUserProfile(nickname, pin)) {
        return res.status(401).json({ success: false, error: 'That passcode does not match that name.', needsPin: true });
      }
    }
    const total = toInt(body.total, 1, MAX_FIXED);
    const fixed = toInt(body.fixed, 0, total);
    const right = toInt(body.right, 0, total * 2);
    const score = fixed * SCORE_PER_FIX + right * SCORE_PER_RIGHT;
    gameStorage.recordGame({
      roomPin: 'BLASTER',
      gameMode: 'BLASTER',
      players: [{ nickname, score, rank: 1 }],
      questionsCount: toInt(body.asked, 0, total * 2)
    });
    res.json({ success: true, score });
  });
}
