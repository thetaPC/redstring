/**
 * Tests for the main-time wrapper around a version's clock: reading converts to main
 * time, seeking converts back, and versions without anchors pass straight through.
 */
import { describe, expect, it } from 'vitest';
import type { ClockSnapshot } from './clock.ts';
import { createMockClock } from './mockClock.ts';
import { withAnchors } from './sourceClock.ts';

/** This version has a 40 s intro the main version doesn't. */
const anchors = [
  { main: 0, source: 40 },
  { main: 1000, source: 1040 },
];

describe('withAnchors', () => {
  it('returns the clock unchanged when the version has the same timing', () => {
    const clock = createMockClock({ durationSec: 100 });

    expect(withAnchors(clock, undefined)).toBe(clock);
    expect(withAnchors(clock, [])).toBe(clock);
  });

  it('reads and seeks in main time', () => {
    const inner = createMockClock({ durationSec: 1040, nowMs: () => 0 });
    const clock = withAnchors(inner, anchors);

    clock.seek(100);
    expect(inner.now().time).toBe(140);
    expect(clock.now()).toEqual({ time: 100, playing: false, duration: 1000 });
  });

  it('reads the intro as the start of the episode, never before it', () => {
    const inner = createMockClock({ durationSec: 1040, startAt: 10, nowMs: () => 0 });

    expect(withAnchors(inner, anchors).now().time).toBe(0);
  });

  it('converts the snapshots it sends to listeners', () => {
    const inner = createMockClock({ durationSec: 1040, nowMs: () => 0 });
    const clock = withAnchors(inner, anchors);
    const seen: ClockSnapshot[] = [];

    clock.subscribe((_event, snapshot) => seen.push(snapshot));
    inner.seek(540);
    expect(seen).toEqual([{ time: 500, playing: false, duration: 1000 }]);
  });
});
