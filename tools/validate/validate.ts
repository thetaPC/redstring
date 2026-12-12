/** File-system layer: reads an episode folder and runs the pure rules on it. */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { RedstringConfig } from './config.ts';
import { checkEpisode, type ImageFileInfo, type Issue } from './rules.ts';
import type { SchemaValidators } from './schemas.ts';
import { readWebpInfo } from './webp.ts';

async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return undefined;
  }
}

async function readImages(imgDir: string): Promise<Map<string, ImageFileInfo>> {
  const images = new Map<string, ImageFileInfo>();
  let names: string[];
  try {
    names = await readdir(imgDir);
  } catch {
    return images; // no img/ folder is fine
  }
  for (const name of names.sort()) {
    if (name.startsWith('.')) continue;
    const buf = await readFile(path.join(imgDir, name));
    images.set(`img/${name}`, { bytes: buf.byteLength, webp: readWebpInfo(buf) });
  }
  return images;
}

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

export async function listEpisodeDirs(episodesDir: string): Promise<string[]> {
  const entries = await readdir(episodesDir, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => path.join(episodesDir, e.name))
    .sort();
}
