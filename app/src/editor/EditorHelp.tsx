/**
 * "How it works" in the editor's header: how the mode you're in works, to read whenever it's
 * wanted. It never opens by itself. It uses the browser's built-in popover (like Settings on
 * the episode page), so it closes on Esc or a click anywhere else.
 *
 * It also holds the one editor option: asking before a rejected pin takes its strings with
 * it, which is where "Don't ask me again" can be undone.
 */
import { useId } from 'react';
import config from '../../../redstring.config.json';
import { useSettings } from '../routes/settings.ts';
import routeStyles from '../routes/routes.module.css';
import styles from './editor.module.css';

/** The editor's modes. */
export type EditorMode = 'review' | 'tag';

/** Props for {@link EditorHelp}. */
export interface EditorHelpProps {
  /** The mode to explain. */
  mode: EditorMode;
}

/** How far the arrow keys move a cue, and how early a cue starts playing. */
const { nudgeSec, bigNudgeSec, reviewLeadSec } = config.editor;

/** How far the keys move and tilt a card. */
const { moveStep, bigMoveStep, tiltStep, bigTiltStep } = config.editor;

/** The longest a string's label may be. */
const LABEL_MAX = config.cues.connectLabelMaxLength;

/** The arrow keys, the same in both modes. */
function ArrowKeys() {
  return (
    <>
      <dt>
        <kbd>←</kbd> <kbd>→</kbd>
      </dt>
      <dd>
        Move the cue {nudgeSec} s earlier or later. Hold <kbd>⇧</kbd> to move it {bigNudgeSec} s
        instead (⇧ is the Shift key, not the up arrow). It plays again from its new time.
      </dd>
    </>
  );
}

/** Undo, the same in both modes. */
function UndoKey() {
  return (
    <>
      <dt>
        <kbd>⌘Z</kbd>
      </dt>
      <dd>Undo, one step at a time (Ctrl+Z on Windows and Linux).</dd>
    </>
  );
}

/** How review mode works. */
function ReviewSteps() {
  return (
    <>
      <p>
        The panel on the right shows one cue at a time, starting with the first one not checked yet.
        The episode plays from {reviewLeadSec} s before it, so you can see its card turn over or its
        string appear as the hosts speak.
      </p>
      <dl className={styles.helpKeys}>
        <dt>
          <kbd>A</kbd>
        </dt>
        <dd>Accept: the cue is right. Moves on to the next one.</dd>
        <dt>
          <kbd>R</kbd>
        </dt>
        <dd>
          Reject: the cue is left out of the export. Rejecting a pin also rejects the strings and
          focus cues on its card, unless another cue pins it too.
        </dd>
        <ArrowKeys />
        <dt>
          <kbd>Space</kbd>
        </dt>
        <dd>Play the moment again.</dd>
        <dt>
          <kbd>S</kbd>
        </dt>
        <dd>Skip for now: it comes back once the others are checked.</dd>
        <UndoKey />
      </dl>
      <p>
        Select any cue in the list to check it next. A rejected cue stays in the list, struck out:
        select it and choose "Keep it after all" to bring it back. Nothing is deleted until you
        export.
      </p>
    </>
  );
}

/** How tag mode works. */
function TagSteps() {
  return (
    <>
      <p>
        For what the draft missed. Play the episode, and when the hosts bring something up, press a
        key: the cue goes in at that moment. The episode pauses while you choose, and carries on
        after.
      </p>
      <dl className={styles.helpKeys}>
        <dt>
          <kbd>P</kbd>
        </dt>
        <dd>
          Pin a card now. Choose from the cards not on the board yet: type to narrow the list, Enter
          pins the first one. A card pinned later moves its pin to now. For something the draft has
          no card for, choose "+ New card…" (or press Enter when nothing matches).
        </dd>
        <dt>
          <kbd>C</kbd>
        </dt>
        <dd>
          Connect two cards now: select one card on the board, then the other, then give the string
          a label (optional, up to {LABEL_MAX} characters). Esc cancels.
        </dd>
        <dt>
          <kbd>Space</kbd>
        </dt>
        <dd>Play or pause.</dd>
        <dt>
          <kbd>Del</kbd>
        </dt>
        <dd>Remove the selected cue. It stays in the list, struck out, until you export.</dd>
        <dt>
          <kbd>M</kbd>
        </dt>
        <dd>
          Move the picked card with the keys (Tab or select a card to pick it). The arrow keys move
          it {moveStep} (with <kbd>⇧</kbd>: {bigMoveStep}), <kbd>[</kbd> and <kbd>]</kbd> tilt it{' '}
          {tiltStep}° (with <kbd>⇧</kbd>: {bigTiltStep}°), Enter places it and Esc puts it back.
        </dd>
        <ArrowKeys />
        <UndoKey />
      </dl>
      <p>
        Drag a card to move it, and hold Alt (Option on a Mac) while you start dragging to tilt it
        instead. New cards go in under the others: drag them into place. Select a cue in the list to
        go to it. Added cues are marked + and count as checked. Anything npm run validate would
        complain about shows under the cue, as you go.
      </p>
    </>
  );
}

/** The header's "How it works" button and panel. */
export function EditorHelp({ mode }: EditorHelpProps) {
  const [settings, update] = useSettings();
  const panelId = useId();
  const headingId = useId();

  return (
    <>
      <button type="button" className={styles.ghostButton} popoverTarget={panelId}>
        How it works
      </button>
      <div
        id={panelId}
        popover="auto"
        className={`${routeStyles.settingsPanel} ${styles.help}`}
        aria-labelledby={headingId}
      >
        <h2 id={headingId} className={styles.helpHeading}>
          {mode === 'review' ? 'Reviewing a drafted board' : 'Tagging what the draft missed'}
        </h2>
        {mode === 'review' ? <ReviewSteps /> : <TagSteps />}
        <p>
          Your place is saved in this browser, so you can close the page and carry on later. When
          you're done, choose "Export cues.json" (and "Export evidence.json", there once cards are
          added or moved), move the files into episodes/&lt;slug&gt;/, and set the episode's status
          to "reviewed" in episode.json.
        </p>
        <label className={routeStyles.settingsOption}>
          <input
            type="checkbox"
            checked={settings.askBeforeRejectingPin}
            onChange={(event) => update({ askBeforeRejectingPin: event.currentTarget.checked })}
          />
          Ask before rejecting a pin also rejects its strings
        </label>
      </div>
    </>
  );
}
