/**
 * Review mode's state, as pure functions: stepping through the cues a draft left unchecked
 * (`reviewed: false`), accepting, rejecting or moving each one, with undo.
 *
 * Nothing here changes the episode's files. The editor exports the result as a new
 * cues.json, in the same format the repo keeps (see {@link formatCueFile}).
 */
import type { Cue } from '../data/types.generated.ts';

/** One review session: the cues as they stand, and what's been decided. */
export interface ReviewSession {
  /** Every cue, with the changes made so far (accepted cues have `reviewed: true`). */
  cues: Cue[];
  /** IDs of the cues rejected: they're left out of the board and the export. */
  rejected: string[];
  /** IDs of the cues skipped for now: they come up again once the others are done. */
  skipped: string[];
  /** The cue being checked, or `null` when there's nothing left to check. */
  currentId: string | null;
}

/** A review session with its undo history. */
export interface ReviewState {
  /** The session now. */
  session: ReviewSession;
  /** Earlier sessions, oldest first, for undo. */
  history: ReviewSession[];
}

/** Something done in review mode. */
export type ReviewAction =
  | {
      /** Marks the current cue checked and moves to the next. */
      type: 'accept';
    }
  | {
      /** Leaves the current cue out (with the strings and focus that need its card) and moves on. */
      type: 'reject';
    }
  | {
      /** Moves the current cue's time. */
      type: 'nudge';
      /** By how much, in seconds (negative = earlier). */
      bySec: number;
    }
  | {
      /** Leaves the current cue for later and moves on. */
      type: 'skip';
    }
  | {
      /** Makes a cue the current one (from the list). */
      type: 'select';
      /** The cue's ID. */
      id: string;
    }
  | {
      /** Brings a rejected cue back. */
      type: 'restore';
      /** The cue's ID. */
      id: string;
    }
  | {
      /** Goes back one step. */
      type: 'undo';
    };

/** How a cue stands in the review. */
export type CueStatus = 'accepted' | 'rejected' | 'skipped' | 'unchecked';

/** A cue that can't be exported as it is, and why. */
export interface CueProblem {
  /** The cue's ID. */
  id: string;
  /** What's wrong, as a sentence. */
  message: string;
}

/** The order of a cue's keys in cues.json. */
const KEY_ORDER = ['id', 't', 'action', 'evidence', 'from', 'to', 'label', 'reviewed'];

/**
 * Cues sorted by time. Cues at the same time keep their order.
 *
 * @param cues The cues.
 */
function byTime(cues: readonly Cue[]): Cue[] {
  return [...cues].sort((first, second) => first.t - second.t);
}

/**
 * Starts a review: the first unchecked cue is current.
 *
 * @param cues The episode's cues.
 */
export function startReview(cues: readonly Cue[]): ReviewState {
  const session: ReviewSession = { cues: byTime(cues), rejected: [], skipped: [], currentId: null };

  return { session: { ...session, currentId: nextToCheck(session, null) }, history: [] };
}

/**
 * How a cue stands.
 *
 * @param session The session.
 * @param cue The cue.
 */
export function statusOf(session: ReviewSession, cue: Cue): CueStatus {
  if (session.rejected.includes(cue.id)) {
    return 'rejected';
  }

  if (cue.reviewed) {
    return 'accepted';
  }

  if (session.skipped.includes(cue.id)) {
    return 'skipped';
  }

  return 'unchecked';
}

/**
 * The next cue to check after a cue: the next unchecked one in time, then (going round) the
 * first from the start, and once none are left, the skipped ones.
 *
 * @param session The session.
 * @param afterId The cue to start after, or `null` to start at the beginning.
 * @returns The cue's ID, or `null` if every cue is accepted or rejected.
 */
export function nextToCheck(session: ReviewSession, afterId: string | null): string | null {
  const start = session.cues.findIndex((cue) => cue.id === afterId) + 1;
  const inOrder = [...session.cues.slice(start), ...session.cues.slice(0, start)];
  const unchecked = inOrder.find((cue) => statusOf(session, cue) === 'unchecked');
  const skipped = inOrder.find((cue) => statusOf(session, cue) === 'skipped');

  return (unchecked ?? skipped)?.id ?? null;
}

/**
 * The cues that need a rejected pin's card: strings to it and focus on it, if no other cue
 * pins it.
 *
 * @param cues Every cue.
 * @param pin The rejected pin.
 */
export function needingCard(cues: readonly Cue[], pin: Cue): string[] {
  if (pin.action !== 'pin') {
    return [];
  }

  const card = pin.evidence;
  const pinnedElsewhere = cues.some(
    (cue) => cue.id !== pin.id && cue.action === 'pin' && cue.evidence === card,
  );

  if (pinnedElsewhere) {
    return [];
  }

  return cues
    .filter((cue) => {
      const joinsCard = cue.action === 'connect' && (cue.from === card || cue.to === card);
      const focusesCard = cue.action === 'focus' && cue.evidence === card;

      return joinsCard || focusesCard;
    })
    .map((cue) => cue.id);
}

/**
 * The session after one action (undo aside).
 *
 * @param session The session before.
 * @param action What was done.
 */
