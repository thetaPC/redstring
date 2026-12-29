/**
 * @vitest-environment happy-dom
 *
 * Tests for a monitor knob: a slider read out with its value, stepped by a click, Space or
 * Enter (turning round at either end), and turned with the arrow keys, Home and End, which
 * stop at either end.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import config from '../../../redstring.config.json';
import { Knob } from './Knob.tsx';

afterEach(cleanup);

const { knobSteps } = config.home;

/** A knob that keeps its own step, starting at `start`. */
function TestKnob({ start }: { start: number }) {
  const [step, setStep] = useState(start);

  return (
    <Knob label="Screen contrast" step={step} onTurn={setStep}>
      <svg />
    </Knob>
  );
}

/** The knob as a screen reader finds it. */
const knob = () => screen.getByRole('slider', { name: 'Screen contrast' });

describe('Knob', () => {
  it('is a slider with its range and value', () => {
    render(<TestKnob start={5} />);
    expect(knob()).toHaveAttribute('aria-valuemin', '0');
    expect(knob()).toHaveAttribute('aria-valuemax', String(knobSteps));
    expect(knob()).toHaveAttribute('aria-valuenow', '5');
    expect(knob()).toHaveAttribute('aria-valuetext', `${Math.round((5 / knobSteps) * 100)}%`);
  });

  it('turns with the arrow keys, Home and End, and stops at either end', async () => {
    render(<TestKnob start={1} />);
    const user = userEvent.setup();

    await user.tab();
    expect(knob()).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowRight}');
    expect(knob()).toHaveAttribute('aria-valuenow', '3');
    await user.keyboard('{ArrowDown}{ArrowLeft}{ArrowLeft}{ArrowLeft}');
    expect(knob()).toHaveAttribute('aria-valuenow', '0');
    await user.keyboard('{End}{ArrowUp}');
    expect(knob()).toHaveAttribute('aria-valuenow', String(knobSteps));
    await user.keyboard('{Home}');
    expect(knob()).toHaveAttribute('aria-valuenow', '0');
  });

  it('steps with a click, Space or Enter, turning round at either end', async () => {
    render(<TestKnob start={knobSteps - 1} />);
    const user = userEvent.setup();

    await user.click(knob());
    expect(knob()).toHaveFocus();
    expect(knob()).toHaveAttribute('aria-valuenow', String(knobSteps));
    /* At the top, it comes back down a step at a time. */
    await user.keyboard(' ');
    expect(knob()).toHaveAttribute('aria-valuenow', String(knobSteps - 1));
    await user.keyboard('{Enter}');
    expect(knob()).toHaveAttribute('aria-valuenow', String(knobSteps - 2));
    /* Down at the bottom, it goes back up. */
    await user.keyboard('{Home}');
    await user.click(knob());
    expect(knob()).toHaveAttribute('aria-valuenow', '1');
  });
});
