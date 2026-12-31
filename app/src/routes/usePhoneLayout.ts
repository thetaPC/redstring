/**
 * React hook: whether the screen is narrow enough for the phone layout of an episode's page
 * (`layout.phoneMaxWidthPx` in redstring.config.json). The page marks itself with
 * `data-layout="phone"` for its styles, and leaves out what only makes sense with a keyboard.
 */
import { useSyncExternalStore } from 'react';
import config from '../../../redstring.config.json';

/** The media query that matches phone-sized screens. */
const QUERY = `(max-width: ${config.layout.phoneMaxWidthPx}px)`;

/**
 * Re-renders the component whenever the screen crosses the phone width (a phone turned
 * sideways, or a window resized).
 *
 * @returns `true` on a phone-sized screen.
 */
export function usePhoneLayout(): boolean {
  return useSyncExternalStore(subscribe, isPhoneLayout, () => false);
}

/** Calls `onChange` whenever the screen crosses the phone width. */
function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia?.(QUERY);

  media?.addEventListener('change', onChange);

  return () => media?.removeEventListener('change', onChange);
}

/**
 * Reads whether the screen is phone-sized now, for code outside React (the tips).
 *
 * @returns `true` on a phone-sized screen.
 */
export function isPhoneLayout(): boolean {
  return window.matchMedia?.(QUERY).matches ?? false;
}
