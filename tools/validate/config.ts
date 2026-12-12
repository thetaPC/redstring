import { readFileSync } from 'node:fs';
import { CONFIG_PATH } from './paths.ts';

export interface RedstringConfig {
  display: { dateFormat: string };
  images: { allowedExtensions: string[]; maxLongEdgePx: number; maxBytes: number };
  cues: { defaultHighlightDurationSec: number; connectLabelMaxLength: number };
  player: {
    clockSampleHz: number;
    focusIdleSec: number;
    reviewPrerollSec: number;
    nudgeSmallSec: number;
    nudgeLargeSec: number;
  };
  propose: {
    sceneSnapWindowSec: number;
    contextWindowSec: number;
    showPhrases: string[];
    connectPhrases: string[];
  };
}

export function loadConfig(file = CONFIG_PATH): RedstringConfig {
  return JSON.parse(readFileSync(file, 'utf8')) as RedstringConfig;
}
