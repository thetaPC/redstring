/** Tests for pickFor: stable picks that spread across the palette. */
import { describe, expect, it } from 'vitest';
import { pickFor } from './variety.ts';

describe('pickFor', () => {
  it('always picks the same entry for the same key', () => {
    expect(pickFor('lake-city-iowa', ['a', 'b', 'c'])).toBe(
      pickFor('lake-city-iowa', ['a', 'b', 'c']),
    );
  });

  it('spreads different keys across the options', () => {
    const picks = new Set(
      Array.from({ length: 50 }, (_, i) => pickFor(`item-${i}`, [1, 2, 3, 4, 5])),
    );

    expect(picks.size).toBe(5);
  });
});
