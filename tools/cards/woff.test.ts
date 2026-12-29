/** Tests for unpacking WOFF fonts in woff.ts. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../validate/paths.ts';
import { woffToSfnt } from './woff.ts';

/**
 * Packs tables into a WOFF 1.0 file, the way font tools do: each table compressed only if
 * that makes it smaller.
 */
function makeWoff(tables: { tag: string; data: Uint8Array }[]): Uint8Array {
  const stored = tables.map(({ data }) => {
    const packed = new Uint8Array(deflateSync(data));

    return packed.byteLength < data.byteLength ? packed : data;
  });
  const size = 44 + 20 * tables.length + stored.reduce((n, s) => n + ((s.byteLength + 3) & ~3), 0);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);

  view.setUint32(0, 0x774f4646);
  view.setUint32(4, 0x00010000);
  view.setUint32(8, size);
  view.setUint16(12, tables.length);
  let offset = 44 + 20 * tables.length;

  tables.forEach(({ tag, data }, i) => {
    const entry = 44 + 20 * i;

    for (let c = 0; c < 4; c++) {
      view.setUint8(entry + c, tag.charCodeAt(c));
    }

    view.setUint32(entry + 4, offset);
    view.setUint32(entry + 8, stored[i]!.byteLength);
    view.setUint32(entry + 12, data.byteLength);
    view.setUint32(entry + 16, 1234 + i);
    out.set(stored[i]!, offset);
    offset += (stored[i]!.byteLength + 3) & ~3;
  });

  return out;
}

/** Reads a table's bytes back out of a plain font. */
function tableOf(font: Uint8Array, tag: string): Uint8Array | undefined {
  const view = new DataView(font.buffer, font.byteOffset, font.byteLength);

  for (let i = 0; i < view.getUint16(4); i++) {
    const entry = 12 + 16 * i;
    const name = String.fromCharCode(...font.subarray(entry, entry + 4));

    if (name === tag) {
      const offset = view.getUint32(entry + 8);

      return font.subarray(offset, offset + view.getUint32(entry + 12));
    }
  }

  return undefined;
}

describe('woffToSfnt', () => {
  it('unpacks compressed and stored tables, keeping their tags and checksums', () => {
    const repetitive = new Uint8Array(400).fill(7);
    const tiny = new Uint8Array([1, 2, 3]);
    const font = woffToSfnt(
      makeWoff([
        { tag: 'glyf', data: repetitive },
        { tag: 'name', data: tiny },
      ]),
    );
    const view = new DataView(font.buffer);

    expect(view.getUint32(0)).toBe(0x00010000);
    expect(view.getUint16(4)).toBe(2);
    expect(view.getUint32(12 + 4)).toBe(1234);
    expect(tableOf(font, 'glyf')).toEqual(repetitive);
    expect(tableOf(font, 'name')).toEqual(tiny);
  });

  it('unpacks the typewriter font the board uses', () => {
    const woff = readFileSync(
      path.join(
        REPO_ROOT,
        'node_modules/@fontsource/special-elite/files/special-elite-latin-400-normal.woff',
      ),
    );
    const font = woffToSfnt(woff);

    for (const tag of ['cmap', 'glyf', 'head', 'hmtx']) {
      expect(tableOf(font, tag)).toBeDefined();
    }

    /* The head table starts with version 1.0. */
    expect(Array.from(tableOf(font, 'head')!.subarray(0, 4))).toEqual([0, 1, 0, 0]);
  });

  it('refuses anything that is not WOFF 1.0', () => {
    expect(() => woffToSfnt(new TextEncoder().encode('wOF2 not this one, sorry........'))).toThrow(
      /not a WOFF/,
    );
  });
});
