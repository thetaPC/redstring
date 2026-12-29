/**
 * @vitest-environment happy-dom
 *
 * Tests for the timeline's ticks: one Tab stop, arrow keys between ticks, Enter and click
 * jumping to a tick's time.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CueTicks } from './CueTicks.tsx';

afterEach(cleanup);

/** Three items pinned at 10 s, 75 s and 130 s of a 200 s episode. */
const ticks = [
  { id: 'a', t: 10, title: 'First' },
  { id: 'b', t: 75, title: 'Second' },
  { id: 'c', t: 130, title: 'Third' },
];

describe('CueTicks', () => {
  it('is one Tab stop, moved through with the arrow keys, Home and End', async () => {
    render(<CueTicks ticks={ticks} durationSec={200} disabled={false} onSeek={vi.fn()} />);
    const user = userEvent.setup();

    await user.tab();
    expect(screen.getByRole('button', { name: '0:10, First' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: '1:15, Second' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('button', { name: '2:10, Third' })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('button', { name: '0:10, First' })).toHaveFocus();
    /* Only the current tick is a Tab stop. */
    await user.tab();
    expect(document.body).toHaveFocus();
  });

  it('jumps to a tick with Enter or a click', async () => {
    const onSeek = vi.fn();

    render(<CueTicks ticks={ticks} durationSec={200} disabled={false} onSeek={onSeek} />);
    const user = userEvent.setup();

    await user.tab();
    await user.keyboard('{ArrowRight}{Enter}');
    expect(onSeek).toHaveBeenLastCalledWith(75);
    await user.click(screen.getByRole('button', { name: '2:10, Third' }));
    expect(onSeek).toHaveBeenLastCalledWith(130);
  });
});
