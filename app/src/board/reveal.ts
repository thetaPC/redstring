/**
 * The reveal: what happens when the hosts reach an item and its card turns face up.
 *
 * 1. The pushpin is pulled out: it lifts off the cork and to the side (`pinOutMs`).
 * 2. The card turns over (`flipMs`): it turns to edge-on showing its back, switches to
 *    its face while edge-on (so the face is never seen early), and swings the rest of the
 *    way, settling with a small wobble like a card hanging from a pin.
 * 3. The pin is pushed back in (`pinInMs`) with a little springy push, as if pressed by
 *    a thumb.
 *
 * Animations are run by Motion (https://motion.dev), whose springs give the swing and the
 * push their weight. This file holds the targets and timings as plain data, so they can be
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

/** A pin's position, as Motion transform values. A type alias so Motion accepts it as is. */
export type PinPose = {
  /** Sideways offset, in board units. */
  x: number;
  /** Vertical offset, in board units (negative is up, off the cork). */
  y: number;
  /** Size; bigger looks nearer, as if lifted towards the viewer. */
  scale: number;
};

/** The pin while pulled out: up and a little to the side, nearer the viewer. */
export const PIN_LIFT: PinPose = { x: 12, y: -24, scale: 1.4 };
/** The pin pressed into the cork. */
export const PIN_IN: PinPose = { x: 0, y: 0, scale: 1 };

/** When the pin moves during a reveal, in seconds from the start (Motion uses seconds). */
export interface PinSchedule {
  /** How long pulling the pin out takes. It starts at once. */
  outSec: number;
  /** When the pin starts going back in: once the card has finished turning. */
  inAtSec: number;
  /** How long pushing the pin back in takes. */
  inSec: number;
}

/** When the pin comes out and goes back in, so it is held out exactly while the card turns. */
export function pinSchedule(timing: RevealTiming): PinSchedule {
  return {
    outSec: timing.pinOutMs / 1000,
    inAtSec: (timing.pinOutMs + timing.flipMs) / 1000,
    inSec: timing.pinInMs / 1000,
  };
}

/** How long the whole reveal takes, pin out to pin in. */
export function revealDurationMs(timing: RevealTiming): number {
  return timing.pinOutMs + timing.flipMs + timing.pinInMs;
}

/** First half of the turn: from flat to edge-on, lifting slightly off the cork. */
export const FLIP_TO_EDGE = { rotateY: [0, 90], scale: [1, 1.08] };

/** Second half of the turn: from edge-on (now showing the face) back down flat. */
export const FLIP_FROM_EDGE = { rotateY: [-90, 0], scale: [1.08, 1] };

/** How springy the card's settle and the pin's push are (Motion's `bounce`, 0 to 1). */
export const SPRING_BOUNCE = { card: 0.3, pin: 0.5 };
