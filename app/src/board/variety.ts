/**
 * Small, stable variety for the board, so it looks like a real corkboard rather than a
 * grid of identical pieces: each card gets its own pin color (and each note its own
 * sticky-note color), picked from a palette by its evidence ID. The same ID always gets
 * the same pick, so the board looks the same on every visit.
 */

/**
 * Picks an entry from a list, the same one every time for the same key.
 *
 * @param key What to pick for, e.g. an evidence ID.
 * @param options The list to pick from. Must not be empty.
 * @returns One of `options`.
 */
export function pickFor<T>(key: string, options: readonly T[]): T {
  /* FNV-1a: a tiny, well-spread string hash. */
  let hash = 0x811c9dc5;

  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }

  return options[(hash >>> 0) % options.length]!;
}
