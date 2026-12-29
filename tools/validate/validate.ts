/** File-system layer: reads an episode folder and runs the pure rules on it. */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { RedstringConfig } from './config.ts';
import { checkEpisode, type ImageFileInfo, type Issue } from './rules.ts';
import type { SchemaValidators } from './schemas.ts';
import { readWebpInfo } from './webp.ts';

/**
 * Reads and parses a JSON file.
 *
 * @returns The parsed value, or `undefined` if the file is missing or isn't valid JSON.
 */
async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return undefined;
  }
}

/**
 * Reads every file in an episode's `img/` folder and its WebP header.
 * A missing `img/` folder is fine and gives an empty map. Dotfiles are skipped.
 *
 * @returns Image info keyed by `img/<name>`, matching evidence `src` values.
 */
async function readImages(imgDir: string): Promise<Map<string, ImageFileInfo>> {
  const images = new Map<string, ImageFileInfo>();
  let names: string[];

  try {
    names = await readdir(imgDir);
  } catch {
    return images;
  }

  for (const name of names.sort()) {
    const hidden = name.startsWith('.');

    if (hidden) {
      continue;
    }

    const buf = await readFile(path.join(imgDir, name));

    images.set(`img/${name}`, { bytes: buf.byteLength, webp: readWebpInfo(buf) });
  }

  return images;
}

/**
 * Validates one episode folder: reads its three JSON files and its images, then runs
 * {@link checkEpisode}.
 *
 * @param dir Absolute path to `episodes/<slug>`.
 * @returns Every error and warning found. An empty array means the episode is valid.
 */
export async function validateEpisodeDir(
  dir: string,
  validators: SchemaValidators,
  config: RedstringConfig,
): Promise<Issue[]> {
  const [episode, evidence, cues, images] = await Promise.all([
    readJson(path.join(dir, 'episode.json')),
    readJson(path.join(dir, 'evidence.json')),
    readJson(path.join(dir, 'cues.json')),
    readImages(path.join(dir, 'img')),
  ]);

  return checkEpisode(
    { dirName: path.basename(dir), episode, evidence, cues, images },
    validators,
    config,
  );
}

/**
 * Lists the episode folders under `episodesDir`, sorted by name. Dot-folders are skipped.
 *
 * @returns Absolute paths, one per episode.
 */
export async function listEpisodeDirs(episodesDir: string): Promise<string[]> {
  const entries = await readdir(episodesDir, { withFileTypes: true });

  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => path.join(episodesDir, e.name))
    .sort();
}
