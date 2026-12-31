/**
 * Episode validation rules. Pure functions: no file system access, so they are easy to test.
 * The file-system layer (validate.ts) reads the files and image headers and passes them in.
 *
 * Adding a rule:
 * 1. Add the check in the matching numbered section of {@link checkEpisode}.
 * 2. Use `error(...)` if it must fail CI, or `warn(...)` if it's only worth pointing out.
 * 3. Start the message with `at` (the JSON path and ID) so contributors can find the line.
 * 4. Put any limit in redstring.config.json, not in this file.
 * 5. Add a test to rules.test.ts that breaks the rule.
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
export const IMAGE_TYPES = new Set<Evidence['type']>([
  'photo',
  'document',
  'map',
  'clipping',
  'location',
]);
/** Placeholder license that machine-drafted evidence stubs use until a person fills it in. */
const TODO = 'TODO';

/**
 * A date written day first, like "19 January 2010". Text we write uses "January 19, 2010"
 * instead, the same style the app uses for the dates it shows.
 */
const DAY_FIRST_DATE =
  /\b\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\b/;

/**
 * Finds a day-first date in a piece of text we wrote.
 *
 * @param text A title, caption or label.
 * @returns The date found, or `undefined`.
 */
export function dayFirstDate(text: string | undefined): string | undefined {
  return text ? DAY_FIRST_DATE.exec(text)?.[0] : undefined;
}

