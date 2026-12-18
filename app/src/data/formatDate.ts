/**
 * Formats an ISO calendar date (yyyy-mm-dd, as stored in the episode data) for display,
 * using the browser's built-in date formatting (`Intl.DateTimeFormat`).
 *
 * The locale comes from `display.dateLocale` in redstring.config.json: `en-US` gives
 * "July 20, 2020". Set it to `auto` to follow each visitor's browser language instead
 * (e.g. "20 July 2020" in British English, "20 juillet 2020" in French).
 *
 * The date is read and formatted in UTC, so the shown day never shifts with the viewer's
 * time zone.
 *
 * @example formatDate('2020-07-20', 'en-US') // 'July 20, 2020'
 * @param isoDate A date as stored in the data, `yyyy-mm-dd`.
 * @param locale A BCP 47 locale such as `en-US`, or `auto` for the browser's language.
 * @returns The formatted date, or `isoDate` unchanged if it isn't `yyyy-mm-dd`.
 */
export function formatDate(isoDate: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const [year, month, day] = match.slice(1).map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(locale === 'auto' ? undefined : locale, {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(Date.UTC(year, month - 1, day));
}
