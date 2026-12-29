/**
 * The home page: an old computer on a desk, whose screen lists every episode with a board.
 *
 * Episodes still `untagged` have an empty board, so the published site leaves them out.
 * The dev server (`npm run dev`) lists them, so contributors can open the one they're
 * tagging.
 *
 * A first visit gets a short tour; "Take the tour" in the small print shows it again.
 * "Report a problem" there opens a new GitHub issue about the site.
 */
import config from '../../../redstring.config.json';
import { episodes, listedEpisodes } from '../data/episodes.ts';
import { siteIssueUrl } from '../data/issueLink.ts';
import { takeTourAgain } from '../guide/toursSeen.ts';
import { Computer } from '../home/Computer.tsx';
import { HomeTour } from '../home/HomeTour.tsx';
import { Terminal } from '../home/Terminal.tsx';
import styles from './EpisodeList.module.css';

/** The show every board is for: written on the disk in the computer, and linked below it. */
const SHOW = { name: 'Red Web', url: 'https://redwebpod.com/' } as const;

/** The list of episodes, on the computer's screen. */
export function EpisodeList() {
  return (
    <div className={styles.home}>
      <header className={styles.top}>
        <h1 className={styles.name}>
          red<span className={styles.string}>string</span>
        </h1>
        <p className={styles.tagline}>Evidence boards that fill in as you listen.</p>
      </header>
      <main className={styles.main}>
        <Computer disk={SHOW.name}>
          <Terminal episodes={listedEpisodes(episodes, import.meta.env.DEV)} />
        </Computer>
      </main>
      <footer className={styles.footnote}>
        <p>
          A fan-made, non-commercial project for the{' '}
          <a href={SHOW.url} target="_blank" rel="noreferrer">
            {SHOW.name} podcast
          </a>
          . Not affiliated with the show.{' '}
          <button type="button" className={styles.tourLink} onClick={() => takeTourAgain('home')}>
            Take the tour
          </button>
          {' · '}
          <a
            href={siteIssueUrl(config.repo, { pageUrl: window.location.href })}
            target="_blank"
            rel="noreferrer"
          >
            Report a problem
          </a>
        </p>
      </footer>
      <HomeTour />
    </div>
  );
}
