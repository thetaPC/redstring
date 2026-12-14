/**
 * The cue engine: works out what the board looks like at any moment of an episode.
 *
 * **The board is a pure function of time.** Given the episode's cues and a time `t`, the
 * engine returns which items are pinned, which strings are drawn, what is highlighted and
 * where the camera last focused. It keeps no history: seeking, scrubbing and skipping
 * back are always correct because each answer is computed from scratch.
 *
 * Usage:
 *
 *   const timeline = createTimeline(cues, { defaultHighlightDurationSec: 6 });
 *   const state = boardStateAt(timeline, player.currentTime);
 *   const changes = diffBoardStates(previousState, state); // what to animate
 *
 * - `t = Infinity` is free-explore mode: every cue applied, nothing highlighted.
 * - Times are in seconds. A cue fires when `t >= cue.t`.
 * - Cues with the same `t` apply in the order they appear in cues.json.
 *
 * This module is framework-free on purpose (no React, no DOM), so it can be unit-tested in
 * isolation and reused by the player, the editor and any future tools.
 */
import type { ConnectCue, Cue, FocusCue, HighlightCue } from '../data/types.generated.ts';

/** Options for {@link createTimeline}. */
export interface TimelineOptions {
  /**
   * How long a highlight lasts when its cue has no `duration`, in seconds.
   * Comes from `cues.defaultHighlightDurationSec` in redstring.config.json.
   */
  defaultHighlightDurationSec: number;
  /**
   * Whether to apply machine-drafted cues (`reviewed: false`). Defaults to `true`. The
   * player's "hide unverified" setting passes `false`.
   */
  includeUnreviewed?: boolean;
}

/** An episode's cues, sorted and ready for fast lookups. Create one with {@link createTimeline}. */
export interface Timeline {
  /** The cues the engine uses, sorted by `t`. Ties keep their order from cues.json. */
  readonly cues: readonly Cue[];
  /** The `t` of each cue in {@link Timeline.cues}, for the binary search. */
  readonly times: readonly number[];
  /** Highlight length used when a highlight cue has no `duration`, in seconds. */
  readonly defaultHighlightDurationSec: number;
}

/** A red string drawn between two pinned items. */
export interface Connection {
  /** ID of the `connect` cue that drew it. Stable, so React can use it as a key. */
  cueId: string;
  /** Evidence ID at one end. */
  from: string;
  /** Evidence ID at the other end. */
  to: string;
  /** Short label shown at the middle of the string, if any. */
  label?: string;
  /** `false` if the cue was machine-drafted and no person has checked it yet. */
  reviewed: boolean;
}

/** An item that is glowing right now because the hosts are showing it. */
export interface ActiveHighlight {
  /** ID of the `highlight` cue. */
  cueId: string;
  /** The evidence ID being highlighted. */
  evidence: string;
  /** When the highlight started, in seconds. */
  start: number;
  /** When it ends, in seconds. The highlight is active while `start <= t < end`. */
  end: number;
  /** `false` if the cue was machine-drafted and no person has checked it yet. */
  reviewed: boolean;
}

/** Everything the board shows at one moment. Returned by {@link boardStateAt}. */
export interface BoardState {
  /** The time this state is for, in seconds (`Infinity` in free-explore mode). */
  t: number;
  /**
   * Pinned evidence IDs in the order they were pinned. The board uses this order for
   * keyboard navigation (Tab moves through items in pin order).
   */
  pinned: readonly string[];
  /** Strings drawn so far, in the order they were drawn. Both ends are always pinned. */
  connections: readonly Connection[];
  /** Highlights active at `t`, oldest first. Only pinned items are highlighted. */
  activeHighlights: readonly ActiveHighlight[];
  /**
   * The most recent `focus` cue at or before `t` whose item is pinned, or `null`. The
   * player pans the camera to it, unless the user moved the camera recently.
   */
  lastFocus: FocusCue | null;
}

/** What changed between two board states: what the board should animate. */
export interface BoardChanges {
  /** Items pinned in `next` but not in `prev`: play the pin drop animation. */
  pinned: string[];
  /** Items pinned in `prev` but not in `next` (the user seeked backwards): remove them. */
  unpinned: string[];
  /** Strings in `next` but not in `prev`: draw them in. */
  connected: Connection[];
  /** Strings in `prev` but not in `next`: remove them. */
  disconnected: Connection[];
  /** Highlights that just started: pulse the card and invite a click. */
  highlightsStarted: ActiveHighlight[];
  /** True when `lastFocus` points at a different cue than before: consider panning. */
  focusChanged: boolean;
}

/**
 * Prepares an episode's cues for {@link boardStateAt}. Call it once per episode (and again
 * if the cues or options change), not on every frame.
 * @param cues The episode's cues.json. Sorted by `t` already if it passed validation, but
 * the engine sorts again to be safe.
 * @param options Highlight length and whether to include unreviewed cues.
 */
