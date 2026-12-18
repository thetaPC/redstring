/**
 * Types and loader for redstring.config.json, the one file that holds every hard-coded
 * limit. When you add a setting there, add it to {@link RedstringConfig} too, with a doc
 * comment that says what it does and its unit.
 */
import { readFileSync } from 'node:fs';
import type { EvidenceType } from '../../app/src/data/types.generated.ts';
import { CONFIG_PATH } from './paths.ts';

/** A card's size in board units. */
export interface CardSize {
  /** Width. */
  width: number;
  /** Height. */
  height: number;
}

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
    /**
     * Locale for dates shown in the app: `en-US` gives "July 20, 2020"; `auto` follows each
     * visitor's browser language. Data always stores `yyyy-mm-dd`.
     */
    dateLocale: string;
  };
  /** Board layout and camera. Sizes are in board units (pixels at zoom 1). */
  board: {
    /**
     * Default card size for each evidence type (an item's `board.width` and `board.height`
     * override it). Cards don't grow to fit their content, so a face-down card is exactly
     * the size of its face. Images are cropped and long text fades out on the card; the
     * lightbox shows everything.
     */
    cardSizes: Record<EvidenceType, CardSize>;
    /**
     * Cork left around the outermost cards. The cork is drawn just big enough for the
     * episode's cards plus this margin.
     */
    boardPadding: number;
    /** Distance from a card's top edge to its pushpin. Strings attach at the pin. */
    pinOffset: number;
    /** How long the pushpin takes to come out before a card turns over, in milliseconds. */
    pinOutMs: number;
    /** How long a card takes to turn over when its item is pinned, in milliseconds. */
    flipMs: number;
    /** How long the pushpin takes to go back in after the card has turned, in milliseconds. */
    pinInMs: number;
    /** How much a string sags, as a fraction of its length. */
    stringSagRatio: number;
    /** Smallest sag for short strings. */
    stringSagMin: number;
    /** Largest sag for long strings. */
    stringSagMax: number;
    /** How far out the viewer can zoom (1 = actual size). */
    minZoom: number;
    /** How far in the viewer can zoom. */
    maxZoom: number;
    /**
     * Zoom per pixel scrolled with a mouse wheel or two-finger scroll. Zoom is multiplied by
     * e^(−speed × pixels), so one wheel notch (about 100 px) zooms by the same percentage
     * at any zoom level: 0.0015 is about 14% a notch.
     */
    wheelZoomSpeed: number;
    /** Same as `wheelZoomSpeed`, for trackpad pinches (which report much smaller distances). */
    pinchZoomSpeed: number;
    /** How long camera moves take, in milliseconds (0 when the user prefers reduced motion). */
    cameraAnimationMs: number;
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
    /**
     * Players such as Spotify's report their position only about once a second, and the
     * clock estimates the time in between. A report this far from the estimate means the
     * listener jumped (with the player's own controls), in seconds.
     */
    seekDetectSec: number;
    /** Height of the Spotify embed in pixels. Spotify's layouts are 80 (compact) and 152. */
    spotifyEmbedHeight: number;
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
