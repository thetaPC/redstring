/**
 * Board geometry: where pushpins sit and how red strings hang between them. Pure functions
 * with no React or DOM, so they are easy to test.
 *
 * Coordinates are board units (pixels at zoom 1), with (0, 0) at the board's top-left.
 */
import type { BoardPlacement, Evidence, EvidenceType } from '../data/types.generated.ts';

/** A point on the board. */
export interface Point {
  /** Distance from the board's left edge. */
  x: number;
  /** Distance from the board's top edge. */
  y: number;
}

/** How strings sag. Values come from `board` in redstring.config.json. */
export interface SagSettings {
  /** Sag as a fraction of the string's length. */
  stringSagRatio: number;
  /** Smallest sag, so short strings still curve visibly. */
  stringSagMin: number;
  /** Largest sag, so long strings don't droop off the board. */
  stringSagMax: number;
}

/** An SVG path for one string, plus where to put its label. */
export interface StringShape {
  /** The SVG path data: a quadratic curve from one pin to the other. */
  d: string;
  /** The lowest point of the curve's middle, where the label goes. */
  mid: Point;
}

/**
 * Where a card's pushpin is. The pin sits centred near the card's top edge; cards rotate
 * around it, so the pin (and any strings tied to it) stays put whatever the rotation.
 * @param placement The card's `board` position from evidence.json (its top-left corner).
 * @param cardWidth Card width, from the config.
 * @param pinOffset Distance from the card's top edge to the pin, from the config.
 */
export function pinPoint(placement: BoardPlacement, cardWidth: number, pinOffset: number): Point {
  return { x: placement.x + cardWidth / 2, y: placement.y + pinOffset };
}

/**
 * The shape of a red string between two pins: a quadratic curve whose middle hangs down,
 * like a real string under gravity. Longer strings sag more, within the configured limits.
 * @param a One pin.
 * @param b The other pin.
 * @param sag How much strings sag.
 */
export function stringShape(a: Point, b: Point, sag: SagSettings): StringShape {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const drop = Math.min(Math.max(length * sag.stringSagRatio, sag.stringSagMin), sag.stringSagMax);
  /* The control point sits below the straight line's midpoint; gravity always pulls down. */
  const control: Point = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + drop };
  /* A quadratic Bézier's point at t = 0.5 is ¼·start + ½·control + ¼·end. */
  const mid: Point = {
    x: 0.25 * a.x + 0.5 * control.x + 0.25 * b.x,
    y: 0.25 * a.y + 0.5 * control.y + 0.25 * b.y,
  };
  return { d: `M ${a.x} ${a.y} Q ${control.x} ${control.y} ${b.x} ${b.y}`, mid };
}

/** Zoom settings for scrolling. Values come from `board` in redstring.config.json. */
export interface WheelZoomSettings {
  /** Zoom per pixel scrolled with a mouse wheel or two-finger scroll. */
  wheelZoomSpeed: number;
  /** Zoom per pixel for trackpad pinches (reported as scrolling with Ctrl held). */
  pinchZoomSpeed: number;
  /** Smallest zoom allowed. */
  minZoom: number;
  /** Largest zoom allowed. */
  maxZoom: number;
}

/** The parts of a browser `WheelEvent` the zoom needs. */
export interface WheelInput {
  /** Distance scrolled; positive means scrolling down, which zooms out. */
  deltaY: number;
  /** Unit of `deltaY`: 0 pixels, 1 lines, 2 pages (Firefox can report lines). */
  deltaMode: number;
  /** True for trackpad pinches, which browsers report as scrolling with Ctrl held. */
  ctrlKey: boolean;
}

/**
 * The zoom level after one scroll or pinch event. Zoom is multiplied, not added to, so each
 * wheel notch zooms by the same percentage whether the board is zoomed in or out.
 * @param current The zoom level now (1 = actual size).
 * @param input The scroll event.
 * @param settings Speeds and limits from the config.
 * @returns The new zoom level, kept within the limits.
 */
export function nextWheelZoom(
  current: number,
  input: WheelInput,
  settings: WheelZoomSettings,
): number {
  const pixels = input.deltaY * (input.deltaMode === 1 ? 16 : input.deltaMode === 2 ? 800 : 1);
  const speed = input.ctrlKey ? settings.pinchZoomSpeed : settings.wheelZoomSpeed;
  const next = current * Math.exp(-pixels * speed);
  return Math.min(Math.max(next, settings.minZoom), settings.maxZoom);
}

/** A card's size in board units. */
export interface Size {
  /** Width. */
  width: number;
  /** Height. */
  height: number;
}

/** A rectangle on the board. */
export interface Rect {
  /** Left edge. */
  x: number;
  /** Top edge. */
  y: number;
  /** Width. */
  width: number;
  /** Height. */
  height: number;
}

/**
 * How big a card is: the item's own `board.width`/`board.height` if set, otherwise the
 * default size for its type from the config. Each dimension falls back on its own.
 * @param item The evidence item (only its `type` and `board` are used).
 * @param sizes Default sizes by type: `board.cardSizes` in the config.
 */
export function cardSize(
  item: Pick<Evidence, 'type' | 'board'>,
  sizes: Readonly<Record<EvidenceType, Size>>,
): Size {
  const fallback = sizes[item.type];
  return {
    width: item.board.width ?? fallback.width,
    height: item.board.height ?? fallback.height,
  };
}

/**
 * The part of the board the cards actually use, with a margin of cork around them. The cork
 * is drawn this size instead of the episode's full board size, so a board with few cards
 * isn't a sea of empty cork. Cards don't grow with their content, so this is exact.
 * @param cards Every card's top-left corner and size.
 * @param padding Cork to leave around the outermost cards, from the config.
 * @returns The area to draw, or `undefined` if there are no cards.
 */
export function cardBounds(cards: readonly Rect[], padding: number): Rect | undefined {
  if (cards.length === 0) return undefined;
  const x = Math.min(...cards.map((c) => c.x)) - padding;
  const y = Math.min(...cards.map((c) => c.y)) - padding;
  const right = Math.max(...cards.map((c) => c.x + c.width)) + padding;
  const bottom = Math.max(...cards.map((c) => c.y + c.height)) + padding;
  return { x, y, width: right - x, height: bottom - y };
}
