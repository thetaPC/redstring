/**
 * Tests for the screen's colors: every knob setting keeps text readable, the middle setting
 * is the screen's original look, and each step of either knob changes something.
 */
import { describe, expect, it } from 'vitest';
import config from '../../../redstring.config.json' with { type: 'json' };
import { contrastRatio, screenColors } from './screenColors.ts';

const { knobSteps, minTextContrast } = config.home;

/** Every setting the knobs can reach, as positions from 0 to 1. */
const EVERY_SETTING = Array.from({ length: knobSteps + 1 }, (_, contrast) =>
  Array.from({ length: knobSteps + 1 }, (_, brightness) => ({
    contrast: contrast / knobSteps,
    brightness: brightness / knobSteps,
  })),
).flat();

describe('screenColors', () => {
  it('keeps every piece of text at the minimum contrast, however the knobs are turned', () => {
    for (const knobs of EVERY_SETTING) {
      const colors = screenColors(knobs, minTextContrast);

      /* Text on the glass. */
      expect(contrastRatio(colors.glow, colors.glassCenter)).toBeGreaterThanOrEqual(
        minTextContrast,
      );
      expect(contrastRatio(colors.dim, colors.glassCenter)).toBeGreaterThanOrEqual(minTextContrast);
      /* A lit row's text (its date turns bright too), and the letter in the block cursor. */
      expect(contrastRatio(colors.glow, colors.lit)).toBeGreaterThanOrEqual(minTextContrast);
      expect(contrastRatio(colors.glassEdge, colors.glow)).toBeGreaterThanOrEqual(minTextContrast);
    }
  });

  it('turned all the way down, puts the dim text right at the minimum', () => {
    for (let brightness = 0; brightness <= knobSteps; brightness++) {
      const colors = screenColors(
        { contrast: 0, brightness: brightness / knobSteps },
        minTextContrast,
      );

      expect(contrastRatio(colors.dim, colors.glassCenter)).toBeLessThan(minTextContrast + 0.1);
    }
  });

  it('with both knobs in the middle, looks as the screen did before', () => {
    expect(screenColors({ contrast: 0.5, brightness: 0.5 }, minTextContrast)).toEqual({
      glassCenter: '#12261a',
      glassEdge: '#07110b',
      glow: '#80e99b',
      dim: '#57a870',
      lit: '#1d3a27',
    });
  });

  it('changes something at every step of either knob', () => {
    for (let fixed = 0; fixed <= knobSteps; fixed++) {
      for (let step = 1; step <= knobSteps; step++) {
        const at = (contrast: number, brightness: number) =>
          JSON.stringify(
            screenColors(
              { contrast: contrast / knobSteps, brightness: brightness / knobSteps },
              minTextContrast,
            ),
          );

        expect(at(step, fixed)).not.toBe(at(step - 1, fixed));
        expect(at(fixed, step)).not.toBe(at(fixed, step - 1));
      }
    }
  });

  it('turning contrast up raises the contrast, and brightness up lightens the glass', () => {
    const low = screenColors({ contrast: 0.2, brightness: 0.2 }, minTextContrast);
    const high = screenColors({ contrast: 0.8, brightness: 0.8 }, minTextContrast);

    expect(contrastRatio(high.glow, high.glassCenter)).toBeGreaterThan(
      contrastRatio(low.glow, low.glassCenter),
    );
    expect(contrastRatio(high.glassCenter, '#000000')).toBeGreaterThan(
      contrastRatio(low.glassCenter, '#000000'),
    );
  });

  it('treats a position outside 0 to 1 as the nearest end', () => {
    expect(screenColors({ contrast: -3, brightness: 7 }, minTextContrast)).toEqual(
      screenColors({ contrast: 0, brightness: 1 }, minTextContrast),
    );
  });
});
