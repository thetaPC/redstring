/**
 * The editor (`/edit/:slug`, on the dev server only): the episode's board and player, with a
 * panel for checking the cues a draft left unchecked.
 *
 * Review mode steps through the cues with `reviewed: false` in time order. Each one starts
 * the episode `editor.reviewLeadSec` before its moment, so its card can be seen turning over.
 * Then: A accepts it, R rejects it (and the strings and focus that need its card, after asking
 * unless "Don't ask me again" was ticked), the arrow
 * keys move its time (Shift for bigger steps), Space plays the moment again, S skips it for
 * now, and Ctrl+Z or Cmd+Z undoes. Selecting a cue in the list checks that one. "How it works"
 * in the header explains all this, whenever it's wanted.
 *
 * The session is kept in the browser as it goes. "Export" downloads the cues as cues.json,
 * to put in episodes/<slug>/; the episode's files themselves are never changed here.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import config from '../../../redstring.config.json';
import { Board } from '../board/Board.tsx';
import { episodes, type EpisodeBundle } from '../data/episodes.ts';
import { formatClock } from '../data/formatClock.ts';
import { boardStateAt, createTimeline } from '../player/cueEngine.ts';
import { CueTicks } from '../routes/CueTicks.tsx';
import { NotFound } from '../routes/NotFound.tsx';
import { PlayerDock } from '../routes/PlayerDock.tsx';
import { usePlayback } from '../routes/usePlayback.ts';
import routeStyles from '../routes/routes.module.css';
import type { Cue } from '../data/types.generated.ts';
import { useSettings } from '../routes/settings.ts';
import { CueList } from './CueList.tsx';
import { RejectPinDialog } from './RejectPinDialog.tsx';
import {
  findProblems,
  formatCueFile,
  keptCues,
  needingCard,
  reviewReducer,
  startReview,
  statusOf,
  type CueStatus,
  type ReviewAction,
  type ReviewState,
} from './review.ts';
import { ReviewHelp } from './ReviewHelp.tsx';
import { ReviewPanel } from './ReviewPanel.tsx';
import { clearReview, loadReview, saveReview } from './savedReview.ts';
import styles from './editor.module.css';

/** The editor for the episode in the address, or "not found". */
export function EditorPage() {
  const { slug } = useParams();
  const bundle = episodes.find((item) => item.episode.slug === slug);

  if (!bundle) {
    return <NotFound />;
  }

  return <EditorView key={bundle.episode.slug} bundle={bundle} />;
}

/** Props for {@link EditorView}. */
interface EditorViewProps {
  /** The episode to edit. */
  bundle: EpisodeBundle;
}

/**
 * Keys the editor leaves alone: inside a form field, or while a dialog (the lightbox, or the
 * question before rejecting a pin) is open.
 */
function keyBelongsElsewhere(event: KeyboardEvent): boolean {
  const dialogs = '[role="dialog"], dialog[open]';
  const target = event.target as HTMLElement | null;
  const inField = target?.closest('input, select, textarea, [contenteditable="true"]') != null;
  const inDialog = target?.closest(dialogs) != null || document.querySelector(dialogs) != null;

  return event.defaultPrevented || inField || inDialog || event.altKey;
}

/** Starts a review: the one saved in the browser for these cues, or a new one. */
function initialReview(bundle: EpisodeBundle): ReviewState {
  const saved = loadReview(bundle.episode.slug, bundle.cues);

  if (saved) {
    return { session: saved, history: [] };
  }

  return startReview(bundle.cues);
}

