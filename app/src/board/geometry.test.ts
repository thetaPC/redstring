/**
 * Tests for pin positions, string shapes, label placement, the lightbox's string ends and
 * scroll-zoom steps and how far the board can be panned in geometry.ts.
 */
import { describe, expect, it } from 'vitest';
import {
  cameraToCenter,
  cardBounds,
  cardSize,
  clockwiseFromUp,
  labelSize,
  lightboxStringLayout,
  nextWheelZoom,
  wheelAction,
  panInReach,
  overlapArea,
  pinPoint,
  placeLabel,
  pointOnString,
  nextCardAfter,
  readingOrder,
  stringNumberSpot,
  stringShape,
  viewBeside,
  type LabelMetrics,
  type SagSettings,
  type WheelZoomSettings,
} from './geometry.ts';

/** Sag settings used by these tests: 10% of the length, between 20 and 100. */
const sag: SagSettings = { stringSagRatio: 0.1, stringSagMin: 20, stringSagMax: 100 };

describe('pinPoint', () => {
  it('centers the pin near the top of the card', () => {
    expect(pinPoint({ x: 100, y: 50 }, 200, 14)).toEqual({ x: 200, y: 64 });
  });

  it('ignores rotation, because cards rotate around their pin', () => {
    expect(pinPoint({ x: 100, y: 50, rotate: 12 }, 200, 14)).toEqual({ x: 200, y: 64 });
  });
});

describe('stringShape', () => {
  it('draws a quadratic curve from pin to pin', () => {
    const { d } = stringShape({ x: 0, y: 0 }, { x: 400, y: 0 }, sag);

    expect(d).toBe('M 0 0 Q 200 40 400 0');
  });

  it('puts the label at the middle of the curve, halfway down the sag', () => {
    expect(stringShape({ x: 0, y: 0 }, { x: 400, y: 0 }, sag).mid).toEqual({ x: 200, y: 20 });
  });

  it('sags at least the minimum for short strings', () => {
    expect(stringShape({ x: 0, y: 0 }, { x: 50, y: 0 }, sag).d).toBe('M 0 0 Q 25 20 50 0');
  });

  it('sags at most the maximum for long strings', () => {
    expect(stringShape({ x: 0, y: 0 }, { x: 5000, y: 0 }, sag).d).toBe('M 0 0 Q 2500 100 5000 0');
  });

  it('sags downwards even when the string runs uphill', () => {
    const { d } = stringShape({ x: 0, y: 300 }, { x: 400, y: 0 }, sag);

    expect(d).toBe('M 0 300 Q 200 200 400 0');
  });
});

describe('nextWheelZoom', () => {
  /** The real speeds from the config, with limits from 0.05 to 4. */
  const zoom: WheelZoomSettings = {
    wheelZoomSpeed: 0.0015,
    pinchZoomSpeed: 0.01,
    minZoom: 0.05,
    maxZoom: 4,
  };
  /** One mouse-wheel notch: about 100 px. Positive scrolls down (zooms out). */
  const notch = (direction: 1 | -1) => ({ deltaY: 100 * direction, deltaMode: 0, ctrlKey: false });

  it('zooms by the same percentage per notch at any zoom level', () => {
    const outFromOne = nextWheelZoom(1, notch(1), zoom) / 1;
    const outFromFar = nextWheelZoom(0.2, notch(1), zoom) / 0.2;

    expect(outFromOne).toBeCloseTo(outFromFar, 10);
    expect(outFromOne).toBeCloseTo(0.86, 2);
  });

  it('zooms in and back out to the same place', () => {
    const zoomedIn = nextWheelZoom(0.4, notch(-1), zoom);

    expect(zoomedIn).toBeGreaterThan(0.4);
    expect(nextWheelZoom(zoomedIn, notch(1), zoom)).toBeCloseTo(0.4, 10);
  });

  it('needs many notches to cross the whole zoom range, not one', () => {
    let scale = 0.4;
    let notches = 0;

    while (scale > zoom.minZoom) {
      scale = nextWheelZoom(scale, notch(1), zoom);
      notches++;
    }

    expect(notches).toBeGreaterThan(10);
  });

  it('uses the pinch speed for trackpad pinches', () => {
    const pinch = { deltaY: 10, deltaMode: 0, ctrlKey: true };

    expect(nextWheelZoom(1, pinch, zoom)).toBeCloseTo(Math.exp(-0.1), 10);
  });

  it('converts Firefox line scrolling to pixels', () => {
    const lines = { deltaY: 3, deltaMode: 1, ctrlKey: false };

    expect(nextWheelZoom(1, lines, zoom)).toBeCloseTo(Math.exp(-48 * 0.0015), 10);
  });

  it('stays within the zoom limits', () => {
    expect(nextWheelZoom(0.06, { deltaY: 5000, deltaMode: 0, ctrlKey: false }, zoom)).toBe(0.05);
    expect(nextWheelZoom(3.9, { deltaY: -5000, deltaMode: 0, ctrlKey: false }, zoom)).toBe(4);
  });
});

