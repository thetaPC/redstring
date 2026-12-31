/**
 * React hooks: whether an episode's page gets the phone layout, and which way the phone is
 * held. A narrow screen (`layout.phoneMaxWidthPx` in redstring.config.json) gets the phone
 * layout upright: the player below the board. A touch screen held sideways, at most
 * `layout.phoneLandscapeMaxHeightPx` tall, gets it sideways: the header and player in a
 * column beside the board. A short computer window (no touch) keeps the computer layout.
 *
 * The page marks itself with `data-layout="phone"` (and `data-orientation="landscape"`
 * when sideways) for its styles, and leaves out what only makes sense with a keyboard.
 */
import { useSyncExternalStore } from 'react';
import config from '../../../redstring.config.json';

/** The media query that matches narrow, phone-sized screens. */
const UPRIGHT_QUERY = `(max-width: ${config.layout.phoneMaxWidthPx}px)`;

/** The media query that matches a phone held sideways: short, wider than tall, touch. */
const SIDEWAYS_QUERY = `(orientation: landscape) and (max-height: ${config.layout.phoneLandscapeMaxHeightPx}px) and (pointer: coarse)`;

/** Which phone layout the page gets, if any. */
type PhoneLayout = 'upright' | 'sideways' | 'none';

/**
 * Re-renders the component whenever the screen crosses into or out of the phone layout (a
 * window resized, or a phone turned).
 *
 * @returns `true` on a phone, held either way.
 */
export function usePhoneLayout(): boolean {
  return useSyncExternalStore(subscribe, phoneLayoutNow, () => 'none') !== 'none';
}

/**
 * Re-renders the component whenever a phone is turned.
 *
 * @returns `true` on a phone held sideways.
 */
export function usePhoneLandscape(): boolean {
  return useSyncExternalStore(subscribe, phoneLayoutNow, () => 'none') === 'sideways';
}

/** Calls `onChange` whenever either query starts or stops matching. */
function subscribe(onChange: () => void): () => void {
  const queries = [UPRIGHT_QUERY, SIDEWAYS_QUERY].map((query) => window.matchMedia?.(query));

  for (const media of queries) {
    media?.addEventListener('change', onChange);
  }

  return () => {
    for (const media of queries) {
      media?.removeEventListener('change', onChange);
    }
  };
}

/** Which phone layout fits the screen now. Sideways wins: a small phone on its side is narrow too. */
function phoneLayoutNow(): PhoneLayout {
  const sideways = window.matchMedia?.(SIDEWAYS_QUERY).matches ?? false;
  const upright = window.matchMedia?.(UPRIGHT_QUERY).matches ?? false;

  if (sideways) {
    return 'sideways';
  }

  if (upright) {
    return 'upright';
  }

  return 'none';
}

/**
 * Reads whether the page has the phone layout now, held either way, for code outside React
 * (the tips).
 *
 * @returns `true` on a phone.
 */
export function isPhoneLayout(): boolean {
  return phoneLayoutNow() !== 'none';
}
