import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  type ListViewToken,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewInstance,
} from "react-native";
import Animated from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { QuranThemeType } from "@/enums/quran";
import { QURAN_THEME_COLORS, TOTAL_PAGES } from "@/constants/Quran";
import { useQuranStore } from "@/stores/quran";
import { useAutoScroll } from "@/hooks/useAutoScroll";
import { useAudioFollowTarget } from "@/hooks/useAudioFollowTarget";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import type { LookAgain, WindowLine } from "@/components/quran/useRecitedLine";
import { followOffset, liftFlings, showsIn } from "@/utils/followScroll";
import { measureInWindow } from "@/utils/measureInWindow";
import TextPage from "@/components/quran/TextPage";
import { useFontPinch } from "@/components/quran/useFontPinch";
import { useTextLayouts } from "@/components/quran/useTextLayouts";
import { textPageHeight } from "@/utils/textLayouts";
import { useTextPlace } from "@/components/quran/useTextPlace";

// Every mushaf page number, hoisted so the list data isn't reallocated per render.
const ALL_PAGES = Array.from({ length: TOTAL_PAGES }, (_, i) => i + 1);
const pageKey = (page: number) => String(page);

// A page counts as "current" once it fills at least half the viewport.
const VIEWABILITY_CONFIG = { viewAreaCoveragePercentThreshold: 50 };
// A page above the view changing height leaves the view where it is.
const KEEP_VISIBLE = { minIndexForVisible: 0 };
// Backdrop gap between stacked pages, so each text page reads as its own card.
const PAGE_GAP = 10;

interface VerticalTextReaderProps {
  width: number;
  currentPage: number;
  quranTheme: QuranThemeType;
  fontSize: number;
  onPageChange: (page: number) => void;
  onFontSizeChange?: (size: number) => void;
  onTap?: () => void;
  onAyahLongPress?: (surah: number, ayah: number) => void;
  onSurahLongPress?: (surah: number) => void;
  onWaqfPress?: (signId: string) => void;
  selectedAyah?: { surah: number; ayah: number } | null;
  // The reader's own auto-scroll; without it the 2.x store's.
  glide?: { playing: boolean; pxPerSec: number; onPause: () => void };
  // The page being recited, null for none; without it the 2.x glyph lookup's.
  recitedPage?: number | null;
}

