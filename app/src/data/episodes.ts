import type { CueList, Episode, EvidenceList } from './types.generated.ts';

export interface EpisodeBundle {
  episode: Episode;
  evidence: EvidenceList;
  cues: CueList;
}

// Every episode is bundled at build time: the site is fully static.
// The JSON has already passed `npm run validate` in CI, so these casts are safe.
const episodeFiles = import.meta.glob<Episode>('../../../episodes/*/episode.json', {
  eager: true,
  import: 'default',
});
const evidenceFiles = import.meta.glob<EvidenceList>('../../../episodes/*/evidence.json', {
  eager: true,
  import: 'default',
});
const cueFiles = import.meta.glob<CueList>('../../../episodes/*/cues.json', {
  eager: true,
  import: 'default',
});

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
