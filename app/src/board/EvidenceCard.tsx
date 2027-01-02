/**
 * One evidence card on the board, face down or face up.
 *
 * Face down (the hosts haven't reached the item yet): a white card with a black question
 * mark. Nothing about the item (title, caption, image) is in the page, only where its card
 * is and how big it is (spoiler-safe). It is hidden from screen readers and can't be
 * focused, since there is nothing to read or open yet.
 *
 * Face up: photos, maps and locations look like Polaroids, unless the picture is an object
 * in its own right (a postcard, say: `photoStyle: "plain"`), which is pinned up as it is with
 * its title on a sticky note stuck to it. Documents are typed on plain paper, clippings on
 * newsprint; notes are handwritten sticky notes; people are typed index cards. Face-up cards are buttons: they can be reached with Tab and picked with
 * Enter, Space or a click. Picking a card picks out its strings; picking it again (or its
 * "O" key cap on its bottom-right corner, or pressing O) opens the lightbox. A picked or
 * focused card gets a sticky page flag with its number: the order items come up in.
 *
 * When an item is pinned while the board is open, its card turns over in 3D (see reveal.ts
 * for the whole sequence, including the pin being pulled out first). Every card hangs from
 * a pushpin near its top edge (drawn by {@link StringLayer}) and is tilted around it.
 */
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { flushSync } from 'react-dom';
import { animate } from 'motion';
import { motion } from 'motion/react';
import type { Evidence } from '../data/types.generated.ts';
import { needsImage } from '../data/evidence.ts';
import { ImagePlaceholder } from './ImagePlaceholder.tsx';
import { pickFor } from './variety.ts';
import config from '../../../redstring.config.json';
import styles from './board.module.css';
import { cardElementId, DRAGGABLE_CARD_CLASS } from './ids.ts';
import { FLIP_FROM_EDGE, FLIP_TO_EDGE, SPRING_BOUNCE, type RevealTiming } from './reveal.ts';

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
  /**
   * The item's number: its place in the order the episode brings items up, from 1. Shown on
   * the card's page flag while it's picked or focused.
   */
  number: number;
  /** Distance from the card's top edge to its pin, from the config. */
  pinOffset: number;
  /** How long each step of the reveal takes. `null` turns over instantly (reduced motion). */
  timing: RevealTiming | null;
  /**
   * How the card stands out while something is picked out: `selected` (the card the viewer
   * picked: a numbered page flag and the "O" key cap), `linked` (joined to what's picked: a glow), `faded`,
   * or `undefined` when nothing is picked out.
   */
  emphasis?: CardEmphasis;
  /** Called when a face-up card is clicked or activated with the keyboard. */
  onPick: (item: Evidence) => void;
  /** Called when the selected card's "O" key cap is clicked. */
  onOpen: (item: Evidence) => void;
  /** Called when a face-up card gets keyboard focus, so the board can pick it and bring it into view. */
  onKeyboardFocus: (item: Evidence) => void;
  /**
   * Given only while cards can be dragged (the editor's tag mode): called when a pointer goes
   * down on the card, face up or face down.
   */
  onDragStart?: (item: Evidence, event: PointerEvent<HTMLDivElement>) => void;
  /**
   * True in the editor: while face down the card can still be picked (clicked, or reached
   * with Tab), so its back is a button and screen readers hear it.
   */
  pickableFaceDown?: boolean;
}

/** How a card stands out while something on the board is picked out. */
export type CardEmphasis = 'selected' | 'linked' | 'faded';

/** Card styles by evidence type. Types not listed here are pictures (see {@link pictureStyle}). */
const VARIANT: Partial<Record<Evidence['type'], string>> = {
  note: styles.noteCard,
  person: styles.personCard,
  document: `${styles.paperCard} ${styles.documentCard}`,
  clipping: `${styles.paperCard} ${styles.clippingCard}`,
};

/**
 * The style of a picture card (photo, map or location): a Polaroid, or the picture alone
 * with a sticky note for its title.
 */
function pictureStyle(item: Evidence): string | undefined {
  return item.photoStyle === 'plain' ? styles.plainCard : styles.photoCard;
}

/** Class for each emphasis. */
const EMPHASIS: Record<CardEmphasis, string | undefined> = {
  selected: `${styles.linked} ${styles.selectedCard}`,
  linked: styles.linked,
  faded: styles.faded,
};

