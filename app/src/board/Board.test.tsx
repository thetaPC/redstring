/**
 * @vitest-environment happy-dom
 *
 * Tests for the board as a user meets it: what is on the board at a given moment, face-down
 * cards for what's still to come, the keyboard order of the cards, highlights, the lightbox with credit and source, strings,
 * and the screen-reader announcement. Runs in happy-dom, a simulated browser.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import type { Cue, Episode, Evidence } from '../data/types.generated.ts';
import { boardStateAt, createTimeline } from '../player/cueEngine.ts';
import config from '../../../redstring.config.json';
import { Board } from './Board.tsx';

afterEach(cleanup);

/** A small episode with no playable source. */
const episode: Episode = {
  slug: 'test-case',
  title: 'Test case',
  publishedAt: '2024-05-01',
  durationSec: 100,
  sources: [],
  status: 'reviewed',
  contributors: ['someone'],
  board: { width: 2000, height: 1200 },
};

/** A photo with full credit, and a note card. */
const evidence: Evidence[] = [
  {
    id: 'tent',
    type: 'photo',
    title: 'The tent',
    alt: 'A collapsed tent in snow',
    src: 'img/tent.webp',
    credit: 'Wikimedia Commons',
    license: 'Public domain',
    sourceUrl: 'https://example.com/tent',
    board: { x: 100, y: 100, rotate: -3 },
  },
  {
    id: 'theory',
    type: 'note',
    title: 'Cut from inside?',
    caption: 'The tent was cut open from the inside.',
    board: { x: 600, y: 300 },
  },
];

/** Pin the note first, then the photo; highlight the photo; connect them. */
const cues: Cue[] = [
  { id: 'c1', t: 10, action: 'pin', evidence: 'theory', reviewed: true },
  { id: 'c2', t: 20, action: 'pin', evidence: 'tent', reviewed: true },
  { id: 'c3', t: 21, action: 'highlight', evidence: 'tent', duration: 5, reviewed: true },
  {
    id: 'c4',
    t: 30,
    action: 'connect',
    from: 'tent',
    to: 'theory',
    label: 'inside',
    reviewed: false,
  },
];

const timeline = createTimeline(cues, { defaultHighlightDurationSec: 6 });

/** Renders the board as it looks at time `t`. */
function renderAt(t: number) {
  return render(
    <Board
      episode={episode}
      evidence={evidence}
      imageUrl={(src) => `/assets/${src}`}
      state={boardStateAt(timeline, t)}
      allPinned={boardStateAt(timeline, Infinity).pinned}
    />,
  );
}

/** The evidence cards on screen, in DOM (and therefore Tab) order. */
const cards = () => screen.queryAllByRole('button').filter((b) => b.id.startsWith('card-'));

