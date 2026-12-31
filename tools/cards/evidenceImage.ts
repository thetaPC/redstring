/** Fills in an evidence item's image fields, shared by the card tool and the map tool. */

/** The fields an evidence item needs once it has an image. */
export interface EvidenceImage {
  /** Alt text. */
  alt: string;
  /** Path of the image in the episode folder, e.g. `img/<id>.webp`. */
  src: string;
  /** Who made or holds the image. */
  credit: string;
  /** The image's license. */
  license: string;
  /** Where the image came from. */
  sourceUrl: string;
}

/** Keys that come after the image fields in evidence.json. */
const AFTER_IMAGE = new Set(['photoStyle', 'board', 'tags']);

/**
 * The evidence item with its image fields filled in, keeping the file's usual key order
 * (image fields after the caption, before `photoStyle` and the board placement). The item
 * itself is not changed.
 *
 * @param item The evidence item, as read from evidence.json.
 * @param image The image fields to set.
 */
export function withImage(
  item: Record<string, unknown>,
  image: EvidenceImage,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let placed = false;

  for (const [key, value] of Object.entries(item)) {
    const isImageField = key in image;
    const imageGoesHere = !placed && (isImageField || AFTER_IMAGE.has(key));

    if (imageGoesHere) {
      Object.assign(out, image);
      placed = true;
    }

    if (isImageField) {
      continue;
    }

    out[key] = value;
  }

  if (!placed) {
    Object.assign(out, image);
  }

  return out;
}
