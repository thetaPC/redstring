/** What an episode's versions (its official players) are called, and where they live. */
import type { Source } from '../data/types.generated.ts';

/** Each kind of version's name, as shown to the listener. */
export const SOURCE_NAME: Record<Source['kind'], string> = {
  spotify: 'Spotify',
  youtube: 'YouTube',
};

/** What each kind of version is called in a sentence: "this video's length". */
export const SOURCE_THING: Record<Source['kind'], string> = {
  spotify: 'episode',
  youtube: 'video',
};

/** A version's own page, for when its player can't load: listen or watch there instead. */
export function sourceUrl(source: Source): string {
  return source.kind === 'spotify'
    ? `https://open.spotify.com/episode/${source.id}`
    : `https://www.youtube.com/watch?v=${source.id}`;
}

/** The words for going to a version's own page: "listen on Spotify", "watch on YouTube". */
export function listenOn(source: Source): string {
  const verb = source.kind === 'spotify' ? 'listen' : 'watch';

  return `${verb} on ${SOURCE_NAME[source.kind]}`;
}
