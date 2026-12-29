/**
 * The colors of the home page's screen, worked out from where its two knobs are turned.
 *
 * Brightness sets how dark the glass is: turned up, the glass glows a little and the text
 * gets lighter with it. Contrast sets the contrast ratio between the text and the glass
 * (WCAG 2's ratio, from https://www.w3.org/TR/WCAG21/#dfn-contrast-ratio), so the knob's
 * lowest setting still keeps every piece of text at the minimum ratio. With both knobs in the
 * middle the screen looks as it did before the knobs worked.
 *
 * Framework-free, so it can be tested on its own.
 */

/** A color as red, green and blue, each from 0 to 255 (may be fractional). */
type Rgb = readonly [red: number, green: number, blue: number];

/** Where the two knobs are turned, each from 0 (all the way down) to 1 (all the way up). */
export interface KnobPositions {
  /** The contrast knob. */
  contrast: number;
  /** The brightness knob. */
  brightness: number;
}

/** The screen's colors, as CSS hex colors. */
export interface ScreenColors {
  /** The glass in the middle of the screen, where it's lightest. */
  glassCenter: string;
  /** The glass at its edges. */
  glassEdge: string;
  /** Most text: titles, the search box, the block cursor. */
  glow: string;
  /** Quieter text: dates, years, the details line, the placeholder. */
  dim: string;
  /** The background of the episode row under the mouse or focused. */
  lit: string;
}

/**
 * The glass at brightness 0, ½ and 1. The middle pair is the screen's original color; the
 * top end is held down so the brightest text can still stand out against it.
 */
const GLASS: { center: ThreePoints<Rgb>; edge: ThreePoints<Rgb> } = {
  center: [hex('#060d08'), hex('#12261a'), hex('#1b3624')],
  edge: [hex('#020503'), hex('#07110b'), hex('#0c1c12')],
};

/**
 * Each text color's contrast ratio with the glass's center at contrast ½ and 1, and the
 * phosphor color its path runs through (see {@link colorAtRatio}). At contrast 0 every
 * ratio is the minimum, for the dim text, or a fixed step above it. The ratios at ½ are the
 * screen's original ones (#7fe89a and #57a870 on #12261a).
 */
const TEXT = {
  glow: { phosphor: hex('#7fe89a'), middle: 10.56, top: 13, aboveMinimum: 2.5 },
  dim: { phosphor: hex('#57a870'), middle: 5.49, top: 7.5, aboveMinimum: 0 },
} as const;

/** How far the lit row's background goes from the glass toward the bright text (0 to 1). */
const LIT_SHARE = 0.1;

/**
 * Works out the screen's colors.
 *
 * @param knobs Where the knobs are turned.
 * @param minimumRatio The lowest contrast ratio any text may have with what's behind it
 *   (`home.minTextContrast` in redstring.config.json).
 */
export function screenColors(knobs: KnobPositions, minimumRatio: number): ScreenColors {
  const brightness = clampUnit(knobs.brightness);
  const contrast = clampUnit(knobs.contrast);
  /* The glass is rounded to whole channels first, and text rounded up (lighter), so the
     colors as written still have at least the ratio aimed for. */
  const center = rounded(colorAlong(GLASS.center, brightness), Math.round);
  const edge = rounded(colorAlong(GLASS.edge, brightness), Math.round);
  const ratioOf = (text: (typeof TEXT)[keyof typeof TEXT]) =>
    numberAlong([minimumRatio + text.aboveMinimum, text.middle, text.top], contrast);
  const glow = rounded(colorAtRatio(center, TEXT.glow.phosphor, ratioOf(TEXT.glow)), Math.ceil);
  const dim = rounded(colorAtRatio(center, TEXT.dim.phosphor, ratioOf(TEXT.dim)), Math.ceil);

  return {
    glassCenter: toHex(center),
    glassEdge: toHex(edge),
    glow: toHex(glow),
    dim: toHex(dim),
    lit: toHex(rounded(mix(center, glow, LIT_SHARE), Math.round)),
  };
}

/**
 * The color with the given contrast ratio against `glass`, found along a path that starts
 * at the glass, passes through `phosphor`, then a pale green, and ends at white, so text
 * stays green as long as it can. Every step along it is lighter, so the ratio only grows and
 * a binary search finds it. Past white the ratio can't be reached, and white is returned.
 */
function colorAtRatio(glass: Rgb, phosphor: Rgb, ratio: number): Rgb {
  const at = (distance: number): Rgb =>
    distance <= 1
      ? mix(glass, phosphor, distance)
      : distance <= 2
        ? mix(phosphor, PALE_GREEN, distance - 1)
        : mix(PALE_GREEN, WHITE, distance - 2);
  let low = 0;
  let high = 3;

  for (let round = 0; round < 40; round++) {
    const middle = (low + high) / 2;
    const tooDim = contrastRatio(at(middle), glass) < ratio;

    if (tooDim) {
      low = middle;
    } else {
      high = middle;
    }
  }

  return at(high);
}

/** The pale green text passes through on its way to white. */
const PALE_GREEN: Rgb = hex('#c6ffd3');

/** White. */
const WHITE: Rgb = [255, 255, 255];

/** WCAG 2's contrast ratio between two colors, from 1 (the same) to 21 (black and white). */
export function contrastRatio(first: Rgb | string, second: Rgb | string): number {
  const one = relativeLuminance(typeof first === 'string' ? hex(first) : first);
  const two = relativeLuminance(typeof second === 'string' ? hex(second) : second);

  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
}

/** WCAG 2's relative luminance of a color, from 0 (black) to 1 (white). */
function relativeLuminance(color: Rgb): number {
  const [red, green, blue] = color.map((channel) => {
    const share = channel / 255;

    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  }) as unknown as Rgb;

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Three values for 0, ½ and 1. */
type ThreePoints<T> = readonly [start: T, middle: T, end: T];

/** A number along three points spaced evenly from 0 to 1, in straight lines between them. */
function numberAlong([start, middle, end]: ThreePoints<number>, at: number): number {
  return at <= 0.5 ? start + (middle - start) * at * 2 : middle + (end - middle) * (at * 2 - 1);
}

/** A color along three points spaced evenly from 0 to 1, in straight lines between them. */
function colorAlong([start, middle, end]: ThreePoints<Rgb>, at: number): Rgb {
  return at <= 0.5 ? mix(start, middle, at * 2) : mix(middle, end, at * 2 - 1);
}

/** A color with each channel rounded to a whole number by `round` (Math.round or Math.ceil). */
function rounded(color: Rgb, round: (channel: number) => number): Rgb {
  return color.map((channel) => Math.min(255, round(channel))) as unknown as Rgb;
}

/** The color `share` of the way from `from` to `to`. */
function mix(from: Rgb, to: Rgb, share: number): Rgb {
  return [0, 1, 2].map(
    (channel) => from[channel]! + (to[channel]! - from[channel]!) * share,
  ) as unknown as Rgb;
}

/** Keeps a value between 0 and 1; anything that isn't a number counts as the middle. */
function clampUnit(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.5;
}

/** Reads a `#rrggbb` color. */
function hex(color: string): Rgb {
  return [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16)) as unknown as Rgb;
}

/** Writes a color, with whole-number channels, as `#rrggbb`. */
function toHex(color: Rgb): string {
  return `#${color.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}
