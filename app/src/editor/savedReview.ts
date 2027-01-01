/**
 * Keeps a review session in the browser's storage, so reloading the editor loses nothing.
 *
 * A saved session belongs to the cues.json and evidence.json it started from. If either has
 * changed since (say, after exporting and committing), the saved session is dropped and a new
 * one starts.
 */
import type { Cue, Evidence } from '../data/types.generated.ts';
import { formatCueFile, type ReviewSession } from './review.ts';

/** What's kept for one episode. */
interface SavedReview {
  /** The cues.json the session started from, as formatted by `formatCueFile`. */
  base: string;
  /** The evidence.json the session started from, as JSON text. */
  evidenceBase: string;
  /** The session. */
  session: ReviewSession;
}

/** A saved review as it may come back: sessions from before tag mode lack some fields. */
type StoredReview = Omit<SavedReview, 'evidenceBase' | 'session'> & {
  /** Missing in sessions saved before cards could be added or moved. */
  evidenceBase?: string;
  /** The session, perhaps without `added` (before tag mode) or `evidence` (before cards). */
  session: Omit<ReviewSession, 'added' | 'evidence'> &
    Partial<Pick<ReviewSession, 'added' | 'evidence'>>;
};

/**
 * The storage key for an episode's review.
 *
 * @param slug The episode.
 */
function storageKey(slug: string): string {
  return `redstring:editor:${slug}`;
}

/**
 * The saved review for an episode, if it started from these files.
 *
 * @param slug The episode.
 * @param cues The episode's cues.json as it is now.
 * @param evidence The episode's evidence.json as it is now.
 */
export function loadReview(
  slug: string,
  cues: readonly Cue[],
  evidence: readonly Evidence[],
): ReviewSession | null {
  const text = readStorage(storageKey(slug));

  if (text === null) {
    return null;
  }

  try {
    const saved = JSON.parse(text) as StoredReview;
    const sameCues = saved.base === formatCueFile(cues);
    /* Sessions from before cards could change started from the evidence.json there is now. */
    const sameEvidence =
      saved.evidenceBase === undefined || saved.evidenceBase === JSON.stringify(evidence);

    if (!sameCues || !sameEvidence) {
      return null;
    }

    return {
      ...saved.session,
      added: saved.session.added ?? [],
      evidence: saved.session.evidence ?? [...evidence],
    };
  } catch {
    return null;
  }
}

/**
 * Saves an episode's review.
 *
 * @param slug The episode.
 * @param cues The episode's cues.json the session started from.
 * @param evidence The episode's evidence.json the session started from.
 * @param session The session.
 */
export function saveReview(
  slug: string,
  cues: readonly Cue[],
  evidence: readonly Evidence[],
  session: ReviewSession,
): void {
  const saved: SavedReview = {
    base: formatCueFile(cues),
    evidenceBase: JSON.stringify(evidence),
    session,
  };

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
