/**
 * Lays out a card as SVG, in one of two styles. The card tool (cli.ts) renders the SVG to
 * a WebP image.
 *
 * - `typed` (the default): a sheet of typing paper with a heading and a few paragraphs, in
 *   the board's typewriter font.
 * - `clipping`: a newspaper clipping with a dateline, a headline and a short story, set in
 *   a newspaper serif (Old Standard TT) on gray newsprint. It carries no newspaper's name,
 *   and its footer says it isn't a real newspaper.
 *
 * Like a real typewriter, every letter takes the same width (`charWidthEm`), so lines can
 * be wrapped by counting letters, with no font measuring. Each letter sits a hair above or
 * below the line and inks a little lighter or darker, picked from a hash of its position, so
 * the page looks typed but comes out the same every time it is rendered.
 *
 * Pure functions only, so they can be tested without rendering anything.
 */

/** One card, as written in an episode's `typed-cards.json`. */
export interface TypedCard {
  /** ID of the evidence item the card is the image for. */
  id: string;
  /** `typed` (a typed sheet, the default) or `clipping` (a newspaper clipping). */
  style?: 'typed' | 'clipping';
  /**
   * Typed sheets: the first line, underlined, often a date or where the text was found.
   * Clippings: the headline.
   */
  heading: string;
  /** Clippings only: the small line above the headline, e.g. a place and date. */
  dateline?: string;
  /**
   * Typed sheets only: where the original text was, e.g. a website. Printed small above the
   * heading as "From …", so the sheet says what it's a copy of.
   */
  from?: string;
  /** The text, one paragraph per entry. Short quotes or our own summary, never a long copy. */
  body: string[];
  /** Alt text for the image, describing what's on the card. */
  alt: string;
}

/** Page size and type settings, from `typedCards` in redstring.config.json. */
export interface TypedCardSettings {
  /** Image width, in pixels. */
  widthPx: number;
  /** Image height, in pixels. */
  heightPx: number;
  /** Blank space around the text, in pixels. */
  marginPx: number;
  /** Type size, in pixels. */
  fontSizePx: number;
  /** Line spacing, as a multiple of the type size. */
  lineHeight: number;
  /** The width every letter takes, as a fraction of the type size. */
  charWidthEm: number;
}

/** The note at the foot of every typed sheet, so nobody takes it for the original document. */
export const FOOTER = 'Retyped for redstring from the episode. Not the original.';

/** The note at the foot of every clipping, so nobody takes it for a real newspaper. */
export const CLIPPING_FOOTER = 'Written for redstring from the episode. Not a real newspaper.';

/** The newspaper serif used for clippings. */
const SERIF = 'Old Standard TT';

/**
 * Clipping type sizes, as multiples of `fontSizePx`, and the width a letter takes on
 * average (as a fraction of its size; generous, so wrapped lines never run over).
 */
const CLIPPING = {
  dateline: 0.6,
  headline: 1.45,
  body: 0.85,
  headlineCharEm: 0.56,
  bodyCharEm: 0.5,
};

/** Ink color. */
const INK = '#26221d';

/**
 * Splits text into lines of at most `maxChars` letters, breaking between words. A word
 * longer than a whole line is broken across lines.
 *
 * @param text The paragraph.
 * @param maxChars The most letters a line can hold.
 * @returns The lines, without trailing spaces.
 */
export function wrapText(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  let line = '';

  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (word.length > maxChars) {
      if (line) {
        lines.push(line);
      }

      lines.push(word.slice(0, maxChars));
      word = word.slice(maxChars);
      line = '';
    }

    if (!line) {
      line = word;
    } else if (line.length + 1 + word.length <= maxChars) {
      line += ` ${word}`;
    } else {
      lines.push(line);
      line = word;
    }
  }

  if (line) {
    lines.push(line);
  }

  return lines;
}

/**
 * Draws a typed card as an SVG document, in the "Special Elite" typewriter font.
 *
 * @param card The card's text.
 * @param settings Page size and type settings.
 * @returns The SVG markup.
 * @throws If the text doesn't fit on the page.
 */