/** One card, positioned and tilted from its `board` placement. */
export function EvidenceCard(props: EvidenceCardProps) {
  const { item, revealed, imageUrl, width, height, pinOffset, timing, onDragStart } = props;
  const { pickableFaceDown } = props;
  const emphasisClass = props.emphasis ? EMPHASIS[props.emphasis] : undefined;
  const slotClass = [styles.cardSlot, emphasisClass, onDragStart ? DRAGGABLE_CARD_CLASS : undefined]
    .filter(Boolean)
    .join(' ');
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
  const hintId = useId();
  const flagId = useId();
  /* In the editor a face-down card can be picked too (see `pickableFaceDown`). */
  const pickable = faceUp || pickableFaceDown === true;
  const selected = props.emphasis === 'selected' && pickable;
  const describedBy = selected ? `${flagId} ${hintId}` : flagId;
  /** The card's back: a button where it can be picked face down, else just the picture. */
  const back = pickable ? (
    <CardBack
      item={item}
      describedBy={describedBy}
      selected={selected}
      onPick={props.onPick}
      onKeyboardFocus={props.onKeyboardFocus}
    />
  ) : (
    <div className={`${styles.face} ${styles.cardBack}`} aria-hidden="true">
      ?
    </div>
  );

  useLayoutEffect(() => {
    const flipper = flipperRef.current;

    if (!turning || !timing || !flipper) {
      return;
    }

    const half = timing.flipMs / 2000;
    /* Wait for the pin to come out, then turn to edge-on, still showing the back. */
    const toEdge = animate(flipper, FLIP_TO_EDGE, {
      duration: half,
      delay: timing.pinOutMs / 1000,
      ease: 'easeIn',
    });
    let stopped = false;
    let atEdge = false;

    toEdge.finished
      .then(() => {
        if (stopped) {
          return;
        }

        atEdge = true;
        /*
         * Swing the rest of the way on a spring, so the card settles with a small wobble.
         * The face goes in while the card is edge-on, where it can't be seen.
         */
        animate(flipper, FLIP_FROM_EDGE, {
          type: 'spring',
          bounce: SPRING_BOUNCE.card,
          duration: half * 2,
        });
        flushSync(() => setTurning(false));
      })
      .catch(() => {
        /* Stopped: the card was removed or time jumped back. Nothing to do. */
      });

    return () => {
      if (atEdge) {
        return;
      }

      stopped = true;
      toEdge.stop();
    };
  }, [turning, timing]);

  return (
    <div
      className={slotClass}
      onPointerDown={onDragStart ? (event) => onDragStart(item, event) : undefined}
      data-testid={revealed ? undefined : 'hidden-card'}
      aria-hidden={pickable || revealed ? undefined : true}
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
            describedBy={describedBy}
            selected={selected}
            onPick={props.onPick}
            onKeyboardFocus={props.onKeyboardFocus}
          />
        ) : (
          back
        )}
      </div>
      {/* Only once it can be picked: the number says where in the episode the item is. */}
      {pickable && (
        <span id={flagId} className={styles.flag} aria-hidden="true">
          {/* Read out with the card (it's the card's description), so it says what it is. */}
          <span className={styles.visuallyHidden}>Evidence number </span>
          <span className={styles.flagNumber}>{props.number}</span>
        </span>
      )}
      {selected && <OpenHint id={hintId} item={item} onOpen={props.onOpen} />}
    </div>
  );
}

/** Props for {@link OpenHint}. */
interface OpenHintProps {
  /** Element ID, so the card can point screen readers at it. */
  id: string;
  /** The selected item. */
  item: Evidence;
  /** Opens the lightbox. */
  onOpen: (item: Evidence) => void;
}

/** True for a picture shown plain, with its title on a sticky note (see {@link pictureStyle}). */
function hasStickyNote(item: Evidence): boolean {
  return !VARIANT[item.type] && item.photoStyle === 'plain';
}

/**
 * The key cap on a selected card's bottom-right corner: "O", the key that opens it (touch screens, with
 * no keys, show "Open" instead). On a plain picture it sits on the corner of the sticky
 * note instead, so it goes with the title. It pops in on a spring and can be clicked. Keyboard users
 * press O, or Enter on the card again, so it isn't a Tab stop.
 */
function OpenHint({ id, item, onOpen }: OpenHintProps) {
  return (
    <motion.button
      type="button"
      id={id}
      className={
        hasStickyNote(item) ? `${styles.openHint} ${styles.openHintOnNote}` : styles.openHint
      }
      tabIndex={-1}
      aria-label={`Open ${item.title}`}
      aria-keyshortcuts="O"
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', bounce: 0.4, duration: 0.35 }}
      onClick={() => onOpen(item)}
    >
      <kbd className={styles.hintKey} aria-hidden="true">
        O
      </kbd>
      <span className={styles.hintWord} aria-hidden="true">
        Open
      </span>
    </motion.button>
  );
}