describe('wheelAction', () => {
  /** A scroll with nothing held, in pixels. */
  const scroll = (deltaX: number, deltaY: number) => ({
    deltaX,
    deltaY,
    deltaMode: 0,
    ctrlKey: false,
    shiftKey: false,
  });

  it('zooms when scrolling up and down', () => {
    expect(wheelAction(scroll(0, 100))).toEqual({ kind: 'zoom' });
  });

  it('pans when scrolling sideways', () => {
    expect(wheelAction(scroll(40, 0))).toEqual({ kind: 'pan', pixels: 40 });
    expect(wheelAction(scroll(-40, 0))).toEqual({ kind: 'pan', pixels: -40 });
  });

  it('goes with the bigger direction on a diagonal swipe', () => {
    expect(wheelAction(scroll(30, 10))).toEqual({ kind: 'pan', pixels: 30 });
    expect(wheelAction(scroll(10, 30))).toEqual({ kind: 'zoom' });
  });

  it('pans with Shift held, whichever way the browser reports it', () => {
    const turned = { ...scroll(100, 0), shiftKey: true };
    const kept = { ...scroll(0, 100), shiftKey: true };

    expect(wheelAction(turned)).toEqual({ kind: 'pan', pixels: 100 });
    expect(wheelAction(kept)).toEqual({ kind: 'pan', pixels: 100 });
  });

  it('always zooms on a trackpad pinch', () => {
    expect(wheelAction({ ...scroll(30, 10), ctrlKey: true })).toEqual({ kind: 'zoom' });
  });

  it('converts Firefox line scrolling to pixels', () => {
    expect(wheelAction({ ...scroll(3, 0), deltaMode: 1 })).toEqual({ kind: 'pan', pixels: 48 });
  });
});

describe('cardSize', () => {
  const sizes = {
    photo: { width: 220, height: 270 },
    location: { width: 220, height: 270 },
    document: { width: 220, height: 290 },
    clipping: { width: 200, height: 260 },
    map: { width: 260, height: 230 },
    note: { width: 180, height: 170 },
    person: { width: 170, height: 200 },
  };

  it("uses the default size for the item's type", () => {
    expect(cardSize({ type: 'note', board: { x: 0, y: 0 } }, sizes)).toEqual({
      width: 180,
      height: 170,
    });
  });

  it('lets an item override either dimension', () => {
    expect(cardSize({ type: 'photo', board: { x: 0, y: 0, width: 300 } }, sizes)).toEqual({
      width: 300,
      height: 270,
    });
  });
});

describe('cardBounds', () => {
  it('wraps cards of any size with a margin of cork, wherever they are on the board', () => {
    const cards = [
      { x: 500, y: 400, width: 200, height: 250 },
      { x: 900, y: 600, width: 100, height: 100 },
    ];

    expect(cardBounds(cards, 50)).toEqual({ x: 450, y: 350, width: 600, height: 400 });
  });

  it('has nothing to wrap when there are no cards', () => {
    expect(cardBounds([], 50)).toBeUndefined();
  });
});

/** Label sizes used by these tests: 10 units a character, one 20-unit line up to 200 wide. */
const metrics: LabelMetrics = {
  labelCharWidth: 10,
  labelLineHeight: 20,
  labelPaddingX: 10,
  labelPaddingY: 5,
  labelMaxWidth: 200,
  labelClearance: 4,
};

describe('pointOnString', () => {
  it('runs from one pin to the other through the sagging middle', () => {
    const shape = stringShape({ x: 0, y: 0 }, { x: 400, y: 0 }, sag);

    expect(pointOnString(shape, 0)).toEqual({ x: 0, y: 0 });
    expect(pointOnString(shape, 1)).toEqual({ x: 400, y: 0 });
    expect(pointOnString(shape, 0.5)).toEqual(shape.mid);
  });
});

describe('labelSize', () => {
  it('fits short labels to their text and wraps long ones', () => {
    expect(labelSize('one county', metrics)).toEqual({ width: 120, height: 30 });
    expect(labelSize('x'.repeat(40), metrics)).toEqual({ width: 200, height: 70 });
  });
});

