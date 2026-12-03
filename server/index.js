import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { gameStorage } from './storage.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

process.on('uncaughtException', (err) => {
  console.error('Unhandled Exception in Server:', err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

const app = express();
app.disable('x-powered-by');
// Render/Heroku-style single reverse proxy: makes req.ip the real client IP (rate limits)
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 1));
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

if (process.env.NODE_ENV === 'production' && allowedOrigins.length === 0) {
  console.warn('⚠️  ALLOWED_ORIGINS is not set: CORS and Socket.IO accept ANY origin. Set it to your deployed URL.');
}

const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser requests (tests/health checks) and any origin when ALLOWED_ORIGINS is not configured
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Origin not allowed by CORS'));
  },
  methods: ['GET', 'POST']
};

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});
app.use(cors(corsOptions));
app.use(express.json({ limit: '100kb' }));
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, error: 'Malformed JSON payload.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: 'Payload too large.' });
  }
  if (err && err.message === 'Origin not allowed by CORS') {
    return res.status(403).json({ success: false, error: 'Origin not allowed.' });
  }
  if (err) {
    console.error('Unhandled Express error:', err);
    return res.status(500).json({ success: false, error: 'Internal server error.' });
  }
  return next();
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: corsOptions,
  maxHttpBufferSize: 32 * 1024 // game events are tiny; blocks multi-MB payload abuse
});

// Anti-cheat helpers
function isValidChoiceId(q, choiceId) {
  return typeof choiceId === 'string' && Array.isArray(q?.choices) && q.choices.some((c) => c.id === choiceId);
}
const ANSWER_KEY_FIELDS = new Set(['isCorrect', 'correctAnswer', 'answer', 'isFlaw', 'explanation', 'rationale', 'quadrant', 'quadrantName', 'xPlacement', 'yPlacement', 'cpaccRef', 'funNote']);
function stripAnswerKeys(value) {
  if (Array.isArray(value)) return value.map(stripAnswerKeys);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (!ANSWER_KEY_FIELDS.has(k)) out[k] = stripAnswerKeys(v);
    }
    return out;
  }
  return value;
}
function pushTerminalLog(room, entry) {
  room.saboteur.terminalLogs.push(entry);
  if (room.saboteur.terminalLogs.length > 50) room.saboteur.terminalLogs = room.saboteur.terminalLogs.slice(-50);
}

const VALID_GAME_MODES = new Set([
  'CLASSIC',
  'HOT_POTATO',
  'GRAND_PRIX',
  'HIGH_ROLLER',
  'FLAW_FINDER',
  'SABOTEUR',
  'BOUNDARY_BRAWL',
  'BOSS_RAID'
]);

const MAX_ROOMS = 250;
const ROOM_IDLE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

function safeAck(callback, payload) {
  if (typeof callback === 'function') {
    try {
      callback(payload);
    } catch (e) {
      console.error('Socket ack error:', e.message);
    }
  }
}

function shuffleFisherYates(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function sanitizeAvatar(avatar, fallback = '🐱') {
  if (typeof avatar !== 'string') return fallback;
  const trimmed = avatar.trim();
  if (!trimmed || trimmed.length > 16) return fallback;
  return trimmed;
}

function sanitizePlayerPublic(p) {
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
    hotSeatStreak: p.hotSeatStreak || 0
  };
}

function sanitizePlayerList(room) {
  return Array.from(room.players.values()).map(sanitizePlayerPublic);
}

// Lightweight sliding-window rate limiter for PIN auth & profile lookups
const authRateBuckets = new Map();
// Prune stale buckets so random nicknames cannot grow memory unbounded
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of authRateBuckets) {
    if (!b.length || now - b[b.length - 1] > 15 * 60 * 1000) authRateBuckets.delete(k);
  }
}, 5 * 60 * 1000).unref();
// One PIN-guess budget per nickname shared by /api/user/auth, /api/user/profile, create-room, and join-room
function checkPinGuessBudget(nickname) {
  const safeNick = typeof nickname === 'string' ? nickname.trim().toLowerCase() : '';
  return checkAuthRateLimit(`pin:${safeNick}`, 10, 15 * 60 * 1000);
}
function checkAuthRateLimit(key, maxAttempts = 20, windowMs = 5 * 60 * 1000) {
  const now = Date.now();
  const bucket = authRateBuckets.get(key) || [];
  const fresh = bucket.filter((ts) => now - ts < windowMs);
  if (fresh.length >= maxAttempts) {
    authRateBuckets.set(key, fresh);
    return false;
  }
  fresh.push(now);
  authRateBuckets.set(key, fresh);
  return true;
}

function selectDiverseRoundQuestions(pool, count) {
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

const HOST_RECONNECT_GRACE_MS = 30 * 1000;

function clearRoomTimers(room) {
  if (!room) return;
  if (room.hostGraceTimer) {
    clearTimeout(room.hostGraceTimer);
    room.hostGraceTimer = null;
  }
  if (room.timer) {
    clearInterval(room.timer);
    room.timer = null;
  }
  if (room.saboteur?.standupTimer) {
    clearInterval(room.saboteur.standupTimer);
    room.saboteur.standupTimer = null;
  }
  if (room.saboteur?.standupResumeTimeout) {
    clearTimeout(room.saboteur.standupResumeTimeout);
    room.saboteur.standupResumeTimeout = null;
  }
  if (room.boundaryBrawl?.activeChallenge?.timer) {
    clearInterval(room.boundaryBrawl.activeChallenge.timer);
    room.boundaryBrawl.activeChallenge.timer = null;
  }
  if (room.grandPrix?.pitTimers) {
    for (const timer of room.grandPrix.pitTimers.values()) {
      clearInterval(timer);
    }
    room.grandPrix.pitTimers.clear();
  }
  if (Array.isArray(room.botTimers)) {
    for (const t of room.botTimers) clearTimeout(t);
    room.botTimers = [];
  }
}

function scheduleBotTimer(room, fn, delayMs) {
  if (!room) return null;
  if (!Array.isArray(room.botTimers)) room.botTimers = [];
  const t = setTimeout(() => {
    room.botTimers = room.botTimers.filter(id => id !== t);
    if (!rooms.has(room.pin)) return;
    fn();
  }, delayMs);
  room.botTimers.push(t);
  return t;
}

function resolveBossScenario(bossId, certTrack) {
  if (bossId && typeof bossId === 'string') {
    const byId = bossRaidsBank.find(b => b.id === bossId);
    if (byId) return byId;
  }
  const track = String(certTrack || '').toLowerCase();
  if (track === 'was' || track === 'ads' || track === 'cpacc') {
    const byTrack = bossRaidsBank.find(b => (b.certification || 'CPACC').toLowerCase() === track);
    if (byTrack) return byTrack;
  }
  return bossRaidsBank[0] || null;
}

function buildBossShields(scenario) {
  if (!scenario || !scenario.shields) return {};
  const s = {};
  Object.keys(scenario.shields).forEach(k => {
    s[k] = { ...scenario.shields[k], hp: scenario.shields[k].maxHp };
  });
  return s;
}

function filterScenariosByCertAndDomain(bank, certTrack, selectedDomain) {
  let pool = [...bank];
  const track = String(certTrack || 'all').toLowerCase();
  if (track !== 'all') {
    const byCert = pool.filter(item => (item.certification || 'CPACC').toLowerCase() === track);
    if (byCert.length > 0) pool = byCert;
  }
  if (selectedDomain && selectedDomain !== 'all') {
    const byDom = pool.filter(item => item.domain === parseInt(selectedDomain, 10));
    if (byDom.length > 0) pool = byDom;
  }
  return pool;
}

const AI_CADET_PROFILES = [
  { id: 'bot-cadet-1', nickname: 'Ada Bot (AI)', avatar: '🤖', accuracy: 0.78 },
  { id: 'bot-cadet-2', nickname: 'ARIA Bot (AI)', avatar: '⚡', accuracy: 0.60 }
];

function syncAiCadets(room, enabled) {
  if (!room) return;
  if (enabled) {
    for (const bot of AI_CADET_PROFILES) {
      if (!room.players.has(bot.id)) {
        room.players.set(bot.id, {
          id: bot.id,
          nickname: bot.nickname,
          avatar: bot.avatar,
          isBot: true,
          botAccuracy: bot.accuracy,
          score: 0,
          streak: 0,
          hotSeatStreak: 0,
          answers: {},
          chips: 1000,
          currentWager: 100,
          distance: 0,
          gear: 1,
          currentGear: 1,
          inPit: false,
          pitTimeLeft: 0,
          questionsAnswered: 0,
          answeredQuestionIds: [],
          finished: false,
          finishRank: null,
          ap: 0,
          isSaboteur: false,
          isFrozen: false,
          patchesApplied: 0,
          recentAnswers: [],
          cardsPlaced: 0,
          challengesInitiated: 0,
          challengesWon: 0,
          damageDealt: 0,
          nodesCompleted: 0
        });
      }
    }
  } else {
    for (const bot of AI_CADET_PROFILES) {
      room.players.delete(bot.id);
    }
  }
}

function recordMatchRoundInsight(room, entry) {
  if (!room) return;
  if (!Array.isArray(room.matchLog)) room.matchLog = [];
  room.matchLog.push(entry);
}

function buildMatchInsights(room) {
  const rounds = Array.isArray(room?.matchLog) ? room.matchLog : [];
  const byDomain = {};
  let totalAnswers = 0;
  let totalCorrect = 0;
  for (const r of rounds) {
    const domKey = r.domainName || `Domain ${r.domain || 1}`;
    if (!byDomain[domKey]) {
      byDomain[domKey] = { domainName: domKey, correct: 0, total: 0 };
    }
    byDomain[domKey].correct += r.correctCount || 0;
    byDomain[domKey].total += r.totalCount || 0;
    totalCorrect += r.correctCount || 0;
    totalAnswers += r.totalCount || 0;
  }
  const domainBreakdown = Object.values(byDomain).map(d => ({
    ...d,
    accuracyPct: d.total > 0 ? Math.round((d.correct / d.total) * 100) : 0
  }));
  const topMissed = rounds
    .filter(r => (r.totalCount || 0) > 0 && (r.correctCount || 0) < (r.totalCount || 0))
    .map(r => ({
      question: r.question,
      domainName: r.domainName,
      topic: r.topic || '',
      cpaccRef: r.cpaccRef || '',
      accuracyPct: Math.round(((r.correctCount || 0) / r.totalCount) * 100),
      correctCount: r.correctCount || 0,
      totalCount: r.totalCount || 0
    }))
    .sort((a, b) => a.accuracyPct - b.accuracyPct)
    .slice(0, 6);

  return {
    roomPin: room?.pin || '',
    gameMode: room?.gameMode || 'CLASSIC',
    certTrack: room?.settings?.certTrack || 'all',
    totalRounds: rounds.length,
    overallAccuracyPct: totalAnswers > 0 ? Math.round((totalCorrect / totalAnswers) * 100) : 0,
    domainBreakdown,
    topMissed
  };
}

// Load Taxonomy early so normalizeQuestion can resolve domainName labels
const taxonomyPath = path.join(__dirname, '..', 'data', 'quiz-bank', 'taxonomy.json');
let taxonomyData = null;
const domainLabelById = new Map();
const SECTION_TOPIC_BY_ID = new Map(); // 'ADS-D1-A' -> 'Write accessible inclusive content'
try {
  if (fs.existsSync(taxonomyPath)) {
    taxonomyData = JSON.parse(fs.readFileSync(taxonomyPath, 'utf8'));
    (taxonomyData?.certifications || []).forEach((cert) => {
      (cert.domains || []).forEach((dom) => {
        if (dom.id && dom.label) {
          domainLabelById.set(dom.id.toUpperCase(), dom.label);
        }
        (dom.sections || []).forEach((sec) => {
          if (sec.id && sec.label) SECTION_TOPIC_BY_ID.set(sec.id.toUpperCase(), sec.label.replace(/^[\d.]+\s+/, ''));
        });
      });
    });
  }
} catch (err) {
  console.error('Failed to load taxonomy.json:', err.message);
}

function pickValidCitationUrl(raw) {
  if (Array.isArray(raw?.source_refs)) {
    const valid = raw.source_refs.find((r) => typeof r?.url === 'string' && /^https?:\/\//i.test(r.url.trim()));
    if (valid) return valid.url.trim();
  }
  const fallback = raw?.citationUrl || raw?.url || null;
  return typeof fallback === 'string' && /^https?:\/\//i.test(fallback.trim()) ? fallback.trim() : null;
}

// Maps legacy question IDs to appropriate taxonomy section IDs
function mapLegacySection(q) {
  if (q.section_id) return q.section_id;
  if (!q.id) return 'UNKNOWN';

  if (q.id.startsWith('cpacc-d1')) {
    const num = parseInt(q.id.replace('cpacc-d1-', ''), 10);
    if (num <= 5) return 'CPACC-D1-A'; // Theoretical Models
    if (num <= 10) return 'CPACC-D1-B'; // Disability Categories & Barriers
    return 'CPACC-D1-C'; // Assistive Tech
  } else if (q.id.startsWith('cpacc-d2')) {
    const num = parseInt(q.id.replace('cpacc-d2-', ''), 10);
    if (num <= 5) return 'CPACC-D2-E'; // Principles of Universal Design
    if (num <= 10) return 'CPACC-D2-F'; // UDL
    return 'CPACC-D2-C'; // WCAG Principles
  } else if (q.id.startsWith('cpacc-d3')) {
    const num = parseInt(q.id.replace('cpacc-d3-', ''), 10);
    if (num <= 5) return 'CPACC-D3-D'; // Laws & Regulations
    return 'CPACC-D3-F'; // Integrating ICT Accessibility
  } else if (q.id.startsWith('cpacc-bonus')) {
    if (q.domain === 1) return 'CPACC-D1-B';
    if (q.domain === 3) return 'CPACC-D3-E';
    return 'CPACC-D2-C';
  } else if (q.id.startsWith('was-d1')) {
    return 'WAS-D1-B'; // Semantic HTML & Custom Controls
  } else if (q.id.startsWith('was-d2')) {
    return 'WAS-D2-B'; // Guidelines, Conformance & WCAG-EM
  } else if (q.id.startsWith('was-d3')) {
    return 'WAS-D3-A'; // Severity & Prioritization
  } else if (q.id.startsWith('ads-')) {
    return q.section_id || 'ADS-D1-A';
  }
  return 'UNKNOWN';
}

// Universal Question Record Normalizer
function normalizeQuestion(raw, defaultCert = 'CPACC') {
  if (!raw) return null;

  const cert = raw.certification_id || (raw.id?.startsWith('was-') ? 'WAS' : raw.id?.startsWith('ads-') ? 'ADS' : defaultCert);
  const sectionId = mapLegacySection(raw);

  let domainNum = 1;
  if (typeof raw.domain === 'number') {
    domainNum = raw.domain;
  } else if (typeof raw.domain_id === 'string') {
    const match = raw.domain_id.match(/-D(\d)/i);
    if (match) domainNum = parseInt(match[1], 10);
  }

  const resolvedDomainId = raw.domain_id || `${cert}-D${domainNum}`;
  const resolvedDomainName = raw.domainName || domainLabelById.get(resolvedDomainId.toUpperCase()) || `${cert} Domain ${domainNum}`;

  // Tags / Subject derivation
  let tags = [];
  if (Array.isArray(raw.tags)) {
    tags = raw.tags;
  } else if (raw.topic) {
    tags = [raw.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')];
  }

  // Already normalized legacy arcade format
  if (raw.question && Array.isArray(raw.choices)) {
    const legacyCitation = raw.citation || raw.cpaccRef || raw.wasRef || `${cert} Body of Knowledge`;
    return {
      ...raw,
      domain: domainNum,
      domain_id: resolvedDomainId,
      domainName: resolvedDomainName,
      section_id: sectionId,
      concept_id: raw.concept_id || '',
      variant_group_id: raw.variant_group_id || '',
      tags,
      certification: cert,
      citation: legacyCitation,
      cpaccRef: raw.cpaccRef || legacyCitation,
      citationUrl: pickValidCitationUrl(raw)
    };
  }

  // Structured Quiz-Bank schema format
  const questionText = raw.stem || raw.question || 'Accessibility Question';

  const shapes = ['triangle', 'diamond', 'circle', 'square'];
  let choices = [];
  if (raw.type === 'true_false' || typeof raw.answer === 'boolean') {
    const isAnswerTrue = raw.answer === true || String(raw.answer).toLowerCase() === 'true';
    choices = [
      { id: 'A', text: 'True', shape: 'triangle', isCorrect: isAnswerTrue },
      { id: 'B', text: 'False', shape: 'square', isCorrect: !isAnswerTrue }
    ];
  } else if (Array.isArray(raw.options)) {
    const normalizedAnswer = typeof raw.answer === 'string' ? raw.answer.toUpperCase() : raw.answer;
    choices = raw.options.map((opt, idx) => {
      const optId = typeof opt.id === 'string' ? opt.id.toUpperCase() : opt.id;
      return {
        id: optId,
        text: opt.text,
        shape: shapes[idx % shapes.length],
        isCorrect: optId === normalizedAnswer
      };
    });
  } else if (Array.isArray(raw.choices)) {
    choices = raw.choices.map((c, idx) => ({
      ...c,
      shape: c.shape || shapes[idx % shapes.length]
    }));
  }

  const citation = raw.source_refs?.[0]?.locator ||
                   raw.source_refs?.[0]?.source_id ||
                   raw.citation ||
                   raw.cpaccRef ||
                   raw.wasRef ||
                   `${cert} Body of Knowledge`;

  const citationUrl = pickValidCitationUrl(raw);

  // concept_id ends in a counter for ADS (e.g. 'ads-1-1-competency-1'), so a greedy prefix strip
  // yields '1'. Prefer the taxonomy section label; reject purely numeric derivations.
  const conceptTopic = raw.concept_id ? raw.concept_id.replace(/^([a-z0-9]+-)+/i, '').replace(/-/g, ' ').toUpperCase() : '';
  const topic = raw.topic ||
                SECTION_TOPIC_BY_ID.get(String(sectionId || raw.section_id || '').toUpperCase()) ||
                (/^\d+$/.test(conceptTopic) ? '' : conceptTopic) ||
                raw.section_id ||
                'Accessibility Standard';

  const correctAnswer = typeof raw.answer === 'boolean'
    ? (raw.answer ? 'A' : 'B')
    : (typeof raw.answer === 'string' ? raw.answer.toUpperCase() : (choices.find(c => c.isCorrect)?.id || 'A'));

  return {
    id: raw.id,
    question: questionText,
    domain: domainNum,
    domain_id: resolvedDomainId,
    domainName: resolvedDomainName,
    section_id: sectionId,
    concept_id: raw.concept_id || '',
    variant_group_id: raw.variant_group_id || '',
    tags,
    certification: cert,
    topic,
    difficulty: raw.difficulty || 'medium',
    choices,
    correctAnswer,
    explanation: raw.explanation || 'Refer to the official IAAP Body of Knowledge.',
    citation,
    cpaccRef: citation,
    citationUrl,
    funNote: raw.funNote || ''
  };
}

// Load Question Banks (CPACC, WAS & ADS)
let questionBank = [];
const cpaccPath = path.join(__dirname, '..', 'data', 'questions.json');
const cpaccAltPath = path.join(__dirname, '..', 'data', 'questions_cpacc.json');
const qbCpaccPath = path.join(__dirname, '..', 'data', 'quiz-bank', 'cpacc.json');
const wasPath = path.join(__dirname, '..', 'data', 'questions_was.json');
const qbWasPath = path.join(__dirname, '..', 'data', 'quiz-bank', 'was.json');
const qbAdsPath = path.join(__dirname, '..', 'data', 'quiz-bank', 'ads.json');

try {
  const bankMap = new Map();

  const loadAndIngest = (filePath, cert) => {
    if (fs.existsSync(filePath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (Array.isArray(raw)) {
          raw.forEach(item => {
            const norm = normalizeQuestion(item, cert);
            if (norm && norm.id && !bankMap.has(norm.id)) {
              bankMap.set(norm.id, norm);
            }
          });
        }
      } catch (e) {
        console.error(`Error parsing ${filePath}:`, e.message);
      }
    }
  };

  // Load structured banks first so remediated IDs take precedence over any legacy duplicates
  loadAndIngest(qbCpaccPath, 'CPACC');
  loadAndIngest(cpaccPath, 'CPACC');
  loadAndIngest(cpaccAltPath, 'CPACC');

  loadAndIngest(qbWasPath, 'WAS');
  loadAndIngest(wasPath, 'WAS');

  loadAndIngest(qbAdsPath, 'ADS');

  questionBank = Array.from(bankMap.values());
  const cpaccTotal = questionBank.filter(q => q.certification === 'CPACC').length;
  const wasTotal = questionBank.filter(q => q.certification === 'WAS').length;
  const adsTotal = questionBank.filter(q => q.certification === 'ADS').length;
  console.log(`Loaded ${questionBank.length} questions total (${cpaccTotal} CPACC, ${wasTotal} WAS, ${adsTotal} ADS).`);
} catch (err) {
  console.error('Failed to load question banks:', err.message);
}

// Load Policy Flaws Bank (Mode 7: Flaw Finder)
const flawsPath = path.join(__dirname, '..', 'data', 'policy_flaws.json');
let policyFlawsBank = [];
try {
  const data = fs.readFileSync(flawsPath, 'utf8');
  policyFlawsBank = JSON.parse(data);
  console.log(`Loaded ${policyFlawsBank.length} scenarios from policy flaws bank.`);
} catch (err) {
  console.error('Failed to load policy_flaws.json:', err.message);
}

// Load Boundary Cards Bank (Mode 4: Boundary Line Brawl)
const boundaryCardsPath = path.join(__dirname, '..', 'data', 'boundary_cards.json');
let boundaryCardsBank = [];
try {
  const data = fs.readFileSync(boundaryCardsPath, 'utf8');
  boundaryCardsBank = JSON.parse(data);
  console.log(`Loaded ${boundaryCardsBank.length} cards from boundary cards bank.`);
} catch (err) {
  console.error('Failed to load boundary_cards.json:', err.message);
}

// Load Boss Raids Bank (Mode 8: The Enterprise Boss Raid)
const bossRaidsPath = path.join(__dirname, '..', 'data', 'boss_raids.json');
let bossRaidsBank = [];
try {
  const data = fs.readFileSync(bossRaidsPath, 'utf8');
  bossRaidsBank = JSON.parse(data);
  console.log(`Loaded ${bossRaidsBank.length} boss raid scenarios from boss raids bank.`);
} catch (err) {
  console.error('Failed to load boss_raids.json:', err.message);
}

// REST Endpoints
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    activeRooms: rooms.size,
    questionCounts: {
      total: questionBank.length,
      cpacc: questionBank.filter((q) => q.certification === 'CPACC').length,
      was: questionBank.filter((q) => q.certification === 'WAS').length,
      ads: questionBank.filter((q) => q.certification === 'ADS').length
    }
  });
});

