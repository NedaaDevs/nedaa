import { useCallback, useRef } from "react";
import type {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewInstance,
  ViewInstance,
} from "react-native";

import { useSheetLeaves } from "@/components/quran/engine/useSheetLeaves";
import type { LookAgain, WindowLine } from "@/components/quran/useRecitedLine";
import { useTextPlace } from "@/components/quran/useTextPlace";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { followOffset, liftFlings, showsIn } from "@/utils/followScroll";

/** Keeps the recited line in view in a page that scrolls itself. */
export const usePageFollowScroll = (enabled: boolean) => {
  const ref = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const away = useRef(false);
  const dragging = useRef(false);
  const reduced = useReducedMotion();
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = e.nativeEvent.contentOffset.y;
  }, []);
  const contentRef = useRef<ViewInstance>(null);
  const { pageRef, onPageLayout, release } = useTextPlace({
    view: ref,
    content: contentRef,
    scrollTo: useCallback((y: number) => ref.current?.scrollTo({ y, animated: false }), []),
  });
  // The reader's drag holds the follow until the line is in view again.
  const onDrag = useCallback(() => {
    release();
    away.current = true;
    dragging.current = true;
  }, [release]);
  const lookAgain = useRef<LookAgain | null>(null);
  const settle = useCallback(() => {
    lookAgain.current?.((line) =>
      ref.current?.measureInWindow((_x, y, _w, view) => {
        if (!dragging.current && showsIn(line, y, view)) away.current = false;
      })
    );
  }, []);
  const onDragEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      dragging.current = false;
      if (!liftFlings(e)) settle();
    },
    [settle]
  );
  // The reader's own fling moves the page as the finger did.
  const onMomentumBegin = useCallback(() => {
    if (away.current) dragging.current = true;
  }, []);
  const onMomentumEnd = useCallback(() => {
    dragging.current = false;
    settle();
  }, [settle]);
  // A page that has slid out of sight opens at its top again.
  useSheetLeaves(() => {
    release();
    away.current = false;
    ref.current?.scrollTo({ y: 0, animated: false });
  });
  const follow = useCallback(
    (line: WindowLine, look: LookAgain) => {
      lookAgain.current = look;
      const scroll = ref.current;
      if (!enabled || !scroll) return;
      scroll.measureInWindow((_x, y, _w, view) => {
        const top = offset.current + line.top - y;
        const bottom = offset.current + line.bottom - y;
        if (dragging.current) return;
        if (showsIn(line, y, view)) away.current = false;
        if (away.current) return;
        const to = followOffset({
          top,
          bottom,
          offset: offset.current,
          view,
          end: Number.MAX_SAFE_INTEGER,
        });
        if (to !== null) scroll.scrollTo({ y: to, animated: !reduced });
      });
    },
    [enabled, reduced]
  );
  return {
    ref,
    onScroll,
    onDrag,
    onDragEnd,
    onMomentumBegin,
    onMomentumEnd,
    follow,
    contentRef,
    pageRef,
    onPageLayout,
  };
};
