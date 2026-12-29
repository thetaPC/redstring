/** Tests for the pull request title check in check-pr-title.ts. */
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../validate/config.ts';
import { checkPrTitle } from './check-pr-title.ts';

/** The real rules from redstring.config.json. */
const rules = loadConfig().prTitle;

/** The problems reported for `title`, or an empty array if it passes. */
const problemsFor = (title: string) => {
  const result = checkPrTitle(title, rules);

  return result.ok ? [] : result.problems;
};

describe('checkPrTitle', () => {
  it.each([
    'feat: add data schemas, validator, sample episode and CI',
    'fix(validate): report missing images once',
    'feat(cue-engine)!: change how seeking works',
    'docs: explain how to claim an episode',
    'chore: remove .gitkeep files',
  ])('accepts "%s"', (title) => {
    expect(problemsFor(title)).toEqual([]);
  });

  it.each([
    ['Add README', /must look like/],
    ['feat:add README', /must look like/],
    ['feat : add README', /must look like/],
    ['Feat: add README', /must look like/],
    ['feat(Player): add README', /must look like/],
    ['feature: add README', /type "feature" is not allowed/],
    ['feat:  add README', /must not start or end with spaces/],
    ['feat: add README.', /must not end with a period/],
    ['feat: ' + 'x'.repeat(80), /the limit is 72/],
  ])('rejects "%s"', (title, problem) => {
    expect(problemsFor(title).some((p) => problem.test(p))).toBe(true);
  });
});
