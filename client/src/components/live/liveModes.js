// Lazy-loaded live game-mode cabinets (one chunk each) and the single gameMode -> component map
import { lazy } from 'react';

export const MODE_LOADERS = {
  HOT_POTATO: () => import('../HotPotatoMode'),
  GRAND_PRIX: () => import('../GrandPrixMode'),
  HIGH_ROLLER: () => import('../HighRollerMode'),
  FLAW_FINDER: () => import('../FlawFinderMode'),
  SABOTEUR: () => import('../SaboteurMode'),
  BOUNDARY_BRAWL: () => import('../BoundaryBrawlMode'),
  BOSS_RAID: () => import('../BossRaidMode'),
  RAID_RUSH: () => import('../RaidRushMode'),
  TANGLE_TOWN: () => import('../TangleTownMode'),
  STREET_SPRINT: () => import('../StreetSprintMode'),
  BOSS_ARENA: () => import('../BossArenaMode')
};

const HotPotatoMode = lazy(MODE_LOADERS.HOT_POTATO);
const GrandPrixMode = lazy(MODE_LOADERS.GRAND_PRIX);
const HighRollerMode = lazy(MODE_LOADERS.HIGH_ROLLER);
const FlawFinderMode = lazy(MODE_LOADERS.FLAW_FINDER);
const SaboteurMode = lazy(MODE_LOADERS.SABOTEUR);
const BoundaryBrawlMode = lazy(MODE_LOADERS.BOUNDARY_BRAWL);
const BossRaidMode = lazy(MODE_LOADERS.BOSS_RAID);
const RaidRushMode = lazy(MODE_LOADERS.RAID_RUSH);
const TangleTownMode = lazy(MODE_LOADERS.TANGLE_TOWN);
const StreetSprintMode = lazy(MODE_LOADERS.STREET_SPRINT);
const BossArenaMode = lazy(MODE_LOADERS.BOSS_ARENA);

export const MODE_COMPONENTS = {
  HOT_POTATO: HotPotatoMode,
  GRAND_PRIX: GrandPrixMode,
  HIGH_ROLLER: HighRollerMode,
  FLAW_FINDER: FlawFinderMode,
  SABOTEUR: SaboteurMode,
  BOUNDARY_BRAWL: BoundaryBrawlMode,
  BOSS_RAID: BossRaidMode,
  RAID_RUSH: RaidRushMode,
  TANGLE_TOWN: TangleTownMode,
  STREET_SPRINT: StreetSprintMode,
  BOSS_ARENA: BossArenaMode
};
