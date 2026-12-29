/**
 * A {@link PlaybackClock} with no audio or video behind it: time simply advances while
 * "playing". Used for episodes with no playable media (the sample episode has a fake
 * video ID), and in tests and the editor when no player is loaded.
 *
 * Time is computed from a wall-clock reading, not by counting ticks, so it stays accurate
 * however often (or rarely) the board reads it.
 */
import type { ClockEvent, ClockListener, ClockSnapshot, PlaybackClock } from './clock.ts';

/** Options for {@link createMockClock}. */
export interface MockClockOptions {
  /** Length of the pretend episode, in seconds. Playback stops when it is reached. */
  durationSec: number;
  /** Where to start, in seconds. Defaults to `0`. */
  startAt?: number;
  /**
   * Returns the current wall-clock time in milliseconds. Defaults to `performance.now`.
   * Tests pass a fake so they can move time forward by hand.
   */
  nowMs?: () => number;
}

/**
 * Creates a clock that pretends to play an episode of the given length.
 *
 * @param options The episode length, start position and (for tests) a fake time source.
 */
export function createMockClock(options: MockClockOptions): PlaybackClock {
  const nowMs = options.nowMs ?? (() => performance.now());
  const duration = options.durationSec;
  const listeners = new Set<ClockListener>();

  /** Position in seconds at the moment playback last started, paused or seeked. */
  let anchorTime = clamp(options.startAt ?? 0, duration);
  /** Wall-clock reading (ms) taken at that same moment. */
  let anchorMs = nowMs();
  let playing = false;

  /** Where playback is right now, without side effects. */
  const positionNow = () =>
    playing ? clamp(anchorTime + (nowMs() - anchorMs) / 1000, duration) : anchorTime;

  /** Restarts the elapsed-time measurement from the current position. */
  const reanchor = (time: number) => {
    anchorTime = clamp(time, duration);
    anchorMs = nowMs();
  };

  const snapshot = (): ClockSnapshot => ({ time: anchorTime, playing, duration });

  const emit = (event: ClockEvent) => {
    const current = snapshot();

    for (const listener of listeners) {
      listener(event, current);
    }
  };

  return {
    now() {
      const time = positionNow();
      /* Reaching the end stops playback, the way a real player does. */
      const reachedEnd = playing && time >= duration;

      if (reachedEnd) {
        playing = false;
        reanchor(duration);
        emit('ended');
      }

      return { time: playing ? time : anchorTime, playing, duration };
    },
    play() {
      if (playing) {
        return;
      }

      /* Pressing play at the very end starts over, like most players. */
      reanchor(anchorTime >= duration ? 0 : anchorTime);
      playing = true;
      emit('play');
    },
    pause() {
      if (!playing) {
        return;
      }

      reanchor(positionNow());
      playing = false;
      emit('pause');
    },
    seek(time) {
      reanchor(time);
      emit('seek');
    },
    subscribe(listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    destroy() {
      listeners.clear();
      playing = false;
    },
  };
}

/**
 * Keeps a time inside the episode.
 *
 * @param time Seconds; `NaN` counts as `0`.
 * @param duration The episode length in seconds.
 */
function clamp(time: number, duration: number): number {
  const notANumber = Number.isNaN(time);

  if (notANumber) {
    return 0;
  }

  return Math.min(Math.max(time, 0), duration);
}
