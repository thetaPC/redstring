/**
 * Validates every episode under episodes/ (or only the slugs given as arguments).
 *
 *   npm run validate
 *   npm run validate -- sample-case
 *
 * Exits with code 1 if any episode has an error. Warnings are printed but don't fail.
 */
import path from 'node:path';
import { loadConfig } from './config.ts';
import { EPISODES_DIR } from './paths.ts';
import { loadSchemaValidators } from './schemas.ts';
import { listEpisodeDirs, validateEpisodeDir } from './validate.ts';

const slugs = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const dirs = slugs.length
  ? slugs.map((s) => path.join(EPISODES_DIR, s))
  : await listEpisodeDirs(EPISODES_DIR);

const validators = loadSchemaValidators();
const config = loadConfig();
let errors = 0;
let warnings = 0;

for (const dir of dirs) {
  const issues = await validateEpisodeDir(dir, validators, config);
  const slug = path.basename(dir);
  const e = issues.filter((i) => i.level === 'error').length;
  errors += e;
  warnings += issues.length - e;

  console.log(`${e ? '✗' : '✓'} ${slug}`);
  for (const issue of issues) {
    const tag = issue.level === 'error' ? 'error  ' : 'warning';
    console.log(
      `    ${tag} ${issue.file}${issue.message.startsWith('/') ? '' : ': '}${issue.message}`,
    );
  }
}

console.log(`\n${dirs.length} episode(s) checked: ${errors} error(s), ${warnings} warning(s).`);
process.exit(errors ? 1 : 0);
