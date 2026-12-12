/**
 * Episode validation rules. Pure functions: no file system access, so they are easy to test.
 * The file-system layer (validate.ts) reads the files and image headers and passes them in.
 */
import type { Cue, Episode, Evidence } from '../../app/src/data/types.generated.ts';
import type { RedstringConfig } from './config.ts';
import { formatAjvErrors, type SchemaValidators } from './schemas.ts';
import type { WebpInfo } from './webp.ts';

/** Which part of an episode folder an {@link Issue} is about. */
export type FileName = 'episode.json' | 'evidence.json' | 'cues.json' | 'img';

/** One problem found in an episode. */
export interface Issue {
  /** `error` fails CI; `warning` is printed but doesn't fail. */
  level: 'error' | 'warning';
  /** The file (or the `img` folder) the problem is in. */
  file: FileName;
  /** What's wrong, usually starting with the JSON path, e.g. `/3 (c04 @ 180s): …`. */
  message: string;
}

/** What the validator needs to know about one image file. */
export interface ImageFileInfo {
  /** File size in bytes. */
  bytes: number;
  /** Format and dimensions from the WebP header, or `null` if the file isn't a readable WebP. */
  webp: WebpInfo | null;
}

/** The raw contents of one episode folder, as read from disk by `validate.ts`. */
export interface EpisodeInput {
  /** Name of the folder under `episodes/`; must equal the episode's `slug`. */
  dirName: string;
  /** Parsed `episode.json`, or `undefined` if it's missing or not valid JSON. */
  episode: unknown;
  /** Parsed `evidence.json`, or `undefined` if it's missing or not valid JSON. */
  evidence: unknown;
  /** Parsed `cues.json`, or `undefined` if it's missing or not valid JSON. */
  cues: unknown;
  /** Image files found in the episode's img/ folder, keyed by `img/<name>`. */
  images: Map<string, ImageFileInfo>;
}

/** Types that are shown as an image. `note` and `person` are typed cards and need no image. */
const IMAGE_TYPES = new Set<Evidence['type']>(['photo', 'document', 'map', 'clipping', 'location']);
/** Placeholder license that machine-drafted evidence stubs use until a person fills it in. */
const TODO = 'TODO';

/**
 * Runs every validation rule on one episode: the schemas first, then the rules that span
 * files (references, pin-before-connect, sorting, image checks…). A file that fails its
 * schema is skipped by the rules that depend on it, so one mistake doesn't cascade.
 * @param input The episode folder's parsed files and image info.
 * @param validators Compiled schemas, from `loadSchemaValidators()`.
 * @param config Limits from `redstring.config.json`.
 * @returns Every error and warning found. An empty array means the episode is valid.
 */
