/**
 * What's on the home page's computer screen: a search box and every episode with a board,
 * newest first and grouped by year.
 *
 * Underneath the look it's an ordinary search field and a list of links, so touch and screen
 * readers work as usual. The list is one Tab stop, like a list box: Tab goes from the search
 * box to the episode last focused (at first, the first one), Up and Down move through the list, Home and End go to its
 * first and last episode, and the next Tab leaves it. Enter in the search box opens the
 * first match, and Esc clears the search.
 *
 * Nothing is highlighted until an episode is pointed at or focused. A line at the bottom then
 * gives its details, in a fixed place so the list never moves under the mouse. Touch screens
 * can't point, so there each episode shows its own details.
 *
 * Pointing and focus look different, so they can't be mixed up when they're on different
 * episodes: both light the row and its left edge, and focus adds a ring around it.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import config from '../../../redstring.config.json';
import type { EpisodeBundle } from '../data/episodes.ts';
import { formatClock } from '../data/formatClock.ts';
import { formatMonthDay, formatPaddedDate } from '../data/formatDate.ts';
import { groupByYear, searchEpisodes } from '../data/searchEpisodes.ts';
import type { EpisodeStatus } from '../data/types.generated.ts';
import styles from './Terminal.module.css';

/** How each status is shown, or `undefined` for none (finished boards need no label). */
const STATUS_LABEL: Record<EpisodeStatus, string | undefined> = {
  untagged: 'Not tagged yet',
  drafted: 'Draft',
  reviewed: undefined,
  polished: undefined,
};

/** What the search box says while it's empty. */
const PLACEHOLDER = 'Type a case name';

/** True once the screen has warmed up, so its flicker plays once per visit to the site. */
let warmedUp = false;

/** Props for {@link Terminal}. */
export interface TerminalProps {
  /** The episodes to list, newest first. */
  episodes: EpisodeBundle[];
}

/** The address of an episode's page. */
function pathOf({ episode }: EpisodeBundle): string {
  return `/episodes/${episode.slug}`;
}

/** An episode's length, and its status if it isn't finished. */
function detailsOf({ episode }: EpisodeBundle): string {
  return [formatClock(episode.durationSec), STATUS_LABEL[episode.status]]
    .filter(Boolean)
    .join(' · ');
}

