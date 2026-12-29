/**
 * One of the monitor's knobs (contrast or brightness): a slider that turns in steps.
 *
 * A click, Space or Enter turns it one step: up until the top, then back down step by step
 * until the bottom, and so on, like turning a real knob to its stop and back. As on any slider
 * (https://www.w3.org/WAI/ARIA/apg/patterns/slider/), the Up or Right arrow key also turns it
 * up, the Down or Left arrow key turns it down, and Home and End go all the way. Its ridged grip turns, with a notch showing where it
 * points; the face and its symbol stay upright.
 */
import { useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import config from '../../../redstring.config.json';
import styles from './Knob.module.css';

/** Limits from `home` in redstring.config.json. */
const { knobSteps, knobTurnDegrees } = config.home;

/** Props for {@link Knob}. */
export interface KnobProps {
  /** What it sets, read out by screen readers, e.g. "Screen contrast". */
  label: string;
  /** Where it's turned, from 0 to `home.knobSteps`. */
  step: number;
  /** Called with the new step when the knob is turned (never with the same step). */
  onTurn: (step: number) => void;
  /** The symbol on its face. */
  children: ReactNode;
  /** Places it on the panel. */
  className?: string;
}

/** A monitor knob. */
export function Knob({ label, step, onTurn, children, className }: KnobProps) {
  /** Turns the knob to `next`, kept between 0 and `home.knobSteps`, if that's a different step. */
  const turnTo = (next: number) => {
    const clamped = Math.min(knobSteps, Math.max(0, next));

    if (clamped !== step) {
      onTurn(clamped);
    }
  };

  /** Which way a click turns it: up (1) or down (-1). It turns round at either end. */
  const [direction, setDirection] = useState<1 | -1>(1);

  /** One step the way it's going, turning round first if it's at the end. */
  const turnOnce = () => {
    const next = step + direction;
    const way = next < 0 || next > knobSteps ? (-direction as 1 | -1) : direction;

    setDirection(way);
    turnTo(step + way);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const pressesKnob = event.key === ' ' || event.key === 'Enter';

    if (pressesKnob) {
      /* Space would otherwise scroll the page. */
      event.preventDefault();
      turnOnce();

      return;
    }

    const next = {
      ArrowUp: step + 1,
      ArrowRight: step + 1,
      ArrowDown: step - 1,
      ArrowLeft: step - 1,
      Home: 0,
      End: knobSteps,
    }[event.key];

    if (next === undefined) {
      return;
    }

    event.preventDefault();
    turnTo(next);
  };

  const turn = (step / knobSteps - 0.5) * knobTurnDegrees;

  return (
    <span
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={knobSteps}
      aria-valuenow={step}
      aria-valuetext={`${Math.round((step / knobSteps) * 100)}%`}
      className={`${styles.knob} ${className ?? ''}`}
      style={{ '--turn': `${turn}deg` } as CSSProperties}
      onKeyDown={onKeyDown}
      onClick={turnOnce}
    >
      <span className={styles.grip} />
      <span className={styles.face} />
      {children}
    </span>
  );
}
