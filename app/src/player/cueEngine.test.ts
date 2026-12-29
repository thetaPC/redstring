/**
 * Tests for the cue engine. The engine is the heart of the player, so these cover every
 * kind of cue, seeking in both directions, string ordering, hidden
 * unreviewed cues, free-explore mode (`t = Infinity`), and the diff used for animations.
 * The last block replays the real sample episode.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Cue } from '../data/types.generated.ts';
import {
  boardStateAt,
  createTimeline,
  diffBoardStates,
  firedCount,
  type BoardState,
} from './cueEngine.ts';

/**
 * A small episode: two items pinned, connected and focused.
 *
 *   t=10  pin A          t=20  pin B
 *   t=30  connect A–B    t=40  focus B
 */
const cues: Cue[] = [
  { id: 'c1', t: 10, action: 'pin', evidence: 'a', reviewed: true },
  { id: 'c3', t: 20, action: 'pin', evidence: 'b', reviewed: true },
  { id: 'c5', t: 30, action: 'connect', from: 'a', to: 'b', label: 'same', reviewed: true },
  { id: 'c6', t: 40, action: 'focus', evidence: 'b', reviewed: true },
];

/** The timeline for {@link cues}. */
const timeline = createTimeline(cues);

/** Shorthand: the board state at `t` for {@link timeline}. */
const at = (t: number) => boardStateAt(timeline, t);

describe('firedCount', () => {
  const times = [1, 2, 2, 5];

  it.each([
    [0, 0],
    [1, 1],
    [1.5, 1],
    [2, 3],
    [4.9, 3],
    [5, 4],
    [Infinity, 4],
    [-Infinity, 0],
  ])('at t=%s, %s cues have fired', (t, expected) => {
    expect(firedCount(times, t)).toBe(expected);
  });

  it('handles an empty timeline', () => {
    expect(firedCount([], 100)).toBe(0);
  });
});

describe('boardStateAt', () => {
  it('shows an empty board before the first cue', () => {
    expect(at(0)).toEqual({
      t: 0,
      pinned: [],
      connections: [],
      lastFocus: null,
    });
  });

  it('fires a cue exactly at its time', () => {
    expect(at(9.999).pinned).toEqual([]);
    expect(at(10).pinned).toEqual(['a']);
  });

  it('lists pinned items in pin order', () => {
    expect(at(20).pinned).toEqual(['a', 'b']);
  });

  it('draws a string once both ends are pinned', () => {
    expect(at(29).connections).toEqual([]);
    expect(at(30).connections).toEqual([
      { cueId: 'c5', from: 'a', to: 'b', label: 'same', reviewed: true },
    ]);
  });

  it('remembers the last focus', () => {
    expect(at(39).lastFocus).toBeNull();
    expect(at(40).lastFocus?.id).toBe('c6');
  });

  describe('seeking', () => {
    it('gives the same answer however you got there', () => {
      const forward = [0, 10, 20, 30, 40].map(at);
      const backward = [40, 30, 20, 10, 0].map(at).reverse();

      expect(backward).toEqual(forward);
    });

    it('removes items and strings when seeking backwards', () => {
      expect(at(45).pinned).toEqual(['a', 'b']);
      expect(at(15).pinned).toEqual(['a']);
      expect(at(15).connections).toEqual([]);
      expect(at(15).lastFocus).toBeNull();
    });
  });

  describe('free-explore mode (t = Infinity)', () => {
    it('applies every cue', () => {
      const state = at(Infinity);

      expect(state.pinned).toEqual(['a', 'b']);
      expect(state.connections).toHaveLength(1);
      expect(state.lastFocus?.id).toBe('c6');
    });
  });

  it('treats negative and NaN times as an empty board', () => {
    expect(at(-5).pinned).toEqual([]);
    expect(at(Number.NaN).pinned).toEqual([]);
  });

  describe('ordering', () => {
    it('sorts unsorted cues by time', () => {
      const shuffled = createTimeline([cues[2]!, cues[0]!, cues[1]!]);

      expect(shuffled.times).toEqual([10, 20, 30]);
      expect(boardStateAt(shuffled, 30).connections).toHaveLength(1);
    });

    it('applies cues with the same time in file order', () => {
      const sameTime = createTimeline([
        { id: 'p1', t: 5, action: 'pin', evidence: 'a', reviewed: true },
        { id: 'p2', t: 5, action: 'pin', evidence: 'b', reviewed: true },
        { id: 'k1', t: 5, action: 'connect', from: 'a', to: 'b', reviewed: true },
      ]);
      const state = boardStateAt(sameTime, 5);

      expect(state.pinned).toEqual(['a', 'b']);
      expect(state.connections).toHaveLength(1);
    });

    it('skips a string whose ends are not pinned yet', () => {
      const early = createTimeline([
        { id: 'k1', t: 1, action: 'connect', from: 'a', to: 'b', reviewed: true },
        { id: 'p1', t: 2, action: 'pin', evidence: 'a', reviewed: true },
        { id: 'p2', t: 3, action: 'pin', evidence: 'b', reviewed: true },
      ]);

      expect(boardStateAt(early, 10).connections).toEqual([]);
    });

    it('ignores focus on items that are not pinned', () => {
      const unpinned = createTimeline([
        { id: 'f1', t: 1, action: 'focus', evidence: 'a', reviewed: true },
      ]);

      expect(boardStateAt(unpinned, 2).lastFocus).toBeNull();
    });
  });

  describe('unreviewed cues', () => {
    const drafted: Cue[] = [
      { id: 'p1', t: 1, action: 'pin', evidence: 'a', reviewed: true },
      { id: 'p2', t: 2, action: 'pin', evidence: 'b', reviewed: false },
      { id: 'k1', t: 3, action: 'connect', from: 'a', to: 'b', reviewed: true },
    ];

    it('are included by default and keep their reviewed flag', () => {
      const state = boardStateAt(createTimeline(drafted), 10);

      expect(state.pinned).toEqual(['a', 'b']);
      expect(state.connections[0]?.reviewed).toBe(true);
    });

    it('can be hidden, which also hides strings to hidden items', () => {
      const state = boardStateAt(createTimeline(drafted, { includeUnreviewed: false }), 10);

      expect(state.pinned).toEqual(['a']);
      expect(state.connections).toEqual([]);
    });
  });
});

