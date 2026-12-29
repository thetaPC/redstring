/**
 * @vitest-environment happy-dom
 *
 * Tests for the viewer's settings: defaults, saving, ignoring a broken saved entry, a player that doesn't exist, a knob
 * step out of range or a tour or tip that doesn't exist, and components updating when a setting changes.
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
import config from '../../../redstring.config.json';

afterEach(() => window.localStorage.clear());

describe('settings', () => {
  it('starts with the defaults', () => {
    expect(readSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('saves a change and reads it back', () => {
    updateSettings({ showKeyHints: true });
    expect(readSettings().showKeyHints).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(SETTINGS_KEY)!)).toEqual({
      ...DEFAULT_SETTINGS,
      showKeyHints: true,
    });
  });

  it('ignores a broken or wrong-typed saved entry', () => {
    window.localStorage.setItem(SETTINGS_KEY, '{not json');
    expect(readSettings()).toEqual(DEFAULT_SETTINGS);
    window.localStorage.setItem(SETTINGS_KEY, '{"showKeyHints":"no"}');
    expect(readSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('plays on Spotify at first, and keeps only a player that exists', () => {
    expect(readSettings().playOn).toBe('spotify');
    updateSettings({ playOn: 'youtube' });
    expect(readSettings().playOn).toBe('youtube');
    for (const kind of ['apple', '', 3, null]) {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ playOn: kind }));
      expect(readSettings().playOn).toBe('spotify');
    }
  });

  it('keeps a saved knob step only if the knob can reach it', () => {
    updateSettings({ screenContrast: 0, screenBrightness: config.home.knobSteps });
    expect(readSettings()).toMatchObject({
      screenContrast: 0,
      screenBrightness: config.home.knobSteps,
    });
    for (const step of [-1, config.home.knobSteps + 1, 2.5, '3', null]) {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ screenContrast: step }));
      expect(readSettings().screenContrast).toBe(DEFAULT_SETTINGS.screenContrast);
    }
  });

  it('keeps only the seen tours that exist, each once', () => {
    expect(readSettings().toursSeen).toEqual([]);
    updateSettings({ toursSeen: ['home'] });
    expect(readSettings().toursSeen).toEqual(['home']);
    window.localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ toursSeen: ['home', 'home', 'attic', 3] }),
    );
    expect(readSettings().toursSeen).toEqual(['home']);
    for (const saved of ['home', null, { home: true }]) {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ toursSeen: saved }));
      expect(readSettings().toursSeen).toEqual([]);
    }
  });

  it('keeps only the seen tips that exist, each once', () => {
    expect(readSettings().hintsSeen).toEqual([]);
    window.localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ hintsSeen: ['first-pick', 'first-pick', 'first-tab'] }),
    );
    expect(readSettings().hintsSeen).toEqual(['first-pick']);
  });

  it('updates components when a setting changes', () => {
    const { result } = renderHook(() => useSettings());

    expect(result.current[0].showKeyHints).toBe(false);
    act(() => result.current[1]({ showKeyHints: true }));
    expect(result.current[0].showKeyHints).toBe(true);
  });
});
