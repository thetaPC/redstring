/**
 * A {@link PlaybackClock} that follows an embedded Spotify player.
 *
 * Spotify reports the position only about once a second (`playback_update` events), which
 * is too coarse for cards to turn over on cue. Between reports the clock estimates the
 * position from the last report plus the time since, the same way the mock clock works, so
 * the board can read it smoothly. Each new report corrects the estimate.
 *
 * Listeners can also play, pause and jump with Spotify's own controls inside the embed.
 * The clock notices from the reports and tells its listeners, so the board keeps up:
 *
 *   - paused ↔ playing changed → `pause` / `play`;
 *   - the position is more than `seekDetectSec` from the estimate → `seek`;
 *   - paused at the very end → `ended`.
 */
import type { ClockEvent, ClockListener, ClockSnapshot, PlaybackClock } from './clock.ts';
import type { SpotifyEmbedController, SpotifyPlaybackState } from './spotifyTypes.ts';

/** Options for {@link createSpotifyClock}. */
export interface SpotifyClockOptions {
  /**
   * A report this many seconds away from the estimated position counts as a jump
   * (`player.seekDetectSec` in redstring.config.json).
   */
  seekDetectSec: number;
  /**
   * Returns the current wall-clock time in milliseconds. Defaults to `performance.now`.
   * Tests pass a fake so they can move time forward by hand.
   */
  nowMs?: () => number;
}

/** Spotify's last report, converted to seconds, and when it arrived. */
interface Report {
  /** Position in seconds when the report arrived (or when we last moved it ourselves). */
  position: number;
  /** Wall-clock reading (ms) at that moment. */
  atMs: number;
  /** Whether the player was moving forward: not paused and not buffering. */
  playing: boolean;
}

/** How close to the end (seconds) a paused player counts as having finished the episode. */
const END_MARGIN_SEC = 1;

/**
 * Creates a clock that follows a Spotify embed. The clock takes over the controller: its
 * `destroy` also removes the player.
 *
 * @param controller The embed's controller, from `createController`.
 * @param options How far off a report must be to count as a jump, and (for tests) a fake time source.
 */
export function createSpotifyClock(
  controller: SpotifyEmbedController,
  options: SpotifyClockOptions,
): PlaybackClock {
  const nowMs = options.nowMs ?? (() => performance.now());
  const listeners = new Set<ClockListener>();

  let report: Report = { position: 0, atMs: nowMs(), playing: false };
  /** Episode length in seconds; `NaN` until Spotify reports it. */
  let duration = NaN;
  /** Whether playback has ever started. Spotify's `play()` starts over; later we `resume()`. */
  let started = false;
  /**
   * A position asked for before playback first started. Spotify may ignore a jump made
   * then, so it is made again once the episode is playing.
   */
  let pendingSeek: number | undefined;
  let destroyed = false;

  /** Where playback is right now: the last report, plus the time since if playing. */
  const positionNow = () => {
    const elapsed = report.playing ? (nowMs() - report.atMs) / 1000 : 0;
    const position = report.position + elapsed;

    return Number.isFinite(duration) ? Math.min(position, duration) : position;
  };

  const snapshot = (): ClockSnapshot => ({
    time: positionNow(),
    playing: report.playing,
    duration,
  });

  const emit = (event: ClockEvent) => {
    const current = snapshot();

    for (const listener of listeners) {
      listener(event, current);
    }
  };

  /** Moves the clock to `position` without waiting for Spotify to report it. */
  const moveTo = (position: number, playing = report.playing) => {
    report = { position, atMs: nowMs(), playing };
  };

  /** Keeps a position inside the episode (or above zero, before the length is known). */
  const clamp = (time: number) => {
    const t = Number.isNaN(time) ? 0 : Math.max(time, 0);

    return Number.isFinite(duration) ? Math.min(t, duration) : t;
  };

  controller.addListener('playback_update', ({ data }: { data: SpotifyPlaybackState }) => {
    if (destroyed) {
      return;
    }

    const expected = positionNow();
    const wasPlaying = report.playing;
    const playing = !data.isPaused && !data.isBuffering;
    const position = data.position / 1000;
    /** A jump we asked for that Spotify hasn't reported making yet. */
    const askedFor = pendingSeek;
    /** A jump asked for before playback started, still waiting for it to start. */
    const waitingToStart = askedFor !== undefined && !playing;
    /** Spotify is far from the jump we asked for, so it hasn't made it yet. */
    const awayFromAsked =
      askedFor !== undefined && Math.abs(askedFor - position) > options.seekDetectSec;
    /** The position moved further than playing would explain: the listener jumped. */
    const jumped = Math.abs(position - expected) > options.seekDetectSec;

    if (data.duration > 0) {
      duration = data.duration / 1000;
    }

    moveTo(position, playing);

    if (!data.isPaused) {
      started = true;
    }

    if (waitingToStart) {
      /* Not started yet: keep showing the board where the listener asked to be. */
      moveTo(askedFor, false);

      return;
    }

    if (askedFor !== undefined) {
      pendingSeek = undefined;

      if (awayFromAsked) {
        controller.seek(askedFor);
        moveTo(askedFor);
      }

      emit('seek');

      return;
    }

    if (wasPlaying && !playing) {
      const atEnd = data.isPaused && position >= duration - END_MARGIN_SEC;

      emit(atEnd ? 'ended' : 'pause');
    } else if (!wasPlaying && playing) {
      emit('play');
    } else if (jumped) {
      emit('seek');
    }
  });

  return {
    now: snapshot,
    play() {
      if (started) {
        controller.resume();
      } else {
        controller.play();
      }
    },
    pause() {
      controller.pause();

      /* Stop the estimate now; Spotify confirms with its next report. */
      if (report.playing) {
        moveTo(positionNow(), false);
        emit('pause');
      }
    },
    seek(time) {
      const target = clamp(time);

      controller.seek(target);

      if (!started) {
        pendingSeek = target;
      }

      moveTo(target);
      emit('seek');
    },
    subscribe(listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    destroy() {
      destroyed = true;
      listeners.clear();
      controller.destroy();
    },
  };
}
