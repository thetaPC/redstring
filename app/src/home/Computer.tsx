/**
 * The home page's scene: an early-80s computer on a desk, seen from the chair in front of
 * it, with the evidence board out of focus on the wall behind. Whatever is passed as
 * children shows on the computer's screen.
 *
 * It's all drawn in CSS (Computer.module.css). The monitor's contrast and brightness knobs
 * work (Knob.tsx) and are saved with the viewer's other settings; the rest is decoration, so
 * screen readers skip it. On small windows the computer steps aside and the screen fills the
 * page, in the colors the knobs were last set to.
 */
import type { CSSProperties, ReactNode } from 'react';
import config from '../../../redstring.config.json';
import { useSettings } from '../routes/settings.ts';
import styles from './Computer.module.css';
import { Knob } from './Knob.tsx';
import { screenColors } from './screenColors.ts';

/** Props for {@link Computer}. */
export interface ComputerProps {
  /** What's on the screen. */
  children: ReactNode;
  /** What's written on the floppy disk in the first drive: the show the episodes are from. Its
   * door is open and the disk partway out, as on a real 5150 the label is hidden once it's shut. */
  disk: string;
}

/** A card on the blurred wall board: left, top, width, height (design pixels) and tilt (degrees). */
type WallCard = readonly [left: number, top: number, width: number, height: number, tilt: number];

/** The wall board's cards. */
const WALL_CARDS: readonly WallCard[] = [
  [66, 0, 124, 150, 3],
  [262, -20, 110, 130, 0],
  [466, 8, 146, 110, 0],
  [698, -14, 110, 138, -2],
  [898, 14, 124, 124, 2],
  [146, 204, 132, 118, 1],
  [614, 196, 146, 110, -3],
  [862, 212, 110, 116, 1],
];

/** Which wall cards are joined by string, by their place in {@link WALL_CARDS}. */
const WALL_STRINGS: readonly (readonly [from: number, to: number])[] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [2, 5],
  [6, 7],
];

/** Where a wall card's pin is. */
function pinOf([left, top, width]: WallCard) {
  return { left: left + width / 2, top: top + 10 };
}

/** A key: how many grid columns wide it is, and whether it's one of the darker keys. */
type Key = readonly [span: number, dark: boolean];

/** Several of the same key. */
const same = (count: number, key: Key): Key[] => Array.from({ length: count }, () => key);

/** The keyboard's three blocks: function keys, the main keys, and the number pad. */
const KEY_BLOCKS: readonly { name: 'functionKeys' | 'mainKeys' | 'numberPad'; keys: Key[] }[] = [
  { name: 'functionKeys', keys: same(10, [1, true]) },
  {
    name: 'mainKeys',
    keys: [
      ...[2, 3, 4, 5].flatMap((edge) => [
        [edge, true] as const,
        ...same(15 - edge, [2, false]),
        [edge, true] as const,
      ]),
      [5, true],
      [20, false],
      [5, true],
    ],
  },
  {
    name: 'numberPad',
    keys: [
      ...same(4, [1, true]),
      ...Array.from({ length: 4 }, () => [...same(3, [1, false]), [1, true] as const]).flat(),
    ],
  },
];

/** The contrast knob's symbol, as on old monitors: a circle, half filled. */
function ContrastSymbol() {
  return (
    <svg viewBox="-8 -8 16 16" aria-hidden="true">
      <circle r="6" fill="none" stroke="currentcolor" strokeWidth="1.6" />
      <path d="M0 -6 A6 6 0 0 0 0 6 Z" fill="currentcolor" />
    </svg>
  );
}

/** The brightness knob's symbol: a small sun. */
function BrightnessSymbol() {
  return (
    <svg viewBox="-8 -8 16 16" aria-hidden="true">
      <circle r="2.6" fill="none" stroke="currentcolor" strokeWidth="1.4" />
      {Array.from({ length: 8 }, (_, ray) => (
        <line
          key={ray}
          y1="-4.4"
          y2="-6.8"
          stroke="currentcolor"
          strokeWidth="1.4"
          strokeLinecap="round"
          transform={`rotate(${ray * 45})`}
        />
      ))}
    </svg>
  );
}

