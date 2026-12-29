/**
 * Formats a playback position for display, the way audio players do.
 */

/**
 * Formats seconds as m:ss, or h:mm:ss for an hour or more. Fractions of a second are
 * dropped.
 *
 * @example formatClock(75) // '1:15'
 * @example formatClock(3725) // '1:02:05'
 * @param seconds A time in seconds.
 */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = String(whole % 60).padStart(2, '0');

  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
