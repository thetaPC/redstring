/**
 * A card's strings in the order they're numbered, on the board and in the lightbox alike:
 * clockwise from straight up, like a clock face. Pure, so it's easy to test.
 */
import type { Connection } from '../player/cueEngine.ts';
import { clockwiseFromUp, type Point } from './geometry.ts';

/** One of a card's strings, seen from that card. */
export interface CardString {
  /** The string. */
  connection: Connection;
  /** Evidence ID of the card at its other end. */
  other: string;
  /** True if the card is the string's `from` end, false if it's the `to` end. */
  fromStart: boolean;
  /** Which way the string leaves the card: a vector from its pin to the other pin. */
  direction: Point;
}

/**
 * Finds a card's strings and numbers them: clockwise from straight up.
 *
 * @param cardId The card's evidence ID.
 * @param connections Every string on the board.
 * @param pins Every card's pin position, by evidence ID.
 * @returns The card's strings, number 1 first. Strings with a pin missing are left out.
 */
export function cardStringsInOrder(
  cardId: string,
  connections: readonly Connection[],
  pins: ReadonlyMap<string, Point>,
): CardString[] {
  const here = pins.get(cardId);

  if (!here) {
    return [];
  }

  const strings = connections.flatMap((connection) => {
    const fromStart = connection.from === cardId;
    const touchesCard = fromStart || connection.to === cardId;
    const other = fromStart ? connection.to : connection.from;

    if (!touchesCard) {
      return [];
    }

    const there = pins.get(other);

    if (!there) {
      return [];
    }

    return [
      { connection, other, fromStart, direction: { x: there.x - here.x, y: there.y - here.y } },
    ];
  });

  return strings.sort((a, b) => clockwiseFromUp(a.direction) - clockwiseFromUp(b.direction));
}
