/**
 * Plays an episode: which version plays, its player's clock, and the mock clock behind it.
 * Shared by the episode page and the editor.
 *
 * Time comes from a {@link PlaybackClock}:
 *
 *   - the Spotify or YouTube player's clock, for the version being played. Until the player
 *     has loaded, the board waits at the start with the controls turned off.
 *   - the mock clock, when the episode has nothing playable (like the sample episode), or
 *     when its player fails to load.
 *
 * An episode plays the version on the player last chosen in "Playing on" (Spotify at
 * first), or its main version (the first source) if it isn't on that player. Switching keeps
 * the place and saves the choice for every episode. Either way the clock speaks
 * main-version time (the time cues use), converting through the version's anchors.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import config from '../../../redstring.config.json';
import type { Episode, Source } from '../data/types.generated.ts';
import type { PlaybackClock } from '../player/clock.ts';
import { lengthWarning, type LengthWarning } from '../player/lengthWarning.ts';
import { createMockClock } from '../player/mockClock.ts';
import { withAnchors } from '../player/sourceClock.ts';
import { useClockTime } from '../player/useClockTime.ts';
import { versionIndex } from '../player/versionIndex.ts';
import { useSettings } from './settings.ts';

/** What {@link usePlayback} gives back. */
export interface Playback {
  /** The version playing, or `undefined` if the episode has nothing to play. */
  source: Source | undefined;
  /** The clock to read and drive: the player's once it's ready, the mock clock otherwise. */
  clock: PlaybackClock;
  /** The player's clock, once it's ready. */
  playerClock: PlaybackClock | null;
  /** Why the player couldn't load, if it couldn't. */
  playerError: Error | null;
  /** True while waiting for the player: the controls stay off until it can be driven. */
  loading: boolean;
  /** Where the episode is, in main-version seconds. */
  time: number;
  /** True while it plays. */
  playing: boolean;
  /** The length the clock reports, in seconds. */
  duration: number;
  /** Why cards may turn over at the wrong moments on this version, if they may. */
  warning: LengthWarning;
  /** Plays the episode on another kind of player, keeping the place. */
  playOn: (kind: Source['kind']) => void;
  /** Takes a player's clock (or `null` when it goes), for the version it plays. */
  receiveClock: (version: Source) => (next: PlaybackClock | null) => void;
  /** Records that the player couldn't load. */
  setPlayerError: (error: Error | null) => void;
}

/**
 * Plays an episode's chosen version.
 *
 * @param episode The episode.
 */
export function usePlayback(episode: Episode): Playback {
  const [settings, updateSettings] = useSettings();
  /** Which version plays: the one on the viewer's chosen player, or else the main one. */
  const [sourceIndex, setSourceIndex] = useState(() =>
    versionIndex(episode.sources, settings.playOn),
  );
  /** Drives the board when there's nothing to play, and holds it at 0 while a player loads. */
  const mockClock = useMemo(() => createMockClock({ durationSec: episode.durationSec }), [episode]);
  /** The player's clock, already speaking main-version time (through its version's anchors). */
  const [playerClock, setPlayerClock] = useState<PlaybackClock | null>(null);
  /** Where to send the next player once it's ready: the place the viewer switched versions at. */
  const resumeAt = useRef<number | null>(null);
  const [playerError, setPlayerError] = useState<Error | null>(null);

  const source: Source | undefined = episode.sources[sourceIndex];
  const clock = playerClock ?? mockClock;
  const { time, playing, duration } = useClockTime(clock, config.player.clockSampleHz);
  /**
   * Waiting for the player: the controls stay off until it can be driven. If it fails to
   * load, the mock clock takes over, so the board can still follow along by hand.
   */
  const loading = source !== undefined && !playerClock && !playerError;
  /** Why cards may turn over at the wrong moments on this version, if they may. */
  let warning: LengthWarning = null;

  /**
   * Plays the episode on another kind of player (from the "Playing on" menu), keeping the
   * place: the board holds where it was while the new player loads, and the new player
   * starts there. The choice is saved for every episode.
   */
  const playOn = (kind: Source['kind']) => {
    updateSettings({ playOn: kind });
    const next = versionIndex(episode.sources, kind);

    if (next === sourceIndex) {
      return;
    }

    const place = clock.now().time;

    resumeAt.current = place;
    mockClock.seek(place);
    setPlayerClock(null);
    setPlayerError(null);
    setSourceIndex(next);
  };

  /**
   * Gives a player's clock to the page in main-version time, through the anchors of the
   * version it plays, or `null` when the player goes.
   */
  const receiveClock = (version: Source) => (next: PlaybackClock | null) => {
    if (!next) {
      setPlayerClock(null);

      return;
    }

    setPlayerClock(withAnchors(next, version.anchors));
  };

  /* Once the new player is ready after a switch, send it to where the viewer was. */
  useEffect(() => {
    const place = resumeAt.current;
    const nothingToResume = !playerClock || place === null;

    if (nothingToResume) {
      return;
    }

    playerClock.seek(place);
    resumeAt.current = null;
  }, [playerClock]);

  /* Only once a real player is up: the mock clock always has the expected length. */
  if (source && playerClock) {
    warning = lengthWarning({
      source,
      isMain: sourceIndex === 0,
      mainDurationSec: episode.durationSec,
      reportedDurationSec: duration,
      toleranceSec: config.player.durationToleranceSec,
    });
  }

  return {
    source,
    clock,
    playerClock,
    playerError,
    loading,
    time,
    playing,
    duration,
    warning,
    playOn,
    receiveClock,
    setPlayerError,
  };
}
