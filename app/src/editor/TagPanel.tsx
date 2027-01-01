/**
 * The top of the editor's side panel in tag mode: the keys for adding cues while the episode
 * plays, and the selected cue, with what can be done to it (remove it, or move its time).
 */
import config from '../../../redstring.config.json';
import type { Cue } from '../data/types.generated.ts';
import { describeCue, formatCueTime, type CueStatus, type ReviewAction } from './review.ts';
import styles from './editor.module.css';

/** Props for {@link TagPanel}. */
export interface TagPanelProps {
  /** The selected cue, or `undefined` when none is. */
  cue: Cue | undefined;
  /** How the selected cue stands. */
  status: CueStatus | undefined;
  /** True while a new string's cards are being chosen. */
  connecting: boolean;
  /** Card titles by evidence ID. */
  titles: ReadonlyMap<string, string>;
  /** Opens the card picker for a pin now. */
  onPin: () => void;
  /** Starts a string now. */
  onConnect: () => void;
  /** Plays or pauses the episode. */
  onPlayPause: () => void;
  /** Does something to the review. */
  onAction: (action: ReviewAction) => void;
}

/** How far the arrow keys move a cue's time. */
const { nudgeSec, bigNudgeSec } = config.editor;

/** The keys, and the selected cue. */
export function TagPanel(props: TagPanelProps) {
  const { cue, status, connecting, titles, onPin, onConnect, onPlayPause, onAction } = props;

  return (
    <section className={styles.panel} aria-label="Tag">
      <h2 className={styles.panelHeading}>Add at this moment</h2>
      <div className={styles.keys}>
        <button type="button" className={styles.key} onClick={onPin}>
          <kbd>P</kbd> Pin a card now
        </button>
        <button type="button" className={styles.key} aria-pressed={connecting} onClick={onConnect}>
          <kbd>C</kbd> Connect two
        </button>
        <button type="button" className={styles.key} onClick={onPlayPause}>
          <kbd>Space</kbd> Play / pause
        </button>
      </div>

      <h2 className={`${styles.panelHeading} ${styles.panelHeadingGap}`}>Selected cue</h2>
      {cue ? (
        <>
          <p className={styles.big}>{describeCue(cue, titles)}</p>
          <p className={styles.meta}>
            at <b>{formatCueTime(cue.t)}</b>
            {status === 'rejected' && ' · removed'}
          </p>
          <div className={styles.keys}>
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
                <kbd>Del</kbd> Remove cue
              </button>
            )}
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
        </>
      ) : (
        <p className={styles.meta}>Select a cue in the list to move or remove it.</p>
      )}
    </section>
  );
}