function apply(session: ReviewSession, action: Exclude<ReviewAction, { type: 'undo' }>) {
  const current = session.cues.find((cue) => cue.id === session.currentId);
  const moveOn = (next: ReviewSession): ReviewSession => ({
    ...next,
    currentId: nextToCheck(next, session.currentId),
  });

  if (action.type === 'select') {
    return { ...session, currentId: action.id };
  }

  if (action.type === 'restore') {
    return { ...session, rejected: session.rejected.filter((id) => id !== action.id) };
  }

  if (!current) {
    return session;
  }

  if (action.type === 'accept') {
    const cues = session.cues.map((cue) =>
      cue.id === current.id ? { ...cue, reviewed: true } : cue,
    );
    const skipped = session.skipped.filter((id) => id !== current.id);

    return moveOn({ ...session, cues, skipped });
  }

  if (action.type === 'reject') {
    const alsoRejected = needingCard(session.cues, current);
    const rejected = [...new Set([...session.rejected, current.id, ...alsoRejected])];

    return moveOn({ ...session, rejected });
  }

  if (action.type === 'skip') {
    return moveOn({ ...session, skipped: [...new Set([...session.skipped, current.id])] });
  }

  const t = Math.max(0, Math.round((current.t + action.bySec) * 10) / 10);
  const cues = byTime(session.cues.map((cue) => (cue.id === current.id ? { ...cue, t } : cue)));

  return { ...session, cues };
}

/**
 * The review after an action.
 *
 * @param state The review before.
 * @param action What was done.
 */
export function reviewReducer(state: ReviewState, action: ReviewAction): ReviewState {
  if (action.type === 'undo') {
    const previous = state.history.at(-1);

    if (!previous) {
      return state;
    }

    return { session: previous, history: state.history.slice(0, -1) };
  }

  const session = apply(state.session, action);

  if (session === state.session) {
    return state;
  }

  return { session, history: [...state.history, state.session] };
}

/**
 * The cues to export and to show on the board: every cue except the rejected ones, sorted
 * by time.
 *
 * @param session The session.
 */
export function keptCues(session: ReviewSession): Cue[] {
  return session.cues.filter((cue) => !session.rejected.includes(cue.id));
}

/**
 * Cues that would break the board as they stand: strings and focus moments before their
 * card is pinned.
 *
 * @param cues The cues kept, sorted by time.
 * @param titles Card titles by evidence ID, for the messages.
 */
export function findProblems(
  cues: readonly Cue[],
  titles: ReadonlyMap<string, string> = new Map(),
): CueProblem[] {
  const pinnedAt = new Map<string, number>();
  const problems: CueProblem[] = [];

  for (const cue of cues) {
    const firstPin = cue.action === 'pin' && !pinnedAt.has(cue.evidence);

    if (firstPin) {
      pinnedAt.set(cue.evidence, cue.t);
    }
  }

  for (const cue of cues) {
    const ends = cueCards(cue);
    const early = ends.filter((card) => {
      const pinTime = pinnedAt.get(card);

      return pinTime === undefined || pinTime > cue.t;
    });

    if (cue.action !== 'pin' && early.length > 0) {
      const names = early.map((card) => titles.get(card) ?? card);

      problems.push({ id: cue.id, message: `Comes before ${names.join(' and ')} is pinned.` });
    }
  }

  return problems;
}

/**
 * The cards a cue is about.
 *
 * @param cue The cue.
 */
export function cueCards(cue: Cue): string[] {
  if (cue.action === 'connect') {
    return [cue.from, cue.to];
  }

  return [cue.evidence];
}

/**
 * Writes cues.json as the repo keeps it: one cue per line, keys in a fixed order, spaced
 * like the repo's other JSON (`{ "id": "c01", "t": 45.0, … }`), times always with a decimal,
 * so a pull request's diff shows only real changes.
 *
 * @param cues The cues, sorted by time.
 */
export function formatCueFile(cues: readonly Cue[]): string {
  const lines = cues.map((cue) => {
    const entries = Object.entries(cue).sort(
      ([first], [second]) => keyRank(first) - keyRank(second),
    );
    const fields = entries.map(
      ([key, value]) => `${JSON.stringify(key)}: ${formatValue(key, value)}`,
    );

    return `  { ${fields.join(', ')} }`;
  });

  return `[\n${lines.join(',\n')}\n]\n`;
}

/** A cue's value as written: `t` always with a decimal (45.0), the rest as JSON. */
function formatValue(key: string, value: unknown): string {
  const wholeTime = key === 't' && typeof value === 'number' && Number.isInteger(value);

  if (wholeTime) {
    return value.toFixed(1);
  }

  return JSON.stringify(value);
}

/** Where a key goes in a cue: its place in {@link KEY_ORDER}, or last if it isn't there. */
function keyRank(key: string): number {
  const rank = KEY_ORDER.indexOf(key);

  return rank === -1 ? KEY_ORDER.length : rank;
}

/**
 * A cue time as the editor shows it, to a tenth of a second: "5:44.8", "1:02:05.0".
 *
 * @param t The time, in seconds.
 */
export function formatCueTime(t: number): string {
  const tenths = Math.round(t * 10);
  const whole = Math.floor(tenths / 10);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const seconds = String(whole % 60).padStart(2, '0');
  const fraction = tenths % 10;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${seconds}.${fraction}`;
  }

  return `${minutes}:${seconds}.${fraction}`;
}

/**
 * What a cue does, in words: "Pin: First letter", "String: bought it, 2014".
 *
 * @param cue The cue.
 * @param titles Card titles by evidence ID.
 */
export function describeCue(cue: Cue, titles: ReadonlyMap<string, string>): string {
  const title = (id: string) => titles.get(id) ?? id;

  if (cue.action === 'pin') {
    return `Pin: ${title(cue.evidence)}`;
  }

  if (cue.action === 'focus') {
    return `Focus: ${title(cue.evidence)}`;
  }

  return `String: ${cue.label ?? `${title(cue.from)} → ${title(cue.to)}`}`;
}
