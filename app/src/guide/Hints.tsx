/**
 * Where the one-time tips show on a page (see `hints.ts`). The bubble's code (with Floating
 * UI) is loaded on its own: fetched in the background while some tip is still to be seen,
 * and never once they all have been.
 */
import { lazy, Suspense, useEffect } from 'react';
import { HINT_NAMES, useSettings } from '../routes/settings.ts';
import { useShownHint } from './hints.ts';

/** Loads the code that draws a tip. */
const loadBubble = () => import('./HintBubble.tsx');

/** A tip's bubble, loaded the first time one may show. */
const Bubble = lazy(loadBubble);

/** The tip on screen, if there is one. */
export function Hints() {
  const hint = useShownHint();
  const [settings] = useSettings();
  const anyLeft = HINT_NAMES.some((name) => !settings.hintsSeen.includes(name));

  useEffect(() => {
    if (anyLeft) {
      void loadBubble();
    }
  }, [anyLeft]);

  if (!hint) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      {/* A new tip starts fresh: its own position and announcement. */}
      <Bubble key={hint.name} hint={hint} />
    </Suspense>
  );
}
