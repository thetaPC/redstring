/**
 * The app's pages:
 *
 *   /                 the episode list
 *   /episodes/:slug   one episode's board, playing along with its player
 *   /edit/:slug       the editor, on the dev server only (never in the published site)
 *   anything else     a "not found" page
 *
 * The router itself is set up in main.tsx (and in tests, a MemoryRouter).
 */
import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import { EpisodeList } from './routes/EpisodeList.tsx';
import { EpisodePage } from './routes/EpisodePage.tsx';
import { NotFound } from './routes/NotFound.tsx';

/**
 * The editor, loaded only when opened. On a production build `import.meta.env.DEV` is false,
 * so the import is dropped and none of the editor's code ships.
 */
const EditorPage = import.meta.env.DEV
  ? lazy(() => import('./editor/EditorPage.tsx').then((module) => ({ default: module.EditorPage })))
  : null;

/** Picks the page for the current address. */
export function App() {
  return (
    <Routes>
      <Route index element={<EpisodeList />} />
      <Route path="episodes/:slug" element={<EpisodePage />} />
      {EditorPage && (
        <Route
          path="edit/:slug"
          element={
            <Suspense fallback={null}>
              <EditorPage />
            </Suspense>
          }
        />
      )}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
