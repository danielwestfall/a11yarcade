// Central registry for custom retro-arcade game banners & Accessibility Boss portraits

export const GAME_ARTWORK = {
  TARGET_RANGE: {
    src: '/blaster/assets/skyline.jpg',
    alt: 'Sunset city skyline where answer targets rise in the Target Range arena'
  },
  ARENA_RANGE: {
    src: '/blaster/assets/skyline.jpg',
    alt: 'Sunset city skyline from the A11y-blaster arena'
  },
  CLASSIC: {
    src: '/games/game-classic.webp',
    alt: 'Retro arcade trivia battle stage with four glowing geometric buzzers'
  },
  HOT_POTATO: {
    src: '/games/game-hot-potato.webp',
    alt: 'Three office robots frantically tossing a sizzling glowing hot-potato ticket around a neon conference table'
  },
  GRAND_PRIX: {
    src: '/games/game-grand-prix.webp',
    alt: 'Three neon cyberpunk race cars drifting around a glowing speedway hairpin turn'
  },
  HIGH_ROLLER: {
    src: '/games/game-high-roller.webp',
    alt: 'Robotic dealer at a neon purple-and-gold holographic poker chip wagering table'
  },
  FLAW_FINDER: {
    src: '/games/game-flaw-finder.webp',
    alt: 'Glowing cyan magnifying glass and targeting reticle scanning a floating policy blueprint for anomalies'
  },
  SABOTEUR: {
    src: '/games/game-saboteur.webp',
    alt: 'Sneaky hooded robot imposter unplugging glowing cables in a cyberpunk server room'
  },
  BOUNDARY_BRAWL: {
    src: '/games/game-boundary-brawl.webp',
    alt: 'Four arcade robots launching glowing cards onto a neon 2x2 holographic quadrant grid'
  },
  BOSS_RAID: {
    src: '/games/game-boss-raid.webp',
    alt: 'Heroic robot squad firing energy beams from a tech-tree constellation at a shielded skyscraper boss'
  },
  RAID_RUSH: {
    src: '/games/game-raid-rush.webp',
    alt: 'Shield Breaker, A11y Medic, and Combo Striker robots charging together against a giant cyber-boss'
  }
};

export const BOSS_ARTWORK = {
  'boss-monolith-01': {
    src: '/games/boss-monolith-01.webp',
    alt: 'The GigaCorp Compliance Monolith — a towering cyberpunk office building golem wearing a neon necktie'
  },
  'boss-hydra-was-02': {
    src: '/games/boss-hydra-was-02.webp',
    alt: 'The Legacy SPA Hydration Hydra — a three-headed mechanical hydra made of glowing fiber-optic cables and browser windows'
  },
  'boss-megolith-ads-03': {
    src: '/games/boss-megolith-ads-03.webp',
    alt: 'The Un-Tagged PDF Megolith — an armored stone-and-paper golem firing crimson laser scanner beams'
  }
};

export function getGameArtwork(mode) {
  return GAME_ARTWORK[String(mode || '').toUpperCase()] || GAME_ARTWORK.CLASSIC;
}

export function getBossArtwork(bossId) {
  return BOSS_ARTWORK[bossId] || BOSS_ARTWORK['boss-monolith-01'];
}
