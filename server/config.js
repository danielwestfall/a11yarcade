// Runtime configuration and game-wide constants



const DEFAULT_LOCAL_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:3001',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3001'
];

const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const allowAllExplicit = configuredOrigins.includes('*');
const allowedOrigins = configuredOrigins.length > 0 ? configuredOrigins : DEFAULT_LOCAL_ORIGINS;

if (process.env.NODE_ENV === 'production' && configuredOrigins.length === 0) {
  console.warn('⚠️  ALLOWED_ORIGINS is not set: restricting CORS to localhost defaults. Set ALLOWED_ORIGINS to your deployed URL.');
}

export const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser requests (health checks / local tests) and explicit allowed origins only
    if (!origin || allowAllExplicit || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Origin not allowed by CORS'));
  },
  methods: ['GET', 'POST']
};

export const VALID_GAME_MODES = new Set([
  'CLASSIC',
  'HOT_POTATO',
  'GRAND_PRIX',
  'HIGH_ROLLER',
  'FLAW_FINDER',
  'SABOTEUR',
  'BOUNDARY_BRAWL',
  'BOSS_RAID',
  'RAID_RUSH'
]);

export const MAX_ROOMS = 250;

export const ROOM_IDLE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export const HOST_RECONNECT_GRACE_MS = 30 * 1000;

export const AI_CADET_PROFILES = [
  { id: 'bot-cadet-1', nickname: 'Ada Bot (AI)', avatar: '🤖', accuracy: 0.78 },
  { id: 'bot-cadet-2', nickname: 'ARIA Bot (AI)', avatar: '⚡', accuracy: 0.60 }
];
