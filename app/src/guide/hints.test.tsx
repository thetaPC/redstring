/**
 * @vitest-environment happy-dom
 *
 * Tests for the one-time tips: one at a time, each once (until shown again), none during a
 * tour, and none beside something off screen.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readSettings } from '../routes/settings.ts';
import { currentHint, dismissHint, HINTS, setTourOpen, showHint, showHintsAgain } from './hints.ts';

/** Something on the page, at a place in the window. */
function thing(left = 100, top = 100): Element {
  const element = document.createElement('button');

  element.getBoundingClientRect = () => new DOMRect(left, top, 80, 40);
  document.body.append(element);

  return element;
}

afterEach(() => {
  const shown = currentHint();

  if (shown) {
    dismissHint(shown.name);
  }

  setTourOpen(false);
  vi.restoreAllMocks();
  window.localStorage.clear();
  document.body.replaceChildren();
});

describe('showHint', () => {
  it('shows a tip beside its thing, with its words and side', () => {
    const anchor = thing();
    const { text, side } = HINTS['first-pick'];

    expect(showHint('first-pick', anchor)).toBe(true);
    expect(currentHint()).toEqual({ name: 'first-pick', anchor, text, side });
  });

  it('uses the phone words on a phone-sized screen', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);

    showHint('first-pick', thing());
    expect(currentHint()?.text).toBe(HINTS['first-pick'].phone?.text);
    dismissHint('first-pick');

    /* A tip with no phone variant keeps its own words and side. */
    showHint('went-back', thing());
    expect(currentHint()?.side).toBe(HINTS['went-back'].side);
    expect(currentHint()?.text).toBe(HINTS['went-back'].text);
  });

  it('takes other words for a variant of the moment', () => {
    showHint('first-flip', thing(), 'Every card is face up.');
    expect(currentHint()?.text).toBe('Every card is face up.');
  });

  it('shows one tip at a time', () => {
    showHint('first-flip', thing());
    expect(showHint('first-pick', thing())).toBe(false);
    expect(currentHint()?.name).toBe('first-flip');
  });

  it('shows each tip once', () => {
    showHint('first-open', thing());
    dismissHint('first-open');
    expect(readSettings().hintsSeen).toEqual(['first-open']);
    expect(showHint('first-open', thing())).toBe(false);
  });

  it('shows nothing during a tour, or beside nothing on screen', () => {
    setTourOpen(true);
    expect(showHint('went-back', thing())).toBe(false);
    setTourOpen(false);
    expect(showHint('went-back', null)).toBe(false);
    expect(showHint('went-back', thing(-500, 100))).toBe(false);
    expect(showHint('went-back', thing())).toBe(true);
  });
});

describe('dismissHint', () => {
  it('does nothing for a tip that is not showing, so it still shows later', () => {
    dismissHint('first-pick');
    expect(readSettings().hintsSeen).toEqual([]);
    expect(showHint('first-pick', thing())).toBe(true);
  });
});

describe('showHintsAgain', () => {
  it('brings back every tip seen', () => {
    showHint('first-open', thing());
    dismissHint('first-open');
    showHintsAgain();
    expect(readSettings().hintsSeen).toEqual([]);
    expect(showHint('first-open', thing())).toBe(true);
  });
});

describe('setTourOpen', () => {
  it('puts away a tip showing when a tour opens, without counting it seen', () => {
    showHint('went-back', thing());
    setTourOpen(true);
    expect(currentHint()).toBeNull();
    expect(readSettings().hintsSeen).toEqual([]);
  });
});
