/**
 * The editor's evidence.json side, as pure functions: making an ID for a new card, finding
 * where a new card goes, and moving or tilting a card. The file itself is written by
 * `formatEvidenceFile` (data/formatJson.ts).
 */
import type { BoardPlacement, Evidence } from '../data/types.generated.ts';

/** How a card's box is sized: its own `board.width`/`height`, or its type's default. */
export type SizeOf = (item: Evidence) => { width: number; height: number };

/**
 * An ID for a new card, from its title: kebab-case, at most `maxLength` characters, and not
 * one of `taken` (a number goes on the end if it is: `second-letter-2`).
 *
 * @param title The card's title.
 * @param taken The IDs already used.
 * @param maxLength The longest the ID may be, before any number is added.
 */
export function evidenceId(title: string, taken: ReadonlySet<string>, maxLength: number): string {
  const words = title
    .normalize('NFKD')
    /* Accents split off by NFKD are dropped, so "Müller" becomes "muller". */
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  let base = '';

  for (const word of words) {
    const longer = base === '' ? word : `${base}-${word}`;

    if (longer.length > maxLength && base !== '') {
      break;
    }

    base = longer.slice(0, maxLength);
  }

  if (base === '') {
    base = 'card';
  }

  let id = base;

  for (let number = 2; taken.has(id); number += 1) {
    id = `${base}-${number}`;
  }

  return id;
}

/**
 * Where a new card goes: at the left edge of the cards already there, `gap` below the lowest
 * one, untilted. From there it's dragged into place.
 *
 * @param items The cards already on the board.
 * @param sizeOf How big each card is.
 * @param gap The space between the lowest card and the new one, in board units.
 */
export function newCardPlacement(
  items: readonly Evidence[],
  sizeOf: SizeOf,
  gap: number,
): BoardPlacement {
  if (items.length === 0) {
    return { x: gap, y: gap };
  }

  const left = Math.min(...items.map((item) => item.board.x));
  const bottom = Math.max(...items.map((item) => item.board.y + sizeOf(item).height));

  return { x: Math.round(left), y: Math.round(bottom + gap) };
}

/**
 * A card's placement after it's moved or tilted, with its keys in the schema's order (x, y,
 * rotate, width, height). Positions are whole board units and tilts half degrees; a card that
 * had no tilt only gets one if it was tilted.
 *
 * @param board The placement before.
 * @param change Where it moved to, and its new tilt.
 */
export function placeCard(
  board: BoardPlacement,
  change: { x: number; y: number; rotate: number },
): BoardPlacement {
  const rotate = Math.round(change.rotate * 2) / 2;
  const keepsTilt = board.rotate !== undefined || rotate !== 0;
  const placed: BoardPlacement = { x: Math.round(change.x), y: Math.round(change.y) };

  if (keepsTilt) {
    placed.rotate = rotate;
  }

  if (board.width !== undefined) {
    placed.width = board.width;
  }

  if (board.height !== undefined) {
    placed.height = board.height;
  }

  return placed;
}
