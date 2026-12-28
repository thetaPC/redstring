/**
 * @vitest-environment happy-dom
 *
 * Tests for remembering which tours were seen: marking one seen once, and taking it again.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { readSettings } from '../routes/settings.ts';
import { markSeen, takeTourAgain } from './toursSeen.ts';

afterEach(() => window.localStorage.clear());

describe('toursSeen', () => {
  it('marks a tour seen once, however often it ends', () => {
    markSeen('home');
    markSeen('home');
    expect(readSettings().toursSeen).toEqual(['home']);
  });

  it('takes a tour out again, so it shows again', () => {
    markSeen('home');
    takeTourAgain('home');
    expect(readSettings().toursSeen).toEqual([]);
  });
});
