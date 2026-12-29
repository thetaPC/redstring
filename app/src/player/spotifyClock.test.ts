/**
 * Tests for the Spotify clock, against a fake embed controller: tests send the
 * `playback_update` reports Spotify would send, and a fake wall clock moves time forward
 * by hand, so no network or real player is needed.
 */
import { describe, expect, it, vi } from 'vitest';
import type { ClockEvent } from './clock.ts';
import type { SpotifyEmbedController, SpotifyPlaybackState } from './spotifyTypes.ts';
import { createSpotifyClock } from './spotifyClock.ts';

/** Length of the fake episode, in seconds. */
const DURATION = 3000;

/**
 * Creates a Spotify clock around a fake controller.
 *
 * @returns The clock; `report`, which sends a playback update as Spotify would; `advance`,
 * which moves fake time forward by `sec` seconds; the controller's mocked methods; and the
 * events the clock has emitted.
 */
function setup() {
  let fakeMs = 0;
  let onUpdate: ((event: { data: SpotifyPlaybackState }) => void) | undefined;
  const controller = {
    addListener: vi.fn((event: string, listener: typeof onUpdate) => {
      if (event === 'playback_update') {
        onUpdate = listener;
      }
    }),
    play: vi.fn(),
    resume: vi.fn(),
    pause: vi.fn(),
    seek: vi.fn(),
    destroy: vi.fn(),
  } satisfies SpotifyEmbedController;
  const clock = createSpotifyClock(controller, { seekDetectSec: 2, nowMs: () => fakeMs });
  const events: ClockEvent[] = [];

  clock.subscribe((event) => events.push(event));

  /** Sends a report: position in seconds, playing or paused. */
  const report = (positionSec: number, state: 'playing' | 'paused' | 'buffering') =>
    onUpdate?.({
      data: {
        position: positionSec * 1000,
        duration: DURATION * 1000,
        isPaused: state === 'paused',
        isBuffering: state === 'buffering',
      },
    });
  const advance = (sec: number) => {
    fakeMs += sec * 1000;
  };

  return { clock, controller, report, advance, events };
}

describe('createSpotifyClock', () => {
  it('starts paused at 0, with the length unknown until Spotify reports it', () => {
    const { clock, report } = setup();

    expect(clock.now()).toEqual({ time: 0, playing: false, duration: NaN });
    report(0, 'paused');
    expect(clock.now().duration).toBe(DURATION);
  });

  it('estimates the position between reports, and corrects it on each report', () => {
    const { clock, report, advance } = setup();

    report(100, 'playing');
    advance(0.5);
    expect(clock.now().time).toBeCloseTo(100.5);
    report(100.9, 'playing');
    advance(0.25);
    expect(clock.now().time).toBeCloseTo(101.15);
  });

  it('holds still while paused or buffering', () => {
    const { clock, report, advance } = setup();

    report(50, 'buffering');
    advance(3);
    expect(clock.now()).toMatchObject({ time: 50, playing: false });
  });

  it('never estimates past the end', () => {
    const { clock, report, advance } = setup();

    report(DURATION - 1, 'playing');
    advance(10);
    expect(clock.now().time).toBe(DURATION);
  });

  it("follows play, pause and jumps made with Spotify's own controls", () => {
    const { report, advance, events } = setup();

    report(0, 'paused');
    report(0, 'playing');
    advance(1);
    report(1, 'playing');
    advance(1);
    report(600, 'playing');
    report(600, 'paused');
    expect(events).toEqual(['play', 'seek', 'pause']);
  });

  it('reports the end of the episode', () => {
    const { report, events } = setup();

    report(DURATION - 0.5, 'playing');
    report(DURATION, 'paused');
    expect(events).toEqual(['play', 'ended']);
  });

  it('plays from the start the first time, then resumes', () => {
    const { clock, controller, report } = setup();

    clock.play();
    expect(controller.play).toHaveBeenCalledOnce();
    report(0, 'playing');
    report(5, 'paused');
    clock.play();
    expect(controller.resume).toHaveBeenCalledOnce();
    expect(controller.play).toHaveBeenCalledOnce();
  });

  it('pauses the estimate at once, without waiting for Spotify', () => {
    const { clock, controller, report, advance, events } = setup();

    report(10, 'playing');
    advance(0.5);
    clock.pause();
    advance(2);
    expect(controller.pause).toHaveBeenCalledOnce();
    expect(clock.now()).toMatchObject({ time: 10.5, playing: false });
    expect(events).toEqual(['play', 'pause']);
  });

  it('seeks the player and moves the board at once, clamped to the episode', () => {
    const { clock, controller, report, events } = setup();

    report(10, 'playing');
    clock.seek(500);
    expect(controller.seek).toHaveBeenCalledWith(500);
    expect(clock.now().time).toBe(500);
    clock.seek(DURATION + 100);
    expect(controller.seek).toHaveBeenLastCalledWith(DURATION);
    expect(events).toEqual(['play', 'seek', 'seek']);
  });

  it('remembers a jump made before playback starts, and makes it again once playing', () => {
    const { clock, controller, report } = setup();

    report(0, 'paused');
    clock.seek(900);
    /* Spotify still says 0 while paused: the board stays where the listener asked. */
    report(0, 'paused');
    expect(clock.now().time).toBe(900);
    clock.play();
    report(0, 'playing');
    expect(controller.seek).toHaveBeenLastCalledWith(900);
    expect(clock.now().time).toBe(900);
  });

  it("doesn't jump again if Spotify already honoured the early jump", () => {
    const { clock, controller, report } = setup();

    clock.seek(900);
    clock.play();
    report(900.2, 'playing');
    expect(controller.seek).toHaveBeenCalledOnce();
  });

  it('removes the player and ignores late reports once destroyed', () => {
    const { clock, controller, report, events } = setup();

    clock.destroy();
    report(10, 'playing');
    expect(controller.destroy).toHaveBeenCalledOnce();
    expect(events).toEqual([]);
  });
});
