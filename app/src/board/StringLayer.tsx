/**
 * What's drawn over the cards: red strings between pins and the pushpins themselves (an
 * SVG, pins drawn last so strings look tied around them), then each string's label as a
 * black caption box on top of everything, so it can be read even where it crosses a card.
 * Both layers ignore the mouse, so clicks go through to the cards underneath.
 *
 * When a card is revealed its pin is pulled out, held while the card turns, and pushed
 * back in (see reveal.ts). A small hole in the cork shows where it came out.
 */
import { useLayoutEffect, useRef } from 'react';
import type { Connection } from '../player/cueEngine.ts';
import { stringShape, type Point, type SagSettings } from './geometry.ts';
import styles from './board.module.css';
import { pinKeyframes, revealDurationMs, type RevealTiming } from './reveal.ts';

/** Props for {@link StringLayer}. */
export interface StringLayerProps {
  /** Board width in board units. */
  width: number;
  /** Board height in board units. */
  height: number;
  /** Every pinned item's pin position, by evidence ID. */
  pins: ReadonlyMap<string, Point>;
  /** IDs of the items pinned so far. When one is added, its pin comes out and goes back in. */
  pinned: ReadonlySet<string>;
  /** How long each step of a reveal takes. `null` for no pin animation (reduced motion). */
  timing: RevealTiming | null;
  /** The strings to draw. Both ends are always pinned. */
  connections: readonly Connection[];
  /** How strings sag, from the config. */
  sag: SagSettings;
  /**
   * IDs of `connect` cues already drawn when the board opened. Those strings appear without
   * the draw-in animation; strings added later animate.
   */
  initialConnections: ReadonlySet<string>;
}

/** Strings, string labels and pushpins for the whole board. */
export function StringLayer(props: StringLayerProps) {
  const { width, height, pins, pinned, timing, connections, sag, initialConnections } = props;
  /* Strings whose ends are both on the board, with their shapes. */
  const strings = connections.flatMap((connection) => {
    const from = pins.get(connection.from);
    const to = pins.get(connection.to);
    if (!from || !to) return [];
    return [
      {
        connection,
        shape: stringShape(from, to, sag),
        /* initialConnections never changes, so each string decides this once. */
        animateIn: !initialConnections.has(connection.cueId),
      },
    ];
  });

  return (
    <>
      <svg
        className={styles.stringLayer}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden="true"
      >
        <defs>
          {/* A red pin head with a highlight, like a real pushpin seen from above. */}
          <radialGradient id="pin-head" cx="35%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#ff8a80" />
            <stop offset="45%" stopColor="#d32f2f" />
            <stop offset="100%" stopColor="#7f1010" />
          </radialGradient>
        </defs>
        {strings.map(({ connection, shape, animateIn }) => (
          /* pathLength="1" lets the CSS draw-in animation work for strings of any length. */
          <path
            key={connection.cueId}
            className={classes(
              styles.string,
              !connection.reviewed && styles.unverified,
              animateIn && connection.reviewed && styles.drawIn,
            )}
            d={shape.d}
            pathLength={1}
          />
        ))}
        {[...pins].map(([id, pin]) => (
          <Pin key={id} at={pin} revealed={pinned.has(id)} timing={timing} />
        ))}
      </svg>
      <div className={styles.stringLabels} aria-hidden="true">
        {strings.map(
          ({ connection, shape, animateIn }) =>
            connection.label && (
              <span
                key={connection.cueId}
                className={classes(
                  styles.stringLabel,
                  !connection.reviewed && styles.unverifiedLabel,
                  animateIn && styles.labelIn,
                )}
                style={{ left: shape.mid.x, top: shape.mid.y }}
              >
                {connection.label}
              </span>
            ),
        )}
      </div>
    </>
  );
}

/** Props for {@link Pin}. */
interface PinProps {
  /** Where the pin goes into the cork. */
  at: Point;
  /** Whether its card is face up. When this turns true, the pin is pulled out and put back. */
  revealed: boolean;
  /** How long each step of the reveal takes, or `null` for no animation. */
  timing: RevealTiming | null;
}

/** One pushpin, with the hole it leaves in the cork when it's pulled out. */
function Pin({ at, revealed, timing }: PinProps) {
  const headRef = useRef<SVGGElement>(null);
  const wasRevealed = useRef(revealed);

  useLayoutEffect(() => {
    const before = wasRevealed.current;
    wasRevealed.current = revealed;
    const head = headRef.current;
    if (!revealed || before || !timing || typeof head?.animate !== 'function') return;
    const animation = head.animate(pinKeyframes(timing), {
      duration: revealDurationMs(timing),
      easing: 'ease-in-out',
    });
    /* Cancelling rejects `finished`; that's expected, not an error. */
    animation.finished.catch(() => {});
    return () => animation.cancel();
  }, [revealed, timing]);

  return (
    <g>
      {/* The hole, hidden under the pin head until the pin is pulled out. */}
      <circle className={styles.pinHole} cx={at.x} cy={at.y} r={2.5} />
      <g ref={headRef} className={styles.pinHead}>
        <circle className={styles.pin} cx={at.x} cy={at.y} r={7} fill="url(#pin-head)" />
      </g>
    </g>
  );
}

/** Joins the class names that are set, skipping `false`, `undefined` and empty ones. */
function classes(...names: (string | false | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}
