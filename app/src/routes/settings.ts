/**
 * The viewer's settings (whether to show keyboard hints, which version of an episode to play,
 * where the home page's monitor knobs are turned, which tours and tips they've seen, and the
 * editor's "Don't ask me again"), kept in the browser's
 * localStorage so they last between visits. Nothing is sent anywhere: the site has no
 * backend. Every part of the page that reads them updates when they change, including in
 * other tabs.
 */
import { useCallback, useSyncExternalStore } from 'react';
import config from '../../../redstring.config.json';
import type { Source } from '../data/types.generated.ts';

/** How many steps the monitor knobs turn through (`home.knobSteps`). */
const KNOB_STEPS = config.home.knobSteps;

/** The pages with a first-visit tour. */
export type TourName = 'home' | 'episode';

/** Every tour, to check saved `toursSeen` against. */
const TOUR_NAMES: readonly TourName[] = ['home', 'episode'];

/**
 * The one-time tips on an episode's board, each shown the first time something happens:
 * the first card turning over, the first card picked, the first card opened and the first
 * jump back.
 */
export type HintName = 'first-flip' | 'first-pick' | 'first-open' | 'went-back';

/** Every tip, to check saved `hintsSeen` against. */
export const HINT_NAMES: readonly HintName[] = [
  'first-flip',
  'first-pick',
  'first-open',
  'went-back',
];

/** Everything the viewer can set. */
export interface Settings {
  /**
   * Show the small key caps that name keyboard shortcuts (O to open, F to follow, the string
   * numbers). The keys work either way.
   */
  showKeyHints: boolean;
  /**
   * Which kind of player to play episodes on, where an episode has that version: the one
   * last picked in an episode's "Playing on" menu. Episodes without it play their main
   * version.
   */
  playOn: Source['kind'];
  /** The home page monitor's contrast knob, in steps from 0 to `home.knobSteps`. */
  screenContrast: number;
  /** The home page monitor's brightness knob, in steps from 0 to `home.knobSteps`. */
  screenBrightness: number;
  /**
   * The tours the viewer has finished or skipped, so each shows only once. Taking a tour
   * again takes its name out.
   */
  toursSeen: TourName[];
  /**
   * The tips the viewer has seen (dismissed, or moved on from), so each shows only once.
   * Taking the episode tour again brings them all back.
   */
  hintsSeen: HintName[];
  /**
   * In the editor (dev server only): ask before rejecting a pin also rejects the strings and
   * focus cues on its card. Turned off by "Don't ask me again", back on in "How it works".
   */
  askBeforeRejectingPin: boolean;
}

/**
 * Settings for someone who hasn't changed anything. Keyboard hints start off, so a first
 * visit isn't crowded with key caps; viewers who want them turn them on. Episodes play on
 * Spotify, where every episode is (early ones aren't on YouTube). The knobs start
 * halfway (rounded down if the steps are odd). No tour or tip has been seen yet. The editor
 * asks before a rejected pin takes its strings with it.
 */
export const DEFAULT_SETTINGS: Settings = {
  showKeyHints: false,
  playOn: 'spotify',
  screenContrast: Math.floor(KNOB_STEPS / 2),
  screenBrightness: Math.floor(KNOB_STEPS / 2),
  toursSeen: [],
  hintsSeen: [],
  askBeforeRejectingPin: true,
};

/** Every kind of player an episode can play on, to check a saved `playOn` against. */
const PLAYER_KINDS: readonly Source['kind'][] = ['spotify', 'youtube'];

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
  let saved: Partial<Settings> = {};

  try {
    raw = window.localStorage.getItem(SETTINGS_KEY);
  } catch {
    /* Storage can be blocked (private browsing, strict privacy settings): use the defaults. */
  }

  if (raw === cache.raw) {
    return cache.settings;
  }

  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    const isObject = typeof parsed === 'object' && parsed !== null;

    if (isObject) {
      saved = parsed as Partial<Settings>;
    }
  } catch {
    /* Not JSON: ignore it. */
  }

  const settings: Settings = {
    showKeyHints:
      typeof saved.showKeyHints === 'boolean' ? saved.showKeyHints : DEFAULT_SETTINGS.showKeyHints,
    playOn: PLAYER_KINDS.includes(saved.playOn as Source['kind'])
      ? (saved.playOn as Source['kind'])
      : DEFAULT_SETTINGS.playOn,
    screenContrast: knobStep(saved.screenContrast, DEFAULT_SETTINGS.screenContrast),
    screenBrightness: knobStep(saved.screenBrightness, DEFAULT_SETTINGS.screenBrightness),
    toursSeen: namesSeen(saved.toursSeen, TOUR_NAMES),
    hintsSeen: namesSeen(saved.hintsSeen, HINT_NAMES),
    askBeforeRejectingPin:
      typeof saved.askBeforeRejectingPin === 'boolean'
        ? saved.askBeforeRejectingPin
        : DEFAULT_SETTINGS.askBeforeRejectingPin,
  };

  cache = { raw, settings };

  return settings;
}

/** A saved knob step if it's a whole number of steps the knob can reach, or else `fallback`. */
function knobStep(saved: unknown, fallback: number): number {
  return Number.isInteger(saved) && (saved as number) >= 0 && (saved as number) <= KNOB_STEPS
    ? (saved as number)
    : fallback;
}

/**
 * The saved tours or tips that still exist, each once; anything that isn't a list counts as
 * none seen.
 *
 * @param saved What was saved.
 * @param names Every tour or tip there is.
 */
function namesSeen<Name extends string>(saved: unknown, names: readonly Name[]): Name[] {
  const isList = Array.isArray(saved);

  if (!isList) {
    return [];
  }

  return names.filter((name) => saved.includes(name));
}

/**
 * Changes some settings and saves them.
 *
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

  for (const listener of listeners) {
    listener();
  }
}

/** Subscribes to changes made in this tab and in other tabs. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === SETTINGS_KEY) {
      listener();
    }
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
