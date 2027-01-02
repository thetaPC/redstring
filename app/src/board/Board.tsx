/**
 * The corkboard: every pinned evidence card, the red strings between them, pan and zoom,
 * a "fit board" button, and a lightbox for viewing an item full size.
 *
 * The board shows a {@link BoardState} from the cue engine and nothing else, so it doesn't
 * know or care whether time comes from Spotify, YouTube or the mock clock. Items the
 * episode will pin later lie face down, showing only a question mark, and turn over when
 * they're pinned. Nothing about them but their size is in the page until then
 * (spoiler-safe).
 *
 * Camera:
 * - Drag the background to pan; scroll up and down or pinch to zoom (by the same
 *   percentage at any zoom level); scroll sideways (or hold Shift) to pan sideways.
 *   "Fit board" shows everything.
 * - A focus cue pans gently to its card if it's out of view, unless the user moved the
 *   camera in the last `player.focusIdleSec` seconds (we never fight the user for the
 *   camera). It never changes the zoom.
 * - Picking a card (clicking it, following a string to it, or tabbing to it) or a string
 *   centers it (or its label) and zooms in so it can be read; see {@link centerOn}.
 *
 * Picking things out on a busy board:
 * - Click a card to pick it: its strings turn bold, each with a small number (clockwise
 *   from the top, as in the lightbox), the cards they lead to get a glow, and everything
 *   else fades. A small "O" key cap sits on the card's bottom-right corner: press O, click
 *   it, or click the card again to open the lightbox.
 * - Click one of its strings or its number, or press the number, to pick out just that
 *   string: its label shows, with an "F" key cap. Press F or click the label to follow the
 *   string to the card at its other end. Click the string again to go back to all of the
 *   card's strings. (Labels stay hidden until then, so they never pile up on a busy card.)
 * - Click a card at the other end to move over to it. A string not on the picked card
 *   picks out that string alone and shows its label.
 * - Esc steps back (string, then card); a click on bare cork clears everything.
 * - In the phone layout (`phoneLayout`), with no keyboard: strings get no numbers, and
 *   selecting the picked string again follows it. The board starts filling its area (on a
 *   tall screen, the board's full height) so cards are big enough to read, at its top left,
 *   where the first card is; "Fit board" still shows everything. The lightbox fills the
 *   screen in one column, with the item's strings as a list.
 *
 * Panning is free until the board's edge reaches the middle of the screen, so a card at
 * the very edge can still be brought to the middle to read.
 *
 * Accessibility: cards are buttons in reading order (row by row from the top, left to right
 * within a row), so Tab walks the board the way it reads. Tabbing to a card picks it, just
 * like clicking it, and the picked card looks the same as a focused one. Each newly pinned
 * item is announced to screen readers. Animations respect the user's
 * reduced-motion setting.
 *
 * One-time tips (see `guide/hints.ts`) explain the cards as things first happen: the first
 * card turning over (or every card, with "Show whole board"), the first card picked (if it
 * has strings) and the first card opened. Doing what a tip says puts it away.
 */
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { MotionConfig } from 'motion/react';
import {
  TransformComponent,
  TransformWrapper,
  type ReactZoomPanPinchRef,
} from 'react-zoom-pan-pinch';
import config from '../../../redstring.config.json';
import { needsImage } from '../data/evidence.ts';
import { dismissHint, showHint, WHOLE_BOARD_FLIP_TEXT } from '../guide/hints.ts';
import { evidenceIssueUrl } from '../data/issueLink.ts';
import type { Episode, Evidence, EvidenceList } from '../data/types.generated.ts';
import type { BoardState } from '../player/cueEngine.ts';
import { EvidenceCard, type CardEmphasis } from './EvidenceCard.tsx';
import {
  cameraToCenter,
  overlapArea,
  cardBounds,
  cardSize,
  nextCardAfter,
  nextWheelZoom,
  wheelAction,
  panInReach,
  pinPoint,
  readingOrder,
  viewBeside,
  type Point,
  type Rect,
} from './geometry.ts';
import { cardStringsInOrder } from './cardStrings.ts';
import { followDrag, type PointerTravel } from './followDrag.ts';
import { cardElementId, DRAGGABLE_CARD_CLASS } from './ids.ts';
import { Lightbox, type LightboxString } from './Lightbox.tsx';
import type { RevealTiming } from './reveal.ts';
import { StringLayer } from './StringLayer.tsx';
import { usePrefersReducedMotion } from './usePrefersReducedMotion.ts';
import styles from './board.module.css';

