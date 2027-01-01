/**
 * "How it works" in the editor's header: how review mode works, to read whenever it's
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

/** How far the arrow keys move a cue, and how early a cue starts playing. */
const { nudgeSec, bigNudgeSec, reviewLeadSec } = config.editor;

/** The header's "How it works" button and panel. */
export function ReviewHelp() {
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
          Reviewing a drafted board
        </h2>
        <p>
          The panel on the right shows one cue at a time, starting with the first one not checked
          yet. The episode plays from {reviewLeadSec} s before it, so you can see its card turn over
          or its string appear as the hosts speak.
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
          <dt>
            <kbd>←</kbd> <kbd>→</kbd>
          </dt>
          <dd>
            Move the cue {nudgeSec} s earlier or later. Hold <kbd>⇧</kbd> to move it {bigNudgeSec} s
            instead (⇧ is the Shift key, not the up arrow). It plays again from its new time.
          </dd>
          <dt>
            <kbd>Space</kbd>
          </dt>
          <dd>Play the moment again.</dd>
          <dt>
            <kbd>S</kbd>
          </dt>
          <dd>Skip for now: it comes back once the others are checked.</dd>
          <dt>
            <kbd>⌘Z</kbd>
          </dt>
          <dd>Undo, one step at a time (Ctrl+Z on Windows and Linux).</dd>
        </dl>
        <p>
          Select any cue in the list to check it next. A rejected cue stays in the list, struck out:
          select it and choose "Keep it after all" to bring it back. Nothing is deleted until you
          export.
        </p>
        <p>
          Your place is saved in this browser, so you can close the page and carry on later. When
          you're done, choose "Export cues.json", move the file into episodes/&lt;slug&gt;/, and set
          the episode's status to "reviewed" in episode.json.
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
