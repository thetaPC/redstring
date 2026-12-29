/**
 * Command-line entry point for the map tool: makes a still map picture (a snapshot) of a
 * place from OpenStreetMap, for location cards. The site never embeds a live map; it only
 * shows this picture.
 *
 * Usage:
 *
 *   npm run map -- <slug>
 *
 * It reads `episodes/<slug>/maps.json`:
 *
 *   { "maps": [{ "id": "ammo-plant", "lat": 39.0973, "lon": -94.2477, "zoom": 13,
 *                "alt": "Map of …" }] }
 *
 * For each entry it downloads the few map tiles the picture needs (once, one at a time,
 * with a User-Agent naming the project, as OpenStreetMap's tile policy asks), stitches
 * them, puts a red pin on the place and "© OpenStreetMap contributors" in the corner, and
 * writes `episodes/<slug>/img/<id>.webp`. It fills in the evidence item's `src`, `alt`,
 * `credit`, `license` (ODbL-1.0) and `sourceUrl` (the place on openstreetmap.org). An item
 * that already has a different image is left alone.
 *
 * Tile policy: https://operations.osmfoundation.org/policies/tiles/
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import sharp, { type OverlayOptions } from 'sharp';
import { withImage } from '../cards/evidenceImage.ts';
import { woffToSfnt } from '../cards/woff.ts';
import { loadConfig } from '../validate/config.ts';
import { EPISODES_DIR, REPO_ROOT } from '../validate/paths.ts';
import { osmLink, tilesFor, TILE_SIZE } from './tiles.ts';

/** One map to make, as written in `maps.json`. */
interface MapSpec {
  /** ID of the location item the map is for. */
  id: string;
  /** Latitude of the place, in degrees. */
  lat: number;
  /** Longitude of the place, in degrees. */
  lon: number;
  /** OpenStreetMap zoom level: about 13 for a town or a large site, 16 for a street. */
  zoom: number;
  /** Alt text for the picture. */
  alt: string;
}

/** The credit OpenStreetMap asks for, shown on the picture and in the card's credit. */
const ATTRIBUTION = '© OpenStreetMap contributors';

/** The font for the credit on the picture (the clippings' serif, already a dependency). */
const FONT_WOFF = path.join(
  REPO_ROOT,
  'node_modules/@fontsource/old-standard-tt/files/old-standard-tt-latin-400-normal.woff',
);

const slug = process.argv.slice(2).find((arg) => !arg.startsWith('-'));

if (!slug) {
  console.error('usage: npm run map -- <episode slug>');
  process.exit(1);
}

const config = loadConfig();
const settings = config.maps;
const episodeDir = path.join(EPISODES_DIR, slug);
const maps = readMaps(JSON.parse(await readFile(path.join(episodeDir, 'maps.json'), 'utf8')));
const evidencePath = path.join(episodeDir, 'evidence.json');
const evidence = JSON.parse(await readFile(evidencePath, 'utf8')) as Record<string, unknown>[];

/* resvg reads fonts only from files, so unpack the WOFF into a temporary folder. */
const fontDir = await mkdtemp(path.join(tmpdir(), 'redstring-maps-'));
const fontFile = path.join(fontDir, 'old-standard-tt.ttf');

await writeFile(fontFile, woffToSfnt(await readFile(FONT_WOFF)));

