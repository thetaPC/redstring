/**
 * Command-line entry point for the image tool: finds pictures for cards on Wikimedia
 * Commons, and adds the one a person picks.
 *
 * Usage:
 *
 *   npm run images -- suggest <slug> [--id <evidence id>] [--query "<search>"]
 *   npm run images -- add <slug> <evidence id> "<File:Name.jpg or its address>" --alt "…"
 *                     [--credit "…"] [--force]
 *
 * `suggest` searches Commons for every card that still needs a picture (or one card, with
 * `--id`; `--query` changes what's searched for) and writes `.work/<slug>/image-candidates.md`:
 * a preview, license and credit for each file we can use, and the command that adds it.
 *
 * `add` reads the file's page, refuses a license we don't accept, downloads a copy no
 * bigger than `images.maxLongEdgePx`, saves it as `episodes/<slug>/img/<id>.webp` within
 * `images.maxBytes`, and fills in the evidence item's `src`, `alt`, `credit`, `license`
 * and `sourceUrl`. `--credit` replaces the credit read from Commons. An item that already
 * has a picture is left alone unless `--force`.
 *
 * Requests go one at a time, with a User-Agent naming the project, as Wikimedia's policy
 * asks: https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { withImage } from '../cards/evidenceImage.ts';
import { loadConfig } from '../validate/config.ts';
import { EPISODES_DIR, REPO_ROOT } from '../validate/paths.ts';
import { writeEvidence } from '../validate/writeEvidence.ts';
import { creditLine, fileUrl, readCandidates, searchUrl, type QueryAnswer } from './commons.ts';
import { candidatesPage, needingPictures, toWebp, type CardSearch, type Item } from './pictures.ts';

/** How to run the tool. */
const USAGE = [
  'usage: npm run images -- suggest <slug> [--id <evidence id>] [--query "<search>"]',
  '       npm run images -- add <slug> <evidence id> "<File:Name.jpg>" --alt "…" [--credit "…"] [--force]',
].join('\n');

const config = loadConfig();
const settings = config.images.search;
const userAgent = `redstring-image-search (${config.repo.url})`;
const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    id: { type: 'string' },
    query: { type: 'string' },
    alt: { type: 'string' },
    credit: { type: 'string' },
    force: { type: 'boolean', default: false },
  },
});
const command = positionals[0];
const slug = positionals[1] ?? '';
const knownCommand = command === 'suggest' || command === 'add';

if (!knownCommand || !slug) {
  console.error(USAGE);
  process.exit(1);
}

const episodeDir = path.join(EPISODES_DIR, slug);
const evidencePath = path.join(episodeDir, 'evidence.json');

if (!existsSync(evidencePath)) {
  console.error(`No episode called ${slug}: ${evidencePath} doesn't exist.`);
  process.exit(1);
}

const evidence = JSON.parse(await readFile(evidencePath, 'utf8')) as Record<string, unknown>[];

if (command === 'suggest') {
  await suggest();
}

if (command === 'add') {
  await add(positionals[2], positionals[3]);
}

/** Searches Commons for each card that needs a picture and writes the page of candidates. */
async function suggest(): Promise<void> {
  const drawnIds = new Set([
    ...(await listedIds('typed-cards.json', 'cards')),
    ...(await listedIds('maps.json', 'maps')),
  ]);
  const items = evidence as unknown as Item[];
  const wanted = pickItems(items, drawnIds);
  const searches: CardSearch[] = [];

  if (wanted.length === 0) {
    console.log('Nothing to search for: every card has a picture, or no item has that ID.');

    return;
  }

  for (const item of wanted) {
    const search = options.query ?? item.title;
    const answer = await getJson(
      searchUrl(settings.apiUrl, search, settings.resultsPerCard, settings.previewWidthPx),
    );
    const { usable, rejected } = readCandidates(answer);

    searches.push({ item, search, usable, rejected });
    console.log(`${item.id}: ${usable.length} usable, ${rejected.length} left out`);
  }

  const workDir = path.join(REPO_ROOT, '.work', slug);
  const pagePath = path.join(workDir, 'image-candidates.md');

  await mkdir(workDir, { recursive: true });
  await writeFile(pagePath, candidatesPage(slug, searches, new Date()));
  console.log(`\nWrote ${path.relative(REPO_ROOT, pagePath)}. Open its preview to choose.`);
}

