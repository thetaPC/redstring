/**
 * Tag mode's "Pin at 41:07.3": choose the card the hosts just brought up. It lists the cards
 * not on the board yet at that moment: ones no cue pins, and ones pinned later (choosing one
 * of those moves its pin here). Type to narrow the list; Enter pins the first card left, or
 * ↓ moves into the list.
 *
 * A native modal `<dialog>`: it keeps focus inside, Esc cancels, and the editor's keys are
 * left alone while it's open.
 */
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { Evidence } from '../data/types.generated.ts';
import { formatCueTime } from './review.ts';
import styles from './editor.module.css';

/** A card that can be pinned now. */
export interface PinChoice {
  /** The card. */
  item: Evidence;
  /** When a later cue pins it, in seconds, or `undefined` if none does. */
  pinnedAt: number | undefined;
}

/** Props for {@link PinPicker}. */
export interface PinPickerProps {
  /** The moment to pin at, in seconds. */
  t: number;
  /** The cards that can be pinned then, in the order to list them. */
  choices: readonly PinChoice[];
  /** Pins a card. */
  onChoose: (choice: PinChoice) => void;
  /** Pins nothing. */
  onCancel: () => void;
}

/**
 * Whether a card matches what was typed: every word in its title or ID, case ignored.
 *
 * @param item The card.
 * @param query What was typed.
 */
function matches(item: Evidence, query: string): boolean {
  const text = `${item.title} ${item.id}`.toLowerCase();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);

  return words.every((word) => text.includes(word));
}

/** The card picker for a new pin. */
export function PinPicker({ t, choices, onChoose, onCancel }: PinPickerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState('');
  const headingId = useId();
  const shown = useMemo(
    () => choices.filter((choice) => matches(choice.item, query)),
    [choices, query],
  );

  /* Open as a modal as soon as it's shown, with focus in the search box. */
  useEffect(() => {
    const dialog = dialogRef.current;
    const canOpen = dialog != null && !dialog.open;

    if (canOpen) {
      dialog.showModal();
    }

    inputRef.current?.focus();
  }, []);

  /** Enter in the search box pins the first card left; ↓ moves into the list. */
  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    const first = shown[0];

    if (event.key === 'Enter' && first) {
      event.preventDefault();
      onChoose(first);
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      listRef.current?.querySelector('button')?.focus();
    }
  };

  /** ↑ and ↓ move through the list; ↑ from the top goes back to the search box. */
  const onListKey = (event: KeyboardEvent<HTMLUListElement>) => {
    const buttons = [...(listRef.current?.querySelectorAll('button') ?? [])];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];

    if (step === undefined) {
      return;
    }

    event.preventDefault();

    const next = buttons[index + step];

    if (next) {
      next.focus();
    } else if (step < 0) {
      dialogRef.current?.querySelector('input')?.focus();
    }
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
      <h2 id={headingId} className={styles.dialogHeading}>
        Pin at {formatCueTime(t)}
      </h2>
      <input
        ref={inputRef}
        className={styles.search}
        type="search"
        placeholder="Find a card…"
        aria-label="Find a card"
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
        onKeyDown={onSearchKey}
      />
      {shown.length === 0 ? (
        <p className={styles.dialogText}>
          {choices.length === 0 ? 'Every card is on the board by now.' : 'No card matches.'}
        </p>
      ) : (
        <ul ref={listRef} className={styles.choices} aria-label="Cards" onKeyDown={onListKey}>
          {shown.map((choice) => (
            <li key={choice.item.id}>
              <button type="button" className={styles.choice} onClick={() => onChoose(choice)}>
                {choice.item.title}
                <span className={styles.choiceNote}>
                  {choice.pinnedAt === undefined
                    ? 'not pinned yet'
                    : `pinned at ${formatCueTime(choice.pinnedAt)}: moves here`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.dialogButtons}>
        <button type="button" className={styles.ghostButton} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </dialog>
  );
}
