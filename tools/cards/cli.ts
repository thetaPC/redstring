/**
 * Command-line entry point for the card tool: draws an episode's documents as typed sheets
 * of paper, for items with no image we may use (screenshots of the original sites belong
 * to whoever wrote them and carry no license).
 *
 * Usage:
 *
 *   npm run cards -- <slug>
 *
 * It reads `episodes/<slug>/typed-cards.json` (see layout.ts for its fields), writes one
 * image per card to `episodes/<slug>/img/<id>.webp`, and fills in the matching evidence
 * item's `src`, `alt`, `credit`, `license` and `sourceUrl`. The cards are our own work,
 * licensed CC BY 4.0 like the rest of the episode data; `sourceUrl` points at the text file
 * they're drawn from. An item that already has a different image is left alone.
 *
 * Run it again after editing the text: the output is the same every time for the same text.
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import { loadConfig } from '../validate/config.ts';
import { EPISODES_DIR, REPO_ROOT } from '../validate/paths.ts';
import { writeEvidence } from '../validate/writeEvidence.ts';
import { withImage } from './evidenceImage.ts';
import { typedCardSvg, type TypedCard } from './layout.ts';
import { woffToSfnt } from './woff.ts';

/**
 * The fonts, as shipped by @fontsource: the typewriter font the board uses, and the
 * newspaper serif for clippings (regular, bold and italic).
 */
const FONT_WOFFS = [
  'special-elite/files/special-elite-latin-400-normal.woff',
  'old-standard-tt/files/old-standard-tt-latin-400-normal.woff',
  'old-standard-tt/files/old-standard-tt-latin-700-normal.woff',
  'old-standard-tt/files/old-standard-tt-latin-400-italic.woff',
].map((file) => path.join(REPO_ROOT, 'node_modules/@fontsource', file));

/** Who the cards are credited to, by style, and their license. */
const CREDIT = {
  typed: 'redstring contributors (retyped from the episode)',
  clipping: 'redstring contributors (written from the episode)',
};
const LICENSE = 'CC-BY-4.0';

const slug = process.argv.slice(2).find((arg) => !arg.startsWith('-'));

if (!slug) {
  console.error('usage: npm run cards -- <episode slug>');
  process.exit(1);
}

const config = loadConfig();
const episodeDir = path.join(EPISODES_DIR, slug);
const cards = readCards(
  JSON.parse(await readFile(path.join(episodeDir, 'typed-cards.json'), 'utf8')),
);
const evidencePath = path.join(episodeDir, 'evidence.json');
const evidence = JSON.parse(await readFile(evidencePath, 'utf8')) as Record<string, unknown>[];

/* resvg reads fonts only from files, so unpack the WOFFs into a temporary folder. */
const fontDir = await mkdtemp(path.join(tmpdir(), 'redstring-cards-'));
const fontFiles = await Promise.all(
  FONT_WOFFS.map(async (woff) => {
    const file = path.join(fontDir, `${path.basename(woff, '.woff')}.ttf`);

    await writeFile(file, woffToSfnt(await readFile(woff)));

    return file;
  }),
);

try {
  for (const card of cards) {
    const index = evidence.findIndex((e) => e.id === card.id);
    const item = evidence[index];

    if (!item) {
      throw new Error(`${card.id}: no evidence item with this ID`);
    }

    const src = `img/${card.id}.webp`;
    /** Whether the item already has an image of its own, which is never drawn over. */
    const hasOtherImage = item.src !== undefined && item.src !== src;

    if (hasOtherImage) {
      console.log(`- ${card.id}: skipped, it already has an image (${String(item.src)})`);
      continue;
    }

    const svg = typedCardSvg(card, config.typedCards);
    const png = new Resvg(svg, {
      font: { fontFiles, loadSystemFonts: false, defaultFontFamily: 'Special Elite' },
    })
      .render()
      .asPng();
    const webp = await sharp(png).webp({ quality: config.typedCards.webpQuality }).toBuffer();

    await writeFile(path.join(episodeDir, src), webp);

    evidence[index] = withImage(item, {
      alt: card.alt,
      src,
      credit: CREDIT[card.style ?? 'typed'],
      license: LICENSE,
      sourceUrl: `${config.repo.url}/blob/main/episodes/${slug}/typed-cards.json`,
    });
    console.log(`✓ ${card.id}: ${src} (${Math.round(webp.byteLength / 1024)} KB)`);
  }

  await writeEvidence(evidencePath, evidence);
} finally {
  await rm(fontDir, { recursive: true, force: true });
}

/**
 * Checks the shape of `typed-cards.json` and returns its cards.
 *
 * @throws With the first problem found.
 */
function readCards(json: unknown): TypedCard[] {
  const list = (json as { cards?: unknown }).cards;
  const isList = Array.isArray(list);

  if (!isList) {
    throw new Error('typed-cards.json: "cards" must be a list');
  }

  return list.map((card: Partial<TypedCard>, i) => {
    const ok =
      typeof card.id === 'string' &&
      typeof card.heading === 'string' &&
      typeof card.alt === 'string' &&
      card.alt.length > 0 &&
      (card.style === undefined || card.style === 'typed' || card.style === 'clipping') &&
      (card.dateline === undefined || typeof card.dateline === 'string') &&
      (card.from === undefined || typeof card.from === 'string') &&
      Array.isArray(card.body) &&
      card.body.every((p) => typeof p === 'string');

    if (!ok) {
      throw new Error(
        `typed-cards.json: card ${i} needs id, heading, body (text list) and alt; style, if set, is "typed" or "clipping"`,
      );
    }

    return card as TypedCard;
  });
}
