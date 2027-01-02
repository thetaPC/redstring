/**
 * Moving a card with the keys, in tag mode, for anyone who can't (or would rather not) drag:
 * pick a card, press M, then the arrow keys move it, [ and ] tilt it, Enter places it and Esc
 * puts it back where it was. Placing it is one step to undo, as a drag is.
 */
import { useState } from 'react';
import type { BoardPlacement, Evidence } from '../data/types.generated.ts';
import { placeCard } from './evidenceFile.ts';

/** A card being moved with the keys. */
export interface CardMove {
  /** The card's evidence ID. */
  id: string;
  /** Where it was before the move, for putting it back. */
  start: BoardPlacement;
  /** Where it is now. */
  board: BoardPlacement;
}

/** What {@link useCardMove} needs. */
export interface CardMoveOptions {
  /** Every card, as it stands. */
  cards: readonly Evidence[];
  /** The most a card may be tilted either way, in degrees. */
  maxTilt: number;
  /** Keeps the card where it is now (one step to undo). */
  commit: (id: string, board: BoardPlacement) => void;
}

/** The card being moved, and what can be done with it. */
export interface CardMoving {
  /** The card being moved, or `null`. */
  move: CardMove | null;
  /** Starts moving a card. */
  begin: (id: string) => void;
  /** Moves the card by this much, in board units. */
  shift: (dx: number, dy: number) => void;
  /** Tilts the card by this much, in degrees (positive = clockwise), within the limit. */
  tilt: (degrees: number) => void;
  /** Leaves the card where it is now. */
  place: () => void;
  /** Puts the card back where it was. */
  putBack: () => void;
}

/**
 * Moving a card with the keys.
 *
 * @param options The cards, the tilt limit, and how to keep a move.
 */
export function useCardMove(options: CardMoveOptions): CardMoving {
  const { cards, maxTilt, commit } = options;
  const [move, setMove] = useState<CardMove | null>(null);

  /**
   * The card's placement after a change, rounded as evidence.json keeps it.
   *
   * @param board Where it is now.
   * @param change How far to move it and how much to tilt it.
   */
  const changed = (
    board: BoardPlacement,
    change: { dx: number; dy: number; degrees: number },
  ): BoardPlacement => {
    const rotate = Math.min(maxTilt, Math.max(-maxTilt, (board.rotate ?? 0) + change.degrees));

    return placeCard(board, { x: board.x + change.dx, y: board.y + change.dy, rotate });
  };

  const begin = (id: string) => {
    const item = cards.find((card) => card.id === id);

    if (item) {
      setMove({ id, start: item.board, board: item.board });
    }
  };

  const shift = (dx: number, dy: number) => {
    if (move) {
      setMove({ ...move, board: changed(move.board, { dx, dy, degrees: 0 }) });
    }
  };

  const tilt = (degrees: number) => {
    if (move) {
      setMove({ ...move, board: changed(move.board, { dx: 0, dy: 0, degrees }) });
    }
  };

  const place = () => {
    const unchanged = move !== null && JSON.stringify(move.board) === JSON.stringify(move.start);

    if (move && !unchanged) {
      commit(move.id, move.board);
    }

    setMove(null);
  };

  const putBack = () => setMove(null);

  return { move, begin, shift, tilt, place, putBack };
}
