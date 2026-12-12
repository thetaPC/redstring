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

/** All episodes in the repo, newest first. */
export const episodes: EpisodeBundle[] = Object.entries(episodeFiles)
  .map(([file, episode]) => {
    const dir = file.slice(0, file.lastIndexOf('/'));
    return {
      episode,
      evidence: evidenceFiles[`${dir}/evidence.json`] ?? [],
      cues: cueFiles[`${dir}/cues.json`] ?? [],
    };
  })
  .sort((a, b) => b.episode.publishedAt.localeCompare(a.episode.publishedAt));
