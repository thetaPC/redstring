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
 * Which version plays, and the clock the board follows, come from `usePlayback`; the docked
 * player is `PlayerDock`. An episode with more than one version has a "Playing on" menu in
 * the player's corner.
 *
 * The first time any episode opens, a short tour shows how the page works; after that,
 * one-time tips explain things as they first happen (see `guide/hints.ts`). This page asks
 * for the tip about going back; the board asks for the ones about its cards.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import config from '../../../redstring.config.json';
import { Board } from '../board/Board.tsx';
import { Hints } from '../guide/Hints.tsx';
import { showHint } from '../guide/hints.ts';
import { episodes, type EpisodeBundle } from '../data/episodes.ts';
import { formatClock } from '../data/formatClock.ts';
import { formatDate } from '../data/formatDate.ts';
import { siteIssueUrl } from '../data/issueLink.ts';
import { boardStateAt, createTimeline } from '../player/cueEngine.ts';
import { PlayerDock } from './PlayerDock.tsx';
import { SOURCE_NAME } from './sources.ts';
import { useSettings } from './settings.ts';
import { usePlayback } from './usePlayback.ts';
import { usePhoneLandscape, usePhoneLayout } from './usePhoneLayout.ts';
import { NotFound } from './NotFound.tsx';
import { CueTicks } from './CueTicks.tsx';
import { EpisodeTour } from './EpisodeTour.tsx';
import { SettingsMenu } from './SettingsMenu.tsx';
import styles from './routes.module.css';

/** The page for the episode in the address, or "not found". */
export function EpisodePage() {
  const { slug } = useParams();
  const bundle = episodes.find((item) => item.episode.slug === slug);

  if (!bundle) {
    return <NotFound />;
  }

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
  /** True on a phone-sized screen: the phone layout. */
  const phoneLayout = usePhoneLayout();
  const phoneLandscape = usePhoneLandscape();
  const playback = usePlayback(episode);
  const { source, clock, playerError, loading, time, playing } = playback;
  /** True to show every cue applied (free-explore mode) instead of following the clock. */
  const [explore, setExplore] = useState(false);
  /** True for a moment after the dev server's "copy t" button copied the time. */
  const [copied, setCopied] = useState(false);
  /** The docked player and our timeline, for tips to point at. */
  const dockRef = useRef<HTMLElement>(null);
  const timelineRef = useRef<HTMLElement>(null);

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
      /** The item's first pin cue: later pins of the same item don't move its time. */
      const firstPin = cue.action === 'pin' && !times.has(cue.evidence);

      if (firstPin) {
        times.set(cue.evidence, cue.t);
      }
    }

    return times;
  }, [cues]);
  const titles = useMemo(() => new Map(evidence.map((item) => [item.id, item.title])), [evidence]);
  /** Our own timeline: on the dev server, or wherever there's no official player to use. */
  const showTimeline = import.meta.env.DEV || !source || playerError !== null;

  /** How many cards are face up now. */
  const pinnedCount = state.pinned.length;
  /** The face-up count and mode at the last render, to tell when the viewer went back. */
  const before = useRef({ pinnedCount, explore });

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

  /** When the episode came out, as shown: "July 12, 2021". */
  const published = formatDate(episode.publishedAt, config.display.dateLocale);
  /** Key caps show only where there's a keyboard to press them on, and only if asked for. */
  const keyHints = settings.showKeyHints && !phoneLayout;
  /** "Report a problem" in Settings: the episode, the version playing and where it's at. */
  const reportUrl = siteIssueUrl(config.repo, {
    pageUrl: window.location.href,
    episode: {
      title: episode.title,
      versionName: source ? SOURCE_NAME[source.kind] : undefined,
      timeSec: state.t,
    },
  });

  /*
   * The first time cards turn face down again while following the episode (the viewer went
   * back), a tip says why, beside the episode's player (or our timeline, if there's no
   * player). Leaving "Show whole board" turns cards face down too, but that isn't going back.
   */
  useEffect(() => {
    const last = before.current;
    const wentBack = !explore && !last.explore && pinnedCount < last.pinnedCount;

    before.current = { pinnedCount, explore };

    if (!wentBack) {
      return;
    }

    showHint('went-back', dockRef.current ?? timelineRef.current);
  }, [pinnedCount, explore]);

  return (
    /*
     * The board's key caps hide while keyboard hints are off. On a phone the page lays out
     * differently (see routes.module.css): the player below the board, a one-line header;
     * held sideways, the header and player in a column beside the board.
     */
    <div
      className={styles.page}
      data-key-hints={keyHints ? 'on' : 'off'}
      data-layout={phoneLayout ? 'phone' : 'wide'}
      data-orientation={phoneLandscape ? 'landscape' : undefined}
    >
      <header className={styles.header}>
        <Link className={styles.back} to="/">
          ← <span className={styles.backWord}>Episodes</span>
        </Link>
        <h1 className={styles.title}>{episode.title}</h1>
        <span className={styles.meta}>{published}</span>
        <SettingsMenu
          showWholeBoard={explore}
          onShowWholeBoard={showWholeBoard}
          reportUrl={reportUrl}
          episodeTitle={episode.title}
          episodeDate={published}
          phoneLayout={phoneLayout}
        />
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
          phoneLayout={phoneLayout}
        />

        {source && (
          <PlayerDock episode={episode} source={source} playback={playback} dockRef={dockRef} />
        )}
      </main>

      {showTimeline && (
        <footer ref={timelineRef} className={styles.timeline} data-tour="timeline">
          <button
            type="button"
            className={styles.playButton}
            onClick={() => {
              /* Playing means following the episode, so it leaves "Show whole board". */
              setExplore(false);

              if (playing) {
                clock.pause();
              } else {
                clock.play();
              }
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

      <EpisodeTour
        hasPlayer={source !== undefined}
        hasVersions={episode.sources.length > 1}
        phoneLayout={phoneLayout}
        phoneLandscape={phoneLandscape}
      />
      <Hints />
    </div>
  );
}
