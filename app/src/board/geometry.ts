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

/** An SVG path for one string, plus the points that define its curve. */
export interface StringShape {
  /** The SVG path data: a quadratic curve from one pin to the other. */
  d: string;
  /** The lowest point of the curve's middle. */
  mid: Point;
  /** Where the string starts (one pin). */
  from: Point;
  /** The curve's control point, below the middle of the straight line between the pins. */
  control: Point;
  /** Where the string ends (the other pin). */
  to: Point;
}

/**
 * Where a card's pushpin is. The pin sits centered near the card's top edge; cards rotate
 * around it, so the pin (and any strings tied to it) stays put whatever the rotation.
 *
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
 *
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

  return {
    d: `M ${a.x} ${a.y} Q ${control.x} ${control.y} ${b.x} ${b.y}`,
    mid,
    from: a,
    control,
    to: b,
  };
}

/**
 * A point along a string.
 *
 * @param shape The string.
 * @param t How far along: 0 at its start, 1 at its end, 0.5 in the middle.
 */
export function pointOnString(shape: StringShape, t: number): Point {
  const { from: a, control: c, to: b } = shape;
  const u = 1 - t;

  return {
    x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
  };
}

/** How string labels are sized, to place them without measuring the page. From the config. */
export interface LabelMetrics {
  /** Average width of one character of label text. */
  labelCharWidth: number;
  /** Height of one line of label text. */
  labelLineHeight: number;
  /** Padding inside the label box, on each side horizontally. */
  labelPaddingX: number;
  /** Padding inside the label box, top and bottom. */
  labelPaddingY: number;
  /** Widest a label box gets before its text wraps. */
  labelMaxWidth: number;
  /** Space to keep between a label and any card. */
  labelClearance: number;
}

/**
 * Estimates the size of a string's label box from its text.
 *
 * @param text The label.
 * @param metrics Character width, line height, padding and maximum width.
 */
export function labelSize(text: string, metrics: LabelMetrics): Size {
  const textWidth = text.length * metrics.labelCharWidth;
  const inner = metrics.labelMaxWidth - 2 * metrics.labelPaddingX;
  const lines = Math.max(1, Math.ceil(textWidth / inner));

  return {
    width: Math.min(textWidth + 2 * metrics.labelPaddingX, metrics.labelMaxWidth),
    height: lines * metrics.labelLineHeight + 2 * metrics.labelPaddingY,
  };
}

/** Where along a string a label may go, best first: the middle, then further out. */
const LABEL_STOPS = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82];

/**
 * Picks where to put a string's label so it doesn't cover a card (or another label): the
 * middle of the string if that's clear, otherwise the clear spot nearest the middle. If no
 * spot is clear, the one that covers the least.
 *
 * @param shape The string.
 * @param size The label box's size.
 * @param obstacles Boxes the label must not cover: every card, and labels already placed.
 * @param clearance Extra space to keep around each obstacle.
 * @returns The center of the label box.
 */
export function placeLabel(
  shape: StringShape,
  size: Size,
  obstacles: readonly Rect[],
  clearance: number,
): Point {
  let best = pointOnString(shape, 0.5);
  let bestOverlap = Infinity;

  for (const t of LABEL_STOPS) {
    const center = pointOnString(shape, t);
    const box = {
      x: center.x - size.width / 2 - clearance,
      y: center.y - size.height / 2 - clearance,
      width: size.width + 2 * clearance,
      height: size.height + 2 * clearance,
    };
    const covered = obstacles.reduce((sum, rect) => sum + overlapArea(box, rect), 0);

    if (covered === 0) {
      return center;
    }

    if (covered < bestOverlap) {
      best = center;
      bestOverlap = covered;
    }
  }

  return best;
}

