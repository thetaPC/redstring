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

/**
 * The evidence item with its image fields filled in, keeping the file's usual key order
 * (image fields after the caption, before the board placement). The item itself is not
 * changed.
 *
 * @param item The evidence item, as read from evidence.json.
 * @param image The image fields to set.
 */
export function withImage(
  item: Record<string, unknown>,
  image: EvidenceImage,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(item)) {
    if (key in image) {
      continue;
    }

    if (key === 'board') {
      Object.assign(out, image);
    }

    out[key] = value;
  }

  const hadSrc = 'src' in out;

  if (!hadSrc) {
    Object.assign(out, image);
  }

  return out;
}
