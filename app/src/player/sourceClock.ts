/**
 * Wraps the clock of a non-main version of an episode (say, the YouTube video when cue
 * times were measured on Spotify) so that it speaks main-version time, the time cue times
 * use. The board then never has to know which version is playing.
 *
 * Reading converts the player's time to main time ({@link sourceToMain}); seeking converts
 * main time to the player's time ({@link mainToSource}). See sourceTime.ts for how anchors
 * work.
 */
import type { Anchor } from '../data/types.generated.ts';
import type { ClockSnapshot, PlaybackClock } from './clock.ts';
import { mainToSource, sourceToMain } from './sourceTime.ts';

/**
 * Returns a clock in main-version time for a version's own clock.
 *
 * @param clock The version's player clock, in its own time.
 * @param anchors The version's anchors. Missing or empty means the same timing as the main
 * version, and the clock is returned unchanged.
 */
export function withAnchors(
  clock: PlaybackClock,
  anchors: readonly Anchor[] | undefined,
): PlaybackClock {
  if (!anchors?.length) {
    return clock;
  }

  /** The same snapshot, with its times converted to main time. */
  const toMain = (snapshot: ClockSnapshot): ClockSnapshot => ({
    ...snapshot,
    time: Math.max(0, sourceToMain(snapshot.time, anchors)),
    duration: sourceToMain(snapshot.duration, anchors),
  });

  return {
    now: () => toMain(clock.now()),
    play: () => clock.play(),
    pause: () => clock.pause(),
    seek: (time) => clock.seek(mainToSource(time, anchors)),
    subscribe: (listener) =>
      clock.subscribe((event, snapshot) => listener(event, toMain(snapshot))),
    destroy: () => clock.destroy(),
  };
}