/**
 * Where to put a string's number while its card is picked: on the string, `gap` out from
 * the card (so it doesn't crowd the card or cover it), and clear of the numbers already
 * placed. Walks along the string from the card's pin until both are true, at most to
 * the string's middle.
 *
 * @param shape The string.
 * @param fromStart True if the picked card is at the string's start (`shape.from`), false if
 * it's at its end.
 * @param card The picked card's box.
 * @param taken Centers of the numbers already placed.
 * @param size Room each number needs: its width, plus a little space around it.
 * @param gap How far out from the card's edge the number's center sits, at least.
 * @returns The number's center.
 */
export function stringNumberSpot(
  shape: StringShape,
  fromStart: boolean,
  card: Rect,
  taken: readonly Point[],
  size: number,
  gap: number,
): Point {
  const away = Math.max(gap, size / 2);
  const outsideCard = (p: Point) =>
    p.x < card.x - away ||
    p.x > card.x + card.width + away ||
    p.y < card.y - away ||
    p.y > card.y + card.height + away;
  const clear = (p: Point) => taken.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= size);
  let firstOutside: Point | null = null;

  for (let step = 0; step <= 50; step++) {
    const along = step / 100;
    const point = pointOnString(shape, fromStart ? along : 1 - along);
    const pastCard = outsideCard(point);
    const isClear = clear(point);

    if (!pastCard) {
      continue;
    }

    firstOutside ??= point;

    if (isClear) {
      return point;
    }
  }

  /* Too crowded (or the other card is very close): the first spot past the card will do. */
  return firstOutside ?? pointOnString(shape, 0.5);
}

/** Where the board sits in its frame and how far it's zoomed (the pan-and-zoom library's state). */
export interface Camera {
  /** How far the board's left edge is from the frame's, in screen pixels. */
  x: number;
  /** How far the board's top edge is from the frame's, in screen pixels. */
  y: number;
  /** The zoom: screen pixels per board unit. */
  scale: number;
}

/** Settings for {@link cameraToCenter}: from `board` in the config. */
export interface CenterSettings {
  /** The zoom at which a card's text is readable: the board zooms in at least this far. */
  readableZoom: number;
  /** Space to keep between the box and the area's edges, in screen pixels. */
  viewMargin: number;
  /** The least the board zooms out. */
  minZoom: number;
  /** The most the board zooms in. */
  maxZoom: number;
}

/**
 * The camera that puts a box (a picked card, or a string's label) in the middle of an area,
 * readable: zoomed in to `readableZoom` if the board is zoomed out further than that, and
 * zoomed out only if the box wouldn't otherwise fit. In between, the zoom stays as it is.
 *
 * @param camera The camera now.
 * @param area Where to center the box: the part of the frame nothing covers, in screen
 * pixels from the frame's top left.
 * @param box The box as it is on screen now, in screen pixels from the frame's top left.
 * @param settings Zoom limits and the margin to keep.
 */
export function cameraToCenter(
  camera: Camera,
  area: Rect,
  box: Rect,
  settings: CenterSettings,
): Camera {
  const width = box.width / camera.scale;
  const height = box.height / camera.scale;
  const fits = Math.min(
    (area.width - 2 * settings.viewMargin) / width,
    (area.height - 2 * settings.viewMargin) / height,
  );
  const wanted = Math.min(Math.max(camera.scale, settings.readableZoom), fits);
  const scale = Math.min(settings.maxZoom, Math.max(settings.minZoom, wanted));
  /* The box's middle, in board units. */
  const middle = {
    x: (box.x + box.width / 2 - camera.x) / camera.scale,
    y: (box.y + box.height / 2 - camera.y) / camera.scale,
  };

  return {
    x: area.x + area.width / 2 - middle.x * scale,
    y: area.y + area.height / 2 - middle.y * scale,
    scale,
  };
}

/**
 * The part of the view left uncovered beside something drawn over it (a docked player in a
 * corner, say): the biggest of the strips to its left, right, above and below.
 *
 * @param view The visible area.
 * @param cover What covers part of it.
 * @returns The biggest uncovered strip, or the whole view if `cover` doesn't overlap it.
 */
