/**
 * Tests for versionIndex: which version of an episode plays for the viewer's chosen player.
 */
import { describe, expect, it } from 'vitest';
import type { Source } from '../data/types.generated.ts';
import { versionIndex } from './versionIndex.ts';

/** An episode on Spotify (main) and YouTube. */
const both: Source[] = [
  { kind: 'spotify', id: 'episode', durationSec: 100 },
  { kind: 'youtube', id: 'video', durationSec: 100 },
];

describe('versionIndex', () => {
  it('plays the version on the chosen player', () => {
    expect(versionIndex(both, 'spotify')).toBe(0);
    expect(versionIndex(both, 'youtube')).toBe(1);
  });

  it("plays the main version when the episode isn't on the chosen player", () => {
    expect(versionIndex([both[0]!], 'youtube')).toBe(0);
  });

  it('plays the main version (0) for an episode with no versions', () => {
    expect(versionIndex([], 'youtube')).toBe(0);
  });
});