/** One episode's editor. */
function EditorView({ bundle }: EditorViewProps) {
  const { episode, evidence, cues, imageUrl } = bundle;
  const playback = usePlayback(episode);
  const { source, clock, loading, time, playing } = playback;
  const [settings, updateSettings] = useSettings();
  const [review, setReview] = useState<ReviewState>(() => initialReview(bundle));
  /** A pin waiting on "Reject them all", with the other cues that would go with it. */
  const [askingAbout, setAskingAbout] = useState<{ pin: Cue; others: Cue[] } | null>(null);
  /** The latest review, for handlers that run between renders. */
  const reviewRef = useRef(review);
  /** The latest action handlers, for the key listener (which is set up once). */
  const handlers = useRef<{ act: (action: ReviewAction) => void; replay: () => void } | null>(null);

  const { session } = review;
  const kept = useMemo(() => keptCues(session), [session]);
  const timeline = useMemo(() => createTimeline(kept), [kept]);
  const state = useMemo(() => boardStateAt(timeline, time), [timeline, time]);
  const allPinned = useMemo(() => boardStateAt(timeline, Infinity).pinned, [timeline]);
  const titles = useMemo(() => new Map(evidence.map((item) => [item.id, item.title])), [evidence]);
  const problems = useMemo(
    () => new Map(findProblems(kept, titles).map((problem) => [problem.id, problem])),
    [kept, titles],
  );
  const pinTimes = useMemo(() => {
    const times = new Map<string, number>();

    for (const cue of kept) {
      const firstPin = cue.action === 'pin' && !times.has(cue.evidence);

      if (firstPin) {
        times.set(cue.evidence, cue.t);
      }
    }

    return times;
  }, [kept]);
  const current = session.cues.find((cue) => cue.id === session.currentId);
  const counts = useMemo(() => {
    const tally: Record<CueStatus, number> = { accepted: 0, rejected: 0, skipped: 0, unchecked: 0 };

    for (const cue of session.cues) {
      tally[statusOf(session, cue)] += 1;
    }

    return tally;
  }, [session]);
  const position = session.cues.findIndex((cue) => cue.id === session.currentId) + 1;

  /** Starts the episode a little before a moment, so its card can be seen turning over. */
  const playFrom = (t: number) => {
    clock.seek(Math.max(0, t - config.editor.reviewLeadSec));
    clock.play();
  };

  /**
   * Does something to the review, then plays the current cue's moment if it's a new cue or
   * its time moved. Called from a key press or a click, so the player may start playing.
   */
  const act = (action: ReviewAction) => {
    const before = reviewRef.current;
    const next = reviewReducer(before, action);
    const nextCue = next.session.cues.find((cue) => cue.id === next.session.currentId);
    const beforeCue = before.session.cues.find((cue) => cue.id === before.session.currentId);
    const moved =
      nextCue !== undefined && (nextCue.id !== beforeCue?.id || nextCue.t !== beforeCue.t);

    reviewRef.current = next;
    setReview(next);

    if (moved) {
      playFrom(nextCue.t);
    }
  };

  /**
   * Does something to the review, first asking if rejecting a pin would also reject other
   * cues (unless "Don't ask me again" was ticked). Everything the viewer does goes through here.
   */
  const decide = (action: ReviewAction) => {
    const { session: now } = reviewRef.current;
    const cue = now.cues.find((item) => item.id === now.currentId);
    const othersIds = cue ? needingCard(now.cues, cue) : [];
    const others = now.cues.filter(
      (item) => othersIds.includes(item.id) && !now.rejected.includes(item.id),
    );
    const ask =
      action.type === 'reject' &&
      cue !== undefined &&
      others.length > 0 &&
      settings.askBeforeRejectingPin;

    if (ask) {
      setAskingAbout({ pin: cue, others });

      return;
    }

    act(action);
  };

  /** Plays the current cue's moment again. */
  const replay = () => {
    const cue = reviewRef.current.session.cues.find(
      (item) => item.id === reviewRef.current.session.currentId,
    );

    if (cue) {
      playFrom(cue.t);
    }
  };

  /** Downloads the cues kept as cues.json. */
  const exportCues = () => {
    const blob = new Blob([formatCueFile(kept)], { type: 'application/json' });
    const link = document.createElement('a');

    link.href = URL.createObjectURL(blob);
    link.download = 'cues.json';
    link.click();
    URL.revokeObjectURL(link.href);
  };

  /** Throws the session away and starts again from the episode's cues.json. */
  const discard = () => {
    const sure = window.confirm('Throw away this review and start again from cues.json?');

    if (!sure) {
      return;
    }

    const fresh = startReview(cues);

    clearReview(episode.slug);
    reviewRef.current = fresh;
    setReview(fresh);
  };

  /* Keep the session in the browser as it goes. */
  useEffect(() => {
    saveReview(episode.slug, cues, session);
  }, [episode.slug, cues, session]);

  /* The key listener calls the handlers from the latest render. */
  useEffect(() => {
    handlers.current = { act: decide, replay };
  });

  /* The review's keys, for the whole page. */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const command = event.metaKey || event.ctrlKey;
      const onButton = (event.target as HTMLElement | null)?.closest('button, a') != null;
      const nudge = config.editor[event.shiftKey ? 'bigNudgeSec' : 'nudgeSec'];

      const { act: send, replay: playAgain } = handlers.current ?? {};

      if (keyBelongsElsewhere(event) || !send || !playAgain) {
        return;
      }

      if (command && key === 'z') {
        event.preventDefault();
        send({ type: 'undo' });

        return;
      }

      if (command) {
        return;
      }

      if (key === 'a') {
        send({ type: 'accept' });
      }

      if (key === 'r') {
        send({ type: 'reject' });
      }

      if (key === 's') {
        send({ type: 'skip' });
      }

      if (key === 'arrowleft' || key === 'arrowright') {
        event.preventDefault();
        send({ type: 'nudge', bySec: key === 'arrowleft' ? -nudge : nudge });
      }

      /* Space on a focused button presses the button, so it only replays elsewhere. */
      if (key === ' ' && !onButton) {
        event.preventDefault();
        playAgain();
      }
    };

    document.addEventListener('keydown', onKey);

    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link className={routeStyles.back} to={`/episodes/${episode.slug}`}>
          ← Episode
        </Link>
        <h1 className={styles.title}>Editing: {episode.title}</h1>
        <span className={styles.status}>{episode.status}</span>
        <span className={styles.mode}>Review</span>
        <span className={styles.spacer} />
        <ReviewHelp />
        {problems.size > 0 ? (
          <span className={styles.bad}>
            {problems.size} {problems.size === 1 ? 'problem' : 'problems'}
          </span>
        ) : (
          <span className={styles.ok}>✓ No problems</span>
        )}
        <button
          type="button"
          className={styles.ghostButton}
          disabled={review.history.length === 0}
          onClick={() => act({ type: 'undo' })}
        >
          Undo
        </button>
        <button type="button" className={styles.ghostButton} onClick={discard}>
          Start over
        </button>
        <button type="button" className={styles.button} onClick={exportCues}>
          Export cues.json
        </button>
      </header>

      <main className={styles.boardArea}>
        <Board
          episode={episode}
          evidence={evidence}
          imageUrl={imageUrl}
          state={state}
          allPinned={allPinned}
          pinTimes={pinTimes}
          onJump={(t) => playFrom(t)}
        />
        {source && <PlayerDock episode={episode} source={source} playback={playback} />}
      </main>

      <aside className={styles.side}>
        <ReviewPanel
          cue={current}
          status={current ? statusOf(session, current) : undefined}
          position={position}
          total={session.cues.length}
          counts={counts}
          titles={titles}
          onAction={decide}
          onReplay={replay}
        />
        <CueList
          session={session}
          problems={problems}
          titles={titles}
          onSelect={(cue) => act({ type: 'select', id: cue.id })}
        />
      </aside>

      {askingAbout && (
        <RejectPinDialog
          pin={askingAbout.pin}
          others={askingAbout.others}
          titles={titles}
          onCancel={() => setAskingAbout(null)}
          onConfirm={(dontAskAgain) => {
            setAskingAbout(null);

            if (dontAskAgain) {
              updateSettings({ askBeforeRejectingPin: false });
            }

            act({ type: 'reject' });
          }}
        />
      )}

      <footer className={`${routeStyles.timeline} ${styles.timeline}`}>
        <button
          type="button"
          className={routeStyles.playButton}
          onClick={() => {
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
        <span className={routeStyles.time} aria-live="off">
          {formatClock(time)} / {formatClock(episode.durationSec)}
        </span>
        <div className={routeStyles.scrubberTrack}>
          <input
            className={routeStyles.scrubber}
            type="range"
            min={0}
            max={episode.durationSec}
            step={1}
            value={Math.round(time)}
            disabled={loading}
            aria-label="Episode position"
            aria-valuetext={formatClock(time)}
            onChange={(event) => clock.seek(Number(event.target.value))}
          />
          <CueTicks
            ticks={[...pinTimes].map(([id, t]) => ({ id, t, title: titles.get(id) ?? id }))}
            durationSec={episode.durationSec}
            disabled={loading}
            onSeek={(t) => clock.seek(t)}
          />
        </div>
        <span className={routeStyles.time}>t = {time.toFixed(1)}</span>
      </footer>
    </div>
  );
}
