/**
 * The home page's first-visit tour: what the case files are, then the search, the list and
 * the monitor knobs. "Take the tour" at the bottom of the page shows it again.
 */
import { Tour, type TourStop } from '../guide/Tour.tsx';
import styles from '../guide/Tour.module.css';

/** The tour's stops, in order. */
const STOPS: TourStop[] = [
  {
    title: 'Case files',
    body: (
      <p>
        Every case here is an episode. Open one and press play: its evidence board fills in as the
        hosts talk.
      </p>
    ),
  },
  {
    target: '[data-tour="search"]',
    placement: 'left',
    title: 'Find a case',
    body: <p>Type part of a case name to narrow the list. Enter opens the first match.</p>,
  },
  {
    target: '[data-tour="list"]',
    placement: 'left',
    title: 'Pick one',
    body: (
      <p>
        Select a case to open its board. With the keyboard, the Up and Down arrow keys move through
        the list.
      </p>
    ),
  },
  {
    target: '[data-tour="knobs"]',
    placement: 'right',
    title: 'Hard to read?',
    body: (
      <>
        <p>Select the knobs to change the screen's contrast and brightness. We'll remember them.</p>
        <p className={styles.aside}>"Take the tour" at the bottom of the page shows this again.</p>
      </>
    ),
  },
];

/** The home page's tour, shown on the first visit. */
export function HomeTour() {
  return <Tour name="home" stops={STOPS} lastLabel="Open the files" />;
}