/**
 * Adds a Commons file as an item's picture.
 *
 * @param itemId The evidence ID.
 * @param file The file's title or address.
 */
async function add(itemId: string | undefined, file: string | undefined): Promise<void> {
  const index = evidence.findIndex((entry) => entry.id === itemId);
  const item = evidence[index];

  if (!itemId || !file) {
    console.error(USAGE);
    process.exit(1);
  }

  if (!item) {
    console.error(`No item called ${itemId} in ${slug}.`);
    process.exit(1);
  }

  const src = `img/${itemId}.webp`;
  const alt = options.alt ?? existingAlt(item);
  const hasPicture = item.src !== undefined && !options.force;

  if (hasPicture) {
    console.error(
      `${itemId} already has a picture (${String(item.src)}). Add --force to replace it.`,
    );
    process.exit(1);
  }

  if (!alt) {
    console.error(`${itemId} has no alt text yet: describe the picture with --alt "…".`);
    process.exit(1);
  }

  const answer = await getJson(fileUrl(settings.apiUrl, file, config.images.maxLongEdgePx));
  const { usable, rejected } = readCandidates(answer);
  const candidate = usable[0];

  if (!candidate) {
    console.error(
      `Can't use ${rejected[0]?.title ?? file}: ${rejected[0]?.reason ?? 'not found'}.`,
    );
    process.exit(1);
  }

  const download = await getBytes(candidate.scaledUrl);
  const { webp, quality } = await toWebp(download, {
    maxLongEdgePx: config.images.maxLongEdgePx,
    maxBytes: config.images.maxBytes,
    webpQuality: settings.webpQuality,
    minWebpQuality: settings.minWebpQuality,
    qualityStep: settings.qualityStep,
  });
  const credit = options.credit ?? creditLine(candidate);

  await writeFile(path.join(episodeDir, src), webp);
  evidence[index] = withImage(item, {
    alt,
    src,
    credit,
    license: candidate.license,
    sourceUrl: candidate.pageUrl,
  });
  await writeEvidence(evidencePath, evidence);

  console.log(`✓ ${itemId}: ${src} (${Math.round(webp.byteLength / 1024)} KB, quality ${quality})`);
  console.log(`  license: ${candidate.license}`);
  console.log(`  credit: ${credit}`);

  if (candidate.restrictions.length > 0) {
    console.log(`  restrictions: ${candidate.restrictions.join(', ')}: check they allow this use.`);
  }

  console.log(`Check the license and author on ${candidate.pageUrl}`);
}

/**
 * The cards to search for: the one `--id` names, or every card that needs a picture.
 *
 * @param items The episode's evidence.
 * @param drawnIds IDs the card and map tools draw.
 */
function pickItems(items: Item[], drawnIds: Set<string>): Item[] {
  if (options.id) {
    return items.filter((item) => item.id === options.id);
  }

  return needingPictures(items, drawnIds);
}

/** An item's alt text, if it has one already. */
function existingAlt(item: Record<string, unknown>): string | undefined {
  if (typeof item.alt === 'string') {
    return item.alt;
  }

  return undefined;
}

/**
 * The IDs listed in one of the episode's picture files (typed-cards.json, maps.json).
 *
 * @param name The file's name.
 * @param key The list's key in it.
 */
async function listedIds(name: string, key: string): Promise<string[]> {
  const filePath = path.join(episodeDir, name);

  if (!existsSync(filePath)) {
    return [];
  }

  const parsed = JSON.parse(await readFile(filePath, 'utf8')) as Record<string, { id: string }[]>;

  return (parsed[key] ?? []).map((entry) => entry.id);
}

/** Fetches a Commons API answer. */
async function getJson(url: string): Promise<QueryAnswer> {
  return JSON.parse((await getBytes(url)).toString('utf8')) as QueryAnswer;
}

/** Fetches a file, naming the project in the User-Agent. */
async function getBytes(url: string): Promise<Buffer> {
  const response = await fetch(url, { headers: { 'User-Agent': userAgent } });

  if (!response.ok) {
    throw new Error(`${url}: ${response.status} ${response.statusText}`);
  }

  return Buffer.from(await response.arrayBuffer());
}
