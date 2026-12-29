/** Tests for the reveal's timing in reveal.ts. */
import { describe, expect, it } from 'vitest';
import { FLIP_FROM_EDGE, FLIP_TO_EDGE, pinSchedule, revealDurationMs } from './reveal.ts';

describe('reveal timing', () => {
  const timing = { pinOutMs: 200, flipMs: 600, pinInMs: 200 };

  it('adds up the three steps', () => {
    expect(revealDurationMs(timing)).toBe(1000);
  });

  it('holds the pin out for exactly as long as the card turns', () => {
    const schedule = pinSchedule(timing);

    expect(schedule.outSec).toBe(0.2);
    expect(schedule.inAtSec - schedule.outSec).toBeCloseTo(0.6);
    expect(schedule.inAtSec + schedule.inSec).toBeCloseTo(revealDurationMs(timing) / 1000);
  });

  it('swaps faces edge-on, where neither side can be seen', () => {
    expect(FLIP_TO_EDGE.rotateY.at(-1)).toBe(90);
    expect(FLIP_FROM_EDGE.rotateY[0]).toBe(-90);
    expect(FLIP_FROM_EDGE.rotateY.at(-1)).toBe(0);
  });
});