describe('diffBoardStates', () => {
  it('reports nothing on first render, so opening mid-episode does not animate everything', () => {
    expect(diffBoardStates(null, at(45))).toEqual({
      pinned: [],
      unpinned: [],
      connected: [],
      disconnected: [],
      focusChanged: false,
    });
  });

  it('reports newly pinned items when playing forward', () => {
    const changes = diffBoardStates(at(19), at(25));

    expect(changes.pinned).toEqual(['b']);
    expect(changes.unpinned).toEqual([]);
  });

  it('reports new strings and focus changes', () => {
    const changes = diffBoardStates(at(29), at(40));

    expect(changes.connected.map((c) => c.cueId)).toEqual(['c5']);
    expect(changes.focusChanged).toBe(true);
  });

  it('reports removals when seeking backwards', () => {
    const changes = diffBoardStates(at(45), at(15));

    expect(changes.unpinned).toEqual(['b']);
    expect(changes.disconnected.map((c) => c.cueId)).toEqual(['c5']);
    expect(changes.focusChanged).toBe(true);
  });

  it('reports nothing when nothing changed', () => {
    const changes = diffBoardStates(at(31), at(32));

    expect(changes).toEqual({
      pinned: [],
      unpinned: [],
      connected: [],
      disconnected: [],
      focusChanged: false,
    });
  });
});

describe('the sample episode', () => {
  /** The real cues.json from episodes/sample-case. */
  const sampleCues = JSON.parse(
    readFileSync(new URL('../../../episodes/sample-case/cues.json', import.meta.url), 'utf8'),
  ) as Cue[];
  const sample = createTimeline(sampleCues);

  it('ends with every item pinned and every string drawn', () => {
    const end: BoardState = boardStateAt(sample, Infinity);
    const pins = sampleCues.filter((c) => c.action === 'pin').length;
    const strings = sampleCues.filter((c) => c.action === 'connect').length;

    expect(end.pinned).toHaveLength(pins);
    expect(end.connections).toHaveLength(strings);
  });

  it('matches playing through second by second, at every second', () => {
    for (let t = 0; t <= 1800; t++) {
      const fresh = boardStateAt(sample, t);
      const pinsSoFar = sampleCues.filter((c) => c.action === 'pin' && c.t <= t).length;

      expect(fresh.pinned).toHaveLength(pinsSoFar);
    }
  });
});
