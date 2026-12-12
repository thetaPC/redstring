/**
 * Checks that a pull request title follows Conventional Commits
 * (https://www.conventionalcommits.org). PRs are squash-merged and the squash commit on
 * main is named after the PR title, so this keeps main's history consistent.
 *
 * Format:  <type>(<optional scope>)<optional !>: <description>
 *
 *   feat: add the cue engine
 *   fix(validate): report missing images once
 *   docs: explain how to claim an episode
 *   feat(player)!: change how seeking works      (`!` marks a breaking change)
 *
 * Allowed types and the length limit are in redstring.config.json → `prTitle`.
 *
 * The CI workflow .github/workflows/pr-title.yml runs this on every PR and whenever its
 * title is edited. To try a title locally:
 *
 *   PR_TITLE="feat: add the cue engine" node tools/ci/check-pr-title.ts
 */
import { fileURLToPath } from 'node:url';
import { loadConfig, type RedstringConfig } from '../validate/config.ts';

/**
 * `type`, optional `(scope)`, optional `!`, then `: ` and a description.
 * Scopes are lowercase kebab-case, e.g. `validate` or `cue-engine`.
 */
const TITLE_PATTERN =
  /^(?<type>[a-z]+)(?:\((?<scope>[a-z0-9]+(?:-[a-z0-9]+)*)\))?(?<breaking>!)?: (?<description>.+)$/;

/** The result of checking a title: either fine, or a list of what's wrong. */
export type TitleCheck = { ok: true } | { ok: false; problems: string[] };

/**
 * Checks one PR title against the Conventional Commits format and the configured rules.
 * @param title The pull request title.
 * @param rules `prTitle` from redstring.config.json.
 * @returns `{ ok: true }`, or `{ ok: false, problems }` with one message per problem.
 */
export function checkPrTitle(title: string, rules: RedstringConfig['prTitle']): TitleCheck {
  const problems: string[] = [];
  const match = TITLE_PATTERN.exec(title);

  if (!match?.groups) {
    problems.push(
      'must look like "<type>: <description>" or "<type>(<scope>): <description>", ' +
        'e.g. "feat: add the cue engine"',
    );
  } else {
    const { type, description } = match.groups as { type: string; description: string };
    if (!rules.types.includes(type)) {
      problems.push(`type "${type}" is not allowed; use one of: ${rules.types.join(', ')}`);
    }
    if (description !== description.trim()) {
      problems.push('the description must not start or end with spaces');
    }
    if (description.endsWith('.')) {
      problems.push('the description must not end with a period');
    }
  }

  if (title.length > rules.maxLength) {
    problems.push(`is ${title.length} characters; the limit is ${rules.maxLength}`);
  }

  return problems.length ? { ok: false, problems } : { ok: true };
}

/*
 * Command-line use: only runs when this file is executed directly (as CI does), not when
 * the tests import checkPrTitle.
 */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  /* CI passes the title in an environment variable, never inline in the shell command. */
  const title = process.env.PR_TITLE ?? '';
  const result = checkPrTitle(title, loadConfig().prTitle);
  if (result.ok) {
    console.log(`✓ "${title}" follows Conventional Commits.`);
  } else {
    console.error(`✗ PR title "${title}":`);
    for (const problem of result.problems) console.error(`    - ${problem}`);
    console.error('\nEdit the PR title on GitHub; the check re-runs automatically.');
    process.exit(1);
  }
}
