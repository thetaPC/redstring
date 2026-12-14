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
 * - Drag the background to pan; scroll or pinch to zoom (by the same percentage at any
 *   zoom level). "Fit board" shows everything.
 * - A focus cue pans gently to its card if it's out of view, unless the user moved the
 *   camera in the last `player.focusIdleSec` seconds (we never fight the user for the
 *   camera). It never changes the zoom.
 * - Tabbing to a card that's out of view pans to it, also without changing the zoom.
 *
 * Accessibility: cards are buttons in pin order, so Tab walks through the case in the order
 * it was told. Each newly pinned item is announced to screen readers. Animations respect the user's
 * reduced-motion setting.
 */
import { useMemo, useRef, useState, useEffect } from 'react';
import {
  TransformComponent,
  TransformWrapper,
  type ReactZoomPanPinchRef,
} from 'react-zoom-pan-pinch';
import config from '../../../redstring.config.json';
import type { Episode, Evidence, EvidenceList } from '../data/types.generated.ts';
import type { BoardState } from '../player/cueEngine.ts';
import { EvidenceCard } from './EvidenceCard.tsx';
import { cardBounds, cardSize, nextWheelZoom, pinPoint, type Point } from './geometry.ts';
import { cardElementId } from './ids.ts';
import { Lightbox } from './Lightbox.tsx';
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
export function Board({ episode, evidence, imageUrl, state, allPinned }: BoardProps) {
  const reducedMotion = usePrefersReducedMotion();
  const animationTime = reducedMotion ? 0 : BOARD.cameraAnimationMs;
  const transformRef = useRef<ReactZoomPanPinchRef>(null);
  /** When the user last moved the camera (performance.now ms), so focus cues can back off. */
  const lastUserMove = useRef(-Infinity);
  const [openItem, setOpenItem] = useState<Evidence | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  /*
   * Strings already drawn when the board opened appear without animation; strings added
   * later draw in. (Cards decide the same thing for their flip themselves.)
   */
  const [initialConnections] = useState(() => new Set(state.connections.map((c) => c.cueId)));

  const byId = useMemo(() => new Map(evidence.map((item) => [item.id, item])), [evidence]);
  /**
   * Every card the episode shows, in pin order (also the Tab order). Each one stays in the
   * page from the start, face down until it's pinned, so it can turn over in place.
   */
  const cardItems = useMemo(() => allPinned.flatMap((id) => byId.get(id) ?? []), [allPinned, byId]);
  const pinned = new Set(state.pinned);
  /*
   * The cork is drawn just big enough for every card the episode will show, so the whole
   * board isn't mostly empty cork. Cards keep their evidence.json positions; the content is
   * shifted so the outermost cards sit `boardPadding` from the cork's edge.
   */
  const bounds = useMemo(
    () =>
      cardBounds(
        cardItems.map((item) => ({ x: item.board.x, y: item.board.y, ...sizeOf(item) })),
        BOARD.boardPadding,
      ) ?? { x: 0, y: 0, width: episode.board.width, height: episode.board.height },
    [cardItems, episode.board],
  );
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

  /** Records that the user moved the camera themselves. */
  const noteUserMove = () => {
    lastUserMove.current = performance.now();
  };

  /*
   * Scroll and trackpad-pinch zoom, handled here instead of by the library: the library
   * adds a fixed amount per pixel scrolled, which jumps wildly when zoomed out. Multiplying
   * instead zooms by the same percentage per notch at any level, like a map.
   * A native listener is needed because React's wheel listener can't block page scrolling.
   */
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const onWheel = (event: WheelEvent) => {
      const transform = transformRef.current;
      if (!transform) return;
      event.preventDefault();
      lastUserMove.current = performance.now();
      const current = transform.state.scale;
      const next = nextWheelZoom(current, event, BOARD);
      if (next !== current) void transform.zoomToPoint(next, event.clientX, event.clientY, 0);
    };
    board.addEventListener('wheel', onWheel, { passive: false });
    return () => board.removeEventListener('wheel', onWheel);
  }, []);

  /** Free-explore mode: every cue applied, nothing following the clock. */
  const exploring = state.t === Infinity;

  /*
   * Show the whole board when switching to free-explore mode. Jumping to the end makes the
   * episode's last focus cue "new", which would otherwise pan to that card instead.
   */
  const previousExploring = useRef(exploring);
  useEffect(() => {
    if (exploring === previousExploring.current) return;
    previousExploring.current = exploring;
    if (exploring) void transformRef.current?.fitToView({ animationTime });
  }, [exploring, animationTime]);

  /*
   * Pan to the focused card when a new focus cue fires, unless the user is driving.
   * Focus cues are for following along, so they're ignored in free-explore mode.
   */
  const focusId = state.lastFocus?.evidence ?? null;
  const previousFocus = useRef(focusId);
  useEffect(() => {
    if (focusId === previousFocus.current) return;
    previousFocus.current = focusId;
    if (!focusId || exploring) return;
    const idleMs = performance.now() - lastUserMove.current;
    if (idleMs < config.player.focusIdleSec * 1000) return;
    panToCard(transformRef.current, boardRef.current, focusId, animationTime);
  }, [focusId, exploring, animationTime]);

  /** Brings a card into view when it's reached with the keyboard. */
  const showCard = (item: Evidence) => {
    noteUserMove();
    panToCard(transformRef.current, boardRef.current, item.id, animationTime);
  };

  /*
   * The item pinned most recently, announced to screen readers as its card turns over.
   * Nothing is announced in free-explore mode, where everything is pinned at once.
   */
  const latestPinned = exploring ? undefined : byId.get(state.pinned.at(-1) ?? '');

  return (
    <div ref={boardRef} className={styles.board}>
      <TransformWrapper
        ref={transformRef}
        minScale={BOARD.minZoom}
        maxScale={BOARD.maxZoom}
        fitOnInit
        centerZoomedOut
        limitToBounds={false}
        doubleClick={{ disabled: true }}
        wheel={{ disabled: true }}
        onPanningStart={noteUserMove}
        onPinchStart={noteUserMove}
      >
        <TransformComponent wrapperClass={styles.viewport}>
          <div className={styles.surface} style={{ width: bounds.width, height: bounds.height }}>
            {/* Cards and strings in evidence.json coordinates, moved to fit the cork. */}
            <div className={styles.surfaceContent} style={{ left: -bounds.x, top: -bounds.y }}>
              {cardItems.map((item) => (
                <EvidenceCard
                  key={item.id}
                  item={item}
                  revealed={pinned.has(item.id)}
                  imageUrl={item.src ? imageUrl(item.src) : undefined}
                  {...sizeOf(item)}
                  pinOffset={BOARD.pinOffset}
                  timing={reducedMotion ? null : REVEAL}
                  onOpen={setOpenItem}
                  onKeyboardFocus={showCard}
                />
              ))}
              <StringLayer
                width={bounds.x + bounds.width}
                height={bounds.y + bounds.height}
                pins={pins}
                pinned={pinned}
                timing={reducedMotion ? null : REVEAL}
                connections={state.connections}
                sag={BOARD}
                initialConnections={initialConnections}
              />
            </div>
          </div>
        </TransformComponent>
      </TransformWrapper>

      <div className={styles.controls}>
        <button
          type="button"
          onClick={() => {
            noteUserMove();
            void transformRef.current?.fitToView({ animationTime });
          }}
        >
          Fit board
        </button>
      </div>

      {/* Screen readers announce each item as the hosts reach it. */}
      <p className={styles.visuallyHidden} aria-live="polite">
        {latestPinned ? `Pinned: ${latestPinned.title}` : ''}
      </p>

      <Lightbox
        item={openItem}
        imageUrl={openItem?.src ? imageUrl(openItem.src) : undefined}
        onClose={() => setOpenItem(null)}
      />
    </div>
  );
}

/**
 * Pans so a card is centred, keeping the current zoom: zooming in on its own is
 * disorienting. Does nothing if the card is already fully in view.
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
  if (!transform || !board || !card) return;
  const view = board.getBoundingClientRect();
  const box = card.getBoundingClientRect();
  const inView =
    box.left >= view.left &&
    box.right <= view.right &&
    box.top >= view.top &&
    box.bottom <= view.bottom;
  if (inView) return;
  void transform.zoomToElement(card, transform.state.scale, animationTime);
}
