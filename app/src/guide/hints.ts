/**
 * The one-time tips on an episode's board: a small dark bubble beside one thing, the first
 * time something happens (a card turns over, a card is picked…). The board and the episode
 * page ask for a tip with {@link showHint} at that moment; `HintBubble` draws it.
 *
 * Tips stay out of the way:
 * - Only one shows at a time. One asked for while another shows is left for the next time
 *   its moment comes.
 * - None shows while a tour is open.
 * - Each shows once (taking the episode tour again brings them back). Pressing "Got it" or Esc, doing what it says, or the thing it points
 *   at going away (the card turning face down, the lightbox closing) all count as seen.
 * - A tip whose thing is off screen waits for the next time.
 * - A tip asked for while a menu (a popover, like Settings) is open waits until it closes,
 *   so the Esc that closes the menu doesn't put the tip away unseen.
 */
import { useSyncExternalStore } from 'react';
import { readSettings, updateSettings, type HintName } from '../routes/settings.ts';
import { isPhoneLayout } from '../routes/usePhoneLayout.ts';

/** Which side of the thing it points at a tip goes on, if there's room. */
export type HintSide = 'top' | 'bottom' | 'left' | 'right';

/** What a tip says and where it goes. */
interface HintText {
  /** What the tip says. */
  text: string;
  /** Which side of its thing it goes on. */
  side: HintSide;
  /** Other words or another side in the phone layout (no keyboard, player below the board). */
  phone?: Partial<Pick<HintText, 'text' | 'side'>>;
}

/** Every tip's words and side. */
export const HINTS: Record<HintName, HintText> = {
  'first-flip': {
    text: 'A card just turned over: the hosts are talking about it. Select it to see how it connects to the rest.',
    side: 'right',
  },
  'first-pick': {
    text: 'These are its strings. Select one to see what it means, then select its label to follow it to the other card. Select the card again to open it.',
    side: 'bottom',
    phone: {
      text: 'These are its strings. Select one to see what it means, then select it again to follow it to the other card. Select the card again to open it.',
    },
  },
  'first-open': {
    text: 'The tabs say where this comes from and when it comes up in the episode. The time jumps you there. Esc or × takes you back to the board.',
    /* Beside the tabs, over the dimmed board, not over the text under them. */
    side: 'left',
    phone: {
      text: 'The tabs say where this comes from and when it comes up in the episode. The time jumps you there. × takes you back to the board.',
      /* The phone lightbox is one column, with no room beside the tabs. */
      side: 'top',
    },
  },
  'went-back': {
    text: 'Went back? Cards from later turn face down again until the hosts get to them.',
    side: 'top',
  },
};

/** "First flip" in whole-board mode, where every card turns over at once. */
export const WHOLE_BOARD_FLIP_TEXT =
  'Every card is face up now. Select one to see how it connects to the rest.';

/** The tip on screen. */
export interface ShownHint {
  /** Which tip it is. */
  name: HintName;
  /** The thing it points at. */
  anchor: Element;
  /** What it says. */
  text: string;
  /** Which side of its thing it goes on. */
  side: HintSide;
}

/** The tip on screen, or `null`. */
let shown: ShownHint | null = null;

/** True while a tour is open: no tips then. */
let tourOpen = false;

/** Called whenever the tip on screen changes. */
const listeners = new Set<() => void>();

/** Tells every listener the tip on screen changed. */
function changed(): void {
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Whether any of a thing is inside the window, so a tip beside it can be seen. A thing that
 * wasn't found isn't.
 *
 * @param anchor The thing, or nothing.
 */
function onScreen(anchor: Element | null | undefined): boolean {
  const box = anchor?.getBoundingClientRect();
  const hasNoSize = !box || (box.width === 0 && box.height === 0);
  const inWindow =
    box !== undefined &&
    box.right > 0 &&
    box.bottom > 0 &&
    box.left < window.innerWidth &&
    box.top < window.innerHeight;

  if (hasNoSize) {
    return false;
  }

  return inWindow;
}

/** An open popover (like the Settings panel), if there is one. */
function openPopover(): Element | null {
  try {
    return document.querySelector(':popover-open');
  } catch {
    /* A browser that doesn't know the selector has no popovers either. */
    return null;
  }
}

/**
 * Shows a tip beside a thing, unless it was seen, a tour is open, another tip
 * is showing, or the thing isn't on screen. While a popover is open, it tries again once
 * the popover closes.
 *
 * @param name Which tip.
 * @param anchor The thing it points at. Left out (not found), nothing shows.
 * @param text Other words for it, for a variant of its moment.
 * @returns True if it shows.
 */
export function showHint(
  name: HintName,
  anchor: Element | null | undefined,
  text?: string,
): boolean {
  const alreadySeen = readSettings().hintsSeen.includes(name);
  const popover = openPopover();
  const canBeSeen = onScreen(anchor);
  /** Its words and side, with the phone layout's variant over them. */
  const words = isPhoneLayout() ? { ...HINTS[name], ...HINTS[name].phone } : HINTS[name];

  if (!anchor || shown || tourOpen || alreadySeen) {
    return false;
  }

  if (popover) {
    popover.addEventListener('toggle', () => showHint(name, anchor, text), { once: true });

    return false;
  }

  if (!canBeSeen) {
    return false;
  }

  shown = { name, anchor, text: text ?? words.text, side: words.side };
  changed();

  return true;
}

/**
 * Puts a tip away as seen, if it's the one showing (doing what it says, or its "Got it").
 * Does nothing otherwise, so a tip that never showed still shows when its moment comes.
 *
 * @param name Which tip.
 */
export function dismissHint(name: HintName): void {
  const { hintsSeen } = readSettings();
  const seenBefore = hintsSeen.includes(name);

  if (shown?.name !== name) {
    return;
  }

  if (!seenBefore) {
    updateSettings({ hintsSeen: [...hintsSeen, name] });
  }

  shown = null;
  changed();
}

/** Brings every tip back, to show again as its moment comes (with "Take the tour again"). */
export function showHintsAgain(): void {
  updateSettings({ hintsSeen: [] });
}

/**
 * Tells the tips whether a tour is open. A tour opening puts away any tip showing, without
 * counting it as seen.
 *
 * @param open True while a tour is open.
 */
export function setTourOpen(open: boolean): void {
  tourOpen = open;

  if (open && shown) {
    shown = null;
    changed();
  }
}

/** Subscribes to the tip on screen changing. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

/** The tip on screen, or `null`. */
export function currentHint(): ShownHint | null {
  return shown;
}

/** The tip on screen, or `null`; components using it re-render when it changes. */
export function useShownHint(): ShownHint | null {
  return useSyncExternalStore(subscribe, currentHint, () => null);
}
