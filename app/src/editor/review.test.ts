/**
 * Tests for review mode's state (review.ts).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Cue } from '../data/types.generated.ts';
import {
  describeCue,
  findProblems,
  formatCueFile,
  formatCueTime,
  keptCues,
  reviewReducer,
  startReview,
  statusOf,
  type ReviewAction,
  type ReviewState,
} from './review.ts';

/** The episodes folder. */
const EPISODES_DIR = new URL('../../../episodes/', import.meta.url);

/** Every episode's cues.json, as the repo keeps it, by episode. */
const CUE_FILES = readdirSync(EPISODES_DIR).map((slug) => [
  slug,
  readFileSync(new URL(`${slug}/cues.json`, EPISODES_DIR), 'utf8'),
]);

/** A drafted board: two cards, a string between them and a focus, none checked yet. */
const DRAFT: Cue[] = [
  { id: 'c02', t: 20, action: 'pin', evidence: 'house', reviewed: false },
  { id: 'c01', t: 10, action: 'pin', evidence: 'letter', reviewed: true },
  {
    id: 'c03',
    t: 25,
    action: 'connect',
    from: 'letter',
    to: 'house',
    label: 'sent to',
    reviewed: false,
  },
  { id: 'c04', t: 40, action: 'focus', evidence: 'house', reviewed: false },
];

/** Card titles for the draft. */
const TITLES = new Map([
  ['letter', 'First letter'],
  ['house', '657 Boulevard'],
]);

/** Runs actions one after another. */
function run(state: ReviewState, ...actions: ReviewAction[]): ReviewState {
  return actions.reduce(reviewReducer, state);
}

describe('startReview', () => {
  it('sorts the cues and starts at the first unchecked one', () => {
    const { session } = startReview(DRAFT);

    expect(session.cues.map((cue) => cue.id)).toEqual(['c01', 'c02', 'c03', 'c04']);
    expect(session.currentId).toBe('c02');
  });
});

describe('reviewReducer', () => {
  it('accepts a cue and moves to the next unchecked one', () => {
    const { session } = run(startReview(DRAFT), { type: 'accept' });

    expect(session.cues.find((cue) => cue.id === 'c02')?.reviewed).toBe(true);
    expect(session.currentId).toBe('c03');
  });

  it('rejecting a pin also rejects the strings and focus that need its card', () => {
    const { session } = run(startReview(DRAFT), { type: 'reject' });

    expect(session.rejected).toEqual(['c02', 'c03', 'c04']);
    expect(keptCues(session).map((cue) => cue.id)).toEqual(['c01']);
    expect(session.currentId).toBeNull();
  });

  it('keeps the strings when another cue pins the same card', () => {
    const cues: Cue[] = [
      ...DRAFT,
      { id: 'c05', t: 30, action: 'pin', evidence: 'house', reviewed: false },
    ];
    const { session } = run(startReview(cues), { type: 'reject' });

    expect(session.rejected).toEqual(['c02']);
  });

  it('moves a cue by a tenth-rounded step, never below 0, keeping time order', () => {
    const later = run(startReview(DRAFT), { type: 'nudge', bySec: 5.55 });
    const earlier = run(startReview(DRAFT), { type: 'nudge', bySec: -100 });

    expect(later.session.cues.map((cue) => [cue.id, cue.t])).toEqual([
      ['c01', 10],
      ['c03', 25],
      ['c02', 25.6],
      ['c04', 40],
    ]);
    expect(later.session.currentId).toBe('c02');
    expect(earlier.session.cues[0]).toMatchObject({ id: 'c02', t: 0 });
  });

  it('brings skipped cues back once the others are checked', () => {
    const { session } = run(
      startReview(DRAFT),
      { type: 'skip' },
      { type: 'accept' },
      { type: 'accept' },
    );

    expect(statusOf(session, session.cues[1]!)).toBe('skipped');
    expect(session.currentId).toBe('c02');
  });

  it('checks a selected cue, and restores a rejected one', () => {
    const rejected = run(startReview(DRAFT), { type: 'select', id: 'c04' }, { type: 'reject' });
    const restored = run(rejected, { type: 'restore', id: 'c04' });

    expect(rejected.session.rejected).toEqual(['c04']);
    expect(restored.session.rejected).toEqual([]);
  });

  it('undoes one step at a time', () => {
    const start = startReview(DRAFT);
    const twice = run(start, { type: 'accept' }, { type: 'reject' });
    const once = run(twice, { type: 'undo' });

    expect(once.session).toEqual(run(start, { type: 'accept' }).session);
    expect(run(once, { type: 'undo' }).session).toEqual(start.session);
    expect(run(start, { type: 'undo' })).toBe(start);
  });

  it('does nothing when no cue is left to check', () => {
    const done = run(startReview(DRAFT), { type: 'reject' });

    expect(run(done, { type: 'accept' })).toBe(done);
  });
});

describe('findProblems', () => {
  it('finds strings and focus before their card is pinned', () => {
    const cues = keptCues(run(startReview(DRAFT), { type: 'nudge', bySec: 30 }).session);

    expect(findProblems(cues, TITLES)).toEqual([
      { id: 'c03', message: 'Comes before 657 Boulevard is pinned.' },
      { id: 'c04', message: 'Comes before 657 Boulevard is pinned.' },
    ]);
  });
});

describe('formatCueFile', () => {
  it.each(CUE_FILES)('writes the cues.json of %s exactly as the repo keeps it', (_path, text) => {
    expect(formatCueFile(JSON.parse(text) as Cue[])).toBe(text);
  });

  it('puts keys in a fixed order', () => {
    const cue = {
      reviewed: false,
      label: 'x',
      to: 'b',
      from: 'a',
      action: 'connect',
      t: 2.5,
      id: 'c1',
    } as Cue;

    expect(formatCueFile([cue])).toBe(
      '[\n  { "id": "c1", "t": 2.5, "action": "connect", "from": "a", "to": "b", "label": "x", "reviewed": false }\n]\n',
    );
  });
});

describe('formatCueTime and describeCue', () => {
  it('writes times to a tenth', () => {
    expect(formatCueTime(344.84)).toBe('5:44.8');
    expect(formatCueTime(3725)).toBe('1:02:05.0');
    expect(formatCueTime(59.96)).toBe('1:00.0');
  });

  it('says what a cue does', () => {
    expect(DRAFT.map((cue) => describeCue(cue, TITLES))).toEqual([
      'Pin: 657 Boulevard',
      'Pin: First letter',
      'String: sent to',
      'Focus: 657 Boulevard',
    ]);
  });
});
