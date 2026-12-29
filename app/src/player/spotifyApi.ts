/**
 * Loads Spotify's official iFrame API, the script that lets a page control an embedded
 * Spotify player: https://developer.spotify.com/documentation/embeds/references/iframe-api
 *
 * Spotify publishes no TypeScript types for it, so the parts we use are typed here and in
 * spotifyTypes.ts. The episode plays inside Spotify's own player; we never touch the audio
 * itself.
 */

import type { SpotifyEmbedController } from './spotifyTypes.ts';

/** Where Spotify serves the iFrame API script. */
const API_URL = 'https://open.spotify.com/embed/iframe-api/v1';

/** Options for {@link SpotifyIframeApi.createController}. */
export interface SpotifyEmbedOptions {
  /** What to play, e.g. `spotify:episode:<id>`. */
  uri: string;
  /** Width of the player: pixels, or a CSS length such as `100%`. */
  width?: number | string;
  /** Height of the player in pixels. */
  height?: number | string;
}

/** The object Spotify's script hands over once it has loaded. */
export interface SpotifyIframeApi {
  /**
   * Replaces an element with an embedded player.
   *
   * @param element The element to replace. Spotify swaps it for its iframe.
   * @param options What to play and how big the player is.
   * @param callback Called with the player's controller once it's created.
   */
  createController(
    element: HTMLElement,
    options: SpotifyEmbedOptions,
    callback: (controller: SpotifyEmbedController) => void,
  ): void;
}

declare global {
  interface Window {
    /** Spotify's script calls this once it has loaded. */
    onSpotifyIframeApiReady?: (api: SpotifyIframeApi) => void;
  }
}

/** The one load of the script; every player on the page shares it. */
let loading: Promise<SpotifyIframeApi> | undefined;

/**
 * Adds Spotify's script to the page (only once) and waits for it to load.
 *
 * @returns The API, or a rejection if the script can't load (offline, or blocked by an
 * extension).
 */
export function loadSpotifyIframeApi(): Promise<SpotifyIframeApi> {
  loading ??= new Promise<SpotifyIframeApi>((resolve, reject) => {
    const script = document.createElement('script');

    window.onSpotifyIframeApiReady = resolve;

    script.src = API_URL;
    script.async = true;
    script.onerror = () => {
      /* Forget the failed load, so opening the episode again can retry. */
      loading = undefined;
      script.remove();
      reject(new Error('The Spotify player could not be loaded.'));
    };

    document.head.append(script);
  });

  return loading;
}
