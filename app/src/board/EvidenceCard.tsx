/**
 * One evidence card on the board, face down or face up.
 *
 * Face down (the hosts haven't reached the item yet): a white card with a black question
 * mark. Nothing about the item (title, caption, image) is in the page, only where its card
 * is and how big it is (spoiler-safe). It is hidden from screen readers and can't be
 * focused, since there is nothing to read or open yet.
 *
 * Face up: images (photos, documents, maps, clippings, locations) look like Polaroids;
 * notes look like typed index cards; people look like case-file tags. Face-up cards are
 * buttons: they can be reached with Tab and opened with Enter, Space or a click.
 *
 * When an item is pinned while the board is open, its card turns over in 3D (see reveal.ts
 * for the whole sequence, including the pin being pulled out first). Every card hangs from a pushpin near its top edge (drawn by
 * {@link StringLayer}) and is tilted around it.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Evidence } from '../data/types.generated.ts';
import styles from './board.module.css';
import { cardElementId } from './ids.ts';
import { FLIP_FROM_EDGE, FLIP_TO_EDGE, type RevealTiming } from './reveal.ts';

/** Props for {@link EvidenceCard}. */
export interface EvidenceCardProps {
  /** The evidence item. Its content is only rendered once `revealed` is true. */
  item: Evidence;
  /** False while the item is still to come: the card lies face down. */
  revealed: boolean;
  /** URL of the item's image, or `undefined` for cards without one. */
  imageUrl: string | undefined;
  /** Card width in board units: the item's own width or its type's default. */
  width: number;
  /** Card height in board units: the item's own height or its type's default. */
  height: number;
  /** Distance from the card's top edge to its pin, from the config. */
  pinOffset: number;
  /** How long each step of the reveal takes. `null` turns over instantly (reduced motion). */
  timing: RevealTiming | null;
  /** True while the hosts are showing this item: the card glows and invites a click. */
  highlighted: boolean;
  /** Called when a face-up card is clicked or activated with the keyboard. */
  onOpen: (item: Evidence) => void;
  /** Called when a face-up card gets keyboard focus, so the board can bring it into view. */
  onKeyboardFocus: (item: Evidence) => void;
}

/** Card styles by evidence type. Types not listed here use the Polaroid style. */
const VARIANT: Partial<Record<Evidence['type'], string>> = {
  note: styles.noteCard,
  person: styles.personCard,
  document: styles.paperCard,
  clipping: styles.paperCard,
};

/** One card, positioned and tilted from its `board` placement. */
export function EvidenceCard(props: EvidenceCardProps) {
  const { item, revealed, imageUrl, width, height, pinOffset, timing, highlighted } = props;
  /*
   * `turning` is true from the moment the item is pinned until the card is edge-on. The
   * face only appears after that, so it is never seen early. Cards already face up when
   * the board opens start face up, so opening mid-episode doesn't turn every card at once.
   * (Updating state while rendering when a prop changes is React's recommended pattern.)
   */
  const [previousRevealed, setPreviousRevealed] = useState(revealed);
  const [turning, setTurning] = useState(false);
  if (revealed !== previousRevealed) {
    setPreviousRevealed(revealed);
    setTurning(revealed && timing !== null && supportsWebAnimations());
  }
  const faceUp = revealed && !turning;
  const flipperRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const flipper = flipperRef.current;
    if (!turning || !timing || !flipper) return;
    const half = timing.flipMs / 2;
    /* Wait for the pin to come out, then turn to edge-on, still showing the back. */
    const toEdge = flipper.animate(FLIP_TO_EDGE, {
      duration: half,
      delay: timing.pinOutMs,
      easing: 'ease-in',
      fill: 'forwards',
    });
    let atEdge = false;
    toEdge.finished
      .then(() => {
        atEdge = true;
        /* Turn the rest of the way, swapping to the face while edge-on (invisible). */
        flipper
          .animate(FLIP_FROM_EDGE, { duration: half, easing: 'ease-out' })
          .finished.catch(() => {
            /* Cancelled when the card is removed; nothing to do. */
          });
        toEdge.cancel();
        flushSync(() => setTurning(false));
      })
      .catch(() => {
        /* Cancelled: the card was removed or time jumped back. Nothing to do. */
      });
    return () => {
      if (!atEdge) toEdge.cancel();
    };
  }, [turning, timing]);

  return (
    <div
      className={styles.cardSlot}
      data-testid={revealed ? undefined : 'hidden-card'}
      aria-hidden={revealed ? undefined : true}
      style={{
        left: item.board.x,
        top: item.board.y,
        width,
        height,
        transform: `rotate(${item.board.rotate ?? 0}deg)`,
        /* Tilt around the pin, so the pin and its strings stay put. */
        transformOrigin: `50% ${pinOffset}px`,
      }}
    >
      {/* Turned around its vertical axis during the reveal; the slot adds perspective. */}
      <div ref={flipperRef} className={styles.flipper}>
        {faceUp ? (
          <CardFront
            item={item}
            imageUrl={imageUrl}
            highlighted={highlighted}
            onOpen={props.onOpen}
            onKeyboardFocus={props.onKeyboardFocus}
          />
        ) : (
          <div className={`${styles.face} ${styles.cardBack}`} aria-hidden="true">
            ?
          </div>
        )}
      </div>
      {highlighted && faceUp && (
        <span className={styles.viewTag} aria-hidden="true">
          Click to view
        </span>
      )}
    </div>
  );
}

/** Props for {@link CardFront}. */
interface CardFrontProps {
  /** The evidence item to show. */
  item: Evidence;
  /** URL of the item's image, or `undefined` for cards without one. */
  imageUrl: string | undefined;
  /** True while the hosts are showing this item. */
  highlighted: boolean;
  /** Called when the card is clicked or activated with the keyboard. */
  onOpen: (item: Evidence) => void;
  /** Called when the card gets keyboard focus. */
  onKeyboardFocus: (item: Evidence) => void;
}

/** The face of a card: a button showing the item's image or text. */
function CardFront({ item, imageUrl, highlighted, onOpen, onKeyboardFocus }: CardFrontProps) {
  const className = [
    styles.face,
    styles.card,
    VARIANT[item.type] ?? styles.photoCard,
    highlighted && styles.highlighted,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      id={cardElementId(item.id)}
      className={className}
      aria-label={highlighted ? `${item.title} (being shown now, open to view)` : item.title}
      onClick={() => onOpen(item)}
      onFocus={(event) => {
        /* Only for keyboard focus: clicking a card already shows it. */
        if (matchesFocusVisible(event.currentTarget)) onKeyboardFocus(item);
      }}
    >
      {imageUrl && <img className={styles.cardImage} src={imageUrl} alt={item.alt ?? ''} />}
      <span className={styles.cardTitle}>{item.title}</span>
      {!imageUrl && item.caption && <span className={styles.cardCaption}>{item.caption}</span>}
    </button>
  );
}

/** True if the element has keyboard focus (`:focus-visible`), false for mouse focus. */
function matchesFocusVisible(element: Element): boolean {
  try {
    return element.matches(':focus-visible');
  } catch {
    /* Very old browsers don't know the selector; treat focus as keyboard focus. */
    return true;
  }
}

/** True if the browser supports the Web Animations API (simulated test browsers may not). */
function supportsWebAnimations(): boolean {
  return typeof document !== 'undefined' && typeof document.body?.animate === 'function';
}
