import {
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { Platform, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedReaction, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";

import EnginePage from "@/components/quran/engine/EnginePage";
import type { LargeReaderProps, PageAyah } from "@/components/quran/engine/largeReader";
import { showPressSheet } from "@/components/quran/engine/sheet/showPressSheet";
import { TouchScrolledContext } from "@/components/quran/engine/TouchScrolledContext";
import { useContinuousPan } from "@/components/quran/engine/useContinuousPan";
import { useRecitedWordOn } from "@/components/quran/engine/useEngineRecitationWord";
import { useTextAnchor } from "@/components/quran/engine/PageTextSizeContext";
import type { PageLine, PageWord } from "@/components/quran/engine/useLargeTextReport";
import { Divider } from "@/components/ui/divider";
import { ENGINE_AUTO_SCROLL_SPEED_PX, TOTAL_PAGES } from "@/constants/Quran";
import { PlatformType } from "@/enums/app";
import type { AutoScrollSpeed } from "@/enums/quran";
import { PageSide } from "@/enums/quranReader";
import { useAutoScroll } from "@/hooks/useAutoScroll";
import { useRecitation } from "@/hooks/useRecitation";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useSteady } from "@/hooks/useSteady";
import { useScreenReader } from "@/hooks/useScreenReader";
import { getEnginePageIndex } from "@/services/quran-engine/engineAtlas";
import { continuousSlots } from "@/utils/continuousPage";
import { ENGINE_PAGE_FOOTER, ENGINE_PAGE_HEADER, ordinaryFillSpacing } from "@/utils/enginePageBox";
import { followOffset, showsIn } from "@/utils/followScroll";
import {
  firstLargeHeight,
  largePageInView,
  largeTops,
  textGrowth,
  type PageHeights,
} from "@/utils/largeSlots";
import type { AyahRef } from "@/utils/mushafAddress";
import { anchorOffset } from "@/utils/textAnchor";
import { mountedPages } from "@/utils/pagerWindow";
import { printsAyah, type RecitedWord } from "@/utils/recitationFollow";

const PAGES = Array.from({ length: TOTAL_PAGES }, (_, i) => i + 1);
const pageKey = (page: number) => String(page);
const BANDS = ENGINE_PAGE_HEADER + ENGINE_PAGE_FOOTER;

type PageProps = ComponentProps<typeof EnginePage>;

type SlotShared = Pick<
  PageProps,
  | "colors"
  | "dress"
  | "version"
  | "tone"
  | "scheme"
  | "onTap"
  | "onPressOpen"
  | "fill"
  | "renderPress"
  | "onContentHeight"
  | "onRecitedLine"
  | "onAnchorLine"
  | "onLandingShift"
> & {
  pageUri: (page: number) => string;
  wordsUri: (page: number) => string;
  onFooterTurn?: (page: number) => void;
};

type SlotProps = {
  page: number;
  near: boolean;
  active: boolean;
  width: number;
  height: number;
  recitedWord: RecitedWord | null;
  landingAyah: AyahRef | null;
  anchorWord: PageWord | null;
  shared: SlotShared;
};

const LargeSlot = memo(
  ({
    page,
    near,
    active,
    width,
    height,
    recitedWord,
    landingAyah,
    anchorWord,
    shared,
  }: SlotProps) => {
    const { pageUri, wordsUri, onFooterTurn, ...pageProps } = shared;
    const turn = (by: number) => {
      const next = Math.min(TOTAL_PAGES, Math.max(1, page + by));
      if (next !== page) onFooterTurn?.(next);
    };
    return (
      <View style={{ height: height + BANDS, alignItems: "center" }}>
        {near ? (
          <View
            accessibilityElementsHidden={!active}
            importantForAccessibility={active ? "auto" : "no-hide-descendants"}>
            <EnginePage
              {...pageProps}
              page={page}
              pageUri={pageUri(page)}
              wordsUri={wordsUri(page)}
              box={{ w: width, h: height }}
              side={PageSide.SINGLE}
              footerInset={0}
              active={active}
              recitedWord={recitedWord}
              landingAyah={landingAyah}
              anchorWord={anchorWord}
              onTurn={active && onFooterTurn ? turn : undefined}
            />
          </View>
        ) : null}
        {page < TOTAL_PAGES && (
          <Divider
            pointerEvents="none"
            position="absolute"
            bottom={0}
            width={width}
            alignSelf="center"
          />
        )}
      </View>
    );
  }
);
LargeSlot.displayName = "LargeSlot";

type Props = LargeReaderProps & {
  onLanded?: (at: PageAyah) => void;
  pace: AutoScrollSpeed;
  playing: boolean;
  held?: boolean;
  onPause: () => void;
  onMoving?: (moving: boolean) => void;
};

/** The pages at a larger text size in one column, each as tall as its text. */
const EngineLargeContinuous = ({
  page,
  step,
  landing = 0,
  landOn = null,
  onLanded,
  frame,
  pageUri,
  wordsUri,
  view,
  follows,
  pace,
  playing,
  held = false,
  onPause,
  onPageChange,
  onAyahJump,
  onFooterTurn,
  onMoving,
  colors,
  dress,
  version,
  tone,
  scheme,
  onTap,
  onPressOpen,
}: Props) => {
  const screenReader = useScreenReader();
  const foot = useSafeAreaInsets().bottom;
  const { box, room } = continuousSlots(frame, foot);
  const [heights, setHeights] = useState<PageHeights>(new Map());
  const estimate = firstLargeHeight(box.h, step);
  const tops = largeTops(heights, estimate, BANDS);
  const endOffset = Math.max(0, tops[TOTAL_PAGES] - room);
  const [start] = useState(page);

  const manual = Platform.OS === PlatformType.IOS && !screenReader;
  const running = playing && !held;
  // The text covers more height at a step, so the same pace covers more points.
  const pxPerSec = ENGINE_AUTO_SCROLL_SPEED_PX[pace] * textGrowth(step);
  const scroll = useAutoScroll<number>({
    playing: running,
    pxPerSec,
    initialOffset: (start - 1) * (estimate + BANDS),
    endOffset,
    onReachEnd: onPause,
    capFrames: true,
  });
  const { animatedRef, scrollHandler, jumpTo, liveOffset, layoutH, interacting, glideTarget } =
    scroll;
  const { gesture, stopPan, shiftBy, touchScrolled } = useContinuousPan(
    scroll,
    endOffset,
    manual && !held,
    running ? pxPerSec : null
  );

  // A drag holds the follow until the recited line shows again.
  const away = useSharedValue(false);
  const latest = useRef({ page, tops, onPageChange, onMoving, onLanded, landOn });
  const place = useRef({ page, landing });
  // The word a pinch was on goes back to where it was on the screen, and the
  // pages above it hold it there until the reader moves the column.
  const { anchor, release, hidden } = useTextAnchor(page);
  const holds = useRef(anchor?.page ?? null);
  const [placing, setPlacing] = useState(anchor ? null : landOn);
  useLayoutEffect(() => {
    latest.current = { page, tops, onPageChange, onMoving, onLanded, landOn };
  });

  // A page measured above the one in view moves the column by what it grew.
  // It waits for the list to lay the new height out, so the text stays still.
  const measured = useRef(heights);
  const owed = useRef(0);
  const onContentHeight = (at: number, height: number) => {
    const known = measured.current.get(at);
    if (known === height) return;
    measured.current = new Map(measured.current).set(at, height);
    setHeights(measured.current);
    if (at < (holds.current ?? place.current.page)) owed.current += height - (known ?? estimate);
  };

  // A page named from outside, or a new landing, moves the column to it.
  useLayoutEffect(() => {
    const now = place.current;
    if (now.page === page && now.landing === landing) return;
    const jumped = now.landing !== landing;
    place.current = { page, landing };
    holds.current = null;
    owed.current = 0;
    away.set(false);
    stopPan();
    jumpTo(latest.current.tops[page - 1]);
    if (jumped) setPlacing(latest.current.landOn);
  }, [page, landing, jumpTo, stopPan, away]);
  useLayoutEffect(() => {
    const by = owed.current;
    owed.current = 0;
    if (by !== 0) shiftBy(by);
  }, [heights, shiftBy]);
  const onLandingShift = useCallback(
    (shift: number | null) => {
      const at = latest.current.landOn;
      if (!at) return;
      jumpTo(latest.current.tops[at.page - 1] + Math.max(0, shift ?? 0));
      setPlacing(null);
      latest.current.onLanded?.(at);
    },
    [jumpTo]
  );

  const onAnchorLine = (at: number, { top, bottom }: PageLine) => {
    if (!anchor) return;
    // The reader has moved the column, so the word has no place to go back to.
    if (holds.current === null) return release();
    // The heights in hand: one measured a moment ago is not in `tops` yet.
    const from = largeTops(measured.current, estimate, BANDS)[at - 1] + ENGINE_PAGE_HEADER;
    owed.current = 0;
    jumpTo(anchorOffset({ top: from + top, bottom: from + bottom }, anchor.y));
    release();
  };

  const wordOn = useRecitedWordOn();
  const reciting = useRecitation();
  const index = getEnginePageIndex();
  // Where no word is marked, the page tells the line of the ayah that plays.
  const recitedOn = (at: number) =>
    wordOn(at) !== null || (index !== null && reciting !== null && printsAyah(index, at, reciting));
  // The last line told, for a follow that comes on between two lines.
  const told = useRef<{ at: number; line: PageLine } | null>(null);
  const placeOf = useCallback((at: number, line: PageLine) => {
    const top = latest.current.tops[at - 1] + ENGINE_PAGE_HEADER + line.top;
    return { top, bottom: top + line.bottom - line.top };
  }, []);
  // A move that ends with the recited line in view lets the follow go on.
  const settle = useSteady(() => {
    const last = told.current;
    if (!last || !recitedOn(last.at)) return;
    const line = placeOf(last.at, last.line);
    scheduleOnUI(() => {
      if (interacting.get()) return;
      if (showsIn(line, liveOffset.get(), layoutH.get() || room)) away.set(false);
    });
  });

  const gone = useRef(false);
  const moving = useRef(false);
  const [reportInView] = useState(() => (next: number) => {
    if (gone.current || next === place.current.page) return;
    place.current = { ...place.current, page: next };
    latest.current.onPageChange(next);
  });
  useAnimatedReaction(
    () => largePageInView(tops, liveOffset.get(), layoutH.get() || frame.height),
    (next, before) => {
      if (before !== null && next !== before) scheduleOnRN(reportInView, next);
    }
  );
  const [reportMoving] = useState(() => (next: boolean) => {
    if (gone.current) return;
    moving.current = next;
    if (next) holds.current = null;
    else settle();
    latest.current.onMoving?.(next);
  });
  useAnimatedReaction(
    () => interacting.get(),
    (next, before) => {
      if (next) away.set(true);
      if (before !== null && next !== before) scheduleOnRN(reportMoving, next);
    }
  );
  // A report on its way as the column leaves is dropped; a move ends here.
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      if (moving.current) latest.current.onMoving?.(false);
      moving.current = false;
    };
  }, []);

  const still = useReducedMotion();
  const follow = useCallback(
    (at: number, line: PageLine) => {
      const { top, bottom } = placeOf(at, line);
      const scrollOn = (offset: number) =>
        animatedRef.current?.scrollToOffset({ offset, animated: !still });
      scheduleOnUI(() => {
        if (interacting.get()) return;
        const offset = liveOffset.get();
        const height = layoutH.get() || room;
        if (showsIn({ top, bottom }, offset, height)) away.set(false);
        if (away.get()) return;
        const to = followOffset({ top, bottom, offset, view: height, end: endOffset });
        if (to === null) return;
        glideTarget.set(to);
        scheduleOnRN(scrollOn, to);
      });
    },
    [
      placeOf,
      still,
      animatedRef,
      liveOffset,
      layoutH,
      room,
      endOffset,
      interacting,
      glideTarget,
      away,
    ]
  );

  const onRecitedLine = (at: number, line: PageLine) => {
    told.current = { at, line };
    if (follows) follow(at, line);
  };
  const resume = useEffectEvent(() => {
    const last = told.current;
    if (last && recitedOn(last.at)) follow(last.at, last.line);
  });
  useEffect(() => {
    if (follows) resume();
  }, [follows]);
  const nearby = mountedPages(page);
  const spacing = ordinaryFillSpacing(box);
  const shared: SlotShared = {
    colors,
    dress,
    version,
    tone,
    scheme,
    onTap,
    onPressOpen,
    pageUri,
    wordsUri,
    onFooterTurn,
    fill: { fillHeight: false, lineSpacing: spacing },
    renderPress: (press, theme, close) =>
      showPressSheet(press, theme, close, { onGoTo: onAyahJump, view }),
    onContentHeight,
    onRecitedLine,
    onAnchorLine,
    onLandingShift,
  };

  return (
    <GestureDetector gesture={gesture}>
      <View style={[{ flex: 1 }, hidden]}>
        <TouchScrolledContext value={touchScrolled}>
          <Animated.FlatList
            ref={animatedRef}
            data={PAGES}
            keyExtractor={pageKey}
            style={{ backgroundColor: colors.paperColor }}
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={{ paddingBottom: foot }}
            initialScrollIndex={start - 1}
            initialNumToRender={3}
            windowSize={3}
            scrollEnabled={!held && !manual}
            scrollEventThrottle={16}
            onScroll={scrollHandler}
            getItemLayout={(_, index) => ({
              index,
              length: tops[index + 1] - tops[index],
              offset: tops[index],
            })}
            extraData={tops}
            renderItem={({ item }) => (
              <LargeSlot
                page={item}
                near={nearby.includes(item)}
                active={item === page}
                width={box.w}
                height={heights.get(item) ?? estimate}
                recitedWord={wordOn(item)}
                landingAyah={placing?.page === item ? placing.ayah : null}
                // Its lines settle once the page has its own height.
                anchorWord={anchor?.page === item && heights.has(item) ? anchor : null}
                shared={shared}
              />
            )}
          />
        </TouchScrolledContext>
      </View>
    </GestureDetector>
  );
};

export default EngineLargeContinuous;
