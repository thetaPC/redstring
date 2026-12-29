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
  return formatIso(isoDate, locale, { dateStyle: 'long' });
}

/**
 * Formats only the month and two-digit day of an ISO date, for lists already grouped by year.
 *
 * @example formatMonthDay('2020-07-20', 'en-US') // 'Jul 20'
 * @param isoDate A date as stored in the data, `yyyy-mm-dd`.
 * @param locale A BCP 47 locale such as `en-US`, or `auto` for the browser's language.
 * @returns The formatted date, or `isoDate` unchanged if it isn't `yyyy-mm-dd`.
 */
export function formatMonthDay(isoDate: string, locale: string): string {
  return formatIso(isoDate, locale, { month: 'short', day: '2-digit' });
}

/**
 * Like {@link formatDate}, but with a two-digit day, as an old computer would show it.
 *
 * @example formatPaddedDate('2026-01-01', 'en-US') // 'January 01, 2026'
 * @param isoDate A date as stored in the data, `yyyy-mm-dd`.
 * @param locale A BCP 47 locale such as `en-US`, or `auto` for the browser's language.
 * @returns The formatted date, or `isoDate` unchanged if it isn't `yyyy-mm-dd`.
 */
export function formatPaddedDate(isoDate: string, locale: string): string {
  return formatIso(isoDate, locale, { year: 'numeric', month: 'long', day: '2-digit' });
}

/** Formats an ISO date in UTC with the given parts, or returns it unchanged if it isn't one. */
function formatIso(isoDate: string, locale: string, parts: Intl.DateTimeFormatOptions): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);

  if (!match) {
    return isoDate;
  }

  const [year, month, day] = match.slice(1).map(Number) as [number, number, number];

  return new Intl.DateTimeFormat(locale === 'auto' ? undefined : locale, {
    ...parts,
    timeZone: 'UTC',
  }).format(Date.UTC(year, month - 1, day));
}