export function createTimeline(cues: readonly Cue[], options: TimelineOptions): Timeline {
  const includeUnreviewed = options.includeUnreviewed ?? true;
  /* Array.prototype.sort is stable, so cues with equal `t` keep their cues.json order. */
  const sorted = cues
    .filter((cue) => includeUnreviewed || cue.reviewed)
    .slice()
    .sort((a, b) => a.t - b.t);
  return {
    cues: sorted,
    times: sorted.map((cue) => cue.t),
    defaultHighlightDurationSec: options.defaultHighlightDurationSec,
  };
}

/**
 * Counts the cues that have fired by time `t` (those with `cue.t <= t`), using a binary
 * search. Because the cues are sorted, they are exactly the first `count` cues.
 * @param times Sorted cue times.
 * @param t The time, in seconds.
 */
export function firedCount(times: readonly number[], t: number): number {
  let low = 0;
  let high = times.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (times[mid]! <= t) low = mid + 1;
    else high = mid;
  }
  return low;
}

/**
 * Computes what the board shows at time `t`.
 *
 * Finds how many cues have fired with a binary search, then replays just those cues in
 * order. Nothing is remembered between calls, so any `t`, in any order, gives the right
 * answer.
 * @param timeline The episode's prepared cues, from {@link createTimeline}.
 * @param t Seconds from the start of the episode. `Infinity` applies every cue (free-explore
 * mode). Negative or `NaN` gives an empty board.
 */
export function boardStateAt(timeline: Timeline, t: number): BoardState {
  const count = Number.isNaN(t) ? 0 : firedCount(timeline.times, t);

  /** Evidence IDs pinned so far, in pin order. A Set keeps insertion order. */
  const pinned = new Set<string>();
  const connections: Connection[] = [];
  const activeHighlights: ActiveHighlight[] = [];
  let lastFocus: FocusCue | null = null;

  for (let i = 0; i < count; i++) {
    const cue = timeline.cues[i]!;
    switch (cue.action) {
      case 'pin':
        pinned.add(cue.evidence);
        break;
      case 'connect':
        /* Skip strings to items that aren't on the board, e.g. when unreviewed pins are hidden. */
        if (pinned.has(cue.from) && pinned.has(cue.to)) connections.push(toConnection(cue));
        break;
      case 'highlight': {
        const highlight = toHighlight(cue, timeline.defaultHighlightDurationSec);
        if (pinned.has(cue.evidence) && highlight.start <= t && t < highlight.end) {
          activeHighlights.push(highlight);
        }
        break;
      }
      case 'focus':
        if (pinned.has(cue.evidence)) lastFocus = cue;
        break;
    }
  }

  return { t, pinned: [...pinned], connections, activeHighlights, lastFocus };
}

/**
 * Compares two board states and lists what changed, so the board animates only the
 * transitions (a newly pinned card, a new string) and never items that were already there.
 * @param prev The state the board is showing now, or `null` on first render (then nothing
 * counts as new, so a board opened mid-episode doesn't animate every card at once).
 * @param next The state to show next.
 */
export function diffBoardStates(prev: BoardState | null, next: BoardState): BoardChanges {
  if (!prev) {
    return {
      pinned: [],
      unpinned: [],
      connected: [],
      disconnected: [],
      highlightsStarted: [],
      focusChanged: false,
    };
  }
  const prevPinned = new Set(prev.pinned);
  const nextPinned = new Set(next.pinned);
  const prevStrings = new Set(prev.connections.map((c) => c.cueId));
  const nextStrings = new Set(next.connections.map((c) => c.cueId));
  const prevHighlights = new Set(prev.activeHighlights.map((h) => h.cueId));

  return {
    pinned: next.pinned.filter((id) => !prevPinned.has(id)),
    unpinned: prev.pinned.filter((id) => !nextPinned.has(id)),
    connected: next.connections.filter((c) => !prevStrings.has(c.cueId)),
    disconnected: prev.connections.filter((c) => !nextStrings.has(c.cueId)),
    highlightsStarted: next.activeHighlights.filter((h) => !prevHighlights.has(h.cueId)),
    focusChanged: (prev.lastFocus?.id ?? null) !== (next.lastFocus?.id ?? null),
  };
}

/** Turns a `connect` cue into the {@link Connection} the board draws. */
function toConnection(cue: ConnectCue): Connection {
  return {
    cueId: cue.id,
    from: cue.from,
    to: cue.to,
    ...(cue.label !== undefined && { label: cue.label }),
    reviewed: cue.reviewed,
  };
}

/** Turns a `highlight` cue into an {@link ActiveHighlight} with its end time filled in. */
function toHighlight(cue: HighlightCue, defaultDurationSec: number): ActiveHighlight {
  return {
    cueId: cue.id,
    evidence: cue.evidence,
    start: cue.t,
    end: cue.t + (cue.duration ?? defaultDurationSec),
    reviewed: cue.reviewed,
  };
}
