/**
 * @vitest-environment happy-dom
 *
 * Tests for the stand-in shown while a player loads: what it says at first, and the link
 * it adds when the player takes too long.
 */
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import config from '../../../redstring.config.json';
import { PlayerLoading } from './PlayerLoading.tsx';

describe('PlayerLoading', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  /** Shows the stand-in for the Spotify player. */
  const renderLoading = () =>
    render(
      <PlayerLoading
        kind="spotify"
        name="Spotify"
        url="https://open.spotify.com/episode/abc"
        linkText="listen on Spotify"
      />,
    );

  it("says which player is loading, with no link while it's quick", () => {
    renderLoading();

    expect(screen.getByRole('status')).toHaveTextContent('Loading the Spotify player…');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('links to the episode once the player has taken too long', () => {
    renderLoading();
    act(() => vi.advanceTimersByTime(config.player.slowLoadSec * 1000));

    expect(screen.getByRole('status')).toHaveTextContent('Still loading.');
    expect(screen.getByRole('link', { name: 'listen on Spotify' })).toHaveAttribute(
      'href',
      'https://open.spotify.com/episode/abc',
    );
  });
});
