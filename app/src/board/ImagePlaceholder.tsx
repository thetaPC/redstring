/**
 * Stands in for an evidence image that hasn't been found yet: a plain grey panel with a
 * simple line drawing of what kind of image belongs there (a camera for a photo, a page
 * for a document, and so on).
 *
 * The drawings are our own, made from basic SVG shapes, so they need no credit or license.
 * Only drafted episodes have items without images; the validator rejects them after that.
 */
import type { ReactNode } from 'react';
import type { Evidence } from '../data/types.generated.ts';
import styles from './board.module.css';

/** Props for {@link ImagePlaceholder}. */
export interface ImagePlaceholderProps {
  /** The kind of item, which decides the drawing. */
  type: Evidence['type'];
}

/** A grey panel with a line drawing, where an item's image will go. */
export function ImagePlaceholder({ type }: ImagePlaceholderProps) {
  return (
    <span className={styles.imagePlaceholder} data-testid="image-placeholder" aria-hidden="true">
      <svg viewBox="0 0 48 48" width="48" height="48">
        {ICONS[type] ?? ICONS.photo}
      </svg>
    </span>
  );
}

/** The line drawing for each kind of item. Stroke and colour come from the CSS. */
const ICONS: Partial<Record<Evidence['type'], ReactNode>> = {
  /* A camera: body, lens and viewfinder bump. */
  photo: (
    <>
      <rect x="6" y="14" width="36" height="24" rx="4" />
      <circle cx="24" cy="26" r="7" />
      <path d="M17 14 l3 -5 h8 l3 5" />
    </>
  ),
  /* A page with a folded corner and lines of text. */
  document: (
    <>
      <path d="M12 6 h17 l7 7 v29 h-24 z" />
      <path d="M29 6 v7 h7" />
      <path d="M17 21 h14 M17 27 h14 M17 33 h9" />
    </>
  ),
  /* A newspaper: a headline bar and columns. */
  clipping: (
    <>
      <rect x="7" y="9" width="34" height="30" rx="2" />
      <path d="M12 15 h24" strokeWidth="4" />
      <path d="M12 23 h10 M12 28 h10 M12 33 h10 M26 23 h10 M26 28 h10 M26 33 h10" />
    </>
  ),
  /* A map pin. */
  location: (
    <>
      <path d="M24 42 c-8 -10 -12 -16 -12 -22 a12 12 0 0 1 24 0 c0 6 -4 12 -12 22 z" />
      <circle cx="24" cy="20" r="4.5" />
    </>
  ),
  /* A map folded in three. */
  map: (
    <>
      <path d="M6 12 l11 -4 l14 4 l11 -4 v28 l-11 4 l-14 -4 l-11 4 z" />
      <path d="M17 8 v28 M31 12 v28" />
    </>
  ),
};
