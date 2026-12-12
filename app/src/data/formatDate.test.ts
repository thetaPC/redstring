/** Tests for formatDate: the configured mm-dd-yyyy format and its edge cases. */
import { describe, expect, it } from 'vitest';
import config from '../../../redstring.config.json' with { type: 'json' };
import { formatDate } from './formatDate.ts';

describe('formatDate', () => {
  it('uses mm-dd-yyyy from the config', () => {
    expect(config.display.dateFormat).toBe('MM-DD-YYYY');
    expect(formatDate('2026-01-31', config.display.dateFormat)).toBe('01-31-2026');
  });

  it('supports other token orders', () => {
    expect(formatDate('2026-01-31', 'DD/MM/YYYY')).toBe('31/01/2026');
  });

  it('never shifts the day with the time zone', () => {
    expect(formatDate('2026-03-01', 'MM-DD-YYYY')).toBe('03-01-2026');
  });

  it('returns anything that is not yyyy-mm-dd unchanged', () => {
    expect(formatDate('Jan 31', 'MM-DD-YYYY')).toBe('Jan 31');
  });
});