describe('placeLabel', () => {
  const shape = stringShape({ x: 0, y: 0 }, { x: 1000, y: 0 }, sag);
  const size = { width: 100, height: 30 };

  it('uses the middle of the string when nothing is there', () => {
    expect(placeLabel(shape, size, [], 4)).toEqual(shape.mid);
  });

  it('moves along the string to get clear of a card in the middle', () => {
    const card = { x: 400, y: 0, width: 200, height: 200 };
    const center = placeLabel(shape, size, [card], 4);

    expect(center).not.toEqual(shape.mid);
    const box = { x: center.x - 54, y: center.y - 19, width: 108, height: 38 };

    expect(overlapArea(box, card)).toBe(0);
  });

  it('settles for the least covered spot when nothing is clear', () => {
    const wall = { x: -100, y: -100, width: 1200, height: 400 };

    expect(placeLabel(shape, size, [wall], 4)).toEqual(shape.mid);
  });
});

describe('stringNumberSpot', () => {
  /* A card 200 wide and 100 tall with its pin at (100, 10); strings run right, to x = 600. */
  const card = { x: 0, y: 0, width: 200, height: 100 };
  const flat: SagSettings = { stringSagRatio: 0, stringSagMin: 0, stringSagMax: 0 };
  const shape = stringShape({ x: 100, y: 10 }, { x: 600, y: 10 }, flat);

  it('puts the number on the string, the gap out from the card edge', () => {
    const spot = stringNumberSpot(shape, true, card, [], 24, 30);

    expect(spot.y).toBeCloseTo(10);
    expect(spot.x).toBeGreaterThan(230);
    expect(spot.x).toBeLessThan(240);
  });

  it('walks from whichever end the card is at', () => {
    const reversed = stringShape({ x: 600, y: 10 }, { x: 100, y: 10 }, flat);
    const back = stringNumberSpot(reversed, false, card, [], 24, 30);
    const forth = stringNumberSpot(shape, true, card, [], 24, 30);

    expect(back.x).toBeCloseTo(forth.x);
    expect(back.y).toBeCloseTo(forth.y);
  });

  it('moves further out to stay clear of numbers already placed', () => {
    const first = stringNumberSpot(shape, true, card, [], 24, 30);
    const second = stringNumberSpot(shape, true, card, [first], 24, 30);

    expect(second.x - first.x).toBeGreaterThanOrEqual(24);
  });
});

describe('readingOrder', () => {
  /** A 100 × 100 card at (x, y). */
  const at = (x: number, y: number) => ({ x, y, width: 100, height: 100 });

  it('reads row by row from the top, left to right within a row', () => {
    const cards = [at(400, 300), at(0, 0), at(200, 300), at(300, 10)];

    expect(readingOrder(cards, 50)).toEqual([1, 3, 2, 0]);
  });

  it('keeps a slightly lower card in the row it belongs to', () => {
    /* The right card sits 40 lower than the left one: still the same row. */
    const cards = [at(300, 40), at(0, 0), at(0, 300)];

    expect(readingOrder(cards, 50)).toEqual([1, 0, 2]);
  });

  it('starts a new row once a card sits further down than the tolerance', () => {
    const cards = [at(0, 0), at(300, 60)];

    expect(readingOrder(cards, 50)).toEqual([0, 1]);
    expect(readingOrder([at(300, 0), at(0, 60)], 50)).toEqual([0, 1]);
  });
});

describe('nextCardAfter', () => {
  /** Two rows of 100 × 100 cards, in reading order: three on top, two below. */
  const cards = [
    [0, 0],
    [200, 20],
    [400, 0],
    [0, 300],
    [200, 300],
  ].map(([x, y]) => ({ x: x!, y: y!, width: 100, height: 100 }));
  const next = (x: number, y: number) => nextCardAfter(cards, { x, y }, 50);

  it('is the card to the right, between two cards', () => {
    expect(next(150, 50)).toBe(1);
    expect(next(350, 50)).toBe(2);
    expect(next(150, 350)).toBe(4);
  });

  it('is the first card of the next row, past the end of a row or between rows', () => {
    expect(next(550, 50)).toBe(3);
    expect(next(450, 200)).toBe(3);
  });

  it('is the first card above them all, and none after the last', () => {
    expect(next(450, -20)).toBe(0);
    expect(next(350, 350)).toBe(5);
    expect(next(0, 450)).toBe(5);
    expect(nextCardAfter([], { x: 0, y: 0 }, 50)).toBe(0);
  });
});

describe('viewBeside', () => {
  const view = { x: 0, y: 0, width: 1400, height: 800 };

  it('keeps the whole view when nothing covers it', () => {
    expect(viewBeside(view, { x: 1500, y: 0, width: 100, height: 100 })).toEqual(view);
  });

  it('takes the biggest strip beside a player docked in the corner', () => {
    /* Left of it: 1000 × 800; above it: 1400 × 500. */
    expect(viewBeside(view, { x: 1000, y: 500, width: 380, height: 280 })).toEqual({
      x: 0,
      y: 0,
      width: 1000,
      height: 800,
    });
  });
});

