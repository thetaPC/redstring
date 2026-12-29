/**
 * The official Spotify embed for one episode. Once the player has loaded, it hands back a
 * {@link PlaybackClock} that follows it, so the board can play along.
 *
 * The audio plays inside Spotify's own player, never through this site (we don't host or
 * re-upload the show's audio).
 */
import { useEffect, useEffectEvent, useRef } from 'react';
import config from '../../../redstring.config.json';
import type { PlaybackClock } from './clock.ts';
import { loadSpotifyIframeApi } from './spotifyApi.ts';
import { createSpotifyClock } from './spotifyClock.ts';

/** Props for {@link SpotifyPlayer}. */
export interface SpotifyPlayerProps {
  /** The episode's Spotify ID, from open.spotify.com/episode/<id>. */
  episodeId: string;
  /**
   * Called with the player's clock once it's ready, and with `null` when the player is
   * removed (its clock no longer works then).
   */
  onClock: (clock: PlaybackClock | null) => void;
  /** Called if Spotify's script can't be loaded (offline, or blocked by an extension). */
  onError: (error: Error) => void;
}

/** Spotify's embedded player for one episode. */
export function SpotifyPlayer({ episodeId, onClock, onError }: SpotifyPlayerProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const handleClock = useEffectEvent(onClock);
  const handleError = useEffectEvent(onError);

  useEffect(() => {
    const host = hostRef.current;

    let canceled = false;
    let clock: PlaybackClock | undefined;

    if (!host) {
      return;
    }

    /* Spotify replaces this element with its iframe; React never touches it. */
    const slot = document.createElement('div');

    host.append(slot);

    loadSpotifyIframeApi()
      .then((api) => {
        if (canceled) {
          return;
        }

        api.createController(
          slot,
          {
            uri: `spotify:episode:${episodeId}`,
            width: '100%',
            height: config.player.spotifyEmbedHeight,
          },
          (controller) => {
            /* The page may have moved on while the player was loading. */
            if (canceled) {
              controller.destroy();

              return;
            }

            clock = createSpotifyClock(controller, {
              seekDetectSec: config.player.seekDetectSec,
            });
            handleClock(clock);
          },
        );
      })
      .catch((error: Error) => {
        if (!canceled) {
          handleError(error);
        }
      });

    return () => {
      canceled = true;
      handleClock(null);
      clock?.destroy();
      host.replaceChildren();
    };
  }, [episodeId]);

  return <div ref={hostRef} style={{ minHeight: config.player.spotifyEmbedHeight }} />;
}
