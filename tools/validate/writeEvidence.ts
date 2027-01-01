/**
 * Writes an episode's evidence.json as the repo keeps it (see app/src/data/formatJson.ts),
 * with Prettier's line width from .prettierrc.json. Used by the card and picture tools.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { formatEvidenceFile } from '../../app/src/data/formatJson.ts';
import { REPO_ROOT } from './paths.ts';

/**
 * Writes evidence.json.
 *
 * @param file The evidence.json to write.
 * @param evidence Every evidence item, in file order.
 */
export async function writeEvidence(file: string, evidence: readonly unknown[]): Promise<void> {
  const prettier = JSON.parse(await readFile(path.join(REPO_ROOT, '.prettierrc.json'), 'utf8')) as {
    printWidth: number;
  };

  await writeFile(file, formatEvidenceFile(evidence, prettier.printWidth));
}
