/** DOM ids for board elements, shared by the cards and the camera that looks for them. */

/**
 * The DOM id of an evidence item's card. The camera uses it to find the card when a focus
 * cue or keyboard navigation pans to it.
 *
 * @param evidenceId The item's id from evidence.json.
 */
export function cardElementId(evidenceId: string): string {
  return `card-${evidenceId}`;
}

/**
 * The class a draggable card carries (in the editor's tag mode), so the board's pan-and-zoom
 * leaves a drag on it alone. A plain class name, not a CSS module one: the library matches it
 * by name.
 */
export const DRAGGABLE_CARD_CLASS = 'board-draggable-card';