describe('Board', () => {
  it('starts with every card face down, giving nothing away (spoiler-safe)', () => {
    const { container } = renderAt(0);
    expect(cards()).toEqual([]);
    expect(screen.getAllByTestId('hidden-card')).toHaveLength(2);
    expect(container).not.toHaveTextContent(/tent|Cut from inside/i);
    expect(container.querySelector('img')).toBeNull();
  });

  it('keeps face-down cards away from the keyboard and screen readers', async () => {
    renderAt(0);
    for (const card of screen.getAllByTestId('hidden-card')) {
      expect(card).toHaveAttribute('aria-hidden', 'true');
    }
    await userEvent.setup().tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fit board' }));
  });

  it('turns over only the items pinned so far', () => {
    renderAt(15);
    expect(cards().map((c) => c.id)).toEqual(['card-theory']);
    expect(screen.getAllByTestId('hidden-card')).toHaveLength(1);
  });

  it('turns the same card over in place when its item is pinned', async () => {
    const { rerender } = renderAt(15);
    const faceDown = screen.getByTestId('hidden-card');
    expect(within(faceDown).getByText('?')).toBeInTheDocument();
    rerender(
      <Board
        episode={episode}
        evidence={evidence}
        imageUrl={(src) => `/assets/${src}`}
        state={boardStateAt(timeline, 20)}
        allPinned={boardStateAt(timeline, Infinity).pinned}
      />,
    );
    expect(screen.queryAllByTestId('hidden-card')).toHaveLength(0);
    /* The face appears once the pin is out and the card is edge-on. */
    expect(within(faceDown).queryByRole('button')).toBeNull();
    expect(
      await within(faceDown).findByRole('button', { name: 'The tent' }, { timeout: 3000 }),
    ).toBeInTheDocument();
  });

  it('orders cards by when they were pinned, for keyboard navigation', async () => {
    renderAt(Infinity);
    expect(cards().map((c) => c.id)).toEqual(['card-theory', 'card-tent']);
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement?.id).toBe('card-theory');
    await user.tab();
    expect(document.activeElement?.id).toBe('card-tent');
  });

  it('marks a highlighted card and invites a click', () => {
    renderAt(22);
    const tent = screen.getByRole('button', { name: /The tent \(being shown now/ });
    expect(tent.className).toMatch(/highlighted/);
    expect(screen.getByText('Click to view')).toBeInTheDocument();
  });

  it('announces highlights to screen readers', () => {
    renderAt(22);
    expect(screen.getByText('Now showing: The tent')).toBeInTheDocument();
  });

  it('stops highlighting when the highlight ends', () => {
    renderAt(27);
    expect(screen.queryByText('Click to view')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'The tent' })).toBeInTheDocument();
  });

  it('shows images with alt text, and notes with their caption', () => {
    renderAt(Infinity);
    expect(screen.getByAltText('A collapsed tent in snow')).toHaveAttribute(
      'src',
      '/assets/img/tent.webp',
    );
    expect(screen.getByText('The tent was cut open from the inside.')).toBeInTheDocument();
  });

  it('opens a lightbox with the credit, license and a source link', async () => {
    renderAt(Infinity);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'The tent' }));

    const dialog = screen.getByRole('dialog', { name: 'The tent' });
    expect(within(dialog).getByText(/Wikimedia Commons · Public domain/)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Source' })).toHaveAttribute(
      'href',
      'https://example.com/tent',
    );

    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('draws strings once both ends are pinned, and marks unverified ones', () => {
    const { container, unmount } = renderAt(25);
    expect(container.querySelectorAll('path')).toHaveLength(0);
    unmount();

    const later = renderAt(30);
    const paths = later.container.querySelectorAll('path');
    expect(paths).toHaveLength(1);
    expect(paths[0]!.getAttribute('class')).toMatch(/unverified/);
    expect(screen.getByText('inside').className).toMatch(/stringLabel/);
  });

  it('draws a pushpin for every card, face up or face down', () => {
    const pinHeads = (container: HTMLElement) => container.querySelectorAll('g[class*="pinHead"]');
    expect(pinHeads(renderAt(0).container)).toHaveLength(2);
    cleanup();
    expect(pinHeads(renderAt(Infinity).container)).toHaveLength(2);
  });

  it('sizes each card by its type, face up or face down', () => {
    const { container } = renderAt(15);
    const note = screen.getByRole('button', { name: 'Cut from inside?' });
    const noteSlot = note.closest<HTMLElement>('[class*="cardSlot"]')!;
    expect(noteSlot.style.width).toBe(`${config.board.cardSizes.note.width}px`);
    const hidden = within(container).getByTestId('hidden-card');
    expect(hidden.style.width).toBe(`${config.board.cardSizes.photo.width}px`);
    expect(hidden.style.height).toBe(`${config.board.cardSizes.photo.height}px`);
  });

  it('has a fit-board button', () => {
    renderAt(0);
    expect(screen.getByRole('button', { name: 'Fit board' })).toBeInTheDocument();
  });
});
