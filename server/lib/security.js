// Anti-cheat and authentication guards



// Anti-cheat helpers
export function isValidChoiceId(q, choiceId) {
  return typeof choiceId === 'string' && Array.isArray(q?.choices) && q.choices.some((c) => c.id === choiceId);
}

const ANSWER_KEY_FIELDS = new Set(['isCorrect', 'correctAnswer', 'answer', 'isFlaw', 'explanation', 'rationale', 'quadrant', 'quadrantName', 'xPlacement', 'yPlacement', 'cpaccRef', 'funNote']);

export function stripAnswerKeys(value) {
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

export function safeAck(callback, payload) {
  if (typeof callback === 'function') {
    try {
      callback(payload);
    } catch (e) {
      console.error('Socket ack error:', e.message);
    }
  }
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

// Unified client IP extraction across Express & Socket.IO.
// Only honors X-Forwarded-For when TRUST_PROXY_HOPS > 0 (blocks header spoofing in direct/local deployments).
export function getClientIp(reqOrSocket) {
  const hops = Math.max(0, parseInt(process.env.TRUST_PROXY_HOPS || '0', 10) || 0);
  const headers = reqOrSocket?.headers || reqOrSocket?.handshake?.headers || {};
  let raw = '';
  if (hops > 0 && typeof headers['x-forwarded-for'] === 'string') {
    const parts = headers['x-forwarded-for'].split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) {
      raw = parts[Math.max(0, parts.length - hops)] || parts[0];
    }
  }
  if (!raw) {
    raw = reqOrSocket?.socket?.remoteAddress || reqOrSocket?.handshake?.address || reqOrSocket?.ip || 'unknown';
  }
  const clean = String(raw).trim();
  if (clean === '::1') return '127.0.0.1';
  if (clean.startsWith('::ffff:')) return clean.slice(7);
  return clean || 'unknown';
}

// One PIN-guess budget per nickname shared by /api/user/auth, /api/user/profile, create-room, and join-room
export function checkPinGuessBudget(nickname) {
  const safeNick = typeof nickname === 'string' ? nickname.trim().toLowerCase() : '';
  return checkAuthRateLimit(`pin:${safeNick}`, 10, 15 * 60 * 1000);
}

export function checkAuthRateLimit(key, maxAttempts = 20, windowMs = 5 * 60 * 1000) {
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
