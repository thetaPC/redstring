/* eslint-disable */
/**
 * GENERATED FILE: do not edit by hand.
 * Source: schema/*.schema.json. Regenerate with `npm run gen:types`.
 */

/* ---- schema/episode.schema.json ---- */

/**
 * One official player for the episode. The kind field says which.
 *
 * This interface was referenced by `Episode`'s JSON-Schema
 * via the `definition` "Source".
 */
export type Source = SpotifySource | YouTubeSource;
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
  /**
   * Episode title as shown in the app.
   */
  title: string;
  /**
   * Date the episode was published, as ISO yyyy-mm-dd. The app displays it in the configured date format.
   */
  publishedAt: string;
  /**
   * Length of the main version in seconds: the first entry in sources, or the whole timeline when there are no sources. Cue times are measured on this version, and no cue may be timed after it.
   */
  durationSec: number;
  /**
   * Official players this episode can be played with. The FIRST entry is the main version: cue times are measured on it. Listeners choose between the entries. Leave empty when nothing is playable (the board then runs on a simulated clock).
   */
  sources: Source[];
  /**
   * How far tagging has got for this episode. Decides what the validator allows, e.g. "TODO" licenses only while drafted.
   */
  status: EpisodeStatus;
  /**
   * GitHub handles of the people who tagged this episode.
   *
   * @minItems 1
   */
  contributors: [string, ...string[]];
  /**
   * Size of this episode's board. Every card must sit inside it.
   */
  board: BoardSize;
}
/**
 * The episode on Spotify, played through the official Spotify embed.
 *
 * This interface was referenced by `Episode`'s JSON-Schema
 * via the `definition` "SpotifySource".
 */
export interface SpotifySource {
  /**
   * spotify: the official Spotify embed.
   */
  kind: 'spotify';
  /**
   * The episode ID from its Spotify link: open.spotify.com/episode/<id>.
   */
  id: string;
  /**
   * Length of this version in seconds, as its player reports it. If the player reports something different, the app warns that timing may be off.
   */
  durationSec: number;
  /**
   * Matching moments between the main version and this one, sorted by time. Between anchors, times are converted proportionally; before the first and after the last, the nearest anchor's offset applies. Omit for the main version, and for versions with exactly the same timing.
   *
   * @minItems 1
   */
  anchors?: [Anchor, ...Anchor[]];
}
/**
 * One moment heard in both versions, e.g. a distinctive line: where it is in the main version and where it is in this one.
 *
 * This interface was referenced by `Episode`'s JSON-Schema
 * via the `definition` "Anchor".
 */
export interface Anchor {
  /**
   * Seconds into the main version.
   */
  main: number;
  /**
   * Seconds into this version.
   */
  source: number;
}
/**
 * The episode on YouTube, played through the official YouTube embed.
 *
 * This interface was referenced by `Episode`'s JSON-Schema
 * via the `definition` "YouTubeSource".
 */
export interface YouTubeSource {
  /**
   * youtube: the official YouTube embed.
   */
  kind: 'youtube';
  /**
   * The video ID from its YouTube link: youtube.com/watch?v=<id>.
   */
  id: string;
  /**
   * Length of this version in seconds, as its player reports it. If the player reports something different, the app warns that timing may be off.
   */
  durationSec: number;
  /**
   * Matching moments between the main version and this one, sorted by time. Between anchors, times are converted proportionally; before the first and after the last, the nearest anchor's offset applies. Omit for the main version, and for versions with exactly the same timing.
   *
   * @minItems 1
   */
  anchors?: [Anchor, ...Anchor[]];
}
/**
 * Size of the board in board units (pixels at zoom 1).
 *
 * This interface was referenced by `Episode`'s JSON-Schema
 * via the `definition` "BoardSize".
 */
export interface BoardSize {
  /**
   * Board width in board units.
   */
  width: number;
  /**
   * Board height in board units.
   */
  height: number;
}

/* ---- schema/evidence.schema.json ---- */

/**
 * What kind of item this is. note and person are typed cards; the others show an image.
 */
export type EvidenceType =
  'photo' | 'document' | 'map' | 'clipping' | 'note' | 'location' | 'person';
/**
 * Every evidence item for one episode: episodes/<slug>/evidence.json.
 */
export type EvidenceList = Evidence[];

