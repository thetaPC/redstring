/**
 * The app's top-level component. Until routes and the real players arrive, it shows the
 * first episode's board with a simple preview timeline driven by the mock clock: play,
 * pause, scrub, or show the whole board at once.
 */
import { useMemo, useState } from 'react';
import config from '../../redstring.config.json';
import { Board } from './board/Board.tsx';
import { episodes } from './data/episodes.ts';
import { formatDate } from './data/formatDate.ts';
import { boardStateAt, createTimeline } from './player/cueEngine.ts';
import { createMockClock } from './player/mockClock.ts';
import { useClockTime } from './player/useClockTime.ts';
import styles from './app.module.css';

/** The preview page: one episode's board and a timeline to drive it. */
export function App() {
  const bundle = episodes[0];
  if (!bundle) return <p className={styles.empty}>No episodes yet.</p>;
  return <EpisodePreview key={bundle.episode.slug} bundle={bundle} />;
}

/** Props for {@link EpisodePreview}. */
interface EpisodePreviewProps {
  /** The episode to show. */
  bundle: (typeof episodes)[number];
}

/** One episode's board with play/pause, a scrubber and a "whole board" switch. */
function EpisodePreview({ bundle }: EpisodePreviewProps) {
  const { episode, evidence, cues, imageUrl } = bundle;
  const clock = useMemo(() => createMockClock({ durationSec: episode.durationSec }), [episode]);
  const { time, playing } = useClockTime(clock, config.player.clockSampleHz);
  /** True to show every cue applied (free-explore mode) instead of following the clock. */
  const [explore, setExplore] = useState(false);

  const timeline = useMemo(
    () =>
      createTimeline(cues, {
        defaultHighlightDurationSec: config.cues.defaultHighlightDurationSec,
      }),
    [cues],
  );
  const state = useMemo(
    () => boardStateAt(timeline, explore ? Infinity : time),
    [timeline, explore, time],
  );
  /** Every item the episode pins at some point; those still to come lie face down. */
  const allPinned = useMemo(() => boardStateAt(timeline, Infinity).pinned, [timeline]);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{episode.title}</h1>
        <span className={styles.meta}>
          {formatDate(episode.publishedAt, config.display.dateFormat)}
        </span>
      </header>

      <main className={styles.boardArea}>
        <Board
          episode={episode}
          evidence={evidence}
          imageUrl={imageUrl}
          state={state}
          allPinned={allPinned}
        />
      </main>

      <footer className={styles.timeline}>
        <button
          type="button"
          onClick={() => (playing ? clock.pause() : clock.play())}
          disabled={explore}
        >
          {playing ? 'Pause' : 'Play'}
        </button>
        <span className={styles.time} aria-live="off">
          {formatClock(time)} / {formatClock(episode.durationSec)}
        </span>
        <input
          className={styles.scrubber}
          type="range"
          min={0}
          max={episode.durationSec}
          step={1}
          value={Math.round(time)}
          disabled={explore}
          aria-label="Episode position"
          aria-valuetext={formatClock(time)}
          onChange={(event) => clock.seek(Number(event.target.value))}
        />
        <label className={styles.explore}>
          <input
            type="checkbox"
            checked={explore}
            onChange={(event) => {
              clock.pause();
              setExplore(event.target.checked);
            }}
          />
          Show whole board
        </label>
      </footer>
    </div>
  );
}

/**
 * Formats seconds as m:ss, or h:mm:ss for an hour or more.
 * @param seconds A time in seconds.
 */
function formatClock(seconds: number): string {
  const whole = Math.floor(seconds);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = String(whole % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
