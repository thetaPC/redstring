/**
 * The reveal: what happens when the hosts reach an item and its card turns face up.
 *
 * 1. The pushpin is pulled out: it lifts off the cork and to the side (`pinOutMs`).
 * 2. The card turns over (`flipMs`): it turns to edge-on showing its back, switches to
 *    its face while edge-on (so the face is never seen early), and turns the rest of the way.
 * 3. The pin is pushed back in (`pinInMs`).
 *
 * Animations use the browser's built-in Web Animations API (`element.animate`), so no
 * animation library is needed. This file holds the keyframes as plain data, so they can be
 * tested without a browser.
 */

/** How long each step of the reveal takes, in milliseconds. From `board` in the config. */
export interface RevealTiming {
  /** Pulling the pin out. */
  pinOutMs: number;
  /** Turning the card over. */
  flipMs: number;
  /** Pushing the pin back in. */
  pinInMs: number;
}

/**
 * One step of a Web Animations keyframe list. A type alias rather than an interface, so it
 * can be passed straight to `element.animate`.
 */
export type TransformKeyframe = {
  /** CSS transform at this point. */
  transform: string;
  /** Where this keyframe sits, from 0 (start) to 1 (end). */
  offset: number;
};

/** The pin's offset while pulled out, in board units: up and a little to the side. */
const PIN_LIFT = 'translate(12px, -24px) scale(1.4)';
/** The pin pressed into the cork. */
const PIN_IN = 'translate(0px, 0px) scale(1)';

/**
 * Keyframes for the pin during a reveal: out, held while the card turns, back in. Run
 * over {@link revealDurationMs}.
 */
export function pinKeyframes(timing: RevealTiming): TransformKeyframe[] {
  const total = revealDurationMs(timing);
  return [
    { transform: PIN_IN, offset: 0 },
    { transform: PIN_LIFT, offset: timing.pinOutMs / total },
    { transform: PIN_LIFT, offset: (timing.pinOutMs + timing.flipMs) / total },
    { transform: PIN_IN, offset: 1 },
  ];
}

/** How long the whole reveal takes, pin out to pin in. */
export function revealDurationMs(timing: RevealTiming): number {
  return timing.pinOutMs + timing.flipMs + timing.pinInMs;
}

/** First half of the turn: from flat to edge-on, lifting slightly off the cork. */
export const FLIP_TO_EDGE: TransformKeyframe[] = [
  { transform: 'rotateY(0deg) scale(1)', offset: 0 },
  { transform: 'rotateY(90deg) scale(1.08)', offset: 1 },
];

/** Second half of the turn: from edge-on (now showing the face) back down flat. */
export const FLIP_FROM_EDGE: TransformKeyframe[] = [
  { transform: 'rotateY(-90deg) scale(1.08)', offset: 0 },
  { transform: 'rotateY(0deg) scale(1)', offset: 1 },
];
