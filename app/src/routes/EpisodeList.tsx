/**
 * The home page: every episode with a board, newest first.
 *
 * Episodes still `untagged` have an empty board, so the published site leaves them out.
 * The dev server (`npm run dev`) lists them, so contributors can open the one they're
 * tagging.
 */
import { Link } from 'react-router';
import config from '../../../redstring.config.json';
import { episodes, listedEpisodes } from '../data/episodes.ts';
import { formatClock } from '../data/formatClock.ts';
import { formatDate } from '../data/formatDate.ts';
import type { EpisodeStatus } from '../data/types.generated.ts';
import styles from './routes.module.css';

/** How each status is shown, or `undefined` for none (finished boards need no label). */
const STATUS_LABEL: Record<EpisodeStatus, string | undefined> = {
  untagged: 'Not tagged yet',
  drafted: 'Draft',
  reviewed: undefined,
  polished: undefined,
};

/** Names of the official players, as shown on the list. */
const PLAYER_NAME = { spotify: 'Spotify', youtube: 'YouTube' } as const;

/** The list of episodes. */
export function EpisodeList() {
  const shown = listedEpisodes(episodes, import.meta.env.DEV);

  return (
    <main className={styles.listPage}>
      <h1 className={styles.siteTitle}>redstring</h1>
      <p className={styles.tagline}>
        Evidence boards that fill in as you listen. Pick an episode, press play, and watch the
        evidence get pinned and joined with red string.
      </p>

      {shown.length === 0 ? (
        <p>No boards yet.</p>
      ) : (
        <ul className={styles.episodeList}>
          {shown.map(({ episode }) => {
            const status = STATUS_LABEL[episode.status];
            const players = episode.sources.map((source) => PLAYER_NAME[source.kind]);
            return (
              <li key={episode.slug}>
                <Link className={styles.episodeLink} to={`/episodes/${episode.slug}`}>
                  <span className={styles.episodeTitle}>{episode.title}</span>
                  <span className={styles.episodeMeta}>
                    {formatDate(episode.publishedAt, config.display.dateLocale)} ·{' '}
                    {formatClock(episode.durationSec)} ·{' '}
                    {players.length ? players.join(', ') : 'Practice board, no audio'}
                    {status && <span className={styles.status}>{status}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <p className={styles.footnote}>
        A fan-made, non-commercial project. Episodes play through their official players.
      </p>
    </main>
  );
}
