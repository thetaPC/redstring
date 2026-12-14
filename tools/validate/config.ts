/**
 * Types and loader for redstring.config.json, the one file that holds every hard-coded
 * limit. When you add a setting there, add it to {@link RedstringConfig} too, with a doc
 * comment that says what it does and its unit.
 */
import { readFileSync } from 'node:fs';
import { CONFIG_PATH } from './paths.ts';

/** The contents of `redstring.config.json`: every hard-coded limit in the project. */
export interface RedstringConfig {
  /** Rules for pull request titles, checked by tools/ci/check-pr-title.ts. */
  prTitle: {
    /** Allowed Conventional Commits types, e.g. `feat`, `fix`, `docs`. */
    types: string[];
    /** Maximum title length in characters, so the squash commit's subject stays readable. */
    maxLength: number;
  };
  /** How values are shown in the app. */
  display: {
    /** Date format for display, using the tokens `YYYY`, `MM` and `DD`. Data always stores `yyyy-mm-dd`. */
    dateFormat: string;
  };
  /** Limits for evidence images in `episodes/<slug>/img/`. */
  images: {
    /** File extensions an image may have, with the dot, e.g. `.webp`. */
    allowedExtensions: string[];
    /** Maximum length of the image's longer side, in pixels. */
    maxLongEdgePx: number;
    /** Maximum file size, in bytes. */
    maxBytes: number;
  };
  /** Defaults and limits for cues. */
  cues: {
    /** How long a highlight lasts when its cue has no `duration`, in seconds. */
    defaultHighlightDurationSec: number;
    /** Maximum length of a `connect` cue's label, in characters. */
    connectLabelMaxLength: number;
  };
  /** Timing for the player and the editor. */
  player: {
    /** How often the clock reads the YouTube player's current time while playing, in Hz. */
    clockSampleHz: number;
    /**
     * How far a player's reported length, or the main source's recorded length, may differ
     * from the expected length before timing is considered off, in seconds.
     */
    durationToleranceSec: number;
    /** A `focus` cue moves the camera only if the user hasn't moved it for this long, in seconds. */
    focusIdleSec: number;
    /** In review mode, how far before a cue the video jumps to, in seconds. */
    reviewPrerollSec: number;
    /** Editor nudge step for ←/→, in seconds. */
    nudgeSmallSec: number;
    /** Editor nudge step for Shift+←/→, in seconds. */
    nudgeLargeSec: number;
  };
  /** Settings for the `propose` tool that drafts cues. */
  propose: {
    /** A candidate snaps to a scene cut at most this far away, in seconds. */
    sceneSnapWindowSec: number;
    /** Transcript context taken on each side of a candidate, in seconds. */
    contextWindowSec: number;
    /** Phrases (regular expressions) that suggest the hosts are showing something. */
    showPhrases: string[];
    /** Phrases (regular expressions) that suggest the hosts are linking two items. */
    connectPhrases: string[];
  };
}

/**
 * Reads `redstring.config.json`.
 * @param file Path to the config file. Defaults to the one at the repo root.
 */
export function loadConfig(file = CONFIG_PATH): RedstringConfig {
  return JSON.parse(readFileSync(file, 'utf8')) as RedstringConfig;
}
