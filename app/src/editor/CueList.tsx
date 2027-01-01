/**
 * Every cue in time order, with how each stands: ✓ accepted, ✗ rejected, ○ not checked yet,
 * ↷ skipped, + added in tag mode. The current cue is marked and kept in view. Select a cue to
 * check it.
 * A cue that would break the board says why under it.
 */
import { useEffect, useRef } from 'react';
import type { Cue } from '../data/types.generated.ts';
import {
  describeCue,
  formatCueTime,
  statusOf,
  type CueProblem,
  type CueStatus,
  type ReviewSession,
} from './review.ts';
import styles from './editor.module.css';

/** The mark for each status, and its name for screen readers. */
const MARK: Record<CueStatus, { symbol: string; name: string }> = {
  accepted: { symbol: '✓', name: 'accepted' },
  rejected: { symbol: '✗', name: 'rejected' },
  skipped: { symbol: '↷', name: 'skipped' },
  unchecked: { symbol: '○', name: 'not checked' },
};

/** The mark for a cue added in tag mode (unless it was rejected since). */
const ADDED_MARK = { symbol: '+', name: 'added' };

/** Props for {@link CueList}. */
export interface CueListProps {
  /** The review session. */
  session: ReviewSession;
  /** Problems with the cues kept, by cue ID. */
  problems: ReadonlyMap<string, CueProblem>;
  /** Card titles by evidence ID. */
  titles: ReadonlyMap<string, string>;
  /** Makes a cue the current one. */
  onSelect: (cue: Cue) => void;
}

/** The list of cues. */
export function CueList({ session, problems, titles, onSelect }: CueListProps) {
  const currentRef = useRef<HTMLButtonElement>(null);

  /* Keep the current cue in view as the review moves on. */
  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [session.currentId]);

  return (
    <ol className={styles.list} aria-label="Cues">
      {session.cues.map((cue) => {
        const status = statusOf(session, cue);
        const current = cue.id === session.currentId;
        const problem = problems.get(cue.id);
        const added = status !== 'rejected' && session.added.includes(cue.id);
        const mark = added ? ADDED_MARK : MARK[status];

        return (
          <li key={cue.id}>
            <button
              type="button"
              ref={current ? currentRef : undefined}
              className={styles.row}
              data-status={status}
              data-problem={problem ? 'yes' : undefined}
              data-added={added ? 'yes' : undefined}
              aria-current={current ? 'true' : undefined}
              onClick={() => onSelect(cue)}
            >
              <span className={styles.mark} aria-label={mark.name}>
                {mark.symbol}
              </span>
              <span className={styles.rowTime}>{formatCueTime(cue.t)}</span>
              <span className={styles.rowText}>{describeCue(cue, titles)}</span>
              {problem && <span className={styles.rowProblem}>{problem.message}</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
