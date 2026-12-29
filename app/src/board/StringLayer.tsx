/**
 * What's drawn over the cards: red yarn between pins and the pushpins themselves (an SVG,
 * pins drawn last so the yarn looks tied around them), then, on top of everything, the
 * picked card's string numbers and the picked string's label.
 *
 * Each string is drawn twice: a red yarn line, and on top of it the same line painted with
 * fine diagonal stripes, which read as the twist of the yarn's plies.
 *
 * The board decides which strings are highlighted (a picked card's strings, or one picked
 * string): they turn bold and the others fade. A picked card's strings each get a small
 * number just outside the card, counted clockwise from the top (the same numbers as in the
 * lightbox). Labels stay hidden, so they never pile up on a busy card, until one string is
 * picked (by clicking it or its number, or pressing the number): then its label shows, with
 * an "F" key cap. F, or a click on the label, follows the string to the card at its other end.
 * Keyboard users use the number and F keys, so none of this is in the Tab order.
 *
 * The label goes at the middle of its string if that spot covers no card, otherwise at the
 * clear spot nearest the middle. Everything else in both layers ignores the mouse, so clicks
 * go through to the cards underneath.
 *
 * When a card is revealed its pin is pulled out, held while the card turns, and pushed
 * back in with a springy press (see reveal.ts). A small hole in the cork shows where it
 * came out.
 */
import { useLayoutEffect, useRef } from 'react';
import { animate } from 'motion';
import type { Connection } from '../player/cueEngine.ts';
import {
  labelSize,
  placeLabel,
  stringNumberSpot,
  stringShape,
  type LabelMetrics,
  type Point,
  type Rect,
  type SagSettings,
} from './geometry.ts';
import config from '../../../redstring.config.json';
import styles from './board.module.css';
import { pickFor } from './variety.ts';
import { PIN_IN, PIN_LIFT, pinSchedule, SPRING_BOUNCE, type RevealTiming } from './reveal.ts';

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
  /** Every card on the board (face up or down): the label is placed so it doesn't cover them. */
  cards: readonly Rect[];
  /** How label boxes are sized and how much room they keep from cards, from the config. */
  labels: LabelMetrics;
  /** Pushpin colors; each card's pin gets one, picked by its evidence ID. */
  pinColors: readonly PinColor[];
  /**
   * IDs of `connect` cues already drawn when the board opened. Those strings appear without
   * the draw-in animation; strings added later animate.
   */
  initialConnections: ReadonlySet<string>;
  /**
   * `connect` cue IDs of the strings to pick out (bold), or `null` when
   * nothing is picked out. An empty set fades every string.
   */
  highlighted: ReadonlySet<string> | null;
  /** The picked card's strings, numbered from 1 in this order, or `null` when no card is picked. */
  numbered: NumberedStrings | null;
  /** `connect` cue ID of the string whose label is shown (the picked string), or `null`. */
  labeled: string | null;
  /**
   * Title of the card that following the labeled string leads to, or `undefined` when it
   * can't be followed (a string picked with no card picked has two ends to choose from).
   */
  followTo: string | undefined;
  /** Called with a string's cue ID when the string or its number is clicked. */
  onStringClick: (cueId: string) => void;
  /** Called when the labeled string's label is clicked, to follow it. */
  onFollow: () => void;
}

/** A picked card's strings, in number order. */
export interface NumberedStrings {
  /** The picked card's box: numbers go just outside it. */
  card: Rect;
  /** The strings, number 1 first. */
  strings: readonly NumberedString[];
}

/** One of the picked card's strings. */
export interface NumberedString {
  /** The string's `connect` cue ID. */
  cueId: string;
  /** True if the picked card is the string's `from` end. */
  fromStart: boolean;
  /** Title of the card at the other end, for screen readers. */
  to: string;
}

/** Room a string number needs on the board, and how far out from its card it sits. */
const { stringNumberRoom: NUMBER_ROOM, stringNumberGap: NUMBER_GAP } = config.board;

/** A pushpin's colors. */
export interface PinColor {
  /** The top of the pin. */
  head: string;
  /** The darker side of the pin, seen because the board is looked at from a slight angle. */
  side: string;
}

