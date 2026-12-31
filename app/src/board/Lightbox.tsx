/**
 * The full-size view of one evidence item, opened by clicking its card. The item is shown
 * the way it looks on the board, only bigger: a Polaroid with its handwritten title, a
 * postcard with its sticky note, a typed sheet, a sticky note, an index card. Under it, a
 * text section shows one thing at a time, picked with index tabs along its top edge:
 *
 *   - About (open first): the caption.
 *   - Episode: the item's number (as on its flag on the board) and when it comes up; the time is a link that jumps there.
 *   - Source: the image's credit, license and source, and a link to report a problem.
 *
 * A tab with nothing to show is left out (a note's text is on the note, so it has no
 * About), and with only one left there are no tabs at all. The title is shown once: on the
 * item when the item carries it, otherwise above the tabs' text.
 *
 * The item's red strings come out from behind it in the same directions they leave its
 * card on the board, so a string heading up leads to something above it on the board. They
 * run to the edge of the screen, and partway along each is a small tag naming what it
 * leads to, numbered clockwise from the top (the same numbers as on the board). Pressing
 * the number (or clicking the tag) picks the string: its tag opens up to show the string's
 * label and an "F" key cap. F, or the number or a click again, follows the string: the
 * lightbox moves to that item. Labels stay hidden until then, so tags stay small and don't
 * pile up. The numbers are always shown, as small key caps, so keyboard users can find them.
 *
 * On a phone (`phoneLayout`) there's no room for strings and tags around the item, so the
 * lightbox fills the screen in one column: a bar with the item's number and "×", the item
 * sized to fit, its strings as a list (select one to see its label, select it again to
 * follow it), then the index tabs.
 *
 * Built on the browser's own `<dialog>` element, which closes on Esc, returns focus to the
 * card afterwards, and keeps the page behind out of reach. It would still let Tab move on
 * to the browser's own controls (the address bar), so Tab wraps from the last control back
 * to the first, and Shift+Tab the other way.
 */
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import config from '../../../redstring.config.json';
import type { Evidence } from '../data/types.generated.ts';
import { needsImage } from '../data/evidence.ts';
import { formatClock } from '../data/formatClock.ts';
import { lightboxStringLayout, type Point, type Size } from './geometry.ts';
import { pickFor } from './variety.ts';
import styles from './board.module.css';

/** One of the open item's strings, as the lightbox shows it. */
export interface LightboxString {
  /** The `connect` cue that made the string. */
  cueId: string;
  /** The item at the string's other end. */
  to: Evidence;
  /** The string's label, if it has one. */
  label?: string;
  /** False for a machine-drafted string nobody has checked yet (drawn dashed). */
  reviewed: boolean;
  /** Which way the string leaves the card on the board: a vector toward the other end. */
  direction: Point;
}

/** Props for {@link Lightbox}. */
export interface LightboxProps {
  /** The item to show, or `null` when the lightbox is closed. */
  item: Evidence | null;
  /** URL of the item's image, if it has one. */
  imageUrl: string | undefined;
  /** The item's strings, numbered in this order (clockwise from the top). */
  strings: readonly LightboxString[];
  /** Called when a picked string is followed: F, its number again, or a click on its tag. */
  onFollow: (string: LightboxString) => void;
  /**
   * Link to a new GitHub issue about the item, with the details filled in, or `undefined`
   * to leave the "Report a problem" link out.
   */
  reportUrl?: string;
  /** Called when the lightbox closes (close button, Esc, or a click on the backdrop). */
  onClose: () => void;
  /** The item's number: its place in the order the episode brings items up, from 1. */
  number?: number;
  /** When the item is pinned in the episode, in seconds, if it ever is. */
  pinnedAt?: number;
  /** Jumps the episode to `pinnedAt` (the time is a link). Left out, the time is plain text. */
  onJump?: (t: number) => void;
  /** The phone layout: one column filling the screen, the strings as a list. */
  phoneLayout?: boolean;
}

/** Strings with a number key; the 10th and later can still be clicked. */
const MAX_NUMBERED = 9;

