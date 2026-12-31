/**
 * Reads Wikimedia Commons API answers: which files a search found, and whether each one's
 * license lets us use it. Pure functions, so they can be tested without the network.
 *
 * API: https://commons.wikimedia.org/w/api.php (action=query, prop=imageinfo with
 * extmetadata). The license is read from the file page's machine-readable `License`
 * field, never guessed from the title or description.
 */

/** A file found on Commons, with what the board needs to credit it. */
export interface Candidate {
  /** The file's title, e.g. `File:Lake City Rainbow Bridge.jpg`. */
  title: string;
  /** The file's page on Commons, used as the evidence item's `sourceUrl`. */
  pageUrl: string;
  /**
   * A copy scaled to the size asked for (a preview in a search, the board's copy when
   * adding), or the original if it's smaller.
   */
  scaledUrl: string;
  /** The original's width, in pixels. */
  width: number;
  /** The original's height, in pixels. */
  height: number;
  /** The license as the evidence item records it, e.g. `CC-BY-SA-4.0` or `Public domain`. */
  license: string;
  /** Who made the file, as plain text, e.g. `Joe Elliott`. Empty if Commons doesn't say. */
  artist: string;
  /** Where the file says it came from, as plain text, e.g. `Own work`. */
  credit: string;
  /** The file's description, as plain text, shortened. */
  description: string;
  /** Restrictions the file page lists besides copyright, e.g. `trademarked`, `personality`. */
  restrictions: string[];
}

/** A file the search found that we can't use, and why. */
export interface Rejected {
  /** The file's title. */
  title: string;
  /** Why it can't be used, e.g. `CC BY-NC 2.0 is not a free license we accept`. */
  reason: string;
}

/** What a Commons API query answered: its pages, by page ID. */
export interface QueryAnswer {
  /** The query's results. */
  query?: {
    /** The pages found. */
    pages?: Record<string, CommonsPage>;
  };
}

/** One page of a Commons API answer. */
interface CommonsPage {
  /** The page title. */
  title: string;
  /** Where the search ranked it (only for search results). */
  index?: number;
  /** Set when the file doesn't exist. */
  missing?: string;
  /** The file's details. */
  imageinfo?: ImageInfo[];
}

/** A file's details from `prop=imageinfo`. */
interface ImageInfo {
  /** The original file. */
  url: string;
  /** The scaled copy, if a size was asked for. */
  thumburl?: string;
  /** The original's width. */
  width: number;
  /** The original's height. */
  height: number;
  /** The file page. */
  descriptionurl: string;
  /** The file page's metadata, each field with a `value`. */
  extmetadata?: Record<string, { value: string } | undefined>;
}

/** Longest description kept, in characters. */
const DESCRIPTION_LENGTH = 160;

/** Commons license codes we accept, to how the evidence item records them. */
const PLAIN_LICENSES: Record<string, string> = {
  pd: 'Public domain',
  cc0: 'CC0-1.0',
};

/** Creative Commons licenses we accept: by, by-sa, any version. NC and ND are not free. */
const CC_LICENSE = /^cc-(by|by-sa)-(\d\.\d)$/;

/**
 * How the evidence item records a Commons license, or `undefined` if we can't use it.
 *
 * @param code The file page's `License` field, e.g. `cc-by-sa-4.0`, `pd`, `cc0`.
 */
export function licenseId(code: string): string | undefined {
  const normalized = code.trim().toLowerCase();
  const plain = PLAIN_LICENSES[normalized];
  const creativeCommons = CC_LICENSE.exec(normalized);

  if (plain) {
    return plain;
  }

  if (!creativeCommons) {
    return undefined;
  }

  const [, kind = '', version = ''] = creativeCommons;

  return `CC-${kind.toUpperCase()}-${version}`;
}

/**
 * Turns a metadata field's HTML into plain text: tags removed, entities decoded, spaces
 * collapsed.
 *
 * @param html The field's value.
 */
