/**
 * Draws the tip on screen (from `hints.ts`): a small dark bubble with an arrow, beside the
 * thing it's about, which gets a soft red ring. Floating UI keeps the bubble beside its
 * thing as the board pans and zooms, and on screen.
 *
 * It never takes focus: screen readers hear it as a polite status message, its "Got it"
 * button comes last in the Tab order, and Esc puts it away (while still doing whatever Esc
 * does there). Over the open lightbox it's drawn inside the lightbox, since everything
 * outside a modal dialog is out of reach.
 *
 * Loaded on its own by `Hints`, so Floating UI is only fetched when a tip may show.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { arrow, autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react-dom';
import { dismissHint, type HintSide, type ShownHint } from './hints.ts';
import styles from './HintBubble.module.css';

/** How far the bubble sits from its thing, in pixels (clear of the ring, with room for the arrow). */
const GAP = 14;

/** The side of the bubble its arrow is on, for each side of the thing the bubble is on. */
const ARROW_SIDE: Record<HintSide, HintSide> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

/** What can take focus, for giving it back after "Got it". */
const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select, [tabindex="0"]';

/** The thing a tip is about, if it can take focus, or else the first thing inside it that can. */
function focusableIn(anchor: Element): HTMLElement | null {
  const canTakeFocus = anchor instanceof HTMLElement && anchor.matches(FOCUSABLE);

  if (canTakeFocus) {
    return anchor;
  }

  return anchor.querySelector<HTMLElement>(FOCUSABLE);
}

/** Props for {@link Bubble}. */
interface BubbleProps {
  /** The tip to draw. */
  hint: ShownHint;
}

/** One tip's bubble and ring. */
export default function Bubble({ hint }: BubbleProps) {
  /* The bubble and its arrow, in state (not refs), since placing them reads them while rendering. */
  const [bubble, setBubble] = useState<HTMLDivElement | null>(null);
  const [arrowElement, setArrowElement] = useState<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  /*
   * The words, put in a moment after the bubble appears: screen readers announce a status
   * message when its words change, not always when it first appears with them.
   */
  const [words, setWords] = useState('');
  const { floatingStyles, placement, middlewareData } = useFloating({
    strategy: 'fixed',
    placement: hint.side,
    elements: { reference: hint.anchor, floating: bubble },
    /* Every frame, since the board moves its cards by transform, which nothing else reports. */
    whileElementsMounted: (reference, floating, update) =>
      autoUpdate(reference, floating, update, { animationFrame: true }),
    middleware: [
      offset(GAP),
      flip(),
      shift({ padding: 10, crossAxis: true }),
      arrow({ element: arrowElement, padding: 10 }),
    ],
  });
  const side = placement.split('-')[0] as HintSide;
  const arrowAt = middlewareData.arrow;
  const container = hint.anchor.closest('dialog') ?? document.body;

  useEffect(() => {
    const frame = requestAnimationFrame(() => setWords(hint.text));

    return () => cancelAnimationFrame(frame);
  }, [hint.text]);

  /*
   * Every frame: keep the ring on the thing, and put the tip away once the thing has gone
   * (a card turned face down, the lightbox closed).
   */
  useEffect(() => {
    let frame = 0;
    const follow = () => {
      const ring = ringRef.current;
      const shownNow = hint.anchor.isConnected && hint.anchor.getClientRects().length > 0;

      if (!shownNow) {
        dismissHint(hint.name);

        return;
      }

      if (ring) {
        const box = hint.anchor.getBoundingClientRect();

        ring.style.transform = `translate(${box.left}px, ${box.top}px)`;
        ring.style.width = `${box.width}px`;
        ring.style.height = `${box.height}px`;
      }

      frame = requestAnimationFrame(follow);
    };

    follow();

    return () => cancelAnimationFrame(frame);
  }, [hint]);

  /* Esc puts the tip away, and still does what it does there (the key isn't stopped). */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        dismissHint(hint.name);
      }
    };

    document.addEventListener('keydown', onKey);

    return () => document.removeEventListener('keydown', onKey);
  }, [hint.name]);

  return createPortal(
    <>
      <div ref={ringRef} className={styles.ring} aria-hidden="true" />
      <div
        ref={setBubble}
        className={styles.bubble}
        style={floatingStyles}
        role="status"
        data-hint={hint.name}
      >
        <p className={styles.words}>{words}</p>
        <button
          type="button"
          className={styles.gotIt}
          onClick={(event) => {
            /*
             * The button goes with the tip. If it had focus, give focus to the thing the tip was
             * about, so the viewer isn't sent back to the top of the page.
             */
            const hadFocus = document.activeElement === event.currentTarget;

            dismissHint(hint.name);

            if (hadFocus) {
              focusableIn(hint.anchor)?.focus({ preventScroll: true });
            }
          }}
        >
          Got it
        </button>
        <div
          ref={setArrowElement}
          className={styles.arrow}
          data-side={ARROW_SIDE[side]}
          style={{
            left: arrowAt?.x !== undefined ? `${arrowAt.x}px` : undefined,
            top: arrowAt?.y !== undefined ? `${arrowAt.y}px` : undefined,
          }}
        />
      </div>
    </>,
    container,
  );
}
