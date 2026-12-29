/**
 * Checks or fixes formatting with Prettier, on exactly the files that belong to the project.
 *
 *   npm run format:check   report files that aren't formatted (CI runs this)
 *   npm run format         rewrite them
 *
 * Why not just `prettier --check .`? Git already knows which files are part of the project:
 * it applies .gitignore, nested .gitignore files and your personal `.git/info/exclude`. So
 * this script asks git for the list (`git ls-files`) and hands it to Prettier. Anything git
 * ignores, including local notes you keep out of the repo, is never checked. That works the
 * same in a normal clone, a git worktree and on Windows. Prettier still applies
 * .prettierignore on top (generated files, episode data).
 */
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as prettier from 'prettier';
import { REPO_ROOT } from '../validate/paths.ts';

/** True when run with `--write`: fix files instead of only reporting them. */
const write = process.argv.includes('--write');

/**
 * Lists the project's files: tracked ones plus new files git isn't ignoring, minus files
 * deleted from the working tree. Paths are relative to the repo root.
 */
function projectFiles(): string[] {
  /* `-z` separates names with NUL bytes, so names with spaces or newlines are safe. */
  const list = (...args: string[]) =>
    execFileSync('git', ['ls-files', '-z', ...args], { cwd: REPO_ROOT, encoding: 'utf8' })
      .split('\0')
      .filter(Boolean);
  const deleted = new Set(list('--deleted'));

  return list('--cached', '--others', '--exclude-standard').filter((file) => !deleted.has(file));
}

/** Files Prettier reported as unformatted (check mode) or rewrote (write mode). */
const changed: string[] = [];

for (const file of projectFiles()) {
  const absolute = path.join(REPO_ROOT, file);
  /* Skip files in .prettierignore and file types Prettier has no parser for (images…). */
  const info = await prettier.getFileInfo(absolute, {
    ignorePath: path.join(REPO_ROOT, '.prettierignore'),
  });

  if (info.ignored || !info.inferredParser) {
    continue;
  }

  const source = await readFile(absolute, 'utf8');
  const options = { ...(await prettier.resolveConfig(absolute)), filepath: absolute };

  if (write) {
    const formatted = await prettier.format(source, options);

    if (formatted !== source) {
      await writeFile(absolute, formatted);
      changed.push(file);
    }
  } else {
    const formatted = await prettier.check(source, options);

    if (!formatted) {
      changed.push(file);
    }
  }
}

if (write) {
  console.log(
    changed.length ? `Formatted:\n  ${changed.join('\n  ')}` : 'All files already formatted.',
  );
} else if (changed.length) {
  console.error(`Not formatted (run \`npm run format\` to fix):\n  ${changed.join('\n  ')}`);
  process.exit(1);
} else {
  console.log('All files use Prettier code style.');
}
