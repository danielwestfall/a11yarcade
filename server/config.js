// Runtime configuration and game-wide constants



const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

if (process.env.NODE_ENV === 'production' && allowedOrigins.length === 0) {
  console.warn('⚠️  ALLOWED_ORIGINS is not set: CORS and Socket.IO accept ANY origin. Set it to your deployed URL.');
}

export const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser requests (tests/health checks) and any origin when ALLOWED_ORIGINS is not configured
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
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
  'BOSS_RAID'
]);

export const MAX_ROOMS = 250;

export const ROOM_IDLE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export const HOST_RECONNECT_GRACE_MS = 30 * 1000;

export const AI_CADET_PROFILES = [
  { id: 'bot-cadet-1', nickname: 'Ada Bot (AI)', avatar: '🤖', accuracy: 0.78 },
  { id: 'bot-cadet-2', nickname: 'ARIA Bot (AI)', avatar: '⚡', accuracy: 0.60 }
];
