/**
 * Turns a WOFF 1.0 font file back into the plain TrueType/OpenType font it was packed from.
 *
 * The board's fonts come from the `@fontsource` packages, which only ship WOFF and WOFF2
 * (made for browsers). The SVG renderer used by the card tool (resvg) only reads plain
 * fonts. WOFF 1.0 is just the font's tables, each compressed with zlib, so unpacking it
 * takes Node's built-in zlib and no extra library.
 *
 * Format reference: https://www.w3.org/TR/WOFF/
 */
import { inflateSync } from 'node:zlib';

/** Size of the WOFF header, in bytes. */
const WOFF_HEADER = 44;
/** Size of one entry in WOFF's table directory, in bytes. */
const WOFF_ENTRY = 20;
/** Size of the plain font's header (the "offset table"), in bytes. */
const SFNT_HEADER = 12;
/** Size of one entry in the plain font's table directory, in bytes. */
const SFNT_ENTRY = 16;

/** One font table, as found in the WOFF file. */
interface Table {
  /** Four-letter table tag, e.g. `glyf`, packed as a number. */
  tag: number;
  /** The original checksum, copied as is into the plain font. */
  checksum: number;
  /** The table's bytes, uncompressed. */
  data: Uint8Array;
}

/**
 * Unpacks a WOFF 1.0 font.
 *
 * @param woff The `.woff` file's bytes.
 * @returns The plain font's bytes (`.ttf` or `.otf`, whichever it was packed from).
 * @throws If the bytes aren't a WOFF 1.0 file (WOFF2 uses a different compression).
 */
export function woffToSfnt(woff: Uint8Array): Uint8Array {
  const view = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  /* Long enough for the header, and starting with "wOFF". */
  const isWoff = woff.byteLength >= WOFF_HEADER && view.getUint32(0) === 0x774f4646;

  if (!isWoff) {
    throw new Error('not a WOFF 1.0 font');
  }

  const flavor = view.getUint32(4);
  const numTables = view.getUint16(12);

  const tables: Table[] = [];
  /* Tables follow the directory, each starting on a 4-byte boundary. */
  const padded = (length: number) => (length + 3) & ~3;

  for (let i = 0; i < numTables; i++) {
    const entry = WOFF_HEADER + i * WOFF_ENTRY;
    const offset = view.getUint32(entry + 4);
    const compLength = view.getUint32(entry + 8);
    const origLength = view.getUint32(entry + 12);
    const stored = woff.subarray(offset, offset + compLength);
    /* A table is stored as is when compressing it wouldn't make it smaller. */
    const data = compLength < origLength ? new Uint8Array(inflateSync(stored)) : stored;

    if (data.byteLength !== origLength) {
      throw new Error('a font table has the wrong length');
    }

    tables.push({ tag: view.getUint32(entry), checksum: view.getUint32(entry + 16), data });
  }

  const size =
    SFNT_HEADER +
    numTables * SFNT_ENTRY +
    tables.reduce((sum, table) => sum + padded(table.data.byteLength), 0);
  const out = new Uint8Array(size);
  const outView = new DataView(out.buffer);

  /* The header's search fields: the largest power of two not above the table count. */
  const entrySelector = Math.floor(Math.log2(numTables));
  const searchRange = 2 ** entrySelector * SFNT_ENTRY;

  outView.setUint32(0, flavor);
  outView.setUint16(4, numTables);
  outView.setUint16(6, searchRange);
  outView.setUint16(8, entrySelector);
  outView.setUint16(10, numTables * SFNT_ENTRY - searchRange);

  let offset = SFNT_HEADER + numTables * SFNT_ENTRY;

  tables.forEach((table, i) => {
    const entry = SFNT_HEADER + i * SFNT_ENTRY;

    outView.setUint32(entry, table.tag);
    outView.setUint32(entry + 4, table.checksum);
    outView.setUint32(entry + 8, offset);
    outView.setUint32(entry + 12, table.data.byteLength);
    out.set(table.data, offset);
    offset += padded(table.data.byteLength);
  });

  return out;
}
