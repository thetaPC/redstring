/** Tests for formatDate: the configured long US format, other locales, and edge cases. */
import { describe, expect, it } from 'vitest';
import config from '../../../redstring.config.json' with { type: 'json' };
import { formatDate } from './formatDate.ts';

describe('formatDate', () => {
  it('writes dates out as "July 20, 2020" with the configured locale', () => {
    expect(config.display.dateLocale).toBe('en-US');
    expect(formatDate('2020-07-20', config.display.dateLocale)).toBe('July 20, 2020');
  });

  it('follows other locales, ready for localization', () => {
    expect(formatDate('2020-07-20', 'en-GB')).toBe('20 July 2020');
    expect(formatDate('2020-07-20', 'fr-FR')).toBe('20 juillet 2020');
    expect(formatDate('2020-07-20', 'auto')).toMatch(/2020/);
  });

  it('never shifts the day with the time zone', () => {
    expect(formatDate('2026-03-01', 'en-US')).toBe('March 1, 2026');
    expect(formatDate('2025-12-31', 'en-US')).toBe('December 31, 2025');
  });

  it('returns anything that is not yyyy-mm-dd unchanged', () => {
    expect(formatDate('Jan 31', 'en-US')).toBe('Jan 31');
  });
});