/** Props for {@link Board}. */
export interface BoardProps {
  /** The episode. Its board size is only used when there are no cards to size the cork by. */
  episode: Episode;
  /** Every evidence item in the episode. Only pinned ones are shown. */
  evidence: EvidenceList;
  /** Turns an item's `src` into a URL the browser can load. */
  imageUrl: (src: string) => string | undefined;
  /** What to show, from the cue engine's `boardStateAt`. */
  state: BoardState;
  /**
   * IDs of every item the episode pins at some point (`boardStateAt(timeline, Infinity)`).
   * Those not pinned yet lie face down. Items never pinned are not shown at all.
   */
  allPinned: readonly string[];
  /** When each item is pinned, in seconds, for the lightbox's "Comes up at". */
  pinTimes?: ReadonlyMap<string, number>;
  /**
   * Jumps the episode to a pin time (the time in the lightbox, a link). Left out, the lightbox
   * offers no jump.
   */
  onJump?: (t: number) => void;
  /**
   * True on a phone-sized screen: no string numbers, selecting the picked string again
   * follows it, and the board starts filling its area rather than fitting in it.
   */
  phoneLayout?: boolean;
  /**
   * While given, selecting a card (click, or Enter on it) hands it here instead of picking or
   * opening it: the editor uses it to choose the ends of a new string.
   */
  onChooseCard?: (item: Evidence) => void;
  /**
   * While given, cards can be dragged (the editor's tag mode): called as a card is dragged,
   * and once more with `done` when it's let go. A click without moving isn't a drag.
   */
  onDragCard?: (item: Evidence, drag: CardDrag, done: boolean) => void;
  /** Called when the picked card changes (its evidence ID, or `null` when none is). */
  onCardPicked?: (id: string | null) => void;
  /**
   * A card being moved with the keys in the editor: it gets the position readout, as a
   * dragged card does. While it's set the board leaves its own keys (Esc, O, F, numbers)
   * alone, as they're the editor's then.
   */
  movingId?: string | null;
  /**
   * True in the editor: the picked card also gets a thick outline, as a selection does in a
   * drawing app. The flag alone is easy to miss there, zoomed out to see the whole board.
   */
  outlinePicked?: boolean;
  /**
   * True in the editor: face-down cards can be picked too (selected, or reached with Tab), so
   * they can be moved before the episode pins them. Picking one doesn't turn it over.
   */
  pickFaceDown?: boolean;
}

/** How far a card has been dragged since the pointer went down on it. */
export interface CardDrag {
  /** Across, in board units (right is positive). */
  dx: number;
  /** Down, in board units. */
  dy: number;
  /** True if Alt (Option) was held when the drag began: the drag tilts the card instead. */
  tilt: boolean;
}

/** Layout settings from redstring.config.json. */
const BOARD = config.board;

/** How long each step of a card's reveal takes (pin out, turn over, pin in). */
const REVEAL: RevealTiming = {
  pinOutMs: BOARD.pinOutMs,
  flipMs: BOARD.flipMs,
  pinInMs: BOARD.pinInMs,
};

/** How big an item's card is: its own size, or the default for its type. */
const sizeOf = (item: Evidence) => cardSize(item, BOARD.cardSizes);