export function viewBeside(view: Rect, cover: Rect): Rect {
  const uncovered = overlapArea(view, cover) === 0;

  const right = view.x + view.width;
  const bottom = view.y + view.height;
  const strips: Rect[] = [
    { ...view, width: cover.x - view.x },
    { ...view, x: cover.x + cover.width, width: right - (cover.x + cover.width) },
    { ...view, height: cover.y - view.y },
    { ...view, y: cover.y + cover.height, height: bottom - (cover.y + cover.height) },
  ];

  if (uncovered) {
    return view;
  }

  return strips.reduce((best, strip) =>
    strip.width * strip.height > best.width * best.height ? strip : best,
  );
}

/**
 * The area two rectangles share.
 *
 * @param a One rectangle.
 * @param b The other.
 */
export function overlapArea(a: Rect, b: Rect): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);

  return width > 0 && height > 0 ? width * height : 0;
}

/** Where one string goes in the lightbox. */
export interface LightboxStringPlace {
  /** Where the string ends: at the edge of the screen. */
  end: Point;
  /** Where its tag goes: partway out along the string, between the panel and the edge. */
  tag: Point;
}

/** Settings for {@link lightboxStringLayout}. From the config, in screen pixels. */
export interface LightboxStringSettings {
  /** How far a tag's center stays from the screen's left/right (x) and top/bottom (y) edges. */
  tagMargin: Point;
  /**
   * How far out a tag sits, as a fraction of the way from the panel's edge to the end of
   * its string: 0 at the panel, 1 at the end.
   */
  tagAt: number;
  /** Smallest space between two tags' boxes; a crowded tag is turned a little further round. */
  minGap: number;
}

/**
 * Lays out a card's strings in the lightbox. The strings leave the item's panel in the same
 * directions they leave its card on the board and run to the edge of the screen; each has a
 * tag partway along it, naming where it leads.
 *
 * @param directions Each string's direction on the board, as a vector from this card's pin
 * toward the other end (any length), in the order they're numbered.
 * @param viewport The screen's size.
 * @param panel The size of the item's panel, centered on the screen.
 * @param settings Tag margins, how far out tags sit, and the gap between tags.
 * @param tagSizes Each tag's size (an estimate is fine), in the same order as `directions`.
 * @returns Each string's end and tag position, in screen pixels, in the same order.
 */
export function lightboxStringLayout(
  directions: readonly Point[],
  viewport: Size,
  panel: Size,
  settings: LightboxStringSettings,
  tagSizes: readonly Size[],
): LightboxStringPlace[] {
  const center = { x: viewport.width / 2, y: viewport.height / 2 };
  /** How far a ray from the center travels before leaving a centered box of this half-size. */
  const reach = (dx: number, dy: number, halfW: number, halfH: number) =>
    Math.min(dx ? halfW / Math.abs(dx) : Infinity, dy ? halfH / Math.abs(dy) : Infinity);
  const placeAt = (angle: number): LightboxStringPlace => {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const toEdge = reach(dx, dy, center.x, center.y);
    const toPanel = Math.min(reach(dx, dy, panel.width / 2, panel.height / 2), toEdge);
    const along = toPanel + settings.tagAt * (toEdge - toPanel);
    const clamp = (value: number, margin: number, size: number) =>
      Math.min(Math.max(value, margin), Math.max(size - margin, margin));

    return {
      end: { x: center.x + dx * toEdge, y: center.y + dy * toEdge },
      tag: {
        x: clamp(center.x + dx * along, settings.tagMargin.x, viewport.width),
        y: clamp(center.y + dy * along, settings.tagMargin.y, viewport.height),
      },
    };
  };

  const places: LightboxStringPlace[] = [];
  /** A tag's box, centered on its place, grown by the gap to keep around it. */
  const boxAt = (tag: Point, size: Size): Rect => ({
    x: tag.x - size.width / 2 - settings.minGap / 2,
    y: tag.y - size.height / 2 - settings.minGap / 2,
    width: size.width + settings.minGap,
    height: size.height + settings.minGap,
  });
  const boxes: Rect[] = [];

  for (const [i, direction] of directions.entries()) {
    const size = tagSizes[i] ?? { width: 0, height: 0 };
    let angle = Math.atan2(direction.y, direction.x);
    let place = placeAt(angle);
    /* Turn a crowded tag clockwise in small steps until it's clear (at most half a turn). */
    const crowded = (p: LightboxStringPlace) =>
      boxes.some((box) => overlapArea(box, boxAt(p.tag, size)) > 0);

    for (let step = 0; step < 60 && crowded(place); step++) {
      angle += Math.PI / 60;
      place = placeAt(angle);
    }

    places.push(place);
    boxes.push(boxAt(place.tag, size));
  }

  return places;
}

