/**
 * Searching the home page's episode list, and grouping it by year. Pure functions, so the
 * rules can be tested without the page.
 */
import type { Episode } from './types.generated.ts';

/** The parts of an episode's bundle these functions read. */
export interface Searchable {
  /** The episode's title and publish date. */
  episode: Pick<Episode, 'title' | 'publishedAt'>;
}

/** The episodes first published in one year. */
export interface EpisodeYear<T extends Searchable> {
  /** The year, e.g. `2020`. */
  year: string;
  /** Its episodes, in the order they were given. */
  episodes: T[];
}

/** Lower-cases text and drops accents and curly quotes, so typing plain letters finds it. */
function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[’‘]/g, "'")
    .toLowerCase();
}

/**
 * Finds the episodes matching a search. Every word typed has to be somewhere in the title or
 * the publish date (`yyyy-mm-dd`), in any order, so "pills lake" and "2020" both work.
 *
 * @param all The episodes to search.
 * @param query What was typed. Blank matches everything.
 */
export function searchEpisodes<T extends Searchable>(all: T[], query: string): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean);

  return all.filter(({ episode }) => {
    const text = `${plain(episode.title)} ${episode.publishedAt}`;

    return words.every((word) => text.includes(word));
  });
}

/**
 * Splits a list sorted by date into years, keeping its order.
 *
 * @param sorted Episodes sorted by `publishedAt`, either way round.
 */
export function groupByYear<T extends Searchable>(sorted: T[]): EpisodeYear<T>[] {
  const years: EpisodeYear<T>[] = [];

  for (const bundle of sorted) {
    const year = bundle.episode.publishedAt.slice(0, 4);
    const last = years.at(-1);

    if (last?.year === year) {
      last.episodes.push(bundle);
    } else {
      years.push({ year, episodes: [bundle] });
    }
  }

  return years;
}
