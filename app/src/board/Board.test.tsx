/**
 * @vitest-environment happy-dom
 *
 * Tests for the board as a user meets it: what is on the board at a given moment, face-down
 * cards for what's still to come, the keyboard order of the cards, the lightbox with credit and source, strings,
 * and the screen-reader announcement. Runs in happy-dom, a simulated browser.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

/** Pin the note first, then the photo; connect them. */
const cues: Cue[] = [
  { id: 'c1', t: 10, action: 'pin', evidence: 'theory', reviewed: true },
  { id: 'c2', t: 20, action: 'pin', evidence: 'tent', reviewed: true },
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

const timeline = createTimeline(cues);

/** The visible strings (each string also has an invisible, wider copy for clicking). */
const STRINGS = '[data-testid="string"]';

/**
 * Renders the board as it looks at time `t`.
 *
 * @param t The episode time, or `Infinity` for the whole board.
 * @param phoneLayout True for the phone layout.
 */
function renderAt(t: number, phoneLayout = false) {
  return render(
    <Board
      episode={episode}
      evidence={evidence}
      imageUrl={(src) => `/assets/${src}`}
      state={boardStateAt(timeline, t)}
      allPinned={boardStateAt(timeline, Infinity).pinned}
      phoneLayout={phoneLayout}
    />,
  );
}

/** The evidence cards on screen, in DOM (and therefore Tab) order. */
const cards = () => screen.queryAllByRole('button').filter((b) => b.id.startsWith('card-'));

/** Opens an item's lightbox the way a viewer does: pick its card, then click it again. */
async function openCard(user: ReturnType<typeof userEvent.setup>, name: string) {
  const card = screen.getByRole('button', { name });

  await user.click(card);
  await user.click(card);
}

/** The slot around a card, which carries its flag, glow or fade. */
const slot = (name: string) => screen.getByRole('button', { name }).closest('[class*="cardSlot"]')!;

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

  it('orders cards the way the board reads, top row first, for keyboard navigation', async () => {
    /* The theory note was pinned first, but the tent sits higher up, so it comes first. */
    renderAt(Infinity);
    expect(cards().map((c) => c.id)).toEqual(['card-tent', 'card-theory']);
    const user = userEvent.setup();

    await user.tab();
    expect(document.activeElement?.id).toBe('card-tent');
    await user.tab();
    expect(document.activeElement?.id).toBe('card-theory');
  });

  it('picks a card reached with Tab, and only that one', async () => {
    renderAt(Infinity);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'The tent' }));
    await user.tab();
    expect(document.activeElement?.id).toBe('card-theory');
    expect(slot('Cut from inside?').className).toMatch(/selectedCard/);
    expect(slot('The tent').className).not.toMatch(/selectedCard/);
  });

  it('announces each newly pinned item to screen readers', () => {
    renderAt(22);
    expect(screen.getByText('Pinned: The tent')).toBeInTheDocument();
  });

  it('announces nothing in free-explore mode', () => {
    renderAt(Infinity);
    expect(screen.queryByText(/^Pinned:/)).not.toBeInTheDocument();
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

    await openCard(user, 'The tent');

    const dialog = screen.getByRole('dialog', { name: 'The tent' });

    expect(within(dialog).getByText(/Wikimedia Commons · Public domain/)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Source' })).toHaveAttribute(
      'href',
      'https://example.com/tent',
    );

    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("doesn't zoom the board while the lightbox is open", async () => {
    const { container } = renderAt(Infinity);
    /** Sends a wheel event at an element; returns true if something took it over. */
    const wheel = (target: Element, init: WheelEventInit) => {
      const event = new WheelEvent('wheel', {
        deltaY: -100,
        bubbles: true,
        cancelable: true,
        ...init,
      });

      /* happy-dom ignores modifier keys in a WheelEvent's options, so set it directly. */
      Object.defineProperty(event, 'ctrlKey', { value: init.ctrlKey ?? false });
      target.dispatchEvent(event);

      return event.defaultPrevented;
    };

    /* Before: scrolling over the board zooms it. */
    expect(wheel(container.firstElementChild!, {})).toBe(true);

    await openCard(userEvent.setup(), 'The tent');
    const dialog = screen.getByRole('dialog');

    /* Scrolling is left to the lightbox, and a trackpad pinch doesn't zoom the page either. */
    expect(wheel(dialog, {})).toBe(false);
    expect(wheel(dialog, { ctrlKey: true })).toBe(true);
  });

  it('links to a GitHub issue about the item, with the time when following playback', async () => {
    renderAt(22);
    const user = userEvent.setup();

    await openCard(user, 'The tent');

    const report = within(screen.getByRole('dialog')).getByRole('link', {
      name: 'Report a problem',
    });
    const url = new URL(report.getAttribute('href')!);

    expect(`${url.origin}${url.pathname}`).toBe(config.repo.newIssueUrl);
    expect(url.searchParams.get('template')).toBe(config.repo.evidenceIssueTemplate);
    expect(url.searchParams.get('evidence')).toBe('tent');
    expect(url.searchParams.get('time')).toBe('0:22');
  });

  it("says so when the episode hasn't been tagged yet", () => {
    render(
      <Board
        episode={episode}
        evidence={[]}
        imageUrl={() => undefined}
        state={boardStateAt(createTimeline([]), 0)}
        allPinned={[]}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('No evidence on this board yet');
  });

  it('shows no "not tagged" note when there are cards', () => {
    renderAt(0);
    expect(screen.queryByText(/No evidence on this board yet/)).toBeNull();
  });

  it('draws strings once both ends are pinned, and marks unverified ones', () => {
    const { container, unmount } = renderAt(25);

    expect(container.querySelectorAll(STRINGS)).toHaveLength(0);
    unmount();

    const later = renderAt(30);
    const paths = later.container.querySelectorAll(STRINGS);

    expect(paths).toHaveLength(1);
    expect(paths[0]!.getAttribute('class')).toMatch(/unverified/);
  });

  it('keeps string labels hidden until their string is selected', async () => {
    renderAt(Infinity);
    expect(screen.queryByText('inside')).toBeNull();
    await userEvent.setup().click(screen.getByTestId('string-hit'));
    expect(screen.getByText('inside').className).toMatch(/stringLabel/);
  });

  it('picks out a selected string: bold string, ringed ends, the rest faded', async () => {
    const { container } = renderAt(Infinity);
    const user = userEvent.setup();

    await user.click(screen.getByTestId('string-hit'));
    expect(container.querySelector(STRINGS)!.getAttribute('class')).toMatch(/selected/);
    expect(slot('The tent').className).toMatch(/linked/);
    expect(slot('Cut from inside?').className).toMatch(/linked/);

    /* Clicking the string again clears the selection. */
    await user.click(screen.getByTestId('string-hit'));
    expect(container.querySelector(STRINGS)!.getAttribute('class')).not.toMatch(/selected/);
    expect(slot('The tent').className).not.toMatch(/linked/);
  });

  it('clears the selected string with its label, Esc, or a click on bare cork', async () => {
    const { container } = renderAt(Infinity);
    const user = userEvent.setup();
    const hit = screen.getByTestId('string-hit');
    const isSelected = () =>
      /selected/.test(container.querySelector(STRINGS)!.getAttribute('class')!);

    await user.click(hit);
    await user.click(screen.getByText('inside'));
    expect(isSelected()).toBe(false);

    await user.click(hit);
    await user.keyboard('{Escape}');
    expect(isSelected()).toBe(false);

    await user.click(hit);
    await user.click(container.querySelector('[class*="surfaceContent"]')!);
    expect(isSelected()).toBe(false);
  });

  it("numbers cards in the order the episode brings them up, only once they're face up", () => {
    /* At 10 s only the note is up. It sits after the photo on the board but comes up first. */
    const { container, unmount } = renderAt(10);
    const flags = () => [...container.querySelectorAll('[class*="flagNumber"]')];

    expect(flags().map((flag) => flag.textContent)).toEqual(['1']);
    unmount();

    renderAt(Infinity);
    expect(screen.getByRole('button', { name: 'Cut from inside?' })).toHaveAccessibleDescription(
      'Evidence number 1',
    );
    expect(screen.getByRole('button', { name: 'The tent' })).toHaveAccessibleDescription(
      'Evidence number 2',
    );
  });

  it('carries on tabbing from a click on bare cork, skipping face-down cards', async () => {
    /* Nothing is laid out in the simulated browser, so a click lands before the first card. */
    const clickCork = (container: HTMLElement) =>
      user.click(container.querySelector('[class*="surfaceContent"]')!);
    const user = userEvent.setup();
    const { container, unmount } = renderAt(Infinity);

    await user.click(screen.getByRole('button', { name: 'Cut from inside?' }));
    await clickCork(container);
    await user.tab();
    expect(screen.getByRole('button', { name: 'The tent' })).toHaveFocus();
    /* The place it marked is no longer focusable. */
    expect(container.querySelector('[class*="cardSlot"][tabindex]')).toBeNull();
    unmount();

    /* At 10 s the tent, first on the board, is still face down. */
    const early = renderAt(10);

    await clickCork(early.container);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Cut from inside?' })).toHaveFocus();
  });

  it('lets go of the card, flag and all, on a click on bare cork', async () => {
    const { container } = renderAt(Infinity);
    const user = userEvent.setup();
    const card = screen.getByRole('button', { name: 'The tent' });

    await user.click(card);
    expect(card).toHaveFocus();
    expect(slot('The tent').getAttribute('class')).toMatch(/selectedCard/);

    await user.click(container.querySelector('[class*="surfaceContent"]')!);
    expect(card).not.toHaveFocus();
    expect(slot('The tent').getAttribute('class')).not.toMatch(/selectedCard/);
  });

  it("shows the lightbox's text one tab at a time, About first", async () => {
    const withCaption = evidence.map((item) =>
      item.id === 'tent' ? { ...item, caption: 'Found by the search party.' } : item,
    );

    render(
      <Board
        episode={episode}
        evidence={withCaption}
        imageUrl={(src) => `/assets/${src}`}
        state={boardStateAt(timeline, Infinity)}
        allPinned={boardStateAt(timeline, Infinity).pinned}
        pinTimes={new Map([['tent', 20]])}
        onJump={vi.fn()}
      />,
    );
    const user = userEvent.setup();

    await openCard(user, 'The tent');
    const dialog = within(screen.getByRole('dialog'));
    const tab = (name: string) => dialog.getByRole('tab', { name });

    expect(dialog.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'About',
      'Episode',
      'Source',
    ]);
    expect(tab('About')).toHaveAttribute('aria-selected', 'true');
    expect(dialog.getByRole('tabpanel')).toHaveTextContent('Found by the search party.');
    /* The other parts are laid out, for the section's height, but hidden and out of reach. */
    expect(dialog.getByText(/Comes up at/).closest('[role=tabpanel]')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(dialog.queryByRole('button', { name: 'Jump to 0:20' })).toBeNull();

    await user.click(tab('Source'));
    expect(dialog.getByRole('tabpanel')).toHaveTextContent(/Wikimedia Commons · Public domain/);

    /* The arrow keys move between tabs, wrapping round. */
    tab('Source').focus();
    await user.keyboard('{ArrowRight}');
    expect(tab('About')).toHaveFocus();
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(tab('Episode')).toHaveFocus();
    expect(dialog.getByRole('tabpanel')).toHaveTextContent(/Comes up at 0:20/);
    /* Only the picked tab is a Tab stop. */
    expect(dialog.getAllByRole('tab').map((t) => t.tabIndex)).toEqual([-1, 0, -1]);

    /* Opened again, it starts on About. */
    await user.click(dialog.getByRole('button', { name: 'Close' }));
    await openCard(user, 'The tent');
    expect(within(screen.getByRole('dialog')).getByRole('tab', { name: 'About' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it("shows the open item's strings in the lightbox, numbered; a number picks one, F follows it", async () => {
    const { container } = renderAt(Infinity);
    const user = userEvent.setup();

    await openCard(user, 'The tent');
    /** Queries inside the lightbox only: the board's string numbers are still behind it. */
    const inDialog = () => within(screen.getByRole('dialog'));

    /* Closed tags say where the string leads, with its number, but not its label. */
    const tag = inDialog().getByRole('button', { name: 'String 1, to Cut from inside?' });

    expect(tag).toHaveAttribute('aria-keyshortcuts', '1');
    expect(within(tag).getByText('1')).toBeInTheDocument();
    expect(within(tag).queryByText('inside')).toBeNull();

    /* Its number picks it: the label shows, with an F key cap. */
    await user.keyboard('1');
    const picked = screen.getByRole('button', {
      name: 'Follow string 1 to Cut from inside?: inside',
    });

    expect(picked).toHaveAttribute('aria-keyshortcuts', '1 F');
    expect(within(picked).getByText('inside')).toBeInTheDocument();

    await user.keyboard('f');
    expect(screen.getByRole('dialog', { name: 'Cut from inside?' })).toBeInTheDocument();
    /* The string followed is picked out on the board too. */
    expect(container.querySelector(STRINGS)!.getAttribute('class')).toMatch(/selected/);
    /* And from the other end, the same string leads back. */
    expect(inDialog().getByRole('button', { name: 'String 1, to The tent' })).toBeInTheDocument();
  });

  it('says in the lightbox when the item comes up, and jumps there', async () => {
    const onJump = vi.fn();

    render(
      <Board
        episode={episode}
        evidence={evidence}
        imageUrl={(src) => `/assets/${src}`}
        state={boardStateAt(timeline, Infinity)}
        allPinned={boardStateAt(timeline, Infinity).pinned}
        pinTimes={new Map([['tent', 20]])}
        onJump={onJump}
      />,
    );
    const user = userEvent.setup();

    await openCard(user, 'The tent');
    expect(screen.getByText(/Comes up at/)).toHaveTextContent('Evidence 2 · Comes up at 0:20');
    await user.click(screen.getByRole('button', { name: 'Jump to 0:20' }));
    expect(onJump).toHaveBeenCalledWith(20);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows a note in the lightbox as the note itself, with its title once', async () => {
    renderAt(Infinity);
    const user = userEvent.setup();

    await openCard(user, 'Cut from inside?');
    const dialog = screen.getByRole('dialog', { name: 'Cut from inside?' });

    expect(within(dialog).getAllByText('Cut from inside?')).toHaveLength(2);
    /* One is the note's own handwriting; the heading is kept for screen readers only. */
    expect(within(dialog).getByRole('heading').className).toMatch(/visuallyHidden/);
  });

  it('keeps Tab inside the lightbox, wrapping from the last control to the first', async () => {
    renderAt(Infinity);
    const user = userEvent.setup();

    await openCard(user, 'The tent');
    const dialog = screen.getByRole('dialog');
    const close = within(dialog).getByRole('button', { name: 'Close' });

    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    const last = document.activeElement;

    expect(dialog).toContainElement(last as HTMLElement);
    expect(last).not.toBe(close);
    await user.tab();
    expect(close).toHaveFocus();
  });

  it('forgets the picked lightbox string when the lightbox closes', async () => {
    renderAt(Infinity);
    const user = userEvent.setup();

    await openCard(user, 'The tent');
    await user.keyboard('1');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.click(screen.getByRole('button', { name: 'The tent' }));
    const tag = within(screen.getByRole('dialog')).getByRole('button', {
      name: 'String 1, to Cut from inside?',
    });

    expect(tag).toHaveAttribute('aria-expanded', 'false');
  });

  it('drops the picked lightbox string with Esc, and only then closes', async () => {
    renderAt(Infinity);
    const user = userEvent.setup();

    await openCard(user, 'The tent');
    await user.keyboard('1');
    await user.keyboard('{Escape}');
    const tag = within(screen.getByRole('dialog')).getByRole('button', {
      name: 'String 1, to Cut from inside?',
    });

    expect(tag).toHaveAttribute('aria-expanded', 'false');
  });

  it('follows a lightbox string with a second click on its tag', async () => {
    renderAt(Infinity);
    const user = userEvent.setup();

    await openCard(user, 'The tent');
    /** Queries inside the lightbox only: the board's string numbers are still behind it. */
    const inDialog = () => within(screen.getByRole('dialog'));

    await user.click(inDialog().getByRole('button', { name: 'String 1, to Cut from inside?' }));
    await user.click(
      screen.getByRole('button', { name: 'Follow string 1 to Cut from inside?: inside' }),
    );
    expect(screen.getByRole('dialog', { name: 'Cut from inside?' })).toBeInTheDocument();
  });

  it('picks a card: its strings numbered, a glow on what they lead to, and an Open tag', async () => {
    const { container } = renderAt(Infinity);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'The tent' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(slot('The tent').className).toMatch(/selectedCard/);
    expect(slot('Cut from inside?').className).toMatch(/linked/);
    expect(container.querySelector(STRINGS)!.getAttribute('class')).toMatch(/selected/);
    /* Each string gets a number; labels stay hidden until a string is picked. */
    const number = screen.getByRole('button', { name: 'String 1, to Cut from inside?' });

    expect(number).toHaveAttribute('aria-keyshortcuts', '1');
    expect(screen.queryByText('inside')).toBeNull();

    /* The O key cap on its corner opens the lightbox. */
    const open = screen.getByRole('button', { name: 'Open The tent' });

    expect(open).toHaveAttribute('aria-keyshortcuts', 'O');
    await user.click(open);
    expect(screen.getByRole('dialog', { name: 'The tent' })).toBeInTheDocument();
  });

  it("picks a card's string by its number, shows its label, and F follows it", async () => {
    renderAt(Infinity);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'The tent' }));

    await user.keyboard('1');
    expect(screen.getByRole('button', { name: 'String 1, to Cut from inside?' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const label = screen.getByRole('button', { name: 'Follow to Cut from inside?: inside' });

    expect(label).toHaveAttribute('aria-keyshortcuts', 'F');

    await user.keyboard('f');
    expect(slot('Cut from inside?').className).toMatch(/selectedCard/);
    expect(slot('The tent').className).not.toMatch(/selectedCard/);
    expect(screen.queryByText('inside')).toBeNull();
  });

  it("follows a card's string by clicking its number, then its label", async () => {
    renderAt(Infinity);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'The tent' }));
    await user.click(screen.getByRole('button', { name: 'String 1, to Cut from inside?' }));
    await user.click(screen.getByRole('button', { name: 'Follow to Cut from inside?: inside' }));
    expect(slot('Cut from inside?').className).toMatch(/selectedCard/);
  });

  it('opens the picked card with the O key', async () => {
    renderAt(Infinity);
    const user = userEvent.setup();

    await user.keyboard('o');
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'The tent' }));
    await user.keyboard('o');
    expect(screen.getByRole('dialog', { name: 'The tent' })).toBeInTheDocument();
  });

  it('keeps the card picked while one of its strings is picked out, and moves to the other end', async () => {
    renderAt(Infinity);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'The tent' }));
    await user.click(screen.getByTestId('string-hit'));
    expect(slot('The tent').className).toMatch(/selectedCard/);
    expect(screen.getByRole('button', { name: 'Open The tent' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cut from inside?' }));
    expect(slot('Cut from inside?').className).toMatch(/selectedCard/);
    expect(slot('The tent').className).not.toMatch(/selectedCard/);
    expect(screen.getByRole('button', { name: 'Open Cut from inside?' })).toBeInTheDocument();
  });

  it('steps back with Esc: string, then card', async () => {
    const { container } = renderAt(Infinity);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'The tent' }));
    await user.click(screen.getByTestId('string-hit'));

    await user.keyboard('{Escape}');
    expect(slot('The tent').className).toMatch(/selectedCard/);
    await user.keyboard('{Escape}');
    expect(slot('The tent').className).not.toMatch(/selectedCard/);
    expect(container.querySelector(STRINGS)!.getAttribute('class')).not.toMatch(/selected/);
  });

  it('keeps a placeholder where a missing image goes, and can pick those cards out', async () => {
    const draft = [{ ...evidence[0]!, src: undefined, credit: undefined }, evidence[1]!];

    render(
      <Board
        episode={episode}
        evidence={draft}
        imageUrl={() => undefined}
        state={boardStateAt(timeline, Infinity)}
        allPinned={boardStateAt(timeline, Infinity).pinned}
      />,
    );
    const tent = screen.getByRole('button', { name: 'The tent (needs an image)' });

    expect(within(tent).getByTestId('image-placeholder')).toBeInTheDocument();
    expect(within(tent).queryByRole('img')).toBeNull();

    const toggle = screen.getByRole('button', { name: 'Needs image (1)' });

    await userEvent.setup().click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(tent.closest('[class*="cardSlot"]')!.className).toMatch(/linked/);
    const note = screen.getByRole('button', { name: 'Cut from inside?' });

    expect(note.closest('[class*="cardSlot"]')!.className).toMatch(/faded/);
  });

  it('shows no "needs image" button when every card has its image', () => {
    renderAt(Infinity);
    expect(screen.queryByRole('button', { name: /Needs image/ })).toBeNull();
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

describe('Board in the phone layout', () => {
  it('picks a card with no string numbers, its strings still bold', async () => {
    const { container } = renderAt(Infinity, true);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'The tent' }));

    expect(slot('The tent').className).toMatch(/selectedCard/);
    expect(container.querySelector(STRINGS)!.getAttribute('class')).toMatch(/selected/);
    expect(screen.queryByRole('button', { name: /^String 1/ })).toBeNull();
  });

  it("shows a string's label on the first selection, and follows it on the second", async () => {
    const { container } = renderAt(Infinity, true);
    const user = userEvent.setup();
    const hit = container.querySelector('[data-testid="string-hit"]')!;

    await user.click(screen.getByRole('button', { name: 'The tent' }));
    await user.click(hit);
    expect(
      screen.getByRole('button', { name: 'Follow to Cut from inside?: inside' }),
    ).toBeVisible();

    await user.click(hit);
    expect(slot('Cut from inside?').className).toMatch(/selectedCard/);
    expect(slot('The tent').className).not.toMatch(/selectedCard/);
  });

  it('opens the lightbox in one column, its strings as a list to pick and follow', async () => {
    const user = userEvent.setup();

    renderAt(Infinity, true);
    await openCard(user, 'The tent');
    const dialog = within(screen.getByRole('dialog', { name: 'The tent' }));
    const strings = within(dialog.getByRole('region', { name: 'Strings' }));
    const row = strings.getByRole('button', { name: 'String 1, to Cut from inside?' });

    expect(dialog.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(row).toHaveAttribute('aria-expanded', 'false');

    await user.click(row);
    const picked = strings.getByRole('button', {
      name: 'Follow string 1 to Cut from inside?: inside',
    });

    expect(picked).toHaveAttribute('aria-expanded', 'true');
    expect(picked).toHaveTextContent('inside');

    await user.click(picked);
    expect(screen.getByRole('dialog', { name: 'Cut from inside?' })).toBeInTheDocument();
  });

  it('marks itself for the phone styles, which widen the strings for a finger', () => {
    const { container } = renderAt(Infinity, true);

    expect(container.querySelector('[data-layout="phone"]')).not.toBeNull();
  });
});
