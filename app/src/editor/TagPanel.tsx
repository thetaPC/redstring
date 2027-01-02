/**
 * The top of the editor's side panel in tag mode: the keys for adding cues while the episode
 * plays, the card picked on the board (to move it with the keys), and the selected cue, with
 * what can be done to it (remove it, or move its time).
 */
import config from '../../../redstring.config.json';
import type { Cue, Evidence } from '../data/types.generated.ts';
import type { CardMove } from './useCardMove.ts';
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
  /** The card picked on the board, if one is. */
  pickedCard: Evidence | undefined;
  /** The card being moved with the keys, or `null`. */
  move: CardMove | null;
  /** Starts moving the picked card with the keys. */
  onBeginMove: () => void;
  /** Leaves the card being moved where it is. */
  onPlace: () => void;
  /** Puts the card being moved back where it was. */
  onPutBack: () => void;
}

/** Props for {@link PickedCard}. */
interface PickedCardProps {
  /** The card picked on the board, if one is. */
  card: Evidence | undefined;
  /** The card being moved with the keys, or `null`. */
  move: CardMove | null;
  /** Card titles by evidence ID. */
  titles: ReadonlyMap<string, string>;
  /** Starts moving the picked card. */
  onBeginMove: () => void;
  /** Leaves the card where it is. */
  onPlace: () => void;
  /** Puts the card back. */
  onPutBack: () => void;
}

/** How far the keys move and tilt a card. */
const { moveStep, bigMoveStep, tiltStep, bigTiltStep } = config.editor;

/** The card picked on the board, and moving it with the keys. */
function PickedCard({ card, move, titles, onBeginMove, onPlace, onPutBack }: PickedCardProps) {
  if (move) {
    const { x, y, rotate = 0 } = move.board;

    return (
      <>
        <p className={styles.big} role="status">
          Moving: {titles.get(move.id) ?? move.id}, x {x} · y {y} · tilt {rotate}°
        </p>
        <p className={styles.meta}>
          <kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> move it {moveStep} (with <kbd>⇧</kbd>:{' '}
          {bigMoveStep}), <kbd>[</kbd> <kbd>]</kbd> tilt it {tiltStep}° (with <kbd>⇧</kbd>:{' '}
          {bigTiltStep}°).
        </p>
        <div className={styles.keys}>
          <button type="button" className={styles.accept} onClick={onPlace}>
            <kbd>Enter</kbd> Place it
          </button>
          <button type="button" className={styles.key} onClick={onPutBack}>
            <kbd>Esc</kbd> Put it back
          </button>
        </div>
      </>
    );
  }

  if (!card) {
    return (
      <p className={styles.meta}>
        Select a card on the board to move it with the keys, or drag it.
      </p>
    );
  }

  return (
    <>
      <p className={styles.big}>{card.title}</p>
      <div className={styles.keys}>
        <button type="button" className={styles.key} onClick={onBeginMove}>
          <kbd>M</kbd> Move with the keys
        </button>
      </div>
    </>
  );
}

/** How far the arrow keys move a cue's time. */
const { nudgeSec, bigNudgeSec } = config.editor;

/** The keys, and the selected cue. */
export function TagPanel(props: TagPanelProps) {
  const { cue, status, connecting, titles, onPin, onConnect, onPlayPause, onAction } = props;
  const { pickedCard, move, onBeginMove, onPlace, onPutBack } = props;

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

      <h2 className={`${styles.panelHeading} ${styles.panelHeadingGap}`}>Picked card</h2>
      <PickedCard
        card={pickedCard}
        move={move}
        titles={titles}
        onBeginMove={onBeginMove}
        onPlace={onPlace}
        onPutBack={onPutBack}
      />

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
