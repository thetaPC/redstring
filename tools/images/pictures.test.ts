/** Tests for the image tool's offline work (pictures.ts). */
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import type { Candidate } from './commons.ts';
import { candidatesPage, formatDate, needingPictures, toWebp, type Item } from './pictures.ts';

/** A noisy picture, which doesn't compress well. */
async function noise(width: number, height: number): Promise<Buffer> {
  const pixels = Buffer.alloc(width * height * 3);

  for (let offset = 0; offset < pixels.length; offset += 1) {
    pixels[offset] = (offset * 7919) % 251;
  }

  return sharp(pixels, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

/** Limits for the tests. */
const LIMITS = {
  maxLongEdgePx: 200,
  maxBytes: 1_000_000,
  webpQuality: 80,
  minWebpQuality: 20,
  qualityStep: 20,
};

describe('needingPictures', () => {
  it('lists cards shown as an image with no picture that no tool draws', () => {
    const items: Item[] = [
      { id: 'photo', type: 'photo', title: 'A photo' },
      { id: 'done', type: 'photo', title: 'Done', src: 'img/done.webp' },
      { id: 'letter', type: 'document', title: 'Typed letter' },
      { id: 'town', type: 'location', title: 'Mapped town' },
      { id: 'person', type: 'person', title: 'A person' },
    ];

    expect(needingPictures(items, new Set(['letter', 'town'])).map((item) => item.id)).toEqual([
      'photo',
    ]);
  });
});

describe('toWebp', () => {
  it('scales the long side down and keeps the shape', async () => {
    const { webp, quality } = await toWebp(await noise(400, 100), LIMITS);
    const metadata = await sharp(webp).metadata();

    expect([metadata.format, metadata.width, metadata.height]).toEqual(['webp', 200, 50]);
    expect(quality).toBe(80);
  });

  it('never enlarges a small picture', async () => {
    const { webp } = await toWebp(await noise(50, 40), LIMITS);

    expect((await sharp(webp).metadata()).width).toBe(50);
  });

  it('lowers the quality until the file fits', async () => {
    const input = await noise(200, 200);
    const best = await toWebp(input, LIMITS);
    const { webp, quality } = await toWebp(input, {
      ...LIMITS,
      maxBytes: best.webp.byteLength - 1,
    });

    expect(quality).toBeLessThan(80);
    expect(webp.byteLength).toBeLessThan(best.webp.byteLength);
  });

  it('refuses when even the lowest quality is too big', async () => {
    await expect(toWebp(await noise(200, 200), { ...LIMITS, maxBytes: 10 })).rejects.toThrow(
      "doesn't fit",
    );
  });
});

describe('candidatesPage', () => {
  const candidate: Candidate = {
    title: 'File:Bridge | river.jpg',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Bridge.jpg',
    scaledUrl: 'https://thumb.example/bridge.jpg',
    width: 1200,
    height: 800,
    license: 'Public domain',
    artist: 'Joe Elliott',
    credit: '',
    description: 'A bridge.',
    restrictions: ['trademarked'],
  };
  const page = candidatesPage(
    'case',
    [
      {
        item: { id: 'bridge', type: 'photo', title: 'The bridge', caption: 'Over the river.' },
        search: 'The bridge',
        usable: [candidate],
        rejected: [
          { title: 'File:NC.jpg', reason: 'CC BY-NC 2.0 is not a free license we accept' },
        ],
      },
      {
        item: { id: 'empty', type: 'photo', title: 'Nothing' },
        search: 'Nothing',
        usable: [],
        rejected: [],
      },
    ],
    new Date(2026, 11, 31),
  );

  it('shows each file with its preview, license and credit', () => {
    expect(page).toContain('Found on Wikimedia Commons on December 31, 2026.');
    expect(page).toContain('## `bridge`: The bridge (photo)');
    expect(page).toContain('![Bridge \\| river.jpg](https://thumb.example/bridge.jpg)');
    expect(page).toContain('| Public domain | Joe Elliott, via Wikimedia Commons |');
    expect(page).toContain('**Restrictions:** trademarked');
  });

  it('gives the command that adds the first file, and what was left out', () => {
    expect(page).toContain('npm run images -- add case bridge "File:Bridge | river.jpg" --alt "…"');
    expect(page).toContain('Left out: NC.jpg (CC BY-NC 2.0 is not a free license we accept).');
    expect(page).toContain('Nothing usable found.');
  });

  it('writes dates like the app', () => {
    expect(formatDate(new Date(2010, 0, 19))).toBe('January 19, 2010');
  });
});
