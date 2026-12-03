import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = process.env.A11Y_DATA_DIR
  ? path.resolve(process.env.A11Y_DATA_DIR)
  : path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'game_history.json');

const RESERVED_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'tostring',
  'valueof',
  'hasownproperty'
]);

function isSafeKey(key) {
  return typeof key === 'string' && key.length > 0 && !RESERVED_KEYS.has(key.toLowerCase());
}

function toSafeDict(obj) {
  const dict = Object.create(null);
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (isSafeKey(k)) {
        dict[k] = v;
      }
    }
  }
  return dict;
}

function sanitizeAvatar(avatar, fallback = '🐱') {
  if (typeof avatar !== 'string') return fallback;
  const trimmed = avatar.trim();
  if (!trimmed || trimmed.length > 16) return fallback;
  return trimmed;
}

function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPinHash(storedPin, candidatePin) {
  if (typeof storedPin !== 'string' || typeof candidatePin !== 'string') return false;
  if (storedPin.startsWith('scrypt$')) {
    const parts = storedPin.split('$');
    if (parts.length !== 3) return false;
    const [, salt, hashHex] = parts;
    try {
      const derived = crypto.scryptSync(candidatePin, salt, 32);
      const expected = Buffer.from(hashHex, 'hex');
      return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }
  // Legacy plaintext 4-digit PIN comparison (upgraded to scrypt on match)
  const a = Buffer.from(storedPin, 'utf8');
  const b = Buffer.from(candidatePin, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function normalizeLeaderboardDict(rawDict) {
  const normalized = Object.create(null);
  if (!rawDict || typeof rawDict !== 'object') return normalized;
  for (const [rawKey, rec] of Object.entries(rawDict)) {
    if (!rec || typeof rec !== 'object') continue;
    const displayNick = String(rec.nickname || rawKey || '').trim().slice(0, 18);
    const key = displayNick.toLowerCase();
    if (!isSafeKey(key)) continue;
    if (!normalized[key]) {
      normalized[key] = {
        nickname: displayNick,
        avatar: sanitizeAvatar(rec.avatar),
        totalScore: Number(rec.totalScore) || 0,
        gamesPlayed: Number(rec.gamesPlayed) || 0,
        wins: Number(rec.wins) || 0,
        bestScore: Number(rec.bestScore) || 0
      };
    } else {
      normalized[key].totalScore += Number(rec.totalScore) || 0;
      normalized[key].gamesPlayed += Number(rec.gamesPlayed) || 0;
      normalized[key].wins += Number(rec.wins) || 0;
      normalized[key].bestScore = Math.max(normalized[key].bestScore, Number(rec.bestScore) || 0);
    }
  }
  return normalized;
}

function createEmptyDb() {
  return {
    users: Object.create(null),
    games: [],
    weeklyLeaderboard: Object.create(null),
    allTimeLeaderboard: Object.create(null),
    missedQuestionsLog: []
  };
}

let cachedDb = null;

function loadData() {
  if (cachedDb) return cachedDb;
  try {
    if (!fs.existsSync(DB_FILE)) {
      cachedDb = createEmptyDb();
      saveData(cachedDb);
      return cachedDb;
    }
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const db = createEmptyDb();
    db.users = toSafeDict(parsed.users);
    db.games = Array.isArray(parsed.games) ? parsed.games : [];
    db.missedQuestionsLog = Array.isArray(parsed.missedQuestionsLog) ? parsed.missedQuestionsLog : [];
    db.allTimeLeaderboard = normalizeLeaderboardDict(parsed.allTimeLeaderboard);

    if (parsed.weeklyLeaderboard && typeof parsed.weeklyLeaderboard === 'object') {
      for (const [weekKey, weekMap] of Object.entries(parsed.weeklyLeaderboard)) {
        if (isSafeKey(weekKey)) {
          db.weeklyLeaderboard[weekKey] = normalizeLeaderboardDict(weekMap);
        }
      }
    }

    // Eagerly migrate any legacy plaintext 4-digit PINs on disk to salted scrypt hashes
    let migratedPins = false;
    for (const user of Object.values(db.users)) {
      if (user && typeof user.pin === 'string' && !user.pin.startsWith('scrypt$') && /^\d{4}$/.test(user.pin)) {
        user.pin = hashPin(user.pin);
        migratedPins = true;
      }
    }
    cachedDb = db;
    if (migratedPins) {
      saveDataSync(db);
    }
    return cachedDb;
  } catch (err) {
    console.error('Error loading game history DB:', err);
    cachedDb = createEmptyDb();
    return cachedDb;
  }
}

let pendingWriteTimer = null;
let writeInFlight = false;
let needsAnotherWrite = false;
let latestSerialized = null;

function saveDataSync(data) {
  try {
    const dir = path.dirname(DB_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const serialized = JSON.stringify(data, null, 2);
    const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, serialized, 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.error('Error saving game history DB:', err);
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
    } catch (fallbackErr) {
      console.error('Fallback save failed:', fallbackErr);
    }
  }
}

async function drainAsyncWrites() {
  if (writeInFlight || latestSerialized === null) return;
  writeInFlight = true;
  try {
    do {
      needsAnotherWrite = false;
      const payload = latestSerialized;
      const dir = path.dirname(DB_FILE);
      await fs.promises.mkdir(dir, { recursive: true });
      const tmpFile = `${DB_FILE}.${process.pid}.async.tmp`;
      await fs.promises.writeFile(tmpFile, payload, 'utf8');
      await fs.promises.rename(tmpFile, DB_FILE);
    } while (needsAnotherWrite);
  } catch (err) {
    console.error('Async DB save error:', err);
  } finally {
    writeInFlight = false;
  }
}

function saveData(data) {
  try {
    latestSerialized = JSON.stringify(data, null, 2);
  } catch (err) {
    console.error('Error serializing game history DB:', err);
    return;
  }
  if (writeInFlight) {
    needsAnotherWrite = true;
    return;
  }
  if (pendingWriteTimer) clearTimeout(pendingWriteTimer);
  pendingWriteTimer = setTimeout(() => {
    pendingWriteTimer = null;
    drainAsyncWrites();
  }, 150);
  if (typeof pendingWriteTimer.unref === 'function') {
    pendingWriteTimer.unref();
  }
}

// Get ISO Week string like "2026-W42"
function getWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export const gameStorage = {
  flush() {
    if (pendingWriteTimer) {
      clearTimeout(pendingWriteTimer);
      pendingWriteTimer = null;
    }
    if (cachedDb) saveDataSync(cachedDb);
  },

  isSafeNickname(nickname) {
    const clean = String(nickname || '').trim().slice(0, 18);
    return clean.length > 0 && isSafeKey(clean.toLowerCase());
  },

  // Record a completed game
  recordGame({ roomPin, gameMode, players, questionsCount }) {
    const db = loadData();
    const timestamp = new Date().toISOString();
    const weekKey = getWeekKey(new Date());

    const safePlayers = (Array.isArray(players) ? players : []).filter(
      (p) => p && this.isSafeNickname(p.nickname)
    );

    const gameEntry = {
      id: `${Date.now()}-${roomPin}`,
      timestamp,
      weekKey,
      gameMode,
      questionsCount,
      players: safePlayers.map((p) => ({
        nickname: String(p.nickname).trim().slice(0, 18),
        avatar: sanitizeAvatar(p.avatar),
        score: Number(p.score) || 0,
        distance: Number(p.distance) || 0,
        rank: Number(p.rank) || 1
      }))
    };

    db.games.push(gameEntry);
    if (db.games.length > 500) {
      db.games = db.games.slice(-500);
    }

    if (!Object.hasOwn(db.weeklyLeaderboard, weekKey)) {
      db.weeklyLeaderboard[weekKey] = Object.create(null);
    }
    const weekDict = db.weeklyLeaderboard[weekKey];

    safePlayers.forEach((p) => {
      const nick = String(p.nickname).trim().slice(0, 18);
      const key = nick.toLowerCase();
      if (!isSafeKey(key)) return;
      const score = Number(p.score) || Number(p.distance) || 0;
      const avatar = sanitizeAvatar(p.avatar);

      // Weekly
      if (!Object.hasOwn(weekDict, key)) {
        weekDict[key] = {
          nickname: nick,
          avatar,
          totalScore: 0,
          gamesPlayed: 0,
          wins: 0,
          bestScore: 0
        };
      }
      const wRecord = weekDict[key];
      wRecord.nickname = nick;
      wRecord.avatar = avatar;
      wRecord.totalScore += score;
      wRecord.gamesPlayed += 1;
      wRecord.bestScore = Math.max(wRecord.bestScore, score);
      if (p.rank === 1) wRecord.wins += 1;

      // All-time
      if (!Object.hasOwn(db.allTimeLeaderboard, key)) {
        db.allTimeLeaderboard[key] = {
          nickname: nick,
          avatar,
          totalScore: 0,
          gamesPlayed: 0,
          wins: 0,
          bestScore: 0
        };
      }
      const aRecord = db.allTimeLeaderboard[key];
      aRecord.nickname = nick;
      aRecord.avatar = avatar;
      aRecord.totalScore += score;
      aRecord.gamesPlayed += 1;
      aRecord.bestScore = Math.max(aRecord.bestScore, score);
      if (p.rank === 1) aRecord.wins += 1;
    });

    saveData(db);
    return gameEntry;
  },

  // Record a missed question for study review
  recordMissedQuestion({
    nickname,
    questionId,
    questionText,
    topic,
    domain,
    domainName,
    selectedChoiceId,
    correctChoiceId,
    explanation,
    funNote,
    cpaccRef
  }) {
    const db = loadData();
    const entry = {
      timestamp: new Date().toISOString(),
      nickname: String(nickname || 'Anonymous').trim().slice(0, 18),
      questionId,
      questionText,
      topic,
      domain,
      domainName,
      selectedChoiceId: typeof selectedChoiceId === 'string' ? selectedChoiceId.slice(0, 8) : null,
      correctChoiceId: typeof correctChoiceId === 'string' ? correctChoiceId.slice(0, 8) : null,
      explanation,
      funNote,
      cpaccRef
    };

    db.missedQuestionsLog.push(entry);
    if (db.missedQuestionsLog.length > 1000) {
      db.missedQuestionsLog = db.missedQuestionsLog.slice(-1000);
    }
    saveData(db);
  },

  // Retrieve Weekly Leaderboard
  getWeeklyLeaderboard(weekKey = getWeekKey()) {
    const db = loadData();
    const records = Object.hasOwn(db.weeklyLeaderboard, weekKey) ? db.weeklyLeaderboard[weekKey] : {};
    return Object.values(records)
      .sort((a, b) => b.totalScore - a.totalScore)
      .map((r, idx) => ({ ...r, rank: idx + 1 }));
  },

  // Retrieve All-Time Leaderboard
  getAllTimeLeaderboard() {
    const db = loadData();
    return Object.values(db.allTimeLeaderboard || {})
      .sort((a, b) => b.totalScore - a.totalScore)
      .map((r, idx) => ({ ...r, rank: idx + 1 }));
  },

  // Retrieve missed questions for a specific player (or all)
  getMissedQuestions(nickname) {
    const db = loadData();
    if (!nickname || nickname === 'all') {
      return db.missedQuestionsLog.slice(-50);
    }
    const clean = String(nickname).trim().toLowerCase();
    return db.missedQuestionsLog
      .filter((m) => String(m.nickname || '').toLowerCase() === clean)
      .slice(-50);
  },

  // Register or verify player by Nickname + 4-digit Passcode (scrypt-hashed)
  registerOrVerifyUser({ nickname, pin, avatar }) {
    const db = loadData();
    const cleanNick = String(nickname || '').trim().slice(0, 18);
    if (!cleanNick || !isSafeKey(cleanNick.toLowerCase())) {
      return { success: false, error: 'Please choose a valid nickname.' };
    }

    const cleanPin = String(pin || '').trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      return { success: false, error: 'Please enter a 4-digit numeric passcode (e.g. 1234).' };
    }

    const key = cleanNick.toLowerCase();
    const existing = Object.hasOwn(db.users, key) ? db.users[key] : null;
    const safeAvatar = sanitizeAvatar(avatar);

    if (!existing) {
      const newUser = {
        nickname: cleanNick,
        avatar: safeAvatar,
        pin: hashPin(cleanPin),
        createdAt: new Date().toISOString(),
        lastActive: new Date().toISOString()
      };
      db.users[key] = newUser;
      saveData(db);
      return { success: true, isNew: true, user: { nickname: cleanNick, avatar: newUser.avatar } };
    }

    if (!verifyPinHash(existing.pin, cleanPin)) {
      return {
        success: false,
        error: `Nickname "${existing.nickname}" is already registered. Enter the matching 4-digit PIN, or pick another nickname.`
      };
    }

    // Transparently upgrade legacy plaintext PIN to scrypt hash
    if (!String(existing.pin).startsWith('scrypt$')) {
      existing.pin = hashPin(cleanPin);
    }
    existing.lastActive = new Date().toISOString();
    if (avatar) existing.avatar = safeAvatar;
    saveData(db);

    return { success: true, isNew: false, user: { nickname: existing.nickname, avatar: existing.avatar } };
  },

  // Check if a nickname is already registered in the DB
  isUserRegistered(nickname) {
    const db = loadData();
    const clean = String(nickname || '').trim().toLowerCase();
    if (!isSafeKey(clean)) return false;
    return Object.hasOwn(db.users, clean);
  },

  // Retrieve user summary stats
  getUserProfile(nickname, pin) {
    const db = loadData();
    const cleanNick = String(nickname || '').trim();
    const key = cleanNick.toLowerCase();
    if (!isSafeKey(key)) return null;
    const user = Object.hasOwn(db.users, key) ? db.users[key] : null;
    const cleanPin = String(pin || '').trim();
    if (!user || !verifyPinHash(user.pin, cleanPin)) {
      return null;
    }

    const weekKey = getWeekKey();
    const weekDict = Object.hasOwn(db.weeklyLeaderboard, weekKey) ? db.weeklyLeaderboard[weekKey] : null;
    const weekly = (weekDict && Object.hasOwn(weekDict, key) ? weekDict[key] : null);
    const allTime = Object.hasOwn(db.allTimeLeaderboard, key) ? db.allTimeLeaderboard[key] : null;
    const missed = db.missedQuestionsLog.filter((m) => String(m.nickname || '').toLowerCase() === key);

    return {
      nickname: user.nickname,
      avatar: user.avatar,
      weekly,
      allTime,
      missedCount: missed.length
    };
  }
};
