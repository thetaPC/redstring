/**
 * Tests for the validation rules in rules.ts. Each test starts from a small valid episode
 * (see `baseEpisode`, `baseEvidence`, `baseCues`), breaks one thing with `run`, and checks
 * that the right error or warning comes out. The last block also validates every real
 * episode in episodes/, so a broken episode fails `npm test` as well as `npm run validate`.
 *
 * When you add a rule to rules.ts, add a test here that breaks it.
 */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Cue, Episode, Evidence, Source } from '../../app/src/data/types.generated.ts';
import { loadConfig } from './config.ts';
import { EPISODES_DIR } from './paths.ts';
import { checkEpisode, type EpisodeInput, type ImageFileInfo } from './rules.ts';
import { loadSchemaValidators } from './schemas.ts';
import { listEpisodeDirs, validateEpisodeDir } from './validate.ts';

/** Compiled schemas, shared by every test. */
const validators = loadSchemaValidators();
/** The real redstring.config.json, so tests follow the configured limits. */
const config = loadConfig();

/** A WebP image info that passes every image check. */
const okImage: ImageFileInfo = { bytes: 20_000, webp: { kind: 'VP8', width: 800, height: 600 } };

/** A valid `episode.json` that tests modify. */
function baseEpisode(): Episode {
  return {
    slug: 'test-case',
    title: 'Test case',
    publishedAt: '2024-05-01',
    durationSec: 1000,
    sources: [{ kind: 'spotify', id: '1HEq9kao2sTRcmmfYWOqmp', durationSec: 1000 }],
    status: 'reviewed',
    contributors: ['someone'],
    board: { width: 3000, height: 2000 },
  };
}

/** A valid `evidence.json`: one photo and one note. */
function baseEvidence(): Evidence[] {
  return [
    {
      id: 'photo-a',
      type: 'photo',
      title: 'Photo A',
      alt: 'A photo',
      src: 'img/a.webp',
      credit: 'Someone',
      license: 'CC BY 4.0',
      sourceUrl: 'https://example.com/a',
      board: { x: 100, y: 100 },
    },
    { id: 'note-b', type: 'note', title: 'Note B', board: { x: 500, y: 100 } },
  ];
}

/** A valid `cues.json`: pin, focus, pin, connect. */
function baseCues(): Cue[] {
  return [
    { id: 'c1', t: 10, action: 'pin', evidence: 'photo-a', reviewed: true },
    { id: 'c2', t: 11, action: 'focus', evidence: 'photo-a', reviewed: true },
    { id: 'c3', t: 20, action: 'pin', evidence: 'note-b', reviewed: true },
    { id: 'c4', t: 30, action: 'connect', from: 'photo-a', to: 'note-b', reviewed: true },
  ];
}

/**
 * Runs {@link checkEpisode} on the valid base episode after applying `patch`.
 *
 * @param patch Functions that change a copy of each base file, and optional image info.
 * @returns Errors and warnings as `file: message` strings.
 */
function run(
  patch: {
    episode?: (e: Episode) => unknown;
    evidence?: (e: Evidence[]) => unknown;
    cues?: (c: Cue[]) => unknown;
    images?: Map<string, ImageFileInfo>;
  } = {},
) {
  const input: EpisodeInput = {
    dirName: 'test-case',
    episode: (patch.episode ?? ((x) => x))(baseEpisode()),
    evidence: (patch.evidence ?? ((x) => x))(baseEvidence()),
    cues: (patch.cues ?? ((x) => x))(baseCues()),
    images: patch.images ?? new Map([['img/a.webp', okImage]]),
  };
  const issues = checkEpisode(input, validators, config);

  return {
    errors: issues.filter((i) => i.level === 'error').map((i) => `${i.file}: ${i.message}`),
    warnings: issues.filter((i) => i.level === 'warning').map((i) => `${i.file}: ${i.message}`),
  };
}

/** True if any string in `list` matches `re`. */
const anyMatch = (list: string[], re: RegExp) => list.some((s) => re.test(s));

