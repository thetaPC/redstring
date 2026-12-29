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