/**
 * Runs every validation rule on one episode: the schemas first, then the rules that span
 * files (references, pin-before-connect, sorting, image checks…). A file that fails its
 * schema is skipped by the rules that depend on it, so one mistake doesn't cascade.
 *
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
  /** Everything found so far, in the order it was found. */
  const issues: Issue[] = [];
  /** Records a problem that fails CI. */
  const error = (file: FileName, message: string) => issues.push({ level: 'error', file, message });
  /** Records a problem that is printed but doesn't fail CI. */
  const warn = (file: FileName, message: string) =>
    issues.push({ level: 'warning', file, message });

  /* 1. Schemas. Cross-file rules only run on files that pass their schema. */
  /**
   * Checks one file against its schema and reports every schema error.
   *
   * @returns The data, typed, if it passed; otherwise `undefined`, which tells the later
   * sections to skip rules that need this file.
   */
  const parse = <T>(file: FileName, data: unknown, validate: SchemaValidators['episode']) => {
    if (data === undefined) {
      error(file, 'missing or not valid JSON');

      return undefined;
    }

    const valid = validate(data);

    if (!valid) {
      for (const msg of formatAjvErrors(validate.errors)) {
        error(file, msg);
      }

      return undefined;
    }

    return data as T;
  };

  const episode = parse<Episode>('episode.json', input.episode, validators.episode);
  const evidence = parse<Evidence[]>('evidence.json', input.evidence, validators.evidence);
  const cues = parse<Cue[]>('cues.json', input.cues, validators.cues);

  /**
   * Drafted episodes are machine-made and not reviewed yet, so a few rules relax for them:
   * `license: "TODO"` is allowed, and a missing image is a warning instead of an error.
   */
  const drafted = episode?.status === 'drafted';
  /** Whether the episode's slug differs from its folder's name. */
  const slugMismatch = episode !== undefined && episode.slug !== input.dirName;

  /* 2. episode.json */
  if (slugMismatch) {
    error('episode.json', `slug "${episode.slug}" must match the folder name "${input.dirName}"`);
  }

  if (episode) {
    for (const issue of checkSources(episode, config)) {
      issues.push({ ...issue, file: 'episode.json' });
    }
  }

  /* 3. evidence.json, including each item's image. */
  /** IDs seen so far, to catch duplicates. Section 4 uses it to check cue references. */
  const evidenceIds = new Set<string>();
  /** Every `src` used, so leftover files in img/ can be flagged. */
  const referencedImages = new Set<string>();

  if (evidence) {
    for (const [i, item] of evidence.entries()) {
      /* Where the problem is, e.g. "/2 (logbook-page)": index in the array, then the ID. */
      const at = `/${i} (${item.id})`;
      const duplicate = evidenceIds.has(item.id);
      const todoLicense = item.license === TODO && !drafted;
      const missingImage = IMAGE_TYPES.has(item.type) && item.src === undefined;

      if (duplicate) {
        error('evidence.json', `${at}: duplicate id "${item.id}"`);
      }

      evidenceIds.add(item.id);

      for (const text of [item.title, item.caption]) {
        const date = dayFirstDate(text);

        if (date) {
          warn('evidence.json', `${at}: write "${date}" month first, like "January 19, 2010"`);
        }
      }

      if (todoLicense) {
        error('evidence.json', `${at}: license is "TODO"; only allowed while status is "drafted"`);
      }

      if (missingImage) {
        const msg = `${at}: a "${item.type}" needs an image (src)`;

        if (drafted) {
          warn('evidence.json', `${msg}; allowed for now because status is "drafted"`);
        } else {
          error('evidence.json', msg);
        }
      }

      /* Cards must sit on the board. Needs the board size, so only when episode.json is valid. */
      if (episode) {
        const { x, y } = item.board;
        const { width, height } = episode.board;
        const offBoard = x < 0 || y < 0 || x >= width || y >= height;

        if (offBoard) {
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
      const used = referencedImages.has(name);

      if (!used) {
        warn('img', `${name} is not used by any evidence item`);
      }
    }
  }

  /*
   * 4. cues.json. Walks the cues in order, tracking what is pinned so far, the same way the
   * player builds the board. That is how "connect only pinned items" is checked.
   */
  if (cues) {
    /** Cue IDs seen so far, to catch duplicates. */
    const cueIds = new Set<string>();
    /** Evidence ID → index of the cue that pinned it. Present means "pinned by now". */
    const pinnedAtIndex = new Map<string, number>();
    /** Strings drawn so far, as an order-independent key for the pair of IDs. */
    const connections = new Set<string>();
    /** The latest `t` seen so far, to check the cues are sorted. */
    let prevT = -Infinity;

    /**
     * Reports a cue field that names evidence missing from evidence.json. Skipped when
     * evidence.json failed its schema, since its IDs can't be trusted then.
     *
     * @param at Where the cue is, for the message.
     * @param field The cue field being checked: `evidence`, `from` or `to`.
     * @param id The evidence ID it names.
     */
    const ref = (at: string, field: string, id: string) => {
      const unknown = evidence !== undefined && !evidenceIds.has(id);

      if (unknown) {
        error('cues.json', `${at}: ${field} "${id}" is not in evidence.json`);
      }
    };

    for (const [i, cue] of cues.entries()) {
      /* Where the problem is, e.g. "/4 (c05 @ 300s)": index, cue ID and time. */
      const at = `/${i} (${cue.id} @ ${cue.t}s)`;
      const duplicate = cueIds.has(cue.id);
      const afterEnd = episode !== undefined && cue.t > episode.durationSec;
      /* A "reviewed" or "polished" episode promises every cue was checked by a person. */
      const unreviewedInReviewed =
        !cue.reviewed &&
        episode !== undefined &&
        (episode.status === 'reviewed' || episode.status === 'polished');

      if (duplicate) {
        error('cues.json', `${at}: duplicate id "${cue.id}"`);
      }

      cueIds.add(cue.id);

      if (cue.t < prevT) {
        error('cues.json', `${at}: cues must be sorted by t (previous cue is at ${prevT}s)`);
      }

      prevT = Math.max(prevT, cue.t);

      if (afterEnd) {
        error('cues.json', `${at}: t is after the end of the episode (${episode.durationSec}s)`);
      }

      if (unreviewedInReviewed) {
        error('cues.json', `${at}: unreviewed cue, but episode status is "${episode.status}"`);
      }

      switch (cue.action) {
        case 'pin': {
          const alreadyPinned = pinnedAtIndex.has(cue.evidence);

          ref(at, 'evidence', cue.evidence);

          if (alreadyPinned) {
            warn('cues.json', `${at}: "${cue.evidence}" is already pinned`);
          } else {
            pinnedAtIndex.set(cue.evidence, i);
          }

          break;
        }

        /* Panning to an item that isn't on the board yet is probably a typo. */
        case 'focus': {
          const pinned = pinnedAtIndex.has(cue.evidence);

          ref(at, 'evidence', cue.evidence);

          if (!pinned) {
            warn('cues.json', `${at}: ${cue.action} on "${cue.evidence}" before it is pinned`);
          }

          break;
        }

        case 'connect': {
          /* Sorted so A→B and B→A count as the same string; \u0000 can't appear in an ID. */
          const pair = [cue.from, cue.to].sort().join('\u0000');
          const alreadyConnected = connections.has(pair);
          const labelDate = dayFirstDate(cue.label);
          const labelLength = cue.label?.length ?? 0;
          const labelTooLong = labelLength > config.cues.connectLabelMaxLength;

          ref(at, 'from', cue.from);
          ref(at, 'to', cue.to);

          if (cue.from === cue.to) {
            error('cues.json', `${at}: connects "${cue.from}" to itself`);
          }

          /*
           * Both ends must already be on the board. A pin earlier in the list counts even at
           * the same `t`, because the player applies cues in list order.
           */
          for (const end of [cue.from, cue.to]) {
            const pinned = pinnedAtIndex.has(end);

            if (!pinned) {
              error('cues.json', `${at}: "${end}" must be pinned at or before this connect cue`);
            }
          }

          if (alreadyConnected) {
            warn('cues.json', `${at}: "${cue.from}" and "${cue.to}" are already connected`);
          }

          connections.add(pair);

          if (labelDate) {
            warn('cues.json', `${at}: write "${labelDate}" month first, like "January 19, 2010"`);
          }

          if (labelTooLong) {
            error(
              'cues.json',
              `${at}: label is ${labelLength} characters; the limit is ${config.cues.connectLabelMaxLength}`,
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
 * Checks an episode's `sources`: the official players it can be played with.
 *
 * - Each platform appears at most once.
 * - The first source is the main version: cue times are measured on it, so it has no
 *   anchors and its length must match the episode's `durationSec`.
 * - Every other source maps its timing to the main version with anchors. Anchors must be
 *   in order and inside both versions. A source without anchors is assumed to have exactly
 *   the same timing as the main version, which is worth a warning.
 *
 * @param episode A schema-valid episode.json.
 * @param config Limits from `redstring.config.json` (the duration tolerance).
 * @returns Problems found, each starting with its JSON path, e.g. `/sources/1 (youtube)`.
 */
export function checkSources(episode: Episode, config: RedstringConfig): Omit<Issue, 'file'>[] {
  const problems: Omit<Issue, 'file'>[] = [];
  const tolerance = config.player.durationToleranceSec;
  /** Platforms seen so far, to catch the same platform listed twice. */
  const kinds = new Set<string>();

  for (const [i, source] of episode.sources.entries()) {
    const at = `/sources/${i} (${source.kind})`;
    const error = (message: string) =>
      problems.push({ level: 'error', message: `${at}: ${message}` });
    const warn = (message: string) =>
      problems.push({ level: 'warning', message: `${at}: ${message}` });
    const listedTwice = kinds.has(source.kind);
    const lengthDiffers = Math.abs(source.durationSec - episode.durationSec) > tolerance;
    let previous: { main: number; source: number } | undefined;

    if (listedTwice) {
      error(`${source.kind} is listed more than once`);
    }

    kinds.add(source.kind);

    if (i === 0) {
      /* The main version defines the timeline, so there is nothing to map it to. */
      if (source.anchors) {
        error('the main version (the first source) cannot have anchors');
      }

      if (lengthDiffers) {
        error(
          `durationSec ${source.durationSec} must match the episode's durationSec ` +
            `${episode.durationSec} (the first source is the main version)`,
        );
      }

      continue;
    }

    if (!source.anchors) {
      warn('has no anchors, so it is assumed to have exactly the same timing as the main version');
      continue;
    }

    for (const [j, anchor] of source.anchors.entries()) {
      const where = `anchors/${j}`;
      /* Both columns must increase, or converting times between versions is ambiguous. */
      const outOfOrder =
        previous !== undefined &&
        (anchor.main <= previous.main || anchor.source <= previous.source);

      if (anchor.main > episode.durationSec) {
        error(`${where}: main ${anchor.main} is after the end of the main version`);
      }

      if (anchor.source > source.durationSec) {
        error(`${where}: source ${anchor.source} is after the end of this version`);
      }

      if (outOfOrder) {
        error(
          `${where}: anchors must be in order, each later than the one before in both versions`,
        );
      }

      previous = anchor;
    }
  }

  return problems;
}

/**
 * Checks one image file against the limits in the config.
 *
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
  /** Everything wrong with this image. */
  const problems: string[] = [];
  /** The extension including the dot, lowercased, e.g. `.webp`. */
  const ext = src.slice(src.lastIndexOf('.')).toLowerCase();
  const allowedType = allowedExtensions.includes(ext);

  if (!allowedType) {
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