describe('checkEpisode', () => {
  it('accepts a valid episode', () => {
    expect(run()).toEqual({ errors: [], warnings: [] });
  });

  describe('schemas', () => {
    it.each(['credit', 'license', 'sourceUrl', 'alt'] as const)(
      'rejects an image without %s',
      (field) => {
        const { errors } = run({
          evidence: (ev) => {
            delete ev[0]![field];

            return ev;
          },
        });

        expect(errors).toContain(`evidence.json: /0: "${field}" is required when "src" is set`);
      },
    );

    it('rejects an unknown cue action with a clear message', () => {
      const { errors } = run({
        cues: (c) => [...c, { id: 'c9', t: 40, action: 'explode', reviewed: true }],
      });

      expect(errors).toContain('cues.json: /4: unknown action "explode"');
    });

    it('rejects unknown properties', () => {
      const { errors } = run({ episode: (e) => ({ ...e, extra: 1 }) });

      expect(anyMatch(errors, /unknown property "extra"/)).toBe(true);
    });

    it('rejects a non-http sourceUrl', () => {
      const { errors } = run({
        evidence: (ev) => {
          ev[0]!.sourceUrl = 'ftp://example.com/a';

          return ev;
        },
      });

      expect(anyMatch(errors, /sourceUrl/)).toBe(true);
    });

    it('reports a missing file', () => {
      const { errors } = run({ cues: () => undefined });

      expect(errors).toContain('cues.json: missing or not valid JSON');
    });
  });

  describe('episode rules', () => {
    it('requires the slug to match the folder name', () => {
      const { errors } = run({ episode: (e) => ({ ...e, slug: 'other-case' }) });

      expect(anyMatch(errors, /must match the folder name/)).toBe(true);
    });
  });

  describe('source rules', () => {
    /** A valid YouTube source, mapped to the main (Spotify) version with two anchors. */
    const youtube: Source = {
      kind: 'youtube',
      id: 'abcdefghijk',
      durationSec: 1100,
      anchors: [
        { main: 0, source: 40 },
        { main: 500, source: 560 },
      ],
    };
    /** Runs the checks with `sources` in place of the base episode's sources. */
    const withSources = (...sources: unknown[]) => run({ episode: (e) => ({ ...e, sources }) });
    /** The base episode's main (Spotify) source. */
    const main = () => baseEpisode().sources[0]!;

    it('accepts an episode with no sources (the board runs on a simulated clock)', () => {
      expect(withSources().errors).toEqual([]);
    });

    it('accepts a main version plus an anchored second version', () => {
      expect(withSources(main(), youtube)).toEqual({ errors: [], warnings: [] });
    });

    it.each([
      [{ kind: 'spotify', id: 'too-short', durationSec: 1000 }, /\/sources\/0\/id/],
      [{ kind: 'youtube', id: 'abcdefghijk' }, /durationSec/],
      [{ kind: 'apple', id: 'x', durationSec: 1000 }, /unknown kind "apple"/],
    ])('rejects a malformed source %o', (source, problem) => {
      expect(anyMatch(withSources(source).errors, problem)).toBe(true);
    });

    it('rejects the same platform twice', () => {
      const { errors } = withSources(main(), { ...main(), id: '0HEq9kao2sTRcmmfYWOqmp' });

      expect(anyMatch(errors, /spotify is listed more than once/)).toBe(true);
    });

    it('rejects anchors on the main version', () => {
      const { errors } = withSources({ ...main(), anchors: [{ main: 0, source: 0 }] });

      expect(anyMatch(errors, /main version \(the first source\) cannot have anchors/)).toBe(true);
    });

    it("requires the main version's length to match the episode's", () => {
      const tolerance = config.player.durationToleranceSec;

      expect(withSources({ ...main(), durationSec: 1000 + tolerance }).errors).toEqual([]);
      const { errors } = withSources({ ...main(), durationSec: 1000 + tolerance + 1 });

      expect(anyMatch(errors, /must match the episode's durationSec/)).toBe(true);
    });

    it('warns when a second version has no anchors', () => {
      const { anchors: _anchors, ...unanchored } = youtube;
      const { errors, warnings } = withSources(main(), unanchored);

      expect(errors).toEqual([]);
      expect(anyMatch(warnings, /assumed to have exactly the same timing/)).toBe(true);
    });

    it('rejects anchors out of order in either version', () => {
      const swapped = { ...youtube, anchors: [youtube.anchors![1], youtube.anchors![0]] };

      expect(anyMatch(withSources(main(), swapped).errors, /must be in order/)).toBe(true);
      const sourceBackwards = {
        ...youtube,
        anchors: [
          { main: 0, source: 600 },
          { main: 500, source: 560 },
        ],
      };

      expect(anyMatch(withSources(main(), sourceBackwards).errors, /must be in order/)).toBe(true);
    });

    it('rejects anchors past the end of either version', () => {
      const late = { ...youtube, anchors: [{ main: 1001, source: 1101 }] };
      const { errors } = withSources(main(), late);

      expect(anyMatch(errors, /after the end of the main version/)).toBe(true);
      expect(anyMatch(errors, /after the end of this version/)).toBe(true);
    });
  });

  describe('evidence rules', () => {
    it('rejects duplicate evidence ids', () => {
      const { errors } = run({ evidence: (ev) => [...ev, { ...ev[1]!, title: 'again' }] });

      expect(anyMatch(errors, /duplicate id "note-b"/)).toBe(true);
    });

    it('rejects a TODO license unless the episode is drafted', () => {
      const todo = (ev: Evidence[]) => {
        ev[0]!.license = 'TODO';

        return ev;
      };

      expect(anyMatch(run({ evidence: todo }).errors, /license is "TODO"/)).toBe(true);
      const drafted = run({
        evidence: todo,
        episode: (e) => ({ ...e, status: 'drafted' }),
        cues: (c) => c.map((cue) => ({ ...cue, reviewed: false })),
      });

      expect(drafted.errors).toEqual([]);
    });

    it('requires an image for image types, but only warns while drafted', () => {
      const noSrc = (ev: Evidence[]) => {
        const { src: _src, alt: _alt, credit: _c, license: _l, sourceUrl: _s, ...rest } = ev[0]!;

        return [rest, ev[1]];
      };

      const images = new Map<string, ImageFileInfo>();

      expect(anyMatch(run({ evidence: noSrc, images }).errors, /needs an image/)).toBe(true);
      const drafted = run({
        evidence: noSrc,
        images,
        episode: (e) => ({ ...e, status: 'drafted' }),
      });

      expect(drafted.errors).toEqual([]);
      expect(anyMatch(drafted.warnings, /needs an image/)).toBe(true);
    });

    it('rejects a card placed outside the board', () => {
      const { errors } = run({
        evidence: (ev) => {
          ev[1]!.board = { x: 3000, y: 10 };

          return ev;
        },
      });

      expect(anyMatch(errors, /outside the 3000x2000 board/)).toBe(true);
    });
  });

  describe('image rules', () => {
    it('rejects a missing image file', () => {
      const { errors } = run({ images: new Map() });

      expect(anyMatch(errors, /img\/a\.webp .*file not found/)).toBe(true);
    });

    it('rejects a non-webp extension', () => {
      const { errors } = run({
        evidence: (ev) => {
          ev[0]!.src = 'img/a.jpg';

          return ev;
        },
        images: new Map([['img/a.jpg', { bytes: 100, webp: null }]]),
      });

      expect(anyMatch(errors, /must be one of \.webp/)).toBe(true);
    });

    it('rejects a file that is not really WebP', () => {
      const { errors } = run({ images: new Map([['img/a.webp', { bytes: 100, webp: null }]]) });

      expect(anyMatch(errors, /not a valid WebP/)).toBe(true);
    });

    it('rejects images over the byte limit', () => {
      const big = { ...okImage, bytes: config.images.maxBytes + 1 };
      const { errors } = run({ images: new Map([['img/a.webp', big]]) });

      expect(anyMatch(errors, /over the 400 KB limit/)).toBe(true);
    });

    it('rejects images over the long-edge limit', () => {
      const tall: ImageFileInfo = {
        bytes: 1000,
        webp: { kind: 'VP8', width: 900, height: config.images.maxLongEdgePx + 1 },
      };
      const { errors } = run({ images: new Map([['img/a.webp', tall]]) });

      expect(anyMatch(errors, /larger than 1600px on the long edge/)).toBe(true);
    });

    it('warns about unused images', () => {
      const images = new Map([
        ['img/a.webp', okImage],
        ['img/stray.webp', okImage],
      ]);

      expect(anyMatch(run({ images }).warnings, /img\/stray\.webp is not used/)).toBe(true);
    });
  });

  describe('cue rules', () => {
    it('rejects references to unknown evidence', () => {
      const { errors } = run({
        cues: (c) => [
          ...c,
          { id: 'c5', t: 40, action: 'focus', evidence: 'ghost', reviewed: true },
        ],
      });

      expect(anyMatch(errors, /evidence "ghost" is not in evidence\.json/)).toBe(true);
    });

    it('rejects a connect cue before both items are pinned', () => {
      const { errors } = run({
        cues: (c) => [
          c[0]!,
          { id: 'c4', t: 15, action: 'connect', from: 'photo-a', to: 'note-b', reviewed: true },
          c[2]!,
        ],
      });

      expect(anyMatch(errors, /"note-b" must be pinned at or before this connect cue/)).toBe(true);
    });

    it('accepts a connect at the same t as the pin when the pin comes first', () => {
      const { errors } = run({
        cues: (c) => [
          c[0]!,
          { ...c[2]!, t: 30 },
          { id: 'c4', t: 30, action: 'connect', from: 'photo-a', to: 'note-b', reviewed: true },
        ],
      });

      expect(errors).toEqual([]);
    });

    it('rejects a connect from an item to itself', () => {
      const { errors } = run({
        cues: (c) => [
          ...c,
          { id: 'c5', t: 40, action: 'connect', from: 'note-b', to: 'note-b', reviewed: true },
        ],
      });

      expect(anyMatch(errors, /to itself/)).toBe(true);
    });

    it('rejects cues that are not sorted by t', () => {
      const { errors } = run({ cues: (c) => [c[0]!, c[2]!, { ...c[1]!, t: 5 }, c[3]!] });

      expect(anyMatch(errors, /must be sorted by t/)).toBe(true);
    });

    it('rejects duplicate cue ids', () => {
      const { errors } = run({ cues: (c) => [...c, { ...c[3]!, t: 50 }] });

      expect(anyMatch(errors, /duplicate id "c4"/)).toBe(true);
    });

    it('rejects cues after the end of the episode', () => {
      const { errors } = run({ cues: (c) => [...c, { ...c[1]!, id: 'c5', t: 1001 }] });

      expect(anyMatch(errors, /after the end of the episode/)).toBe(true);
    });

    it('rejects connect labels over the configured length', () => {
      const label = 'x'.repeat(config.cues.connectLabelMaxLength + 1);
      const { errors } = run({ cues: (c) => [...c.slice(0, 3), { ...c[3]!, label }] });

      expect(anyMatch(errors, /label is \d+ characters/)).toBe(true);
    });

    it('rejects unreviewed cues once the episode is reviewed', () => {
      const { errors } = run({ cues: (c) => [{ ...c[0]!, reviewed: false }, ...c.slice(1)] });

      expect(anyMatch(errors, /unreviewed cue/)).toBe(true);
    });

    it('warns about focus before the pin, repeated pins and repeated strings', () => {
      const { errors, warnings } = run({
        cues: (c) => [
          { id: 'c0', t: 1, action: 'focus', evidence: 'photo-a', reviewed: true },
          ...c,
          { id: 'c5', t: 40, action: 'pin', evidence: 'photo-a', reviewed: true },
          { id: 'c6', t: 50, action: 'connect', from: 'note-b', to: 'photo-a', reviewed: true },
        ],
      });

      expect(errors).toEqual([]);
      expect(anyMatch(warnings, /focus on "photo-a" before it is pinned/)).toBe(true);
      expect(anyMatch(warnings, /"photo-a" is already pinned/)).toBe(true);
      expect(anyMatch(warnings, /already connected/)).toBe(true);
    });
  });

  it('warns about day-first dates in titles, captions and labels', () => {
    const { errors, warnings } = run({
      evidence: (e) =>
        e.map((item, i) =>
          i === 0
            ? { ...item, caption: 'Found on 19 January 2010.' }
            : { ...item, title: '2 May 2001' },
        ),
      cues: (c) =>
        c.map((cue) =>
          cue.action === 'connect' ? { ...cue, label: 'same day: 1 July 1999' } : cue,
        ),
    });

    expect(errors).toEqual([]);
    expect(anyMatch(warnings, /evidence.json.*"19 January 2010" month first/)).toBe(true);
    expect(anyMatch(warnings, /evidence.json.*"2 May 2001" month first/)).toBe(true);
    expect(anyMatch(warnings, /cues.json.*"1 July 1999" month first/)).toBe(true);
  });

  it('accepts month-first dates', () => {
    const { warnings } = run({
      evidence: (e) => e.map((item) => ({ ...item, caption: 'January 19, 2010: found.' })),
    });

    expect(anyMatch(warnings, /month first/)).toBe(false);
  });
});

describe('episodes in the repo', async () => {
  const dirs = await listEpisodeDirs(EPISODES_DIR);

  it.each(dirs.map((d) => [path.basename(d), d]))('%s is valid', async (_slug, dir) => {
    const issues = await validateEpisodeDir(dir, validators, config);

    expect(issues.filter((i) => i.level === 'error')).toEqual([]);
  });
});
