/**
 * Loads every episode in episodes/ into the app at build time. Vite's `import.meta.glob`
 * bundles the JSON files directly, so the site stays fully static with no data fetching.
 * To add an episode, add its folder under episodes/; it is picked up automatically.
 */
import type { CueList, Episode, EvidenceList } from './types.generated.ts';

/** Everything needed to show one episode's board. */
export interface EpisodeBundle {
  /** The episode's `episode.json`. */
  episode: Episode;
  /** The episode's `evidence.json`. */
  evidence: EvidenceList;
  /** The episode's `cues.json`, sorted by `t`. */
  cues: CueList;
  /**
   * Turns an evidence item's `src` (e.g. `img/tent.webp`) into a URL the browser can load.
   *
   * @returns The URL, or `undefined` if the file isn't in the episode's img/ folder.
   */
  imageUrl: (src: string) => string | undefined;
}

/**
 * Every `episode.json`, bundled at build time (the site is fully static), keyed by path.
 * The JSON has already passed `npm run validate` in CI, so the type parameters are safe.
 */
const episodeFiles = import.meta.glob<Episode>('../../../episodes/*/episode.json', {
  eager: true,
  import: 'default',
});
/** Every `evidence.json`, keyed by path. */
const evidenceFiles = import.meta.glob<EvidenceList>('../../../episodes/*/evidence.json', {
  eager: true,
  import: 'default',
});
/** Every `cues.json`, keyed by path. */
const cueFiles = import.meta.glob<CueList>('../../../episodes/*/cues.json', {
  eager: true,
  import: 'default',
});

/**
 * Every evidence image, keyed by path. Vite copies each file into the build with a
 * content hash in its name and gives back its final URL, so images cache well and the
 * site's base path (e.g. /redstring/ on GitHub Pages) is handled automatically.
 */
const imageFiles = import.meta.glob<string>('../../../episodes/*/img/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** All episodes in the repo, newest first. */
export const episodes: EpisodeBundle[] = Object.entries(episodeFiles)
  .map(([file, episode]) => {
    const dir = file.slice(0, file.lastIndexOf('/'));

    return {
      episode,
      evidence: evidenceFiles[`${dir}/evidence.json`] ?? [],
      cues: cueFiles[`${dir}/cues.json`] ?? [],
      imageUrl: (src: string) => imageFiles[`${dir}/${src}`],
    };
  })
  .sort((a, b) => b.episode.publishedAt.localeCompare(a.episode.publishedAt));

/**
 * The episodes the episode list shows: all of them on the dev server, only those with a
 * board on the published site (an `untagged` episode's board is empty).
 *
 * @param all Every episode in the repo.
 * @param includeUntagged Whether to keep episodes that haven't been tagged yet.
 */
export function listedEpisodes(all: EpisodeBundle[], includeUntagged: boolean): EpisodeBundle[] {
  return includeUntagged ? all : all.filter((bundle) => bundle.episode.status !== 'untagged');
}
