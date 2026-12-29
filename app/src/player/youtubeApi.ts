/**
 * Loads YouTube's official IFrame API, the script that lets a page control an embedded
 * YouTube player: https://developers.google.com/youtube/iframe_api_reference
 *
 * Its types come from @types/youtube (the global `YT` namespace). The video plays inside
 * YouTube's own player; we never touch the video itself.
 */

/** Where YouTube serves the IFrame API script. */
const API_URL = 'https://www.youtube.com/iframe_api';

declare global {
  interface Window {
    /** YouTube's script calls this once it has loaded. */
    onYouTubeIframeAPIReady?: () => void;
  }
}

/** The one load of the script; every player on the page shares it. */
let loading: Promise<typeof YT> | undefined;

/**
 * Adds YouTube's script to the page (only once) and waits for it to load.
 *
 * @returns The `YT` namespace, or a rejection if the script can't load (offline, or
 * blocked by an extension).
 */
export function loadYouTubeIframeApi(): Promise<typeof YT> {
  loading ??= new Promise<typeof YT>((resolve, reject) => {
    const script = document.createElement('script');

    window.onYouTubeIframeAPIReady = () => resolve(window.YT);

    script.src = API_URL;
    script.async = true;
    script.onerror = () => {
      /* Forget the failed load, so opening the episode again can retry. */
      loading = undefined;
      script.remove();
      reject(new Error('The YouTube player could not be loaded.'));
    };

    document.head.append(script);
  });

  return loading;
}
