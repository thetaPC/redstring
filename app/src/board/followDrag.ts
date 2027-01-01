/**
 * Follows a pointer from where it went down until it's let go, for dragging a card in the
 * editor. Framework-free, so the board component only says what a drag does.
 */

/** How far the pointer has gone since it went down, in screen pixels. */
export interface PointerTravel {
  /** Across (right is positive). */
  across: number;
  /** Down. */
  down: number;
}

/** What {@link followDrag} needs. */
export interface DragOptions {
  /** Where the pointer went down. */
  start: { x: number; y: number };
  /** How far it must go before it counts as a drag (so a click is still a click). */
  thresholdPx: number;
  /** Called as the pointer moves, once it's gone far enough. */
  onMove: (travel: PointerTravel) => void;
  /** Called when it's let go, with how far it went, if it was a drag. */
  onDone: (travel: PointerTravel) => void;
  /** Called when it's let go, drag or not. */
  onRelease: () => void;
}

/**
 * Follows the pointer on the whole window until it's let go or the drag is cancelled.
 *
 * @param options Where it started, the threshold, and what to call.
 */
export function followDrag(options: DragOptions): void {
  const { start, thresholdPx, onMove, onDone, onRelease } = options;
  let moved = false;
  let travel: PointerTravel = { across: 0, down: 0 };

  const onPointerMove = (event: PointerEvent) => {
    const next = { across: event.clientX - start.x, down: event.clientY - start.y };
    const far = Math.hypot(next.across, next.down) >= thresholdPx;

    if (!moved && !far) {
      return;
    }

    moved = true;
    travel = next;
    onMove(travel);
  };

  const onPointerUp = () => {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    onRelease();

    if (moved) {
      onDone(travel);
    }
  };

  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
}
