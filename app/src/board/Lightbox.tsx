/**
 * The full-size view of one evidence item, opened by clicking its card: the image, title,
 * caption, and the image's credit, license and a link to its source.
 *
 * Built on the browser's own `<dialog>` element, which already traps keyboard focus inside
 * while open, closes on Esc, and returns focus to the card afterwards.
 */
import { useEffect, useRef } from 'react';
import type { Evidence } from '../data/types.generated.ts';
import styles from './board.module.css';

/** Props for {@link Lightbox}. */
export interface LightboxProps {
  /** The item to show, or `null` when the lightbox is closed. */
  item: Evidence | null;
  /** URL of the item's image, if it has one. */
  imageUrl: string | undefined;
  /** Called when the lightbox closes (close button, Esc, or a click on the backdrop). */
  onClose: () => void;
}

/** A modal view of one evidence item. Renders nothing while closed. */
export function Lightbox({ item, imageUrl, onClose }: LightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  /* Open the dialog as a modal whenever an item is set. */
  useEffect(() => {
    const dialog = dialogRef.current;
    if (item && dialog && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
  }, [item]);

  if (!item) return null;

  return (
    <dialog
      ref={dialogRef}
      className={styles.lightbox}
      aria-labelledby="lightbox-title"
      onClose={onClose}
      onClick={(event) => {
        /* A click on the dialog element itself (not its content) is a click on the backdrop. */
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className={styles.lightboxContent}>
        {imageUrl && <img className={styles.lightboxImage} src={imageUrl} alt={item.alt ?? ''} />}
        <h2 id="lightbox-title" className={styles.lightboxTitle}>
          {item.title}
        </h2>
        {item.caption && <p>{item.caption}</p>}
        {item.credit && (
          <p className={styles.lightboxCredit}>
            {item.credit}
            {item.license && <> · {item.license}</>}
            {item.sourceUrl && (
              <>
                {' · '}
                <a href={item.sourceUrl} target="_blank" rel="noreferrer">
                  Source
                </a>
              </>
            )}
          </p>
        )}
        <form method="dialog">
          <button type="submit" className={styles.lightboxClose} autoFocus>
            Close
          </button>
        </form>
      </div>
    </dialog>
  );
}