/** The search box, the list, and the details of the episode pointed at or focused. */
export function Terminal({ episodes }: TerminalProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  /** Slug of the episode under the mouse, if any. */
  const [pointedSlug, setPointedSlug] = useState<string | null>(null);
  /** Slug of the focused episode, if any. */
  const [focusedSlug, setFocusedSlug] = useState<string | null>(null);
  /** Slug of the episode last focused: the list's Tab stop, so Tab returns to it. */
  const [stopSlug, setStopSlug] = useState<string | null>(null);
  const [warmUp] = useState(!warmedUp);
  /** Where the block cursor is: after how many characters, and how far the text has scrolled. */
  const [cursor, setCursor] = useState<{ at: number; scrolled: number } | null>({
    at: 0,
    scrolled: 0,
  });
  const searchRef = useRef<HTMLInputElement>(null);

  const found = searchEpisodes(episodes, query);
  /** Finds an episode in the results by its slug. */
  const bySlug = (slug: string | null) => found.find(({ episode }) => episode.slug === slug);
  /** The episode whose details show at the bottom. */
  const shown = bySlug(pointedSlug) ?? bySlug(focusedSlug);
  /** The episode Tab goes to. */
  const stop = bySlug(stopSlug) ?? found[0];

  /** Moves the block cursor to the browser's own; hides it while several letters are selected. */
  const placeCursor = ({ selectionStart, selectionEnd, scrollLeft }: HTMLInputElement) => {
    setCursor(
      selectionStart === null || selectionStart !== selectionEnd
        ? null
        : { at: selectionStart, scrolled: scrollLeft },
    );
  };

  /** Esc clears the search. */
  const onSearchKeyDown = (event: KeyboardEvent) => {
    const clears = event.key === 'Escape' && query !== '';

    if (clears) {
      event.preventDefault();
      search('');
    }
  };

  /** Up, Down, Home and End move through the list, stopping at its ends. */
  const onListKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const links = [...event.currentTarget.querySelectorAll('a')];
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    const to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: links.length - 1 }[event.key];
    /** Not on a link, or not a key that moves. */
    const staysPut = at < 0 || to === undefined;

    if (staysPut) {
      return;
    }

    event.preventDefault();
    links[Math.max(0, Math.min(to, links.length - 1))]?.focus();
  };

  /** Runs a search, and highlights its first result: the one Enter opens. */
  const search = (text: string) => {
    setQuery(text);
    setStopSlug(null);

    if (!text) {
      setCursor({ at: 0, scrolled: 0 });
    }
  };

  useEffect(() => {
    warmedUp = true;
  }, []);

  return (
    <div className={warmUp ? `${styles.terminal} ${styles.warmUp}` : styles.terminal}>
      <form
        role="search"
        onSubmit={(event) => {
          const firstMatch = found[0];
          const opensMatch = query.trim() !== '' && firstMatch !== undefined;

          event.preventDefault();

          if (opensMatch) {
            void navigate(pathOf(firstMatch));
          }
        }}
      >
        <label className={styles.search} data-tour="search">
          <span className={styles.prompt}>
            Find <span aria-hidden="true">▶</span>
          </span>
          <span className={styles.fieldBox}>
            <input
              ref={searchRef}
              className={styles.field}
              type="text"
              inputMode="search"
              enterKeyHint="go"
              autoComplete="off"
              spellCheck={false}
              aria-label="Find a case"
              placeholder={PLACEHOLDER}
              value={query}
              onChange={(event) => {
                placeCursor(event.target);
                search(event.target.value);
              }}
              onSelect={(event) => placeCursor(event.currentTarget)}
              onScroll={(event) => placeCursor(event.currentTarget)}
              onKeyDown={onSearchKeyDown}
            />
            {cursor && (
              /* The key restarts the blink on every move, so the cursor stays solid while typing. */
              <span
                key={cursor.at}
                className={styles.cursor}
                style={{ left: `calc(${cursor.at}ch - ${cursor.scrolled}px)` }}
                aria-hidden="true"
              >
                {(query || PLACEHOLDER).charAt(cursor.at)}
              </span>
            )}
          </span>
        </label>
      </form>

      <div className={styles.list} onKeyDown={onListKeyDown} data-tour="list">
        {groupByYear(found).map(({ year, episodes: inYear }) => (
          <section key={year} aria-labelledby={`year-${year}`}>
            <h2 id={`year-${year}`} className={styles.year}>
              {year}
            </h2>
            <ul className={styles.rows}>
              {inYear.map((bundle) => {
                const { slug, title, publishedAt } = bundle.episode;

                return (
                  <li key={slug}>
                    <Link
                      className={
                        slug === pointedSlug ? `${styles.row} ${styles.pointed}` : styles.row
                      }
                      to={pathOf(bundle)}
                      tabIndex={bundle === stop ? 0 : -1}
                      onFocus={() => {
                        setFocusedSlug(slug);
                        setStopSlug(slug);
                      }}
                      onBlur={() => setFocusedSlug(null)}
                      onMouseMove={() => setPointedSlug(slug)}
                      onMouseLeave={() => setPointedSlug(null)}
                    >
                      <span className={styles.title}>{title}</span>{' '}
                      <time className={styles.date} dateTime={publishedAt}>
                        {formatMonthDay(publishedAt, config.display.dateLocale)}
                      </time>{' '}
                      <span className={styles.rowDetails}>{detailsOf(bundle)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {found.length === 0 && (
          <p className={styles.none}>{query.trim() ? 'No case matches that.' : 'No boards yet.'}</p>
        )}
      </div>

      {/* A copy of the shown link's own details (or the count), so screen readers skip it. */}
      <p className={styles.details} aria-hidden="true">
        {shown ? (
          <>
            <span>{formatPaddedDate(shown.episode.publishedAt, config.display.dateLocale)}</span>
            <span>{detailsOf(shown)}</span>
          </>
        ) : (
          <span className={styles.date}>
            {found.length} {found.length === 1 ? 'case' : 'cases'} on file
          </span>
        )}
      </p>

      {/* Says how many cases a search found. */}
      <p className={styles.visuallyHidden} role="status">
        {query.trim() && `${found.length} ${found.length === 1 ? 'case' : 'cases'} found`}
      </p>
    </div>
  );
}