/** A modal view of one evidence item and where its strings lead. Renders nothing while closed. */
export function Lightbox(props: LightboxProps) {
  const {
    item,
    imageUrl,
    strings,
    onFollow,
    reportUrl,
    onClose,
    number,
    pinnedAt,
    onJump,
    phoneLayout,
  } = props;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const viewport = useViewportSize();
  const [panelRef, panel] = useElementSize<HTMLDivElement>({ width: 640, height: 400 });
  /** The picked string (its cue ID) and the item it was picked on, so a new item starts fresh. */
  const [picked, setPicked] = useState<{ itemId: string; cueId: string } | null>(null);

  const pickedCue = picked && picked.itemId === item?.id ? picked.cueId : null;

  /*
   * Closing starts it fresh: reopened, no string is picked. (Updating state while rendering
   * when a prop changes is React's recommended pattern.)
   */
  if (!item && picked) {
    setPicked(null);
  }

  /** Picks a string, or follows it if it's already picked. */
  const choose = (string: LightboxString) => {
    if (!item) {
      return;
    }

    if (string.cueId === pickedCue) {
      onFollow(string);
    } else {
      setPicked({ itemId: item.id, cueId: string.cueId });
    }
  };

  /*
   * A new item (a string followed) starts at the top, so the item shows first. On a phone the
   * dialog itself scrolls, and would stay where the last item was left, at its strings.
   */
  useEffect(() => {
    dialogRef.current?.scrollTo?.(0, 0);
  }, [item?.id]);

  /* Open the dialog as a modal whenever an item is set. */
  useEffect(() => {
    const dialog = dialogRef.current;

    if (item && dialog && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    }
  }, [item]);

  /*
   * Number keys pick strings, F follows the picked one, and Esc drops the pick (only with
   * nothing picked does Esc close the lightbox). Listened for on the document, so it works
   * wherever focus is.
   */
  useEffect(() => {
    if (!item) {
      return;
    }

    const onKey = (event: KeyboardEvent) => {
      const modified = event.altKey || event.ctrlKey || event.metaKey;
      /** Esc with a string picked drops the pick, rather than closing the lightbox. */
      const dropsPick = event.key === 'Escape' && pickedCue !== null;
      const follows = event.key.toLowerCase() === 'f';
      const index = /^[1-9]$/.test(event.key) ? Number(event.key) - 1 : -1;
      const target = follows
        ? strings.find((string) => string.cueId === pickedCue)
        : strings[index];

      if (modified) {
        return;
      }

      if (dropsPick) {
        /* Stops the dialog's own Esc handling, which would close it. */
        event.preventDefault();
        setPicked(null);

        return;
      }

      if (!target) {
        return;
      }

      event.preventDefault();

      if (follows) {
        onFollow(target);
      } else {
        choose(target);
      }
    };

    document.addEventListener('keydown', onKey);

    return () => document.removeEventListener('keydown', onKey);
  });

  if (!item) {
    return null;
  }

  /** The dialog's own handlers, the same in both layouts. */
  const dialogProps = {
    ref: dialogRef,
    'aria-labelledby': 'lightbox-title',
    onClose,
    onClick: (event: ReactMouseEvent<HTMLDialogElement>) => {
      /* A click on the dialog element itself (not its content) is a click on the backdrop. */
      if (event.target === event.currentTarget) {
        event.currentTarget.close();
      }
    },
    onKeyDown: keepFocusInside,
  };
  const title = (
    <h2
      id="lightbox-title"
      className={titleOnSpecimen(item, imageUrl) ? styles.visuallyHidden : styles.lightboxTitle}
    >
      {item.title}
    </h2>
  );
  const tabs = <InfoTabs sections={infoSections(item, { number, pinnedAt, onJump, reportUrl })} />;

  if (phoneLayout) {
    return (
      <dialog {...dialogProps} className={`${styles.lightbox} ${styles.phoneLightbox}`}>
        {/* Keyed by item, so following a string starts it fresh (and refocuses Close). */}
        <div key={item.id} className={styles.phoneLightboxColumn}>
          <div className={styles.phoneLightboxBar}>
            <span>{number ? `Evidence ${number}` : ''}</span>
            <CloseButton />
          </div>
          {hasSpecimen(item, imageUrl) && (
            <div className={styles.specimenFrame}>
              <Specimen item={item} imageUrl={imageUrl} />
            </div>
          )}
          {strings.length > 0 && (
            <section className={styles.phoneStrings} aria-labelledby="lightbox-strings-title">
              <h3 id="lightbox-strings-title" className={styles.phoneStringsTitle}>
                Strings
              </h3>
              <ul className={styles.phoneStringList}>
                {strings.map((string, i) => {
                  const isPicked = string.cueId === pickedCue;

                  return (
                    <li key={string.cueId}>
                      <button
                        type="button"
                        className={[
                          styles.phoneString,
                          !string.reviewed && styles.phoneStringUnverified,
                          isPicked && styles.phoneStringPicked,
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        aria-expanded={isPicked}
                        aria-label={stringName(string, i, isPicked)}
                        onClick={() => choose(string)}
                      >
                        <span className={styles.phoneStringNumber} aria-hidden="true">
                          {i + 1}
                        </span>
                        <span className={styles.phoneStringText}>
                          {string.to.title}
                          {isPicked && string.label && (
                            <small className={styles.phoneStringLabel}>{string.label}</small>
                          )}
                        </span>
                        {isPicked && (
                          <span className={styles.phoneStringFollow} aria-hidden="true">
                            →
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <div className={styles.lightboxInfo}>
            {title}
            {tabs}
          </div>
        </div>
      </dialog>
    );
  }

  const places = lightboxStringLayout(
    strings.map((string) => string.direction),
    viewport,
    panel,
    {
      tagMargin: config.board.lightboxTagMargin,
      tagAt: config.board.lightboxTagAt,
      minGap: config.board.lightboxTagGap,
    },
    strings.map((string) => tagSize(string.to.title)),
  );
  const center = { x: viewport.width / 2, y: viewport.height / 2 };

  return (
    <dialog {...dialogProps} className={styles.lightbox}>
      {/* The strings, from behind the item out to their tags. */}
      <svg
        className={styles.lightboxStrings}
        width={viewport.width}
        height={viewport.height}
        aria-hidden="true"
      >
        <defs>
          {/* The yarn's twist, as on the board but bigger: this is a closer look. */}
          <pattern
            id="lightbox-yarn-twist"
            width={7}
            height={7}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(40)"
          >
            <rect width={2.4} height={7} fill="#e8604f" />
          </pattern>
        </defs>
        {strings.map((string, i) => {
          const ends = { x1: center.x, y1: center.y, x2: places[i]!.end.x, y2: places[i]!.end.y };

          return (
            <g
              key={string.cueId}
              className={
                string.reviewed
                  ? styles.lightboxString
                  : `${styles.lightboxString} ${styles.lightboxStringUnverified}`
              }
            >
              <line className={styles.lightboxYarn} {...ends} />
              <line
                className={styles.lightboxYarnTwist}
                stroke="url(#lightbox-yarn-twist)"
                {...ends}
              />
            </g>
          );
        })}
      </svg>

      {/* Keyed by item, so following a string starts the panel fresh (and refocuses Close). */}
      <div key={item.id} ref={panelRef} className={styles.lightboxContent}>
        {/* The "×" sits on the item's top-right corner, or the text's if there's no item to show. */}
        {hasSpecimen(item, imageUrl) && (
          <div className={styles.specimenFrame}>
            <Specimen item={item} imageUrl={imageUrl} />
            <CloseButton />
          </div>
        )}
        <div className={styles.lightboxInfo}>
          {!hasSpecimen(item, imageUrl) && <CloseButton />}
          {title}
          {tabs}
        </div>
      </div>

      {/* Where each string leads. */}
      {strings.map((string, i) => {
        const key = i < MAX_NUMBERED ? String(i + 1) : undefined;
        const isPicked = string.cueId === pickedCue;

        return (
          <button
            key={string.cueId}
            type="button"
            className={[
              styles.lightboxStringEnd,
              !string.reviewed && styles.unverifiedTag,
              isPicked && styles.lightboxStringPicked,
              pickedCue !== null && !isPicked && styles.lightboxStringFaded,
            ]
              .filter(Boolean)
              .join(' ')}
            style={{ left: places[i]!.tag.x, top: places[i]!.tag.y }}
            aria-keyshortcuts={isPicked ? `${key ? `${key} ` : ''}F` : key}
            aria-expanded={isPicked}
            aria-label={stringName(string, i, isPicked)}
            onClick={() => choose(string)}
          >
            {/* The picked tag shows only its F key cap, so it doesn't carry two. */}
            {key && !isPicked && (
              <kbd className={styles.keycap} aria-hidden="true">
                {key}
              </kbd>
            )}
            <span className={styles.lightboxStringTitle}>{string.to.title}</span>
            {isPicked && string.label && (
              <span className={styles.lightboxStringLabel}>{string.label}</span>
            )}
            {isPicked && (
              <span className={styles.followHint} aria-hidden="true">
                <kbd className={styles.hintKey}>F</kbd>
                <span className={styles.hintWord}>Follow</span>
              </span>
            )}
          </button>
        );
      })}
    </dialog>
  );
}

/**
 * What a string's tag or list row is called for screen readers: where it leads, and once
 * it's picked, that selecting it again follows it (with its label).
 *
 * @param string The string.
 * @param index Its place in the item's strings, from 0.
 * @param isPicked Whether it's the picked string.
 */
function stringName(string: LightboxString, index: number, isPicked: boolean): string {
  const key = index < MAX_NUMBERED ? ` ${index + 1}` : '';
  const label = string.label ? `: ${string.label}` : '';

  if (isPicked) {
    return `Follow string${key} to ${string.to.title}${label}`;
  }

  return `String${key}, to ${string.to.title}`;
}

/**
 * Roughly how big a closed tag is, to keep tags apart before they're measured: one line of
 * the title (two if long), plus padding. Tag text is 14px; titles wrap at the tag's width.
 *
 * @param title The title of the item the string leads to.
 */
function tagSize(title: string) {
  const { lightboxTagCharWidth: charWidth, lightboxTagMaxWidth: maxWidth } = config.board;
  const width = Math.min(title.length * charWidth + 24, maxWidth);
  const lines = Math.ceil((title.length * charWidth) / (maxWidth - 24));

  return { width, height: lines * 18 + 16 };
}

/** One of the text section's parts, shown when its tab is picked. */
interface InfoSection {
  /** Short name, used in element IDs. */
  id: 'about' | 'episode' | 'source';
  /** What its tab says. */
  label: string;
  /** What it shows. */
  content: ReactNode;
}

/**
 * The text section's parts that have something to show, in tab order.
 *
 * @param item The open item.
 * @param episode Its number, when it comes up and how to jump there, and the "Report a problem" link.
 */
function infoSections(
  item: Evidence,
  episode: Pick<LightboxProps, 'number' | 'pinnedAt' | 'onJump' | 'reportUrl'>,
): InfoSection[] {
  const { number, pinnedAt, onJump, reportUrl } = episode;
  const sections: InfoSection[] = [];
  /** A caption the item doesn't already show on itself (notes and people do). */
  const captionToShow = item.caption && !captionOnSpecimen(item);

  if (captionToShow) {
    sections.push({ id: 'about', label: 'About', content: <p>{item.caption}</p> });
  }

  if (pinnedAt !== undefined) {
    sections.push({
      id: 'episode',
      label: 'Episode',
      content: (
        <p className={styles.lightboxWhen}>
          {number !== undefined && `Evidence ${number} · `}Comes up at{' '}
          {onJump ? (
            /* The time itself jumps there; its name keeps the visible time in it. */
            <button
              type="button"
              className={styles.lightboxJump}
              aria-label={`Jump to ${formatClock(pinnedAt)}`}
              title="Jump there"
              onClick={() => onJump(pinnedAt)}
            >
              {formatClock(pinnedAt)}
            </button>
          ) : (
            formatClock(pinnedAt)
          )}
        </p>
      ),
    });
  }

  if (item.credit || reportUrl) {
    sections.push({
      id: 'source',
      label: 'Source',
      content: (
        <>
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
          {reportUrl && (
            <p className={styles.lightboxActions}>
              <a
                className={styles.lightboxReport}
                href={reportUrl}
                target="_blank"
                rel="noreferrer"
              >
                Report a problem
              </a>
            </p>
          )}
        </>
      ),
    });
  }

  return sections;
}

/** Props for {@link InfoTabs}. */
interface InfoTabsProps {
  /** The parts to pick from; the first is shown at first. */
  sections: readonly InfoSection[];
}

/**
 * The text section's index tabs and the part picked. One Tab stop for the tabs (the picked
 * one); Left and Right move between them and show each, Home and End go to the first and
 * last. The section keeps the height of its tallest part, so it doesn't jump between tabs.
 * With a single part there's nothing to pick, so it's shown without tabs. A new item
 * remounts this (the panel is keyed by item), so each item starts on its first part.
 */
function InfoTabs({ sections }: InfoTabsProps) {
  const [shown, setShown] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const section = sections[Math.min(shown, sections.length - 1)];

  if (!section) {
    return null;
  }

  if (sections.length === 1) {
    return <div className={styles.infoPanel}>{section.content}</div>;
  }

  /** Arrow keys, Home and End move between tabs, showing each as they go. */
  const onKeyDown = (event: ReactKeyboardEvent) => {
    const last = sections.length - 1;
    const next =
      event.key === 'ArrowRight'
        ? (shown + 1) % sections.length
        : event.key === 'ArrowLeft'
          ? (shown + last) % sections.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;

    if (next === null) {
      return;
    }

    event.preventDefault();
    setShown(next);
    tabs.current[next]?.focus();
  };

  return (
    <>
      <div
        className={styles.infoTabs}
        role="tablist"
        aria-label="About this item"
        onKeyDown={onKeyDown}
      >
        {sections.map(({ id, label }, i) => (
          <button
            key={id}
            ref={(element) => {
              tabs.current[i] = element;
            }}
            type="button"
            role="tab"
            id={`lightbox-tab-${id}`}
            className={styles.infoTab}
            aria-selected={section.id === id}
            aria-controls={`lightbox-panel-${id}`}
            tabIndex={section.id === id ? 0 : -1}
            onClick={() => setShown(i)}
          >
            {label}
          </button>
        ))}
      </div>
      {/*
       * Every part is laid out, one on top of another, with only the picked one visible: the
       * section is as tall as its tallest part, so it doesn't change size between tabs.
       */}
      <div className={styles.infoPanels}>
        {sections.map(({ id, content }) => (
          <div
            key={id}
            className={
              id === section.id ? styles.infoPanel : `${styles.infoPanel} ${styles.infoPanelHidden}`
            }
            role="tabpanel"
            id={`lightbox-panel-${id}`}
            aria-labelledby={`lightbox-tab-${id}`}
            aria-hidden={id !== section.id}
          >
            {content}
          </div>
        ))}
      </div>
    </>
  );
}

/** The controls Tab can reach, to wrap around in {@link keepFocusInside}. */
const TABBABLE = 'button:not([disabled]), a[href], input:not([disabled]), [tabindex]';

/**
 * Keeps Tab inside the lightbox: from its last control back to the first, and with Shift
 * from the first to the last.
 */
function keepFocusInside(event: ReactKeyboardEvent<HTMLDialogElement>) {
  if (event.key !== 'Tab') {
    return;
  }

  const controls = [...event.currentTarget.querySelectorAll<HTMLElement>(TABBABLE)].filter(
    (element) => element.tabIndex >= 0 && element.getClientRects().length > 0,
  );
  const first = controls[0];
  const last = controls.at(-1);
  const active = document.activeElement;

  if (!first || !last) {
    return;
  }

  /** Shift+Tab from the first control, or from outside them, wraps to the last. */
  const wrapsToLast =
    event.shiftKey && (active === first || !controls.includes(active as HTMLElement));
  /** Tab from the last control wraps to the first. */
  const wrapsToFirst = !event.shiftKey && active === last;

  if (wrapsToLast) {
    event.preventDefault();
    last.focus();
  } else if (wrapsToFirst) {
    event.preventDefault();
    first.focus();
  }
}

/** True for items written on the card itself (notes and people), with no picture. */
function captionOnSpecimen(item: Evidence): boolean {
  return item.type === 'note' || item.type === 'person';
}

/** True if the item, as shown, carries its own title (so the text section needn't repeat it). */
function titleOnSpecimen(item: Evidence, imageUrl: string | undefined): boolean {
  const writtenOn = captionOnSpecimen(item);

  if (writtenOn) {
    return true;
  }

  return (
    Boolean(imageUrl) && (item.type === 'photo' || item.type === 'map' || item.type === 'location')
  );
}

/** True if the lightbox has the item itself to show: a note, a person, or a picture. */
function hasSpecimen(item: Evidence, imageUrl: string | undefined): boolean {
  return captionOnSpecimen(item) || (Boolean(imageUrl) && !needsImage(item));
}

/**
 * The round "×" that closes the lightbox (as do Esc and a click on the backdrop). It gets
 * focus when the lightbox opens.
 */
function CloseButton() {
  return (
    <form method="dialog" className={styles.lightboxCloseForm}>
      <button type="submit" className={styles.lightboxClose} aria-label="Close" autoFocus>
        {/* Drawn, not a "×" character, so it sits exactly in the middle of its circle. */}
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M1 1 13 13 M13 1 1 13" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>
    </form>
  );
}

/** Props for {@link Specimen}. */
interface SpecimenProps {
  /** The item to show. */
  item: Evidence;
  /** URL of its image, if it has one. */
  imageUrl: string | undefined;
}

/**
 * The item itself, the way it looks on the board but bigger. Items still waiting for an
 * image show nothing here; the text section says what they are.
 */
function Specimen({ item, imageUrl }: SpecimenProps) {
  const noteColor = { '--note-color': pickFor(item.id, config.board.stickyNoteColors) };
  const showable = hasSpecimen(item, imageUrl);
  const image = <img className={styles.specimenImage} src={imageUrl} alt={item.alt ?? ''} />;
  const isPaper = item.type === 'document' || item.type === 'clipping';

  if (item.type === 'note') {
    return (
      <div className={styles.specimenNote} style={noteColor as CSSProperties}>
        <p className={styles.specimenNoteTitle}>{item.title}</p>
        {item.caption && <p>{item.caption}</p>}
      </div>
    );
  }

  if (item.type === 'person') {
    return (
      <div className={styles.specimenIndexCard}>
        <p className={styles.specimenIndexTitle}>{item.title}</p>
        {item.caption && <p>{item.caption}</p>}
      </div>
    );
  }

  if (!showable) {
    return null;
  }

  if (isPaper) {
    return <div className={styles.specimenSheet}>{image}</div>;
  }

  if (item.photoStyle === 'plain') {
    return (
      <div className={styles.specimenPlain}>
        {image}
        <span className={styles.specimenSticky} style={noteColor as CSSProperties}>
          {item.title}
        </span>
      </div>
    );
  }

  return (
    <div className={styles.specimenPolaroid}>
      {image}
      <span className={styles.specimenPolaroidTitle}>{item.title}</span>
    </div>
  );
}

/**
 * Measures an element and keeps the measurement up to date as it changes size.
 *
 * @param fallback The size to assume until it's measured (or where it can't be).
 * @returns A ref to attach to the element, and its size.
 */
function useElementSize<T extends HTMLElement>(fallback: Size) {
  const [element, setElement] = useState<T | null>(null);
  const [size, setSize] = useState(fallback);

  useEffect(() => {
    const canObserve = typeof ResizeObserver !== 'undefined';

    if (!element || !canObserve) {
      return;
    }

    const observer = new ResizeObserver(() => {
      const box = element.getBoundingClientRect();
      const hasSize = box.width > 0 && box.height > 0;

      if (hasSize) {
        setSize({ width: box.width, height: box.height });
      }
    });

    observer.observe(element);

    return () => observer.disconnect();
  }, [element]);

  return [setElement, size] as const;
}

/** The browser window's size, kept up to date as it's resized. */
function useViewportSize(): Size {
  const read = () => ({ width: window.innerWidth, height: window.innerHeight });
  const [size, setSize] = useState(read);

  useEffect(() => {
    const onResize = () => setSize(read());

    window.addEventListener('resize', onResize);

    return () => window.removeEventListener('resize', onResize);
  }, []);

  return size;
}
