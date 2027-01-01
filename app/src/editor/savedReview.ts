/**
 * Keeps a review session in the browser's storage, so reloading the editor loses nothing.
 *
 * A saved session belongs to the cues.json it started from. If that file has changed since
 * (say, after exporting and committing), the saved session is dropped and a new one starts.
 */
import type { Cue } from '../data/types.generated.ts';
import { formatCueFile, type ReviewSession } from './review.ts';

/** What's kept for one episode. */
interface SavedReview {
  /** The cues.json the session started from, as formatted by `formatCueFile`. */
  base: string;
  /** The session. */
  session: ReviewSession;
}

/**
 * The storage key for an episode's review.
 *
 * @param slug The episode.
 */
function storageKey(slug: string): string {
  return `redstring:editor:${slug}`;
}

/**
 * The saved review for an episode, if it started from these cues.
 *
 * @param slug The episode.
 * @param cues The episode's cues.json as it is now.
 */
export function loadReview(slug: string, cues: readonly Cue[]): ReviewSession | null {
  const text = readStorage(storageKey(slug));

  if (text === null) {
    return null;
  }

  try {
    /* Sessions saved before tag mode have no `added`. */
    const saved = JSON.parse(text) as SavedReview & {
      session: Partial<Pick<ReviewSession, 'added'>>;
    };
    const sameBase = saved.base === formatCueFile(cues);

    if (!sameBase) {
      return null;
    }

    return { ...saved.session, added: saved.session.added ?? [] };
  } catch {
    return null;
  }
}

/**
 * Saves an episode's review.
 *
 * @param slug The episode.
 * @param cues The episode's cues.json the session started from.
 * @param session The session.
 */
export function saveReview(slug: string, cues: readonly Cue[], session: ReviewSession): void {
  const saved: SavedReview = { base: formatCueFile(cues), session };

  try {
    window.localStorage.setItem(storageKey(slug), JSON.stringify(saved));
  } catch {
    /* Storage full or turned off: the session still works, it just isn't kept. */
  }
}

/**
 * Forgets an episode's saved review.
 *
 * @param slug The episode.
 */
export function clearReview(slug: string): void {
  try {
    window.localStorage.removeItem(storageKey(slug));
  } catch {
    /* Nothing to clear. */
  }
}

/** Reads a storage key, or `null` if it's empty or storage is turned off. */
function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
