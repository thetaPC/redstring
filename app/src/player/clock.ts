/**
 * The playback clock: one interface for "where are we in the episode?", whatever is
 * playing it. The board only ever talks to a {@link PlaybackClock}, so it works the same
 * with the YouTube player, the Spotify player, or the mock clock used when an episode has
 * no playable media (like the sample episode).
 *
 * Adding a new source (say, another official embed) means writing one more implementation
 * of this interface; the cue engine and the board don't change.
 */

/** What a clock reports about playback at one moment. */
export interface ClockSnapshot {
  /** Current position, in seconds from the start of the episode. */
  time: number;
  /** Whether the episode is playing right now (as opposed to paused, ended or buffering). */
  playing: boolean;
  /** Length of the episode in seconds, or `NaN` if the player doesn't know it yet. */
  duration: number;
}

/** Why a clock notified its listeners. */
export type ClockEvent = 'play' | 'pause' | 'seek' | 'ended';

/**
 * Called when playback starts, stops, jumps or ends. Not called on every tick: the board
 * reads {@link PlaybackClock.now} on each animation frame for smooth time.
 */
export type ClockListener = (event: ClockEvent, snapshot: ClockSnapshot) => void;

/** A source of playback time that the board can read and control. */
export interface PlaybackClock {
  /** Reads the current position and state. Cheap enough to call on every animation frame. */
  now(): ClockSnapshot;
  /** Starts or resumes playback. */
  play(): void;
  /** Pauses playback. */
  pause(): void;
  /**
   * Jumps to a position. Values outside the episode are clamped to `0` and the duration.
   *
   * @param time Seconds from the start of the episode.
   */
  seek(time: number): void;
  /**
   * Registers a listener for play, pause, seek and end events.
   *
   * @returns A function that removes the listener.
   */
  subscribe(listener: ClockListener): () => void;
  /** Stops timers and removes listeners. Call when the board is closed. */
  destroy(): void;
}
