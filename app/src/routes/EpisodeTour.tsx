/**
 * The episode page's first-visit tour, the first time any episode opens: the board, where
 * to press play, moving around, and "Show whole board". Settings has "Take the tour again".
 *
 * How the cards themselves work comes later, as tips, when the first card turns over.
 */
import { useMemo } from 'react';
import { Tour, type TourStop } from '../guide/Tour.tsx';
import styles from '../guide/Tour.module.css';

/** Props for {@link EpisodeTour}. */
export interface EpisodeTourProps {
  /**
   * Whether the episode plays in an official player (docked in the corner); without one,
   * it plays from our own timeline at the bottom.
   */
  hasPlayer: boolean;
  /** Whether the episode has more than one version, so the player has a "Playing on" menu. */
  hasVersions: boolean;
}

/** The episode page's tour, shown the first time any episode opens. */
export function EpisodeTour({ hasPlayer, hasVersions }: EpisodeTourProps) {
  const stops = useMemo<TourStop[]>(
    () => [
      {
        title: 'This is the case board',
        body: (
          <>
            <p>
              As the hosts bring up each piece of evidence, its card turns over, and red string
              joins it to the rest.
            </p>
            <p>The cards still face down are what's still to come.</p>
          </>
        ),
      },
      {
        target: hasPlayer ? '[data-tour="player"]' : '[data-tour="timeline"]',
        placement: hasPlayer ? 'left' : 'top',
        title: 'Press play here',
        body: (
          <>
            <p>The board follows the episode, even when you skip ahead or back.</p>
            {hasVersions && (
              <p>Pick Spotify or YouTube in "Playing on". We'll remember it for next time.</p>
            )}
          </>
        ),
      },
      {
        target: '[data-tour="fit"]',
        placement: 'bottom',
        title: 'Move around',
        body: (
          <>
            <p>
              Drag to move around the board and scroll to zoom. "Fit board" brings it all back into
              view.
            </p>
            <p>We'll show you the cards themselves when the first one turns over.</p>
          </>
        ),
      },
      {
        target: '[data-tour="settings"]',
        placement: 'bottom',
        title: 'Just want to look?',
        body: (
          <>
            <p>
              "Show whole board" in Settings turns every card over, so you can explore without the
              episode.
            </p>
            <p>It gives away what's coming, so it's off at first.</p>
            <p className={styles.aside}>You can take this tour again from Settings.</p>
          </>
        ),
      },
    ],
    [hasPlayer, hasVersions],
  );

  return <Tour name="episode" stops={stops} lastLabel="Start the case" />;
}
