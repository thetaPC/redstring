/**
 * Tests for lengthWarning: when the player warns that cards may turn over at the wrong
 * moments, and which reason it gives.
 */
import { describe, expect, it } from 'vitest';
import { lengthWarning, type LengthWarningInput } from './lengthWarning.ts';

/** The main version: Spotify, 5530 s, playing at the length it was tagged at. */
const main: LengthWarningInput = {
  source: { kind: 'spotify', id: 'main', durationSec: 5530 },
  isMain: true,
  mainDurationSec: 5530,
  reportedDurationSec: 5530,
  toleranceSec: 2,
};

/** A YouTube video 134 s shorter than the main version, before anyone has lined it up. */
const shorterVideo: LengthWarningInput = {
  ...main,
  source: { kind: 'youtube', id: 'video', durationSec: 5396 },
  isMain: false,
  reportedDurationSec: 5396,
};

describe('lengthWarning', () => {
  it('stays quiet when the main version is the length it was tagged at', () => {
    expect(lengthWarning(main)).toBeNull();
  });

  it('stays quiet within the tolerance', () => {
    expect(lengthWarning({ ...main, reportedDurationSec: 5531.5 })).toBeNull();
  });

  it('stays quiet until the player reports a length', () => {
    expect(lengthWarning({ ...main, reportedDurationSec: Number.NaN })).toBeNull();
  });

  it('says the length changed when the main version comes back longer', () => {
    expect(lengthWarning({ ...main, reportedDurationSec: 5620 })).toBe('length-changed');
  });

  it('says another version of a different length is not lined up without anchors', () => {
    expect(lengthWarning(shorterVideo)).toBe('not-lined-up');
    /* Even before its player reports anything. */
    expect(lengthWarning({ ...shorterVideo, reportedDurationSec: Number.NaN })).toBe(
      'not-lined-up',
    );
  });

  it('takes another version of the same length without anchors as the same timing', () => {
    const sameLength = {
      ...shorterVideo,
      source: { ...shorterVideo.source, durationSec: 5530 },
      reportedDurationSec: 5530,
    };

    expect(lengthWarning(sameLength)).toBeNull();
  });

  it('compares an anchored version with its own length, in main-version time', () => {
    /* 10 s of extra intro: the player's 5406 s is 5396 s in main time. */
    const anchored: LengthWarningInput = {
      ...shorterVideo,
      source: {
        kind: 'youtube',
        id: 'video',
        durationSec: 5406,
        anchors: [{ main: 20, source: 30 }],
      },
      reportedDurationSec: 5396,
    };

    expect(lengthWarning(anchored)).toBeNull();
    expect(lengthWarning({ ...anchored, reportedDurationSec: 5480 })).toBe('length-changed');
  });
});
