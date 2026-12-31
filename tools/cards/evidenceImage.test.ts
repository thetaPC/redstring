/** Tests for filling in an evidence item's image fields (evidenceImage.ts). */
import { describe, expect, it } from 'vitest';
import { withImage } from './evidenceImage.ts';

const image = {
  alt: 'A map',
  src: 'img/x.webp',
  credit: 'Someone',
  license: 'CC-BY-4.0',
  sourceUrl: 'https://example.com',
};

describe('withImage', () => {
  it('puts the image fields before the board placement', () => {
    const item = { id: 'x', type: 'map', title: 'X', board: { x: 0, y: 0 }, tags: ['a'] };

    expect(Object.keys(withImage(item, image))).toEqual([
      'id',
      'type',
      'title',
      'alt',
      'src',
      'credit',
      'license',
      'sourceUrl',
      'board',
      'tags',
    ]);
  });

  it('keeps the image fields before photoStyle when replacing them', () => {
    const item = {
      id: 'x',
      caption: 'C',
      alt: 'old',
      src: 'img/old.webp',
      credit: 'Old',
      license: 'CC0-1.0',
      sourceUrl: 'https://example.org',
      photoStyle: 'plain',
      board: { x: 0, y: 0 },
    };

    expect(Object.keys(withImage(item, image))).toEqual([
      'id',
      'caption',
      'alt',
      'src',
      'credit',
      'license',
      'sourceUrl',
      'photoStyle',
      'board',
    ]);
  });

  it('replaces old image fields without moving them twice', () => {
    const item = { id: 'x', alt: 'old', src: 'img/x.webp', board: { x: 0, y: 0 } };
    const out = withImage(item, image);

    expect(out.alt).toBe('A map');
    expect(Object.keys(out).filter((k) => k === 'alt')).toHaveLength(1);
    expect(item.alt).toBe('old');
  });
});
