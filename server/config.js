// Runtime configuration and game-wide constants



const DEFAULT_LOCAL_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:3001',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3001'
];

function normalizeOrigin(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

const renderExternalOrigin = normalizeOrigin(process.env.RENDER_EXTERNAL_URL);
const allowAllExplicit = configuredOrigins.includes('*');
const allowedOrigins = Array.from(new Set([
  ...(configuredOrigins.length > 0 ? configuredOrigins : DEFAULT_LOCAL_ORIGINS),
  ...(renderExternalOrigin ? [renderExternalOrigin] : [])
]));

if (process.env.NODE_ENV === 'production' && configuredOrigins.length === 0 && !renderExternalOrigin) {
  console.warn('⚠️  ALLOWED_ORIGINS is not set: restricting cross-origin CORS to localhost defaults (same-origin requests remain allowed). Set ALLOWED_ORIGINS if serving a separate frontend origin.');
}

export function isSameOriginRequest(origin, req) {
  if (!origin || !req?.headers?.host) return false;
  try {
    const originUrl = new URL(origin);
    const hostHeader = String(req.headers.host).trim().toLowerCase();
    if (originUrl.host.toLowerCase() !== hostHeader) return false;
    const forwardedProto = req.headers['x-forwarded-proto'];
    const reqProto = forwardedProto
      ? String(forwardedProto).split(',')[0].trim().toLowerCase()
      : (req.socket?.encrypted ? 'https' : 'http');
    return originUrl.protocol === `${reqProto}:`;
  } catch {
    return false;
  }
}

export function isOriginAllowed(origin, req) {
  if (!origin) return true;
  const normalized = normalizeOrigin(origin);
  if (allowAllExplicit || allowedOrigins.includes(normalized)) return true;
  if (req && isSameOriginRequest(normalized, req)) return true;
  return false;
}

export const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser requests (health checks / local tests) and explicit/Render allowed origins
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Origin not allowed by CORS'));
  },
  methods: ['GET', 'POST']
};

export function corsOptionsDelegate(req, callback) {
  const origin = req.headers.origin;
  if (isOriginAllowed(origin, req)) {
    return callback(null, { origin: true, methods: ['GET', 'POST'] });
  }
  return callback(new Error('Origin not allowed by CORS'));
}

export const VALID_GAME_MODES = new Set([
  'CLASSIC',
  'HOT_POTATO',
  'GRAND_PRIX',
  'HIGH_ROLLER',
  'FLAW_FINDER',
  'SABOTEUR',
  'BOUNDARY_BRAWL',
  'BOSS_RAID',
  'RAID_RUSH',
  'TANGLE_TOWN',
  'STREET_SPRINT',
  'BOSS_ARENA'
]);

export const MAX_ROOMS = 250;

export const ROOM_IDLE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export const HOST_RECONNECT_GRACE_MS = 30 * 1000;

export const AI_CADET_PROFILES = [
  { id: 'bot-cadet-1', nickname: 'Ada Bot (AI)', avatar: '🤖', accuracy: 0.78 },
  { id: 'bot-cadet-2', nickname: 'ARIA Bot (AI)', avatar: '⚡', accuracy: 0.60 }
];
