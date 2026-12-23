/**
 * Shown for an address that isn't a page, or an episode that doesn't exist.
 */
import { Link } from 'react-router';
import styles from './routes.module.css';

/** A short "not found" message (a loose end, after the case-file wording) with a way back. */
export function NotFound() {
  return (
    <main className={styles.listPage}>
      <h1 className={styles.siteTitle}>A loose end.</h1>
      <p className={styles.tagline}>We couldn't find a case at this link.</p>
      <p>
        <Link className={styles.textLink} to="/">
          Back to the case list
        </Link>
      </p>
    </main>
  );
}