app.get('/api/flaws', (req, res) => {
  res.json(stripAnswerKeys(policyFlawsBank));
});

app.get('/api/boundary-cards', (req, res) => {
  res.json(stripAnswerKeys(boundaryCardsBank));
});

app.get('/api/boss-raids', (req, res) => {
  res.json(stripAnswerKeys(bossRaidsBank));
});

// Taxonomy Endpoint (with real-time section question counts & health indicators)
app.get('/api/taxonomy', (req, res) => {
  const { track } = req.query;
  const targetTrack = (track || 'all').toLowerCase();

  const counts = {};
  questionBank.forEach(q => {
    if (q.section_id) {
      counts[q.section_id] = (counts[q.section_id] || 0) + 1;
    }
  });

  if (!taxonomyData || !Array.isArray(taxonomyData.certifications)) {
    return res.json({ certifications: [] });
  }

  const enrichedCerts = taxonomyData.certifications
    .filter(c => targetTrack === 'all' || c.id.toLowerCase() === targetTrack)
    .map(c => ({
      ...c,
      domains: (c.domains || []).map(d => ({
        ...d,
        sections: (d.sections || []).map(s => {
          const count = counts[s.id] || 0;
          let status = 'healthy';
          if (count < 5) status = 'critical';
          else if (count < 10) status = 'low';
          return {
            ...s,
            count,
            status,
            warning: count < 5 ? `Critical (< 5): only ${count} items` : count < 10 ? `Low (< 10): ${count} items` : null
          };
        })
      }))
    }));

  res.json({ certifications: enrichedCerts });
});

// Section Audit Endpoint (Reports sections with low or critical counts)
app.get('/api/sections/audit', (req, res) => {
  const counts = {};
  questionBank.forEach(q => {
    if (q.section_id) counts[q.section_id] = (counts[q.section_id] || 0) + 1;
  });

  const critical = [];
  const low = [];
  const healthy = [];

  if (taxonomyData && Array.isArray(taxonomyData.certifications)) {
    taxonomyData.certifications.forEach(c => {
      (c.domains || []).forEach(d => {
        (d.sections || []).forEach(s => {
          const count = counts[s.id] || 0;
          const entry = {
            id: s.id,
            label: s.label,
            certification: c.id,
            domainId: d.id,
            count
          };
          if (count < 5) critical.push(entry);
          else if (count < 10) low.push(entry);
          else healthy.push(entry);
        });
      });
    });
  }

  res.json({
    totalSections: critical.length + low.length + healthy.length,
    critical,
    low,
    healthy,
    summary: `Found ${critical.length} critical section(s) (< 5 items) and ${low.length} low section(s) (< 10 items).`
  });
});

// Subjects / Tags Endpoint
app.get('/api/subjects', (req, res) => {
  const { track } = req.query;
  const targetTrack = (track || 'all').toLowerCase();

  const subjectMap = {};
  questionBank.forEach(q => {
    if (targetTrack !== 'all' && q.certification?.toLowerCase() !== targetTrack) return;
    const tags = Array.isArray(q.tags) && q.tags.length > 0 ? q.tags : [q.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')];
    tags.forEach(t => {
      const clean = t.toLowerCase().trim();
      if (!clean) return;
      subjectMap[clean] = (subjectMap[clean] || 0) + 1;
    });
  });

  const subjects = Object.entries(subjectMap)
    .filter(([_, count]) => count >= 4)
    .sort((a, b) => b[1] - a[1])
    .map(([id, count]) => ({
      id,
      label: id.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
      count
    }));

  res.json(subjects);
});

app.get('/api/questions', (req, res) => {
  const { domain, difficulty, limit, track, cert, sections, section, subjects, subject } = req.query;
  const certTrack = (track || cert || 'all').toLowerCase();

  let filtered = [...questionBank];
  if (certTrack !== 'all') {
    filtered = filtered.filter(q => q.certification?.toLowerCase() === certTrack);
  }
  if (domain && domain !== 'all') {
    filtered = filtered.filter(q => q.domain === parseInt(domain, 10));
  }
  if (difficulty && difficulty !== 'all') {
    filtered = filtered.filter(q => q.difficulty === difficulty);
  }

  // Multi-section filter
  const rawSections = sections || section;
  if (rawSections) {
    const secList = (Array.isArray(rawSections) ? rawSections : String(rawSections).split(',')).map(s => s.trim()).filter(Boolean);
    if (secList.length > 0) {
      const secSet = new Set(secList);
      filtered = filtered.filter(q => q.section_id && secSet.has(q.section_id));
    }
  }

  // Multi-subject filter
  const rawSubjects = subjects || subject;
  if (rawSubjects) {
    const subList = (Array.isArray(rawSubjects) ? rawSubjects : String(rawSubjects).split(',')).map(s => s.trim().toLowerCase()).filter(Boolean);
    if (subList.length > 0) {
      const subSet = new Set(subList);
      filtered = filtered.filter(q => {
        const qTags = (q.tags || []).map(t => t.toLowerCase());
        const qTopic = (q.topic || '').toLowerCase();
        return qTags.some(t => subSet.has(t)) || subSet.has(qTopic);
      });
    }
  }

  if (limit) {
    const lim = Math.min(200, Math.max(1, parseInt(limit, 10) || 10));
    filtered = shuffleFisherYates(filtered).slice(0, lim);
  }
  res.json(stripAnswerKeys(filtered));
});

app.get('/api/domains', (req, res) => {
  const track = (req.query.track || req.query.cert || 'all').toLowerCase();
  if (track === 'was') {
    res.json([
      { id: 'all', name: 'All WAS Domains (Web Accessibility Specialist)' },
      { id: 1, name: 'Domain 1: Creating Accessible Web Solutions (WCAG/ARIA/HTML)' },
      { id: 2, name: 'Domain 2: Identifying Accessibility Issues & Auditing' },
      { id: 3, name: 'Domain 3: Offering Remediation & Accessibility Strategies' }
    ]);
  } else if (track === 'cpacc') {
    res.json([
      { id: 'all', name: 'All CPACC Domains (Core Competencies)' },
      { id: 1, name: 'Domain 1: Disabilities, Challenges & Assistive Tech' },
      { id: 2, name: 'Domain 2: Accessibility & Universal Design (WCAG)' },
      { id: 3, name: 'Domain 3: Standards, Laws & Management Strategies' }
    ]);
  } else if (track === 'ads') {
    res.json([
      { id: 'all', name: 'All ADS Domains (Accessible Document Specialist)' },
      { id: 1, name: 'Domain 1: Creating Electronic Documents (25%)' },
      { id: 2, name: 'Domain 2: Remediating Electronic Documents (25%)' },
      { id: 3, name: 'Domain 3: Auditing & Testing Document Accessibility (25%)' },
      { id: 4, name: 'Domain 4: Document Accessibility Planning & Training (15%)' },
      { id: 5, name: 'Domain 5: Policy Promotion, Advocacy & Advising (10%)' }
    ]);
  } else {
    res.json([
      { id: 'all', name: 'All Domains (IAAP CPACC · WAS · ADS Suite)' },
      { id: 1, name: 'Domain 1: Disabilities · Web Solutions · Document Creation' },
      { id: 2, name: 'Domain 2: Universal Design · Auditing · Document Remediation' },
      { id: 3, name: 'Domain 3: Standards & Laws · Remediation · Document Auditing' },
      { id: 4, name: 'Domain 4: Document Planning & Training (ADS)' },
      { id: 5, name: 'Domain 5: Policy Promotion, Advocacy & Advising (ADS)' }
    ]);
  }
});

// Leaderboard & Study Endpoints
app.get('/api/leaderboard/weekly', (req, res) => {
  const leaderboard = gameStorage.getWeeklyLeaderboard();
  res.json({ leaderboard });
});

app.get('/api/leaderboard/all-time', (req, res) => {
  const leaderboard = gameStorage.getAllTimeLeaderboard();
  res.json({ leaderboard });
});

app.get('/api/study/missed', (req, res) => {
  const nickname = String(req.query.nickname || '').trim();
  // No cross-player dump: the cohort view ('all') leaked every player's misses without auth
  if (!nickname || nickname.toLowerCase() === 'all') return res.json({ missed: [] });
  const missed = gameStorage.getMissedQuestions(nickname);
  res.json({ missed });
});

// 4-digit PIN Authentication & Profiles (rate-limited)
app.post('/api/user/auth', (req, res) => {
  const { nickname, pin, avatar } = req.body && typeof req.body === 'object' ? req.body : {};
  if (typeof nickname !== 'string' || (pin !== undefined && typeof pin !== 'string' && typeof pin !== 'number')) {
    return res.status(400).json({ success: false, error: 'Please choose a valid nickname.' });
  }
  const rateKey = `auth:${req.ip}`;
  if (!checkAuthRateLimit(rateKey, 60, 5 * 60 * 1000) || !checkPinGuessBudget(nickname)) {
    return res.status(429).json({ success: false, error: 'Too many passcode attempts. Please wait a few minutes.' });
  }
  const result = gameStorage.registerOrVerifyUser({ nickname, pin: pin !== undefined ? String(pin) : '', avatar });
  if (!result.success) {
    return res.status(400).json(result);
  }
  res.json(result);
});

app.post('/api/user/profile', (req, res) => {
  const { nickname, pin } = req.body && typeof req.body === 'object' ? req.body : {};
  if (typeof nickname !== 'string' || (pin !== undefined && typeof pin !== 'string' && typeof pin !== 'number')) {
    return res.status(400).json({ success: false, error: 'Please provide a valid nickname and 4-digit PIN.' });
  }
  const rateKey = `profile:${req.ip}`;
  if (!checkAuthRateLimit(rateKey, 60, 5 * 60 * 1000) || !checkPinGuessBudget(nickname)) {
    return res.status(429).json({ success: false, error: 'Too many profile lookup attempts. Please wait.' });
  }
  const profile = gameStorage.getUserProfile(nickname, pin);
  if (!profile) {
    return res.status(404).json({ success: false, error: 'User profile not found or PIN incorrect.' });
  }
  res.json({ success: true, profile });
});

// GET /api/user/profile removed: PINs must never travel in query strings (use POST).

app.get('/api/boss-raids', (req, res) => {
  res.json(
    bossRaidsBank.map(b => ({
      id: b.id,
      certification: b.certification || 'CPACC',
      name: b.name,
      title: b.title,
      avatar: b.avatar,
      description: b.description
    }))
  );
});

// Game Rooms State Management
const rooms = new Map();

function generatePin() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 200; attempt++) {
    let pin = '';
    for (let i = 0; i < 4; i++) {
      pin += letters.charAt(Math.floor(Math.random() * letters.length));
    }
    if (!rooms.has(pin)) return pin;
  }
  throw new Error('Unable to allocate unique room PIN');
}

// Periodically evict stale rooms to prevent unbounded memory growth
const roomSweeperInterval = setInterval(() => {
  const now = Date.now();
  for (const [pin, room] of rooms.entries()) {
    if (now - (room.lastActivityAt || now) > ROOM_IDLE_TTL_MS) {
      clearRoomTimers(room);
      io.to(pin).emit('host-disconnected');
      rooms.delete(pin);
      console.log(`Evicted idle room ${pin} after TTL expiration.`);
    }
  }
}, 15 * 60 * 1000);
roomSweeperInterval.unref();

// Per-round state is keyed by socket.id; move it to the new socket on reconnect so
// "already answered / already wagered / already attempted" guards survive a reconnect.
function remapSocketKeyedState(room, oldId, newId) {
  if (!oldId || oldId === newId) return;
  const moveMapKey = (m) => { if (m instanceof Map && m.has(oldId)) { m.set(newId, m.get(oldId)); m.delete(oldId); } };
  const moveSet = (st) => { if (st instanceof Set && st.has(oldId)) { st.delete(oldId); st.add(newId); } };
  moveMapKey(room.answersThisRound);
  moveMapKey(room.hotPotato?.submissions);
  moveMapKey(room.highRoller?.wagers);
  moveMapKey(room.highRoller?.submissions);
  moveMapKey(room.flawFinder?.submissions);
  moveMapKey(room.bossRaid?.combatSubmissions);
  moveSet(room.bossRaid?.capstoneAttemptedBy);
  moveMapKey(room.saboteur?.activeStandup?.votes);
  if (room.saboteur && room.saboteur.saboteurId === oldId) room.saboteur.saboteurId = newId;
  const ch = room.boundaryBrawl?.activeChallenge;
  if (ch) { moveSet(ch.thumbsUp); moveSet(ch.thumbsDown); }
  for (const pl of room.boundaryBrawl?.placements?.values?.() || []) {
    if (pl.placedBy?.id === oldId) pl.placedBy = { ...pl.placedBy, id: newId };
  }
  if (ch?.challenger?.id === oldId) ch.challenger = { ...ch.challenger, id: newId };
  if (ch?.defender?.id === oldId) ch.defender = { ...ch.defender, id: newId };
}

