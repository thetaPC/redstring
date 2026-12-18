/**
 * One episode's page: the board, the episode's official player docked in a corner, and our
 * own timeline to play, pause and scrub.
 *
 * Our timeline is a tool for us, so it's shown only on the dev server, where it also has a
 * tick for every card being pinned and a "copy t" button for tagging. On the published
 * site the official player is the only control, except for an episode with nothing to play
 * (or whose player failed to load), where the timeline is the only way to play at all.
 * "Show whole board" is in Settings.
 *
 * Time comes from a {@link PlaybackClock}:
 *
 *   - the Spotify player's clock, when the episode is on Spotify. Until the player has
 *     loaded, the board waits at the start with the controls turned off.
 *   - the mock clock, when the episode has nothing playable (like the sample episode).
 *
 * The YouTube player isn't built yet, so for now an episode plays through its Spotify
 * version. Either way the clock speaks main-version time (the time cues use), converting
 * through the version's anchors.
 */
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import config from '../../../redstring.config.json';
import { Board } from '../board/Board.tsx';
import { episodes, type EpisodeBundle } from '../data/episodes.ts';
import { formatClock } from '../data/formatClock.ts';
import { formatDate } from '../data/formatDate.ts';
import type { PlaybackClock } from '../player/clock.ts';
import { boardStateAt, createTimeline } from '../player/cueEngine.ts';
import { createMockClock } from '../player/mockClock.ts';
import { withAnchors } from '../player/sourceClock.ts';
import { SpotifyPlayer } from '../player/SpotifyPlayer.tsx';
import { useClockTime } from '../player/useClockTime.ts';
import { useSettings } from './settings.ts';
import { NotFound } from './NotFound.tsx';
import { CueTicks } from './CueTicks.tsx';
import { SettingsMenu } from './SettingsMenu.tsx';
import styles from './routes.module.css';

/** The page for the episode in the address, or "not found". */
export function EpisodePage() {
  const { slug } = useParams();
  const bundle = episodes.find((item) => item.episode.slug === slug);
  if (!bundle) return <NotFound />;
  /* A new key starts every episode fresh: its own clock, player and board. */
  return <EpisodeView key={bundle.episode.slug} bundle={bundle} />;
}

/** Props for {@link EpisodeView}. */
interface EpisodeViewProps {
  /** The episode to show. */
  bundle: EpisodeBundle;
}

