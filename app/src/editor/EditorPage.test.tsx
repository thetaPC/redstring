/**
 * @vitest-environment happy-dom
 *
 * Tests for the editor's review mode, on the sample episode (mock clock) with its cues made
 * unchecked, as a draft leaves them, and for keeping a review in the browser (savedReview.ts).
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';
import type { Cue } from '../data/types.generated.ts';
import { reviewReducer, startReview } from './review.ts';
import { clearReview, loadReview, saveReview } from './savedReview.ts';

vi.mock('../data/episodes.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../data/episodes.ts')>();
  const drafted = original.episodes.map((bundle) => ({
    ...bundle,
    cues: bundle.cues.map((cue) => ({ ...cue, reviewed: false })),
  }));

  return { ...original, episodes: drafted };
});

/** Opens the editor for the sample episode. */
function openEditor() {
  render(
    <MemoryRouter initialEntries={['/edit/sample-case']}>
      <App />
    </MemoryRouter>,
  );
}

/** The cue list's rows. */
function rows() {
  return within(screen.getByRole('list', { name: 'Cues' })).getAllByRole('button');
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('Editor review mode', () => {
  it('starts at the first unchecked cue', async () => {
    openEditor();

    expect(await screen.findByText('Now checking · 1 of 14')).toBeInTheDocument();
    expect(rows()[0]).toHaveAttribute('aria-current', 'true');
  });

  it('accepts with A and rejects with R, moving on each time', async () => {
    const user = userEvent.setup();

    openEditor();
    await screen.findByText('Now checking · 1 of 14');
    await user.keyboard('a');

    expect(rows()[0]).toHaveAttribute('data-status', 'accepted');
    expect(rows()[1]).toHaveAttribute('aria-current', 'true');

    await user.keyboard('r');
    await user.click(screen.getByRole('button', { name: 'Reject them all' }));

    expect(rows()[1]).toHaveAttribute('data-status', 'rejected');
    expect(screen.getByText(/1 accepted · \d+ rejected/)).toBeInTheDocument();
  });

  it('asks before a rejected pin takes its strings with it', async () => {
    const user = userEvent.setup();

    openEditor();
    await screen.findByText('Now checking · 1 of 14');
    await user.keyboard('r');

    const dialog = screen.getByRole('dialog', { name: /Reject the pin for/ });

    expect(within(dialog).getAllByRole('listitem').length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('button', { name: 'Reject them all' })).toHaveFocus();
    expect(within(dialog).getByText(/You can still undo this later/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(rows()[0]).toHaveAttribute('data-status', 'unchecked');

    await user.keyboard('r');
    await user.click(screen.getByRole('button', { name: 'Reject them all' }));

    expect(rows()[0]).toHaveAttribute('data-status', 'rejected');
    expect(rows().filter((row) => row.dataset.status === 'rejected').length).toBeGreaterThan(1);
  });

  it('stops asking after "Don\'t ask me again", and asks again once turned back on', async () => {
    const user = userEvent.setup();

    openEditor();
    await screen.findByText('Now checking · 1 of 14');
    await user.keyboard('r');
    await user.click(screen.getByRole('checkbox', { name: "Don't ask me again" }));
    await user.click(screen.getByRole('button', { name: 'Reject them all' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await user.keyboard('r');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(rows()[0]).toHaveAttribute('data-status', 'rejected');

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await user.click(screen.getByRole('button', { name: 'How it works' }));
    await user.click(
      screen.getByRole('checkbox', { name: 'Ask before rejecting a pin also rejects its strings' }),
    );
    await user.click(screen.getByRole('button', { name: 'R Reject' }));

    expect(screen.getByRole('dialog', { name: /Reject the pin for/ })).toBeInTheDocument();
  });

  it('moves a cue with the arrow keys and undoes with the button', async () => {
    const user = userEvent.setup();

    openEditor();
    await screen.findByText('Now checking · 1 of 14');
    await user.keyboard('{ArrowRight}{Shift>}{ArrowRight}{/Shift}');

    expect(within(rows()[0]!).getByText('0:50.5')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(within(rows()[0]!).getByText('0:45.5')).toBeInTheDocument();
  });

  it('keeps the review after a reload', async () => {
    const user = userEvent.setup();

    openEditor();
    await screen.findByText('Now checking · 1 of 14');
    await user.keyboard('a');
    cleanup();
    openEditor();

    expect(await screen.findByText('Now checking · 2 of 14')).toBeInTheDocument();
  });

  it('exports the cues kept as cues.json', async () => {
    const user = userEvent.setup();
    const blobs: Blob[] = [];

    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);

      return 'blob:cues';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    openEditor();
    await screen.findByText('Now checking · 1 of 14');
    await user.keyboard('a');
    await user.click(screen.getByRole('button', { name: 'Export cues.json' }));

    const text = await blobs[0]!.text();

    expect(text).toMatch(/^\[\n {2}\{ "id": "c01", "t": 45\.0, .*"reviewed": true \},\n/);
    expect(text.match(/"reviewed": false/g)).toHaveLength(13);
  });
});

describe('Editor tag mode', () => {
  /** Opens the editor in tag mode at a moment of the episode. */
  async function openTagMode(atSec: number) {
    const user = userEvent.setup();

    openEditor();
    await screen.findByText('Now checking · 1 of 14');
    await user.click(screen.getByRole('button', { name: 'Tag' }));
    fireEvent.change(screen.getByRole('slider', { name: 'Episode position' }), {
      target: { value: String(atSec) },
    });

    return user;
  }

  it('pins a card at this moment with P, moving its later pin here', async () => {
    const user = await openTagMode(200);

    /* Right after using the timeline, as when finding the moment by hand. */
    screen.getByRole('slider', { name: 'Episode position' }).focus();
    await user.keyboard('p');

    const picker = screen.getByRole('dialog', { name: 'Pin at 3:20.0' });

    await user.keyboard('boathouse door{Enter}');

    expect(picker).not.toBeInTheDocument();

    const moved = rows().find((row) => row.textContent?.includes('Pin: The boathouse'));

    expect(moved).toHaveTextContent('3:20.0');
    expect(moved).toHaveAttribute('aria-current', 'true');
  });

  it('joins two cards on the board with C, then a label', async () => {
    const user = await openTagMode(200);

    await user.keyboard('c');

    expect(screen.getByRole('status')).toHaveTextContent('select the card it starts from');

    await user.click(screen.getByRole('button', { name: /^Larkspur Point Light/ }));
    await user.click(screen.getByRole('button', { name: /^Head keeper Elias Varn/ }));

    const labelStep = screen.getByRole('dialog', { name: 'String at 3:20.0' });

    await user.type(
      within(labelStep).getByRole('textbox', { name: /Label/ }),
      'seen from the light',
    );
    await user.click(within(labelStep).getByRole('button', { name: 'Add string' }));

    const added = rows().find((row) => row.textContent?.includes('String: seen from the light'));

    expect(added).toHaveAttribute('data-added', 'yes');
    expect(added).toHaveTextContent('3:20.0');
  });

  it('makes a new card from the picker and pins it now', async () => {
    const user = await openTagMode(200);
    const blobs: Blob[] = [];

    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);

      return 'blob:evidence';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    expect(screen.queryByRole('button', { name: 'Export evidence.json' })).not.toBeInTheDocument();

    await user.keyboard('p');
    await user.keyboard('The rowboat{Enter}');

    const form = screen.getByRole('dialog', { name: 'New card, pinned at 3:20.0' });

    expect(within(form).getByRole('textbox', { name: 'Title' })).toHaveValue('The rowboat');
    expect(within(form).getByRole('textbox', { name: 'ID' })).toHaveValue('the-rowboat');

    await user.click(within(form).getByRole('button', { name: 'Pin new card' }));

    const added = rows().find((row) => row.textContent?.includes('Pin: The rowboat'));

    expect(added).toHaveAttribute('data-added', 'yes');
    expect(added).toHaveTextContent('3:20.0');

    await user.click(screen.getByRole('button', { name: 'Export evidence.json' }));

    const text = await blobs[0]!.text();

    expect(text).toContain(
      '{ "id": "the-rowboat", "type": "note", "title": "The rowboat", "board":',
    );
  });

  it('drags a card into place, as one step to undo', async () => {
    const user = await openTagMode(200);
    const face = await screen.findByRole('button', {
      name: 'Head keeper Elias Varn (fictional)',
    });
    const card = face.closest<HTMLElement>('[class*="cardSlot"]')!;

    fireEvent.pointerDown(card, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 130, clientY: 90 });
    fireEvent.pointerMove(window, { clientX: 140, clientY: 80 });

    expect(screen.getByText(/x 600 · y 70 · tilt 2°/)).toBeInTheDocument();

    fireEvent.pointerUp(window);

    expect(card.style.left).toBe('600px');
    expect(card.style.top).toBe('70px');
    expect(screen.getByRole('button', { name: 'Export evidence.json' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(card.style.left).toBe('560px');
  });

  it('moves the picked card with the keys, and puts it back with Esc', async () => {
    const user = await openTagMode(200);
    const face = await screen.findByRole('button', {
      name: 'Head keeper Elias Varn (fictional)',
    });
    const card = face.closest<HTMLElement>('[class*="cardSlot"]')!;

    /* A bare click picks it (user.click's focus would pick it first, then open it). */
    fireEvent.click(face);
    await user.keyboard('m{ArrowRight}{Shift>}{ArrowDown}{/Shift}]');

    expect(screen.getByRole('status')).toHaveTextContent(
      'Moving: Head keeper Elias Varn (fictional), x 570 · y 140 · tilt 3°',
    );
    expect(card.style.left).toBe('570px');

    await user.keyboard('{Enter}');

    expect(card.style.left).toBe('570px');
    expect(card.style.top).toBe('140px');
    expect(card.style.transform).toBe('rotate(3deg)');

    await user.keyboard('m{ArrowLeft}{Escape}');

    expect(card.style.left).toBe('570px');

    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(card.style.left).toBe('560px');
    expect(card.style.transform).toBe('rotate(2deg)');
  });

  it('picks and moves a card that is still face down', async () => {
    const user = await openTagMode(0);
    const back = await screen.findByRole('button', {
      name: 'Head keeper Elias Varn (fictional) (face down: not pinned yet)',
    });
    const card = back.closest<HTMLElement>('[class*="cardSlot"]')!;

    fireEvent.click(back);
    await user.keyboard('m{ArrowRight}{Enter}');

    expect(card.style.left).toBe('570px');
    /* Still face down: picking it doesn't turn it over. */
    expect(card).toHaveAttribute('data-testid', 'hidden-card');
  });

  it('removes the selected cue with Del, keeping it selected to bring back', async () => {
    const user = await openTagMode(0);

    await user.click(rows()[2]!);
    await user.keyboard('{Delete}');

    expect(rows()[2]).toHaveAttribute('data-status', 'rejected');
    expect(rows()[2]).toHaveAttribute('aria-current', 'true');

    await user.click(screen.getByRole('button', { name: 'Keep it after all' }));

    expect(rows()[2]).toHaveAttribute('data-status', 'unchecked');
  });
});

describe('savedReview', () => {
  it('keeps a session for the cues it started from, and drops it when they change', () => {
    const cues: Cue[] = [
      { id: 'c01', t: 1, action: 'pin', evidence: 'letter', reviewed: false },
      { id: 'c02', t: 2, action: 'pin', evidence: 'house', reviewed: false },
    ];
    const { session } = reviewReducer(startReview(cues, []), { type: 'accept' });

    saveReview('case', cues, [], session);

    expect(loadReview('case', cues, [])).toEqual(session);
    expect(loadReview('case', cues.slice(1), [])).toBeNull();
    expect(loadReview('other', cues, [])).toBeNull();

    clearReview('case');

    expect(loadReview('case', cues, [])).toBeNull();
  });
});

describe('Settings on the dev server', () => {
  it("links to the episode's editor", async () => {
    /* No first-visit tour: it loads its library late, after the test is over. */
    window.localStorage.setItem(
      'redstring:settings',
      JSON.stringify({ toursSeen: ['home', 'episode'] }),
    );
    render(
      <MemoryRouter initialEntries={['/episodes/sample-case']}>
        <App />
      </MemoryRouter>,
    );

    const link = await screen.findByRole('link', { name: 'Edit this episode', hidden: true });

    expect(link).toHaveAttribute('href', '/edit/sample-case');
  });
});
