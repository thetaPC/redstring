/**
 * Tests for the "report a problem" links: the right form, and the fields filled in under
 * the ids the issue form uses.
 */
import { describe, expect, it } from 'vitest';
import { formatClock } from './formatClock.ts';
import { evidenceIssueUrl } from './issueLink.ts';

/** A repository to link to. */
const repo = {
  newIssueUrl: 'https://github.com/owner/repo/issues/new',
  evidenceIssueTemplate: 'evidence-problem.yml',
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

describe('formatClock', () => {
  it('uses m:ss under an hour and h:mm:ss from an hour', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(75.9)).toBe('1:15');
    expect(formatClock(3725)).toBe('1:02:05');
  });
});
