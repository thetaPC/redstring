/**
 * Asks before rejecting a pin also rejects the cues that need its card: the strings to it and
 * the focus on it. It lists them, so it's clear what goes. "Don't ask me again" turns the
 * question off for every episode (it comes back from "How it works").
 *
 * A native modal `<dialog>`: it keeps focus inside, Esc cancels, and the review's keys are
 * left alone while it's open. "Reject them all" has focus first, so Enter confirms.
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { Cue } from '../data/types.generated.ts';
import { describeCue } from './review.ts';
import styles from './editor.module.css';

/** Props for {@link RejectPinDialog}. */
export interface RejectPinDialogProps {
  /** The pin being rejected. */
  pin: Cue;
  /** The other cues that would be rejected with it. */
  others: readonly Cue[];
  /** Card titles by evidence ID. */
  titles: ReadonlyMap<string, string>;
  /** Rejects them all; `dontAskAgain` is true if the box was ticked. */
  onConfirm: (dontAskAgain: boolean) => void;
  /** Keeps everything as it was. */
  onCancel: () => void;
}

/** The question before a pin's strings are rejected with it. */
export function RejectPinDialog(props: RejectPinDialogProps) {
  const { pin, others, titles, onConfirm, onCancel } = props;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const [dontAskAgain, setDontAskAgain] = useState(false);
  const headingId = useId();
  const title = pin.action === 'pin' ? (titles.get(pin.evidence) ?? pin.evidence) : '';
  const count = others.length === 1 ? '1 other cue' : `${others.length} other cues`;

  /*
   * Open as a modal as soon as it's shown, then focus "Reject them all" (opening moves focus
   * to the first control, the checkbox).
   */
  useEffect(() => {
    const dialog = dialogRef.current;
    const canOpen = dialog != null && !dialog.open;

    if (canOpen) {
      dialog.showModal();
    }

    confirmRef.current?.focus();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 id={headingId} className={styles.dialogHeading}>
        Reject the pin for {title}?
      </h2>
      <p className={styles.dialogText}>
        Without its pin the card never turns over, so this also rejects {count} on it:
      </p>
      <ul className={styles.dialogList}>
        {others.map((cue) => (
          <li key={cue.id}>{describeCue(cue, titles)}</li>
        ))}
      </ul>
      <p className={styles.dialogNote}>
        You can still undo this later: choose Undo (⌘Z), or select a rejected cue in the list and
        choose "Keep it after all".
      </p>
      <label className={styles.dialogOption}>
        <input
          type="checkbox"
          checked={dontAskAgain}
          onChange={(event) => setDontAskAgain(event.currentTarget.checked)}
        />
        Don't ask me again
      </label>
      <div className={styles.dialogButtons}>
        <button type="button" className={styles.ghostButton} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          ref={confirmRef}
          className={styles.rejectAll}
          onClick={() => onConfirm(dontAskAgain)}
        >
          Reject them all
        </button>
      </div>
    </dialog>
  );
}
