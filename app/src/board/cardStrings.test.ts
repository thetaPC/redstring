/** Tests for numbering a card's strings. */
import { describe, expect, it } from 'vitest';
import { cardStringsInOrder } from './cardStrings.ts';

/** A card in the middle and one card on each side of it. */
const pins = new Map([
  ['hub', { x: 0, y: 0 }],
  ['above', { x: 0, y: -100 }],
  ['right', { x: 100, y: 0 }],
  ['below', { x: 0, y: 100 }],
  ['left', { x: -100, y: 0 }],
]);

/** A reviewed string between two cards. */
const string = (cueId: string, from: string, to: string) => ({ cueId, from, to, reviewed: true });

describe('cardStringsInOrder', () => {
  it('numbers strings clockwise from straight up, from either end', () => {
    const strings = cardStringsInOrder(
      'hub',
      [
        string('c1', 'hub', 'left'),
        string('c2', 'below', 'hub'),
        string('c3', 'hub', 'above'),
        string('c4', 'right', 'hub'),
      ],
      pins,
    );

    expect(strings.map((s) => s.other)).toEqual(['above', 'right', 'below', 'left']);
    expect(strings.map((s) => s.fromStart)).toEqual([true, false, false, true]);
    expect(strings[1]!.direction).toEqual({ x: 100, y: 0 });
  });

  it("leaves out other cards' strings and strings with a missing pin", () => {
    const strings = cardStringsInOrder(
      'hub',
      [string('c1', 'left', 'right'), string('c2', 'hub', 'gone'), string('c3', 'hub', 'below')],
      pins,
    );

    expect(strings.map((s) => s.connection.cueId)).toEqual(['c3']);
  });
});
