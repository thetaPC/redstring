/**
 * @vitest-environment happy-dom
 *
 * Tests for the app's pages: the episode list, an episode page on the mock clock, an
 * episode page waiting for and then driving the Spotify player, and "not found". Spotify's
 * script is replaced with a fake, so nothing is loaded from the network.
 */
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.tsx';
import { episodes, listedEpisodes } from './data/episodes.ts';
import type { SpotifyIframeApi } from './player/spotifyApi.ts';
import type { SpotifyEmbedController } from './player/spotifyTypes.ts';

/** The fake Spotify player the current test's page created, once it has. */
let controller: SpotifyEmbedController | undefined;
/** Finishes creating the fake player, as Spotify does once its iframe has loaded. */
let finishLoading: (() => void) | undefined;

vi.mock('./player/spotifyApi.ts', () => ({
  loadSpotifyIframeApi: (): Promise<SpotifyIframeApi> =>
    Promise.resolve({
      createController(_element, _options, callback) {
        controller = {
          addListener: vi.fn(),
          play: vi.fn(),
          resume: vi.fn(),
          pause: vi.fn(),
          seek: vi.fn(),
          destroy: vi.fn(),
        };
        finishLoading = () => callback(controller!);
      },
    }),
}));

beforeEach(() => {
  controller = undefined;
  finishLoading = undefined;
});
afterEach(cleanup);

/** Renders the app at an address. */
function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

/** The sample episode, which has no player. */
const sample = episodes.find((bundle) => bundle.episode.sources.length === 0)!;
/** An episode on Spotify. */
const onSpotify = episodes.find((bundle) =>
  bundle.episode.sources.some((source) => source.kind === 'spotify'),
)!;

describe('episode list', () => {
  it('links to every episode on the dev server', () => {
    renderAt('/');
    for (const { episode } of episodes) {
      expect(
        screen.getByRole('link', { name: (name) => name.includes(episode.title) }),
      ).toHaveAttribute('href', `/episodes/${episode.slug}`);
    }
  });

  it('leaves untagged episodes off the published site', () => {
    const all = episodes.map((bundle) => bundle.episode.status);
    const published = listedEpisodes(episodes, false).map((bundle) => bundle.episode.status);
    expect(published).not.toContain('untagged');
    expect(published).toHaveLength(all.filter((status) => status !== 'untagged').length);
  });

  it('opens an episode', async () => {
    renderAt('/');
    await userEvent.setup().click(screen.getByRole('link', { name: /Larkspur/ }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(sample.episode.title);
  });

  it('narrows as you type, and Enter opens the first match', async () => {
    const user = userEvent.setup();
    renderAt('/');
    const search = screen.getByRole('textbox', { name: 'Find a case' });
    await user.type(search, 'light larkspur');
    expect(within(screen.getByRole('main')).getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('1 case found');
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(sample.episode.title);
  });

  it('does nothing on Enter until something is typed', async () => {
    renderAt('/');
    await userEvent.setup().type(screen.getByRole('textbox', { name: 'Find a case' }), '{Enter}');
    expect(screen.getByRole('textbox', { name: 'Find a case' })).toBeInTheDocument();
  });

  it('says so when nothing matches, and Esc clears the search', async () => {
    const user = userEvent.setup();
    renderAt('/');
    await user.type(screen.getByRole('textbox', { name: 'Find a case' }), 'zzz');
    expect(screen.getByText('No case matches that.')).toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryByRole('link')).toBeNull();
    await user.keyboard('{Escape}');
    expect(within(screen.getByRole('main')).getAllByRole('link')).toHaveLength(episodes.length);
  });
});

describe('episode page', () => {
  it('plays an episode with nothing playable on the mock clock', () => {
    renderAt(`/episodes/${sample.episode.slug}`);
    expect(screen.getByRole('button', { name: 'Play' })).toBeEnabled();
    expect(screen.queryByRole('complementary', { name: 'Episode player' })).toBeNull();
  });

  it('starts with keyboard hints off, and turns them on from Settings', async () => {
    renderAt(`/episodes/${sample.episode.slug}`);
    const page = screen.getByRole('main').parentElement!;
    expect(page).toHaveAttribute('data-key-hints', 'off');
    /* The panel is a popover, so it's in the page but hidden until opened. */
    const box = screen.getByRole('checkbox', { name: 'Show keyboard hints', hidden: true });
    await userEvent.setup().click(box);
    expect(page).toHaveAttribute('data-key-hints', 'on');
    window.localStorage.clear();
  });

  it('shows the whole board from Settings, off at first', async () => {
    renderAt(`/episodes/${sample.episode.slug}`);
    const box = screen.getByRole('checkbox', { name: 'Show whole board', hidden: true });
    expect(box).not.toBeChecked();
    await userEvent.setup().click(box);
    expect(box).toBeChecked();
    expect(screen.queryByTestId('hidden-card')).toBeNull();

    /* The timeline still works, and using it follows the episode again. */
    const play = screen.getByRole('button', { name: 'Play' });
    expect(play).toBeEnabled();
    await userEvent.setup().click(play);
    expect(box).not.toBeChecked();
  });

  it('waits for the Spotify player, then drives it', async () => {
    renderAt(`/episodes/${onSpotify.episode.slug}`);
    expect(screen.getByRole('complementary', { name: 'Episode player' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Loading…' })).toBeDisabled();

    await vi.waitFor(() => expect(finishLoading).toBeDefined());
    act(() => finishLoading!());

    const play = await screen.findByRole('button', { name: 'Play' });
    await userEvent.setup().click(play);
    expect(controller!.play).toHaveBeenCalledOnce();
  });

  it('removes the Spotify player when leaving the episode', async () => {
    const { unmount } = renderAt(`/episodes/${onSpotify.episode.slug}`);
    await vi.waitFor(() => expect(finishLoading).toBeDefined());
    act(() => finishLoading!());
    await screen.findByRole('button', { name: 'Play' });
    unmount();
    expect(controller!.destroy).toHaveBeenCalledOnce();
  });

  it('can hide the player without stopping it', async () => {
    renderAt(`/episodes/${onSpotify.episode.slug}`);
    const toggle = screen.getByRole('button', { name: 'Hide player' });
    await userEvent.setup().click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('Show player');
  });
});

describe('not found page', () => {
  it('shows for an unknown episode or address, with a way back to the list', () => {
    for (const address of ['/episodes/no-such-episode', '/nowhere']) {
      renderAt(address);
      expect(screen.getByRole('heading', { name: 'A loose end.' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Back to the case list' })).toHaveAttribute(
        'href',
        '/',
      );
      cleanup();
    }
  });
});
