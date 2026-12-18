/**
 * Shown for an address that isn't a page, or an episode that doesn't exist.
 */
import { Link } from 'react-router';
import styles from './routes.module.css';

/** A short "not found" message with a way back. */
export function NotFound() {
  return (
    <main className={styles.listPage}>
      <h1 className={styles.siteTitle}>Nothing pinned here</h1>
      <p className={styles.tagline}>There's no board at this address.</p>
      <p>
        <Link className={styles.textLink} to="/">
          See all episodes
        </Link>
      </p>
    </main>
  );
}