/**
 * One item on the board: an image (photo, document, map, clipping, location) or a typed card (note, person).
 */
export interface Evidence {
  /**
   * Unique ID within the episode, in kebab-case. Cues refer to the item by this ID.
   */
  id: string;
  /**
   * What kind of item this is. note and person are typed cards; the others need an image.
   */
  type: EvidenceType;
  /**
   * Short title written by us, shown on the card.
   */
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
  /**
   * Who made or holds the image, e.g. "Wikimedia Commons". Required whenever src is present.
   */
  credit?: string;
  /**
   * Required whenever src is present. The image's own license. "TODO" is only accepted while the episode status is drafted.
   */
  license?: string;
  /**
   * Where the image came from. Required whenever src is present.
   */
  sourceUrl?: string;
  /**
   * Where the card sits on the board, and how much it is tilted.
   */
  board: BoardPlacement;
  /**
   * Optional kebab-case tags for grouping items, e.g. "scene".
   */
  tags?: string[];
}
/**
 * Where the card sits on the board and how big it is, in board units. x/y is the card's top-left corner.
 */
export interface BoardPlacement {
  /**
   * Left edge of the card, in board units from the board's left side.
   */
  x: number;
  /**
   * Top edge of the card, in board units from the board's top.
   */
  y: number;
  /**
   * Rotation in degrees.
   */
  rotate?: number;
  /**
   * Card width in board units. Leave out to use the default size for the item's type (board.cardSizes in redstring.config.json).
   */
  width?: number;
  /**
   * Card height in board units. Leave out to use the default size for the item's type (board.cardSizes in redstring.config.json).
   */
  height?: number;
}

/* ---- schema/cues.schema.json ---- */

/**
 * One timed board action. The action field says which kind.
 */
export type Cue = PinCue | HighlightCue | ConnectCue | FocusCue;
/**
 * Timed board actions for one episode, sorted by t: episodes/<slug>/cues.json.
 */
export type CueList = Cue[];

/**
 * The item appears on the board and stays.
 */
export interface PinCue {
  /**
   * Unique ID within the episode.
   */
  id: string;
  /**
   * When the cue fires, in seconds from the start of the video.
   */
  t: number;
  /**
   * pin: the item appears on the board.
   */
  action: 'pin';
  /**
   * The item to pin.
   */
  evidence: string;
  /**
   * false marks a machine-drafted cue that no person has checked yet.
   */
  reviewed: boolean;
}
/**
 * A temporary glow while the hosts show this item. duration defaults to the value in redstring.config.json.
 */
export interface HighlightCue {
  /**
   * Unique ID within the episode.
   */
  id: string;
  /**
   * When the cue fires, in seconds from the start of the video.
   */
  t: number;
  /**
   * highlight: the item glows for a while.
   */
  action: 'highlight';
  /**
   * The item to highlight. It should already be pinned.
   */
  evidence: string;
  /**
   * How long the highlight lasts, in seconds. Defaults to cues.defaultHighlightDurationSec in redstring.config.json.
   */
  duration?: number;
  /**
   * false marks a machine-drafted cue that no person has checked yet.
   */
  reviewed: boolean;
}
/**
 * A red string between two pinned items.
 */
export interface ConnectCue {
  /**
   * Unique ID within the episode.
   */
  id: string;
  /**
   * When the cue fires, in seconds from the start of the video.
   */
  t: number;
  /**
   * connect: a red string joins two items.
   */
  action: 'connect';
  /**
   * One end of the string. Must be pinned before this cue.
   */
  from: string;
  /**
   * The other end of the string. Must be pinned before this cue.
   */
  to: string;
  /**
   * Optional short label shown at the middle of the string. Max length is in redstring.config.json.
   */
  label?: string;
  /**
   * false marks a machine-drafted cue that no person has checked yet.
   */
  reviewed: boolean;
}
/**
 * The camera pans gently to the item, unless the user moved the camera recently.
 */
export interface FocusCue {
  /**
   * Unique ID within the episode.
   */
  id: string;
  /**
   * When the cue fires, in seconds from the start of the video.
   */
  t: number;
  /**
   * focus: the camera pans to the item.
   */
  action: 'focus';
  /**
   * The item to pan to.
   */
  evidence: string;
  /**
   * false marks a machine-drafted cue that no person has checked yet.
   */
  reviewed: boolean;
}
