/**
 * Types for controlling an embedded Spotify player, from Spotify's iFrame API
 * (https://developer.spotify.com/documentation/embeds/references/iframe-api). Kept apart
 * from the loader in spotifyApi.ts because they don't need the browser, so the Spotify
 * clock and its tests can use them anywhere.
 */

/** The data in a `playback_update` event. Spotify sends one about once a second while playing. */
export interface SpotifyPlaybackState {
  /** True while paused (also before the listener first presses play). */
  isPaused: boolean;
  /** True while the player is waiting for audio to load. */
  isBuffering: boolean;
  /** Length of the episode in milliseconds (`0` until it's known). */
  duration: number;
  /** Current position in milliseconds. */
  position: number;
}

/** Controls one embedded Spotify player. */
export interface SpotifyEmbedController {
  /**
   * Listens for the player's events.
   *
   * @param event `ready` once the player has loaded, `playback_update` as playback changes.
   * @param listener Called with the event; `playback_update` events carry the player's state.
   */
  addListener(
    event: 'ready' | 'playback_update',
    listener: (event: { data: SpotifyPlaybackState }) => void,
  ): void;
  /** Starts playing the episode from the beginning. */
  play(): void;
  /** Continues playing from where it was paused. */
  resume(): void;
  /** Pauses playback. */
  pause(): void;
  /**
   * Jumps to a position.
   *
   * @param seconds Seconds from the start of the episode.
   */
  seek(seconds: number): void;
  /** Removes the player from the page. */
  destroy(): void;
}