/** Props for {@link CardFront}. */
interface CardFrontProps {
  /** The evidence item to show. */
  item: Evidence;
  /** URL of the item's image, or `undefined` for cards without one. */
  imageUrl: string | undefined;
  /**
   * IDs of what screen readers add after the title: the flag's number and, while the card
   * is selected, the "O" key cap.
   */
  describedBy: string;
  /** True while the card is picked. */
  selected: boolean;
  /** Called when the card is clicked or activated with the keyboard. */
  onPick: (item: Evidence) => void;
  /** Called when the card gets keyboard focus. */
  onKeyboardFocus: (item: Evidence) => void;
}

/** The face of a card: a button showing the item's image or text. */
function CardFront(props: CardFrontProps) {
  const { item, imageUrl, describedBy, selected, onPick, onKeyboardFocus } = props;
  const className = [styles.face, styles.card, VARIANT[item.type] ?? pictureStyle(item)]
    .filter(Boolean)
    .join(' ');
  /* Plain pictures carry their title on a sticky note instead of a Polaroid's edge. */
  const onStickyNote = hasStickyNote(item);
  const noteColor = { '--note-color': pickFor(item.id, config.board.stickyNoteColors) };

  return (
    <button
      type="button"
      id={cardElementId(item.id)}
      className={className}
      aria-label={needsImage(item) ? `${item.title} (needs an image)` : item.title}
      aria-describedby={describedBy}
      aria-keyshortcuts={selected ? 'O' : undefined}
      style={item.type === 'note' || onStickyNote ? (noteColor as CSSProperties) : undefined}
      {...pickHandlers(item, onPick, onKeyboardFocus)}
    >
      {imageUrl && <img className={styles.cardImage} src={imageUrl} alt={item.alt ?? ''} />}
      {/* Drafted items whose image hasn't been found yet keep its place with a placeholder. */}
      {needsImage(item) && <ImagePlaceholder type={item.type} />}
      <span className={onStickyNote ? styles.stickyTitle : styles.cardTitle}>{item.title}</span>
      {!imageUrl && !needsImage(item) && item.caption && (
        <span className={styles.cardCaption}>{item.caption}</span>
      )}
    </button>
  );
}

/** Props for {@link CardBack}. */
interface CardBackProps {
  /** The item. Only its title is used: the back shows nothing else. */
  item: Evidence;
  /** IDs of the flag and key cap that describe the card. */
  describedBy: string;
  /** True while the card is picked. */
  selected: boolean;
  /** Called when the card is clicked or activated with the keyboard. */
  onPick: (item: Evidence) => void;
  /** Called when the card gets keyboard focus. */
  onKeyboardFocus: (item: Evidence) => void;
}

/**
 * The back of a card that can be picked while face down (in the editor): a button that
 * names the item and says it isn't pinned yet, so it can be moved before it is.
 */
function CardBack({ item, describedBy, selected, onPick, onKeyboardFocus }: CardBackProps) {
  return (
    <button
      type="button"
      id={cardElementId(item.id)}
      className={`${styles.face} ${styles.cardBack} ${styles.pickableBack}`}
      aria-label={`${item.title} (face down: not pinned yet)`}
      aria-describedby={describedBy}
      aria-keyshortcuts={selected ? 'O' : undefined}
      {...pickHandlers(item, onPick, onKeyboardFocus)}
    >
      <span aria-hidden="true">?</span>
    </button>
  );
}

/**
 * The click and focus handlers of a card button, face up or face down.
 *
 * @param item The card's item.
 * @param onPick Called when the card is clicked or activated with the keyboard.
 * @param onKeyboardFocus Called when the card gets keyboard focus.
 */
function pickHandlers(
  item: Evidence,
  onPick: (item: Evidence) => void,
  onKeyboardFocus: (item: Evidence) => void,
) {
  return {
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      /*
       * Some browsers don't focus a button when it's clicked, which would leave the flag
       * on the card that had it before. Focusing it moves the flag here.
       */
      event.currentTarget.focus({ preventScroll: true });
      onPick(item);
    },
    onFocus: (event: FocusEvent<HTMLButtonElement>) => {
      /* Only for keyboard focus: clicking a card already shows it. */
      const byKeyboard = matchesFocusVisible(event.currentTarget);

      if (byKeyboard) {
        onKeyboardFocus(item);
      }
    },
  };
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
