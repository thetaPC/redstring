import { episodes } from './data/episodes.ts';

/** Placeholder shell until the board, player and routes are built. */
export function App() {
  return (
    <main style={{ fontFamily: 'Courier, monospace', padding: '2rem', maxWidth: 640 }}>
      <h1>redstring</h1>
      <p>An interactive corkboard that plays alongside a podcast episode. Work in progress.</p>
      <h2>Episodes</h2>
      <ul>
        {episodes.map(({ episode }) => (
          <li key={episode.slug}>
            {episode.title} <small>({episode.status})</small>
          </li>
        ))}
      </ul>
    </main>
  );
}