export function typedCardSvg(card: TypedCard, settings: TypedCardSettings): string {
  if (card.style === 'clipping') {
    return clippingSvg(card, settings);
  }

  const { widthPx, heightPx, marginPx, fontSizePx, lineHeight, charWidthEm } = settings;
  const advance = fontSizePx * charWidthEm;
  const step = fontSizePx * lineHeight;
  const maxChars = Math.floor((widthPx - 2 * marginPx) / advance);
  const footerSize = fontSizePx * 0.55;
  /* The lowest a line of text may sit, leaving room for the footer. */
  const bottom = heightPx - marginPx - footerSize * 2;

  const parts: string[] = [];
  let y = marginPx + fontSizePx;

  if (card.from) {
    /* A small line above the heading saying where the text was found. */
    const size = fontSizePx * 0.6;

    parts.push(
      `<text x="${marginPx}" y="${round(marginPx + size)}" font-size="${round(size)}" letter-spacing="1" opacity="0.7">${escapeXml(`From ${card.from}`)}</text>`,
    );
    y += size * 1.8;
  }

  const headingLines = wrapText(card.heading, maxChars);

  for (const [row, text] of headingLines.entries()) {
    parts.push(typedLine(text, marginPx, y, advance, `${card.id}:h${row}`));
    y += step;
  }

  /* A typed underline below the heading, as a row of underscores would look. */
  const underline = Math.max(...headingLines.map((l) => l.length)) * advance;

  parts.push(
    `<line x1="${marginPx}" y1="${round(y - step + fontSizePx * 0.25)}" x2="${round(marginPx + underline)}" y2="${round(y - step + fontSizePx * 0.25)}" stroke="${INK}" stroke-width="${round(fontSizePx * 0.06)}" opacity="0.8"/>`,
  );
  y += step * 0.5;

  card.body.forEach((paragraph, p) => {
    for (const [row, text] of wrapText(paragraph, maxChars).entries()) {
      parts.push(typedLine(text, marginPx, y, advance, `${card.id}:${p}:${row}`));
      y += step;
    }

    y += step * 0.5;
  });

  if (y - step * 1.5 > bottom) {
    throw new Error(`${card.id}: the text doesn't fit on the card; shorten it`);
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${widthPx} ${heightPx}">`,
    paperSvg(widthPx, heightPx),
    `<g font-family="Special Elite" font-size="${fontSizePx}" fill="${INK}">`,
    ...parts,
    '</g>',
    `<text x="${marginPx}" y="${heightPx - marginPx}" font-family="Special Elite" font-size="${round(footerSize)}" fill="${INK}" opacity="0.55">${escapeXml(FOOTER)}</text>`,
    '</svg>',
  ].join('\n');
}

/**
 * Draws a newspaper clipping: a dateline, a bold headline, a rule, and the story.
 *
 * @throws If the text doesn't fit.
 */
