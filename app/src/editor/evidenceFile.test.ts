/** Tests for the editor's card helpers (evidenceFile.ts). */
import { describe, expect, it } from 'vitest';
import type { Evidence } from '../data/types.generated.ts';
import { evidenceId, newCardPlacement, placeCard } from './evidenceFile.ts';

/** Every card is 100 by 50 here. */
const sizeOf = () => ({ width: 100, height: 50 });

describe('evidenceId', () => {
  it('makes a kebab-case ID from the title', () => {
    expect(evidenceId('The "Second" Letter: June 18, 2014', new Set(), 40)).toBe(
      'the-second-letter-june-18-2014',
    );
    expect(evidenceId('Café Müller', new Set(), 40)).toBe('cafe-muller');
  });

  it('stops at a whole word within the length, or cuts a single long word', () => {
    expect(evidenceId('Westfield planning board meeting', new Set(), 20)).toBe(
      'westfield-planning',
    );
    expect(evidenceId('Supercalifragilistic', new Set(), 5)).toBe('super');
  });

  it('adds a number when the ID is taken, and falls back to "card"', () => {
    expect(evidenceId('Second letter', new Set(['second-letter', 'second-letter-2']), 40)).toBe(
      'second-letter-3',
    );
    expect(evidenceId('???', new Set(), 40)).toBe('card');
  });
});

describe('newCardPlacement', () => {
  it('goes under the lowest card, at the left edge of the cards', () => {
    const items = [{ board: { x: 300, y: 10 } }, { board: { x: 120, y: 400 } }] as Evidence[];

    expect(newCardPlacement(items, sizeOf, 60)).toEqual({ x: 120, y: 510 });
    expect(newCardPlacement([], sizeOf, 60)).toEqual({ x: 60, y: 60 });
  });
});

describe('placeCard', () => {
  it('rounds to whole units and half degrees, keys in the schema order', () => {
    const placed = placeCard(
      { height: 200, x: 1, y: 2, width: 150 },
      { x: 10.6, y: -3.2, rotate: 4.3 },
    );

    expect(placed).toEqual({ x: 11, y: -3, rotate: 4.5, width: 150, height: 200 });
    expect(Object.keys(placed)).toEqual(['x', 'y', 'rotate', 'width', 'height']);
  });

  it('only adds a tilt to a card without one if it was tilted', () => {
    expect(placeCard({ x: 0, y: 0 }, { x: 5, y: 5, rotate: 0 })).toEqual({ x: 5, y: 5 });
    expect(placeCard({ x: 0, y: 0, rotate: 3 }, { x: 5, y: 5, rotate: 0 })).toEqual({
      x: 5,
      y: 5,
      rotate: 0,
    });
  });
});