/** Strings, string labels and pushpins for the whole board. */
export function StringLayer(props: StringLayerProps) {
  const { width, height, pins, pinned, timing, connections, sag, initialConnections } = props;
  const { highlighted, onStringClick, cards, labels, pinColors, numbered, labeled } = props;
  /** Extra classes for a string while something is picked out: bold, or faded. */
  const emphasis = (cueId: string) =>
    highlighted === null ? undefined : highlighted.has(cueId) ? styles.selected : styles.faded;
  /* Strings whose ends are both on the board, with their shapes. */
  const strings = connections.flatMap((connection) => {
    const from = pins.get(connection.from);
    const to = pins.get(connection.to);

    if (!from || !to) {
      return [];
    }

    return [
      {
        connection,
        shape: stringShape(from, to, sag),
        /* initialConnections never changes, so each string decides this once. */
        animateIn: !initialConnections.has(connection.cueId),
      },
    ];
  });

  const shapes = new Map(strings.map(({ connection, shape }) => [connection.cueId, shape]));
  /* The picked card's string numbers, each just outside the card and clear of the others. */
  const spots: Point[] = [];
  const numbers = (numbered?.strings ?? []).flatMap((string, i) => {
    const shape = shapes.get(string.cueId);

    if (!shape) {
      return [];
    }

    const at = stringNumberSpot(
      shape,
      string.fromStart,
      numbered!.card,
      spots,
      NUMBER_ROOM,
      NUMBER_GAP,
    );

    spots.push(at);

    return [{ ...string, number: i + 1, at }];
  });
  /* The picked string's label: its own text, or where it leads if it has none. */
  const labeledString = strings.find(({ connection }) => connection.cueId === labeled);
  const labelText = labeledString?.connection.label ?? (props.followTo && `To ${props.followTo}`);
  const label =
    labeledString && labelText
      ? {
          connection: labeledString.connection,
          text: labelText,
          center: placeLabel(
            labeledString.shape,
            labelSize(labelText, labels),
            [...cards, ...spots.map((p) => numberBox(p))],
            labels.labelClearance,
          ),
        }
      : null;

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
          {/* Each pin color's top: lit from the upper left, like a real plastic pushpin. */}
          {pinColors.map((color, i) => (
            <radialGradient key={color.head} id={`pin-head-${i}`} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.55" />
              <stop offset="25%" stopColor={color.head} />
              <stop offset="100%" stopColor={color.side} />
            </radialGradient>
          ))}
          {/* The yarn's twist: thin light stripes at an angle, painted along each string. */}
          <pattern
            id="yarn-twist"
            width={4}
            height={4}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(40)"
          >
            <rect width={1.4} height={4} fill="#e8604f" />
          </pattern>
          <filter id="pin-shadow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.6" />
          </filter>
        </defs>
        {strings.map(({ connection, shape, animateIn }) => {
          const drawIn = animateIn && connection.reviewed;

          return (
            <g
              key={connection.cueId}
              data-testid="string"
              className={classes(
                styles.string,
                !connection.reviewed && styles.unverified,
                drawIn && styles.drawIn,
                emphasis(connection.cueId),
              )}
            >
              {/*
               * pathLength="1" lets the CSS draw-in animation work for strings of any length.
               * Only drawn-in strings get it: it would also stretch the twist's dashes.
               */}
              <path className={styles.yarn} d={shape.d} pathLength={drawIn ? 1 : undefined} />
              <path className={styles.yarnTwist} d={shape.d} stroke="url(#yarn-twist)" />
            </g>
          );
        })}
        {/* Wide invisible copies of the strings, so a thin string is easy to click. */}
        {strings.map(({ connection, shape }) => (
          <path
            key={connection.cueId}
            className={styles.stringHit}
            data-testid="string-hit"
            d={shape.d}
            onClick={() => onStringClick(connection.cueId)}
          />
        ))}
        {[...pins].map(([id, pin]) => {
          const color = pickFor(id, pinColors);

          return (
            <Pin
              key={id}
              at={pin}
              color={color}
              gradientId={`pin-head-${pinColors.indexOf(color)}`}
              revealed={pinned.has(id)}
              timing={timing}
            />
          );
        })}
      </svg>
      <div className={styles.stringLabels}>
        {numbers.map(({ cueId, number, at, to }) => (
          <button
            key={cueId}
            type="button"
            className={classes(
              styles.stringNumber,
              labeled !== null && cueId !== labeled && styles.numberFaded,
            )}
            style={{ left: at.x, top: at.y }}
            tabIndex={-1}
            aria-label={`String ${number}, to ${to}`}
            aria-keyshortcuts={number <= 9 ? String(number) : undefined}
            aria-pressed={cueId === labeled}
            onClick={() => onStringClick(cueId)}
          >
            {number}
          </button>
        ))}
        {label && (
          <button
            key={label.connection.cueId}
            type="button"
            className={classes(
              styles.stringLabel,
              styles.labelIn,
              !label.connection.reviewed && styles.unverifiedLabel,
            )}
            style={{
              left: label.center.x,
              top: label.center.y,
              maxWidth: labels.labelMaxWidth,
              padding: `${labels.labelPaddingY}px ${labels.labelPaddingX}px`,
              lineHeight: `${labels.labelLineHeight}px`,
            }}
            tabIndex={-1}
            data-string-label
            aria-label={props.followTo ? `Follow to ${props.followTo}: ${label.text}` : label.text}
            aria-keyshortcuts={props.followTo ? 'F' : undefined}
            onClick={() =>
              props.followTo ? props.onFollow() : onStringClick(label.connection.cueId)
            }
          >
            {label.text}
            {props.followTo && (
              <span className={styles.followHint} aria-hidden="true">
                <kbd className={styles.hintKey}>F</kbd>
                <span className={styles.hintWord}>Follow</span>
              </span>
            )}
          </button>
        )}
      </div>
    </>
  );
}