/** One episode's board, player and timeline. */
function EpisodeView({ bundle }: EpisodeViewProps) {
  const { episode, evidence, cues, imageUrl } = bundle;
  const [settings] = useSettings();
  /** The version to play: the Spotify one, until there's a YouTube player too. */
  const source = episode.sources.find((item) => item.kind === 'spotify');

  /** Drives the board when there's nothing to play, and holds it at 0 while a player loads. */
  const mockClock = useMemo(() => createMockClock({ durationSec: episode.durationSec }), [episode]);
  const [playerClock, setPlayerClock] = useState<PlaybackClock | null>(null);
  const [playerError, setPlayerError] = useState<Error | null>(null);
  const [playerHidden, setPlayerHidden] = useState(false);
  /** True to show every cue applied (free-explore mode) instead of following the clock. */
  const [explore, setExplore] = useState(false);
  /** True for a moment after the dev server's "copy t" button copied the time. */
  const [copied, setCopied] = useState(false);

  const clock = useMemo(
    () => (playerClock ? withAnchors(playerClock, source?.anchors) : mockClock),
    [playerClock, source, mockClock],
  );
  const { time, playing, duration } = useClockTime(clock, config.player.clockSampleHz);
  /**
   * Waiting for the player: the controls stay off until it can be driven. If it fails to
   * load, the mock clock takes over, so the board can still follow along by hand.
   */
  const loading = source !== undefined && !playerClock && !playerError;

  const timeline = useMemo(() => createTimeline(cues), [cues]);
  const state = useMemo(
    () => boardStateAt(timeline, explore ? Infinity : time),
    [timeline, explore, time],
  );
  /** Every item the episode pins at some point; those still to come lie face down. */
  const allPinned = useMemo(() => boardStateAt(timeline, Infinity).pinned, [timeline]);
  /** When each item is pinned (its first pin cue), for the timeline's ticks and the lightbox. */
  const pinTimes = useMemo(() => {
    const times = new Map<string, number>();
    for (const cue of cues) {
      if (cue.action === 'pin' && !times.has(cue.evidence)) times.set(cue.evidence, cue.t);
    }
    return times;
  }, [cues]);
  const titles = useMemo(() => new Map(evidence.map((item) => [item.id, item.title])), [evidence]);
  /** Our own timeline: on the dev server, or wherever there's no official player to use. */
  const showTimeline = import.meta.env.DEV || !source || playerError !== null;

  /** Turns free-explore mode on or off. Playback pauses, since the board stops following it. */
  const showWholeBoard = (on: boolean) => {
    clock.pause();
    setExplore(on);
  };

  /**
   * Seeks to a time (from the timeline: its scrubber or a tick). Leaves free-explore mode,
   * since that ignores the clock: using the timeline means following the episode again.
   */
  const seek = (t: number) => {
    setExplore(false);
    clock.seek(t);
  };

  /**
   * Jumps the episode to a little before an item is pinned (from the lightbox), so its card
   * can be seen turning over. Leaves free-explore mode, since that ignores the clock.
   */
  const jumpTo = (t: number) => {
    setExplore(false);
    clock.seek(Math.max(0, t - config.player.jumpLeadSec));
  };

  /**
   * How many seconds longer (+) or shorter (−) the player says this version is than the
   * cues expect, if that's beyond the tolerance. Ads inserted per listener would do this.
   */
  const durationOff =
    playerClock &&
    Number.isFinite(duration) &&
    Math.abs(duration - episode.durationSec) > config.player.durationToleranceSec
      ? duration - episode.durationSec
      : 0;

  return (
    /* The board's key caps hide while the viewer has turned keyboard hints off. */
    <div className={styles.page} data-key-hints={settings.showKeyHints ? 'on' : 'off'}>
      <header className={styles.header}>
        <Link className={styles.back} to="/">
          ← Episodes
        </Link>
        <h1 className={styles.title}>{episode.title}</h1>
        <span className={styles.meta}>
          {formatDate(episode.publishedAt, config.display.dateLocale)}
        </span>
        <SettingsMenu showWholeBoard={explore} onShowWholeBoard={showWholeBoard} />
      </header>

      <main className={styles.boardArea}>
        <Board
          episode={episode}
          evidence={evidence}
          imageUrl={imageUrl}
          state={state}
          allPinned={allPinned}
          pinTimes={pinTimes}
          onJump={jumpTo}
        />

        {/* Marked as covering the board, so the board keeps picked labels out from under it. */}
        {source && (
          <aside className={styles.dock} aria-label="Episode player" data-covers-board>
            <div className={styles.dockHeader}>
              <span>Playing on Spotify</span>
              <button
                type="button"
                className={styles.dockToggle}
                aria-expanded={!playerHidden}
                onClick={() => setPlayerHidden((hidden) => !hidden)}
              >
                {playerHidden ? 'Show player' : 'Hide player'}
              </button>
            </div>
            {durationOff !== 0 && (
              <p className={styles.warning} role="status">
                Spotify's version is {Math.abs(Math.round(durationOff))} s{' '}
                {durationOff > 0 ? 'longer' : 'shorter'} than the one this board was timed on, so
                cards may turn over at the wrong moments.
              </p>
            )}
            {playerError ? (
              <p className={styles.warning} role="alert">
                The Spotify player couldn't load. Check your connection or any content blocker, then
                reload. You can still{' '}
                <a href={`https://open.spotify.com/episode/${source.id}`}>listen on Spotify</a> and
                use “Show whole board” in Settings.
              </p>
            ) : (
              /* Hidden, not removed: removing the player would stop the episode. */
              <div className={playerHidden ? styles.dockBodyHidden : undefined}>
                <SpotifyPlayer
                  episodeId={source.id}
                  onClock={setPlayerClock}
                  onError={setPlayerError}
                />
              </div>
            )}
          </aside>
        )}
      </main>

      {showTimeline && (
        <footer className={styles.timeline}>
          <button
            type="button"
            className={styles.playButton}
            onClick={() => {
              /* Playing means following the episode, so it leaves "Show whole board". */
              setExplore(false);
              if (playing) clock.pause();
              else clock.play();
            }}
            disabled={loading}
          >
            {loading ? 'Loading…' : playing ? 'Pause' : 'Play'}
          </button>
          <span className={styles.time} aria-live="off">
            {formatClock(time)} / {formatClock(episode.durationSec)}
          </span>
          <div className={styles.scrubberTrack}>
            <input
              className={styles.scrubber}
              type="range"
              min={0}
              max={episode.durationSec}
              step={1}
              value={Math.round(time)}
              disabled={loading}
              aria-label="Episode position"
              aria-valuetext={formatClock(time)}
              onChange={(event) => seek(Number(event.target.value))}
            />
            {import.meta.env.DEV && (
              <CueTicks
                ticks={[...pinTimes].map(([id, t]) => ({ id, t, title: titles.get(id) ?? id }))}
                durationSec={episode.durationSec}
                disabled={loading}
                onSeek={seek}
              />
            )}
          </div>
          {import.meta.env.DEV && (
            /* A tagging aid on the dev server only: the exact time for a cue's `t`. */
            <button
              type="button"
              className={styles.copyTime}
              title="Copy the current time in seconds, for a cue's t"
              onClick={() => {
                void navigator.clipboard.writeText(time.toFixed(1)).then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1200);
                });
              }}
            >
              t = {time.toFixed(1)}
              {copied ? (
                <span className={styles.copied}>Copied</span>
              ) : (
                /* The usual "copy" icon: two overlapping pages. */
                <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                  <rect
                    x="5"
                    y="5"
                    width="9"
                    height="9"
                    rx="1.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M11 3.5V3a1.5 1.5 0 0 0-1.5-1.5h-6A1.5 1.5 0 0 0 2 3v6a1.5 1.5 0 0 0 1.5 1.5H4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>
              )}
            </button>
          )}
        </footer>
      )}
    </div>
  );
}
