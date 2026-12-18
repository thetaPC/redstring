/**
 * The app's pages:
 *
 *   /                 the episode list
 *   /episodes/:slug   one episode's board, playing along with its player
 *   anything else     a "not found" page
 *
 * The router itself is set up in main.tsx (and in tests, a MemoryRouter).
 */
import { Route, Routes } from 'react-router';
import { EpisodeList } from './routes/EpisodeList.tsx';
import { EpisodePage } from './routes/EpisodePage.tsx';
import { NotFound } from './routes/NotFound.tsx';

/** Picks the page for the current address. */
export function App() {
  return (
    <Routes>
      <Route index element={<EpisodeList />} />
      <Route path="episodes/:slug" element={<EpisodePage />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
