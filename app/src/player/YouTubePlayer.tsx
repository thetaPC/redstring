/**
 * The official YouTube embed for one video. Once the player has loaded, it hands back a
 * {@link PlaybackClock} that follows it, so the board can play along.
 *
 * The video plays inside YouTube's own player, never through this site (we don't host or
 * re-upload the show's video).
 */
import { useEffect, useEffectEvent, useRef } from 'react';
import config from '../../../redstring.config.json';
import type { PlaybackClock } from './clock.ts';
import { loadYouTubeIframeApi } from './youtubeApi.ts';
import { createYouTubeClock } from './youtubeClock.ts';
import styles from './YouTubePlayer.module.css';

/** Props for {@link YouTubePlayer}. */
export interface YouTubePlayerProps {
  /** The video's ID, from youtube.com/watch?v=<id>. */
  videoId: string;
  /**
   * Called with the player's clock once it's ready, and with `null` when the player is
   * removed (its clock no longer works then).
   */
  onClock: (clock: PlaybackClock | null) => void;
  /**
   * Called if YouTube's script can't be loaded (offline, or blocked by an extension), or the
   * video can't be played here (removed, private, or not allowed in other sites).
   */
  onError: (error: Error) => void;
}

/** YouTube's embedded player for one video. */
export function YouTubePlayer({ videoId, onClock, onError }: YouTubePlayerProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const handleClock = useEffectEvent(onClock);
  const handleError = useEffectEvent(onError);

  useEffect(() => {
    const host = hostRef.current;

    let canceled = false;
    let clock: PlaybackClock | undefined;
    let player: YT.Player | undefined;

    if (!host) {
      return;
    }

    /* YouTube replaces this element with its iframe; React never touches it. */
    const slot = document.createElement('div');

    host.append(slot);

    loadYouTubeIframeApi()
      .then((api) => {
        if (canceled) {
          return;
        }

        player = new api.Player(slot, {
          videoId,
          width: '100%',
          height: '100%',
          /* Plays in the page on phones, and suggests only the show's own videos at the end. */
          playerVars: { playsinline: 1, rel: 0 },
          events: {
            onReady: ({ target }) => {
              /* The page may have moved on while the player was loading. */
              if (canceled) {
                return;
              }

              clock = createYouTubeClock(target, {
                seekDetectSec: config.player.seekDetectSec,
                checkHz: config.player.clockSampleHz,
              });
              handleClock(clock);
            },
            onError: () => {
              if (!canceled) {
                handleError(new Error('YouTube could not play this video here.'));
              }
            },
          },
        });
      })
      .catch((error: Error) => {
        if (!canceled) {
          handleError(error);
        }
      });

    return () => {
      canceled = true;
      handleClock(null);

      /* The clock removes the player; if it never got that far, remove it here. */
      if (clock) {
        clock.destroy();
      } else {
        player?.destroy();
      }

      host.replaceChildren();
    };
  }, [videoId]);

  return <div ref={hostRef} className={styles.player} />;
}
