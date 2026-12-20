// Mode registry: one engine per game mode (start / nextStage / onPlayerLeft / onPlayerRejoined)
// plus the socket handler registrars, so the lobby never branches on gameMode.
import { classicEngine, registerClassicHandlers } from './classic.js';
import { hotPotatoEngine, registerHotPotatoHandlers } from './hotPotato.js';
import { grandPrixEngine, registerGrandPrixHandlers } from './grandPrix.js';
import { highRollerEngine, registerHighRollerHandlers } from './highRoller.js';
import { flawFinderEngine, registerFlawFinderHandlers } from './flawFinder.js';
import { saboteurEngine, registerSaboteurHandlers } from './saboteur.js';
import { boundaryBrawlEngine, registerBoundaryBrawlHandlers } from './boundaryBrawl.js';
import { bossRaidEngine, registerBossRaidHandlers } from './bossRaid.js';
import { raidRushEngine, registerRaidRushHandlers } from './raidRush.js';
import { registerBlasterHandlers } from './blaster.js';
import { registerTangleTownHandlers, tangleTownEngine } from './tangleTown.js';
import { registerStreetSprintHandlers, streetSprintEngine } from './streetSprint.js';
import { bossArenaEngine, registerBossArenaHandlers } from './bossArena.js';

const MODE_ENGINES = {
  CLASSIC: classicEngine,
  HOT_POTATO: hotPotatoEngine,
  GRAND_PRIX: grandPrixEngine,
  HIGH_ROLLER: highRollerEngine,
  FLAW_FINDER: flawFinderEngine,
  SABOTEUR: saboteurEngine,
  BOUNDARY_BRAWL: boundaryBrawlEngine,
  BOSS_RAID: bossRaidEngine,
  RAID_RUSH: raidRushEngine,
  TANGLE_TOWN: tangleTownEngine,
  STREET_SPRINT: streetSprintEngine,
  BOSS_ARENA: bossArenaEngine
};

export const MODE_HANDLER_REGISTRARS = [
  registerClassicHandlers,
  registerHotPotatoHandlers,
  registerGrandPrixHandlers,
  registerHighRollerHandlers,
  registerFlawFinderHandlers,
  registerSaboteurHandlers,
  registerBoundaryBrawlHandlers,
  registerBossRaidHandlers,
  registerRaidRushHandlers,
  registerBlasterHandlers,
  registerTangleTownHandlers,
  registerStreetSprintHandlers,
  registerBossArenaHandlers
];

export function engineFor(room) {
  return MODE_ENGINES[room?.gameMode] || classicEngine;
}
