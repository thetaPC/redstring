/**
 * Types for controlling an embedded YouTube player: the parts of the IFrame API's player
 * (https://developers.google.com/youtube/iframe_api_reference) that the YouTube clock uses.
 * Kept apart from the loader in youtubeApi.ts, and free of browser types, so the clock and
 * its tests can use them anywhere. The real `YT.Player` (typed by @types/youtube) fits.
 */

/** The player's states, as `getPlayerState()` reports them. */
export const YOUTUBE_STATE = {
  /** Not started yet. */
  unstarted: -1,
  /** Played to the end. */
  ended: 0,
  /** Playing. */
  playing: 1,
  /** Paused. */
  paused: 2,
  /** Waiting for the video to load, e.g. just after a jump. */
  buffering: 3,
  /** Loaded and ready to play, but not started. */
  cued: 5,
} as const;

/** The data in an `onStateChange` event: the new state (see {@link YOUTUBE_STATE}). */
export interface YouTubeStateChange {
  /** The new state. */
  data: number;
}

/** Controls one embedded YouTube player. */
export interface YouTubeEmbedPlayer {
  /** Current position in seconds. Fine-grained: it moves on every read while playing. */
  getCurrentTime(): number;
  /** Length of the video in seconds (`0` until it's known). */
  getDuration(): number;
  /** The player's state (see {@link YOUTUBE_STATE}). */
  getPlayerState(): number;
  /** Starts or resumes playback. */
  playVideo(): void;
  /** Pauses playback. */
  pauseVideo(): void;
  /**
   * Jumps to a position.
   *
   * @param seconds Seconds from the start of the video.
   * @param allowSeekAhead True to load the video at that point if it isn't loaded yet.
   */
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  /**
   * Listens for the player's events.
   *
   * @param event `onStateChange` when it starts, pauses, buffers or ends.
   * @param listener Called with the event, which carries the new state.
   */
  addEventListener(event: 'onStateChange', listener: (event: YouTubeStateChange) => void): void;
  /** Removes the player from the page. */
  destroy(): void;
}
