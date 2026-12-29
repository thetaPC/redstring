/**
 * Picks which of an episode's versions to play, from the kind of player the viewer last
 * chose in an episode's "Playing on" menu.
 */
import type { Source } from '../data/types.generated.ts';

/**
 * Returns the place in `sources` of the version to play: the first one on the chosen kind
 * of player, or the main version (0) if the episode isn't on it.
 *
 * @param sources The episode's versions, main version first.
 * @param playOn The kind of player the viewer chose.
 */
export function versionIndex(sources: readonly Source[], playOn: Source['kind']): number {
  const index = sources.findIndex((source) => source.kind === playOn);

  if (index === -1) {
    return 0;
  }

  return index;
}
