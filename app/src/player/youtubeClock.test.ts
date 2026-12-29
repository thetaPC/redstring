/**
 * Tests for the YouTube clock, against a fake player: tests set the position and state the
 * player would report and send its state changes, while a fake wall clock and timer move
 * time forward and run the clock's checks by hand, so no network or real player is needed.
 */
import { describe, expect, it, vi } from 'vitest';
import type { ClockEvent } from './clock.ts';
import { createYouTubeClock } from './youtubeClock.ts';
import { YOUTUBE_STATE, type YouTubeEmbedPlayer, type YouTubeStateChange } from './youtubeTypes.ts';

/** Length of the fake video, in seconds. */
const DURATION = 5396;

/**
 * Creates a YouTube clock around a fake player.
 *
 * @returns The clock; the fake player's position, state and length, which tests set as
 * YouTube would; `changeState`, which sends a state change; `advance`, which moves fake
 * time forward by `sec` seconds (and the position too, while playing) and runs the clock's
 * check; the player's mocked methods; and the events the clock has emitted.
 */
function setup() {
  let fakeMs = 0;
  let check = () => {};

  const fake = { position: 0, state: YOUTUBE_STATE.cued as number, duration: DURATION };
  let onStateChange: ((event: YouTubeStateChange) => void) | undefined;
  const player = {
    getCurrentTime: vi.fn(() => fake.position),
    getDuration: vi.fn(() => fake.duration),
    getPlayerState: vi.fn(() => fake.state),
    playVideo: vi.fn(),
    pauseVideo: vi.fn(),
    seekTo: vi.fn(),
    addEventListener: vi.fn((_event: 'onStateChange', listener: typeof onStateChange) => {
      onStateChange = listener;
    }),
    destroy: vi.fn(),
  } satisfies YouTubeEmbedPlayer;
  const stop = vi.fn();
  const clock = createYouTubeClock(player, {
    seekDetectSec: 2,
    checkHz: 4,
    nowMs: () => fakeMs,
    every: (run) => {
      check = run;

      return stop;
    },
  });
  const events: ClockEvent[] = [];

  clock.subscribe((event) => events.push(event));

  /** Sends a state change, as YouTube does. */
  const changeState = (state: number) => {
    fake.state = state;
    onStateChange?.({ data: state });
  };

  /** Moves time forward; the position moves with it while playing. Then runs a check. */
  const advance = (sec: number) => {
    fakeMs += sec * 1000;

    if (fake.state === YOUTUBE_STATE.playing) {
      fake.position += sec;
    }

    check();
  };

  return { clock, player, fake, changeState, advance, events, stop };
}

describe('createYouTubeClock', () => {
  it("reads YouTube's position, state and length directly", () => {
    const { clock, fake, changeState } = setup();

    expect(clock.now()).toEqual({ time: 0, playing: false, duration: DURATION });
    changeState(YOUTUBE_STATE.playing);
    fake.position = 12.34;
    expect(clock.now()).toEqual({ time: 12.34, playing: true, duration: DURATION });
  });

  it('reports the length as unknown until YouTube knows it', () => {
    const { clock, fake } = setup();

    fake.duration = 0;
    expect(clock.now().duration).toBeNaN();
  });

  it('tells listeners when the player plays, pauses or ends, and not while it loads', () => {
    const { changeState, events } = setup();

    changeState(YOUTUBE_STATE.playing);
    changeState(YOUTUBE_STATE.buffering);
    changeState(YOUTUBE_STATE.paused);
    changeState(YOUTUBE_STATE.ended);
    expect(events).toEqual(['play', 'pause', 'ended']);
  });

  it('plays, pauses and jumps the player, keeping jumps inside the video', () => {
    const { clock, player, changeState } = setup();

    clock.play();
    expect(player.playVideo).toHaveBeenCalled();
    changeState(YOUTUBE_STATE.playing);
    clock.pause();
    expect(player.pauseVideo).toHaveBeenCalled();
    clock.seek(9999);
    expect(player.seekTo).toHaveBeenLastCalledWith(DURATION, true);
    clock.seek(-5);
    expect(player.seekTo).toHaveBeenLastCalledWith(0, true);
  });

  it('shows where a jump was asked to go until YouTube gets there, without a second jump', () => {
    const { clock, fake, changeState, advance, events } = setup();

    changeState(YOUTUBE_STATE.playing);
    advance(10);
    clock.seek(1800);
    /* YouTube still reports the old position for a moment. */
    expect(clock.now().time).toBe(1800);
    advance(0.25);
    fake.position = 1800.1;
    advance(0.25);
    expect(clock.now().time).toBeCloseTo(1800.35, 5);
    expect(events).toEqual(['play', 'seek']);
  });

  it('waits to jump until the video starts, showing the place meanwhile', () => {
    const { clock, player, fake, changeState, events } = setup();

    /* Still cued: jumping now would make YouTube start playing by itself. */
    clock.seek(1199.8);
    expect(player.seekTo).not.toHaveBeenCalled();
    expect(clock.now().time).toBe(1199.8);
    expect(clock.now().playing).toBe(false);

    /* The listener presses play: the video goes to the place, once. */
    changeState(YOUTUBE_STATE.playing);
    expect(player.seekTo).toHaveBeenCalledExactlyOnceWith(1199.8, true);
    expect(clock.now().time).toBe(1199.8);
    fake.position = 1199.8;
    changeState(YOUTUBE_STATE.paused);
    changeState(YOUTUBE_STATE.playing);
    expect(player.seekTo).toHaveBeenCalledOnce();
    expect(events).toEqual(['seek', 'play', 'pause', 'play']);
  });

  it("gives up waiting for a jump YouTube never makes, and shows YouTube's position", () => {
    const { clock, fake, changeState, advance } = setup();

    changeState(YOUTUBE_STATE.playing);
    clock.seek(1800);
    advance(3);
    expect(clock.now().time).toBe(fake.position);
  });

  it("notices a jump made with YouTube's own controls", () => {
    const { fake, changeState, advance, events } = setup();

    changeState(YOUTUBE_STATE.playing);
    advance(1);
    fake.position = 2500;
    advance(0.25);
    expect(events).toEqual(['play', 'seek']);
    /* And a jump back. */
    fake.position = 60;
    advance(0.25);
    expect(events).toEqual(['play', 'seek', 'seek']);
  });

  it('does not count a position held back while the video loads as a jump', () => {
    const { fake, changeState, advance, events } = setup();

    changeState(YOUTUBE_STATE.playing);
    advance(1);
    /* Loading: the position stops moving, though time goes on. */
    changeState(YOUTUBE_STATE.buffering);
    for (let check = 0; check < 20; check++) {
      advance(0.25);
    }

    changeState(YOUTUBE_STATE.playing);
    advance(0.25);
    expect(events).toEqual(['play', 'play']);
    expect(fake.position).toBeCloseTo(1.25, 5);
  });

  it('stops checking and removes the player when destroyed', () => {
    const { clock, player, stop, changeState, events } = setup();

    clock.destroy();
    expect(stop).toHaveBeenCalled();
    expect(player.destroy).toHaveBeenCalled();
    changeState(YOUTUBE_STATE.playing);
    expect(events).toEqual([]);
  });
});