/** Props for {@link Pin}. */
interface PinProps {
  /** Where the pin goes into the cork. */
  at: Point;
  /** The pin's colors. */
  color: PinColor;
  /** ID of the gradient (in the layer's `<defs>`) that shades the pin's top. */
  gradientId: string;
  /** Whether its card is face up. When this turns true, the pin is pulled out and put back. */
  revealed: boolean;
  /** How long each step of the reveal takes, or `null` for no animation. */
  timing: RevealTiming | null;
}

/** One pushpin, with the hole it leaves in the cork when it's pulled out. */
function Pin({ at, color, gradientId, revealed, timing }: PinProps) {
  const headRef = useRef<SVGGElement>(null);
  const wasRevealed = useRef(revealed);

  /*
   * Seen from slightly above and to the left, a pushpin shows its round top, a sliver of its
   * darker side below it, and a soft shadow down and to the right on the cork.
   */
  const { x, y } = at;

  useLayoutEffect(() => {
    const before = wasRevealed.current;
    const head = headRef.current;
    /* Only a card turning over now, with motion on, in a browser that can animate it. */
    const canAnimate = typeof head?.animate === 'function';
    const turnsOverNow = revealed && !before;

    wasRevealed.current = revealed;

    if (!turnsOverNow || !timing || !head || !canAnimate) {
      return;
    }

    const schedule = pinSchedule(timing);
    /* Out, held while the card turns, then pressed back in on a spring. */
    const animation = animate([
      [head, PIN_LIFT, { duration: schedule.outSec, ease: 'easeOut' }],
      [
        head,
        PIN_IN,
        {
          at: schedule.inAtSec,
          type: 'spring',
          bounce: SPRING_BOUNCE.pin,
          duration: schedule.inSec * 2,
        },
      ],
    ]);

    return () => animation.stop();
  }, [revealed, timing]);

  return (
    <g>
      {/* The hole, hidden under the pin head until the pin is pulled out. */}
      <circle className={styles.pinHole} cx={x} cy={y} r={2.5} />
      <g ref={headRef} className={styles.pinHead}>
        <ellipse
          className={styles.pinShadow}
          cx={x + 5}
          cy={y + 7}
          rx={7}
          ry={4.5}
          filter="url(#pin-shadow)"
        />
        <ellipse cx={x} cy={y + 2.5} rx={7} ry={6} fill={color.side} />
        <circle cx={x} cy={y - 0.5} r={7} fill={`url(#${gradientId})`} />
        <ellipse cx={x - 2.5} cy={y - 3.2} rx={2.2} ry={1.4} fill="#fff" opacity={0.75} />
      </g>
    </g>
  );
}

/** The box a string number covers, centered on `at`. */
function numberBox(at: Point): Rect {
  return {
    x: at.x - NUMBER_ROOM / 2,
    y: at.y - NUMBER_ROOM / 2,
    width: NUMBER_ROOM,
    height: NUMBER_ROOM,
  };
}

/** Joins the class names that are set, skipping `false`, `undefined` and empty ones. */
function classes(...names: (string | false | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}
