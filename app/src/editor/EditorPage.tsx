/**
 * The editor (`/edit/:slug`, on the dev server only): the episode's board and player, with a
 * panel for checking the cues a draft left unchecked (review mode) and adding the ones it
 * missed (tag mode).
 *
 * Review mode steps through the cues with `reviewed: false` in time order. Each one starts
 * the episode `editor.reviewLeadSec` before its moment, so its card can be seen turning over.
 * Then: A accepts it, R rejects it (and the strings and focus that need its card, after asking
 * unless "Don't ask me again" was ticked), the arrow
 * keys move its time (Shift for bigger steps), Space plays the moment again, S skips it for
 * now, and Ctrl+Z or Cmd+Z undoes. Selecting a cue in the list checks that one. "How it works"
 * in the header explains all this, whenever it's wanted.
 *
 * Tag mode adds cues while the episode plays: P pins a card at that moment, C joins two cards
 * (selected on the board) with a string, Del removes the selected cue, Space plays or pauses.
 * The pin picker can also make a new card. Cards can be dragged into place (Alt+drag tilts),
 * or moved with the keys: pick a card, press M, then the arrows move it, [ and ] tilt it,
 * Enter places it and Esc puts it back.
 * The arrow keys and undo work as in review mode.
 *
 * The session is kept in the browser as it goes. "Export" downloads the cues as cues.json
 * (and, once cards are added or moved, evidence.json), to put in episodes/<slug>/; the
 * episode's files themselves are never changed here.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import prettierConfig from '../../../.prettierrc.json';
import config from '../../../redstring.config.json';
import evidenceSchema from '../../../schema/evidence.schema.json';
import { cardSize } from '../board/geometry.ts';
import { cardElementId } from '../board/ids.ts';
import type { CardDrag } from '../board/Board.tsx';
import { Board } from '../board/Board.tsx';
import { episodes, type EpisodeBundle } from '../data/episodes.ts';
import { formatClock } from '../data/formatClock.ts';
import { formatEvidenceFile } from '../data/formatJson.ts';
import { boardStateAt, createTimeline } from '../player/cueEngine.ts';
import { CueTicks } from '../routes/CueTicks.tsx';
import { NotFound } from '../routes/NotFound.tsx';
import { PlayerDock } from '../routes/PlayerDock.tsx';
import { usePlayback } from '../routes/usePlayback.ts';
import routeStyles from '../routes/routes.module.css';
import type { BoardPlacement, Cue, Evidence } from '../data/types.generated.ts';
import { useSettings } from '../routes/settings.ts';
import { CueList } from './CueList.tsx';
import { RejectPinDialog } from './RejectPinDialog.tsx';
import {
  findProblems,
  formatCueTime,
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
import { EditorHelp, type EditorMode } from './EditorHelp.tsx';
import { newCardPlacement, placeCard } from './evidenceFile.ts';
import { PinPicker } from './PinPicker.tsx';
import { StringDialog } from './StringDialog.tsx';
import { TagPanel } from './TagPanel.tsx';
import { useCardMove } from './useCardMove.ts';
import { useTagging } from './useTagging.ts';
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

/** Fields that take typing, so the editor's letter keys must leave them alone. */
const TYPING_FIELDS =
  'textarea, select, [contenteditable="true"], input:not([type="range"], [type="checkbox"], [type="radio"])';

/**
 * Keys the editor leaves alone: typing in a field, the arrow keys on a slider (the timeline
 * uses them), or anything while a dialog (the lightbox, a question, the card picker) is open.
 * A slider or checkbox doesn't keep the letter keys, so P still pins right after using the
 * timeline.
 */
function keyBelongsElsewhere(event: KeyboardEvent): boolean {
  const dialogs = '[role="dialog"], dialog[open]';
  const target = event.target as HTMLElement | null;
  const typing = target?.closest(TYPING_FIELDS) != null;
  const onSlider = target?.closest('input[type="range"]') != null;
  const arrowOnSlider = onSlider && event.key.startsWith('Arrow');
  const inDialog = target?.closest(dialogs) != null || document.querySelector(dialogs) != null;

  return event.defaultPrevented || typing || arrowOnSlider || inDialog || event.altKey;
}

