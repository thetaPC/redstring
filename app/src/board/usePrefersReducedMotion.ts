/**
 * React hook: whether the user has asked their system for less motion ("Reduce motion" on
 * macOS and iOS, "Show animations" off on Windows). The board then skips camera animations;
 * CSS animations are turned off separately with a `prefers-reduced-motion` media query.
 */
import { useSyncExternalStore } from 'react';

/** The media query that matches when the user prefers reduced motion. */
const QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Re-renders the component whenever the setting changes, even while the page is open.
 *
 * @returns `true` if the user prefers reduced motion.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

/** Calls `onChange` whenever the reduced-motion setting changes. */
function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia?.(QUERY);

  media?.addEventListener('change', onChange);

  return () => media?.removeEventListener('change', onChange);
}

/** Reads the current reduced-motion setting. */
function getSnapshot(): boolean {
  return window.matchMedia?.(QUERY).matches ?? false;
}
