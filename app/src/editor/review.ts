/**
 * The editor's state, as pure functions, with undo. Review mode steps through the cues a
 * draft left unchecked (`reviewed: false`), accepting, rejecting or moving each one. Tag mode
 * adds cues while the episode plays (a pin, or a string between two cards), moves a pin to
 * the moment it's said, adds new cards and moves cards around the board. Both work on the
 * same session.
 *
 * Nothing here changes the episode's files. The editor exports the result as a new
 * cues.json, in the same format the repo keeps (see {@link formatCueFile}).
 */
import type { BoardPlacement, Cue, Evidence } from '../data/types.generated.ts';

/** One review session: the cues as they stand, and what's been decided. */
export interface ReviewSession {
  /** Every cue, with the changes made so far (accepted cues have `reviewed: true`). */
  cues: Cue[];
  /** IDs of the cues rejected: they're left out of the board and the export. */
  rejected: string[];
  /** IDs of the cues skipped for now: they come up again once the others are done. */
  skipped: string[];
  /** IDs of the cues added in tag mode (they're `reviewed: true`: a person made them). */
  added: string[];
  /** Every evidence item, with the cards added and moved so far, in file order. */
  evidence: Evidence[];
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

/** A cue to add, before it has an ID. Added cues are always `reviewed: true`. */
export type NewCue = Cue extends infer Each
  ? Each extends Cue
    ? Omit<Each, 'id' | 'reviewed'>
    : never
  : never;

/** Something done in the editor. */
export type ReviewAction =
  | {
      /** Marks the current cue checked and moves to the next. */
      type: 'accept';
    }
  | {
      /** Leaves the current cue out (with the strings and focus that need its card) and moves on. */
      type: 'reject';
      /** Keeps the rejected cue current instead of moving on (tag mode's "Remove cue"). */
      stay?: boolean;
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
      /** Adds a cue (tag mode) and makes it the current one. */
      type: 'add';
      /** The cue, its time rounded to a tenth of a second. */
      cue: NewCue;
    }
  | {
      /** Moves a cue to a new time and marks it checked (tag mode: pinning a card now). */
      type: 'retime';
      /** The cue's ID. */
      id: string;
      /** The new time, in seconds. */
      t: number;
    }
  | {
      /** Adds a new card (at the end of evidence.json) and pins it, as one step. */
      type: 'addCard';
      /** The card. */
      item: Evidence;
      /** When it's pinned, in seconds. */
      t: number;
    }
  | {
      /** Moves or tilts a card on the board. */
      type: 'moveCard';
      /** The card's evidence ID. */
      id: string;
      /** Where it sits now. */
      board: BoardPlacement;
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
 * A time rounded to a tenth of a second, never below 0, as cues.json keeps it.
 *
 * @param t The time, in seconds.
 */
export function cueTime(t: number): number {
  return Math.max(0, Math.round(t * 10) / 10);
}

/**
 * An ID for a new cue: one more than the highest `c<number>` there is, with as many digits
 * as the others (at least 2), so `c51` is followed by `c52`.
 *
 * @param cues Every cue there is, rejected ones too.
 */
export function nextCueId(cues: readonly Cue[]): string {
  let highest = 0;
  let digits = 2;

  for (const cue of cues) {
    const match = /^c(\d+)$/.exec(cue.id);
    const number = match ? Number(match[1]) : 0;

    if (match) {
      digits = Math.max(digits, match[1]?.length ?? 0);
    }

    highest = Math.max(highest, number);
  }

  return `c${String(highest + 1).padStart(digits, '0')}`;
}

/**
 * Starts a review: the first unchecked cue is current.
 *
 * @param cues The episode's cues.
 * @param evidence The episode's evidence items.
 */
export function startReview(cues: readonly Cue[], evidence: readonly Evidence[]): ReviewState {
  const session: ReviewSession = {
    cues: byTime(cues),
    rejected: [],
    skipped: [],
    added: [],
    evidence: [...evidence],
    currentId: null,
  };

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

  if (action.type === 'add') {
    const id = nextCueId(session.cues);
    const cue = { ...action.cue, id, t: cueTime(action.cue.t), reviewed: true } as Cue;

    return {
      ...session,
      cues: byTime([...session.cues, cue]),
      added: [...session.added, id],
      currentId: id,
    };
  }

  if (action.type === 'addCard') {
    const withCard = { ...session, evidence: [...session.evidence, action.item] };

    return apply(withCard, {
      type: 'add',
      cue: { t: action.t, action: 'pin', evidence: action.item.id },
    });
  }

  if (action.type === 'moveCard') {
    const evidence = session.evidence.map((item) =>
      item.id === action.id ? { ...item, board: action.board } : item,
    );

    return { ...session, evidence };
  }

  if (action.type === 'retime') {
    const t = cueTime(action.t);
    const cues = byTime(
      session.cues.map((cue) => (cue.id === action.id ? { ...cue, t, reviewed: true } : cue)),
    );

    return { ...session, cues, currentId: action.id };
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
    const next = { ...session, rejected };

    if (action.stay) {
      return next;
    }

    return moveOn(next);
  }

  if (action.type === 'skip') {
    return moveOn({ ...session, skipped: [...new Set([...session.skipped, current.id])] });
  }

  const t = cueTime(current.t + action.bySec);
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

/** What {@link findProblems} needs besides the cues. */
export interface ProblemContext {
  /** Card titles by evidence ID, for the messages. */
  titles: ReadonlyMap<string, string>;
  /** The longest a string's label may be (`cues.connectLabelMaxLength`). */
  labelMaxLength: number;
}

/**
 * Cues `npm run validate` would complain about, as they stand: strings and focus moments
 * before their card is pinned, a card pinned twice, strings joining a card to itself or two
 * cards already joined, and labels too long. The validator has the last word;
 * these are the ones the editor can cause.
 *
 * @param cues The cues kept, sorted by time.
 * @param context Titles and limits.
 */
export function findProblems(cues: readonly Cue[], context: ProblemContext): CueProblem[] {
  const { titles, labelMaxLength } = context;
  const nameOf = (card: string) => titles.get(card) ?? card;
  const pinnedAt = new Map<string, number>();
  const joined = new Set<string>();
  const problems: CueProblem[] = [];

  for (const cue of cues) {
    const firstPin = cue.action === 'pin' && !pinnedAt.has(cue.evidence);

    if (firstPin) {
      pinnedAt.set(cue.evidence, cue.t);
    }
  }

  for (const cue of cues) {
    const messages: string[] = [];
    const early = cueCards(cue).filter((card) => {
      const pinTime = pinnedAt.get(card);

      return pinTime === undefined || pinTime > cue.t;
    });

    if (cue.action !== 'pin' && early.length > 0) {
      messages.push(`Comes before ${early.map(nameOf).join(' and ')} is pinned.`);
    }

    if (cue.action === 'pin') {
      const firstPinTime = pinnedAt.get(cue.evidence);
      const pinnedBefore = firstPinTime !== undefined && firstPinTime < cue.t;

      if (pinnedBefore) {
        messages.push(
          `${nameOf(cue.evidence)} is already pinned at ${formatCueTime(firstPinTime)}.`,
        );
      }
    }

    if (cue.action === 'connect') {
      /* Sorted so A→B and B→A count as the same string; \u0000 can't appear in an ID. */
      const pair = [cue.from, cue.to].sort().join('\u0000');
      const labelLength = cue.label?.length ?? 0;

      if (cue.from === cue.to) {
        messages.push('Joins a card to itself.');
      }

      if (joined.has(pair)) {
        messages.push('These two cards are already joined.');
      }

      if (labelLength > labelMaxLength) {
        messages.push(`The label is over ${labelMaxLength} characters.`);
      }

      joined.add(pair);
    }

    if (messages.length > 0) {
      problems.push({ id: cue.id, message: messages.join(' ') });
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
