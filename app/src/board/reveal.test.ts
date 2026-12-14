/** Tests for the reveal's timing in reveal.ts. */
import { describe, expect, it } from 'vitest';
import { pinKeyframes, revealDurationMs } from './reveal.ts';

describe('reveal timing', () => {
  const timing = { pinOutMs: 200, flipMs: 600, pinInMs: 200 };

  it('adds up the three steps', () => {
    expect(revealDurationMs(timing)).toBe(1000);
  });

  it('holds the pin out for exactly as long as the card turns', () => {
    const frames = pinKeyframes(timing);
    expect(frames.map((f) => f.offset)).toEqual([0, 0.2, 0.8, 1]);
    expect(frames[1]!.transform).toBe(frames[2]!.transform);
    expect(frames[0]!.transform).toBe(frames[3]!.transform);
  });
});
