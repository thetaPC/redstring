/**
 * Tests for the WebP header reader in webp.ts: one real image from the sample episode, plus
 * hand-built headers for the lossless and extended formats.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EPISODES_DIR } from './paths.ts';
import { readWebpInfo } from './webp.ts';

/**
 * Builds a fake 40-byte WebP header.
 *
 * @param chunk The first chunk's four-character code: `VP8 `, `VP8L` or `VP8X`.
 * @param payload Bytes to write at offset 20, where the chunk's data starts.
 */
function riff(chunk: string, payload: number[]): Uint8Array {
  const buf = new Uint8Array(40);

  buf.set(
    [...'RIFF'].map((c) => c.charCodeAt(0)),
    0,
  );
  buf.set(
    [...'WEBP'].map((c) => c.charCodeAt(0)),
    8,
  );
  buf.set(
    [...chunk].map((c) => c.charCodeAt(0)),
    12,
  );
  buf.set(payload, 20);

  return buf;
}

describe('readWebpInfo', () => {
  it('reads a real lossy WebP from the sample episode', () => {
    const buf = readFileSync(path.join(EPISODES_DIR, 'sample-case/img/map.webp'));

    expect(readWebpInfo(buf)).toEqual({ kind: 'VP8', width: 1200, height: 900 });
  });

  it('reads lossless (VP8L) dimensions', () => {
    /* width-1 = 99, height-1 = 49, packed into 14-bit fields. */
    const bits = 99 | (49 << 14);
    const header = riff('VP8L', [0x2f, bits & 0xff, (bits >> 8) & 0xff, (bits >> 16) & 0xff, 0]);

    expect(readWebpInfo(header)).toEqual({ kind: 'VP8L', width: 100, height: 50 });
  });

  it('reads extended (VP8X) dimensions', () => {
    /* flags (4 bytes), then 24-bit width-1 = 1999, 24-bit height-1 = 2999. */
    const header = riff('VP8X', [0, 0, 0, 0, 0xcf, 0x07, 0x00, 0xb7, 0x0b, 0x00]);

    expect(readWebpInfo(header)).toEqual({ kind: 'VP8X', width: 2000, height: 3000 });
  });

  it('rejects files that are not WebP', () => {
    const png = new Uint8Array(40);

    png.set([0x89, 0x50, 0x4e, 0x47]);
    expect(readWebpInfo(png)).toBeNull();
    expect(readWebpInfo(new Uint8Array(4))).toBeNull();
  });
});