// Continuous vertical reader for Text mode. Text reflows, so a page's height is an
// estimate until it lays out. Each page keeps its own header/footer over a
// backdrop gap, so pages stay visually distinct rather than one endless column.
const VerticalTextReader = ({
  width,
  currentPage,
  quranTheme,
  fontSize,
  onPageChange,
  onFontSizeChange,
  onTap,
  onAyahLongPress,
  onSurahLongPress,
  onWaqfPress,
  selectedAyah,
  glide,
  recitedPage,
}: VerticalTextReaderProps) => {
  const insets = useSafeAreaInsets();
  const { getItemLayout, layoutOf, onHeight } = useTextLayouts({
    pages: ALL_PAGES.length,
    size: fontSize,
    start: insets.top,
    gap: PAGE_GAP,
    estimate: textPageHeight({ size: fontSize, width }),
  });
  const themeColors = QURAN_THEME_COLORS[quranTheme];

  // Auto-scroll glide: driven on the UI thread. A manual drag only pauses it while
  // touched (auto-resumes); reaching the end stops it. The animated ref doubles as
  // the list ref used for resume-jump scrolling below.
  const storePlaying = useQuranStore((s) => s.autoScrollPlaying);
  const storeSpeed = useQuranStore((s) => s.autoScrollSpeed);
  const playing = glide ? glide.playing : storePlaying;
  const pxPerSec = glide ? glide.pxPerSec : storeSpeed;
  const setAutoScrollPlaying = useQuranStore((s) => s.setAutoScrollPlaying);
  const pause = useCallback(() => setAutoScrollPlaying(false), [setAutoScrollPlaying]);
  const { animatedRef, scrollHandler, syncToLive, maxOffset, liveOffset, interacting } =
    useAutoScroll<number>({
      playing,
      pxPerSec,
      onReachEnd: glide ? glide.onPause : pause,
    });

  // Page heights are estimates until laid out, so after any jump the glide
  // re-seeds from the list's settled position — otherwise auto-scroll drags the
  // view back to where it was.
  const settleGlide = useCallback(() => {
    setTimeout(syncToLive, 120);
  }, [syncToLive]);

  // Read-along follow: text reflows, so there's no pixel target for a line — the
  // reliable unit is the page. When the recited verse moves onto a page that isn't
  // the one on screen, flip to it; within a page the verse tint tracks position.
  const looksUp = recitedPage === undefined;
  const lookedUp = useAudioFollowTarget(looksUp);
  const followPage = looksUp ? (lookedUp?.page ?? null) : recitedPage;
  const reduced = useReducedMotion();
  const visiblePageRef = useRef(currentPage);
  // The page a jump is on its way to; the pages passed on the way go unreported.
  const landing = useRef<number | null>(currentPage);
  const lastFollowPageRef = useRef(0);
  const away = useRef(false);
  const dragging = useRef(false);
  const lookAgain = useRef<LookAgain | null>(null);
  // The 2.x view may follow with no line told, so its page ends the hold.
  const resumesOn = useRef<number | null>(null);
  useEffect(() => {
    resumesOn.current = looksUp ? followPage : null;
  }, [looksUp, followPage]);
  const [openedAt] = useState(() => Math.max(0, currentPage - 1));
  const listRef = useRef<ViewInstance>(null);
  const contentRef = useRef<ViewInstance>(null);
  const textPlace = useTextPlace({
    view: listRef,
    content: contentRef,
    layoutOf,
    scrollTo: useCallback(
      (offset: number) => {
        animatedRef.current?.scrollToOffset({ offset, animated: false });
        settleGlide();
      },
      [animatedRef, settleGlide]
    ),
  });
  const { pageRef, onPageLayout, holdPage, release: releasePlace } = textPlace;

  // A drag holds the follow until the recited line shows again.
  const onDrag = useCallback(() => {
    releasePlace();
    landing.current = null;
    away.current = followPage !== null;
    dragging.current = true;
  }, [followPage, releasePlace]);
  const settle = useCallback(() => {
    lookAgain.current?.((line) => {
      void measureInWindow(listRef.current).then((box) => {
        if (box && !dragging.current && showsIn(line, box.y, box.height)) away.current = false;
      });
    });
  }, []);
  const onDragEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      dragging.current = false;
      if (!liftFlings(e)) settle();
    },
    [settle]
  );

  // Within a page, the list keeps the recited line in the reading band until
  // the reader drags away from it.
  const onRecitedLine = useCallback(
    (line: WindowLine, look: LookAgain) => {
      lookAgain.current = look;
      void measureInWindow(listRef.current).then((box) => {
        if (!box) return;
        const { y, height: view } = box;
        const offset = liveOffset.get();
        const top = offset + line.top - y;
        const bottom = offset + line.bottom - y;
        if (interacting.get()) away.current = true;
        else if (showsIn(line, y, view)) away.current = false;
        if (away.current) return;
        const to = followOffset({ top, bottom, offset, view, end: Number.MAX_SAFE_INTEGER });
        if (to === null) return;
        animatedRef.current?.scrollToOffset({ offset: to, animated: !reduced });
        settleGlide();
      });
    },
    [animatedRef, liveOffset, interacting, settleGlide, reduced]
  );

  const pinchGesture = useFontPinch(fontSize, onFontSizeChange);

  // A single tap toggles the reader chrome (top bar / page slider), same as the
  // page-turn reader. Runs on JS so it can call the prop directly; coexists with
  // the list's native scroll (fires only on a tap, not a drag or a pinch).
  const tapGesture = Gesture.Tap()
    .runOnJS(true)
    .requireExternalGestureToFail(pinchGesture)
    .onEnd(() => onTap?.());

  // Simultaneous: the list keeps its own scroll through either.
  const readerGestures = Gesture.Simultaneous(tapGesture, pinchGesture);

  // Report the top visible page so the store (header + resume) stays in sync.
  // onViewableItemsChanged must be referentially stable, so read the latest
  // callback through a ref instead of recreating the handler.
  const onPageChangeRef = useRef(onPageChange);
  useEffect(() => {
    onPageChangeRef.current = onPageChange;
  }, [onPageChange]);
  const onViewableItemsChanged = useMemo(
    () =>
      ({ viewableItems }: { viewableItems: ListViewToken[] }) => {
        const target = landing.current;
        if (target !== null) {
          if (!viewableItems.some(({ index }) => index === target - 1)) return;
          landing.current = null;
          settleGlide();
          visiblePageRef.current = target;
          onPageChangeRef.current(target);
          return;
        }
        const top = viewableItems[0]?.index;
        if (top != null) {
          if (top + 1 === resumesOn.current) away.current = false;
          visiblePageRef.current = top + 1;
          onPageChangeRef.current(top + 1);
        }
      },
    [settleGlide]
  );

  // External page jumps (search, goto, slider) command currentPage from outside;
  // scroll to them. Self-reported pages (the user scrolling) echo back as the same
  // value as visiblePageRef and are ignored, so the list never fights a drag.
  useEffect(() => {
    if (currentPage === (landing.current ?? visiblePageRef.current)) return;
    landing.current = currentPage;
    holdPage(currentPage);
    animatedRef.current?.scrollToIndex({ index: currentPage - 1, animated: false });
    settleGlide();
  }, [currentPage, animatedRef, settleGlide, holdPage]);

  // The page the reader opens at stays at the top while the text lays out.
  useEffect(() => {
    if (landing.current !== null) holdPage(landing.current);
  }, [holdPage]);

  // Runs after the jumps from outside, which move the same landing.
  useEffect(() => {
    // While recitation drives the view the teleprompter creep parks entirely —
    // the page flips below do all the movement (stop → flip → stop).
    const parked = followPage !== null;
    scheduleOnUI(() => {
      "worklet";
      maxOffset.set(parked ? 0 : Number.MAX_SAFE_INTEGER);
    });
    if (followPage === null) {
      lastFollowPageRef.current = 0;
      away.current = false;
      return;
    }
    const page = followPage;
    if (page === lastFollowPageRef.current || away.current) return;
    lastFollowPageRef.current = page;
    // The recited page is on screen, or a jump is on its way to it.
    if (page === (landing.current ?? visiblePageRef.current)) return;
    landing.current = page;
    holdPage(page);
    animatedRef.current?.scrollToIndex({ index: page - 1, animated: !reduced, viewPosition: 0 });
    settleGlide();
  }, [followPage, reduced, animatedRef, settleGlide, maxOffset, holdPage]);

  const separator = useCallback(
    () => <View style={{ height: PAGE_GAP, backgroundColor: themeColors.canvasOuter }} />,
    [themeColors.canvasOuter]
  );

  const renderItem = useCallback(
    ({ item }: { item: number }) => (
      <View
        ref={pageRef(item)}
        collapsable={false}
        onLayout={(e) => {
          onHeight(item, e.nativeEvent.layout.height);
          onPageLayout();
        }}>
        <TextPage
          page={item}
          current={item === currentPage}
          width={width}
          quranTheme={quranTheme}
          fontSize={fontSize}
          flow
          onAyahLongPress={onAyahLongPress}
          onSurahLongPress={onSurahLongPress}
          onWaqfPress={onWaqfPress}
          selectedAyah={selectedAyah}
          onRecitedLine={onRecitedLine}
        />
      </View>
    ),
    [
      currentPage,
      width,
      quranTheme,
      fontSize,
      onAyahLongPress,
      onSurahLongPress,
      onWaqfPress,
      selectedAyah,
      onRecitedLine,
      pageRef,
      onPageLayout,
      onHeight,
    ]
  );

  return (
    <GestureDetector gesture={readerGestures}>
      <View ref={listRef} style={{ flex: 1 }}>
        <Animated.FlatList
          innerViewRef={contentRef}
          ref={animatedRef}
          data={ALL_PAGES}
          keyExtractor={pageKey}
          renderItem={renderItem}
          ItemSeparatorComponent={separator}
          initialScrollIndex={openedAt}
          onScroll={scrollHandler}
          onContentSizeChange={onPageLayout}
          onScrollBeginDrag={onDrag}
          onScrollEndDrag={onDragEnd}
          onMomentumScrollEnd={settle}
          scrollEventThrottle={16}
          getItemLayout={getItemLayout}
          maintainVisibleContentPosition={KEEP_VISIBLE}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={VIEWABILITY_CONFIG}
          showsVerticalScrollIndicator={false}
          style={{ backgroundColor: themeColors.canvasOuter }}
          contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
          windowSize={5}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          removeClippedSubviews
        />
      </View>
    </GestureDetector>
  );
};

export default VerticalTextReader;
