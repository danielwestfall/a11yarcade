// Comprehensive IAAP Bodies of Knowledge Learning Modules Registry
// Modularized by certification track under ./academy/

import { ACADEMY_TRACKS } from './academy/tracks.js';
import { CPACC_MODULES } from './academy/cpaccModules.js';
import { WAS_MODULES } from './academy/wasModules.js';
import { ADS_MODULES } from './academy/adsModules.js';

export { ACADEMY_TRACKS };

export const LEARNING_MODULES = [
  ...CPACC_MODULES,
  ...WAS_MODULES,
  ...ADS_MODULES
];


