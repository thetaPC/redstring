/**
 * Tag mode's last step for a new string: its label, shown at the middle of the string. The
 * label is optional and can be up to `cues.connectLabelMaxLength` characters. Enter adds the
 * string, Esc cancels.
 *
 * A native modal `<dialog>`, like the pin picker.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import config from '../../../redstring.config.json';
import { formatCueTime } from './review.ts';
import styles from './editor.module.css';

/** The longest a string's label may be. */
const LABEL_MAX = config.cues.connectLabelMaxLength;

/** Props for {@link StringDialog}. */
export interface StringDialogProps {
  /** The moment the string appears, in seconds. */
  t: number;
  /** The title of the card it starts from. */
  fromTitle: string;
  /** The title of the card it goes to. */
  toTitle: string;
  /** Adds the string; `label` is trimmed, and empty means none. */
  onAdd: (label: string) => void;
  /** Adds nothing. */
  onCancel: () => void;
}

/** The label step for a new string. */
export function StringDialog({ t, fromTitle, toTitle, onAdd, onCancel }: StringDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [label, setLabel] = useState('');
  const headingId = useId();
  const counterId = useId();

  /* Open as a modal as soon as it's shown, with focus in the label. */
  useEffect(() => {
    const dialog = dialogRef.current;
    const canOpen = dialog != null && !dialog.open;

    if (canOpen) {
      dialog.showModal();
    }

    inputRef.current?.focus();
  }, []);

  /** Enter or "Add string". */
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onAdd(label.trim());
  };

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
      <form onSubmit={submit}>
        <h2 id={headingId} className={styles.dialogHeading}>
          String at {formatCueTime(t)}
        </h2>
        <p className={styles.dialogText}>
          {fromTitle} → {toTitle}
        </p>
        <label className={styles.field}>
          Label (optional)
          <input
            ref={inputRef}
            className={styles.search}
            value={label}
            maxLength={LABEL_MAX}
            placeholder="What joins them, in a few words"
            aria-describedby={counterId}
            onChange={(event) => setLabel(event.currentTarget.value)}
          />
        </label>
        <p id={counterId} className={styles.dialogNote}>
          {label.length} of {LABEL_MAX} characters
        </p>
        <div className={styles.dialogButtons}>
          <button type="button" className={styles.ghostButton} onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className={styles.button}>
            Add string
          </button>
        </div>
      </form>
    </dialog>
  );
}
