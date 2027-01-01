/** Tests for writing the episode files' JSON as the repo keeps it (formatJson.ts). */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatEvidenceFile, formatJson } from './formatJson.ts';

/** The episodes folder. */
const EPISODES_DIR = new URL('../../../episodes/', import.meta.url);

/** Every episode's evidence.json, as the repo keeps it, by episode. */
const EVIDENCE_FILES = readdirSync(EPISODES_DIR).map((slug) => [
  slug,
  readFileSync(new URL(`${slug}/evidence.json`, EPISODES_DIR), 'utf8'),
]);

describe('formatJson', () => {
  it('keeps a value on one line when it fits, spaced as Prettier spaces it', () => {
    expect(formatJson({ board: { x: 1, y: 2 }, tags: ['a', 'b'], empty: {} }, 100)).toBe(
      '{ "board": { "x": 1, "y": 2 }, "tags": ["a", "b"], "empty": {} }',
    );
  });

  it("spreads out what doesn't fit, counting what's before it on the line", () => {
    expect(formatJson({ title: 'a long title', board: { x: 100, y: 200 } }, 40)).toBe(
      '{\n  "title": "a long title",\n  "board": { "x": 100, "y": 200 }\n}',
    );
    expect(formatJson([[1, 2, 3]], 8)).toBe('[\n  [\n    1,\n    2,\n    3\n  ]\n]');
  });
});

describe('formatEvidenceFile', () => {
  it.each(EVIDENCE_FILES)(
    'writes the evidence.json of %s exactly as the repo keeps it',
    (_slug, text) => {
      expect(formatEvidenceFile(JSON.parse(text) as unknown[], 100)).toBe(text);
    },
  );
});