function clippingSvg(card: TypedCard, settings: TypedCardSettings): string {
  const { widthPx, heightPx, marginPx, fontSizePx, lineHeight } = settings;
  const inner = widthPx - 2 * marginPx;
  const ink = '#2a2724';
  const parts: string[] = [];
  const headSize = fontSizePx * CLIPPING.headline;
  const bodySize = fontSizePx * CLIPPING.body;
  const step = bodySize * lineHeight;
  const maxChars = Math.floor(inner / (bodySize * CLIPPING.bodyCharEm));
  const footerSize = fontSizePx * 0.55;
  let y = marginPx;

  if (card.dateline) {
    const size = fontSizePx * CLIPPING.dateline;

    y += size;
    parts.push(
      `<text x="${marginPx}" y="${round(y)}" font-size="${round(size)}" letter-spacing="2" opacity="0.75">${escapeXml(card.dateline.toUpperCase())}</text>`,
    );
    y += size * 0.9;
  }

  for (const line of wrapText(
    card.heading,
    Math.floor(inner / (headSize * CLIPPING.headlineCharEm)),
  )) {
    y += headSize * 1.1;
    parts.push(
      `<text x="${marginPx}" y="${round(y)}" font-size="${round(headSize)}" font-weight="700">${escapeXml(line)}</text>`,
    );
  }

  y += headSize * 0.45;
  parts.push(
    `<rect x="${marginPx}" y="${round(y)}" width="${inner}" height="2" fill="${ink}" opacity="0.7"/>`,
  );
  y += fontSizePx * 0.4;

  for (const paragraph of card.body) {
    for (const line of wrapText(paragraph, maxChars)) {
      y += step;
      parts.push(
        `<text x="${marginPx}" y="${round(y)}" font-size="${round(bodySize)}">${escapeXml(line)}</text>`,
      );
    }

    y += step * 0.35;
  }

  if (y > heightPx - marginPx - footerSize * 2) {
    throw new Error(`${card.id}: the text doesn't fit on the card; shorten it`);
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${widthPx} ${heightPx}">`,
    '<filter id="grain" x="0" y="0" width="100%" height="100%">',
    '<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7"/>',
    '<feColorMatrix values="0 0 0 0 0.3 0 0 0 0 0.28 0 0 0 0 0.22 0 0 0 0.16 0"/>',
    '</filter>',
    `<rect width="${widthPx}" height="${heightPx}" fill="#e4dfd1"/>`,
    `<rect width="${widthPx}" height="${heightPx}" filter="url(#grain)"/>`,
    `<g font-family="${SERIF}" fill="${ink}">`,
    ...parts,
    `<text x="${marginPx}" y="${heightPx - marginPx}" font-size="${round(footerSize)}" font-style="italic" opacity="0.6">${escapeXml(CLIPPING_FOOTER)}</text>`,
    '</g>',
    '</svg>',
  ].join('\n');
}

/**
 * Off-white typing paper with a faint grain, folded in three like a letter (as on the
 * board's document cards).
 */
function paperSvg(width: number, height: number): string {
  const fold = (at: number) =>
    `<rect x="0" y="${round(at - 3)}" width="${width}" height="3" fill="#000" opacity="0.045"/>` +
    `<rect x="0" y="${round(at)}" width="${width}" height="4" fill="#fff" opacity="0.5"/>`;

  return [
    '<filter id="grain" x="0" y="0" width="100%" height="100%">',
    '<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3"/>',
    '<feColorMatrix values="0 0 0 0 0.35 0 0 0 0 0.3 0 0 0 0 0.2 0 0 0 0.09 0"/>',
    '</filter>',
    `<rect width="${width}" height="${height}" fill="#f7f4ec"/>`,
    `<rect width="${width}" height="${height}" filter="url(#grain)"/>`,
    fold(height / 3),
    fold((height * 2) / 3),
  ].join('\n');
}

/**
 * One typed line: each letter on the typewriter's fixed pitch, a little off the line and
 * unevenly inked.
 *
 * @param key Identifies the line, so the same line always gets the same wobble.
 */
function typedLine(text: string, x: number, y: number, advance: number, key: string): string {
  const letters = [...text].flatMap((char, i) => {
    if (char === ' ') {
      return [];
    }

    const h = hash(`${key}:${i}`);
    const dy = ((h & 0xff) / 255 - 0.5) * advance * 0.08;
    const ink = 0.72 + (((h >>> 8) & 0xff) / 255) * 0.28;

    return [
      `<tspan x="${round(x + i * advance)}" y="${round(y + dy)}" fill-opacity="${round(ink)}">${escapeXml(char)}</tspan>`,
    ];
  });

  return `<text>${letters.join('')}</text>`;
}

/** FNV-1a hash of a string, as an unsigned 32-bit number. */
function hash(text: string): number {
  let h = 0x811c9dc5;

  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }

  return h >>> 0;
}

/** Rounds to two decimals, to keep the SVG short. */
function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Escapes the characters that would break SVG markup. */
export function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
