/** Tests for pin positions, string shapes and scroll-zoom steps in geometry.ts. */
import { describe, expect, it } from 'vitest';
import {
  cardBounds,
  cardSize,
  nextWheelZoom,
  pinPoint,
  stringShape,
  type SagSettings,
  type WheelZoomSettings,
} from './geometry.ts';

/** Sag settings used by these tests: 10% of the length, between 20 and 100. */
const sag: SagSettings = { stringSagRatio: 0.1, stringSagMin: 20, stringSagMax: 100 };

describe('pinPoint', () => {
  it('centres the pin near the top of the card', () => {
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