function sanitizeQuestionForPlayers(q) {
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

io.on('connection', (socket) => {
  console.log(`Socket connected: ${socket.id}`);

  // Helper: cleanly detach socket from any previous room before creating/joining a new one
  function detachSocketFromPreviousRoom(sock) {
    const prevPin = sock.data.roomPin;
    if (!prevPin) return;
    const prevRoom = rooms.get(prevPin);
    if (prevRoom) {
      if (sock.data.isHost && prevRoom.hostSocketId === sock.id) {
        clearRoomTimers(prevRoom);
        io.to(prevPin).emit('host-disconnected');
        rooms.delete(prevPin);
      } else if (prevRoom.players.has(sock.id)) {
        const pitT = prevRoom.grandPrix?.pitTimers?.get(sock.id);
        if (pitT) {
          clearInterval(pitT);
          prevRoom.grandPrix.pitTimers.delete(sock.id);
        }
        prevRoom.players.delete(sock.id);
        prevRoom.answersThisRound.delete(sock.id);
        io.to(prevPin).emit('player-list-update', sanitizePlayerList(prevRoom));
      }
    }
    sock.leave(prevPin);
    sock.data.roomPin = null;
    sock.data.isHost = false;
    sock.data.isPlayer = false;
  }

  // ==========================================
  // 1. Room Creation (Multi-Mode)
  // ==========================================
  socket.on('create-room', (rawSettings, callback) => {
    const settings = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
    detachSocketFromPreviousRoom(socket);

    if (rooms.size >= MAX_ROOMS) {
      return safeAck(callback, { success: false, error: 'Server room capacity reached. Please try again shortly.' });
    }

    let pin;
    try {
      pin = generatePin();
    } catch {
      return safeAck(callback, { success: false, error: 'Unable to generate a room PIN right now.' });
    }

    const requestedMode = typeof settings.gameMode === 'string' ? settings.gameMode.toUpperCase() : 'CLASSIC';
    const gameMode = VALID_GAME_MODES.has(requestedMode) ? requestedMode : 'CLASSIC';
    const rawTime = typeof settings.timeLimit === 'number' && Number.isFinite(settings.timeLimit) ? Math.round(settings.timeLimit) : 20;
    const timeLimit = Math.min(600, Math.max(0, rawTime));
    const questionCount = Math.min(100, Math.max(1, parseInt(settings.questionCount, 10) || 10));
    const selectedDomain = settings.domain || 'all';
    const certTrack = (settings.certTrack || settings.track || 'all').toLowerCase();

    // Multi-section and Multi-subject extraction
    const rawSections = settings.sections || settings.section;
    const selectedSections = rawSections
      ? (Array.isArray(rawSections) ? rawSections : String(rawSections).split(',')).map(s => s.trim()).filter(Boolean)
      : [];

    const rawSubjects = settings.subjects || settings.subject;
    const selectedSubjects = rawSubjects
      ? (Array.isArray(rawSubjects) ? rawSubjects : String(rawSubjects).split(',')).map(s => s.trim().toLowerCase()).filter(Boolean)
      : [];

    let pool = [...questionBank];
    if (certTrack !== 'all') {
      pool = pool.filter(q => q.certification?.toLowerCase() === certTrack);
    }
    if (selectedDomain !== 'all') {
      pool = pool.filter(q => q.domain === parseInt(selectedDomain, 10));
    }
    if (selectedSections.length > 0) {
      const secSet = new Set(selectedSections);
      pool = pool.filter(q => q.section_id && secSet.has(q.section_id));
    }
    if (selectedSubjects.length > 0) {
      const subSet = new Set(selectedSubjects);
      pool = pool.filter(q => {
        const qTags = (q.tags || []).map(t => t.toLowerCase());
        const qTopic = (q.topic || '').toLowerCase();
        return qTags.some(t => subSet.has(t)) || subSet.has(qTopic);
      });
    }

    let poolWarning = null;
    let chosenQuestions = [];
    let effectivePool = pool;
    if (pool.length === 0) {
      poolWarning = 'No questions matched the selected section/subject filter. Falling back to active track pool.';
      let fallbackPool = questionBank.filter(q => certTrack === 'all' || q.certification?.toLowerCase() === certTrack);
      if (fallbackPool.length === 0) fallbackPool = [...questionBank];
      effectivePool = fallbackPool;
      chosenQuestions = selectDiverseRoundQuestions(fallbackPool, questionCount);
    } else {
      if (pool.length < questionCount) {
        poolWarning = `Selected section(s)/subject(s) only contain ${pool.length} question(s). Round size adjusted to ${pool.length}.`;
      }
      chosenQuestions = selectDiverseRoundQuestions(pool, questionCount);
    }

    const hostParticipates = Boolean(settings.hostParticipates);
    let hostNick = (typeof settings.hostNickname === 'string' ? settings.hostNickname : 'Host (Player)').trim().slice(0, 18);
    if (hostParticipates) {
      if (!gameStorage.isSafeNickname(hostNick)) {
        hostNick = 'Host (Player)';
      }
      const rawHostPin = settings.hostPin ?? settings.userPin;
      const hostPin = typeof rawHostPin === 'string' || typeof rawHostPin === 'number' ? String(rawHostPin).trim() : '';
      if (gameStorage.isUserRegistered(hostNick)) {
        if (!hostPin) {
          return safeAck(callback, {
            success: false,
            error: `Nickname '${hostNick}' is registered. Provide your 4-digit PIN or choose another host nickname.`
          });
        }
        const hostIpKey = `host-auth:${socket.handshake.address}`;
        if (!checkAuthRateLimit(hostIpKey, 60, 5 * 60 * 1000) || !checkPinGuessBudget(hostNick)) {
          return safeAck(callback, {
            success: false,
            error: 'Too many passcode attempts. Please wait a few minutes.'
          });
        }
        const authResult = gameStorage.registerOrVerifyUser({
          nickname: hostNick,
          pin: hostPin,
          avatar: settings.hostAvatar || '👑'
        });
        if (!authResult.success) {
          return safeAck(callback, { success: false, error: authResult.error });
        }
      }
    }

    const hostToken = crypto.randomBytes(16).toString('hex');
    const selectedBoss = resolveBossScenario(settings.bossId, certTrack);
    const addAiBots = Boolean(settings.addAiBots);
    const room = {
      pin,
      hostSocketId: socket.id,
      hostToken,
      hostGraceTimer: null,
      botTimers: [],
      matchLog: [],
      lastActivityAt: Date.now(),
      gameMode,
      settings: {
        gameMode,
        certTrack,
        bossId: selectedBoss?.id || 'boss-monolith-01',
        addAiBots,
        timeLimit,
        questionCount: chosenQuestions.length,
        domain: selectedDomain,
        sections: selectedSections,
        subjects: selectedSubjects,
        poolWarning,
        blunderPenalty: settings.blunderPenalty !== false, // for Hot Potato
        targetDistance: Math.min(500, Math.max(50, parseInt(settings.targetDistance, 10) || 100)),
        hostParticipates
      },
      status: 'LOBBY',
      players: new Map(),
      disconnectedPlayers: new Map(),
      questions: chosenQuestions,
      currentQuestionIndex: -1,
      timer: null,
      timeLeft: timeLimit,
      answersThisRound: new Map(),

      // Hot Potato State
      hotPotato: {
        hotSeatIndex: 0,
        hotSeatPlayer: null,
        delegates: [],
        action: null, // 'TAKE' | 'PASS'
        submissions: new Map(),
        jackpotPot: 0
      },

      // Grand Prix State
      grandPrix: {
        targetDistance: Math.min(500, Math.max(50, parseInt(settings.targetDistance, 10) || 100)),
        questionPool: effectivePool,
        pitTimers: new Map(),
        finishedCount: 0,
        podium: []
      },

      // High-Roller Gauntlet State
      highRoller: {
        currentQuestionIndex: 0,
        wagers: new Map(),
        submissions: new Map(),
        stage: 'HR_TEASER',
        underdogTriggered: false
      },

      // Flaw Finder State
      flawFinder: {
        currentScenarioIndex: 0,
        scenarios: (function() {
          const fPool = filterScenariosByCertAndDomain(policyFlawsBank, certTrack, selectedDomain);
          return shuffleFisherYates(fPool).slice(0, Math.min(fPool.length, questionCount || 5));
        })(),
        submissions: new Map(),
        stage: 'FF_SNIPING'
      },

      // Saboteur in the Server Room State
      saboteur: {
        compliancePercent: 0,
        serverTimeLeft: typeof settings.timeLimit === 'number' && settings.timeLimit > 30 ? settings.timeLimit : 180,
        totalTime: typeof settings.timeLimit === 'number' && settings.timeLimit > 30 ? settings.timeLimit : 180,
        saboteurId: null,
        activeStandup: null,
        standupTimer: null,
        standupResumeTimeout: null,
        terminalLogs: [],
        questionPool: effectivePool,
        subsystems: [
          { id: 'auth', name: 'Authentication & SSO (WCAG 3.3.8)', progress: 0 },
          { id: 'nav', name: 'Keyboard Landmarks & Focus (WCAG 2.4.7)', progress: 0 },
          { id: 'forms', name: 'Form Labels & Error Prevention (WCAG 3.3.2)', progress: 0 },
          { id: 'contrast', name: 'Color Contrast & Semantics (WCAG 1.4.3)', progress: 0 }
        ]
      },

      // Boundary Line Brawl State
      boundaryBrawl: {
        stage: 'BB_SCRAMBLE', // 'BB_SCRAMBLE' | 'BB_CHALLENGE' | 'BB_PODIUM'
        timeLeft: typeof settings.timeLimit === 'number' && settings.timeLimit > 20 ? settings.timeLimit : 75,
        totalTime: typeof settings.timeLimit === 'number' && settings.timeLimit > 20 ? settings.timeLimit : 75,
        cards: (function() {
          const cPool = filterScenariosByCertAndDomain(boundaryCardsBank, certTrack, selectedDomain);
          return shuffleFisherYates(cPool).slice(0, Math.min(cPool.length, questionCount || 6));
        })(),
        placements: new Map(),
        activeChallenge: null,
        settledChallenges: []
      },

      // Boss Raid State (Mode 8: The Enterprise Boss Raid)
      bossRaid: {
        stage: 'TECH_TREE',
        scenario: selectedBoss,
        bossHp: selectedBoss ? selectedBoss.maxHp : 500,
        maxBossHp: selectedBoss ? selectedBoss.maxHp : 500,
        teamHp: selectedBoss ? selectedBoss.maxTeamHp : 200,
        maxTeamHp: selectedBoss ? selectedBoss.maxTeamHp : 200,
        shields: buildBossShields(selectedBoss),
        completedNodeIds: new Set(),
        capstoneAttemptedBy: new Set(),
        activeBuffs: [],
        activeNode: null,
        activeQuestion: null,
        combatSubmissions: new Map(),
        combatTimeLeft: 45,
        turnNumber: 0,
        logs: []
      }
    };

    if (addAiBots) {
      syncAiCadets(room, true);
    }

    if (hostParticipates) {
      const hostPlayer = {
        id: socket.id,
        nickname: hostNick,
        avatar: sanitizeAvatar(settings.hostAvatar, '👑'),
        score: 0,
        streak: 0,
        answers: {},
        chips: 1000,
        currentWager: 100,
        distance: 0,
        gear: 1,
        inPit: false,
        pitTimeLeft: 0,
        questionsAnswered: 0,
        answeredQuestionIds: [],
        currentQuestion: null,
        currentGear: 1,
        finished: false,
        finishRank: null,
        ap: 0,
        isSaboteur: false,
        isFrozen: false,
        patchesApplied: 0,
        recentAnswers: [],
        currentSabQuestion: null,
        cardsPlaced: 0,
        challengesInitiated: 0,
        challengesWon: 0,
        damageDealt: 0,
        nodesCompleted: 0
      };
      room.players.set(socket.id, hostPlayer);
      socket.data.isPlayer = true;
    }

    rooms.set(pin, room);
    socket.join(pin);
    socket.data.isHost = true;
    socket.data.roomPin = pin;

    console.log(`Room created: ${pin} (Mode: ${gameMode}, Track: ${certTrack}, HostPlaying: ${hostParticipates}) by host ${socket.id}`);

    const publicPlayers = sanitizePlayerList(room);
    if (hostParticipates) {
      io.to(pin).emit('player-list-update', publicPlayers);
    }

    safeAck(callback, {
      success: true,
      pin,
      hostToken,
      gameMode,
      questionCount: chosenQuestions.length,
      settings: room.settings,
      players: publicPlayers
    });
  });

  // Reclaim Host Session during 30s Host Reconnect Grace Window
  socket.on('reclaim-host', (rawPayload, callback) => {
    const { pin, hostToken } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const cleanPin = String(pin || '').trim().toUpperCase();
    const room = rooms.get(cleanPin);
    if (!room || !hostToken || typeof hostToken !== 'string') {
      return safeAck(callback, { success: false, error: 'Room not found or invalid host token.' });
    }
    const expectedBuf = Buffer.from(room.hostToken || '', 'utf8');
    const providedBuf = Buffer.from(hostToken, 'utf8');
    if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
      return safeAck(callback, { success: false, error: 'Host authentication failed.' });
    }

    if (room.hostGraceTimer) {
      clearTimeout(room.hostGraceTimer);
      room.hostGraceTimer = null;
    }
    const prevHostId = room.hostSocketId;
    if (room.settings?.hostParticipates && prevHostId && prevHostId !== socket.id && room.players.has(prevHostId)) {
      const hostPlayer = room.players.get(prevHostId);
      room.players.delete(prevHostId);
      hostPlayer.id = socket.id;
      room.players.set(socket.id, hostPlayer);
      remapSocketKeyedState(room, prevHostId, socket.id);
      socket.data.isPlayer = true;
    }
    room.hostSocketId = socket.id;
    room.lastActivityAt = Date.now();
    socket.join(cleanPin);
    socket.data.isHost = true;
    socket.data.roomPin = cleanPin;

    io.to(cleanPin).emit('host-reconnected', { pin: cleanPin });
    if (room.settings?.hostParticipates) {
      io.to(cleanPin).emit('player-list-update', sanitizePlayerList(room));
    }
    console.log(`Host reclaimed room ${cleanPin} within grace window (${socket.id})`);
    return safeAck(callback, {
      success: true,
      pin: cleanPin,
      gameMode: room.gameMode,
      status: room.status,
      settings: room.settings,
      players: sanitizePlayerList(room)
    });
  });

  // ==========================================
  // 2. Player Join
  // ==========================================
  socket.on('join-room', (rawPayload, callback) => {
    const { pin, nickname, avatar, userPin } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const cleanPin = String(pin || '').trim().toUpperCase();
    const room = rooms.get(cleanPin);

    if (!room) {
      return safeAck(callback, { success: false, error: 'Room not found. Check the PIN code!' });
    }

    room.lastActivityAt = Date.now();
    if (nickname !== undefined && typeof nickname !== 'string') {
      return safeAck(callback, { success: false, error: 'Please choose a valid nickname.' });
    }
    const cleanNick = (typeof nickname === 'string' && nickname.trim() ? nickname : 'Anonymous Player').trim().slice(0, 18);
    if (!gameStorage.isSafeNickname(cleanNick)) {
      return safeAck(callback, { success: false, error: 'Please choose a valid nickname.' });
    }
    const safeAvatar = sanitizeAvatar(avatar, '🐱');

    // Seat-ownership proof for reconnects: the per-session rejoinToken issued at first join
    const reconnectedEntry = room.disconnectedPlayers?.get(cleanNick.toLowerCase());
    const providedToken = typeof rawPayload?.rejoinToken === 'string' ? rawPayload.rejoinToken : '';
    const expectedToken = reconnectedEntry?.player?.rejoinToken || '';
    const tokenOk = Boolean(providedToken && expectedToken && providedToken.length === expectedToken.length &&
      crypto.timingSafeEqual(Buffer.from(providedToken), Buffer.from(expectedToken)));

    // If nickname is registered in DB, require valid userPin (a valid rejoinToken already proves ownership)
    const isRegistered = gameStorage.isUserRegistered(cleanNick);
    if (isRegistered && !userPin && !tokenOk) {
      return safeAck(callback, { success: false, error: `Nickname '${cleanNick}' is registered. 4-digit PIN required.` });
    }
    // A disconnected guest's seat can't be claimed (or its nickname registered) without the seat's token
    if (reconnectedEntry && !tokenOk && !isRegistered) {
      return safeAck(callback, { success: false, error: 'That nickname belongs to a player who is reconnecting. Pick another nickname.' });
    }

    // Check Passcode verification if userPin provided (rate-limited)
    if (userPin && !tokenOk) {
      const rateKey = `join:${socket.handshake.address}`;
      if (!checkAuthRateLimit(rateKey, 60, 5 * 60 * 1000) || !checkPinGuessBudget(cleanNick)) {
        return safeAck(callback, { success: false, error: 'Too many passcode attempts. Please wait a few minutes.' });
      }
      const authResult = gameStorage.registerOrVerifyUser({ nickname: cleanNick, pin: userPin, avatar: safeAvatar });
      if (!authResult.success) {
        return safeAck(callback, { success: false, error: authResult.error });
      }
    }

    // Reconnect: valid seat token, or a verified PIN for a nickname registered BEFORE this join
    const isReconnecting = Boolean(reconnectedEntry && (tokenOk || (isRegistered && userPin)));

    if (room.status !== 'LOBBY' && !isReconnecting) {
      return safeAck(callback, { success: false, error: 'Game is already in progress!' });
    }

    if (socket.data.roomPin && socket.data.roomPin !== cleanPin) {
      detachSocketFromPreviousRoom(socket);
    }

    if (isReconnecting) {
      const restoredPlayer = reconnectedEntry.player;
      const oldSocketId = restoredPlayer.id;
      restoredPlayer.id = socket.id;
      remapSocketKeyedState(room, oldSocketId, socket.id);
      if (restoredPlayer.inPit && !room.grandPrix?.pitTimers?.has(socket.id)) {
        restoredPlayer.inPit = false; // pit interval died with the old socket; don't soft-lock
        restoredPlayer.pitTimeLeft = 0;
      }
      if (avatar) restoredPlayer.avatar = safeAvatar;

      room.players.set(socket.id, restoredPlayer);
      room.disconnectedPlayers.delete(cleanNick.toLowerCase());

      socket.join(cleanPin);
      socket.data.isPlayer = true;
      socket.data.roomPin = cleanPin;

      console.log(`Player ${cleanNick} reconnected to room ${cleanPin} (Mode: ${room.gameMode})`);

      const publicPlayers = sanitizePlayerList(room);
      io.to(cleanPin).emit('player-list-update', publicPlayers);

      safeAck(callback, {
        success: true,
        pin: cleanPin,
        reconnected: true,
        gameMode: room.gameMode,
        status: room.status,
        player: sanitizePlayerPublic(restoredPlayer),
        rejoinToken: restoredPlayer.rejoinToken,
        players: publicPlayers
      });

      // Re-emit active question if in classic mode
      if (room.gameMode === 'CLASSIC' && room.status === 'QUESTION') {
        const q = room.questions[room.currentQuestionIndex];
        if (q) {
          socket.emit('question-started', {
            questionIndex: room.currentQuestionIndex,
            totalQuestions: room.questions.length,
            question: sanitizeQuestionForPlayers(q),
            timeLimit: room.timeLeft,
            answeredCount: room.answersThisRound.size,
            totalPlayers: room.players.size
          });
        }
      } else if (room.gameMode === 'BOSS_RAID' && room.bossRaid) {
        const tree = getSanitizedBossTree(room);
        socket.emit('boss-stage-tech-tree', {
          tree,
          message: 'Reconnected to active Boss Raid!'
        });
        if (room.bossRaid.stage === 'NODE_COMBAT' && room.bossRaid.activeNode && room.bossRaid.activeQuestion) {
          const sanitizedChoices = room.bossRaid.activeQuestion.choices.map(c => ({
            id: c.id,
            text: c.text,
            shape: c.shape
          }));
          socket.emit('boss-node-activated', {
            node: {
              id: room.bossRaid.activeNode.id,
              tier: room.bossRaid.activeNode.tier,
              title: room.bossRaid.activeNode.title,
              damage: room.bossRaid.activeNode.damage,
              buff: room.bossRaid.activeNode.buff,
              branchName: room.bossRaid.activeNode.branchName
            },
            question: {
              stem: room.bossRaid.activeQuestion.question || room.bossRaid.activeQuestion.stem,
              choices: sanitizedChoices
            },
            timeLeft: room.bossRaid.combatTimeLeft || 45
          });
        } else if (room.bossRaid.stage === 'CAPSTONE' && room.bossRaid.scenario?.capstone) {
          socket.emit('boss-capstone-activated', {
            title: room.bossRaid.scenario.capstone.title,
            question: {
              stem: room.bossRaid.scenario.capstone.question,
              choices: room.bossRaid.scenario.capstone.choices.map(c => ({
                id: c.id,
                text: c.text,
                shape: c.shape
              }))
            },
            bossHp: room.bossRaid.bossHp,
            teamHp: room.bossRaid.teamHp
          });
        }
      }
      return;
    }

    let finalNick = cleanNick;
    let count = 2;
    const existingNicks = Array.from(room.players.values()).map(p => p.nickname.toLowerCase());
    while (existingNicks.includes(finalNick.toLowerCase())) {
      finalNick = `${cleanNick} (${count++})`;
    }

    const player = {
      id: socket.id,
      rejoinToken: crypto.randomBytes(16).toString('hex'),
      nickname: finalNick,
      avatar: safeAvatar,
      score: 0,
      streak: 0,
      answers: {},
      chips: 1000,
      currentWager: 100,

      // Grand Prix properties
      distance: 0,
      gear: 1,
      inPit: false,
      pitTimeLeft: 0,
      questionsAnswered: 0,
      answeredQuestionIds: [],
      currentQuestion: null,
      currentGear: 1,
      finished: false,
      finishRank: null,

      // Saboteur properties
      ap: 0,
      isSaboteur: false,
      isFrozen: false,
      patchesApplied: 0,
      recentAnswers: [],
      currentSabQuestion: null,

      // Boundary Brawl properties
      cardsPlaced: 0,
      challengesInitiated: 0,
      challengesWon: 0,

      // Boss Raid properties
      damageDealt: 0,
      nodesCompleted: 0
    };

    room.players.set(socket.id, player);
    socket.join(cleanPin);
    socket.data.isPlayer = true;
    socket.data.roomPin = cleanPin;

    console.log(`Player ${finalNick} joined room ${cleanPin} (${room.gameMode})`);

    safeAck(callback, {
      success: true,
      player: sanitizePlayerPublic(player),
      rejoinToken: player.rejoinToken,
      gameMode: room.gameMode,
      roomSettings: room.settings
    });

    // Broadcast sanitized public player list
    io.to(cleanPin).emit('player-list-update', sanitizePlayerList(room));
  });

  // Change Game Mode (Host switches arcade cabinet in Lobby)
  socket.on('change-game-mode', (rawPayload, callback) => {
    const { gameMode } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id || room.status !== 'LOBBY') return;
    const nextMode = typeof gameMode === 'string' ? gameMode.toUpperCase() : '';
    if (!VALID_GAME_MODES.has(nextMode)) {
      return safeAck(callback, { success: false, error: 'Invalid game mode.' });
    }
    room.gameMode = nextMode;
    room.settings.gameMode = nextMode;
    room.lastActivityAt = Date.now();
    io.to(pin).emit('game-mode-changed', { gameMode: nextMode });
    console.log(`Host changed room ${pin} game mode to ${nextMode}`);
    safeAck(callback, { success: true, gameMode: nextMode });
  });

  // Update Room Settings (Host updates curriculum, time, question count, or tracks on the fly)
  socket.on('update-room-settings', (rawSettings, callback) => {
    const newSettings = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id) {
      return safeAck(callback, { success: false, error: 'Unauthorized or room not found' });
    }

    room.lastActivityAt = Date.now();
    const requestedMode = typeof newSettings.gameMode === 'string' ? newSettings.gameMode.toUpperCase() : room.gameMode;
    const gameMode = VALID_GAME_MODES.has(requestedMode) ? requestedMode : (room.gameMode || 'CLASSIC');
    const rawTime = typeof newSettings.timeLimit === 'number' && Number.isFinite(newSettings.timeLimit)
      ? Math.round(newSettings.timeLimit)
      : (room.settings.timeLimit ?? 20);
    const timeLimit = Math.min(600, Math.max(0, rawTime));
    const questionCount = Math.min(100, Math.max(1, parseInt(newSettings.questionCount, 10) || room.settings.questionCount || 10));
    const selectedDomain = newSettings.domain !== undefined ? newSettings.domain : (room.settings.domain || 'all');
    const certTrack = (newSettings.certTrack || newSettings.track || room.settings.certTrack || 'all').toLowerCase();

    const rawSections = newSettings.sections !== undefined ? newSettings.sections : room.settings.sections;
    const selectedSections = rawSections
      ? (Array.isArray(rawSections) ? rawSections : String(rawSections).split(',')).map(s => s.trim()).filter(Boolean)
      : [];

    const rawSubjects = newSettings.subjects !== undefined ? newSettings.subjects : room.settings.subjects;
    const selectedSubjects = rawSubjects
      ? (Array.isArray(rawSubjects) ? rawSubjects : String(rawSubjects).split(',')).map(s => s.trim().toLowerCase()).filter(Boolean)
      : [];

    let pool = [...questionBank];
    if (certTrack !== 'all') {
      pool = pool.filter(q => q.certification?.toLowerCase() === certTrack);
    }
    if (selectedDomain && selectedDomain !== 'all') {
      pool = pool.filter(q => q.domain === parseInt(selectedDomain, 10));
    }
    if (selectedSections.length > 0) {
      const secSet = new Set(selectedSections);
      pool = pool.filter(q => q.section_id && secSet.has(q.section_id));
    }
    if (selectedSubjects.length > 0) {
      const subSet = new Set(selectedSubjects);
      pool = pool.filter(q => {
        const qTags = (q.tags || []).map(t => t.toLowerCase());
        const qTopic = (q.topic || '').toLowerCase();
        return qTags.some(t => subSet.has(t)) || subSet.has(qTopic);
      });
    }

    let poolWarning = null;
    let chosenQuestions = [];
    let effectivePool = pool;
    if (pool.length === 0) {
      poolWarning = 'No questions matched the selected section/subject filter. Falling back to active track pool.';
      let fallbackPool = questionBank.filter(q => certTrack === 'all' || q.certification?.toLowerCase() === certTrack);
      if (fallbackPool.length === 0) fallbackPool = [...questionBank];
      effectivePool = fallbackPool;
      chosenQuestions = selectDiverseRoundQuestions(fallbackPool, questionCount);
    } else {
      if (pool.length < questionCount) {
        poolWarning = `Selected section(s)/subject(s) only contain ${pool.length} question(s). Round size adjusted to ${pool.length}.`;
      }
      chosenQuestions = selectDiverseRoundQuestions(pool, questionCount);
    }

    const selectedBoss = resolveBossScenario(newSettings.bossId !== undefined ? newSettings.bossId : room.settings.bossId, certTrack);
    const nextAddAiBots = newSettings.addAiBots !== undefined ? Boolean(newSettings.addAiBots) : Boolean(room.settings.addAiBots);

    room.gameMode = gameMode;
    room.questions = chosenQuestions;
    room.timeLeft = timeLimit;
    room.settings = {
      ...room.settings,
      gameMode,
      certTrack,
      bossId: selectedBoss?.id || room.settings.bossId || 'boss-monolith-01',
      addAiBots: nextAddAiBots,
      timeLimit,
      questionCount: chosenQuestions.length,
      domain: selectedDomain,
      sections: selectedSections,
      subjects: selectedSubjects,
      poolWarning
    };

    if (room.grandPrix) {
      room.grandPrix.questionPool = effectivePool;
    }
    if (room.saboteur) {
      room.saboteur.questionPool = effectivePool;
    }
    if (room.status === 'LOBBY') {
      if (newSettings.addAiBots !== undefined) {
        syncAiCadets(room, nextAddAiBots);
        io.to(pin).emit('player-list-update', sanitizePlayerList(room));
      }
      if (room.flawFinder) {
        const fPool = filterScenariosByCertAndDomain(policyFlawsBank, certTrack, selectedDomain);
        room.flawFinder.scenarios = shuffleFisherYates(fPool).slice(0, Math.min(fPool.length, questionCount || 5));
      }
      if (room.boundaryBrawl) {
        const cPool = filterScenariosByCertAndDomain(boundaryCardsBank, certTrack, selectedDomain);
        room.boundaryBrawl.cards = shuffleFisherYates(cPool).slice(0, Math.min(cPool.length, questionCount || 6));
      }
      if (room.bossRaid && selectedBoss) {
        room.bossRaid.scenario = selectedBoss;
        room.bossRaid.bossHp = selectedBoss.maxHp;
        room.bossRaid.maxBossHp = selectedBoss.maxHp;
        room.bossRaid.teamHp = selectedBoss.maxTeamHp;
        room.bossRaid.maxTeamHp = selectedBoss.maxTeamHp;
        room.bossRaid.shields = buildBossShields(selectedBoss);
        room.bossRaid.completedNodeIds.clear();
        room.bossRaid.activeBuffs = [];
      }
    }

    io.to(pin).emit('room-settings-updated', {
      settings: room.settings,
      gameMode: room.gameMode,
      questionCount: chosenQuestions.length
    });

    console.log(`Host updated settings for room ${pin}: Mode=${gameMode}, Track=${certTrack}, QCount=${chosenQuestions.length}, Time=${timeLimit}`);

    safeAck(callback, {
      success: true,
      settings: room.settings,
      questionCount: chosenQuestions.length
    });
  });

  // Toggle AI Cadets in Lobby (Host-only)
  socket.on('toggle-ai-bots', (rawPayload, callback) => {
    const { enabled } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id) {
      return safeAck(callback, { success: false, error: 'Unauthorized or room not found' });
    }
    if (room.status !== 'LOBBY') {
      return safeAck(callback, { success: false, error: 'AI Cadets can only be toggled in the Lobby.' });
    }
    const nextEnabled = Boolean(enabled);
    room.settings.addAiBots = nextEnabled;
    syncAiCadets(room, nextEnabled);
    const publicPlayers = sanitizePlayerList(room);
    io.to(pin).emit('player-list-update', publicPlayers);
    io.to(pin).emit('room-settings-updated', {
      settings: room.settings,
      gameMode: room.gameMode,
      questionCount: room.questions.length
    });
    safeAck(callback, { success: true, addAiBots: nextEnabled, players: publicPlayers });
  });

  // Return to Lobby (Host halts active match and brings squad back to Lobby to reconfigure/restart)
  socket.on('return-to-lobby', (callback) => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id) {
      return safeAck(callback, { success: false, error: 'Unauthorized or room not found' });
    }

    clearRoomTimers(room);
    room.lastActivityAt = Date.now();
    for (const p of room.players.values()) {
      p.score = 0;
      p.streak = 0;
      p.hotSeatStreak = 0;
      p.answers = {};
      p.distance = 0;
      p.gear = 1;
      p.currentGear = 1;
      p.inPit = false;
      p.pitTimeLeft = 0;
      p.questionsAnswered = 0;
      p.answeredQuestionIds = [];
      p.currentQuestion = null;
      p.finished = false;
      p.finishRank = null;
      p.chips = 1000;
      p.currentWager = 100;
      p.ap = 0;
      p.isSaboteur = false;
      p.isFrozen = false;
      p.patchesApplied = 0;
      p.recentAnswers = [];
      p.currentSabQuestion = null;
      p.cardsPlaced = 0;
      p.challengesInitiated = 0;
      p.challengesWon = 0;
      p.damageDealt = 0;
      p.nodesCompleted = 0;
    }

    room.status = 'LOBBY';
    room.currentQuestionIndex = -1;
    room.answersThisRound.clear();
    room.disconnectedPlayers.clear();
    room.matchLog = [];
    room.timeLeft = room.settings.timeLimit;

    if (room.hotPotato) {
      room.hotPotato.hotSeatIndex = 0;
      room.hotPotato.hotSeatPlayer = null;
      room.hotPotato.delegates = [];
      room.hotPotato.action = null;
      room.hotPotato.submissions.clear();
      room.hotPotato.jackpotPot = 0;
    }
    if (room.grandPrix) {
      room.grandPrix.finishedCount = 0;
      room.grandPrix.podium = [];
    }
    if (room.highRoller) {
      room.highRoller.currentQuestionIndex = 0;
      room.highRoller.wagers.clear();
      room.highRoller.submissions.clear();
      room.highRoller.stage = 'HR_TEASER';
      room.highRoller.underdogTriggered = false;
    }
    if (room.flawFinder) {
      room.flawFinder.currentScenarioIndex = 0;
      room.flawFinder.submissions.clear();
      room.flawFinder.stage = 'FF_SNIPING';
    }
    if (room.saboteur) {
      room.saboteur.compliancePercent = 0;
      room.saboteur.saboteurId = null;
      room.saboteur.activeStandup = null;
      room.saboteur.terminalLogs = [];
      room.saboteur.subsystems.forEach(s => { s.progress = 0; });
    }
    if (room.boundaryBrawl) {
      room.boundaryBrawl.stage = 'BB_SCRAMBLE';
      room.boundaryBrawl.placements.clear();
      room.boundaryBrawl.activeChallenge = null;
      room.boundaryBrawl.settledChallenges = [];
    }
    if (room.bossRaid) {
      room.bossRaid.stage = 'TECH_TREE';
      room.bossRaid.bossHp = room.bossRaid.maxBossHp;
      room.bossRaid.teamHp = room.bossRaid.maxTeamHp;
      if (room.bossRaid.scenario?.shields) {
        const freshShields = {};
        Object.keys(room.bossRaid.scenario.shields).forEach((k) => {
          freshShields[k] = {
            ...room.bossRaid.scenario.shields[k],
            hp: room.bossRaid.scenario.shields[k].maxHp
          };
        });
        room.bossRaid.shields = freshShields;
      }
      room.bossRaid.completedNodeIds.clear();
      if (room.bossRaid.capstoneAttemptedBy) room.bossRaid.capstoneAttemptedBy.clear();
      room.bossRaid.activeBuffs = [];
      room.bossRaid.activeNode = null;
      room.bossRaid.activeQuestion = null;
      room.bossRaid.combatSubmissions.clear();
      room.bossRaid.turnNumber = 0;
      room.bossRaid.logs = [];
    }

    const publicPlayers = sanitizePlayerList(room);
    io.to(pin).emit('room-returned-to-lobby', {
      settings: room.settings,
      gameMode: room.gameMode,
      players: publicPlayers
    });
    io.to(pin).emit('player-list-update', publicPlayers);

    console.log(`Host returned room ${pin} to LOBBY.`);
    safeAck(callback, { success: true });
  });

  // Stop Hosting (Host cleanly shuts down room and disconnects players)
  socket.on('stop-hosting', (callback) => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id) {
      return safeAck(callback, { success: false, error: 'Unauthorized or room not found' });
    }

    clearRoomTimers(room);
    io.to(pin).emit('host-disconnected');
    rooms.delete(pin);
    socket.leave(pin);
    socket.data.isHost = false;
    socket.data.isPlayer = false;
    socket.data.roomPin = null;

    console.log(`Host explicitly stopped hosting room ${pin}. Room deleted.`);
    safeAck(callback, { success: true });
  });

  // ==========================================
  // 3. Start Game (Routes based on Game Mode)
  // ==========================================
  socket.on('start-game', () => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id || room.status !== 'LOBBY') return;
    room.lastActivityAt = Date.now();

    if (room.gameMode === 'HOT_POTATO') {
      room.currentQuestionIndex = 0;
      room.hotPotato.hotSeatIndex = 0;
      startHotPotatoRound(room);
    } else if (room.gameMode === 'GRAND_PRIX') {
      startGrandPrixRace(room);
    } else if (room.gameMode === 'HIGH_ROLLER') {
      room.currentQuestionIndex = 0;
      room.highRoller.currentQuestionIndex = 0;
      startHighRollerTeaser(room);
    } else if (room.gameMode === 'FLAW_FINDER') {
      room.currentQuestionIndex = 0;
      room.flawFinder.currentScenarioIndex = 0;
      startFlawFinderRound(room);
    } else if (room.gameMode === 'SABOTEUR') {
      startSaboteurGame(room);
    } else if (room.gameMode === 'BOUNDARY_BRAWL') {
      startBoundaryBrawlGame(room);
    } else if (room.gameMode === 'BOSS_RAID') {
      startBossRaidGame(room);
    } else {
      // Classic Mode
      room.currentQuestionIndex = 0;
      startQuestionRound(room);
    }
  });

  // ========================================================
  // ================= CLASSIC MODE ENGINE ==================
  // ========================================================

  function startQuestionRound(room) {
    if (room.timer) clearInterval(room.timer);

    const q = room.questions[room.currentQuestionIndex];
    if (!q) {
      finishGame(room);
      return;
    }

    room.status = 'QUESTION';
    room.answersThisRound.clear();
    room.timeLeft = room.settings.timeLimit;

    io.to(room.pin).emit('question-started', {
      questionIndex: room.currentQuestionIndex,
      totalQuestions: room.questions.length,
      question: sanitizeQuestionForPlayers(q),
      timeLimit: room.settings.timeLimit,
      answeredCount: 0,
      totalPlayers: room.players.size
    });

    if (room.settings.timeLimit > 0) {
      room.timer = setInterval(() => {
        room.timeLeft -= 1;
        io.to(room.pin).emit('timer-tick', { timeLeft: room.timeLeft });

        if (room.timeLeft <= 0) {
          clearInterval(room.timer);
          revealRoundResults(room);
        }
      }, 1000);
    }

    // Schedule AI Cadet responses if bots are present
    const bots = Array.from(room.players.values()).filter(p => p.isBot);
    bots.forEach((bot, idx) => {
      scheduleBotTimer(room, () => {
        if (room.status !== 'QUESTION' || room.answersThisRound.has(bot.id)) return;
        const currQ = room.questions[room.currentQuestionIndex];
        if (!currQ || currQ.id !== q.id) return;
        const correctChoice = currQ.choices.find(c => c.isCorrect);
        const wrongChoices = currQ.choices.filter(c => !c.isCorrect);
        const picksCorrect = Math.random() < (bot.botAccuracy || 0.7);
        const picked = picksCorrect && correctChoice
          ? correctChoice
          : (wrongChoices[Math.floor(Math.random() * wrongChoices.length)] || correctChoice);
        if (!picked) return;
        const isCorrect = Boolean(picked.isCorrect);
        let points = 0;
        if (isCorrect) {
          points = 500 + Math.round(250 + Math.random() * 200) + Math.min(bot.streak * 50, 250);
          bot.streak += 1;
          bot.score += points;
        } else {
          bot.streak = 0;
        }
        bot.answers[currQ.id] = { choiceId: picked.id, isCorrect, points };
        room.answersThisRound.set(bot.id, { choiceId: picked.id, isCorrect, points });
        io.to(room.pin).emit('answer-submitted-count', {
          answeredCount: room.answersThisRound.size,
          totalPlayers: room.players.size
        });
        if (room.answersThisRound.size >= room.players.size && room.players.size > 0) {
          if (room.timer) clearInterval(room.timer);
          revealRoundResults(room);
        }
      }, 1400 + idx * 900);
    });
  }

  socket.on('submit-answer', (rawPayload, callback) => {
    const { choiceId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.status !== 'QUESTION') {
      return safeAck(callback, { success: false, error: 'Not currently accepting answers' });
    }

    const player = room.players.get(socket.id);
    if (!player) return;
    const q = room.questions[room.currentQuestionIndex];
    if (!q) return;
    if (room.answersThisRound.has(socket.id) || Object.hasOwn(player.answers, q.id)) {
      return safeAck(callback, { success: false, error: 'Already answered this round!' });
    }
    if (!isValidChoiceId(q, choiceId)) {
      return safeAck(callback, { success: false, error: 'Invalid choice.' });
    }
    const correctChoice = q.choices.find(c => c.isCorrect);
    const isCorrect = Boolean(correctChoice && correctChoice.id === choiceId);

    let points = 0;
    if (isCorrect) {
      const timeLimit = room.settings.timeLimit || 20;
      const timeSpentRatio = timeLimit > 0 ? (timeLimit - room.timeLeft) / timeLimit : 0.5;
      const speedScore = Math.round(500 * (1 - (timeSpentRatio / 2)));
      const baseScore = 500;
      const streakBonus = Math.min(player.streak * 50, 250);
      points = baseScore + speedScore + streakBonus;

      player.streak += 1;
      player.score += points;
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

    const answerRecord = {
      choiceId,
      isCorrect,
      points,
      streak: player.streak,
      timeRemaining: room.timeLeft
    };

    room.answersThisRound.set(socket.id, answerRecord);
    player.answers[q.id] = answerRecord;

    if (callback) {
      callback({ success: true, recorded: true });
    }

    io.to(room.pin).emit('answer-submitted-count', {
      answeredCount: room.answersThisRound.size,
      totalPlayers: room.players.size
    });

    if (room.answersThisRound.size >= room.players.size && room.players.size > 0) {
      if (room.timer) clearInterval(room.timer);
      revealRoundResults(room);
    }
  });

  function revealRoundResults(room) {
    room.status = 'REVEAL';
    const q = room.questions[room.currentQuestionIndex];
    const correctChoice = q.choices.find(c => c.isCorrect);

    const distribution = { A: 0, B: 0, C: 0, D: 0 };
    let roundCorrectCount = 0;
    for (const ans of room.answersThisRound.values()) {
      if (Object.hasOwn(distribution, ans.choiceId)) {
        distribution[ans.choiceId] += 1;
      }
      if (ans.isCorrect) roundCorrectCount += 1;
    }
    recordMatchRoundInsight(room, {
      questionId: q.id,
      question: q.question,
      domain: q.domain,
      domainName: q.domainName,
      topic: q.topic,
      cpaccRef: q.cpaccRef,
      correctCount: roundCorrectCount,
      totalCount: room.answersThisRound.size
    });

    const rankedPlayers = Array.from(room.players.values())
      .sort((a, b) => b.score - a.score)
      .map((p, idx) => ({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        score: p.score,
        streak: p.streak,
        rank: idx + 1,
        roundPoints: room.answersThisRound.get(p.id)?.points || 0,
        roundCorrect: room.answersThisRound.get(p.id)?.isCorrect || false,
        chosen: room.answersThisRound.get(p.id)?.choiceId || null
      }));

    io.to(room.pin).emit('round-revealed', {
      question: q,
      correctChoiceId: correctChoice ? correctChoice.id : null,
      distribution,
      leaderboard: rankedPlayers
    });
  }

  // ========================================================
  // ============== HOT POTATO SYNDICATE ENGINE =============
  // ========================================================

  function startHotPotatoRound(room) {
    if (room.timer) clearInterval(room.timer);

    const q = room.questions[room.currentQuestionIndex];
    if (!q) {
      finishGame(room);
      return;
    }

    const playerList = Array.from(room.players.values());
    if (playerList.length === 0) return;

    // Determine Hot Seat player
    const activePlayer = playerList[room.hotPotato.hotSeatIndex % playerList.length];
    room.hotPotato.hotSeatPlayer = activePlayer;
    room.hotPotato.delegates = [];
    room.hotPotato.action = null;
    room.hotPotato.submissions.clear();
    room.status = 'HP_TEASER';
    room.timeLeft = 20;

    // Emit Teaser
    io.to(room.pin).emit('hp-teaser', {
      roundIndex: room.currentQuestionIndex,
      totalRounds: room.questions.length,
      activePlayer: {
        id: activePlayer.id,
        nickname: activePlayer.nickname,
        avatar: activePlayer.avatar,
        score: activePlayer.score,
        hotSeatStreak: activePlayer.hotSeatStreak || 0
      },
      conceptHeader: q.topic || q.domainName,
      domainName: q.domainName,
      baseValue: 100,
      decisionTimeLimit: 20,
      jackpotPot: room.hotPotato.jackpotPot
    });

    // Start 20s Teaser countdown
    room.timer = setInterval(() => {
      room.timeLeft -= 1;
      io.to(room.pin).emit('timer-tick', { timeLeft: room.timeLeft });

      if (room.timeLeft <= 0) {
        clearInterval(room.timer);
        // Default to PASS if active player ran out of time
        handleHotPotatoAction(room, activePlayer.id, 'PASS');
      }
    }, 1000);

    // If an AI Cadet is in the Hot Seat, auto-decide TAKE or PASS after a short pause
    if (activePlayer.isBot) {
      scheduleBotTimer(room, () => {
        if (room.status !== 'HP_TEASER' || room.hotPotato.hotSeatPlayer?.id !== activePlayer.id) return;
        if (room.timer) clearInterval(room.timer);
        const botChoice = Math.random() < 0.65 ? 'TAKE' : 'PASS';
        handleHotPotatoAction(room, activePlayer.id, botChoice);
      }, 1500);
    }
  }

  socket.on('hp-choose-action', (rawPayload, callback) => {
    const { action } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.status !== 'HP_TEASER') return;
    if (room.hotPotato.hotSeatPlayer?.id !== socket.id) {
      return safeAck(callback, { success: false, error: 'Only the active player can choose Take or Pass!' });
    }

    if (room.timer) clearInterval(room.timer);
    handleHotPotatoAction(room, socket.id, action);
    safeAck(callback, { success: true, action });
  });

  function handleHotPotatoAction(room, activePlayerId, action) {
    room.hotPotato.action = action;
    const q = room.questions[room.currentQuestionIndex];

    if (action === 'TAKE') {
      // Active player answers alone
      room.status = 'HP_SOLO';
      room.timeLeft = 30;

      io.to(room.pin).emit('hp-solo-started', {
        activePlayerId,
        question: sanitizeQuestionForPlayers(q),
        timeLimit: 30
      });

      room.timer = setInterval(() => {
        room.timeLeft -= 1;
        io.to(room.pin).emit('timer-tick', { timeLeft: room.timeLeft });
        if (room.timeLeft <= 0) {
          clearInterval(room.timer);
          settleHotPotatoRound(room);
        }
      }, 1000);

      const hotPlayer = room.players.get(activePlayerId);
      if (hotPlayer?.isBot) {
        scheduleBotTimer(room, () => {
          if (room.status !== 'HP_SOLO' || room.hotPotato.submissions.has(hotPlayer.id)) return;
          const correctChoice = q.choices.find(c => c.isCorrect);
          const wrongChoices = q.choices.filter(c => !c.isCorrect);
          const picked = (Math.random() < (hotPlayer.botAccuracy || 0.7) && correctChoice)
            ? correctChoice
            : (wrongChoices[Math.floor(Math.random() * wrongChoices.length)] || correctChoice);
          if (!picked) return;
          room.hotPotato.submissions.set(hotPlayer.id, {
            choiceId: picked.id,
            isCorrect: Boolean(picked.isCorrect),
            submittedAt: Date.now()
          });
          if (room.timer) clearInterval(room.timer);
          settleHotPotatoRound(room);
        }, 1600);
      }
    } else {
      // PASS: Draft two delegates from other players
      room.status = 'HP_DELEGATES';
      room.timeLeft = 45;

      const candidates = Array.from(room.players.values()).filter(p => p.id !== activePlayerId);
      const shuffled = shuffleFisherYates(candidates);
      const delegateA = shuffled[0] || (room.players.get(activePlayerId) ? room.hotPotato.hotSeatPlayer : null);
      const delegateB = shuffled[1] || null;

      room.hotPotato.delegates = [delegateA, delegateB].filter(Boolean);

      if (room.hotPotato.delegates.length === 0) {
        if (room.timer) clearInterval(room.timer);
        settleHotPotatoRound(room);
        return;
      }

      io.to(room.pin).emit('hp-delegates-drafted', {
        delegateA: { id: delegateA.id, nickname: delegateA.nickname, avatar: delegateA.avatar },
        delegateB: delegateB ? { id: delegateB.id, nickname: delegateB.nickname, avatar: delegateB.avatar } : null,
        question: sanitizeQuestionForPlayers(q),
        timeLimit: 45
      });

      room.timer = setInterval(() => {
        room.timeLeft -= 1;
        io.to(room.pin).emit('timer-tick', { timeLeft: room.timeLeft });
        if (room.timeLeft <= 0) {
          clearInterval(room.timer);
          settleHotPotatoRound(room);
        }
      }, 1000);

      // Schedule AI Cadet delegate answers if any drafted delegate is a bot
      room.hotPotato.delegates.forEach((del, idx) => {
        if (!del?.isBot) return;
        scheduleBotTimer(room, () => {
          if (room.status !== 'HP_DELEGATES' || room.hotPotato.submissions.has(del.id)) return;
          const correctChoice = q.choices.find(c => c.isCorrect);
          const wrongChoices = q.choices.filter(c => !c.isCorrect);
          const picked = (Math.random() < (del.botAccuracy || 0.7) && correctChoice)
            ? correctChoice
            : (wrongChoices[Math.floor(Math.random() * wrongChoices.length)] || correctChoice);
          if (!picked) return;
          room.hotPotato.submissions.set(del.id, {
            choiceId: picked.id,
            isCorrect: Boolean(picked.isCorrect),
            submittedAt: Date.now()
          });
          io.to(room.pin).emit('hp-delegate-submitted', {
            delegateId: del.id,
            delegateNickname: del.nickname,
            submittedCount: room.hotPotato.submissions.size,
            totalDelegates: room.hotPotato.delegates.length
          });
          if (room.hotPotato.submissions.size >= room.hotPotato.delegates.length) {
            if (room.timer) clearInterval(room.timer);
            settleHotPotatoRound(room);
          }
        }, 1500 + idx * 800);
      });
    }
  }

  const handleHpSubmitAnswer = (socket, choiceId, callback) => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || (room.status !== 'HP_SOLO' && room.status !== 'HP_DELEGATES')) {
      return callback && callback({ success: false, error: 'Not currently accepting Hot Potato answers!' });
    }

    const q = room.questions[room.currentQuestionIndex];
    if (!isValidChoiceId(q, choiceId)) {
      return callback && callback({ success: false, error: 'Invalid choice.' });
    }
    const correctChoice = q.choices.find(c => c.isCorrect);
    const isCorrect = correctChoice && correctChoice.id === choiceId;

    if (room.status === 'HP_SOLO') {
      if (socket.id !== room.hotPotato.hotSeatPlayer?.id) {
        return callback && callback({ success: false, error: 'Only the active player can answer in Solo mode.' });
      }
      if (room.hotPotato.submissions.has(socket.id)) {
        return callback && callback({ success: false, error: 'You have already submitted an answer!' });
      }
      room.hotPotato.submissions.set(socket.id, { choiceId, isCorrect, submittedAt: room.timeLeft });
      if (callback) callback({ success: true });
      if (room.timer) clearInterval(room.timer);
      settleHotPotatoRound(room);
    } else if (room.status === 'HP_DELEGATES') {
      const isDelegate = room.hotPotato.delegates.some(d => d.id === socket.id);
      if (!isDelegate) {
        return callback && callback({ success: false, error: 'You are not a drafted delegate this round!' });
      }
      if (room.hotPotato.submissions.has(socket.id)) {
        return callback && callback({ success: false, error: 'You have already submitted an answer!' });
      }

      room.hotPotato.submissions.set(socket.id, { choiceId, isCorrect, submittedAt: room.timeLeft });
      if (callback) callback({ success: true });

      // If all delegates submitted, settle immediately
      if (room.hotPotato.submissions.size >= room.hotPotato.delegates.length) {
        if (room.timer) clearInterval(room.timer);
        settleHotPotatoRound(room);
      }
    }
  };

  socket.on('hp-submit-answer', (rawPayload, callback) => {
    const { choiceId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    handleHpSubmitAnswer(socket, choiceId, callback);
  });

  socket.on('hp-submit-delegate-answer', (rawPayload, callback) => {
    const { choiceId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    handleHpSubmitAnswer(socket, choiceId, callback);
  });

  function settleHotPotatoRound(room) {
    room.status = 'HP_SETTLEMENT';
    const q = room.questions[room.currentQuestionIndex];
    const action = room.hotPotato.action;
    const activePlayer = room.players.get(room.hotPotato.hotSeatPlayer?.id) || room.hotPotato.hotSeatPlayer || { id: 'unknown', nickname: 'HotSeat', avatar: '🥔', score: 0 };
    const delegates = room.hotPotato.delegates.map(d => room.players.get(d.id) || d).filter(Boolean);
    const pointDeltas = {};
    const submissions = {};

    for (const [id, sub] of room.hotPotato.submissions.entries()) {
      submissions[id] = sub;
    }

    let outcomeType = '';
    let dividendPerSpectator = 0;
    let heroStreakBonus = 0;

    if (action === 'TAKE') {
      const sub = room.hotPotato.submissions.get(activePlayer.id);
      const isCorrect = sub && sub.isCorrect;
      if (isCorrect) {
        outcomeType = 'SOLO_CORRECT';
        if (activePlayer) {
          activePlayer.hotSeatStreak = (activePlayer.hotSeatStreak || 0) + 1;
          heroStreakBonus = activePlayer.hotSeatStreak >= 2 ? 50 : 0;
          const totalAward = 100 + heroStreakBonus;
          pointDeltas[activePlayer.id] = totalAward;
          activePlayer.score = (activePlayer.score || 0) + totalAward;
        }
      } else {
        outcomeType = 'SOLO_WRONG';
        const penalty = room.settings.blunderPenalty ? -50 : 0;
        pointDeltas[activePlayer.id] = penalty;
        if (activePlayer) {
          activePlayer.hotSeatStreak = 0;
          activePlayer.score = Math.max(0, (activePlayer.score || 0) + penalty);
        }
      }
    } else {
      // PASS resets personal Hot Seat Hero streak
      if (activePlayer) activePlayer.hotSeatStreak = 0;
      // PASS: Evaluate delegates
      const correctDelegates = delegates.filter(d => room.hotPotato.submissions.get(d.id)?.isCorrect);
      const correctCount = correctDelegates.length;

      if (correctCount >= 2 || (delegates.length === 1 && correctCount === 1)) {
        // Both Correct (Best Case for Active Player)
        outcomeType = 'BOTH_CORRECT';
        pointDeltas[activePlayer.id] = 100;
        if (activePlayer) activePlayer.score = (activePlayer.score || 0) + 100;
        delegates.forEach(d => {
          pointDeltas[d.id] = 50;
          d.score += 50;
        });
      } else if (correctCount === 1 && delegates.length > 1) {
        // Only 1 Correct (Muddled)
        outcomeType = 'ONE_CORRECT';
        pointDeltas[activePlayer.id] = 50;
        if (activePlayer) activePlayer.score = (activePlayer.score || 0) + 50;
        delegates.forEach(d => {
          const correct = room.hotPotato.submissions.get(d.id)?.isCorrect;
          pointDeltas[d.id] = correct ? 50 : 0;
          if (correct) d.score += 50;
        });
      } else {
        // Neither Correct (TOTAL BACKFIRE -> SOCIAL DIVIDEND!)
        outcomeType = 'NEITHER_CORRECT';
        const blunderFee = room.settings.blunderPenalty ? -20 : 0;
        pointDeltas[activePlayer.id] = blunderFee;
        if (activePlayer) activePlayer.score = Math.max(0, (activePlayer.score || 0) + blunderFee);

        delegates.forEach(d => {
          pointDeltas[d.id] = 0;
        });

        // Dividend Payout to Spectators
        const activeAndDelIds = new Set([activePlayer.id, ...delegates.map(d => d.id)]);
        const spectators = Array.from(room.players.values()).filter(p => !activeAndDelIds.has(p.id));

        if (spectators.length > 0) {
          const totalPot = 100 + room.hotPotato.jackpotPot;
          dividendPerSpectator = Math.floor(totalPot / spectators.length);
          spectators.forEach(s => {
            pointDeltas[s.id] = dividendPerSpectator;
            s.score += dividendPerSpectator;
          });
          room.hotPotato.jackpotPot = 0; // cleared pot
        } else {
          // No spectators (room too small): Rollover 100 to jackpot pot
          room.hotPotato.jackpotPot += 100;
        }
      }
    }

    const rankedPlayers = Array.from(room.players.values())
      .sort((a, b) => b.score - a.score)
      .map((p, idx) => ({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        score: p.score,
        rank: idx + 1,
        delta: pointDeltas[p.id] || 0
      }));

    const hpSubValues = Object.values(submissions);
    recordMatchRoundInsight(room, {
      questionId: q?.id,
      question: q?.question || '',
      domain: q?.domain,
      domainName: q?.domainName,
      topic: q?.topic,
      cpaccRef: q?.cpaccRef,
      correctCount: hpSubValues.filter(s => s.isCorrect).length,
      totalCount: hpSubValues.length
    });

    io.to(room.pin).emit('hp-round-settlement', {
      question: q,
      actionTaken: action,
      activePlayer: {
        id: activePlayer.id,
        nickname: activePlayer.nickname,
        avatar: activePlayer.avatar,
        hotSeatStreak: activePlayer.hotSeatStreak || 0
      },
      delegates: delegates.map(d => ({ id: d.id, nickname: d.nickname, avatar: d.avatar })),
      submissions,
      outcomeType,
      pointDeltas,
      heroStreakBonus,
      hotSeatStreak: activePlayer.hotSeatStreak || 0,
      dividendPerSpectator,
      jackpotPot: room.hotPotato.jackpotPot,
      leaderboard: rankedPlayers
    });
  }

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
    if (room.players.size > 0 && Array.from(room.players.values()).every(p => p.finished)) {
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

    const humanGpRanked = ranked.filter(p => !room.players.get(p.id)?.isBot);
    if (humanGpRanked.length > 0) {
      gameStorage.recordGame({
        roomPin: room.pin,
        gameMode: room.gameMode,
        players: humanGpRanked,
        questionsCount: room.settings.questionCount || 10
      });
    }

    io.to(room.pin).emit('gp-race-finished', {
      podium: ranked.slice(0, 3),
      allPlayers: ranked
    });
  }

  // ========================================================
  // ============= HIGH-ROLLER GAUNTLET ENGINE ==============
  // ========================================================

  function startHighRollerTeaser(room) {
    if (room.timer) clearInterval(room.timer);

    const q = room.questions[room.currentQuestionIndex];
    if (!q) {
      finishHighRollerGame(room);
      return;
    }

    room.status = 'HR_TEASER';
    room.highRoller.wagers.clear();
    room.highRoller.submissions.clear();
    room.highRoller.underdogTriggered = false;
    room.timeLeft = 15;

    // Ensure players have at least 100 chips to wager
    room.players.forEach(p => {
      if (typeof p.chips !== 'number' || p.chips <= 0) {
        p.chips = 1000;
      }
      p.currentWager = Math.min(p.chips, 100);
    });

    const isDoubleStakes = room.questions.length > 1 && room.currentQuestionIndex === room.questions.length - 1;
    room.highRoller.isDoubleStakes = isDoubleStakes;

    const teaserData = {
      questionIndex: room.currentQuestionIndex,
      totalQuestions: room.questions.length,
      isDoubleStakes,
      domain: q.domain,
      domainName: q.domainName,
      topic: q.topic || 'Accessibility Concept',
      difficulty: q.difficulty || 'medium',
      timeLimit: 15,
      players: Array.from(room.players.values()).map(p => ({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        chips: p.chips,
        isBot: Boolean(p.isBot)
      }))
    };

    io.to(room.pin).emit('hr-teaser', teaserData);

    room.timer = setInterval(() => {
      room.timeLeft -= 1;
      io.to(room.pin).emit('timer-tick', { timeLeft: room.timeLeft });

      if (room.timeLeft <= 0) {
        clearInterval(room.timer);
        revealHighRollerQuestion(room);
      }
    }, 1000);

    // Schedule AI Cadet wagers
    const bots = Array.from(room.players.values()).filter(p => p.isBot);
    bots.forEach((bot, idx) => {
      scheduleBotTimer(room, () => {
        if (room.status !== 'HR_TEASER' || room.highRoller.wagers.has(bot.id)) return;
        const maxBet = bot.chips || 1000;
        const pct = isDoubleStakes ? 0.45 : (0.15 + Math.random() * 0.25);
        const bet = Math.max(10, Math.min(maxBet, Math.round((maxBet * pct) / 10) * 10 || 100));
        bot.currentWager = bet;
        room.highRoller.wagers.set(bot.id, bet);
        io.to(room.pin).emit('hr-wager-update', {
          playerId: bot.id,
          wagerSubmitted: true,
          totalWagersPlaced: room.highRoller.wagers.size,
          totalPlayers: room.players.size
        });
        if (room.highRoller.wagers.size >= room.players.size && room.players.size > 0) {
          if (room.timer) clearInterval(room.timer);
          revealHighRollerQuestion(room);
        }
      }, 900 + idx * 500);
    });
  }

  socket.on('hr-submit-wager', (rawPayload, callback) => {
    const { wager } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'HIGH_ROLLER' || room.status !== 'HR_TEASER') return;

    const player = room.players.get(socket.id);
    if (!player) return;

    const maxBet = player.chips || 1000;
    const parsedWager = parseInt(wager, 10);
    const bet = Math.max(10, Math.min(maxBet, Number.isNaN(parsedWager) ? 100 : parsedWager));
    player.currentWager = bet;
    room.highRoller.wagers.set(socket.id, bet);

    if (callback) callback({ success: true, wager: bet, remainingChips: player.chips });

    io.to(room.pin).emit('hr-wager-update', {
      playerId: socket.id,
      wagerSubmitted: true,
      totalWagersPlaced: room.highRoller.wagers.size,
      totalPlayers: room.players.size
    });

    // If all players wagered, advance immediately without waiting out the teaser clock
    if (room.highRoller.wagers.size >= room.players.size && room.players.size > 0) {
      if (room.timer) clearInterval(room.timer);
      revealHighRollerQuestion(room);
    }
  });

  function revealHighRollerQuestion(room) {
    if (room.timer) clearInterval(room.timer);
    room.status = 'HR_QUESTION';

    // Auto-fill default wager for any player who didn't submit
    room.players.forEach(p => {
      if (!room.highRoller.wagers.has(p.id)) {
        const fallbackBet = Math.min(p.chips, 100);
        p.currentWager = fallbackBet;
        room.highRoller.wagers.set(p.id, fallbackBet);
      }
    });

    const q = room.questions[room.currentQuestionIndex];
    const timeLimit = room.settings.timeLimit > 0 ? room.settings.timeLimit : 30;
    room.timeLeft = timeLimit;

    io.to(room.pin).emit('hr-question-started', {
      questionIndex: room.currentQuestionIndex,
      totalQuestions: room.questions.length,
      isDoubleStakes: Boolean(room.highRoller.isDoubleStakes),
      question: sanitizeQuestionForPlayers(q),
      timeLimit,
      totalPlayers: room.players.size,
      players: Array.from(room.players.values()).map(p => ({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        chips: p.chips,
        isBot: Boolean(p.isBot),
        wager: room.highRoller.wagers.get(p.id)
      }))
    });

    if (timeLimit > 0) {
      room.timer = setInterval(() => {
        room.timeLeft -= 1;
        io.to(room.pin).emit('timer-tick', { timeLeft: room.timeLeft });

        if (room.timeLeft <= 0) {
          clearInterval(room.timer);
          settleHighRollerRound(room);
        }
      }, 1000);
    }

    // Schedule AI Cadet answers
    const bots = Array.from(room.players.values()).filter(p => p.isBot);
    bots.forEach((bot, idx) => {
      scheduleBotTimer(room, () => {
        if (room.status !== 'HR_QUESTION' || room.highRoller.submissions.has(bot.id)) return;
        const currQ = room.questions[room.currentQuestionIndex];
        if (!currQ || currQ.id !== q.id) return;
        const correctChoice = currQ.choices.find(c => c.isCorrect);
        const wrongChoices = currQ.choices.filter(c => !c.isCorrect);
        const picked = (Math.random() < (bot.botAccuracy || 0.7) && correctChoice)
          ? correctChoice
          : (wrongChoices[Math.floor(Math.random() * wrongChoices.length)] || correctChoice);
        if (!picked) return;
        room.highRoller.submissions.set(bot.id, {
          choiceId: picked.id,
          isCorrect: Boolean(picked.isCorrect),
          submittedAt: Date.now()
        });
        io.to(room.pin).emit('answer-submitted-count', {
          answeredCount: room.highRoller.submissions.size,
          totalPlayers: room.players.size
        });
        if (room.highRoller.submissions.size >= room.players.size && room.players.size > 0) {
          if (room.timer) clearInterval(room.timer);
          settleHighRollerRound(room);
        }
      }, 1400 + idx * 800);
    });
  }

  socket.on('hr-submit-answer', (rawPayload, callback) => {
    const { choiceId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'HIGH_ROLLER' || room.status !== 'HR_QUESTION') return;

    const player = room.players.get(socket.id);
    if (!player) return;

    if (room.highRoller.submissions.has(socket.id)) {
      return safeAck(callback, { success: false, error: 'Already submitted your answer for this round!' });
    }

    const q = room.questions[room.currentQuestionIndex];
    if (!q) return;
    if (!isValidChoiceId(q, choiceId)) {
      return safeAck(callback, { success: false, error: 'Invalid choice.' });
    }
    const choice = q.choices.find(c => c.id === choiceId);
    const isCorrect = choice ? choice.isCorrect : false;

    room.highRoller.submissions.set(socket.id, {
      choiceId,
      isCorrect,
      submittedAt: Date.now()
    });

    safeAck(callback, { success: true, choiceId });

    io.to(room.pin).emit('answer-submitted-count', {
      answeredCount: room.highRoller.submissions.size,
      totalPlayers: room.players.size
    });

    if (room.highRoller.submissions.size >= room.players.size && room.players.size > 0) {
      if (room.timer) clearInterval(room.timer);
      settleHighRollerRound(room);
    }
  });

  function settleHighRollerRound(room) {
    if (room.timer) clearInterval(room.timer);
    room.status = 'HR_REVEAL';

    const q = room.questions[room.currentQuestionIndex];
    const correctChoice = q.choices.find(c => c.isCorrect);

    // Distribution
    const distribution = { A: 0, B: 0, C: 0, D: 0 };
    room.highRoller.submissions.forEach(sub => {
      if (Object.hasOwn(distribution, sub.choiceId)) {
        distribution[sub.choiceId] += 1;
      }
    });

    // Trap Card Underdog Multiplier:
    // If >= 50% of the room chose a wrong distractor option
    const totalSubs = room.highRoller.submissions.size;
    const correctSubs = Array.from(room.highRoller.submissions.values()).filter(s => s.isCorrect).length;
    const wrongSubs = totalSubs - correctSubs;

    const underdogTriggered = (totalSubs >= 2 && (wrongSubs / totalSubs) >= 0.50);
    const isDoubleStakes = Boolean(room.highRoller.isDoubleStakes);
    room.highRoller.underdogTriggered = underdogTriggered;

    recordMatchRoundInsight(room, {
      questionId: q.id,
      question: q.question,
      domain: q.domain,
      domainName: q.domainName,
      topic: q.topic,
      cpaccRef: q.cpaccRef,
      correctCount: correctSubs,
      totalCount: totalSubs
    });

    const results = [];
    room.players.forEach(p => {
      const wager = room.highRoller.wagers.get(p.id) || 100;
      const sub = room.highRoller.submissions.get(p.id);
      const isCorrect = sub ? sub.isCorrect : false;

      let chipDelta = 0;
      let bailoutAwarded = false;

      if (isCorrect) {
        if (isDoubleStakes && underdogTriggered) {
          chipDelta = Math.round(wager * 2.5);
        } else if (isDoubleStakes) {
          chipDelta = wager * 2;
        } else {
          chipDelta = underdogTriggered ? Math.round(wager * 1.5) : wager;
        }
        p.chips += chipDelta;
        p.score = p.chips;
      } else {
        chipDelta = -wager;
        p.chips = Math.max(0, p.chips - wager);
        if (p.chips <= 0) {
          p.chips = 250; // Bailout safety loan (250 chips)
          bailoutAwarded = true;
        }
        p.score = p.chips;

        // Log missed question (human players only)
        if (!p.isBot) {
          gameStorage.recordMissedQuestion({
            nickname: p.nickname,
            questionId: q.id,
            questionText: q.question,
            topic: q.topic,
            domain: q.domain,
            domainName: q.domainName,
            selectedChoiceId: sub ? sub.choiceId : 'NONE',
            correctChoiceId: correctChoice?.id,
            explanation: q.explanation,
            funNote: q.funNote,
            cpaccRef: q.cpaccRef
          });
        }
      }

      results.push({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        wager,
        isCorrect,
        choiceId: sub?.choiceId || null,
        chipDelta,
        chips: p.chips,
        bailoutAwarded
      });
    });

    const ranked = Array.from(room.players.values())
      .sort((a, b) => b.chips - a.chips)
      .map((p, idx) => ({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        chips: p.chips,
        score: p.chips,
        rank: idx + 1
      }));

    io.to(room.pin).emit('hr-round-settlement', {
      question: q,
      correctChoiceId: correctChoice?.id,
      underdogTriggered,
      isDoubleStakes,
      distribution,
      results,
      leaderboard: ranked,
      isLastQuestion: room.currentQuestionIndex >= room.questions.length - 1
    });
  }

  function finishHighRollerGame(room) {
    if (room.timer) clearInterval(room.timer);
    room.status = 'HR_PODIUM';

    const ranked = Array.from(room.players.values())
      .sort((a, b) => b.chips - a.chips)
      .map((p, idx) => ({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        score: p.chips,
        chips: p.chips,
        isBot: Boolean(p.isBot),
        rank: idx + 1
      }));

    const humanRanked = ranked.filter(p => !p.isBot);
    if (humanRanked.length > 0) {
      gameStorage.recordGame({
        roomPin: room.pin,
        gameMode: room.gameMode,
        players: humanRanked,
        questionsCount: room.questions.length
      });
    }

    io.to(room.pin).emit('hr-game-finished', {
      podium: ranked.slice(0, 3),
      allPlayers: ranked,
      matchInsights: buildMatchInsights(room)
    });
  }

  // ========================================================
  // ============== FLAW FINDER ENGINE (HEATMAP) ============
  // ========================================================

  function startFlawFinderRound(room) {
    if (room.timer) clearInterval(room.timer);

    const s = room.flawFinder.scenarios[room.flawFinder.currentScenarioIndex];
    if (!s) {
      finishFlawFinderGame(room);
      return;
    }

    room.status = 'FF_SNIPING';
    room.flawFinder.stage = 'FF_SNIPING';
    room.flawFinder.submissions.clear();
    const timeLimit = room.settings.timeLimit > 0 ? room.settings.timeLimit : 30;
    room.timeLeft = timeLimit;

    // Sanitize scenario to hide isFlaw & explanation
    const sanitized = {
      id: s.id,
      title: s.title,
      domain: s.domain,
      domainName: s.domainName,
      topic: s.topic,
      context: s.context,
      sentences: s.sentences.map(sent => ({
        id: sent.id,
        text: sent.text
      }))
    };

    io.to(room.pin).emit('ff-round-started', {
      scenarioIndex: room.flawFinder.currentScenarioIndex,
      totalScenarios: room.flawFinder.scenarios.length,
      scenario: sanitized,
      timeLimit,
      totalPlayers: room.players.size,
      snipesLocked: 0
    });

    if (timeLimit > 0) {
      room.timer = setInterval(() => {
        room.timeLeft -= 1;
        io.to(room.pin).emit('timer-tick', { timeLeft: room.timeLeft });

        if (room.timeLeft <= 0) {
          clearInterval(room.timer);
          revealFlawFinderHeatmap(room);
        }
      }, 1000);
    }

    // Schedule AI Cadet snipes
    const bots = Array.from(room.players.values()).filter(p => p.isBot);
    bots.forEach((bot, idx) => {
      scheduleBotTimer(room, () => {
        if (room.status !== 'FF_SNIPING' || room.flawFinder.submissions.has(bot.id)) return;
        const currS = room.flawFinder.scenarios[room.flawFinder.currentScenarioIndex];
        if (!currS || currS.id !== s.id) return;
        const flawSent = currS.sentences.find(sent => sent.isFlaw);
        const safeSents = currS.sentences.filter(sent => !sent.isFlaw);
        const picked = (Math.random() < (bot.botAccuracy || 0.7) && flawSent)
          ? flawSent
          : (safeSents[Math.floor(Math.random() * safeSents.length)] || flawSent);
        if (!picked) return;
        room.flawFinder.submissions.set(bot.id, {
          sentenceId: picked.id,
          isFlaw: Boolean(picked.isFlaw),
          submittedAt: Date.now()
        });
        io.to(room.pin).emit('ff-snipe-count', {
          snipesLocked: room.flawFinder.submissions.size,
          totalPlayers: room.players.size
        });
        if (room.flawFinder.submissions.size >= room.players.size && room.players.size > 0) {
          if (room.timer) clearInterval(room.timer);
          revealFlawFinderHeatmap(room);
        }
      }, 1600 + idx * 900);
    });
  }

  socket.on('ff-submit-snipe', (rawPayload, callback) => {
    const { sentenceId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'FLAW_FINDER' || room.status !== 'FF_SNIPING') {
      return safeAck(callback, { success: false, error: 'Round is not currently accepting snipes.' });
    }

    const player = room.players.get(socket.id);
    if (!player) {
      return safeAck(callback, { success: false, error: 'Player not found in room.' });
    }

    if (room.flawFinder.submissions.has(socket.id)) {
      return safeAck(callback, { success: false, error: 'You have already locked in your snipe for this policy!' });
    }

    const s = room.flawFinder.scenarios[room.flawFinder.currentScenarioIndex];
    if (!s) return;

    const targetSentence = s.sentences.find(sent => sent.id === sentenceId);
    if (!targetSentence) {
      return safeAck(callback, { success: false, error: 'Invalid sentence ID' });
    }

    const isFlaw = !!targetSentence.isFlaw;
    room.flawFinder.submissions.set(socket.id, {
      sentenceId,
      isFlaw,
      timeRemaining: room.timeLeft
    });

    // Never reveal isFlaw while round is still open (anti-cheat)
    safeAck(callback, { success: true, sentenceId, locked: true });

    io.to(room.pin).emit('ff-snipe-count', {
      snipesLocked: room.flawFinder.submissions.size,
      totalPlayers: room.players.size
    });

    // Advance when all players locked in
    if (room.flawFinder.submissions.size >= room.players.size && room.players.size > 0) {
      if (room.timer) clearInterval(room.timer);
      revealFlawFinderHeatmap(room);
    }
  });

  function revealFlawFinderHeatmap(room) {
    if (room.timer) clearInterval(room.timer);
    room.status = 'FF_HEATMAP';
    room.flawFinder.stage = 'FF_HEATMAP';

    const s = room.flawFinder.scenarios[room.flawFinder.currentScenarioIndex];
    const totalSubmissions = room.flawFinder.submissions.size;
    const correctCount = Array.from(room.flawFinder.submissions.values()).filter(sub => sub.isFlaw).length;

    // Deadshot Bonus: if <= 40% of the room correctly spotted the flaw (and room has >= 2 players)
    const deadshotTriggered = totalSubmissions >= 2 && (correctCount / totalSubmissions) <= 0.40;

    // Compute sentence heatmap votes and percentages
    const sentenceVotes = {};
    s.sentences.forEach(sent => {
      sentenceVotes[sent.id] = 0;
    });
    room.flawFinder.submissions.forEach(sub => {
      if (sentenceVotes[sub.sentenceId] !== undefined) {
        sentenceVotes[sub.sentenceId] += 1;
      }
    });

    const heatmap = s.sentences.map(sent => {
      const votes = sentenceVotes[sent.id] || 0;
      const percentage = totalSubmissions > 0 ? Math.round((votes / totalSubmissions) * 100) : 0;
      return {
        id: sent.id,
        text: sent.text,
        isFlaw: sent.isFlaw,
        explanation: sent.explanation,
        votes,
        percentage
      };
    });

    // Settle points and record missed questions
    const results = [];
    room.players.forEach(p => {
      const sub = room.flawFinder.submissions.get(p.id);
      const isCorrect = sub ? sub.isFlaw : false;
      const targetedId = sub ? sub.sentenceId : null;

      let roundPoints = 0;
      if (isCorrect) {
        roundPoints = deadshotTriggered ? 300 : 200;
        p.score += roundPoints;
        p.streak += 1;
      } else {
        p.streak = 0;
        // Log missed question / scenario
        const flawSentence = s.sentences.find(sent => sent.isFlaw);
        gameStorage.recordMissedQuestion({
          nickname: p.nickname,
          questionId: `${s.id}-${s.domain}`,
          questionText: s.title + ': ' + s.context,
          topic: s.topic,
          domain: s.domain,
          domainName: s.domainName,
          selectedChoiceId: targetedId || 'TIMEOUT',
          correctChoiceId: flawSentence?.id,
          explanation: s.flawSummary,
          funNote: `Targeted Sentence: "${s.sentences.find(sent => sent.id === targetedId)?.text.slice(0, 50) || 'None'}..."`,
          cpaccRef: s.cpaccRef
        });
      }

      results.push({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        targetedId,
        isCorrect,
        roundPoints,
        totalScore: p.score,
        deadshotAwarded: isCorrect && deadshotTriggered
      });
    });

    const rankedPlayers = Array.from(room.players.values())
      .sort((a, b) => b.score - a.score)
      .map((p, idx) => ({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        score: p.score,
        streak: p.streak,
        rank: idx + 1
      }));

    io.to(room.pin).emit('ff-heatmap-reveal', {
      scenario: s,
      flawedSentenceId: s.sentences.find(sent => sent.isFlaw)?.id,
      heatmap,
      deadshotTriggered,
      results,
      leaderboard: rankedPlayers,
      isLastScenario: room.flawFinder.currentScenarioIndex >= room.flawFinder.scenarios.length - 1
    });
  }

  function finishFlawFinderGame(room) {
    if (room.timer) clearInterval(room.timer);
    room.status = 'FF_PODIUM';

    const ranked = Array.from(room.players.values())
      .sort((a, b) => b.score - a.score)
      .map((p, idx) => ({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        score: p.score,
        rank: idx + 1
      }));

    const humanFfRanked = ranked.filter(p => !room.players.get(p.id)?.isBot);
    if (humanFfRanked.length > 0) {
      gameStorage.recordGame({
        roomPin: room.pin,
        gameMode: room.gameMode,
        players: humanFfRanked,
        questionsCount: room.flawFinder.scenarios.length
      });
    }

    io.to(room.pin).emit('ff-game-finished', {
      podium: ranked.slice(0, 3),
      allPlayers: ranked
    });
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

    const playerList = Array.from(room.players.values());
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
    socket.emit('sab-question-served', payload);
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

    io.to(room.pin).emit('sab-standup-vote-update', {
      votesCast: room.saboteur.activeStandup.votes.size,
      totalVoters: Array.from(room.players.values()).filter(p => !p.isFrozen).length
    });

    // Check if all non-frozen players have voted
    const activeCount = Array.from(room.players.values()).filter(p => !p.isFrozen).length;
    if (room.saboteur.activeStandup.votes.size >= activeCount) {
      settleEmergencyStandup(room);
    }
  });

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

    const humanSabRanked = ranked.filter(p => !room.players.get(p.id)?.isBot);
    if (humanSabRanked.length > 0) {
      gameStorage.recordGame({
        roomPin: room.pin,
        gameMode: room.gameMode,
        players: humanSabRanked,
        questionsCount: room.saboteur.compliancePercent
      });
    }

    io.to(room.pin).emit('sab-game-finished', {
      outcome,
      reason,
      saboteurNickname: sabPlayer?.nickname,
      saboteurAvatar: sabPlayer?.avatar,
      allPlayers: ranked
    });
  }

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

    // Schedule AI Cadet neutral votes during debate
    const botVoters = Array.from(room.players.values()).filter(
      p => p.isBot && p.id !== challenge.challenger?.id && p.id !== challenge.defender?.id
    );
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
    if (!room.players.has(socket.id) && room.hostSocketId !== socket.id) return;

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

  function settleBoundaryChallenge(room) {
    const challenge = room.boundaryBrawl.activeChallenge;
    if (!challenge) return;

    const card = room.boundaryBrawl.cards.find(c => c.id === challenge.cardId) || boundaryCardsBank.find(c => c.id === challenge.cardId);
    const placement = room.boundaryBrawl.placements.get(challenge.cardId);

    const upCount = challenge.thumbsUp.size;
    const downCount = challenge.thumbsDown.size;
    // Count neutral eligible voters (room players who are neither challenger nor defender)
    const eligibleVoters = Array.from(room.players.values()).filter(
      p => p.id !== challenge.challenger?.id && p.id !== challenge.defender?.id
    ).length;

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
      if (challengerPlayer) {
        challengerPlayer.score += arbiterVerdict ? 200 : 150;
        challengerPlayer.challengesWon = (challengerPlayer.challengesWon || 0) + 1;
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
        rank: idx + 1
      }));

    const humanBbRanked = ranked.filter(p => !room.players.get(p.id)?.isBot);
    if (humanBbRanked.length > 0) {
      gameStorage.recordGame({
        roomPin: room.pin,
        gameMode: room.gameMode,
        players: humanBbRanked,
        questionsCount: room.boundaryBrawl.cards.length
      });
    }

    io.to(room.pin).emit('bb-game-finished', {
      podium: ranked.slice(0, 3),
      allPlayers: ranked,
      finalPlacements: Array.from(room.boundaryBrawl.placements.values())
    });
  }

  // ========================================================
  // ============ THE ENTERPRISE BOSS RAID ENGINE ===========
  // ========================================================

  function getSanitizedBossTree(room) {
    const br = room.bossRaid;
    const scenario = br.scenario;
    if (!scenario) return null;

    const allShieldsBroken = Object.values(br.shields).every(s => s.hp <= 0);

    const branches = scenario.branches.map(b => {
      const targetShield = br.shields[b.shieldTarget];
      return {
        id: b.id,
        name: b.name,
        domain: b.domain,
        color: b.color,
        shieldTarget: b.shieldTarget,
        shieldHp: targetShield ? targetShield.hp : 0,
        shieldMaxHp: targetShield ? targetShield.maxHp : 100,
        nodes: b.nodes.map(n => {
          const isCompleted = br.completedNodeIds.has(n.id);
          let isAvailable = !isCompleted;
          if (n.tier > 1) {
            const prevNode = b.nodes.find(pn => pn.tier === n.tier - 1);
            if (prevNode && !br.completedNodeIds.has(prevNode.id)) {
              isAvailable = false;
            }
          }
          return {
            id: n.id,
            tier: n.tier,
            title: n.title,
            concept: n.concept,
            damage: n.damage,
            buff: n.buff,
            isCompleted,
            isAvailable
          };
        })
      };
    });

    return {
      name: scenario.name,
      title: scenario.title,
      avatar: scenario.avatar,
      description: scenario.description,
      bossHp: br.bossHp,
      maxBossHp: br.maxBossHp,
      teamHp: br.teamHp,
      maxTeamHp: br.maxTeamHp,
      shields: br.shields,
      allShieldsBroken,
      branches,
      activeBuffs: br.activeBuffs,
      stage: br.stage,
      capstoneUnlocked: allShieldsBroken,
      capstone: allShieldsBroken ? {
        id: scenario.capstone.id,
        title: scenario.capstone.title,
        damage: scenario.capstone.damage
      } : null
    };
  }

  function startBossRaidGame(room) {
    if (room.timer) clearInterval(room.timer);

    room.status = 'BOSS_TECH_TREE';
    room.bossRaid.stage = 'TECH_TREE';

    io.to(room.pin).emit('boss-game-started', {
      tree: getSanitizedBossTree(room),
      message: 'The Enterprise Boss Raid has begun! Select an available node to begin dismantling the Monolith.'
    });
  }

  function transitionToBossTechTree(room) {
    if (room.timer) clearInterval(room.timer);
    room.status = 'BOSS_TECH_TREE';
    room.bossRaid.stage = 'TECH_TREE';
    room.bossRaid.activeNode = null;
    room.bossRaid.activeQuestion = null;

    const tree = getSanitizedBossTree(room);

    io.to(room.pin).emit('boss-stage-tech-tree', {
      tree,
      message: tree.allShieldsBroken
        ? '⚠️ ALL 3 ELEMENTAL SHIELDS SHATTERED! The Capstone Strike is unlocked!'
        : 'Select the next tech tree node to research and attack!'
    });
  }

  socket.on('boss-get-tree', () => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'BOSS_RAID' || !room.bossRaid) return;
    const tree = getSanitizedBossTree(room);
    socket.emit('boss-stage-tech-tree', {
      tree,
      message: 'Active tech tree synchronized.'
    });
  });

  socket.on('boss-select-node', (rawPayload, callback) => {
    const { nodeId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'BOSS_RAID') return;
    if (room.hostSocketId !== socket.id) {
      return safeAck(callback, { success: false, error: 'Only the Host can activate Boss Raid nodes.' });
    }

    if (room.bossRaid.stage !== 'TECH_TREE') {
      return safeAck(callback, { success: false, error: 'A node combat round is already active!' });
    }

    const br = room.bossRaid;
    let foundNode = null;
    let foundBranch = null;

    for (const b of br.scenario.branches) {
      const n = b.nodes.find(item => item.id === nodeId);
      if (n) {
        foundNode = n;
        foundBranch = b;
        break;
      }
    }

    if (!foundNode) {
      return callback && callback({ success: false, error: 'Node not found in tech tree!' });
    }

    if (br.completedNodeIds.has(foundNode.id)) {
      return callback && callback({ success: false, error: 'This node has already been accredited and cleared!' });
    }

    if (foundNode.tier > 1) {
      const prevNode = foundBranch.nodes.find(pn => pn.tier === foundNode.tier - 1);
      if (prevNode && !br.completedNodeIds.has(prevNode.id)) {
        return callback && callback({ success: false, error: `Prerequisite ${prevNode.title} must be solved first!` });
      }
    }

    br.activeNode = foundNode;
    br.activeQuestion = foundNode;
    br.stage = 'NODE_COMBAT';
    br.combatSubmissions.clear();
    br.combatTimeLeft = 45;

    const sanitizedChoices = foundNode.choices.map(c => ({
      id: c.id,
      text: c.text,
      shape: c.shape
    }));

    const hasDistractorPurge = br.activeBuffs.some(b => b.id === 'buff-distractor-purge');
    if (hasDistractorPurge) {
      const wrongChoice = sanitizedChoices.find(c => {
        const full = foundNode.choices.find(fc => fc.id === c.id);
        return full && !full.isCorrect;
      });
      if (wrongChoice) wrongChoice.isPurged = true;
    }

    io.to(room.pin).emit('boss-node-activated', {
      node: {
        id: foundNode.id,
        title: foundNode.title,
        concept: foundNode.concept,
        tier: foundNode.tier,
        branchName: foundBranch.name,
        color: foundBranch.color,
        damage: foundNode.damage,
        buff: foundNode.buff
      },
      question: {
        stem: foundNode.question,
        choices: sanitizedChoices
      },
      timeLeft: br.combatTimeLeft
    });

    if (callback) callback({ success: true });
  });

  socket.on('boss-submit-answer', (rawPayload, callback) => {
    const { choiceId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'BOSS_RAID') return;

    const br = room.bossRaid;
    if (br.stage !== 'NODE_COMBAT' || !br.activeNode) {
      return safeAck(callback, { success: false, error: 'No node is currently in combat!' });
    }

    const player = room.players.get(socket.id);
    if (!player) return;
    if (!isValidChoiceId(br.activeNode, choiceId)) {
      return safeAck(callback, { success: false, error: 'Invalid choice.' });
    }

    br.combatSubmissions.set(socket.id, choiceId);

    const activeNode = br.activeNode;
    const correctChoice = activeNode.choices.find(c => c.isCorrect);
    const isCorrect = correctChoice && correctChoice.id === choiceId;

    let dmgDealt = 0;
    let counterDmgTaken = 0;
    let shieldShattered = false;
    let buffUnlocked = null;
    let aegisAbsorbed = false;

    if (isCorrect) {
      dmgDealt = activeNode.damage || 50;

      if (br.activeBuffs.some(b => b.id === 'buff-legal-pierce')) {
        dmgDealt = Math.round(dmgDealt * 1.25);
      }

      const shieldKey = Object.keys(br.shields).find(k => {
        const branch = br.scenario.branches.find(b => b.shieldTarget === k);
        return branch && branch.nodes.some(n => n.id === activeNode.id);
      }) || 'procurement';

      if (br.shields[shieldKey] && br.shields[shieldKey].hp > 0) {
        const remainingShieldHp = br.shields[shieldKey].hp;
        const overflowDmg = Math.max(0, dmgDealt - remainingShieldHp);
        br.shields[shieldKey].hp = Math.max(0, br.shields[shieldKey].hp - dmgDealt);
        if (br.shields[shieldKey].hp === 0) {
          shieldShattered = true;
          if (overflowDmg > 0) {
            br.bossHp = Math.max(0, br.bossHp - overflowDmg);
          }
        }
      } else {
        br.bossHp = Math.max(0, br.bossHp - dmgDealt);
      }

      if (br.activeBuffs.some(b => b.id === 'buff-team-surge')) {
        br.teamHp = Math.min(br.maxTeamHp, br.teamHp + 25);
      }

      if (activeNode.buff && !br.activeBuffs.some(b => b.id === activeNode.buff.id)) {
        br.activeBuffs.push(activeNode.buff);
        buffUnlocked = activeNode.buff;

        if (activeNode.buff.id === 'buff-combo-strike') {
          br.bossHp = Math.max(0, br.bossHp - 50);
          dmgDealt += 50;
        }
      }

      br.completedNodeIds.add(activeNode.id);
      player.score = (player.score || 0) + 100;
      player.damageDealt = (player.damageDealt || 0) + dmgDealt;
      player.nodesCompleted = (player.nodesCompleted || 0) + 1;
    } else {
      counterDmgTaken = 25;

      const aegisIdx = br.activeBuffs.findIndex(b => b.id === 'buff-aegis-shield');
      if (aegisIdx >= 0) {
        aegisAbsorbed = true;
        counterDmgTaken = 0;
        br.activeBuffs.splice(aegisIdx, 1);
      } else {
        br.teamHp = Math.max(0, br.teamHp - counterDmgTaken);
      }
    }

    br.stage = 'NODE_DEBRIEF';

    io.to(room.pin).emit('boss-combat-resolved', {
      isCorrect,
      chosenId: choiceId,
      correctId: correctChoice ? correctChoice.id : 'A',
      damageDealt: dmgDealt,
      counterDmgTaken,
      aegisAbsorbed,
      shieldShattered,
      buffUnlocked,
      newBossHp: br.bossHp,
      maxBossHp: br.maxBossHp,
      newTeamHp: br.teamHp,
      maxTeamHp: br.maxTeamHp,
      shields: br.shields,
      explanation: activeNode.explanation,
      cpaccRef: activeNode.cpaccRef,
      playerScores: Array.from(room.players.values()).map(p => ({
        id: p.id,
        nickname: p.nickname,
        score: p.score,
        damageDealt: p.damageDealt || 0
      }))
    });

    if (br.teamHp <= 0) {
      finishBossRaidGame(room, false);
    } else if (br.bossHp <= 0) {
      finishBossRaidGame(room, true);
    }

    safeAck(callback, { success: true, isCorrect, damageDealt: dmgDealt });
  });

  socket.on('boss-start-capstone', (callback) => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'BOSS_RAID') return;
    if (room.hostSocketId !== socket.id) {
      return safeAck(callback, { success: false, error: 'Only the Host can launch the Boss Raid Capstone.' });
    }

    const br = room.bossRaid;
    if (br.stage !== 'TECH_TREE') {
      return safeAck(callback, { success: false, error: 'The Capstone can only be launched from the Tech Tree.' });
    }
    const allShieldsBroken = Object.values(br.shields).every(s => s.hp <= 0);
    if (!allShieldsBroken) {
      return safeAck(callback, { success: false, error: 'All 3 shields must be broken before striking the Capstone!' });
    }

    br.stage = 'CAPSTONE';
    br.activeNode = null;
    br.activeQuestion = br.scenario.capstone;
    // Attempts persist across capstone cycles (one strike per participant per raid) — no brute force
    if (!br.capstoneAttemptedBy) br.capstoneAttemptedBy = new Set();

    const sanitizedChoices = br.scenario.capstone.choices.map(c => ({
      id: c.id,
      text: c.text,
      shape: c.shape
    }));

    io.to(room.pin).emit('boss-capstone-activated', {
      title: br.scenario.capstone.title,
      question: {
        stem: br.scenario.capstone.question,
        choices: sanitizedChoices
      },
      bossHp: br.bossHp,
      teamHp: br.teamHp
    });

    safeAck(callback, { success: true });
  });

  socket.on('boss-submit-capstone', (rawPayload, callback) => {
    const { choiceId } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.gameMode !== 'BOSS_RAID') return;

    const br = room.bossRaid;
    if (br.stage !== 'CAPSTONE' || !br.activeQuestion) return;

    const player = room.players.get(socket.id);
    if (!player && room.hostSocketId !== socket.id) {
      return safeAck(callback, { success: false, error: 'Only room participants can strike the Capstone.' });
    }
    if (!br.capstoneAttemptedBy) br.capstoneAttemptedBy = new Set();
    if (br.capstoneAttemptedBy.has(socket.id)) {
      return safeAck(callback, { success: false, error: 'You already attempted this Capstone strike!' });
    }
    br.capstoneAttemptedBy.add(socket.id);

    const correctChoice = br.scenario.capstone.choices.find(c => c.isCorrect);
    const isCorrect = Boolean(correctChoice && correctChoice.id === choiceId);

    if (isCorrect) {
      br.bossHp = 0;
      if (player) {
        player.score = (player.score || 0) + 300;
        player.damageDealt = (player.damageDealt || 0) + 200;
      }
      finishBossRaidGame(room, true);
    } else {
      br.teamHp = Math.max(0, br.teamHp - 40);
      io.to(room.pin).emit('boss-capstone-failed', {
        newTeamHp: br.teamHp,
        explanation: br.scenario.capstone.explanation,
        cpaccRef: br.scenario.capstone.cpaccRef
      });
      const participants = room.players.size + (room.players.has(room.hostSocketId) ? 0 : 1);
      if (br.teamHp <= 0 || br.capstoneAttemptedBy.size >= participants) {
        // Every participant has used their single Capstone strike: the Monolith holds
        finishBossRaidGame(room, false);
      }
    }

    safeAck(callback, { success: true, isCorrect });
  });

  function finishBossRaidGame(room, won) {
    if (room.status === 'BOSS_VICTORY' || room.status === 'BOSS_DEFEAT') return;
    clearRoomTimers(room);
    room.status = won ? 'BOSS_VICTORY' : 'BOSS_DEFEAT';
    room.bossRaid.stage = won ? 'VICTORY' : 'DEFEAT';

    const ranked = Array.from(room.players.values())
      .sort((a, b) => (b.damageDealt || 0) - (a.damageDealt || 0))
      .map((p, idx) => ({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        score: p.score,
        damageDealt: p.damageDealt || 0,
        nodesCompleted: p.nodesCompleted || 0,
        rank: idx + 1
      }));

    const humanBossRanked = ranked.filter(p => !room.players.get(p.id)?.isBot);
    if (humanBossRanked.length > 0) {
      gameStorage.recordGame({
        roomPin: room.pin,
        gameMode: room.gameMode,
        players: humanBossRanked,
        questionsCount: room.bossRaid.completedNodeIds.size + (won ? 1 : 0)
      });
    }

    io.to(room.pin).emit('boss-game-finished', {
      won,
      bossName: room.bossRaid.scenario.name,
      bossAvatar: room.bossRaid.scenario.avatar,
      remainingBossHp: room.bossRaid.bossHp,
      remainingTeamHp: room.bossRaid.teamHp,
      nodesCompletedCount: room.bossRaid.completedNodeIds.size,
      podium: ranked.slice(0, 3),
      allPlayers: ranked
    });
  }

  // ==========================================
  // 4. Host Advance / Next Stage
  // ==========================================
  socket.on('next-stage', () => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || room.hostSocketId !== socket.id) return;

    if (room.gameMode === 'BOSS_RAID') {
      if (room.bossRaid.stage === 'NODE_DEBRIEF') {
        transitionToBossTechTree(room);
      }
    } else if (room.gameMode === 'HOT_POTATO') {
      if (room.status === 'HP_SETTLEMENT') {
        room.currentQuestionIndex += 1;
        room.hotPotato.hotSeatIndex += 1;
        if (room.currentQuestionIndex >= room.questions.length) {
          finishGame(room);
        } else {
          startHotPotatoRound(room);
        }
      }
    } else if (room.gameMode === 'HIGH_ROLLER') {
      if (room.status === 'HR_TEASER') {
        revealHighRollerQuestion(room);
      } else if (room.status === 'HR_REVEAL') {
        room.currentQuestionIndex += 1;
        if (room.currentQuestionIndex >= room.questions.length) {
          finishHighRollerGame(room);
        } else {
          startHighRollerTeaser(room);
        }
      }
    } else if (room.gameMode === 'FLAW_FINDER') {
      if (room.status === 'FF_SNIPING') {
        revealFlawFinderHeatmap(room);
      } else if (room.status === 'FF_HEATMAP') {
        room.flawFinder.currentScenarioIndex += 1;
        if (room.flawFinder.currentScenarioIndex >= room.flawFinder.scenarios.length) {
          finishFlawFinderGame(room);
        } else {
          startFlawFinderRound(room);
        }
      }
    } else if (room.gameMode === 'BOUNDARY_BRAWL') {
      if (room.boundaryBrawl.stage === 'BB_SCRAMBLE') {
        if (room.timer) clearInterval(room.timer);
        transitionToBoundaryChallengeStage(room);
      } else if (room.boundaryBrawl.stage === 'BB_CHALLENGE') {
        finishBoundaryBrawlGame(room);
      }
    } else if (room.gameMode === 'CLASSIC') {
      if (room.status === 'REVEAL') {
        room.status = 'LEADERBOARD';
        const ranked = Array.from(room.players.values())
          .sort((a, b) => b.score - a.score)
          .map((p, idx) => ({
            id: p.id,
            nickname: p.nickname,
            avatar: p.avatar,
            score: p.score,
            streak: p.streak,
            rank: idx + 1
          }));

        io.to(room.pin).emit('show-leaderboard', {
          leaderboard: ranked,
          isLastQuestion: room.currentQuestionIndex >= room.questions.length - 1
        });
      } else if (room.status === 'LEADERBOARD') {
        room.currentQuestionIndex += 1;
        if (room.currentQuestionIndex >= room.questions.length) {
          finishGame(room);
        } else {
          startQuestionRound(room);
        }
      }
    }
  });

  function finishGame(room) {
    if (room.timer) clearInterval(room.timer);
    room.status = 'PODIUM';

    const ranked = Array.from(room.players.values())
      .sort((a, b) => b.score - a.score)
      .map((p, idx) => ({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        score: p.score,
        streak: p.streak,
        isBot: Boolean(p.isBot),
        rank: idx + 1
      }));

    const humanRanked = ranked.filter(p => !p.isBot);
    if (humanRanked.length > 0) {
      gameStorage.recordGame({
        roomPin: room.pin,
        gameMode: room.gameMode,
        players: humanRanked,
        questionsCount: room.questions?.length || (room.settings.questionCount || 10)
      });
    }

    io.to(room.pin).emit('game-finished', {
      podium: ranked.slice(0, 3),
      allPlayers: ranked,
      matchInsights: buildMatchInsights(room)
    });
  }

  // ==========================================
  // 4G. Live Taunts & Winner Celebration FX
  // ==========================================
  socket.on('send-taunt', (rawPayload, callback) => {
    const { tauntText, soundFx } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    if (!pin) {
      safeAck(callback, { success: false, error: 'Not in a room' });
      return;
    }

    const room = rooms.get(pin);
    if (!room) {
      safeAck(callback, { success: false, error: 'Room not found' });
      return;
    }

    const player = room.players.get(socket.id);
    if (!player) {
      safeAck(callback, { success: false, error: 'Player not in room' });
      return;
    }

    const now = Date.now();
    if (player.lastTauntTime && (now - player.lastTauntTime < 2000)) {
      safeAck(callback, { success: false, error: 'Taunt cooldown active' });
      return;
    }
    player.lastTauntTime = now;

    const cleanTaunt = typeof tauntText === 'string' ? tauntText.substring(0, 160) : 'Skill Issue!';
    const validSounds = ['airhorn', 'fanfare', 'whistle', 'sad-trombone', 'boing', 'coins', 'boxing-bell', 'applause'];
    const chosenSound = validSounds.includes(soundFx) ? soundFx : 'boing';

    io.to(pin).emit('player-taunted', {
      senderId: socket.id,
      nickname: player.nickname,
      avatar: player.avatar || '🎮',
      tauntText: cleanTaunt,
      soundFx: chosenSound,
      timestamp: now
    });

    safeAck(callback, { success: true });
  });

  socket.on('send-celebration-fx', (rawPayload, callback) => {
    const { soundId, soundName, icon } = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const pin = socket.data.roomPin;
    if (!pin) {
      safeAck(callback, { success: false, error: 'Not in a room' });
      return;
    }

    const room = rooms.get(pin);
    if (!room) {
      safeAck(callback, { success: false, error: 'Room not found' });
      return;
    }

    const player = room.players.get(socket.id);
    if (!player) {
      safeAck(callback, { success: false, error: 'Player not in room' });
      return;
    }

    const validSounds = ['airhorn', 'fanfare', 'whistle', 'sad-trombone', 'boing', 'coins', 'boxing-bell', 'applause'];
    const chosenSound = validSounds.includes(soundId) ? soundId : 'airhorn';

    const now = Date.now();
    if (player.lastCelebrationTime && (now - player.lastCelebrationTime < 1200)) {
      safeAck(callback, { success: false, error: 'Celebration cooldown' });
      return;
    }
    player.lastCelebrationTime = now;

    io.to(pin).emit('winner-celebration-fx', {
      senderId: socket.id,
      nickname: player.nickname,
      avatar: player.avatar || '🏆',
      soundId: chosenSound,
      soundName: typeof soundName === 'string' ? soundName.substring(0, 30) : 'Airhorn',
      icon: typeof icon === 'string' ? icon.substring(0, 5) : '🎺',
      timestamp: now
    });

    safeAck(callback, { success: true });
  });

  // ==========================================
  // 5. Disconnect Cleanup
  // ==========================================
  socket.on('disconnect', () => {
    const pin = socket.data.roomPin;
    if (!pin) return;
    const room = rooms.get(pin);
    if (!room) return;

    if (socket.data.isHost) {
      // Only start grace period if this socket is still the active host
      if (room.hostSocketId !== socket.id) return;
      console.log(`Host disconnected from room ${pin} (${room.players.size} active players)`);
      if (room.players.size === 0) {
        clearRoomTimers(room);
        rooms.delete(pin);
      } else {
        io.to(pin).emit('host-reconnecting', { graceSeconds: Math.round(HOST_RECONNECT_GRACE_MS / 1000) });
        if (room.hostGraceTimer) clearTimeout(room.hostGraceTimer);
        room.hostGraceTimer = setTimeout(() => {
          const stillRoom = rooms.get(pin);
          if (!stillRoom || stillRoom.hostSocketId !== socket.id) return;
          console.log(`Host grace window expired for room ${pin}. Closing room.`);
          io.to(pin).emit('host-disconnected');
          clearRoomTimers(stillRoom);
          rooms.delete(pin);
        }, HOST_RECONNECT_GRACE_MS);
      }
    } else if (socket.data.isPlayer) {
      console.log(`Player ${socket.id} left room ${pin}`);
      const player = room.players.get(socket.id);
      const pitT = room.grandPrix?.pitTimers?.get(socket.id);
      if (pitT) {
        clearInterval(pitT);
        room.grandPrix.pitTimers.delete(socket.id);
      }
      if (player) {
        // Preserve session for reconnection if game is in progress
        if (room.status !== 'LOBBY') {
          if (!room.disconnectedPlayers) room.disconnectedPlayers = new Map();
          room.disconnectedPlayers.set(player.nickname.toLowerCase(), {
            player,
            disconnectTime: Date.now()
          });
        }
      }

      room.players.delete(socket.id);
      room.answersThisRound.delete(socket.id);
      io.to(pin).emit('player-list-update', sanitizePlayerList(room));

      if (room.gameMode === 'CLASSIC' && room.status === 'QUESTION') {
        if (room.answersThisRound.size >= room.players.size && room.players.size > 0) {
          if (room.timer) clearInterval(room.timer);
          revealRoundResults(room);
        }
      } else if (room.gameMode === 'GRAND_PRIX' && room.status === 'GP_RACING') {
        broadcastGrandPrixTelemetry(room, `Player left the race.`);
        if (room.players.size > 0 && Array.from(room.players.values()).every(p => p.finished)) {
          finishGrandPrixRace(room);
        }
      } else if (room.gameMode === 'HOT_POTATO') {
        if (room.status === 'HP_TEASER' && room.hotPotato.hotSeatPlayer?.id === socket.id) {
          console.log(`Hot Seat player disconnected during teaser in room ${pin}. Defaulting to PASS.`);
          if (room.timer) clearInterval(room.timer);
          handleHotPotatoAction(room, socket.id, 'PASS');
        } else if (room.status === 'HP_SOLO' && room.hotPotato.hotSeatPlayer?.id === socket.id) {
          console.log(`Hot Seat player disconnected during solo in room ${pin}. Settling round.`);
          if (room.timer) clearInterval(room.timer);
          settleHotPotatoRound(room);
        } else if (room.status === 'HP_DELEGATES') {
          const isDelegate = room.hotPotato.delegates.some(d => d.id === socket.id);
          if (isDelegate) {
            console.log(`Delegate disconnected during delegates round in room ${pin}.`);
            room.hotPotato.delegates = room.hotPotato.delegates.filter(d => d.id !== socket.id);
            if (room.hotPotato.delegates.length === 0 || room.hotPotato.submissions.size >= room.hotPotato.delegates.length) {
              if (room.timer) clearInterval(room.timer);
              settleHotPotatoRound(room);
            }
          }
        }
      }
    }
  });
});

// Explicit JSON 404 for unknown /api/* endpoints
app.use('/api', (req, res) => {
  res.status(404).json({ success: false, error: 'API endpoint not found.' });
});

// Serve client dist in production
const clientDistPath = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => {
  console.log(`🎮 A11y Arcade Server running on port ${PORT}`);
});

function gracefulShutdown(signal) {
  console.log(`Received ${signal}. Flushing storage and closing server...`);
  clearInterval(roomSweeperInterval);
  for (const room of rooms.values()) {
    clearRoomTimers(room);
  }
  gameStorage.flush();
  io.close(() => {
    httpServer.close(() => {
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
