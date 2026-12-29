/**
 * Tests for the "report a problem" links: the right form, and the fields filled in under
 * the ids the issue form uses.
 */
import { describe, expect, it } from 'vitest';
import { formatClock } from './formatClock.ts';
import { evidenceIssueUrl, siteIssueUrl } from './issueLink.ts';

/** A repository to link to. */
const repo = {
  newIssueUrl: 'https://github.com/owner/repo/issues/new',
  evidenceIssueTemplate: 'evidence-problem.yml',
  siteIssueTemplate: 'site-problem.yml',
};

/** An item to report. */
const details = {
  episodeSlug: 'sample-case',
  episodeTitle: 'The Case',
  evidenceId: 'tent-photo',
  evidenceTitle: 'The tent',
};

describe('evidenceIssueUrl', () => {
  it('opens the evidence form with the episode, item and time filled in', () => {
    const url = new URL(evidenceIssueUrl(repo, { ...details, timeSec: 754.6 }));

    expect(`${url.origin}${url.pathname}`).toBe(repo.newIssueUrl);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      template: 'evidence-problem.yml',
      title: 'The Case: The tent',
      episode: 'sample-case',
      evidence: 'tent-photo',
      time: '12:34',
    });
  });

  it('leaves the time out in free-explore mode', () => {
    const url = new URL(evidenceIssueUrl(repo, { ...details, timeSec: Infinity }));

    expect(url.searchParams.has('time')).toBe(false);
    expect(new URL(evidenceIssueUrl(repo, details)).searchParams.has('time')).toBe(false);
  });
});

describe('siteIssueUrl', () => {
  /** The episode being played. */
  const episode = { title: 'The Case', versionName: 'YouTube' };
  /** An episode's page. */
  const pageUrl = 'https://example.org/episodes/sample-case';

  it('opens the site form with only the page filled in, off an episode', () => {
    const url = new URL(siteIssueUrl(repo, { pageUrl: 'https://example.org/' }));

    expect(`${url.origin}${url.pathname}`).toBe(repo.newIssueUrl);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      template: 'site-problem.yml',
      page: 'https://example.org/',
    });
  });

  it('fills in the page, version and time on an episode', () => {
    const url = new URL(siteIssueUrl(repo, { pageUrl, episode: { ...episode, timeSec: 75 } }));

    expect(Object.fromEntries(url.searchParams)).toEqual({
      template: 'site-problem.yml',
      page: pageUrl,
      title: 'The Case: ',
      version: 'YouTube',
      time: '1:15',
    });
  });

  it('leaves out the time in free-explore mode, and the version with no player', () => {
    const url = new URL(
      siteIssueUrl(repo, {
        pageUrl,
        episode: { title: 'The Case', timeSec: Infinity },
      }),
    );

    expect(url.searchParams.has('time')).toBe(false);
    expect(url.searchParams.has('version')).toBe(false);
  });

  it('never fills in the browser', () => {
    const url = new URL(siteIssueUrl(repo, { pageUrl, episode }));

    expect(url.searchParams.has('browser')).toBe(false);
  });
});

describe('formatClock', () => {
  it('uses m:ss under an hour and h:mm:ss from an hour', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(75.9)).toBe('1:15');
    expect(formatClock(3725)).toBe('1:02:05');
  });
});