/** The interactive corkboard for one episode. */
export function Board(props: BoardProps) {
  const { episode, evidence, imageUrl, state, allPinned, pinTimes, onJump, phoneLayout } = props;
  const { onChooseCard, onDragCard, onCardPicked, movingId, outlinePicked, pickFaceDown } = props;
  /** The card being dragged, for its position readout. */
  const [draggingId, setDraggingId] = useState<string | null>(null);
  /** True just after a drag, so the click that ends it doesn't pick the card. */
  const justDragged = useRef(false);
  const reducedMotion = usePrefersReducedMotion();
  const animationTime = reducedMotion ? 0 : BOARD.cameraAnimationMs;
  const transformRef = useRef<ReactZoomPanPinchRef>(null);
  /** When the user last moved the camera (performance.now ms), so focus cues can back off. */
  const lastUserMove = useRef(-Infinity);
  const [openItem, setOpenItem] = useState<Evidence | null>(null);
  /** The card the viewer picked (its evidence ID), or `null`. */
  const [selectedCard, setSelectedCard] = useState<string | null>(null);
  /** The string the viewer clicked to follow (its `connect` cue ID), or `null`. */
  const [selectedString, setSelectedString] = useState<string | null>(null);
  /** True while reviewers ask to see which cards still need an image. */
  const [showNeedsImage, setShowNeedsImage] = useState(false);
  /** Where the last press on the cork started, to tell a click from a drag. */
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  /*
   * Strings already drawn when the board opened appear without animation; strings added
   * later draw in. (Cards decide the same thing for their flip themselves.)
   */
  const [initialConnections] = useState(() => new Set(state.connections.map((c) => c.cueId)));

  const byId = useMemo(() => new Map(evidence.map((item) => [item.id, item])), [evidence]);
  /**
   * Every card the episode shows, in reading order (also the Tab order). Each one stays in
   * the page from the start, face down until it's pinned, so it can turn over in place.
   */
  const cardItems = useMemo(() => {
    const items = allPinned.flatMap((id) => byId.get(id) ?? []);
    const boxes = items.map((item) => ({ x: item.board.x, y: item.board.y, ...sizeOf(item) }));

    return readingOrder(boxes, BOARD.readingRowTolerance).map((i) => items[i]!);
  }, [allPinned, byId]);
  const pinned = new Set(state.pinned);
  /** True if a card can be picked: it's face up, or face down where the editor allows it. */
  const canPick = (id: string) => pinned.has(id) || (pickFaceDown === true && byId.has(id));
  /** The card being dragged or moved with the keys, as it stands now, for its readout. */
  const readoutId = draggingId ?? movingId ?? null;
  const dragged = readoutId === null ? undefined : byId.get(readoutId);
  /** Every card's box on the board, for sizing the cork and placing string labels clear of them. */
  const cardRects = useMemo(
    () => cardItems.map((item) => ({ x: item.board.x, y: item.board.y, ...sizeOf(item) })),
    [cardItems],
  );
  /*
   * The cork is drawn just big enough for every card the episode will show, so the whole
   * board isn't mostly empty cork. Cards keep their evidence.json positions; the content is
   * shifted so the outermost cards sit `boardPadding` from the cork's edge.
   */
  const bounds = useMemo(
    () =>
      cardBounds(cardRects, BOARD.boardPadding) ?? {
        x: 0,
        y: 0,
        width: episode.board.width,
        height: episode.board.height,
      },
    [cardRects, episode.board],
  );
  /** The cork's top left the last time it was drawn, in evidence.json units. */
  const corkOrigin = useRef({ x: bounds.x, y: bounds.y });

  /*
   * The cork grows and shrinks with the cards, which shifts everything on it when its top
   * left moves (a card dragged past the edge in the editor). Move the camera by the same
   * amount, so nothing jumps on screen and a dragged card stays under the pointer.
   */
  useLayoutEffect(() => {
    const shiftX = bounds.x - corkOrigin.current.x;
    const shiftY = bounds.y - corkOrigin.current.y;

    corkOrigin.current = { x: bounds.x, y: bounds.y };
    moveCameraWithCork(transformRef.current, shiftX, shiftY);
  }, [bounds.x, bounds.y]);

  /** A pushpin for every card on the board, face up or face down. */
  const pins = useMemo(
    () =>
      new Map<string, Point>(
        cardItems.map((item) => [
          item.id,
          pinPoint(item.board, sizeOf(item).width, BOARD.pinOffset),
        ]),
      ),
    [cardItems],
  );

  /*
   * The picked card and string, if they're still on the board: seeking back before a cue
   * turns its card over or removes its string, and the selection with it.
   */
  const card = selectedCard !== null && canPick(selectedCard) ? selectedCard : null;
  const selected = state.connections.find((c) => c.cueId === selectedString) ?? null;
  /** The picked card's strings, in number order. */
  const numberedStrings = card ? cardStringsInOrder(card, state.connections, pins) : [];
  const cardStrings = numberedStrings.map((s) => s.connection);
  /** The card that following the picked string leads to: its other end from the picked card. */
  const followId = selected
    ? numberedStrings.find((s) => s.connection.cueId === selected.cueId)?.other
    : undefined;
  const followItem = followId ? byId.get(followId) : undefined;
  /** Strings to pick out: the picked string alone, or else all of the picked card's strings. */
  const highlighted = selected ? [selected] : card || showNeedsImage ? cardStrings : null;
  /** Face-up cards that should have an image and don't (only while an episode is drafted). */
  const missingImages = cardItems.filter((item) => pinned.has(item.id) && needsImage(item));
  /**
   * Cards to pick out with a glow while the rest fade: those still needing an image, if
   * reviewers asked, otherwise the cards at the ends of the strings picked out.
   */
  const linked =
    showNeedsImage && missingImages.length
      ? new Set(missingImages.map((item) => item.id))
      : highlighted
        ? new Set([...(card ? [card] : []), ...highlighted.flatMap((c) => [c.from, c.to])])
        : null;
  /** How a card stands out: picked, joined to what's picked, or faded. */
  const emphasisOf = (id: string): CardEmphasis | undefined =>
    !linked
      ? undefined
      : id === card && !showNeedsImage
        ? 'selected'
        : linked.has(id)
          ? 'linked'
          : 'faded';

  /**
   * Picks a card (clicked, or reached by following a string), centers it and zooms in so it's
   * readable.
   */
  const selectCard = (item: Evidence) => {
    setShowNeedsImage(false);
    setSelectedCard(item.id);
    setSelectedString(null);
    centerOn(transformRef.current, document.getElementById(cardElementId(item.id)), animationTime);
  };

  /**
   * Picks out one string, then (once its label is drawn) centers the label and zooms in so
   * it's readable.
   *
   * @param cueId The string's cue ID.
   */
  const selectString = (cueId: string) => {
    setSelectedString(cueId);
    requestAnimationFrame(() =>
      centerOn(
        transformRef.current,
        boardRef.current?.querySelector('[data-string-label]') ?? null,
        animationTime,
      ),
    );
  };

  /*
   * Keys while something is picked: Esc steps back (from one string to the card's strings,
   * then to nothing picked); O opens the picked card; a number picks out that string; F
   * follows the picked string.
   */
  const picking = selected !== null || card !== null;
  const cardItem = card ? (byId.get(card) ?? null) : null;
  const numberedCueIds = numberedStrings.map((s) => s.connection.cueId);

  /**
   * After a click on bare cork, makes Tab carry on from there, as it does after a click in a
   * document: Tab goes to the next card in reading order, Shift+Tab to the one before. (The
   * pan-and-zoom library cancels the press, so the browser doesn't do this by itself.)
   *
   * It focuses the next face-up card's slot, which comes just before the card's button, or the
   * end marker after the last card. Nothing shows: the slot isn't a control, and it stops
   * being focusable once focus moves on. (Letting go of focus at once would do in Chrome and
   * Firefox, but Safari then forgets the place.) This also takes focus, and so the flag, off
   * the card that had it.
   *
   * @param surface The cork.
   * @param clientX Where the click was, from the left of the window.
   * @param clientY Where the click was, from the top of the window.
   */
  const startTabFrom = (surface: HTMLElement, clientX: number, clientY: number) => {
    const box = surface.getBoundingClientRect();
    const scale = box.width / bounds.width || 1;
    const point = {
      x: (clientX - box.left) / scale + bounds.x,
      y: (clientY - box.top) / scale + bounds.y,
    };
    /* The slots are the content's first children, in reading order; the end marker follows. */
    const places = [...(surface.firstElementChild?.children ?? [])].slice(0, cardItems.length + 1);
    const next = nextCardAfter(cardRects, point, BOARD.readingRowTolerance);
    const start = places.slice(next).find((place) => !place.hasAttribute('aria-hidden'));
    const canFocus = start instanceof HTMLElement;

    if (!canFocus) {
      return;
    }

    start.tabIndex = -1;
    start.addEventListener('blur', () => start.removeAttribute('tabindex'), { once: true });
    start.focus({ preventScroll: true });
  };

  /**
   * After a drag or pinch, eases the board back if it was dragged so far that its edge is
   * past the middle of the screen. (The library's own snap-back would stop it at the screen
   * edge, so a card on the board's edge could never be brought to the middle.)
   */
  const keepInReach = (transform: ReactZoomPanPinchRef) => {
    const { wrapperComponent, contentComponent } = transform.instance;
    const { positionX, positionY, scale } = transform.state;

    if (!wrapperComponent || !contentComponent) {
      return;
    }

    const x = panInReach(
      positionX,
      contentComponent.offsetWidth * scale,
      wrapperComponent.clientWidth,
    );
    const y = panInReach(
      positionY,
      contentComponent.offsetHeight * scale,
      wrapperComponent.clientHeight,
    );
    const outOfReach = x !== positionX || y !== positionY;

    if (outOfReach) {
      transform.setTransform(x, y, scale, animationTime / 2);
    }
  };

  /**
   * A pointer went down on a card while cards can be dragged: follow it until it's let go,
   * in board units (so a drag moves the card with the pointer at any zoom). It only counts
   * as a drag once it's gone `editor.dragThresholdPx`, so a click still selects.
   */
  const startDrag = (item: Evidence, event: ReactPointerEvent<HTMLDivElement>) => {
    const isMainButton = event.button === 0;

    if (!onDragCard || !isMainButton) {
      return;
    }

    const scale = transformRef.current?.state.scale ?? 1;
    const tilt = event.altKey;
    const toBoard = ({ across, down }: PointerTravel): CardDrag => ({
      dx: across / scale,
      dy: down / scale,
      tilt,
    });

    followDrag({
      start: { x: event.clientX, y: event.clientY },
      thresholdPx: config.editor.dragThresholdPx,
      onMove: (travel) => {
        setDraggingId(item.id);
        onDragCard(item, toBoard(travel), false);
      },
      onRelease: () => setDraggingId(null),
      onDone: (travel) => {
        justDragged.current = true;
        onDragCard(item, toBoard(travel), true);
        /* A drag that ends off the card fires no click, so don't wait for one. */
        window.setTimeout(() => {
          justDragged.current = false;
        }, 0);
      },
    });
  };

  /** Records that the user moved the camera themselves. */
  const noteUserMove = () => {
    /* Only ever runs in event handlers, never while rendering. */
    lastUserMove.current = performance.now();
  };

  /** Free-explore mode: every cue applied, nothing following the clock. */
  const exploring = state.t === Infinity;

  /*
   * Show the whole board when switching to free-explore mode. Jumping to the end makes the
   * episode's last focus cue "new", which would otherwise pan to that card instead.
   */
  const previousExploring = useRef(exploring);

  /*
   * Pan to the focused card when a new focus cue fires, unless the user is driving.
   * Focus cues are for following along, so they're ignored in free-explore mode.
   */
  const focusId = state.lastFocus?.evidence ?? null;
  const previousFocus = useRef(focusId);

  /*
   * The first time a card turns over, a tip beside it says what that means, once it has
   * finished turning. With "Show whole board", every card turns over at once: the tip goes
   * on the first card in reading order.
   */
  const pinnedCount = state.pinned.length;
  const shownBefore = useRef(pinnedCount);
  const turnedOver = exploring ? cardItems[0]?.id : state.pinned.at(-1);
  const revealMs = reducedMotion ? 0 : REVEAL.pinOutMs + REVEAL.flipMs + REVEAL.pinInMs;

  /*
   * Picking a card is what the first tip asks for, so it puts that tip away. The first card
   * picked that has strings gets a tip on how they work; picking another card, or none,
   * puts that one away.
   */
  const hasStrings = numberedStrings.length > 0;

  /*
   * Opening a card is what the pick tip ends with, so it puts that away. The first card
   * opened gets a tip on its tabs, beside them (cards with only one part have no tabs, and
   * no tip).
   */
  const openId = openItem?.id ?? null;

  /**
   * A card was clicked: pick it (moving over to it if it's partly out of view), or open it
   * if it's already picked. While the editor is choosing cards, it gets the card instead.
   */
  const pickCard = (item: Evidence) => {
    if (justDragged.current) {
      justDragged.current = false;

      return;
    }

    if (onChooseCard) {
      onChooseCard(item);

      return;
    }

    if (item.id === card) {
      setOpenItem(item);
    } else {
      selectCard(item);
    }
  };

  /** Follows the picked string to the card at its other end (its label, or F). */
  const followSelected = () => {
    if (followItem) {
      selectCard(followItem);
    }
  };

  /**
   * A string or its label was clicked: pick out that string alone, or, if it already is, go
   * back to all of the picked card's strings (in the phone layout, follow it instead). A
   * string not on the picked card drops the card.
   */
  const clickString = (cueId: string) => {
    const again = cueId === selected?.cueId;

    setShowNeedsImage(false);

    /* On a phone, selecting the picked string again follows it, as its label does. */
    if (again && phoneLayout) {
      followSelected();

      return;
    }

    if (again) {
      setSelectedString(null);

      return;
    }

    const connection = state.connections.find((c) => c.cueId === cueId);
    /** A string that isn't one of the picked card's. */
    const offPickedCard =
      card !== null &&
      connection !== undefined &&
      connection.from !== card &&
      connection.to !== card;

    if (offPickedCard) {
      setSelectedCard(null);
    }

    selectString(cueId);
  };

  /** Picks a card reached with the keyboard, the same as clicking it, and centers it smoothly. */
  const showCard = (item: Evidence) => {
    noteUserMove();
    setShowNeedsImage(false);
    setSelectedCard(item.id);
    setSelectedString(null);
    /* Next frame: after any scroll the focus caused has been undone (see above). */
    requestAnimationFrame(() =>
      centerOn(
        transformRef.current,
        document.getElementById(cardElementId(item.id)),
        animationTime,
      ),
    );
  };

  /*
   * The open item's strings for the lightbox: each one's direction on the board, numbered
   * clockwise from the top so the numbers go round like a clock.
   */
  const lightboxStrings: LightboxString[] = openItem
    ? cardStringsInOrder(openItem.id, state.connections, pins).flatMap(
        ({ connection, other, direction }) => {
          const to = byId.get(other);
          const { cueId, label, reviewed } = connection;

          if (!to) {
            return [];
          }

          return [{ cueId, to, label, reviewed, direction }];
        },
      )
    : [];

  /** Follows a string from the lightbox: shows the item at its other end, and the string on the board. */
  const followString = (string: LightboxString) => {
    setShowNeedsImage(false);
    setSelectedString(string.cueId);
    setOpenItem(string.to);
  };

  /**
   * After the lightbox closes, returns to the card it ended on (which may be another card,
   * if strings were followed): focuses it and brings it into view.
   */
  const closeLightbox = () => {
    const last = openItem;

    setOpenItem(null);

    if (!last) {
      return;
    }

    setSelectedCard(last.id);
    requestAnimationFrame(() => {
      document.getElementById(cardElementId(last.id))?.focus({ preventScroll: true });
      panToCard(transformRef.current, boardRef.current, last.id, animationTime);
    });
  };

  /*
   * The item pinned most recently, announced to screen readers as its card turns over.
   * Nothing is announced in free-explore mode, where everything is pinned at once.
   */
  const latestPinned = exploring ? undefined : byId.get(state.pinned.at(-1) ?? '');

  /*
   * When a card gets keyboard focus, the browser scrolls the board's frame to show it, in
   * one sudden jump. The board is moved by panning, not scrolling, so any such scroll is
   * turned straight back into the same shift of the board: nothing moves on screen, and the
   * smooth pan to the card (in showCard) starts from where the viewer was.
   */
  useEffect(() => {
    const transform = transformRef.current;
    const wrapper = transform?.instance.wrapperComponent;

    if (!transform || !wrapper) {
      return;
    }

    const onScroll = () => {
      const { scrollLeft: dx, scrollTop: dy } = wrapper;
      const { positionX, positionY, scale } = transform.state;

      if (!dx && !dy) {
        return;
      }

      wrapper.scrollLeft = 0;
      wrapper.scrollTop = 0;

      transform.setTransform(positionX - dx, positionY - dy, scale, 0);
    };

    wrapper.addEventListener('scroll', onScroll);

    return () => wrapper.removeEventListener('scroll', onScroll);
  }, []);

  /* Tell the editor which card is picked, so it can be moved with the keys. */
  useEffect(() => {
    onCardPicked?.(card);
  }, [card, onCardPicked]);

  useEffect(() => {
    const keysPaused = movingId != null;

    if (!picking || openItem || keysPaused) {
      return;
    }

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (selectedString !== null) {
          setSelectedString(null);
        } else {
          setSelectedCard(null);
        }

        return;
      }

      const typing = event.target instanceof Element && event.target.closest('input, textarea');
      const modified = event.ctrlKey || event.metaKey || event.altKey;

      if (typing || modified) {
        return;
      }

      const key = event.key.toLowerCase();
      const numbered = /^[1-9]$/.test(key) ? numberedCueIds[Number(key) - 1] : undefined;
      const opens = cardItem !== null && key === 'o';
      const follows = followItem !== undefined && key === 'f';

      if (opens) {
        event.preventDefault();
        setOpenItem(cardItem);
      } else if (follows) {
        event.preventDefault();
        selectCard(followItem);
      } else if (numbered === selectedString) {
        event.preventDefault();
        setSelectedString(null);
      } else if (numbered) {
        event.preventDefault();
        selectString(numbered);
      }
    };

    document.addEventListener('keydown', onKey);

    return () => document.removeEventListener('keydown', onKey);
  });

  /*
   * Scroll and trackpad-pinch zoom, handled here instead of by the library: the library
   * adds a fixed amount per pixel scrolled, which jumps wildly when zoomed out. Multiplying
   * instead zooms by the same percentage per notch at any level, like a map. Scrolling
   * sideways pans instead (see wheelAction), as far as panning by hand could.
   * A native listener is needed because React's wheel listener can't block page scrolling.
   */
  useEffect(() => {
    const board = boardRef.current;

    if (!board) {
      return;
    }

    const onWheel = (event: WheelEvent) => {
      /*
       * Over the open lightbox, the board stays put: scrolling scrolls the lightbox. A
       * trackpad pinch (a wheel event with ctrlKey) is blocked so it doesn't zoom the page.
       */
      const overLightbox =
        event.target instanceof Element && event.target.closest('dialog') !== null;
      const transform = transformRef.current;

      if (overLightbox) {
        if (event.ctrlKey) {
          event.preventDefault();
        }

        return;
      }

      if (!transform) {
        return;
      }

      event.preventDefault();
      lastUserMove.current = performance.now();
      const action = wheelAction(event);

      if (action.kind === 'pan') {
        panSideways(transform, action.pixels);

        return;
      }

      const current = transform.state.scale;
      const next = nextWheelZoom(current, event, BOARD);

      if (next !== current) {
        void transform.zoomToPoint(next, event.clientX, event.clientY, 0);
      }
    };

    board.addEventListener('wheel', onWheel, { passive: false });

    return () => board.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    if (exploring === previousExploring.current) {
      return;
    }

    previousExploring.current = exploring;

    if (exploring) {
      void transformRef.current?.fitToView({ animationTime });
    }
  }, [exploring, animationTime]);

  useEffect(() => {
    if (focusId === previousFocus.current) {
      return;
    }

    previousFocus.current = focusId;

    if (!focusId || exploring) {
      return;
    }

    const idleMs = performance.now() - lastUserMove.current;

    if (idleMs < config.player.focusIdleSec * 1000) {
      return;
    }

    panToCard(transformRef.current, boardRef.current, focusId, animationTime);
  }, [focusId, exploring, animationTime]);

  useEffect(() => {
    const before = shownBefore.current;
    const noCardTurned = pinnedCount <= before || !turnedOver;
    const text = exploring ? WHOLE_BOARD_FLIP_TEXT : undefined;

    shownBefore.current = pinnedCount;

    if (noCardTurned) {
      return;
    }

    /* Not cancelled when the next card turns over: a card no longer on screen is skipped anyway. */
    window.setTimeout(
      () => showHint('first-flip', document.getElementById(cardElementId(turnedOver)), text),
      revealMs,
    );
  }, [pinnedCount, turnedOver, exploring, revealMs]);

  useEffect(() => {
    if (!card) {
      dismissHint('first-pick');

      return;
    }

    dismissHint('first-flip');
    dismissHint('first-pick');

    if (hasStrings) {
      showHint('first-pick', document.getElementById(cardElementId(card)));
    }
  }, [card, hasStrings]);

  useEffect(() => {
    if (!openId) {
      dismissHint('first-open');

      return;
    }

    /* Next frame: once the lightbox is open and laid out. */
    const frame = requestAnimationFrame(() =>
      showHint('first-open', document.querySelector('dialog[open] [role="tablist"]')),
    );

    dismissHint('first-flip');
    dismissHint('first-pick');

    return () => cancelAnimationFrame(frame);
  }, [openId]);

  return (
    /* Motion's spring animations follow the viewer's reduced-motion setting. */
    <MotionConfig reducedMotion="user">
      <div
        ref={boardRef}
        className={styles.board}
        data-layout={phoneLayout ? 'phone' : undefined}
        data-outline-picked={outlinePicked ? '' : undefined}
      >
        <TransformWrapper
          ref={transformRef}
          disabled={openItem !== null}
          minScale={BOARD.minZoom}
          maxScale={BOARD.maxZoom}
          fitOnInit={phoneLayout ? 'cover' : true}
          /* On a phone, start at the top left, where the first card in reading order is. */
          initialPositionX={phoneLayout ? 'left' : undefined}
          initialPositionY={phoneLayout ? 'top' : undefined}
          /*
           * Zoomed out, the cork sits in the middle. Not while cards can be dragged: dragging
           * one past the edge resizes the cork, and re-centering would pull it off the pointer.
           */
          centerZoomedOut={!onDragCard}
          limitToBounds={false}
          autoAlignment={{ disabled: true }}
          doubleClick={{ disabled: true }}
          wheel={{ disabled: true }}
          /* A drag on a draggable card moves the card, not the board. */
          panning={{ excluded: [DRAGGABLE_CARD_CLASS] }}
          onPanningStart={noteUserMove}
          onPinchStart={noteUserMove}
          onPanningStop={keepInReach}
          onPinchStop={keepInReach}
        >
          <TransformComponent wrapperClass={styles.viewport}>
            {/* A click (not a drag) on bare cork clears what's picked out. */}
            <div
              className={styles.surface}
              style={{ width: bounds.width, height: bounds.height }}
              onPointerDown={(event) => {
                pressStart.current = { x: event.clientX, y: event.clientY };
              }}
              onClick={(event) => {
                const start = pressStart.current;
                const target = event.target as Element;
                const onCork =
                  target === event.currentTarget || target.parentElement === event.currentTarget;
                const moved =
                  start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5;

                if (onCork && !moved) {
                  setSelectedString(null);
                  setSelectedCard(null);
                  startTabFrom(event.currentTarget, event.clientX, event.clientY);
                }
              }}
            >
              {/* Cards and strings in evidence.json coordinates, moved to fit the cork. */}
              <div className={styles.surfaceContent} style={{ left: -bounds.x, top: -bounds.y }}>
                {cardItems.map((item) => (
                  <EvidenceCard
                    key={item.id}
                    item={item}
                    revealed={pinned.has(item.id)}
                    imageUrl={item.src ? imageUrl(item.src) : undefined}
                    {...sizeOf(item)}
                    number={allPinned.indexOf(item.id) + 1}
                    pinOffset={BOARD.pinOffset}
                    timing={reducedMotion ? null : REVEAL}
                    emphasis={emphasisOf(item.id)}
                    onPick={pickCard}
                    onOpen={setOpenItem}
                    onKeyboardFocus={showCard}
                    onDragStart={onDragCard ? startDrag : undefined}
                    pickableFaceDown={pickFaceDown}
                  />
                ))}
                {dragged && (
                  <span
                    className={styles.dragReadout}
                    style={{
                      left: dragged.board.x,
                      top: dragged.board.y + sizeOf(dragged).height + BOARD.dragReadoutGap,
                    }}
                    aria-hidden="true"
                  >
                    x {Math.round(dragged.board.x)} · y {Math.round(dragged.board.y)} · tilt{' '}
                    {dragged.board.rotate ?? 0}°
                  </span>
                )}
                {/* Where Tab carries on from after a click past the last card (see startTabFrom). */}
                <div className={styles.cardsEnd} />
                <StringLayer
                  width={bounds.x + bounds.width}
                  height={bounds.y + bounds.height}
                  pins={pins}
                  pinned={pinned}
                  timing={reducedMotion ? null : REVEAL}
                  connections={state.connections}
                  sag={BOARD}
                  cards={cardRects}
                  labels={BOARD}
                  pinColors={BOARD.pinColors}
                  initialConnections={initialConnections}
                  highlighted={highlighted ? new Set(highlighted.map((c) => c.cueId)) : null}
                  numbered={
                    card && !phoneLayout
                      ? {
                          card: cardRects[cardItems.findIndex((item) => item.id === card)]!,
                          strings: numberedStrings.map(({ connection, fromStart, other }) => ({
                            cueId: connection.cueId,
                            fromStart,
                            to: byId.get(other)?.title ?? other,
                          })),
                        }
                      : null
                  }
                  labeled={selected?.cueId ?? null}
                  followTo={followItem?.title}
                  onStringClick={clickString}
                  onFollow={followSelected}
                />
              </div>
            </div>
          </TransformComponent>
        </TransformWrapper>

        <div className={styles.controls}>
          <button
            type="button"
            data-tour="fit"
            onClick={() => {
              noteUserMove();
              void transformRef.current?.fitToView({ animationTime });
            }}
          >
            Fit board
          </button>
          {missingImages.length > 0 && (
            <button
              type="button"
              aria-pressed={showNeedsImage}
              title="Pick out the cards that still need an image"
              onClick={() => {
                setSelectedString(null);
                setSelectedCard(null);
                setShowNeedsImage((on) => !on);
              }}
            >
              Needs image ({missingImages.length})
            </button>
          )}
        </div>

        {cardItems.length === 0 && (
          /* An episode that hasn't been tagged yet has nothing to pin; say so instead of bare cork. */
          <p className={styles.emptyBoard} role="status">
            No evidence on this board yet. This episode hasn't been tagged.
          </p>
        )}

        {/* Screen readers announce each item as the hosts reach it. */}
        <p className={styles.visuallyHidden} aria-live="polite">
          {latestPinned ? `Pinned: ${latestPinned.title}` : ''}
        </p>

        <Lightbox
          item={openItem}
          imageUrl={openItem?.src ? imageUrl(openItem.src) : undefined}
          reportUrl={
            openItem
              ? evidenceIssueUrl(config.repo, {
                  episodeSlug: episode.slug,
                  episodeTitle: episode.title,
                  evidenceId: openItem.id,
                  evidenceTitle: openItem.title,
                  timeSec: state.t,
                })
              : undefined
          }
          strings={lightboxStrings}
          phoneLayout={phoneLayout}
          onFollow={followString}
          onClose={closeLightbox}
          number={openItem ? allPinned.indexOf(openItem.id) + 1 : undefined}
          pinnedAt={openItem ? pinTimes?.get(openItem.id) : undefined}
          onJump={
            onJump &&
            ((t: number) => {
              /* Close first, so the card can be seen turning over. */
              closeLightbox();
              onJump(t);
            })
          }
        />
      </div>
    </MotionConfig>
  );
}