export function plainText(html: string): string {
  const entities: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
  };

  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (entity: string, name: string) => {
      const lower = name.toLowerCase();

      if (lower.startsWith('#x')) {
        return String.fromCodePoint(Number.parseInt(lower.slice(2), 16));
      }

      if (lower.startsWith('#')) {
        return String.fromCodePoint(Number.parseInt(lower.slice(1), 10));
      }

      return entities[lower] ?? entity;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/** Longest "Credit" field used when a file names no author; longer ones are lists of links. */
const CREDIT_LENGTH = 80;

/**
 * The credit line an evidence item gets: who made the file, or else where it says it came
 * from if that's short. A person can write a better one with `--credit`.
 *
 * @param candidate The file.
 */
export function creditLine(candidate: Candidate): string {
  const credit = candidate.credit;
  const creditUsable =
    credit !== '' && credit.toLowerCase() !== 'own work' && credit.length <= CREDIT_LENGTH;

  if (candidate.artist) {
    return `${candidate.artist}, via Wikimedia Commons`;
  }

  if (creditUsable) {
    return `${credit}, via Wikimedia Commons`;
  }

  return 'Wikimedia Commons';
}

/**
 * Reads the files from a Commons API answer, in search order, split into those we can use
 * and those we can't.
 *
 * @param answer The parsed API answer.
 */
export function readCandidates(answer: QueryAnswer): {
  usable: Candidate[];
  rejected: Rejected[];
} {
  const pages = Object.values(answer.query?.pages ?? {});
  const usable: Candidate[] = [];
  const rejected: Rejected[] = [];

  pages.sort((first, second) => (first.index ?? 0) - (second.index ?? 0));

  for (const page of pages) {
    const info = page.imageinfo?.[0];

    if (page.missing !== undefined || !info) {
      rejected.push({ title: page.title, reason: 'no such file' });
      continue;
    }

    const field = (name: string): string => plainText(info.extmetadata?.[name]?.value ?? '');
    const shortName = field('LicenseShortName') || 'no license';
    const license = licenseId(field('License'));
    const nonFree = field('NonFree') === 'true';

    if (nonFree || !license) {
      rejected.push({ title: page.title, reason: `${shortName} is not a free license we accept` });
      continue;
    }

    usable.push({
      title: page.title,
      pageUrl: info.descriptionurl,
      scaledUrl: info.thumburl ?? info.url,
      width: info.width,
      height: info.height,
      license,
      artist: field('Artist'),
      credit: field('Credit'),
      description: shorten(field('ImageDescription')),
      restrictions: field('Restrictions')
        .split('|')
        .map((restriction) => restriction.trim())
        .filter((restriction) => restriction !== ''),
    });
  }

  return { usable, rejected };
}

/**
 * The API address that searches Commons for pictures.
 *
 * @param apiUrl The API's address, from the config.
 * @param search What to search for.
 * @param limit How many files to return.
 * @param previewWidthPx Width of the previews.
 */
export function searchUrl(
  apiUrl: string,
  search: string,
  limit: number,
  previewWidthPx: number,
): string {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '1',
    generator: 'search',
    gsrsearch: `${search} filetype:bitmap`,
    gsrnamespace: '6',
    gsrlimit: String(limit),
    prop: 'imageinfo',
    iiprop: 'url|size|extmetadata',
    iiurlwidth: String(previewWidthPx),
  });

  return `${apiUrl}?${params.toString()}`;
}

/**
 * The API address that reads one file, with a copy scaled to fit a square.
 *
 * @param apiUrl The API's address, from the config.
 * @param title The file's title, with or without `File:`.
 * @param maxLongEdgePx The square's side.
 */
export function fileUrl(apiUrl: string, title: string, maxLongEdgePx: number): string {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '1',
    titles: fileTitle(title),
    prop: 'imageinfo',
    iiprop: 'url|size|extmetadata',
    iiurlwidth: String(maxLongEdgePx),
    iiurlheight: String(maxLongEdgePx),
  });

  return `${apiUrl}?${params.toString()}`;
}

/**
 * A file's title as the API wants it, from a title or a Commons address.
 *
 * @param input `File:Name.jpg`, `Name.jpg`, or `https://commons.wikimedia.org/wiki/File:Name.jpg`.
 */
export function fileTitle(input: string): string {
  const fromUrl = /\/wiki\/(File:[^?#]+)/.exec(input)?.[1];
  const raw = fromUrl ? decodeURIComponent(fromUrl) : input.trim();
  const title = raw.replace(/_/g, ' ');

  if (/^file:/i.test(title)) {
    return `File:${title.slice(5)}`;
  }

  return `File:${title}`;
}

/** Cuts text to the description length, at a word, with an ellipsis if cut. */
function shorten(text: string): string {
  if (text.length <= DESCRIPTION_LENGTH) {
    return text;
  }

  const cut = text.slice(0, DESCRIPTION_LENGTH);
  const lastSpace = cut.lastIndexOf(' ');

  return `${cut.slice(0, lastSpace > 0 ? lastSpace : DESCRIPTION_LENGTH)}…`;
}
