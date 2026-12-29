/**
 * A first-visit tour: the page dims except one part at a time, with a note pinned beside it
 * that says what that part does. It shows once, a moment after the page appears; finishing
 * it, skipping it or pressing Esc counts as seen (saved in the settings), and
 * `takeTourAgain` (in `toursSeen.ts`) brings it back.
 *
 * This part decides when the tour shows; `TourRun` runs it, loaded only when it's needed.
 */
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import config from '../../../redstring.config.json';
import { useSettings, type TourName } from '../routes/settings.ts';
import { setTourOpen } from './hints.ts';
import { markSeen } from './toursSeen.ts';

/** One stop on a tour. */
export interface TourStop {
  /**
   * A CSS selector for the part of the page to point at, such as `[data-tour="search"]`. Left
   * out, the note sits in the middle of the page, with nothing lit (for a welcome).
   */
  target?: string;
  /** Which side of the target the note goes on. Left out, whichever side has the most room. */
  placement?: 'top' | 'bottom' | 'left' | 'right';
  /** The note's heading. */
  title: string;
  /** What the note says. */
  body: ReactNode;
}

/** What a tour needs. */
export interface TourProps {
  /** Which tour this is, so it's remembered as seen. */
  name: TourName;
  /** The stops, in order. */
  stops: TourStop[];
  /** The last stop's button, which ends the tour, such as "Open the files". */
  lastLabel: string;
}

/** How long the tour waits after the page appears before it starts (`guide.startDelayMs`). */
const START_DELAY_MS = config.guide.startDelayMs;

/** Loads the code that runs a tour, react-joyride with it. */
const loadTourRun = () => import('./TourRun.tsx');

/** The running tour, loaded the first time one shows. */
const TourRun = lazy(loadTourRun);

/** Whether a stop can be shown now: it points at nothing, or at a part of the page that's on screen (a small window hides the monitor knobs, for one). */
function isOnPage(stop: TourStop): boolean {
  if (!stop.target) {
    return true;
  }

  const part = document.querySelector(stop.target);

  return part !== null && part.getClientRects().length > 0;
}

/** A tour of the page, shown until the viewer has seen it. */
export function Tour({ name, stops, lastLabel }: TourProps) {
  const [settings] = useSettings();
  const seen = settings.toursSeen.includes(name);
  /* The stops this run of the tour shows, or null while it isn't running. */
  const [shown, setShown] = useState<TourStop[] | null>(null);
  /*
   * Whether the page has had its moment to settle: it has once the tour has started, or if
   * the page opened with the tour already seen. Taking the tour again then starts it at once.
   */
  const settled = useRef(seen);
  /* Open once it has started, until it's seen. No tips while it's open. */
  const open = !seen && shown !== null;

  useEffect(() => {
    const delay = settled.current ? 0 : START_DELAY_MS;

    if (seen) {
      return;
    }

    const timer = window.setTimeout(() => {
      settled.current = true;
      setShown(stops.filter(isOnPage));
    }, delay);

    /* Fetch the tour's code while the page settles, so it's ready when the tour starts. */
    void loadTourRun();

    return () => window.clearTimeout(timer);
  }, [seen, stops]);

  useEffect(() => {
    if (!open) {
      return;
    }

    setTourOpen(true);

    return () => setTourOpen(false);
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      <TourRun
        stops={shown}
        lastLabel={lastLabel}
        onEnd={() => {
          setShown(null);
          markSeen(name);
        }}
      />
    </Suspense>
  );
}
