import { use } from "react";
import { usePanGesture } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";

import { PageTurnContext, type PageTurn } from "@/components/quran/engine/PageTurnContext";
import { swipePages } from "@/utils/engineSwipe";
import { draggedPosition, farUnit } from "@/utils/pageTurn";
import { TAP_MAX_MOVE_PT } from "@/utils/readerGestures";

// A sideways drag that turns by pages in reading order, on the engine's
// stated swipe rule; a zoomed page keeps its drags for panning. In a pager
// the page moves with the finger, all on the UI thread.
export const usePageSwipe = (
  testID: string,
  onSwipe: ((pages: number) => void) | undefined,
  zoomed: boolean
) => {
  const turn = use(PageTurnContext);
  // In a pager every sheet takes the drag: a quick second flick lands on the
  // page still sliding in, before React knows it is the one in hand.
  return useTurnDrag(testID, turn, onSwipe, (turn !== null || onSwipe !== undefined) && !zoomed);
};

/** The drag itself: it moves the pager it is given, or reports a count of pages. */
export const useTurnDrag = (
  testID: string,
  turn: PageTurn | null,
  onSwipe: ((pages: number) => void) | undefined,
  enabled: boolean
) =>
  usePanGesture({
    testID,
    enabled,
    // A second finger is a pinch, not a turn.
    maxPointers: 1,
    activeOffsetX: [-TAP_MAX_MOVE_PT, TAP_MAX_MOVE_PT],
    failOffsetY: [-TAP_MAX_MOVE_PT, TAP_MAX_MOVE_PT],
    onActivate: (e) => {
      if (!turn) return;
      // From where the page stands, so it neither jumps by the distance the
      // drag waited for nor drops a turn still sliding.
      turn.origin.set(turn.position.get() - e.translationX / turn.step);
      scheduleOnRN(turn.onGrab, turn.target.get());
    },
    onUpdate: (e) => {
      if (!turn) return;
      const at = turn.origin.get() + e.translationX / turn.step;
      turn.position.set(draggedPosition(at, turn.target.get(), turn.total));
    },
    // Only a drag that ends turns; a failed or cancelled one turns nothing.
    onDeactivate: (e) => {
      const pages = e.canceled
        ? 0
        : swipePages({ dx: e.translationX, dy: e.translationY, vx: e.velocityX });
      if (!turn) {
        if (pages !== 0 && onSwipe) scheduleOnRN(onSwipe, pages);
        return;
      }
      const from = turn.target.get();
      const to = Math.min(turn.total, Math.max(1, from + pages));
      const far = farUnit(turn.position.get(), to);
      turn.settle(to, e.velocityX / turn.step);
      // The unit itself, not a count from it: a quick second flick may let go
      // before the first turn has rendered.
      if (to !== from) scheduleOnRN(turn.onTurn, to, far);
    },
  });