/**
 * Moves the camera by as much as the cork's top left moved, so nothing shifts on screen.
 *
 * @param transform The pan-and-zoom, if it's ready.
 * @param shiftX How far the cork's left edge moved, in evidence.json units.
 * @param shiftY How far its top edge moved.
 */
function moveCameraWithCork(
  transform: ReactZoomPanPinchRef | null,
  shiftX: number,
  shiftY: number,
): void {
  const shifted = shiftX !== 0 || shiftY !== 0;

  if (!transform || !shifted) {
    return;
  }

  const { positionX, positionY, scale } = transform.state;

  transform.setTransform(positionX + shiftX * scale, positionY + shiftY * scale, scale, 0);
}

/**
 * Centers an element on the board (a picked card or string label) and zooms so it's readable
 * (see {@link cameraToCenter}). If it would then land under something drawn over the board
 * (marked `data-covers-board`, like the docked player), it's centered in the clear part beside
 * that instead.
 *
 * @param transform The pan-and-zoom controller.
 * @param element The element to center; nothing happens without one.
 * @param animationTime How long the move takes, in milliseconds.
 */
function centerOn(
  transform: ReactZoomPanPinchRef | null,
  element: Element | null,
  animationTime: number,
) {
  const wrapper = transform?.instance.wrapperComponent;

  if (!transform || !wrapper || !element) {
    return;
  }

  const frame = rectOf(wrapper.getBoundingClientRect());
  const screenBox = rectOf(element.getBoundingClientRect());
  const { positionX, positionY, scale } = transform.state;
  const now = { x: positionX, y: positionY, scale };
  /* The camera and the boxes are measured from the frame's top left. */
  const fromFrame = (rect: Rect): Rect => ({ ...rect, x: rect.x - frame.x, y: rect.y - frame.y });
  const box = fromFrame(screenBox);
  let area: Rect = { ...frame, x: 0, y: 0 };
  let camera = cameraToCenter(now, area, box, BOARD);

  for (const cover of document.querySelectorAll('[data-covers-board]')) {
    const covered = fromFrame(rectOf(cover.getBoundingClientRect()));
    const ratio = camera.scale / scale;
    const landed = {
      x: camera.x + (box.x - positionX) * ratio,
      y: camera.y + (box.y - positionY) * ratio,
      width: box.width * ratio,
      height: box.height * ratio,
    };
    const landsClear = overlapArea(covered, landed) === 0;

    if (landsClear) {
      continue;
    }

    area = viewBeside(area, covered);
    camera = cameraToCenter(now, area, box, BOARD);
  }

  transform.setTransform(camera.x, camera.y, camera.scale, animationTime);
}

