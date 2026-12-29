/**
 * Tests for converting times between an episode's main version and another version.
 * The anchors below describe a version with a 40 s intro that also runs 4% slower until
 * 500 s (the main version's 500 s takes 520 s here), then stays 60 s behind.
 */
import { describe, expect, it } from 'vitest';
import type { Anchor } from '../data/types.generated.ts';
import { mainToSource, sourceToMain } from './sourceTime.ts';

/** Two anchors: the first spoken words, and a line at the main version's 500 s. */
const anchors: Anchor[] = [
  { main: 0, source: 40 },
  { main: 500, source: 560 },
];

describe('mainToSource', () => {
  it.each([
    [0, 40],
    [250, 300],
    [500, 560],
    [900, 960],
  ])('main %s s → source %s s', (main, source) => {
    expect(mainToSource(main, anchors)).toBeCloseTo(source, 9);
  });

  it('shifts times before the first anchor by its offset', () => {
    const late: Anchor[] = [{ main: 100, source: 130 }];

    expect(mainToSource(10, late)).toBe(40);
  });

  it('treats one anchor as a fixed offset', () => {
    expect(mainToSource(1234, [{ main: 0, source: 12.5 }])).toBe(1246.5);
  });

  it('interpolates across more than two anchors', () => {
    const three: Anchor[] = [
      { main: 0, source: 0 },
      { main: 100, source: 100 },
      { main: 200, source: 300 },
    ];

    expect(mainToSource(50, three)).toBe(50);
    expect(mainToSource(150, three)).toBe(200);
  });
});

describe('sourceToMain', () => {
  it.each([
    [40, 0],
    [300, 250],
    [560, 500],
    [960, 900],
  ])('source %s s → main %s s', (source, main) => {
    expect(sourceToMain(source, anchors)).toBeCloseTo(main, 9);
  });

  it('gives a negative main time during an intro the main version does not have', () => {
    expect(sourceToMain(10, anchors)).toBe(-30);
  });

  it('round-trips with mainToSource', () => {
    for (const main of [0, 1, 123.4, 499.9, 500, 777]) {
      expect(sourceToMain(mainToSource(main, anchors), anchors)).toBeCloseTo(main, 9);
    }
  });
});

describe('without anchors', () => {
  it('leaves times unchanged', () => {
    expect(mainToSource(42, undefined)).toBe(42);
    expect(mainToSource(42, [])).toBe(42);
    expect(sourceToMain(42, undefined)).toBe(42);
  });
});

it('passes Infinity and NaN through unchanged', () => {
  expect(mainToSource(Infinity, anchors)).toBe(Infinity);
  expect(Number.isNaN(sourceToMain(Number.NaN, anchors))).toBe(true);
});
