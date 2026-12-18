/**
 * The viewer's settings (for now, whether to show keyboard hints), kept in the browser's
 * localStorage so they last between visits. Nothing is sent anywhere: the site has no
 * backend. Every part of the page that reads them updates when they change, including in
 * other tabs.
 */
import { useCallback, useSyncExternalStore } from 'react';

/** Everything the viewer can set. */
export interface Settings {
  /**
   * Show the small key caps that name keyboard shortcuts (O to open, F to follow, the string
   * numbers). The keys work either way.
   */
  showKeyHints: boolean;
}

/**
 * Settings for someone who hasn't changed anything. Keyboard hints start off, so a first
 * visit isn't crowded with key caps; viewers who want them turn them on.
 */
export const DEFAULT_SETTINGS: Settings = { showKeyHints: false };

/** The localStorage key the settings are saved under. */
export const SETTINGS_KEY = 'redstring:settings';

/** Called whenever the settings change in this tab. */
const listeners = new Set<() => void>();

/** The last settings read, and the text they were read from, so unchanged reads return the same object. */
let cache: { raw: string | null; settings: Settings } = { raw: null, settings: DEFAULT_SETTINGS };

/**
 * Reads the saved settings. Anything missing, unreadable or of the wrong kind falls back to
 * its default, so a stale or hand-edited entry can't break the page.
 */
export function readSettings(): Settings {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(SETTINGS_KEY);
  } catch {
    /* Storage can be blocked (private browsing, strict privacy settings): use the defaults. */
  }
  if (raw === cache.raw) return cache.settings;
  let saved: Partial<Settings> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === 'object') saved = parsed as Partial<Settings>;
  } catch {
    /* Not JSON: ignore it. */
  }
  const settings: Settings = {
    showKeyHints:
      typeof saved.showKeyHints === 'boolean' ? saved.showKeyHints : DEFAULT_SETTINGS.showKeyHints,
  };
  cache = { raw, settings };
  return settings;
}

/**
 * Changes some settings and saves them.
 * @param change The settings to change; the rest stay as they are.
 */
export function updateSettings(change: Partial<Settings>): void {
  const next = { ...readSettings(), ...change };
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    /* Can't save: the change still applies until the page is reloaded. */
    cache = { raw: cache.raw, settings: next };
  }
  for (const listener of listeners) listener();
}

/** Subscribes to changes made in this tab and in other tabs. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === SETTINGS_KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * The current settings, and a function to change them. Components using it re-render when
 * the settings change.
 */
export function useSettings(): [Settings, (change: Partial<Settings>) => void] {
  const settings = useSyncExternalStore(subscribe, readSettings, () => DEFAULT_SETTINGS);
  const update = useCallback((change: Partial<Settings>) => updateSettings(change), []);
  return [settings, update];
}
