/**
 * @vitest-environment happy-dom
 *
 * Tests for the viewer's settings: defaults, saving, ignoring a broken saved entry, and
 * components updating when a setting changes.
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  readSettings,
  SETTINGS_KEY,
  updateSettings,
  useSettings,
} from './settings.ts';

afterEach(() => window.localStorage.clear());

describe('settings', () => {
  it('starts with the defaults', () => {
    expect(readSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('saves a change and reads it back', () => {
    updateSettings({ showKeyHints: true });
    expect(readSettings().showKeyHints).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(SETTINGS_KEY)!)).toEqual({ showKeyHints: true });
  });

  it('ignores a broken or wrong-typed saved entry', () => {
    window.localStorage.setItem(SETTINGS_KEY, '{not json');
    expect(readSettings()).toEqual(DEFAULT_SETTINGS);
    window.localStorage.setItem(SETTINGS_KEY, '{"showKeyHints":"no"}');
    expect(readSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('updates components when a setting changes', () => {
    const { result } = renderHook(() => useSettings());
    expect(result.current[0].showKeyHints).toBe(false);
    act(() => result.current[1]({ showKeyHints: true }));
    expect(result.current[0].showKeyHints).toBe(true);
  });
});
