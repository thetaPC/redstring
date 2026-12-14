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
 * Returns the clock's current time and play state, kept up to date.
 * @param clock The clock to follow.
 * @param sampleHz Most updates per second while playing.
 */
export function useClockTime(clock: PlaybackClock, sampleHz: number): ClockSnapshot {
  const [snapshot, setSnapshot] = useState(() => clock.now());

  useEffect(() => {
    /** Replaces the snapshot only if something changed, to avoid needless re-renders. */
    const update = (next: ClockSnapshot) =>
      setSnapshot((prev) =>
        prev.time === next.time && prev.playing === next.playing && prev.duration === next.duration
          ? prev
          : next,
      );

    const intervalMs = 1000 / sampleHz;
    let lastSample = -Infinity;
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

  return snapshot;
}