/**
 * Sorts directions clockwise starting from straight up, the order a card's strings are
 * numbered in the lightbox, so the numbers go round like a clock.
 *
 * @param direction A vector on the board (y grows downwards).
 * @returns A number that sorts clockwise from 12 o'clock: 0 for up, growing clockwise.
 */
export function clockwiseFromUp(direction: Point): number {
  const angle = Math.atan2(direction.x, -direction.y);

  return angle < 0 ? angle + 2 * Math.PI : angle;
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

/** The parts of a browser `WheelEvent` needed to tell zooming from sideways panning. */
export interface ScrollInput extends WheelInput {
  /** Distance scrolled sideways; positive means scrolling right. */
  deltaX: number;
  /** True while Shift is held, which turns a mouse wheel sideways. */
  shiftKey: boolean;
}

/** What one scroll event does to the board: zoom it, or pan it sideways. */
export type WheelAction =
  | {
      /** Zoom with {@link nextWheelZoom}. */
      kind: 'zoom';
    }
  | {
      /** Pan sideways. */
      kind: 'pan';
      /** How far to move the view right, in screen pixels (negative moves it left). */
      pixels: number;
    };

/**
 * A scroll distance in pixels, whatever unit the browser reported it in.
 *
 * @param delta The distance, in the event's unit.
 * @param deltaMode The unit: 0 pixels, 1 lines, 2 pages.
 * @returns The distance in pixels.
 */
function scrollPixels(delta: number, deltaMode: number): number {
  if (deltaMode === 1) {
    return delta * 16;
  }

  if (deltaMode === 2) {
    return delta * 800;
  }

  return delta;
}

/**
 * Whether a scroll zooms the board or pans it sideways. Scrolling up and down zooms (as
 * does a trackpad pinch); scrolling sideways (a trackpad swipe, a tilting wheel, or a
 * wheel with Shift held) pans. On a diagonal swipe the bigger direction wins.
 *
 * @param input The scroll event.
 * @returns What to do with it.
 */
export function wheelAction(input: ScrollInput): WheelAction {
  /*
   * Most browsers report Shift+wheel as sideways already; some keep it in deltaY. Either way
   * it's all sideways.
   */
  const sideways = input.shiftKey ? input.deltaX || input.deltaY : input.deltaX;
  const upAndDown = input.shiftKey ? 0 : input.deltaY;
  const mostlySideways = Math.abs(sideways) > Math.abs(upAndDown);
  const pans = !input.ctrlKey && mostlySideways;

  if (!pans) {
    return { kind: 'zoom' };
  }

  return { kind: 'pan', pixels: scrollPixels(sideways, input.deltaMode) };
}

/**
 * The zoom level after one scroll or pinch event. Zoom is multiplied, not added to, so each
 * wheel notch zooms by the same percentage whether the board is zoomed in or out.
 *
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
  const pixels = scrollPixels(input.deltaY, input.deltaMode);
  const speed = input.ctrlKey ? settings.pinchZoomSpeed : settings.wheelZoomSpeed;
  const next = current * Math.exp(-pixels * speed);

  return Math.min(Math.max(next, settings.minZoom), settings.maxZoom);
}

/**
 * Keeps a pan within reach along one axis: any point on the board can be dragged to the
 * middle of the screen (so a card at the very edge can be read in the middle), but no
 * further, so the board can't be lost off screen.
 *
 * @param position Where the board's start edge is on screen, in screen pixels.
 * @param boardLength The board's length on screen, at the current zoom.
 * @param viewportLength The visible area's length.
 * @returns The position, moved back only if the board was dragged too far.
 */
export function panInReach(position: number, boardLength: number, viewportLength: number): number {
  const middle = viewportLength / 2;

  return Math.min(middle, Math.max(middle - boardLength, position));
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
 *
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
 * Groups cards into the rows the board reads in, top to bottom, each left to right. Cards on
 * a corkboard are never quite in line, so a card belongs to the current row if its middle is
 * within `rowTolerance` of the middle of the row's first (highest) card.
 *
 * @param cards Every card's box, in any order.
 * @param rowTolerance How far down a card's middle may sit and still be in the same row.
 * @returns The indexes of `cards`, row by row.
 */
function readingRows(cards: readonly Rect[], rowTolerance: number): number[][] {
  const middleY = (i: number) => cards[i]!.y + cards[i]!.height / 2;
  const byHeight = cards.map((_, i) => i).sort((a, b) => middleY(a) - middleY(b));
  const rows: number[][] = [];

  for (const i of byHeight) {
    const row = rows.at(-1);
    const sameRow = row !== undefined && middleY(i) - middleY(row[0]!) <= rowTolerance;

    if (sameRow) {
      row.push(i);
    } else {
      rows.push([i]);
    }
  }

  return rows.map((row) => row.sort((a, b) => cards[a]!.x - cards[b]!.x));
}

/**
 * Orders cards the way the board reads: row by row from the top, left to right within a row
 * (see {@link readingRows}).
 *
 * @param cards Every card's box, in any order.
 * @param rowTolerance How far down a card's middle may sit and still be in the same row.
 * @returns The indexes of `cards`, in reading order.
 */
export function readingOrder(cards: readonly Rect[], rowTolerance: number): number[] {
  return readingRows(cards, rowTolerance).flat();
}

/**
 * The card that reads next after a point on the bare cork, like the text after a click in a
 * document: the first card to its right in the same row, or else the first of the next row.
 * A point between two rows belongs to the lower one, before its first card.
 *
 * @param cards Every card's box, in reading order.
 * @param point The point, in the same units as the cards.
 * @param rowTolerance As for {@link readingOrder}.
 * @returns The card's index, or `cards.length` if the point is after the last card.
 */
export function nextCardAfter(cards: readonly Rect[], point: Point, rowTolerance: number): number {
  for (const row of readingRows(cards, rowTolerance)) {
    const bottom = Math.max(...row.map((i) => cards[i]!.y + cards[i]!.height));

    if (point.y > bottom) {
      continue;
    }

    const top = Math.min(...row.map((i) => cards[i]!.y));

    if (point.y < top) {
      return row[0]!;
    }

    const next = row.find((i) => cards[i]!.x + cards[i]!.width / 2 > point.x);

    if (next !== undefined) {
      return next;
    }

    /* Right of the row's last card: on to the next card after it. */
    return row.at(-1)! + 1;
  }

  return cards.length;
}

/**
 * The part of the board the cards actually use, with a margin of cork around them. The cork
 * is drawn this size instead of the episode's full board size, so a board with few cards
 * isn't a sea of empty cork. Cards don't grow with their content, so this is exact.
 *
 * @param cards Every card's top-left corner and size.
 * @param padding Cork to leave around the outermost cards, from the config.
 * @returns The area to draw, or `undefined` if there are no cards.
 */
export function cardBounds(cards: readonly Rect[], padding: number): Rect | undefined {
  if (cards.length === 0) {
    return undefined;
  }

  const x = Math.min(...cards.map((c) => c.x)) - padding;
  const y = Math.min(...cards.map((c) => c.y)) - padding;
  const right = Math.max(...cards.map((c) => c.x + c.width)) + padding;
  const bottom = Math.max(...cards.map((c) => c.y + c.height)) + padding;

  return { x, y, width: right - x, height: bottom - y };
}
