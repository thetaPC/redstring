/**
 * @vitest-environment happy-dom
 *
 * Tests for the editor's review mode, on the sample episode (mock clock) with its cues made
 * unchecked, as a draft leaves them, and for keeping a review in the browser (savedReview.ts).
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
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

describe('savedReview', () => {
  it('keeps a session for the cues it started from, and drops it when they change', () => {
    const cues: Cue[] = [
      { id: 'c01', t: 1, action: 'pin', evidence: 'letter', reviewed: false },
      { id: 'c02', t: 2, action: 'pin', evidence: 'house', reviewed: false },
    ];
    const { session } = reviewReducer(startReview(cues), { type: 'accept' });

    saveReview('case', cues, session);

    expect(loadReview('case', cues)).toEqual(session);
    expect(loadReview('case', cues.slice(1))).toBeNull();
    expect(loadReview('other', cues)).toBeNull();

    clearReview('case');

    expect(loadReview('case', cues)).toBeNull();
  });
});

describe('Settings on the dev server', () => {
  it("links to the episode's editor", async () => {
    render(
      <MemoryRouter initialEntries={['/episodes/sample-case']}>
        <App />
      </MemoryRouter>,
    );

    const link = await screen.findByRole('link', { name: 'Edit this episode', hidden: true });

    expect(link).toHaveAttribute('href', '/edit/sample-case');
  });
});
