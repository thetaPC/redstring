/**
 * Stands in for an official player while it loads, so the dock never looks empty: a plain
 * gray outline of the player (no Spotify or YouTube marks) with a line saying what's
 * loading. If the player is still not there after `player.slowLoadSec`, it says so and
 * links to the episode on Spotify or YouTube.
 */
import { useEffect, useState } from 'react';
import config from '../../../redstring.config.json';
import type { Source } from '../data/types.generated.ts';
import styles from './PlayerLoading.module.css';

/** Props for {@link PlayerLoading}. */
export interface PlayerLoadingProps {
  /** Which player is loading, for its shape. */
  kind: Source['kind'];
  /** The player's name, e.g. "Spotify". */
  name: string;
  /** The episode on Spotify or YouTube, for when the player takes too long. */
  url: string;
  /** The link's text, e.g. "listen on Spotify". */
  linkText: string;
}

/** A gray outline of the player, shown until it's ready. */
export function PlayerLoading({ kind, name, url, linkText }: PlayerLoadingProps) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), config.player.slowLoadSec * 1000);

    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className={styles.loading} data-kind={kind}>
      <span className={styles.art} aria-hidden="true" />
      <div className={styles.text}>
        <p className={styles.message} role="status">
          {slow ? (
            <>
              Still loading. Check your connection or any content blocker, or{' '}
              <a href={url}>{linkText}</a>.
            </>
          ) : (
            <>Loading the {name} player…</>
          )}
        </p>
        <span className={styles.bar} aria-hidden="true" />
      </div>
    </div>
  );
}
