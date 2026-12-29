/**
 * Command-line entry point for the episode validator. CI runs it on every pull request.
 *
 * Usage:
 *
 *   npm run validate                 check every episode under episodes/
 *   npm run validate -- sample-case  check only the episodes named (by folder name)
 *
 * For each episode it prints ✓ or ✗, then one line per problem, for example:
 *
 *   ✗ sample-case
 *       error   cues.json/4 (c05 @ 300s): evidence "ghost" is not in evidence.json
 *       warning img: img/stray.webp is not used by any evidence item
 *
 * Exit code: 1 if any episode has an error, so CI fails; 0 otherwise. Warnings are printed
 * but never fail the run.
 *
 * The rules themselves live in rules.ts. This file only finds the episodes, runs the rules,
 * and prints the report.
 */
import path from 'node:path';
import { loadConfig } from './config.ts';
import { EPISODES_DIR } from './paths.ts';
import { loadSchemaValidators } from './schemas.ts';
import { listEpisodeDirs, validateEpisodeDir } from './validate.ts';

/**
 * Episode folder names given on the command line. Anything starting with `-` is treated as
 * a flag and ignored, so `npm run validate -- --foo` doesn't look for an episode "--foo".
 */
const slugs = process.argv.slice(2).filter((arg) => !arg.startsWith('-'));

/** Absolute paths of the episode folders to check: the ones named, or all of them. */
const dirs = slugs.length
  ? slugs.map((slug) => path.join(EPISODES_DIR, slug))
  : await listEpisodeDirs(EPISODES_DIR);

/** Compiled schemas, shared by every episode so they're only compiled once. */
const validators = loadSchemaValidators();

/** Limits from redstring.config.json (image size, label length…). */
const config = loadConfig();

/** Total errors across all episodes. Any error makes the process exit with code 1. */
let errorCount = 0;

/** Total warnings across all episodes, for the summary line. */
let warningCount = 0;

for (const dir of dirs) {
  const issues = await validateEpisodeDir(dir, validators, config);
  const episodeErrors = issues.filter((issue) => issue.level === 'error').length;

  errorCount += episodeErrors;
  warningCount += issues.length - episodeErrors;

  console.log(`${episodeErrors ? '✗' : '✓'} ${path.basename(dir)}`);
  for (const issue of issues) {
    /* Pad "error" to the width of "warning" so the messages line up. */
    const label = issue.level === 'error' ? 'error  ' : 'warning';
    /*
     * Messages that start with a JSON path ("/4 (c05 @ 300s): …") read best glued to the
     * file name ("cues.json/4 …"); other messages get a colon ("img: …").
     */
    const separator = issue.message.startsWith('/') ? '' : ': ';

    console.log(`    ${label} ${issue.file}${separator}${issue.message}`);
  }
}

console.log(
  `\n${dirs.length} episode(s) checked: ${errorCount} error(s), ${warningCount} warning(s).`,
);
process.exit(errorCount ? 1 : 0);
