/**
 * Builds links that open a new GitHub issue with the details already filled in, so a
 * listener who spots a problem only has to describe it.
 *
 * GitHub issue forms (`.github/ISSUE_TEMPLATE/*.yml`) fill in a field when the link has a
 * query parameter named after the field's `id`, so the parameter names here must match the
 * ids in `evidence-problem.yml` (one item on a board) and `site-problem.yml` (the site itself).
 */
import { formatClock } from './formatClock.ts';

/** What to fill in on an evidence problem report. */
export interface EvidenceIssueDetails {
  /** The episode's slug, e.g. `lake-city-quiet-pills`. */
  episodeSlug: string;
  /** The episode's title, shown in the issue title. */
  episodeTitle: string;
  /** The evidence item's ID. */
  evidenceId: string;
  /** The evidence item's title, shown in the issue title. */
  evidenceTitle: string;
  /**
   * Where the listener was in the episode, in seconds, or `undefined` when they weren't
   * following playback (free-explore mode).
   */
  timeSec?: number;
}

/** Where the repository's issue forms live. */
export interface IssueRepo {
  /** The repository's "new issue" page, `https://github.com/<owner>/<repo>/issues/new`. */
  newIssueUrl: string;
  /** File name of the evidence issue form in `.github/ISSUE_TEMPLATE/`. */
  evidenceIssueTemplate: string;
  /** File name of the site issue form in `.github/ISSUE_TEMPLATE/`. */
  siteIssueTemplate: string;
}

/** What to fill in on a site problem report. */
export interface SiteIssueDetails {
  /** The page's address, which anyone can copy (an episode's ID isn't shown anywhere). */
  pageUrl: string;
  /** The episode being played, when the report comes from an episode's page. */
  episode?: {
    /** The episode's title, shown in the issue title. */
    title: string;
    /** The version being played ("Spotify" or "YouTube"), or `undefined` with no player. */
    versionName?: string;
    /**
     * Where the listener was in the episode, in seconds, or `undefined` when they weren't
     * following playback (free-explore mode).
     */
    timeSec?: number;
  };
}

/**
 * Returns a link to a new issue about one evidence item, using the evidence issue form.
 *
 * @param repo The repository's issue page and form name (`repo` in redstring.config.json).
 * @param details The episode, the item and the time to fill in.
 */
export function evidenceIssueUrl(repo: IssueRepo, details: EvidenceIssueDetails): string {
  const params = new URLSearchParams({
    template: repo.evidenceIssueTemplate,
    title: `${details.episodeTitle}: ${details.evidenceTitle}`,
    episode: details.episodeSlug,
    evidence: details.evidenceId,
  });
  const time = details.timeSec;
  const hasTime = time !== undefined && Number.isFinite(time);

  if (hasTime) {
    params.set('time', formatClock(time));
  }

  return `${repo.newIssueUrl}?${params}`;
}

/**
 * Returns a link to a new issue about the site itself, using the site issue form. The
 * browser and device are left for the reporter to fill in.
 *
 * @param repo The repository's issue page and form names (`repo` in redstring.config.json).
 * @param details The page, and the episode's version and time when there is one.
 */
export function siteIssueUrl(repo: IssueRepo, details: SiteIssueDetails): string {
  const { pageUrl, episode } = details;
  const params = new URLSearchParams({ template: repo.siteIssueTemplate, page: pageUrl });

  if (!episode) {
    return `${repo.newIssueUrl}?${params}`;
  }

  const time = episode.timeSec;
  const hasTime = time !== undefined && Number.isFinite(time);

  params.set('title', `${episode.title}: `);

  if (episode.versionName) {
    params.set('version', episode.versionName);
  }

  if (hasTime) {
    params.set('time', formatClock(time));
  }

  return `${repo.newIssueUrl}?${params}`;
}