describe('cameraToCenter', () => {
  /* A 1000 × 800 area at the frame's top left; its middle is (500, 400). */
  const area = { x: 0, y: 0, width: 1000, height: 800 };
  const settings = { readableZoom: 1, viewMargin: 20, minZoom: 0.05, maxZoom: 4 };

  it('zooms in to the readable zoom and centers the box', () => {
    /* At zoom 0.5 a 220 × 270 card is 110 × 135 on screen; its middle is board (400, 300). */
    const camera = { x: 0, y: 0, scale: 0.5 };
    const next = cameraToCenter(
      camera,
      area,
      { x: 145, y: 82.5, width: 110, height: 135 },
      settings,
    );

    expect(next).toEqual({ x: 100, y: 100, scale: 1 });
  });

  it('keeps a closer zoom that still fits', () => {
    const camera = { x: 0, y: 0, scale: 2 };
    const next = cameraToCenter(camera, area, { x: 0, y: 0, width: 440, height: 540 }, settings);

    expect(next.scale).toBe(2);
    expect(next.x + 110 * 2).toBeCloseTo(500);
    expect(next.y + 135 * 2).toBeCloseTo(400);
  });

  it('zooms out just enough for a box too big for the area', () => {
    /* 400 board units tall: 760 px fit, so the zoom is 1.9. */
    const camera = { x: 0, y: 0, scale: 3 };
    const next = cameraToCenter(camera, area, { x: 0, y: 0, width: 300, height: 1200 }, settings);

    expect(next.scale).toBeCloseTo(1.9);
  });

  it('centers in the area, not the whole frame', () => {
    const strip = { x: 400, y: 0, width: 600, height: 800 };
    const camera = { x: 0, y: 0, scale: 1 };
    const next = cameraToCenter(camera, strip, { x: 0, y: 0, width: 100, height: 100 }, settings);

    expect(next).toEqual({ x: 650, y: 350, scale: 1 });
  });
});

describe('lightboxStringLayout', () => {
  const viewport = { width: 1000, height: 800 };
  const panel = { width: 400, height: 300 };
  const settings = { tagMargin: { x: 100, y: 40 }, tagAt: 0.5, minGap: 40 };

  it('runs each string to the screen edge, with its tag partway out from the panel', () => {
    const [right, up] = lightboxStringLayout(
      [
        { x: 10, y: 0 },
        { x: 0, y: -3 },
      ],
      viewport,
      panel,
      settings,
      [],
    );

    /* Right: the panel's edge is at 700, the screen's at 1000, so the tag is at 850. */
    expect(right).toEqual({ end: { x: 1000, y: 400 }, tag: { x: 850, y: 400 } });
    /* Up: the panel's edge is at 250, the screen's at 0, so the tag is at 125. */
    expect(up!.end.y).toBeCloseTo(0);
    expect(up!.tag.x).toBeCloseTo(500);
    expect(up!.tag.y).toBeCloseTo(125);
  });

  it('keeps tags inside the margins', () => {
    const [place] = lightboxStringLayout(
      [{ x: 1, y: 0 }],
      viewport,
      panel,
      {
        ...settings,
        tagAt: 1,
      },
      [],
    );

    expect(place!.tag.x).toBe(900);
  });

  it('turns crowded tags apart until their boxes do not overlap', () => {
    const size = { width: 160, height: 34 };
    const places = lightboxStringLayout(
      [
        { x: 0, y: 1 },
        { x: 0.1, y: 1 },
      ],
      viewport,
      panel,
      settings,
      [size, size],
    );
    const [a, b] = places.map((p) => p.tag);
    const apartX = Math.abs(a!.x - b!.x) >= size.width + settings.minGap;
    const apartY = Math.abs(a!.y - b!.y) >= size.height + settings.minGap;

    expect(apartX || apartY).toBe(true);
  });
});

describe('clockwiseFromUp', () => {
  it('orders directions like a clock face, starting at 12', () => {
    const up = clockwiseFromUp({ x: 0, y: -1 });
    const right = clockwiseFromUp({ x: 1, y: 0 });
    const down = clockwiseFromUp({ x: 0, y: 1 });
    const left = clockwiseFromUp({ x: -1, y: 0 });

    expect(up).toBe(0);
    expect(up < right && right < down && down < left).toBe(true);
  });
});

describe('panInReach', () => {
  it('lets any point on the board reach the middle of the screen', () => {
    /* A 2000 px board in a 1000 px window: its edges may come in as far as x = 500. */
    expect(panInReach(400, 2000, 1000)).toBe(400);
    expect(panInReach(-1400, 2000, 1000)).toBe(-1400);
  });

  it('stops the board going further than that', () => {
    expect(panInReach(800, 2000, 1000)).toBe(500);
    expect(panInReach(-1800, 2000, 1000)).toBe(-1500);
  });
});
