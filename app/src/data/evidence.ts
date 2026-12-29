/**
 * Small facts about evidence items that several parts of the app need.
 */
import type { Evidence } from './types.generated.ts';

/** Evidence types shown with an image. `note` and `person` are typed cards and need none. */
const IMAGE_TYPES: ReadonlySet<Evidence['type']> = new Set([
  'photo',
  'document',
  'map',
  'clipping',
  'location',
]);

/**
 * True if an item should have an image but doesn't have one yet. Only possible while an
 * episode is `drafted`; the validator rejects it after that.
 *
 * @param item The evidence item.
 */
export function needsImage(item: Pick<Evidence, 'type' | 'src'>): boolean {
  return IMAGE_TYPES.has(item.type) && item.src === undefined;
}
