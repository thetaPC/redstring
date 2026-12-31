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
   * Whether the episode plays in an official player (docked in the corner, or below the board on a phone); without one,
   * it plays from our own timeline at the bottom.
   */
  hasPlayer: boolean;
  /** Whether the episode has more than one version, so the player has a "Playing on" menu. */
  hasVersions: boolean;
  /** True on a phone-sized screen: the player is below the board, and there's no mouse. */
  phoneLayout: boolean;
  /** True on a phone held sideways: the player (or timeline) is in a column right of the board. */
  phoneLandscape?: boolean;
}

/** The episode page's tour, shown the first time any episode opens. */
export function EpisodeTour({
  hasPlayer,
  hasVersions,
  phoneLayout,
  phoneLandscape = false,
}: EpisodeTourProps) {
  /** Where the play stop sits: beside the docked player or a sideways phone's column, else above. */
  const playSide = playStopSide(hasPlayer, phoneLayout, phoneLandscape);
  /** How to move around: by mouse, or by finger on a phone. */
  const moveAround = phoneLayout
    ? 'Drag to move around the board and pinch to zoom.'
    : 'Drag to move around the board and scroll to zoom.';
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
        placement: playSide,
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
            <p>{moveAround} "Fit board" brings it all back into view.</p>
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
    [hasPlayer, hasVersions, playSide, moveAround],
  );

  return <Tour name="episode" stops={stops} lastLabel="Start the case" />;
}

/**
 * Which side of the player (or timeline) the "Press play here" stop goes on.
 *
 * @param hasPlayer Whether there's an official player.
 * @param phoneLayout True on a phone, where the player is below the board, across the screen.
 * @param phoneLandscape True on a phone held sideways, where the player (or timeline) is in a
 *   column right of the board.
 */
function playStopSide(
  hasPlayer: boolean,
  phoneLayout: boolean,
  phoneLandscape: boolean,
): TourStop['placement'] {
  /* The timeline, and an upright phone's player, run across the bottom: the stop goes above them. */
  const acrossTheBottom = !hasPlayer || phoneLayout;

  if (phoneLandscape) {
    return 'left';
  }

  if (acrossTheBottom) {
    return 'top';
  }

  return 'left';
}
