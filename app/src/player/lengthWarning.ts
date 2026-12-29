/**
 * Decides whether the player should warn that cards may turn over at the wrong moments,
 * and why. Two things can put the board's timing off:
 *
 * - **Not lined up:** a version other than the main one, of a different length, that
 *   nobody has matched to the main version yet (it has no anchors). Without anchors its
 *   times are taken as the main version's, which can't be right if it's longer or shorter.
 * - **Length changed:** the player reports a length other than the one listed for this
 *   version in episode.json, so the recording changed after tagging (ads added, say).
 */
import type { Source } from '../data/types.generated.ts';
import { sourceToMain } from './sourceTime.ts';

/** Why the board's timing may be off, or `null` when there's nothing to warn about. */
export type LengthWarning = 'not-lined-up' | 'length-changed' | null;

/** What {@link lengthWarning} needs to know. */
export interface LengthWarningInput {
  /** The version playing. */
  source: Source;
  /** Whether it is the main version, the one cue times were measured on. */
  isMain: boolean;
  /** The main version's length in seconds (the episode's `durationSec`). */
  mainDurationSec: number;
  /**
   * The length the player reports, already in main-version time (as the anchored clock
   * gives it), or `NaN` while the player hasn't said yet.
   */
  reportedDurationSec: number;
  /** How many seconds either length may be off before it counts. */
  toleranceSec: number;
}

/**
 * Returns why the board's timing may be off for this version, if it may.
 *
 * @param input The version and the lengths to compare.
 */
export function lengthWarning(input: LengthWarningInput): LengthWarning {
  const { source, isMain, mainDurationSec, reportedDurationSec, toleranceSec } = input;
  /** Another version, a different length, and no anchors to map its times with. */
  const notLinedUp =
    !isMain &&
    !source.anchors?.length &&
    Math.abs(source.durationSec - mainDurationSec) > toleranceSec;
  const lengthReported = Number.isFinite(reportedDurationSec);
  /* The listed length, in the same main-version time the reported one is in. */
  const expected = sourceToMain(source.durationSec, source.anchors);
  const lengthChanged = Math.abs(reportedDurationSec - expected) > toleranceSec;

  if (notLinedUp) {
    return 'not-lined-up';
  }

  if (!lengthReported) {
    return null;
  }

  return lengthChanged ? 'length-changed' : null;
}
