/**
 * Minimal WebP header reader: enough to check that a file really is WebP and to read
 * its dimensions, without pulling in an image library.
 * Format reference: https://developers.google.com/speed/webp/docs/riff_container
 */
/** Dimensions and encoding read from a WebP file's header. */
export interface WebpInfo {
  /** Width in pixels. */
  width: number;
  /** Height in pixels. */
  height: number;
  /** Encoding: `VP8` lossy, `VP8L` lossless, `VP8X` extended (alpha, animation, metadata). */
  kind: 'VP8' | 'VP8L' | 'VP8X';
}

/**
 * Reads a WebP file's header.
 *
 * @param buf The file's bytes (at least the first 30).
 * @returns The image's encoding and size, or `null` if it isn't a WebP file.
 */
export function readWebpInfo(buf: Uint8Array): WebpInfo | null {
  if (buf.length < 30) {
    return null;
  }

  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const ascii = (start: number, len: number) =>
    String.fromCharCode(...buf.subarray(start, start + len));
  const isWebp = ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP';
  const chunk = ascii(12, 4);

  if (!isWebp) {
    return null;
  }

  if (chunk === 'VP8 ') {
    /* Lossy: frame tag (3 bytes) at 20, start code 9d 01 2a at 23, then 14-bit width/height. */
    const hasStartCode = buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a;

    if (!hasStartCode) {
      return null;
    }

    return {
      kind: 'VP8',
      width: view.getUint16(26, true) & 0x3fff,
      height: view.getUint16(28, true) & 0x3fff,
    };
  }

  if (chunk === 'VP8L') {
    /* Lossless: signature 0x2f at 20, then 14-bit (width-1) and (height-1). */
    if (buf[20] !== 0x2f) {
      return null;
    }

    const bits = view.getUint32(21, true);

    return { kind: 'VP8L', width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }

  if (chunk === 'VP8X') {
    /* Extended: 24-bit (width-1) at 24 and (height-1) at 27. */
    const u24 = (o: number) => buf[o]! | (buf[o + 1]! << 8) | (buf[o + 2]! << 16);

    return { kind: 'VP8X', width: u24(24) + 1, height: u24(27) + 1 };
  }

  return null;
}
