/**
 * The image tool's work that needs no network: which cards still need a picture, the
 * WebP copy that fits the size limits, and the page of candidates to choose from.
 */
import sharp from 'sharp';
import { IMAGE_TYPES } from '../validate/rules.ts';
import { creditLine, type Candidate, type Rejected } from './commons.ts';

/** An evidence item, as read from evidence.json (only the fields the tool reads). */
export interface Item {
  /** The evidence ID. */
  id: string;
  /** The evidence type. */
  type: string;
  /** The title. */
  title: string;
  /** The caption, if any. */
  caption?: string;
  /** The image, if it has one. */
  src?: string;
}

/** One card's search, for the page of candidates. */
export interface CardSearch {
  /** The card. */
  item: Item;
  /** What was searched for. */
  search: string;
  /** Files we can use, in search order. */
  usable: Candidate[];
  /** Files found that we can't use. */
  rejected: Rejected[];
}

/** How a picture is saved. */
export interface WebpSettings {
  /** Longest side, in pixels. */
  maxLongEdgePx: number;
  /** Largest file, in bytes. */
  maxBytes: number;
  /** Quality tried first. */
  webpQuality: number;
  /** Lowest quality tried. */
  minWebpQuality: number;
  /** How much the quality drops each try. */
  qualityStep: number;
}

/**
 * The cards that still need a picture: types shown as an image, with no `src`, that the
 * card tool or map tool won't draw.
 *
 * @param items The episode's evidence.
 * @param drawnIds IDs in typed-cards.json and maps.json.
 */
export function needingPictures(items: Item[], drawnIds: Set<string>): Item[] {
  return items.filter((item) => {
    const shownAsImage = (IMAGE_TYPES as Set<string>).has(item.type);
    const hasPicture = item.src !== undefined || drawnIds.has(item.id);

    return shownAsImage && !hasPicture;
  });
}

/**
 * Saves a picture as WebP within the size limits: upright (from its EXIF orientation), no
 * longer than the longest side allowed, and lowering the quality until the file fits.
 *
 * @param input The downloaded file.
 * @param settings The limits.
 * @returns The WebP file and the quality it was saved at.
 * @throws If it doesn't fit even at the lowest quality.
 */
export async function toWebp(
  input: Buffer,
  settings: WebpSettings,
): Promise<{ webp: Buffer; quality: number }> {
  const resized = await sharp(input)
    .rotate()
    .resize({
      width: settings.maxLongEdgePx,
      height: settings.maxLongEdgePx,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .toBuffer();

  for (
    let quality = settings.webpQuality;
    quality >= settings.minWebpQuality;
    quality -= settings.qualityStep
  ) {
    const webp = await sharp(resized).webp({ quality }).toBuffer();
    const fits = webp.byteLength <= settings.maxBytes;

    if (fits) {
      return { webp, quality };
    }
  }

  throw new Error(
    `doesn't fit in ${settings.maxBytes} bytes even at quality ${settings.minWebpQuality}`,
  );
}

/**
 * Formats a date for the page, like the app does: "December 31, 2026".
 *
 * @param date The date.
 */
export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }).format(date);
}

/**
 * Writes the page of candidates, in Markdown, with a preview of each file and the command
 * that adds it.
 *
 * @param slug The episode.
 * @param searches Each card's search.
 * @param date When the search ran.
 */
export function candidatesPage(slug: string, searches: CardSearch[], date: Date): string {
  const lines = [
    `# Picture candidates: ${slug}`,
    '',
    `Found on Wikimedia Commons on ${formatDate(date)}. Only files under a license we accept`,
    '(public domain, CC0, CC BY, CC BY-SA) are listed. Before adding one, open its page and',
    'check the license and the author. A CC BY-SA file keeps its license on our resized copy.',
    'Never use a photo of a private home or of a person who is not a public figure.',
  ];

  for (const search of searches) {
    const { item, usable, rejected } = search;
    const first = usable[0];

    lines.push('', `## \`${item.id}\`: ${item.title} (${item.type})`, '');

    if (item.caption) {
      lines.push(`> ${item.caption}`, '');
    }

    lines.push(`Searched for: "${search.search}". Search again with \`--query\`.`, '');

    if (!first) {
      lines.push('Nothing usable found.');
    }

    if (first) {
      lines.push('| Preview | File | License | Credit |', '|---|---|---|---|');

      for (const candidate of usable) {
        lines.push(candidateRow(candidate));
      }

      lines.push('', 'Add one:', '', '```sh');
      lines.push(`npm run images -- add ${slug} ${item.id} "${first.title}" --alt "…"`, '```');
    }

    if (rejected.length > 0) {
      lines.push('', `Left out: ${rejected.map(rejectedNote).join('; ')}.`);
    }
  }

  return `${lines.join('\n')}\n`;
}

/** One table row of the page of candidates. */
function candidateRow(candidate: Candidate): string {
  const name = candidate.title.replace(/^File:/, '');
  const description = candidate.description ? `<br>${cell(candidate.description)}` : '';
  const restrictions = candidate.restrictions.length
    ? `<br>**Restrictions:** ${cell(candidate.restrictions.join(', '))}`
    : '';
  const size = `${candidate.width}×${candidate.height}`;

  return [
    '',
    `![${cell(name)}](${candidate.scaledUrl})`,
    `[${cell(name)}](${candidate.pageUrl}) (${size})${description}${restrictions}`,
    candidate.license,
    cell(creditLine(candidate)),
    '',
  ]
    .join(' | ')
    .trim();
}

/** A rejected file, as a short note. */
function rejectedNote(rejected: Rejected): string {
  return `${rejected.title.replace(/^File:/, '')} (${rejected.reason})`;
}

/** Text made safe for a Markdown table cell. */
function cell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}
