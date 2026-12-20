// Short, Scannable "How to Play" Quick Guides for all 9 A11y Arcade Game Modes
// Used by SoloArcadeHub, Live Setup/Lobby, and the Anonymous Group Vote modal.

export const GAME_GUIDES = {
  TARGET_RANGE: {
    key: 'TARGET_RANGE',
    title: 'Target Range',
    icon: '🎯',
    category: 'Arena Remix',
    players: '1 Player solo, or any Live Classic player',
    duration: '3–5 Min',
    summary: 'Classic Kahoot Clash, blaster style: the four answers stand around you as targets. Blast the right one, fast.',
    steps: [
      'The question is read out and its answers rise as numbered, shape-coded targets around you.',
      'Turn, or press T to aim straight at the next answer. The sonar double-pings when you are on target.',
      'Press Space to blast your answer. Number keys 1 to 4 answer directly too. Faster hits earn more points.'
    ],
    proTip: 'In a Live Meeting Classic game, tick "Answer in the arena" on your answer pad to play every question this way.',
    controls: 'Arrows turn • T next answer • Space blast • 1–4 answer • Q reads all answers'
  },
  ARENA_RANGE: {
    key: 'ARENA_RANGE',
    title: 'Arena Training Range',
    icon: '🔫',
    category: 'Solo Warm-Up',
    players: '1 Player',
    duration: '1–3 Min',
    summary: 'A preview of the A11y-blaster-style arena: six barriers stand all around you. Find each one and blast it into a fix.',
    steps: [
      'Click or Tab into the arena so it hears your keys.',
      'Turn with the arrow keys, or press T (Next target) to aim straight at the next barrier. The sonar pans toward it and double-pings when a blast will hit.',
      'Press Space to blast. Q scans and tells you where every barrier is.'
    ],
    proTip: 'Using a screen reader? Turn on Screen reader mode in Arena settings: aim snaps to each target and every move is announced.',
    controls: 'Arrows or A/D turn • T next target • Space blast • Q scan • E repeat • One-hand and two-switch layouts in settings'
  },
  RAID_RUSH: {
    key: 'RAID_RUSH',
    title: 'MMO Raid Rush',
    icon: '⚔️',
    category: 'Co-Op Team',
    players: '1–20+ Players (Pure Co-Op)',
    duration: '3 Min Real-Time',
    summary: 'Zero leaders, zero PvP! Every player fights the shared Accessibility Boss simultaneously using an MMO Raid Class.',
    steps: [
      'Pick your Raid Class anytime: 🛡️ Breaker (2× Shield DMG), 💚 Medic (+25 Squad HP heals), or ⚡ Striker (2× Overdrive & Crit DMG).',
      'Answer individualized questions at your own pace — every correct answer hits the Boss, charges Overdrive, or heals the squad.',
      'Fill the team Overdrive bar to 100% for a 15-second 2× Damage Burst and shatter all 3 Elemental Shields before the Boss enrages!'
    ],
    proTip: 'Coordinate a Medic when Squad HP drops below 50%, and switch to Breaker whenever an Elemental Shield is still standing!',
    controls: 'Keys 1–4 or A–D to strike • Switch Raid Class anytime'
  },
  BOSS_RAID: {
    key: 'BOSS_RAID',
    title: 'Accessibility Boss Raid',
    icon: '🐉',
    category: 'Co-Op Team',
    players: '1–12 Players (Turn-Based Co-Op)',
    duration: '5–8 Min',
    summary: 'Work together across a branching Tech Tree to shatter Boss Shields and unlock the final Capstone Battle.',
    steps: [
      'Pick a mission node on the Tech Tree (CPACC Monolith, WAS Hydration Hydra, or ADS PDF Megolith).',
      'Everyone answers the shared combat challenge simultaneously to deal combined squad damage and break domain shields.',
      'Clear nodes to unlock buffs, then defeat the Final Capstone challenge together before Squad Integrity hits zero!'
    ],
    proTip: 'Shields reduce Boss damage taken until broken — prioritize the domain matching an active shield first.',
    controls: 'Click or keyboard Tab + Enter to pick nodes and lock in answers'
  },
  CLASSIC: {
    key: 'CLASSIC',
    title: 'Classic Kahoot Clash',
    icon: '⚡',
    category: 'Head-to-Head',
    players: '2–50 Players',
    duration: '3–6 Min',
    summary: 'Fast-paced timed trivia where accuracy, speed, and streaks build your podium lead — with Giant-Slayer Bounties!',
    steps: [
      'Read the accessibility question and lock in your answer before the countdown expires.',
      'Earn Base + Speed + Streak bonus points every round, then review the WCAG/IAAP rationale together.',
      'Spot 🎯 Certified Bounty players? Outscore them in a round (+75 pts) or on the final podium (+150 pts)!'
    ],
    proTip: 'Enable "Play-Along Auto-Pilot" in Host setup so even the room creator can play with zero manual clicking.',
    controls: 'Keys 1–4 or A–D for instant answer lock-in'
  },
  HOT_POTATO: {
    key: 'HOT_POTATO',
    title: 'Hot Potato Syndicate',
    icon: '🥔',
    category: 'Head-to-Head',
    players: '2–20 Players',
    duration: '4–7 Min',
    summary: 'Step into the Hot Seat! Take the question solo for a Hero Streak or Pass it to 2 drafted Delegates.',
    steps: [
      'The Hot Seat player sees the topic teaser and has 20s to choose TAKE IT (solo) or PASS IT (draft 2 Delegates).',
      'Take It & nail 2+ in a row for a +50 Hot Seat Hero Streak bonus! Pass It and split points if Delegates succeed.',
      'If Passed Delegates BOTH miss, every Spectator splits the Social Dividend jackpot — and non-certified Delegates claim a +75 Bounty if they solve a Champion’s passed ticket!'
    ],
    proTip: 'Pass tricky topics you are unsure about — even if 1 of 2 Delegates gets it right, you still earn +50 safety points.',
    controls: 'Take / Pass buttons + Keys 1–4 for answers'
  },
  GRAND_PRIX: {
    key: 'GRAND_PRIX',
    title: 'Grand Prix Sprint',
    icon: '🏎️',
    category: 'Head-to-Head',
    players: '1–20 Players',
    duration: '3–5 Min',
    summary: 'Shift through Gears 1–3 on your own track! Higher gears cover more distance, plus Hairpin Sprints & Slipstream boosts.',
    steps: [
      'Select Gear 1 (Safe +10m), Gear 2 (Cruising +20m), or Gear 3 (Turbo +35m) before each question.',
      'Correct answers launch you down the track; wrong answers send you to a Pit Stop penalty scaled by your gear.',
      'Nail Hairpin Sprint double-boosts and ride the Slipstream when trailing to cross the Finish Line first!'
    ],
    proTip: 'Use Keys 1, 2, 3 to shift gears instantaneously without touching the mouse.',
    controls: 'Keys 1–3 for Gears • A–D for Answers'
  },
  HIGH_ROLLER: {
    key: 'HIGH_ROLLER',
    title: 'High-Roller Gauntlet',
    icon: '🎰',
    category: 'Head-to-Head',
    players: '1–20 Players',
    duration: '4–6 Min',
    summary: 'Wager your arcade chips based on the topic teaser before seeing the question, with Trap Card Underdogs & Final 2× Stakes.',
    steps: [
      'Inspect the topic & difficulty teaser and wager your chips (10 up to All-In) before the clock runs out.',
      'Answer correctly to win your wager — or hit a 1.5× Underdog Multiplier if 50%+ of the room fell for a distractor!',
      'The Final Round triggers 2× Double Stakes (up to 2.5× with Underdog!), and broke players automatically receive a 250-chip bailout.'
    ],
    proTip: 'Bet conservatively on unfamiliar standards and go heavy on your strongest domain — especially on the Final 2× Double Stakes round!',
    controls: 'Wager slider / quick chips + Keys 1–4'
  },
  FLAW_FINDER: {
    key: 'FLAW_FINDER',
    title: 'Flaw Finder Sniping',
    icon: '🎯',
    category: 'Head-to-Head',
    players: '1–20 Players',
    duration: '4–6 Min',
    summary: 'Audit realistic company memos, policies, and code snippets to snipe the exact sentence violating accessibility standards.',
    steps: [
      'Read the 5-sentence memo or product spec carefully — only ONE sentence hides an accessibility violation.',
      'Click or select the flawed sentence to lock in your snipe before time expires.',
      'Inspect the room Heatmap reveal! If 40% or fewer spot the flaw, Deadshot snipers score a 300-pt bonus.'
    ],
    proTip: 'Watch for subtle traps like "we will add alt text in Phase 2" or "color alone indicates status" hidden inside friendly corporate wording.',
    controls: 'Click or keyboard Tab + Enter on any sentence'
  },
  SABOTEUR: {
    key: 'SABOTEUR',
    title: 'Compliance Saboteur',
    icon: '🕵️',
    category: 'Social Deduction',
    players: '2–12 Players (3+ Recommended)',
    duration: '3–5 Min',
    summary: 'Engineers answer questions to patch 4 Accessibility Subsystems to 100% — while 1 secret Saboteur tries to stall the launch!',
    steps: [
      'Answer individualized questions to earn Action Points (AP), then spend AP to patch Authentication, Nav, Forms, or Contrast.',
      'Watch the terminal logs! The secret Saboteur can spend AP to inject regressions or freeze a teammate.',
      'Call an Emergency Standup to debate and vote out the suspected Saboteur before the launch timer hits zero.',
      'Inside Job: tick the Inside Job box to play the server room in first person. Blast racks to patch them, consoles to audit players, and the alarm twice for a standup. A siren sounds from any rack that gets glitched.'
    ],
    proTip: 'Compare who is earning AP vs. whose subsystem progress suddenly drops to spot the Saboteur cleanly!',
    controls: 'Continuous Q&A + Subsystem Patch buttons + Standup Vote'
  },
  TANGLE_TOWN: {
    key: 'TANGLE_TOWN',
    title: 'Tangle Town',
    icon: '🧶',
    category: 'Social Deduction',
    players: '4–12 Players',
    duration: '6–8 Min',
    summary: 'A crew walks a top-down town fixing inaccessible places. One secret Tangler ruins fixes right beside them, and the crew member who owns that skill is tied up for the rest of the game.',
    steps: [
      'Walk with the arrow keys, or pick a place in the Go-to list. Guided mode (on with screen reader mode) always offers one next step: press Enter to walk there.',
      'At a site, press E to answer questions. First audit it, then fix it step by step. Your specialty sites clear twice as fast.',
      'The Tangler holds T for 4 seconds next to an audited site. Anyone nearby hears a grinding sound from that direction, and anyone in sight sees who did it.',
      'Report a tangle (R) or ring the town hall bell (B) to call a meeting. Chat reaches everyone in a meeting, but only nearby players while you walk. Then vote someone out, or skip.'
    ],
    proTip: 'Use the one-tap phrases like "I saw ___ at ___" in chat, and check the footprints in the evidence at each meeting.',
    controls: 'Arrows/WASD walk · Enter next step · E work · R report · B bell · Z where am I · Q who is near · T tangle'
  },
  STREET_SPRINT: {
    key: 'STREET_SPRINT',
    title: 'Street Sprint',
    icon: '🏁',
    category: 'Real-Time Race',
    players: '2–12 Players',
    duration: '3–5 Min',
    summary: 'Race a downtown loop in an in-car or top-down view. At every curve the whole field gets the same question, and the fastest right answer takes the inside line and the lead.',
    steps: [
      'Your car drives itself. Change lanes with the left and right arrows to miss potholes, cones and parked vans. Obstacles beep from the lane they are in, faster as they get close. Turn on steering assist to dodge automatically.',
      'Tuck in behind another car in the same lane to draft and go faster. Press the up arrow or space to burn nitro.',
      'At each question curve the race pauses and everyone gets the same question. The fastest right answer takes the inside line and the lead, other right answers gain ground and earn nitro, and wrong answers run wide.',
      'Press C to switch between the in-car and top-down views at any time. The questions set in the lobby are the number of question curves.'
    ],
    proTip: 'Speed matters only if you are right: a wrong answer sends you wide, so read the whole question before you lock in.',
    controls: 'Left/Right lanes · Up or Space nitro · 1–4 answer · C view · Z where am I · Q who is near · X road ahead'
  },
  BOSS_ARENA: {
    key: 'BOSS_ARENA',
    title: 'Boss Arena',
    icon: '🐲',
    category: 'Co-op Battle',
    players: '1–12 Players',
    duration: '3–5 Min',
    summary: 'A top-down co-op boss battle. Move around the boss, grab question orbs, and fire your role ability with every right answer.',
    steps: [
      'Pick a role: Shield Breaker cracks the shield pylons, Combo Striker hits the boss up close, Medic heals and revives, and Guardian wards allies against the next hit.',
      'Walk with the arrow keys, or press O to walk to the nearest question orb. Step onto an orb to get a question. A right answer fires your ability if you are in range, or stores a charge you fire with F.',
      'The boss marks every attack on the floor before it lands. You hear where it is coming from and which way is safe. Press G to get to safety, or turn on auto-dodge.',
      'Break all the shield pylons so the core takes full damage, and beat the boss before it enrages.'
    ],
    proTip: 'Stand where your role matters: Breakers by a pylon, Strikers next to the boss, Medics and Guardians beside the squad.',
    controls: 'Arrows/WASD move · O orb · G safety · F fire · 1–4 answer · Z where am I · Q squad · B boss'
  },
  BOUNDARY_BRAWL: {
    key: 'BOUNDARY_BRAWL',
    title: 'Boundary Line Brawl',
    icon: '⚖️',
    category: 'Head-to-Head',
    players: '2–20 Players',
    duration: '5–7 Min',
    summary: 'Scramble to place accessibility dilemmas onto a 2×2 priority/standard matrix, then Challenge placements in live courtroom debates!',
    steps: [
      'Phase 1 (Scramble): Grab unassigned scenario cards and place them into the matching quadrant for +50 pts.',
      'Phase 2 (The Brawl): Slap a Challenge on any opponent’s unverified card to trigger a 20s debate.',
      'Neutral players vote 👍 Defend or 👎 Overthrow (or in 2-player duels, the IAAP Arbiter judges directly!). Overthrowing a Certified Champion awards a +150 Giant-Slayer Bounty!'
    ],
    proTip: 'Even if you disagree with a teammate’s placement during Scramble, wait until Challenge phase to overthrow it for triple points!',
    controls: 'Select card + quadrant buttons + 👍/👎 debate vote'
  }
};

export const GAME_GUIDE_ORDER = [
  'RAID_RUSH',
  'BOSS_RAID',
  'CLASSIC',
  'HOT_POTATO',
  'GRAND_PRIX',
  'HIGH_ROLLER',
  'FLAW_FINDER',
  'SABOTEUR',
  'TANGLE_TOWN',
  'STREET_SPRINT',
  'BOSS_ARENA',
  'BOUNDARY_BRAWL'
];

export function getGameGuide(modeKey) {
  const key = String(modeKey || 'CLASSIC').toUpperCase();
  return GAME_GUIDES[key] || GAME_GUIDES.CLASSIC;
}
