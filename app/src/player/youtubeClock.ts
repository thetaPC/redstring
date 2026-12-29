/**
 * A {@link PlaybackClock} that follows an embedded YouTube player.
 *
 * Simpler than the Spotify clock: YouTube's player reports a fine-grained position on every
 * read (tested with The Watcher House: a new value every 20 ms, exactly in step with real
 * time), so the clock reads it directly instead of estimating between reports.
 *
 * Listeners can also play, pause and jump with YouTube's own controls inside the embed.
 * The clock tells its listeners, so the board keeps up:
 *
 *   - the player's state changes to playing, paused or ended → `play`, `pause`, `ended`;
 *   - the position moves more than `seekDetectSec` away from where it should be → `seek`.
 *     YouTube has no event for a jump, so the clock checks a few times a second.
 *
 * Right after a jump, YouTube may still say "playing" while it loads the new part; the
 * position simply holds until it plays on. The board follows the position, so it waits too.
 *
 * A jump asked for before the video has started (say, after switching from Spotify) only
 * moves the board: YouTube would start playing on a jump then, even if the listener was
 * paused. The video goes to that place when it starts.
 */
import type { ClockEvent, ClockListener, ClockSnapshot, PlaybackClock } from './clock.ts';
import { YOUTUBE_STATE, type YouTubeEmbedPlayer } from './youtubeTypes.ts';

/** Options for {@link createYouTubeClock}. */
export interface YouTubeClockOptions {
  /**
   * The position moving this many seconds away from where it should be counts as a jump
   * (`player.seekDetectSec` in redstring.config.json).
   */
  seekDetectSec: number;
  /**
   * How often to check for jumps made with YouTube's own controls, per second
   * (`player.clockSampleHz` in redstring.config.json).
   */
  checkHz: number;
  /**
   * Returns the current wall-clock time in milliseconds. Defaults to `performance.now`.
   * Tests pass a fake so they can move time forward by hand.
   */
  nowMs?: () => number;
  /**
   * Calls `check` every `intervalMs` and returns a function that stops it. Defaults to
   * `setInterval`; tests pass a fake so they can run checks by hand.
   */
  every?: (check: () => void, intervalMs: number) => () => void;
}

/**
 * How long a jump we asked for counts as on its way, in milliseconds. YouTube's reported
 * position can lag a moment behind a `seekTo`; until it catches up (or this much time has
 * passed) the clock reports the target, so the board doesn't flash back to the old spot.
 */
const SEEK_SETTLE_MS = 2000;

/** Where the position was at the last check, and whether it was moving then. */
interface LastCheck {
  /** Position in seconds. */
  position: number;
  /** Wall-clock reading (ms) at that moment. */
  atMs: number;
  /** Whether the player was playing. */
  playing: boolean;
}

/**
 * Creates a clock that follows a YouTube embed. The clock takes over the player: its
 * `destroy` also removes it.
 *
 * @param player The embedded player, once it's ready.
 * @param options How far off the position must be to count as a jump, how often to check,
 *   and (for tests) a fake time source and timer.
 */
export function createYouTubeClock(
  player: YouTubeEmbedPlayer,
  options: YouTubeClockOptions,
): PlaybackClock {
  const nowMs = options.nowMs ?? (() => performance.now());
  const every =
    options.every ??
    ((check, intervalMs) => {
      const id = setInterval(check, intervalMs);

      return () => clearInterval(id);
    });
  const listeners = new Set<ClockListener>();
  let destroyed = false;

  /** Length in seconds, or `NaN` until YouTube knows it. */
  const duration = () => {
    const length = player.getDuration();

    return length > 0 ? length : NaN;
  };

  /** A jump we asked for that YouTube hasn't reported yet, and until when to wait for it. */
  let pendingSeek: { time: number; untilMs: number } | null = null;

  /** Where to start once the video first plays, if we were asked to jump before that. */
  let startAt: number | null = null;

  /** The position: YouTube's, or a jump we asked for while YouTube catches up. */
  const position = () => {
    if (startAt !== null) {
      return startAt;
    }

    const reported = Math.max(0, player.getCurrentTime() || 0);

    if (pendingSeek) {
      const arrived = Math.abs(reported - pendingSeek.time) <= options.seekDetectSec;
      const gaveUp = nowMs() > pendingSeek.untilMs;

      if (arrived || gaveUp) {
        pendingSeek = null;
      } else {
        return pendingSeek.time;
      }
    }

    return reported;
  };

  const snapshot = (): ClockSnapshot => ({
    time: position(),
    playing: player.getPlayerState() === YOUTUBE_STATE.playing,
    duration: duration(),
  });

  const emit = (event: ClockEvent) => {
    const current = snapshot();

    for (const listener of listeners) {
      listener(event, current);
    }
  };

  let last: LastCheck = { position: snapshot().time, atMs: nowMs(), playing: snapshot().playing };
  /** Remembers where playback is now, as the starting point for the next check. */
  const remember = () => {
    const current = snapshot();

    last = { position: current.time, atMs: nowMs(), playing: current.playing };
  };

  /** Sends YouTube to a place, showing that place until YouTube reports it. */
  const jumpTo = (target: number) => {
    player.seekTo(target, true);
    pendingSeek = { time: target, untilMs: nowMs() + SEEK_SETTLE_MS };
  };

  player.addEventListener('onStateChange', ({ data }) => {
    /** A place asked for before the video started. */
    const askedFor = startAt;
    /** The video has started, with a place to go to. */
    const startedWithPlace = data === YOUTUBE_STATE.playing && askedFor !== null;

    if (destroyed) {
      return;
    }

    if (startedWithPlace) {
      /* The video has started: now it can go to the place asked for before. */
      startAt = null;
      jumpTo(askedFor);
    }

    remember();

    if (data === YOUTUBE_STATE.playing) {
      emit('play');
    } else if (data === YOUTUBE_STATE.paused) {
      emit('pause');
    } else if (data === YOUTUBE_STATE.ended) {
      emit('ended');
    }
  });

  const stopChecking = every(() => {
    if (destroyed) {
      return;
    }

    const expected = last.position + (last.playing ? (nowMs() - last.atMs) / 1000 : 0);
    const now = position();
    /*
     * Only a jump forward past where it should be, or any jump back, counts: a position
     * that's behind because the video is loading isn't a jump.
     */
    const jumped =
      now > expected + options.seekDetectSec || now < last.position - options.seekDetectSec;

    remember();

    if (jumped) {
      emit('seek');
    }
  }, 1000 / options.checkHz);

  /** Whether the video hasn't played yet (it's still waiting at the start). */
  const notStarted = () => {
    const state = player.getPlayerState();

    return state === YOUTUBE_STATE.unstarted || state === YOUTUBE_STATE.cued;
  };

  /** Keeps a position inside the video (or above zero, before the length is known). */
  const clamp = (time: number) => {
    const t = Number.isNaN(time) ? 0 : Math.max(time, 0);
    const length = duration();

    return Number.isFinite(length) ? Math.min(t, length) : t;
  };

  return {
    now: snapshot,
    play: () => player.playVideo(),
    pause: () => player.pauseVideo(),
    seek(time) {
      const target = clamp(time);
      const waiting = notStarted();

      if (waiting) {
        startAt = target;
      } else {
        jumpTo(target);
      }

      remember();
      emit('seek');
    },
    subscribe(listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    destroy() {
      destroyed = true;
      stopChecking();
      listeners.clear();
      player.destroy();
    },
  };
}