/** A DOM box as a {@link Rect}. */
function rectOf(box: DOMRect): Rect {
  return { x: box.left, y: box.top, width: box.width, height: box.height };
}

/**
 * Pans so a card is centered, keeping the current zoom: zooming in on its own is
 * disorienting. Does nothing if the card is already fully in view.
 *
 * @param transform The pan-and-zoom controller.
 * @param board The board element, whose box is the visible area.
 * @param id The evidence ID of the card.
 * @param animationTime How long the pan takes, in milliseconds.
 */
function panToCard(
  transform: ReactZoomPanPinchRef | null,
  board: HTMLElement | null,
  id: string,
  animationTime: number,
) {
  const card = document.getElementById(cardElementId(id));

  if (!transform || !board || !card) {
    return;
  }

  const view = board.getBoundingClientRect();
  const box = card.getBoundingClientRect();
  const inView =
    box.left >= view.left &&
    box.right <= view.right &&
    box.top >= view.top &&
    box.bottom <= view.bottom;

  if (inView) {
    return;
  }

  void transform.zoomToElement(card, transform.state.scale, animationTime);
}

/**
 * Pans the board sideways, as far as dragging it could go (see {@link panInReach}).
 *
 * @param transform The pan-and-zoom controller.
 * @param pixels How far to move the view right, in screen pixels (negative moves it left).
 */
function panSideways(transform: ReactZoomPanPinchRef, pixels: number) {
  const { wrapperComponent, contentComponent } = transform.instance;
  const { positionX, positionY, scale } = transform.state;

  if (!wrapperComponent || !contentComponent) {
    return;
  }

  const x = panInReach(
    positionX - pixels,
    contentComponent.offsetWidth * scale,
    wrapperComponent.clientWidth,
  );

  if (x !== positionX) {
    transform.setTransform(x, positionY, scale, 0);
  }
}
