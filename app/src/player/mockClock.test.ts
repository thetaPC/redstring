/**
 * Tests for the mock clock. A fake wall clock (`advance`) moves time forward by hand, so
 * the tests are exact and instant.
 */
import { describe, expect, it } from 'vitest';
import type { ClockEvent } from './clock.ts';
import { createMockClock } from './mockClock.ts';

/**
 * Creates a mock clock driven by a fake wall clock.
 *
 * @param durationSec Length of the pretend episode.
 * @returns The clock, a function that moves fake time forward by `sec` seconds, and the
 * list of events the clock has emitted.
 */
function setup(durationSec = 100) {
  let fakeMs = 0;
  const clock = createMockClock({ durationSec, nowMs: () => fakeMs });
  const events: ClockEvent[] = [];

  clock.subscribe((event) => events.push(event));
  const advance = (sec: number) => {
    fakeMs += sec * 1000;
  };

  return { clock, advance, events };
}

describe('createMockClock', () => {
  it('starts paused at 0', () => {
    const { clock } = setup();

    expect(clock.now()).toEqual({ time: 0, playing: false, duration: 100 });
  });

  it('can start somewhere else', () => {
    const clock = createMockClock({ durationSec: 100, startAt: 42, nowMs: () => 0 });

    expect(clock.now().time).toBe(42);
  });

  it('advances only while playing', () => {
    const { clock, advance } = setup();

    advance(5);
    expect(clock.now().time).toBe(0);
    clock.play();
    advance(2.5);
    expect(clock.now()).toEqual({ time: 2.5, playing: true, duration: 100 });
    clock.pause();
    advance(10);
    expect(clock.now().time).toBe(2.5);
  });

  it('seeks while paused and while playing', () => {
    const { clock, advance } = setup();

    clock.seek(50);
    expect(clock.now().time).toBe(50);
    clock.play();
    advance(1);
    clock.seek(10);
    advance(1);
    expect(clock.now().time).toBe(11);
  });

  it('clamps seeks to the episode', () => {
    const { clock } = setup();

    clock.seek(-5);
    expect(clock.now().time).toBe(0);
    clock.seek(500);
    expect(clock.now().time).toBe(100);
    clock.seek(Number.NaN);
    expect(clock.now().time).toBe(0);
  });

  it('stops at the end and reports it once', () => {
    const { clock, advance, events } = setup(10);

    clock.play();
    advance(15);
    expect(clock.now()).toEqual({ time: 10, playing: false, duration: 10 });
    clock.now();
    expect(events).toEqual(['play', 'ended']);
  });

  it('starts over when play is pressed at the end', () => {
    const { clock, advance } = setup(10);

    clock.seek(10);
    clock.play();
    advance(1);
    expect(clock.now().time).toBe(1);
  });

  it('notifies listeners of play, pause and seek, but not repeated play or pause', () => {
    const { clock, events } = setup();

    clock.play();
    clock.play();
    clock.seek(5);
    clock.pause();
    clock.pause();
    expect(events).toEqual(['play', 'seek', 'pause']);
  });

  it('stops notifying after unsubscribe and destroy', () => {
    const { clock } = setup();
    const seen: ClockEvent[] = [];
    const unsubscribe = clock.subscribe((event) => seen.push(event));

    clock.play();
    unsubscribe();
    clock.pause();
    expect(seen).toEqual(['play']);

    const other: ClockEvent[] = [];

    clock.subscribe((event) => other.push(event));
    clock.destroy();
    clock.play();
    expect(other).toEqual([]);
  });
});
