/**
 * The dev server's ticks on the timeline: one wherever a card turns over. Hover a tick for
 * the item and time; click it, or press Enter on it, to jump there.
 *
 * The ticks are one Tab stop (a toolbar): Tab reaches the current tick, Left and Right move
 * to the previous and next, Home and End to the first and last. So the keyboard can reach
 * every tick without Tab stopping on each one.
 */
import { useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { formatClock } from '../data/formatClock.ts';
import styles from './routes.module.css';

/** One tick. */
export interface CueTick {
  /** The evidence ID of the item pinned (also the tick's key). */
  id: string;
  /** When it's pinned, in seconds. */
  t: number;
  /** The item's title. */
  title: string;
}

/** Props for {@link CueTicks}. */
export interface CueTicksProps {
  /** The ticks, in time order. */
  ticks: readonly CueTick[];
  /** The episode's length in seconds: a tick's place is its time over this. */
  durationSec: number;
  /** True while the timeline is turned off (while the player loads). */
  disabled: boolean;
  /** Jumps the episode to a tick's time. */
  onSeek: (t: number) => void;
}

/** A row of ticks lined up with the timeline's scrubber. */
export function CueTicks({ ticks, durationSec, disabled, onSeek }: CueTicksProps) {
  /** The tick Tab lands on: the one last moved to. */
  const [current, setCurrent] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  /** Arrow keys, Home and End move between ticks. */
  const onKeyDown = (event: KeyboardEvent) => {
    const last = ticks.length - 1;
    const next =
      event.key === 'ArrowRight'
        ? Math.min(current + 1, last)
        : event.key === 'ArrowLeft'
          ? Math.max(current - 1, 0)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;

    if (next === null) {
      return;
    }

    event.preventDefault();
    setCurrent(next);
    buttons.current[next]?.focus();
  };

  return (
    <div
      className={styles.ticks}
      role="toolbar"
      aria-label="Cards turning over"
      onKeyDown={onKeyDown}
    >
      {ticks.map(({ id, t, title }, i) => (
        <button
          key={id}
          ref={(element) => {
            buttons.current[i] = element;
          }}
          type="button"
          tabIndex={i === current ? 0 : -1}
          className={styles.tick}
          style={{ '--at': t / durationSec } as CSSProperties}
          title={`${formatClock(t)} · ${title}`}
          aria-label={`${formatClock(t)}, ${title}`}
          disabled={disabled}
          onFocus={() => setCurrent(i)}
          onClick={() => onSeek(t)}
        />
      ))}
    </div>
  );
}
