/* eslint-disable */
/**
 * GENERATED FILE: do not edit by hand.
 * Source: schema/*.schema.json. Regenerate with `npm run gen:types`.
 */

// ---- schema/episode.schema.json ----

/**
 * untagged: nothing yet. drafted: machine-drafted, TODO licenses allowed. reviewed: every cue checked by a person. polished: final.
 *
 * This interface was referenced by `Episode`'s JSON-Schema
 * via the `definition` "EpisodeStatus".
 */
export type EpisodeStatus = 'untagged' | 'drafted' | 'reviewed' | 'polished';

/**
 * Metadata for one episode board: episodes/<slug>/episode.json.
 */
export interface Episode {
  /**
   * Must match the episode's folder name.
   */
  slug: string;
  title: string;
  /**
   * The ID of the official YouTube upload. We only ever play the official embed.
   */
  youtubeId: string;
  publishedAt: string;
  durationSec: number;
  status: EpisodeStatus;
  /**
   * GitHub handles of the people who tagged this episode.
   *
   * @minItems 1
   */
  contributors: [string, ...string[]];
  board: BoardSize;
}
/**
 * Size of the board in board units (pixels at zoom 1).
 */
export interface BoardSize {
  width: number;
  height: number;
}

// ---- schema/evidence.schema.json ----

export type EvidenceId = string;
export type EvidenceType =
  'photo' | 'document' | 'map' | 'clipping' | 'note' | 'location' | 'person';
/**
 * Every evidence item for one episode: episodes/<slug>/evidence.json.
 */
export type EvidenceList = Evidence[];

export interface Evidence {
  id: EvidenceId;
  type: EvidenceType;
  title: string;
  /**
   * A short note written by us. Never a transcript excerpt.
   */
  caption?: string;
  /**
   * Alt text. Required whenever src is present.
   */
  alt?: string;
  /**
   * Path relative to the episode folder, e.g. img/tent.webp. Optional for note and person cards.
   */
  src?: string;
  credit?: string;
  /**
   * The image's own license. "TODO" is only accepted while the episode status is drafted.
   */
  license?: string;
  sourceUrl?: string;
  board: BoardPlacement;
  tags?: string[];
}
/**
 * Where the card sits on the board, in board units. x/y is the card's top-left corner.
 */
export interface BoardPlacement {
  x: number;
  y: number;
  /**
   * Rotation in degrees.
   */
  rotate?: number;
}

// ---- schema/cues.schema.json ----

export type Cue = PinCue | HighlightCue | ConnectCue | FocusCue;
export type CueId = string;
/**
 * Seconds from the start of the video. Fractions allowed.
 */
export type Seconds = number;
export type EvidenceRef = string;
/**
 * false marks a machine-drafted cue that no person has checked yet.
 */
export type Reviewed = boolean;
/**
 * Timed board actions for one episode, sorted by t: episodes/<slug>/cues.json.
 */
export type CueList = Cue[];

/**
 * The item appears on the board and stays.
 */
export interface PinCue {
  id: CueId;
  t: Seconds;
  action: 'pin';
  evidence: EvidenceRef;
  reviewed: Reviewed;
}
/**
 * A temporary glow while the hosts show this item. duration defaults to the value in redstring.config.json.
 */
export interface HighlightCue {
  id: CueId;
  t: Seconds;
  action: 'highlight';
  evidence: EvidenceRef;
  duration?: number;
  reviewed: Reviewed;
}
/**
 * A red string between two pinned items.
 */
export interface ConnectCue {
  id: CueId;
  t: Seconds;
  action: 'connect';
  from: EvidenceRef;
  to: EvidenceRef;
  label?: string;
  reviewed: Reviewed;
}
/**
 * The camera pans gently to the item, unless the user moved the camera recently.
 */
export interface FocusCue {
  id: CueId;
  t: Seconds;
  action: 'focus';
  evidence: EvidenceRef;
  reviewed: Reviewed;
}
