/**
 * The "Settings" button in the page header and the small panel it opens. The panel uses
 * the browser's built-in popover, so it closes on Esc or a click anywhere else.
 *
 * Options come in two groups, so it's clear what each one applies to:
 * - This episode: "Show whole board", every card face up, for exploring without the
 *   episode. For this visit only, so nobody comes back to an episode already spoiled.
 * - Every episode: "Show keyboard hints", saved in the browser so it lasts between visits
 *   (off at first).
 */
import { useId } from 'react';
import { useSettings } from './settings.ts';
import styles from './routes.module.css';

/** Props for {@link SettingsMenu}. */
export interface SettingsMenuProps {
  /** True while the whole board is shown (free-explore mode). */
  showWholeBoard: boolean;
  /** Called when the viewer turns "Show whole board" on or off. */
  onShowWholeBoard: (on: boolean) => void;
}

/** The header's settings button and panel. */
export function SettingsMenu({ showWholeBoard, onShowWholeBoard }: SettingsMenuProps) {
  const [settings, update] = useSettings();
  const panelId = useId();
  return (
    <>
      <button type="button" className={styles.settingsButton} popoverTarget={panelId}>
        Settings
      </button>
      <div id={panelId} popover="auto" className={styles.settingsPanel} aria-label="Settings">
        <fieldset className={styles.settingsGroup}>
          <legend className={styles.settingsHeading}>This episode</legend>
          <label className={styles.settingsOption}>
            <input
              type="checkbox"
              checked={showWholeBoard}
              onChange={(event) => onShowWholeBoard(event.currentTarget.checked)}
            />
            Show whole board
          </label>
        </fieldset>
        <fieldset className={styles.settingsGroup}>
          <legend className={styles.settingsHeading}>Every episode</legend>
          <label className={styles.settingsOption}>
            <input
              type="checkbox"
              checked={settings.showKeyHints}
              onChange={(event) => update({ showKeyHints: event.currentTarget.checked })}
            />
            Show keyboard hints
          </label>
        </fieldset>
      </div>
    </>
  );
}
