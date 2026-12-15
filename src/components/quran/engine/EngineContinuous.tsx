import { useCallback, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { Platform, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedReaction } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import EnginePage from "@/components/quran/engine/EnginePage";
import { showPressSheet } from "@/components/quran/engine/sheet/showPressSheet";
import { useContinuousPan } from "@/components/quran/engine/useContinuousPan";
import { Divider } from "@/components/ui/divider";
import { ENGINE_AUTO_SCROLL_SPEED_PX, TOTAL_PAGES } from "@/constants/Quran";
import { PlatformType } from "@/enums/app";
import type { AutoScrollSpeed } from "@/enums/quran";
import { PageSide, type ReaderView } from "@/enums/quranReader";
import { useAutoScroll } from "@/hooks/useAutoScroll";
import type { Frame } from "@/hooks/useMeasuredFrame";
import { useScreenReader } from "@/hooks/useScreenReader";
import { continuousSlots, pageMostInView } from "@/utils/continuousPage";
import { engineFillFor, ordinaryFillSpacing } from "@/utils/enginePageBox";
import { mountedPages } from "@/utils/pagerWindow";

const PAGES = Array.from({ length: TOTAL_PAGES }, (_, i) => i + 1);
const pageKey = (page: number) => String(page);

type Props = Pick<
  ComponentProps<typeof EnginePage>,
  "colors" | "dress" | "version" | "tone" | "scheme" | "onTap" | "onPressOpen"
> & {
  page: number;
  /** Changes with each jump, so a jump to the page in view lands at its top. */
  landing?: number;
  frame: Frame;
  /** The list runs to the screen's foot, over the home indicator. */
  toScreenFoot?: boolean;
  pageUri: (page: number) => string;
  wordsUri: (page: number) => string;
  view?: ReaderView;
  pace: AutoScrollSpeed;
  playing: boolean;
  held?: boolean;
  onPause: () => void;
  onPageChange: (page: number) => void;
  onPageJump: (page: number) => void;
};

const EngineContinuous = ({
  page,
  landing = 0,
  frame,
  toScreenFoot = false,
  pageUri,
  wordsUri,
  view,
  pace,
  playing,
  held,
  onPause,
  onPageChange,
  onPageJump,
  ...pageProps
}: Props) => {
  const screenReader = useScreenReader();
  const [start] = useState(page);
  // The pages zoomed in; a neighbour keeps its zoom while it stays mounted.
  const [zoomed, setZoomed] = useState<number[]>([]);
  const onZoomed = useCallback(
    (p: number, on: boolean) =>
      setZoomed((prev) => {
        if (on === prev.includes(p)) return prev;
        return on ? [...prev, p] : prev.filter((other) => other !== p);
      }),
    []
  );
  const insets = useSafeAreaInsets();
  const foot = toScreenFoot ? insets.bottom : 0;
  const { box, length, endOffset } = continuousSlots(frame, foot);
  const w = box.w;
  // Only the page in view holds the list while zoomed in.
  const canScroll = !held && !zoomed.includes(page);
  const manual = Platform.OS === PlatformType.IOS && !screenReader;
  const scroll = useAutoScroll<number>({
    playing: playing && canScroll,
    pxPerSec: ENGINE_AUTO_SCROLL_SPEED_PX[pace],
    initialOffset: (start - 1) * length,
    endOffset,
    onReachEnd: onPause,
    capFrames: true,
  });
  const { animatedRef, scrollHandler, jumpTo, liveOffset, layoutH } = scroll;
  const { gesture, stopPan } = useContinuousPan(scroll, endOffset, manual && canScroll);

  const position = useRef<{
    page: number;
    landing: number;
    inView: number;
    pending: number | null;
    onPageChange: (next: number) => void;
  }>({ page, landing, inView: page, pending: null, onPageChange });
  useLayoutEffect(() => {
    position.current.onPageChange = onPageChange;
  }, [onPageChange]);
  useLayoutEffect(() => {
    const current = position.current;
    if (current.page === page && current.landing === landing) return;
    current.page = page;
    current.landing = landing;
    // A jump within the page in view reports no change, so it waits for none.
    current.pending = current.inView === page ? null : page;
    if (manual) stopPan();
    jumpTo((page - 1) * length);
  }, [page, landing, length, jumpTo, manual, stopPan]);

  // A programmatic jump owns the place until its destination is most in view.
  const [reportInView] = useState(() => (next: number) => {
    const current = position.current;
    current.inView = next;
    if (current.pending !== null) {
      if (next === current.pending) current.pending = null;
      return;
    }
    if (next === current.page) return;
    current.page = next;
    current.onPageChange(next);
  });
  const viewHeight = frame.height;
  useAnimatedReaction(
    () => pageMostInView(liveOffset.get(), length, layoutH.get() || viewHeight),
    (next, before) => {
      if (next !== before) scheduleOnRN(reportInView, next);
    }
  );

  // Every slot has a fixed extent; only the nearby slots own native pages.
  const nearby = mountedPages(page);
  const spacing = ordinaryFillSpacing(box);
  const list = (
    <Animated.FlatList
      ref={animatedRef}
      data={PAGES}
      keyExtractor={pageKey}
      style={{ backgroundColor: pageProps.colors.paperColor }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingBottom: foot }}
      initialScrollIndex={start - 1}
      initialNumToRender={3}
      windowSize={3}
      scrollEnabled={canScroll && !manual}
      scrollEventThrottle={16}
      onScroll={scrollHandler}
      onTouchStart={() => {
        position.current.pending = null;
      }}
      getItemLayout={(_, index) => ({ index, length, offset: index * length })}
      renderItem={({ item }) => (
        <View style={{ height: length, alignItems: "center" }}>
          {nearby.includes(item) ? (
            <View
              accessibilityElementsHidden={item !== page}
              importantForAccessibility={item === page ? "auto" : "no-hide-descendants"}>
              <EnginePage
                {...pageProps}
                page={item}
                pageUri={pageUri(item)}
                wordsUri={wordsUri(item)}
                box={box}
                fill={engineFillFor(item, spacing)}
                side={PageSide.SINGLE}
                footerInset={0}
                active={item === page}
                onZoomed={onZoomed}
                renderPress={(press, theme, close) =>
                  showPressSheet(press, theme, close, { onGoTo: onPageJump, view })
                }
              />
            </View>
          ) : null}
          {item < TOTAL_PAGES && (
            <Divider
              pointerEvents="none"
              position="absolute"
              bottom={0}
              width={w}
              alignSelf="center"
            />
          )}
        </View>
      )}
    />
  );
  return (
    <GestureDetector gesture={gesture}>
      <View style={{ flex: 1 }}>{list}</View>
    </GestureDetector>
  );
};

export default EngineContinuous;