/** The most a card may be tilted either way, in degrees (from the schema). */
const MAX_TILT = evidenceSchema.$defs.BoardPlacement.properties.rotate.maximum;

/** How big a card is: its own size, or its type's default. */
const sizeOf = (item: Evidence) => cardSize(item, config.board.cardSizes);

/**
 * Downloads a file made here.
 *
 * @param name The file's name.
 * @param text What's in it.
 */
function download(name: string, text: string) {
  const blob = new Blob([text], { type: 'application/json' });
  const link = document.createElement('a');

  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Starts a review: the one saved in the browser for these files, or a new one. */
function initialReview(bundle: EpisodeBundle): ReviewState {
  const saved = loadReview(bundle.episode.slug, bundle.cues, bundle.evidence);

  if (saved) {
    return { session: saved, history: [] };
  }

  return startReview(bundle.cues, bundle.evidence);
}

/** One episode's editor. */
function EditorView({ bundle }: EditorViewProps) {
  const { episode, evidence, cues, imageUrl } = bundle;
  const playback = usePlayback(episode);
  const { source, clock, loading, time, playing } = playback;
  const [settings, updateSettings] = useSettings();
  const [review, setReview] = useState<ReviewState>(() => initialReview(bundle));
  /** A pin waiting on "Reject them all": the action, and the other cues that would go with it. */
  const [askingAbout, setAskingAbout] = useState<{
    action: ReviewAction;
    pin: Cue;
    others: Cue[];
  } | null>(null);
  const [mode, setMode] = useState<EditorMode>('review');
  /** Where the card being dragged is now, before it's let go (that's one undo step). */
  const [dragPreview, setDragPreview] = useState<{ id: string; board: BoardPlacement } | null>(
    null,
  );
  /** The card picked on the board, which M moves with the keys. */
  const [pickedCardId, setPickedCardId] = useState<string | null>(null);
  /** The latest review, for handlers that run between renders. */
  const reviewRef = useRef(review);
  /** The latest key handler, for the key listener (which is set up once). */
  const handlers = useRef<((event: KeyboardEvent) => void) | null>(null);

  const { session } = review;
  const kept = useMemo(() => keptCues(session), [session]);
  const timeline = useMemo(() => createTimeline(kept), [kept]);
  const state = useMemo(() => boardStateAt(timeline, time), [timeline, time]);
  const allPinned = useMemo(() => boardStateAt(timeline, Infinity).pinned, [timeline]);
  /** The cards as they stand in the session (with any added or moved). */
  const cards = session.evidence;
  const cardMoving = useCardMove({
    cards,
    maxTilt: MAX_TILT,
    commit: (id, board) => act({ type: 'moveCard', id, board }, false),
  });
  /** The card being dragged or moved with the keys, where it is now. */
  const preview = cardMoving.move ?? dragPreview;
  /** The cards as the board shows them: the one being moved where it is now. */
  const boardCards = useMemo(() => {
    if (!preview) {
      return cards;
    }

    return cards.map((item) => (item.id === preview.id ? { ...item, board: preview.board } : item));
  }, [cards, preview]);
  const pickedCard = cards.find((item) => item.id === pickedCardId);
  const titles = useMemo(() => new Map(cards.map((item) => [item.id, item.title])), [cards]);
  const takenIds = useMemo(() => new Set(cards.map((item) => item.id)), [cards]);
  const printWidth = prettierConfig.printWidth;
  const evidenceChanged = useMemo(
    () => formatEvidenceFile(cards, printWidth) !== formatEvidenceFile(evidence, printWidth),
    [cards, evidence, printWidth],
  );
  const problems = useMemo(
    () =>
      new Map(
        findProblems(kept, { titles, labelMaxLength: config.cues.connectLabelMaxLength }).map(
          (problem) => [problem.id, problem],
        ),
      ),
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
   * its time moved (unless `follow` is false: tag mode's new cues leave the episode playing
   * where it is). Called from a key press or a click, so the player may start playing.
   */
  const act = (action: ReviewAction, follow = true) => {
    const before = reviewRef.current;
    const next = reviewReducer(before, action);
    const nextCue = next.session.cues.find((cue) => cue.id === next.session.currentId);
    const beforeCue = before.session.cues.find((cue) => cue.id === before.session.currentId);
    const moved =
      nextCue !== undefined && (nextCue.id !== beforeCue?.id || nextCue.t !== beforeCue.t);

    reviewRef.current = next;
    setReview(next);

    if (moved && follow) {
      playFrom(nextCue.t);
    }
  };

  const tagging = useTagging({
    clock,
    evidence: cards,
    kept,
    placeNewCard: () => newCardPlacement(cards, sizeOf, config.editor.newCardGap),
    change: (action) => act(action, false),
  });

  /** Switches between review and tag mode, dropping a half-made cue. */
  const switchMode = (next: EditorMode) => {
    cardMoving.putBack();
    tagging.cancelPin();
    tagging.cancelString();
    setMode(next);
  };

  /** Plays or pauses the episode. */
  const playPause = () => {
    if (clock.now().playing) {
      clock.pause();
    } else {
      clock.play();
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
      setAskingAbout({ action, pin: cue, others });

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
  const exportCues = () => download('cues.json', formatCueFile(kept));

  /** Downloads the cards as evidence.json. */
  const exportEvidence = () => download('evidence.json', formatEvidenceFile(cards, printWidth));

  /**
   * A card is being dragged (tag mode): move it with the pointer, or with Alt tilt it (right
   * tilts clockwise), up to the schema's limit. Letting go is one step to undo.
   */
  const dragCard = (item: Evidence, drag: CardDrag, done: boolean) => {
    const { x, y } = item.board;
    const tiltBy = drag.tilt ? drag.dx * config.editor.tiltDegreesPerPx : 0;
    const rotate = Math.min(MAX_TILT, Math.max(-MAX_TILT, (item.board.rotate ?? 0) + tiltBy));
    const moveBy = drag.tilt ? { dx: 0, dy: 0 } : drag;
    const board = placeCard(item.board, { x: x + moveBy.dx, y: y + moveBy.dy, rotate });

    if (!done) {
      setDragPreview({ id: item.id, board });

      return;
    }

    setDragPreview(null);
    act({ type: 'moveCard', id: item.id, board }, false);
  };

  /** Throws the session away and starts again from the episode's cues.json. */
  const discard = () => {
    const sure = window.confirm(
      "Throw away this review, with any cards added or moved, and start again from the episode's files?",
    );

    if (!sure) {
      return;
    }

    const fresh = startReview(cues, evidence);

    clearReview(episode.slug);
    reviewRef.current = fresh;
    setReview(fresh);
  };

  /* Keep the session in the browser as it goes. */
  useEffect(() => {
    saveReview(episode.slug, cues, evidence, session);
  }, [episode.slug, cues, evidence, session]);

  /** True while a new string's cards are being chosen on the board. */
  const choosingCards = tagging.string !== null && tagging.string.to === null;
  /** What the toast asks for while a string's cards are being chosen. */
  const connectStep =
    tagging.string?.from == null
      ? 'select the card it starts from'
      : `now select the card it goes to (from ${titles.get(tagging.string.from) ?? tagging.string.from})`;
  /** A string whose cards are both chosen, for the label step. */
  const stringEnds =
    tagging.string?.from && tagging.string.to
      ? { t: tagging.string.t, from: tagging.string.from, to: tagging.string.to }
      : null;

  /** The editor's keys, for the whole page; which ones work depends on the mode. */
  const onKey = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase();
    const command = event.metaKey || event.ctrlKey;
    /* Space presses a focused button or link and ticks a checkbox, so it's theirs there. */
    const onButton =
      (event.target as HTMLElement | null)?.closest('button, a, input[type="checkbox"]') != null;
    const nudge = config.editor[event.shiftKey ? 'bigNudgeSec' : 'nudgeSec'];
    const arrow = key === 'arrowleft' || key === 'arrowright';

    if (keyBelongsElsewhere(event)) {
      return;
    }

    /* While a card is being moved with the keys, they're all for that. */
    if (cardMoving.move) {
      onMoveKey(event);

      return;
    }

    if (command && key === 'z') {
      event.preventDefault();
      decide({ type: 'undo' });

      return;
    }

    if (command) {
      return;
    }

    if (arrow) {
      event.preventDefault();
      decide({ type: 'nudge', bySec: key === 'arrowleft' ? -nudge : nudge });

      return;
    }

    if (mode === 'review') {
      onReviewKey(key, event, onButton);

      return;
    }

    if (key === 'escape' && choosingCards) {
      tagging.cancelString();
    }

    if (key === 'p') {
      event.preventDefault();
      tagging.startPin();
    }

    if (key === 'c') {
      tagging.startString();
    }

    if (key === 'm' && pickedCardId !== null && !choosingCards) {
      event.preventDefault();
      cardMoving.begin(pickedCardId);
    }

    if (key === 'delete' || key === 'backspace') {
      event.preventDefault();
      decide({ type: 'reject', stay: true });
    }

    /* Space on a focused button presses the button, so it only plays or pauses elsewhere. */
    if (key === ' ' && !onButton) {
      event.preventDefault();
      playPause();
    }
  };

  /**
   * The keys while a card is being moved: the arrows move it (Shift: further), [ and ] tilt
   * it (Shift: more), Enter or M places it and Esc puts it back. Other keys do nothing then.
   *
   * @param event The key press.
   */
  const onMoveKey = (event: KeyboardEvent) => {
    const { moveStep, bigMoveStep, tiltStep, bigTiltStep } = config.editor;
    const step = event.shiftKey ? bigMoveStep : moveStep;
    const tiltBy = event.shiftKey ? bigTiltStep : tiltStep;
    /* Shift turns [ and ] into { and }. */
    const moves: Record<string, () => void> = {
      ArrowLeft: () => cardMoving.shift(-step, 0),
      ArrowRight: () => cardMoving.shift(step, 0),
      ArrowUp: () => cardMoving.shift(0, -step),
      ArrowDown: () => cardMoving.shift(0, step),
      '[': () => cardMoving.tilt(-tiltBy),
      '{': () => cardMoving.tilt(-tiltBy),
      ']': () => cardMoving.tilt(tiltBy),
      '}': () => cardMoving.tilt(tiltBy),
      Enter: () => finishMove('place'),
      m: () => finishMove('place'),
      M: () => finishMove('place'),
      Escape: () => finishMove('put back'),
    };
    const handle = moves[event.key];

    event.preventDefault();
    handle?.();
  };

  /**
   * Ends a move with the keys, then puts focus back on the card (reordering the board as it
   * moved can take it away).
   *
   * @param how Leave the card where it is, or put it back.
   */
  const finishMove = (how: 'place' | 'put back') => {
    const id = cardMoving.move?.id;

    if (how === 'place') {
      cardMoving.place();
    } else {
      cardMoving.putBack();
    }

    requestAnimationFrame(() => {
      const face = id === undefined ? null : document.getElementById(cardElementId(id));

      face?.focus({ preventScroll: true });
    });
  };

  /**
   * Review mode's own keys: A accepts, R rejects, S skips, Space plays the moment again.
   *
   * @param key The key, in lower case.
   * @param event The key press.
   * @param onButton True if a button or link has focus (Space presses it).
   */
  const onReviewKey = (key: string, event: KeyboardEvent, onButton: boolean) => {
    if (key === 'a') {
      decide({ type: 'accept' });
    }

    if (key === 'r') {
      decide({ type: 'reject' });
    }

    if (key === 's') {
      decide({ type: 'skip' });
    }

    if (key === ' ' && !onButton) {
      event.preventDefault();
      replay();
    }
  };

  /* The key listener calls the handler from the latest render. */
  useEffect(() => {
    handlers.current = onKey;
  });

  /* Listen for the editor's keys on the whole page. */
  useEffect(() => {
    const listener = (event: KeyboardEvent) => handlers.current?.(event);

    document.addEventListener('keydown', listener);

    return () => document.removeEventListener('keydown', listener);
  }, []);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link className={routeStyles.back} to={`/episodes/${episode.slug}`}>
          ← Episode
        </Link>
        <h1 className={styles.title} title={episode.title}>
          Editing: {episode.title}
        </h1>
        <span className={styles.status}>{episode.status}</span>
        <div className={styles.modes} role="group" aria-label="Mode">
          <button
            type="button"
            aria-pressed={mode === 'review'}
            onClick={() => switchMode('review')}
          >
            Review
          </button>
          <button type="button" aria-pressed={mode === 'tag'} onClick={() => switchMode('tag')}>
            Tag
          </button>
        </div>
        <span className={styles.spacer} />
        <EditorHelp mode={mode} />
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
        {evidenceChanged && (
          <button type="button" className={styles.button} onClick={exportEvidence}>
            Export evidence.json
          </button>
        )}
      </header>

      <main className={styles.boardArea}>
        <Board
          episode={episode}
          evidence={boardCards}
          imageUrl={imageUrl}
          state={state}
          allPinned={allPinned}
          pinTimes={pinTimes}
          onJump={(t) => playFrom(t)}
          onChooseCard={choosingCards ? tagging.chooseCard : undefined}
          onDragCard={mode === 'tag' && !choosingCards && !cardMoving.move ? dragCard : undefined}
          onCardPicked={setPickedCardId}
          movingId={cardMoving.move?.id ?? null}
          outlinePicked
          pickFaceDown
        />
        {choosingCards && (
          <p className={styles.toast} role="status">
            String at {formatCueTime(tagging.string?.t ?? 0)}: {connectStep} · Esc to cancel
          </p>
        )}
        {source && <PlayerDock episode={episode} source={source} playback={playback} />}
      </main>

      <aside className={styles.side}>
        {mode === 'review' ? (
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
        ) : (
          <TagPanel
            cue={current}
            status={current ? statusOf(session, current) : undefined}
            connecting={tagging.string !== null}
            titles={titles}
            onPin={tagging.startPin}
            onConnect={tagging.startString}
            onPlayPause={playPause}
            pickedCard={pickedCard}
            move={cardMoving.move}
            onBeginMove={() => {
              if (pickedCardId !== null) {
                cardMoving.begin(pickedCardId);
              }
            }}
            onPlace={() => finishMove('place')}
            onPutBack={() => finishMove('put back')}
            onAction={(action) =>
              decide(action.type === 'reject' ? { ...action, stay: true } : action)
            }
          />
        )}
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

            act(askingAbout.action);
          }}
        />
      )}

      {tagging.pinAt && (
        <PinPicker
          t={tagging.pinAt.t}
          choices={tagging.pinChoices}
          onChoose={tagging.choosePin}
          onCreate={tagging.createCard}
          takenIds={takenIds}
          slug={episode.slug}
          onCancel={tagging.cancelPin}
        />
      )}

      {stringEnds && (
        <StringDialog
          t={stringEnds.t}
          fromTitle={titles.get(stringEnds.from) ?? stringEnds.from}
          toTitle={titles.get(stringEnds.to) ?? stringEnds.to}
          onAdd={tagging.addString}
          onCancel={tagging.cancelString}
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
