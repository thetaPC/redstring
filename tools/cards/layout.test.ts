/** Tests for the typed card layout in layout.ts. */
import { describe, expect, it } from 'vitest';
import {
  CLIPPING_FOOTER,
  escapeXml,
  FOOTER,
  typedCardSvg,
  wrapText,
  type TypedCardSettings,
} from './layout.ts';

const settings: TypedCardSettings = {
  widthPx: 900,
  heightPx: 1000,
  marginPx: 70,
  fontSizePx: 40,
  lineHeight: 1.45,
  charWidthEm: 0.6,
};

const card = {
  id: 'note',
  heading: 'Hidden note, July 17, 2009',
  body: ['"Hoist a few for the old man." & more'],
  alt: 'A typed note',
};

describe('wrapText', () => {
  it('breaks between words, never past the line length', () => {
    expect(wrapText('the quick brown fox jumps', 10)).toEqual(['the quick', 'brown fox', 'jumps']);
  });

  it('breaks a word longer than a whole line', () => {
    expect(wrapText('LakeCityQuietPills.com', 8)).toEqual(['LakeCity', 'QuietPil', 'ls.com']);
  });

  it('ignores extra spaces', () => {
    expect(wrapText('  a   b  ', 10)).toEqual(['a b']);
  });
});

describe('typedCardSvg', () => {
  it('types each letter on a fixed pitch, with the footer note', () => {
    const svg = typedCardSvg(card, settings);

    expect(svg).toMatch(/^<svg [^>]*width="900" height="1000"/);
    expect(svg).toContain('font-family="Special Elite"');
    expect(svg).toContain(FOOTER);
    /* "H" then "i", one pitch (40 × 0.6 = 24 px) apart. */
    expect(svg).toMatch(/<tspan x="70" [^>]*>H<\/tspan><tspan x="94" [^>]*>i<\/tspan>/);
  });

  it('says where the text was found, above the heading', () => {
    const svg = typedCardSvg({ ...card, from: 'Example.com' }, settings);

    expect(svg).toContain('>From Example.com</text>');
    expect(typedCardSvg(card, settings)).not.toContain('>From ');
  });

  it('comes out the same every time', () => {
    expect(typedCardSvg(card, settings)).toBe(typedCardSvg(card, settings));
  });

  it('escapes text that would break the markup', () => {
    const svg = typedCardSvg(card, settings);

    expect(svg).toContain('&amp;');
    expect(svg).toContain('&quot;');
    expect(escapeXml('<a & "b">')).toBe('&lt;a &amp; &quot;b&quot;&gt;');
  });

  it("refuses text that doesn't fit", () => {
    const long = { ...card, body: Array.from({ length: 30 }, () => 'A line of typing.') };

    expect(() => typedCardSvg(long, settings)).toThrow(/doesn't fit/);
  });

  it('sets a clipping in a newspaper serif, with a dateline and its own footer', () => {
    const svg = typedCardSvg(
      { ...card, style: 'clipping', dateline: 'Dubai, January 2010', heading: 'A headline' },
      settings,
    );

    expect(svg).toContain('font-family="Old Standard TT"');
    expect(svg).toContain('DUBAI, JANUARY 2010');
    expect(svg).toMatch(/font-weight="700">A headline</);
    expect(svg).toContain(CLIPPING_FOOTER);
    expect(svg).not.toContain(FOOTER);
  });
});