try {
  for (const map of maps) {
    const index = evidence.findIndex((e) => e.id === map.id);
    const item = evidence[index];

    if (!item) {
      throw new Error(`${map.id}: no evidence item with this ID`);
    }

    const src = `img/${map.id}.webp`;
    /** Whether the item already has an image of its own, which is never drawn over. */
    const hasOtherImage = item.src !== undefined && item.src !== src;

    if (hasOtherImage) {
      console.log(`- ${map.id}: skipped, it already has an image (${String(item.src)})`);
      continue;
    }

    const { widthPx: width, heightPx: height } = settings;
    const tiles = tilesFor(map.lat, map.lon, map.zoom, width, height);

    if (tiles.length > settings.maxTiles) {
      throw new Error(`${map.id}: needs ${tiles.length} tiles, more than maps.maxTiles`);
    }

    const layers: OverlayOptions[] = [];

    /* Tiles hanging over the edge are cropped by drawing onto a bigger canvas first. */
    const pad = TILE_SIZE;

    for (const tile of tiles) {
      layers.push({
        input: await fetchTile(tile.z, tile.x, tile.y),
        left: tile.left,
        top: tile.top,
      });
    }

    const stitched = await sharp({
      create: {
        width: width + 2 * pad,
        height: height + 2 * pad,
        channels: 3,
        background: '#f2efe9',
      },
    })
      .composite(layers.map((l) => ({ ...l, left: (l.left ?? 0) + pad, top: (l.top ?? 0) + pad })))
      .png()
      .toBuffer();
    const overlay = new Resvg(overlaySvg(width, height), {
      font: { fontFiles: [fontFile], loadSystemFonts: false, defaultFontFamily: 'Old Standard TT' },
    })
      .render()
      .asPng();
    const webp = await sharp(stitched)
      .extract({ left: pad, top: pad, width, height })
      .composite([{ input: overlay }])
      .webp({ quality: settings.webpQuality })
      .toBuffer();

    await writeFile(path.join(episodeDir, src), webp);

    evidence[index] = withImage(item, {
      alt: map.alt,
      src,
      credit: ATTRIBUTION,
      license: 'ODbL-1.0',
      sourceUrl: osmLink(map.lat, map.lon, map.zoom),
    });
    console.log(
      `✓ ${map.id}: ${src} (${tiles.length} tiles, ${Math.round(webp.byteLength / 1024)} KB)`,
    );
  }

  await writeFile(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`);
} finally {
  await rm(fontDir, { recursive: true, force: true });
}

/** Downloads one map tile, naming the project in the User-Agent as the tile policy asks. */
async function fetchTile(z: number, x: number, y: number): Promise<Buffer> {
  const url = settings.tileUrl
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
  const response = await fetch(url, {
    headers: { 'User-Agent': `redstring-map-snapshot (${config.repo.url})` },
  });

  if (!response.ok) {
    throw new Error(`${url}: ${response.status} ${response.statusText}`);
  }

  return Buffer.from(await response.arrayBuffer());
}

/**
 * The red pin (our own drawing), its tip on the place in the middle of the picture, and
 * the credit in the bottom-right corner.
 */
function overlaySvg(width: number, height: number): string {
  const cx = width / 2;
  const cy = height / 2;
  const credit = { w: 330, h: 40 };

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`,
    `<ellipse cx="${cx + 6}" cy="${cy + 2}" rx="16" ry="6" fill="#000" opacity="0.3"/>`,
    `<path d="M ${cx} ${cy} C ${cx - 10} ${cy - 22} ${cx - 30} ${cy - 38} ${cx - 30} ${cy - 62} A 30 30 0 1 1 ${cx + 30} ${cy - 62} C ${cx + 30} ${cy - 38} ${cx + 10} ${cy - 22} ${cx} ${cy} Z" fill="#d32f2f" stroke="#7f1414" stroke-width="3"/>`,
    `<circle cx="${cx}" cy="${cy - 62}" r="11" fill="#fff"/>`,
    `<rect x="${width - credit.w}" y="${height - credit.h}" width="${credit.w}" height="${credit.h}" fill="#fff" opacity="0.85"/>`,
    `<text x="${width - 14}" y="${height - 13}" text-anchor="end" font-family="Old Standard TT" font-size="22" fill="#222">${ATTRIBUTION}</text>`,
    '</svg>',
  ].join('\n');
}

/**
 * Checks the shape of `maps.json` and returns its maps.
 *
 * @throws With the first problem found.
 */
function readMaps(json: unknown): MapSpec[] {
  const list = (json as { maps?: unknown }).maps;
  const isList = Array.isArray(list);

  if (!isList) {
    throw new Error('maps.json: "maps" must be a list');
  }

  return list.map((map: Partial<MapSpec>, i) => {
    const ok =
      typeof map.id === 'string' &&
      typeof map.lat === 'number' &&
      Math.abs(map.lat) <= 85 &&
      typeof map.lon === 'number' &&
      Math.abs(map.lon) <= 180 &&
      Number.isInteger(map.zoom) &&
      typeof map.alt === 'string' &&
      map.alt.length > 0;

    if (!ok) {
      throw new Error(`maps.json: map ${i} needs id, lat, lon, a whole-number zoom and alt`);
    }

    return map as MapSpec;
  });
}
