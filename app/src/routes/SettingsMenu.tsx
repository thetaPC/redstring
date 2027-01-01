/**
 * The "Settings" button in the page header and the small panel it opens. The panel uses
 * the browser's built-in popover, so it closes on Esc or a click anywhere else.
 *
 * Options come in two groups, so it's clear what each one applies to:
 * - This episode: "Show whole board", every card face up, for exploring without the
 *   episode. For this visit only, so nobody comes back to an episode already spoiled.
 * - Every episode: "Show keyboard hints", saved in the browser so it lasts between visits
 *   (off at first).
 * - Help: "Take the tour again", which also brings back the one-time tips, and "Report a
 *   problem", a new GitHub issue about the site with the episode, version and time filled
 *   in. Not settings, so they're in a group of their own.
 * - Dev server: "Edit this episode", a link to the episode's editor. Only on the dev server,
 *   as the editor is left out of the built site.
 *
 * In the phone layout the panel starts with the episode's full title and date (the header
 * has room for one line of the title only), and leaves out "Show keyboard hints".
 */
import { useId, useRef } from 'react';
import { Link, useParams } from 'react-router';
import { showHintsAgain } from '../guide/hints.ts';
import { takeTourAgain } from '../guide/toursSeen.ts';
import { useSettings } from './settings.ts';
import styles from './routes.module.css';

/** Props for {@link SettingsMenu}. */
export interface SettingsMenuProps {
  /** True while the whole board is shown (free-explore mode). */
  showWholeBoard: boolean;
  /** Called when the viewer turns "Show whole board" on or off. */
  onShowWholeBoard: (on: boolean) => void;
  /** Link to a new GitHub issue about the site, with the episode's details filled in. */
  reportUrl: string;
  /** The episode's title, shown at the top of the panel in the phone layout. */
  episodeTitle: string;
  /** When the episode came out, as shown ("July 12, 2021"), beside the title in the phone layout. */
  episodeDate: string;
  /** True on a phone-sized screen. */
  phoneLayout: boolean;
}

/** The header's settings button and panel. */
export function SettingsMenu(props: SettingsMenuProps) {
  const { showWholeBoard, onShowWholeBoard, reportUrl, episodeTitle, episodeDate, phoneLayout } =
    props;
  const [settings, update] = useSettings();
  /* The episode in the address, for the dev server's "Edit this episode" link. */
  const { slug } = useParams();
  const panelId = useId();
  const helpId = useId();
  const devId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  return (
    <>
      <button
        type="button"
        className={styles.settingsButton}
        popoverTarget={panelId}
        data-tour="settings"
      >
        Settings
      </button>
      <div
        ref={panelRef}
        id={panelId}
        popover="auto"
        className={styles.settingsPanel}
        aria-label="Settings"
      >
        {phoneLayout && (
          <div className={styles.settingsEpisode}>
            <p className={styles.settingsEpisodeTitle}>{episodeTitle}</p>
            <p className={styles.settingsEpisodeDate}>{episodeDate}</p>
          </div>
        )}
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
        {/* Phones have no keyboard, so no key caps either. */}
        {!phoneLayout && (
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
        )}
        <div className={styles.settingsGroup} role="group" aria-labelledby={helpId}>
          <h2 id={helpId} className={styles.settingsHeading}>
            Help
          </h2>
          <button
            type="button"
            className={styles.settingsAction}
            onClick={() => {
              /* Close the panel first, so the tour has the page to itself. */
              panelRef.current?.hidePopover?.();
              takeTourAgain('episode');
              showHintsAgain();
            }}
          >
            Take the tour again
          </button>
          <a className={styles.settingsAction} href={reportUrl} target="_blank" rel="noreferrer">
            Report a problem
          </a>
        </div>
        {import.meta.env.DEV && (
          <div className={styles.settingsGroup} role="group" aria-labelledby={devId}>
            <h2 id={devId} className={styles.settingsHeading}>
              Dev server
            </h2>
            <Link className={styles.settingsAction} to={`/edit/${slug ?? ''}`}>
              Edit this episode
            </Link>
          </div>
        )}
      </div>
    </>
  );
}
