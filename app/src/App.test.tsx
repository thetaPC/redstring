/**
 * @vitest-environment happy-dom
 *
 * Tests for the app's pages: the episode list, an episode page on the mock clock, an
 * episode page waiting for and then driving the Spotify player, switching to the YouTube
 * version on the dev server, the warning when a version's length is off, and "not found". Spotify's and YouTube's scripts are replaced
 * with fakes, so nothing is loaded from the network.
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
import type { YouTubeEmbedPlayer } from './player/youtubeTypes.ts';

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

/** The fake YouTube player the current test's page created, once it has. */
let youTubePlayer: YouTubeEmbedPlayer | undefined;
/** Finishes creating the fake YouTube player, as YouTube does once its iframe has loaded. */
let finishYouTube: (() => void) | undefined;

vi.mock('./player/youtubeApi.ts', () => ({
  loadYouTubeIframeApi: () =>
    Promise.resolve({
      Player: class {
        /** Removes the player, as when the page leaves before YouTube is ready. */
        destroy = vi.fn();

        constructor(_element: HTMLElement, options: YT.PlayerOptions) {
          youTubePlayer = {
            getCurrentTime: () => 0,
            getDuration: () => 5396,
            getPlayerState: () => 5,
            playVideo: vi.fn(),
            pauseVideo: vi.fn(),
            seekTo: vi.fn(),
            addEventListener: vi.fn(),
            destroy: vi.fn(),
          };
          const onReady = options.events?.onReady as (event: { target: unknown }) => void;

          finishYouTube = () => onReady({ target: youTubePlayer });
        }
      },
    }),
}));

beforeEach(() => {
  /* Settings (like the chosen player) are saved in the browser: start every test from the defaults. */
  window.localStorage.clear();
  controller = undefined;
  finishLoading = undefined;
  youTubePlayer = undefined;
  finishYouTube = undefined;
});
afterEach(cleanup);

/** What a fake Spotify progress report says. */
interface SpotifyReport {
  /** The episode's length in seconds. */
  durationSec: number;
  /** Where it is, in seconds. */
  positionSec?: number;
  /** Whether it's playing (else paused). */
  playing?: boolean;
}

/** Sends a Spotify progress report, as its player does about once a second. */
function reportSpotify({ durationSec, positionSec = 0, playing = false }: SpotifyReport) {
  const listener = vi
    .mocked(controller!.addListener)
    .mock.calls.find(([event]) => event === 'playback_update')![1];

  act(() =>
    listener({
      data: {
        isPaused: !playing,
        isBuffering: false,
        duration: durationSec * 1000,
        position: positionSec * 1000,
      },
    }),
  );
}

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

