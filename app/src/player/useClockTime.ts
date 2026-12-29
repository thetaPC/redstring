/**
 * React hook: follows a {@link PlaybackClock} and re-renders with its latest time.
 *
 * While playing it reads the clock on animation frames, but no more than `sampleHz` times
 * a second (`player.clockSampleHz` in redstring.config.json): the board only needs a few
 * updates a second, and fewer re-renders keeps it smooth. Play, pause and seek events
 * update immediately, so scrubbing feels instant.
 */
import { useEffect, useState } from 'react';
import type { ClockSnapshot, PlaybackClock } from './clock.ts';

/**
 * Whether two snapshots show the same time, play state and length.
 *
 * @param before The snapshot shown now.
 * @param after A new reading of the clock.
 */
function sameReading(before: ClockSnapshot, after: ClockSnapshot): boolean {
  return (
    before.time === after.time &&
    before.playing === after.playing &&
    before.duration === after.duration
  );
}

/**
 * Returns the clock's current time and play state, kept up to date.
 *
 * @param clock The clock to follow.
 * @param sampleHz Most updates per second while playing.
 */
export function useClockTime(clock: PlaybackClock, sampleHz: number): ClockSnapshot {
  /* The snapshot remembers its clock, so a new clock never shows the old one's reading. */
  const [state, setState] = useState(() => ({ clock, snapshot: clock.now() }));

  useEffect(() => {
    /** Replaces the snapshot only if something changed, to avoid needless re-renders. */
    const update = (next: ClockSnapshot) =>
      setState((prev) => {
        const unchanged = prev.clock === clock && sameReading(prev.snapshot, next);

        if (unchanged) {
          return prev;
        }

        return { clock, snapshot: next };
      });

    const intervalMs = 1000 / sampleHz;
    let lastSample = -Infinity;

    update(clock.now());
    let frame = requestAnimationFrame(function tick(now) {
      if (now - lastSample >= intervalMs) {
        lastSample = now;
        update(clock.now());
      }

      frame = requestAnimationFrame(tick);
    });
    const unsubscribe = clock.subscribe((_event, next) => update({ ...next }));

    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
    };
  }, [clock, sampleHz]);

  /* Until the effect has caught up with a new clock, read it directly. */
  return state.clock === clock ? state.snapshot : clock.now();
}