/** The computer on its desk, with `children` on the screen. */
export function Computer({ children, disk }: ComputerProps) {
  const [settings, updateSettings] = useSettings();
  const { knobSteps, minTextContrast } = config.home;
  const colors = screenColors(
    {
      contrast: settings.screenContrast / knobSteps,
      brightness: settings.screenBrightness / knobSteps,
    },
    minTextContrast,
  );
  const glassStyle = {
    '--glass-center': colors.glassCenter,
    '--glass-edge': colors.glassEdge,
    '--glow': colors.glow,
    '--dim': colors.dim,
    '--lit': colors.lit,
  } as CSSProperties;

  return (
    <div className={styles.room}>
      <div className={styles.wallBoard} aria-hidden="true">
        {WALL_CARDS.map(([left, top, width, height, tilt]) => (
          <span
            key={`${left} ${top}`}
            className={styles.wallCard}
            style={
              {
                '--left': left,
                '--top': top,
                '--width': width,
                '--height': height,
                '--tilt': tilt,
              } as CSSProperties
            }
          />
        ))}
        {WALL_STRINGS.map(([from, to]) => {
          const start = pinOf(WALL_CARDS[from]!);
          const end = pinOf(WALL_CARDS[to]!);
          const across = end.left - start.left;
          const down = end.top - start.top;
          const style = {
            '--left': start.left,
            '--top': start.top,
            '--width': Math.hypot(across, down),
            '--tilt': (Math.atan2(down, across) * 180) / Math.PI,
          };

          return (
            <span
              key={`${from} ${to}`}
              className={styles.wallString}
              style={style as CSSProperties}
            />
          );
        })}
      </div>
      <div className={styles.desk} aria-hidden="true" />

      <div className={styles.computer}>
        <div className={styles.unitTop} aria-hidden="true" />
        <div className={styles.unit} aria-hidden="true">
          <span className={`${styles.nameplate} ${styles.unitBadge}`}>Loose Ends 81</span>
          <span className={styles.vents} />
          <span className={styles.drives}>
            <span className={styles.drive}>
              <span className={styles.slot} />
              <span className={styles.gap} />
              <span className={`${styles.door} ${styles.open}`} />
              <span className={`${styles.driveLight} ${styles.reading}`} />
              <span className={styles.disk}>
                <span className={styles.diskLabel}>{disk}</span>
              </span>
            </span>
            <span className={styles.drive}>
              <span className={styles.slot} />
              <span className={styles.door} />
              <span className={styles.driveLight} />
            </span>
          </span>
        </div>
        <div className={styles.foot} aria-hidden="true" />

        <div className={styles.monitor}>
          <div className={styles.bezel}>
            <div className={styles.glass} style={glassStyle}>
              {children}
            </div>
          </div>
          <div className={styles.controls} data-tour="knobs">
            <span className={`${styles.nameplate} ${styles.monitorBadge}`} aria-hidden="true">
              Loose Ends <span className={styles.model}>81</span>
            </span>
            <Knob
              label="Screen contrast"
              step={settings.screenContrast}
              onTurn={(step) => updateSettings({ screenContrast: step })}
              className={styles.knobPlace}
            >
              <ContrastSymbol />
            </Knob>
            <Knob
              label="Screen brightness"
              step={settings.screenBrightness}
              onTurn={(step) => updateSettings({ screenBrightness: step })}
              className={styles.knobPlace}
            >
              <BrightnessSymbol />
            </Knob>
          </div>
        </div>

        <div className={styles.keyboard} aria-hidden="true">
          <div className={styles.keyboardTop}>
            {KEY_BLOCKS.map(({ name, keys }) => (
              <span key={name} className={`${styles.keys} ${styles[name]}`}>
                {keys.map(([span, dark], place) => (
                  <span
                    key={place}
                    className={dark ? `${styles.key} ${styles.darkKey}` : styles.key}
                    style={{ gridColumn: `span ${span}` }}
                  />
                ))}
              </span>
            ))}
          </div>
          <div className={styles.keyboardFront} />
        </div>
      </div>
    </div>
  );
}
