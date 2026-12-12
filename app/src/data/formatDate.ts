/**
 * Formats an ISO calendar date (yyyy-mm-dd, as stored in the episode data) for display.
 * Supported tokens: YYYY, MM, DD. The app's format is `display.dateFormat` in
 * redstring.config.json.
 *
 * Works on the string directly instead of going through `Date`, so the shown day never
 * shifts with the viewer's time zone.
 */
export function formatDate(isoDate: string, pattern: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const [, year, month, day] = match as unknown as [string, string, string, string];
  return pattern.replace(/YYYY|MM|DD/g, (token) =>
    token === 'YYYY' ? year : token === 'MM' ? month : day,
  );
}