export function checkEpisode(
  input: EpisodeInput,
  validators: SchemaValidators,
  config: RedstringConfig,
): Issue[] {
  const issues: Issue[] = [];
  const error = (file: FileName, message: string) => issues.push({ level: 'error', file, message });
  const warn = (file: FileName, message: string) =>
    issues.push({ level: 'warning', file, message });

  /* 1. Schemas. Cross-file rules only run on files that pass their schema. */
  const parse = <T>(file: FileName, data: unknown, validate: SchemaValidators['episode']) => {
    if (data === undefined) {
      error(file, 'missing or not valid JSON');
      return undefined;
    }
    if (!validate(data)) {
      for (const msg of formatAjvErrors(validate.errors)) error(file, msg);
      return undefined;
    }
    return data as T;
  };
  const episode = parse<Episode>('episode.json', input.episode, validators.episode);
  const evidence = parse<Evidence[]>('evidence.json', input.evidence, validators.evidence);
  const cues = parse<Cue[]>('cues.json', input.cues, validators.cues);

  const drafted = episode?.status === 'drafted';

  /* 2. episode.json */
  if (episode && episode.slug !== input.dirName) {
    error('episode.json', `slug "${episode.slug}" must match the folder name "${input.dirName}"`);
  }

  /* 3. evidence.json */
  const evidenceIds = new Set<string>();
  const referencedImages = new Set<string>();
  if (evidence) {
    for (const [i, item] of evidence.entries()) {
      const at = `/${i} (${item.id})`;
      if (evidenceIds.has(item.id)) error('evidence.json', `${at}: duplicate id "${item.id}"`);
      evidenceIds.add(item.id);

      if (item.license === TODO && !drafted) {
        error('evidence.json', `${at}: license is "TODO"; only allowed while status is "drafted"`);
      }
      if (IMAGE_TYPES.has(item.type) && item.src === undefined) {
        const msg = `${at}: a "${item.type}" needs an image (src)`;
        if (drafted) warn('evidence.json', `${msg}; allowed for now because status is "drafted"`);
        else error('evidence.json', msg);
      }
      if (episode) {
        const { x, y } = item.board;
        const { width, height } = episode.board;
        if (x < 0 || y < 0 || x >= width || y >= height) {
          error(
            'evidence.json',
            `${at}: board position (${x}, ${y}) is outside the ${width}x${height} board`,
          );
        }
      }
      if (item.src !== undefined) {
        referencedImages.add(item.src);
        for (const msg of checkImage(item.src, input.images.get(item.src), config)) {
          error('img', `${item.src} (evidence "${item.id}"): ${msg}`);
        }
      }
    }
    for (const name of input.images.keys()) {
      if (!referencedImages.has(name)) warn('img', `${name} is not used by any evidence item`);
    }
  }

  /* 4. cues.json */
  if (cues) {
    const cueIds = new Set<string>();
    const pinnedAtIndex = new Map<string, number>();
    const connections = new Set<string>();
    let prevT = -Infinity;

    const ref = (at: string, field: string, id: string) => {
      if (evidence && !evidenceIds.has(id)) {
        error('cues.json', `${at}: ${field} "${id}" is not in evidence.json`);
      }
    };

    for (const [i, cue] of cues.entries()) {
      const at = `/${i} (${cue.id} @ ${cue.t}s)`;
      if (cueIds.has(cue.id)) error('cues.json', `${at}: duplicate id "${cue.id}"`);
      cueIds.add(cue.id);

      if (cue.t < prevT)
        error('cues.json', `${at}: cues must be sorted by t (previous cue is at ${prevT}s)`);
      prevT = Math.max(prevT, cue.t);

      if (episode && cue.t > episode.durationSec) {
        error('cues.json', `${at}: t is after the end of the episode (${episode.durationSec}s)`);
      }
      if (
        !cue.reviewed &&
        episode &&
        (episode.status === 'reviewed' || episode.status === 'polished')
      ) {
        error('cues.json', `${at}: unreviewed cue, but episode status is "${episode.status}"`);
      }

      switch (cue.action) {
        case 'pin':
          ref(at, 'evidence', cue.evidence);
          if (pinnedAtIndex.has(cue.evidence)) {
            warn('cues.json', `${at}: "${cue.evidence}" is already pinned`);
          } else {
            pinnedAtIndex.set(cue.evidence, i);
          }
          break;
        case 'highlight':
        case 'focus':
          ref(at, 'evidence', cue.evidence);
          if (!pinnedAtIndex.has(cue.evidence)) {
            warn('cues.json', `${at}: ${cue.action} on "${cue.evidence}" before it is pinned`);
          }
          break;
        case 'connect': {
          ref(at, 'from', cue.from);
          ref(at, 'to', cue.to);
          if (cue.from === cue.to) error('cues.json', `${at}: connects "${cue.from}" to itself`);
          for (const end of [cue.from, cue.to]) {
            if (!pinnedAtIndex.has(end)) {
              error('cues.json', `${at}: "${end}" must be pinned at or before this connect cue`);
            }
          }
          const pair = [cue.from, cue.to].sort().join('\u0000');
          if (connections.has(pair)) {
            warn('cues.json', `${at}: "${cue.from}" and "${cue.to}" are already connected`);
          }
          connections.add(pair);
          if (cue.label && cue.label.length > config.cues.connectLabelMaxLength) {
            error(
              'cues.json',
              `${at}: label is ${cue.label.length} characters; the limit is ${config.cues.connectLabelMaxLength}`,
            );
          }
          break;
        }
      }
    }
  }

  return issues;
}

/**
 * Checks one image file against the limits in the config.
 * @param src The evidence item's `src`, e.g. `img/tent.webp`.
 * @param file The file's info, or `undefined` if the file doesn't exist.
 * @param config Limits from `redstring.config.json`.
 * @returns One message per problem. Empty means the image is fine.
 */
export function checkImage(
  src: string,
  file: ImageFileInfo | undefined,
  config: RedstringConfig,
): string[] {
  const { allowedExtensions, maxBytes, maxLongEdgePx } = config.images;
  const problems: string[] = [];
  const ext = src.slice(src.lastIndexOf('.')).toLowerCase();
  if (!allowedExtensions.includes(ext)) {
    problems.push(`must be one of ${allowedExtensions.join(', ')}`);
  }
  if (!file) {
    problems.push('file not found');
    return problems;
  }
  if (file.bytes > maxBytes) {
    problems.push(`${Math.ceil(file.bytes / 1024)} KB is over the ${maxBytes / 1024} KB limit`);
  }
  if (ext === '.webp') {
    if (!file.webp) {
      problems.push('is not a valid WebP file');
    } else {
      const longEdge = Math.max(file.webp.width, file.webp.height);
      if (longEdge > maxLongEdgePx) {
        problems.push(
          `${file.webp.width}x${file.webp.height} is larger than ${maxLongEdgePx}px on the long edge`,
        );
      }
    }
  }
  return problems;
}
