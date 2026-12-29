/**
 * A tour while it runs: react-joyride, which places each note, cuts the spotlight out of the
 * dimming and keeps keyboard focus inside the note while it's open (giving it back after),
 * with our own {@link TourNote} drawing the note.
 *
 * Loaded on its own, only when a tour is about to show, so visitors who've seen the tours
 * never download react-joyride.
 */
import { ACTIONS, EVENTS, Joyride, type EventData, type Placement, type Step } from 'react-joyride';
import type { TourStop } from './Tour.tsx';
import { TourNote } from './TourNote.tsx';

/** What a running tour needs. */
export interface TourRunProps {
  /** The stops to show, in order. */
  stops: TourStop[];
  /** The last stop's button, which ends the tour. */
  lastLabel: string;
  /** Called once the viewer is done with the tour: finished, skipped or closed with Esc. */
  onEnd: () => void;
}

/** The colors around the note: the dimming and the spotlight's outline. */
const COLORS = {
  /** The note's paper, also the color of its arrow. */
  paper: '#fbf8f1',
  /**
   * The dimming over everything outside the spotlight. It's an SVG `fill` attribute, which
   * doesn't take the newer `rgb(r g b / a)` form.
   */
  dim: 'rgba(10, 8, 6, 0.62)',
  /** The spotlight's outline, red like the strings. */
  outline: '#c8372d',
} as const;

/** Whether a tour event means the viewer is done with the tour: finished, skipped or closed with Esc. */
function endsTour(event: EventData): boolean {
  if (event.type === EVENTS.TOUR_END) {
    return true;
  }

  return event.action === ACTIONS.SKIP || event.action === ACTIONS.CLOSE;
}

/** Where a stop's note goes: its chosen side, the side with most room, or the middle of the page if it points at nothing. */
function placementOf(stop: TourStop): Placement | 'auto' | 'center' {
  if (!stop.target) {
    return 'center';
  }

  return stop.placement ?? 'auto';
}

/** Runs a tour from its first stop. */
export default function TourRun({ stops, lastLabel, onEnd }: TourRunProps) {
  const steps: Step[] = stops.map((stop) => ({
    target: stop.target ?? 'body',
    placement: placementOf(stop),
    title: stop.title,
    content: stop.body,
  }));

  return (
    <Joyride
      run
      continuous
      steps={steps}
      tooltipComponent={TourNote}
      onEvent={(event) => {
        const ended = endsTour(event);

        if (ended) {
          onEnd();
        }
      }}
      locale={{ back: 'Back', next: 'Next', last: lastLabel, skip: 'Skip tour' }}
      options={{
        buttons: ['back', 'skip', 'primary'],
        skipBeacon: true,
        skipScroll: true,
        overlayClickAction: false,
        overlayColor: COLORS.dim,
        arrowColor: COLORS.paper,
        backgroundColor: COLORS.paper,
        spotlightPadding: 6,
        spotlightRadius: 10,
        width: 330,
        zIndex: 1000,
      }}
      styles={{ spotlight: { stroke: COLORS.outline, strokeWidth: 2 } }}
      /* On a small window no side may have room: slide the note into view, over its part if need be, never off the page. */
      floatingOptions={{ shiftOptions: { crossAxis: true } }}
    />
  );
}
