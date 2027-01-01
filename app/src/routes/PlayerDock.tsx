/**
 * The episode's official player, docked over the board's corner, with its "Playing on" menu,
 * any length warning, and a stand-in while it loads. Shared by the episode page and the
 * editor.
 */
import type { Ref } from 'react';
import type { Episode, Source } from '../data/types.generated.ts';
import { PlayerLoading } from '../player/PlayerLoading.tsx';
import { SpotifyPlayer } from '../player/SpotifyPlayer.tsx';
import { YouTubePlayer } from '../player/YouTubePlayer.tsx';
import { listenOn, SOURCE_NAME, SOURCE_THING, sourceUrl } from './sources.ts';
import type { Playback } from './usePlayback.ts';
import styles from './routes.module.css';

/** Props for {@link PlayerDock}. */
export interface PlayerDockProps {
  /** The episode. */
  episode: Episode;
  /** The version playing. */
  source: Source;
  /** The episode's playback, from `usePlayback`. */
  playback: Playback;
  /** The dock, for tips to point at. */
  dockRef?: Ref<HTMLElement>;
}

/** The docked player. */
export function PlayerDock({ episode, source, playback, dockRef }: PlayerDockProps) {
  const { playerClock, playerError, warning, playOn, receiveClock, setPlayerError } = playback;
  /** The main version's name: the cue times were taken from it. */
  const mainName = episode.sources[0] ? SOURCE_NAME[episode.sources[0].kind] : '';

  return (
    /* Marked as covering the board, so the board centers picked cards clear of it. */
    <aside
      ref={dockRef}
      className={styles.dock}
      aria-label="Episode player"
      data-covers-board
      data-tour="player"
    >
      <div className={styles.dockHeader}>
        {episode.sources.length > 1 ? (
          <label className={styles.sourceSwitch}>
            Playing on{' '}
            <select
              value={source.kind}
              onChange={(event) => playOn(event.target.value as Source['kind'])}
            >
              {episode.sources.map((item) => (
                <option key={`${item.kind}:${item.id}`} value={item.kind}>
                  {SOURCE_NAME[item.kind]}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span>Playing on {SOURCE_NAME[source.kind]}</span>
        )}
      </div>
      {warning && (
        <p className={styles.warning} role="status">
          Cards may turn over early or late:{' '}
          {warning === 'not-lined-up'
            ? `this board was timed on ${mainName}.`
            : `ads have changed this ${SOURCE_THING[source.kind]}'s length since the board was timed.`}
        </p>
      )}
      {playerError ? (
        <p className={styles.warning} role="alert">
          The {SOURCE_NAME[source.kind]} player couldn't load. Check your connection or any content
          blocker, then reload. You can still <a href={sourceUrl(source)}>{listenOn(source)}</a> and
          use "Show whole board" in Settings.
        </p>
      ) : (
        /*
         * Always in view: YouTube's terms need its player visible while it plays, so there's
         * no way to hide either player. Until the player is ready, a stand-in covers its space
         * so it doesn't look missing.
         */
        <div className={styles.dockBody}>
          {!playerClock && (
            <PlayerLoading
              key={`loading:${source.id}`}
              kind={source.kind}
              name={SOURCE_NAME[source.kind]}
              url={sourceUrl(source)}
              linkText={listenOn(source)}
            />
          )}
          {source.kind === 'spotify' ? (
            <SpotifyPlayer
              key={source.id}
              episodeId={source.id}
              onClock={receiveClock(source)}
              onError={setPlayerError}
            />
          ) : (
            <YouTubePlayer
              key={source.id}
              videoId={source.id}
              onClock={receiveClock(source)}
              onError={setPlayerError}
            />
          )}
        </div>
      )}
    </aside>
  );
}
