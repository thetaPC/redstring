/**
 * Converts times between an episode's main version and another version of it (for example
 * the Spotify audio and the YouTube video), using the source's anchors.
 *
 * Cue times are always measured on the main version: the first entry in episode.json's
 * `sources`. When a listener picks another version, the player converts:
 *
 *   - what the player reports → main time, to ask the cue engine what the board shows
 *     ({@link sourceToMain});
 *   - main time → player time, to seek the player, e.g. when a card is clicked
 *     ({@link mainToSource}).
 *
 * An anchor is one moment heard in both versions: `{ main: 1500, source: 1583 }` means
 * 25:00 in the main version is 26:23 in this one. Between two anchors, time is converted
 * proportionally (a straight line between them). Before the first anchor and after the
 * last, the nearest anchor's offset applies. With no anchors, both versions are assumed to
 * have the same timing.
 *
 * Example with anchors at {main 0, source 40} and {main 500, source 560}:
 *
 *   main   0 → source  40   (40 s intro only in this version)
 *   main 250 → source 300   (halfway between the anchors: 40 + 250 × 520/500)
 *   main 900 → source 960   (after the last anchor: +60 s offset)
 */
import type { Anchor } from '../data/types.generated.ts';

/**
 * Converts a time in the main version to the same moment in another version.
 *
 * @param mainTime Seconds into the main version.
 * @param anchors The other version's anchors, sorted by time (the validator enforces this).
 * Missing or empty means identical timing.
 * @returns Seconds into the other version.
 */
export function mainToSource(mainTime: number, anchors: readonly Anchor[] | undefined): number {
  return convert(mainTime, anchors, 'main', 'source');
}

/**
 * Converts a time in another version to the same moment in the main version.
 *
 * @param sourceTime Seconds into the other version, as its player reports.
 * @param anchors That version's anchors, sorted by time.
 * Missing or empty means identical timing.
 * @returns Seconds into the main version, the timeline cue times use.
 */
export function sourceToMain(sourceTime: number, anchors: readonly Anchor[] | undefined): number {
  return convert(sourceTime, anchors, 'source', 'main');
}

/**
 * Piecewise-linear conversion through the anchors, in either direction.
 *
 * @param time The time to convert, in the `from` version.
 * @param anchors Anchors sorted by time in both versions.
 * @param from Which side of each anchor `time` is measured on.
 * @param to Which side to convert to.
 */
function convert(
  time: number,
  anchors: readonly Anchor[] | undefined,
  from: keyof Anchor,
  to: keyof Anchor,
): number {
  const nothingToConvert = !anchors?.length || !Number.isFinite(time);

  if (nothingToConvert) {
    return time;
  }

  const first = anchors[0]!;
  const last = anchors[anchors.length - 1]!;

  /* Outside the anchors: shift by the nearest anchor's offset. */
  if (time <= first[from]) {
    return time + (first[to] - first[from]);
  }

  if (time >= last[from]) {
    return time + (last[to] - last[from]);
  }

  /* Inside: find the two anchors around `time` and interpolate between them. */
  for (let i = 1; i < anchors.length; i++) {
    const right = anchors[i]!;

    if (time <= right[from]) {
      const left = anchors[i - 1]!;
      const fraction = (time - left[from]) / (right[from] - left[from]);

      return left[to] + fraction * (right[to] - left[to]);
    }
  }

  /* Unreachable when anchors are sorted; returning the time unchanged is the safe fallback. */
  return time;
}
