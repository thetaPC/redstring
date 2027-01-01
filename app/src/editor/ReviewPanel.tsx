/**
 * The top of the editor's side panel in review mode: the cue being checked, the buttons that
 * decide it (each with its key), and how far the review has got.
 */
import config from '../../../redstring.config.json';
import type { Cue } from '../data/types.generated.ts';
import { describeCue, formatCueTime, type CueStatus, type ReviewAction } from './review.ts';
import styles from './editor.module.css';

/** Props for {@link ReviewPanel}. */
export interface ReviewPanelProps {
  /** The cue being checked, or `undefined` when none are left. */
  cue: Cue | undefined;
  /** How the cue stands. */
  status: CueStatus | undefined;
  /** Where it comes in the list, from 1. */
  position: number;
  /** How many cues there are. */
  total: number;
  /** How many cues stand each way. */
  counts: Record<CueStatus, number>;
  /** Card titles by evidence ID. */
  titles: ReadonlyMap<string, string>;
  /** Does something to the review. */
  onAction: (action: ReviewAction) => void;
  /** Plays the cue's moment again. */
  onReplay: () => void;
}

/** How far the arrow keys move a cue's time. */
const { nudgeSec, bigNudgeSec } = config.editor;

/** The cue being checked and what to do with it. */
export function ReviewPanel(props: ReviewPanelProps) {
  const { cue, status, position, total, counts, titles, onAction, onReplay } = props;
  const decided = counts.accepted + counts.rejected;
  const done = decided === total;

  if (!cue) {
    return (
      <section className={styles.panel} aria-label="Review">
        <h2 className={styles.panelHeading}>Review</h2>
        <p className={styles.big}>{done ? 'Every cue is checked.' : 'Nothing to check.'}</p>
        <p className={styles.meta}>
          {counts.accepted} accepted · {counts.rejected} rejected. Export the cues, then set the
          episode's status to "reviewed" in episode.json.
        </p>
      </section>
    );
  }

  return (
    <section className={styles.panel} aria-label="Review">
      <h2 className={styles.panelHeading}>
        Now checking · {position} of {total}
      </h2>
      <p className={styles.big}>{describeCue(cue, titles)}</p>
      <p className={styles.meta}>
        at <b>{formatCueTime(cue.t)}</b>
        {status === 'accepted' && ' · accepted already'}
        {status === 'rejected' && ' · rejected'}
        {status === 'skipped' && ' · skipped before'}
      </p>

      <div className={styles.keys}>
        <button
          type="button"
          className={styles.accept}
          onClick={() => onAction({ type: 'accept' })}
        >
          <kbd>A</kbd> Accept
        </button>
        {status === 'rejected' ? (
          <button
            type="button"
            className={styles.key}
            onClick={() => onAction({ type: 'restore', id: cue.id })}
          >
            Keep it after all
          </button>
        ) : (
          <button
            type="button"
            className={styles.reject}
            onClick={() => onAction({ type: 'reject' })}
          >
            <kbd>R</kbd> Reject
          </button>
        )}
        <button type="button" className={styles.key} onClick={onReplay}>
          <kbd>Space</kbd> Play again
        </button>
        <button type="button" className={styles.key} onClick={() => onAction({ type: 'skip' })}>
          <kbd>S</kbd> Skip for now
        </button>
      </div>

      <div className={styles.nudges} role="group" aria-label="Move the cue's time">
        <button type="button" onClick={() => onAction({ type: 'nudge', bySec: -bigNudgeSec })}>
          <kbd>⇧←</kbd> −{bigNudgeSec} s
        </button>
        <button type="button" onClick={() => onAction({ type: 'nudge', bySec: -nudgeSec })}>
          <kbd>←</kbd> −{nudgeSec} s
        </button>
        <button type="button" onClick={() => onAction({ type: 'nudge', bySec: nudgeSec })}>
          <kbd>→</kbd> +{nudgeSec} s
        </button>
        <button type="button" onClick={() => onAction({ type: 'nudge', bySec: bigNudgeSec })}>
          <kbd>⇧→</kbd> +{bigNudgeSec} s
        </button>
      </div>

      <progress className={styles.progress} max={total} value={decided} aria-label="Cues checked" />
      <p className={styles.meta}>
        {counts.accepted} accepted · {counts.rejected} rejected ·{' '}
        {counts.unchecked + counts.skipped} to go
      </p>
    </section>
  );
}
