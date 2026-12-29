/**
 * Which tours the viewer has seen, kept in the settings: marking one seen when the viewer is
 * done with it, and taking it out again so the tour shows again.
 */
import { readSettings, updateSettings, type TourName } from '../routes/settings.ts';

/**
 * Remembers a tour as seen, so it doesn't show again.
 *
 * @param name The tour seen.
 */
export function markSeen(name: TourName): void {
  const { toursSeen } = readSettings();
  const seenBefore = toursSeen.includes(name);

  if (!seenBefore) {
    updateSettings({ toursSeen: [...toursSeen, name] });
  }
}

/**
 * Shows a tour again, at once if its page is open, or else the next time it's visited.
 *
 * @param name The tour to show.
 */
export function takeTourAgain(name: TourName): void {
  updateSettings({ toursSeen: readSettings().toursSeen.filter((seen) => seen !== name) });
}