/** An episode with more than one version: on Spotify (its main version) and YouTube. */
const onBoth = episodes.find(
  (bundle) =>
    bundle.episode.sources[0]?.kind === 'spotify' &&
    bundle.episode.sources.some((source) => source.kind === 'youtube'),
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

  it('links to a site problem report with only the page filled in', () => {
    renderAt('/');
    const link = screen.getByRole('link', { name: 'Report a problem' });
    const url = new URL(link.getAttribute('href')!);

    expect(url.searchParams.get('template')).toBe('site-problem.yml');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      template: 'site-problem.yml',
      page: window.location.href,
    });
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

  it('links from Settings to a site problem report about the episode', () => {
    renderAt(`/episodes/${sample.episode.slug}`);
    /* The panel is a popover, so it's in the page but hidden until opened. */
    const link = screen.getByRole('link', { name: 'Report a problem', hidden: true });
    const url = new URL(link.getAttribute('href')!);

    expect(url.searchParams.get('template')).toBe('site-problem.yml');
    expect(url.searchParams.get('page')).toBe(window.location.href);
    expect(url.searchParams.get('title')).toBe(`${sample.episode.title}: `);
    expect(url.searchParams.get('time')).toBe('0:00');
    /* The sample episode has no official player, so there's no version to name. */
    expect(url.searchParams.has('version')).toBe(false);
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

  it('puts the player after the board in the page, the order a phone shows them in', () => {
    renderAt(`/episodes/${onSpotify.episode.slug}`);
    const player = screen.getByRole('complementary', { name: 'Episode player' });
    const board = screen.getByRole('button', { name: 'Fit board' });
    const boardFirst = player.compareDocumentPosition(board) & Node.DOCUMENT_POSITION_PRECEDING;

    expect(boardFirst).toBeTruthy();
  });

  it('waits for the Spotify player, then drives it', async () => {
    renderAt(`/episodes/${onSpotify.episode.slug}`);
    expect(screen.getByRole('complementary', { name: 'Episode player' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Loading…' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Loading the Spotify player…');

    await vi.waitFor(() => expect(finishLoading).toBeDefined());
    act(() => finishLoading!());

    const play = await screen.findByRole('button', { name: 'Play' });

    expect(screen.queryByText('Loading the Spotify player…')).not.toBeInTheDocument();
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

  it('switches to the YouTube version, then drives it', async () => {
    const user = userEvent.setup();

    renderAt(`/episodes/${onBoth.episode.slug}`);
    await vi.waitFor(() => expect(finishLoading).toBeDefined());
    act(() => finishLoading!());
    await screen.findByRole('button', { name: 'Play' });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Playing on' }), 'YouTube');
    /* The Spotify player goes, and the board waits for YouTube's. */
    expect(controller!.destroy).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Loading…' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Loading the YouTube player…');
    await vi.waitFor(() => expect(finishYouTube).toBeDefined());
    act(() => finishYouTube!());

    await user.click(await screen.findByRole('button', { name: 'Play' }));
    expect(youTubePlayer!.playVideo).toHaveBeenCalledOnce();
  });

  it('can hide the player without stopping it', async () => {
    renderAt(`/episodes/${onSpotify.episode.slug}`);
    const toggle = screen.getByRole('button', { name: 'Hide player' });

    await userEvent.setup().click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('Show player');
  });
});

describe('episode page on a phone', () => {
  beforeEach(() => {
    /* A phone-sized screen: only the phone-width query matches. */
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.startsWith('(max-width'),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('marks the page for the phone layout and keeps the back link named', () => {
    renderAt(`/episodes/${sample.episode.slug}`);
    const page = screen.getByRole('main').parentElement!;

    expect(page).toHaveAttribute('data-layout', 'phone');
    expect(screen.getByRole('link', { name: '← Episodes' })).toBeInTheDocument();
  });

  it('shows the full title and date in Settings, and no keyboard hints', () => {
    window.localStorage.setItem('redstring:settings', JSON.stringify({ showKeyHints: true }));
    renderAt(`/episodes/${sample.episode.slug}`);
    const panel = screen.getByLabelText('Settings', { selector: '[popover]' });
    const page = screen.getByRole('main').parentElement!;

    expect(within(panel).getByText(sample.episode.title)).toBeInTheDocument();
    expect(within(panel).getByText('January 1, 2026')).toBeInTheDocument();
    expect(
      screen.queryByRole('checkbox', { name: 'Show keyboard hints', hidden: true }),
    ).toBeNull();
    /* Turned on before, but there are no keys to press on a phone. */
    expect(page).toHaveAttribute('data-key-hints', 'off');
  });
});

describe('episode page on a phone held sideways', () => {
  /**
   * Fakes the screen's media queries.
   *
   * @param matches Whether a query matches.
   */
  const screenMatching = (matches: (query: string) => boolean) =>
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: matches(query),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('gets the phone layout, sideways', () => {
    screenMatching((query) => query.includes('orientation: landscape'));
    renderAt(`/episodes/${sample.episode.slug}`);
    const page = screen.getByRole('main').parentElement!;

    expect(page).toHaveAttribute('data-layout', 'phone');
    expect(page).toHaveAttribute('data-orientation', 'landscape');
  });

  it('marks a small phone on its side as sideways, though it is narrow too', () => {
    screenMatching(() => true);
    renderAt(`/episodes/${sample.episode.slug}`);

    expect(screen.getByRole('main').parentElement!).toHaveAttribute(
      'data-orientation',
      'landscape',
    );
  });

  it('leaves an upright phone upright', () => {
    screenMatching((query) => query.startsWith('(max-width'));
    renderAt(`/episodes/${sample.episode.slug}`);

    expect(screen.getByRole('main').parentElement!).not.toHaveAttribute('data-orientation');
  });
});

describe('choosing the version', () => {
  /** Opens an episode on both players and waits until Spotify's player is ready. */
  async function openOnSpotify() {
    const view = renderAt(`/episodes/${onBoth.episode.slug}`);

    await vi.waitFor(() => expect(finishLoading).toBeDefined());
    act(() => finishLoading!());
    await screen.findByRole('button', { name: 'Play' });

    return view;
  }

  it('keeps the place when switching versions', async () => {
    const user = userEvent.setup();

    await openOnSpotify();
    reportSpotify({ durationSec: onBoth.episode.durationSec, positionSec: 1200 });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Playing on' }), 'YouTube');
    /* The board holds at 20:00 while YouTube loads, instead of going back to the start. */
    expect(screen.getByText('20:00 / 1:32:10')).toBeInTheDocument();
    await vi.waitFor(() => expect(finishYouTube).toBeDefined());
    act(() => finishYouTube!());

    /* Still 20:00 once YouTube is ready; the video waits there until it's played. */
    expect(await screen.findByText('20:00 / 1:32:10')).toBeInTheDocument();
    expect(youTubePlayer!.seekTo).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Play' }));
    const onStateChange = vi.mocked(youTubePlayer!.addEventListener).mock.calls[0]![1];

    act(() => onStateChange({ data: 1 }));
    /* 20:00 on Spotify is 19:59.8 in the video, by its anchors. */
    const [target] = vi.mocked(youTubePlayer!.seekTo).mock.calls[0]!;

    expect(target).toBeCloseTo(1199.8, 1);
  });

  it('names the version playing in the Settings problem report', async () => {
    await openOnSpotify();
    const link = screen.getByRole('link', { name: 'Report a problem', hidden: true });

    expect(new URL(link.getAttribute('href')!).searchParams.get('version')).toBe('Spotify');
  });

  it('remembers the choice for the next visit', async () => {
    const user = userEvent.setup();
    const { unmount } = await openOnSpotify();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Playing on' }), 'YouTube');
    unmount();
    controller = undefined;

    renderAt(`/episodes/${onBoth.episode.slug}`);
    await vi.waitFor(() => expect(finishYouTube).toBeDefined());
    expect(screen.getByRole('combobox', { name: 'Playing on' })).toHaveValue('youtube');
    expect(controller).toBeUndefined();
  });

  it('plays the main version of an episode not on the chosen player', async () => {
    const user = userEvent.setup();
    const { unmount } = await openOnSpotify();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Playing on' }), 'YouTube');
    unmount();
    controller = undefined;

    const spotifyOnly = episodes.find(
      (bundle) =>
        bundle.episode.sources.length === 1 && bundle.episode.sources[0]!.kind === 'spotify',
    )!;

    renderAt(`/episodes/${spotifyOnly.episode.slug}`);
    await vi.waitFor(() => expect(finishLoading).toBeDefined());
    expect(screen.getByText('Playing on Spotify')).toBeInTheDocument();
  });
});

describe('length warning', () => {
  /** The warning in the player's dock, if it shows. */
  const warning = () =>
    within(screen.getByRole('complementary', { name: 'Episode player' })).queryByRole('status');

  it('stays away while the main version is the length the board was timed on', async () => {
    renderAt(`/episodes/${onBoth.episode.slug}`);
    await vi.waitFor(() => expect(finishLoading).toBeDefined());
    act(() => finishLoading!());
    await screen.findByRole('button', { name: 'Play' });
    reportSpotify({ durationSec: onBoth.episode.durationSec, playing: true });
    expect(warning()).not.toBeInTheDocument();
  });

  it("says the main version's length has changed when it differs", async () => {
    renderAt(`/episodes/${onBoth.episode.slug}`);
    await vi.waitFor(() => expect(finishLoading).toBeDefined());
    act(() => finishLoading!());
    await screen.findByRole('button', { name: 'Play' });
    reportSpotify({ durationSec: onBoth.episode.durationSec + 90, playing: true });
    expect(warning()).toHaveTextContent(
      "Cards may turn over early or late: ads have changed this episode's length since the board was timed.",
    );
  });

  it('stays away on a version lined up with anchors, though it is shorter', async () => {
    const user = userEvent.setup();

    renderAt(`/episodes/${onBoth.episode.slug}`);
    await vi.waitFor(() => expect(finishLoading).toBeDefined());
    act(() => finishLoading!());
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Playing on' }),
      'YouTube',
    );
    await vi.waitFor(() => expect(finishYouTube).toBeDefined());
    act(() => finishYouTube!());
    await screen.findByRole('button', { name: 'Play' });
    expect(warning()).not.toBeInTheDocument();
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
