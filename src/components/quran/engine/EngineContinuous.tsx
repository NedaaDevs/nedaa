import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { Platform, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedReaction } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import EnginePage from "@/components/quran/engine/EnginePage";
import type { AyahJump } from "@/components/quran/engine/sheet/pagePress";
import { showPressSheet } from "@/components/quran/engine/sheet/showPressSheet";
import { useContinuousPan } from "@/components/quran/engine/useContinuousPan";
import { useRecitedWordOn } from "@/components/quran/engine/useEngineRecitationWord";
import { Divider } from "@/components/ui/divider";
import { TouchScrolledContext } from "@/components/quran/engine/TouchScrolledContext";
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
import type { RecitedWord } from "@/utils/recitationFollow";

const PAGES = Array.from({ length: TOTAL_PAGES }, (_, i) => i + 1);
const pageKey = (page: number) => String(page);

type PageLook = Pick<
  ComponentProps<typeof EnginePage>,
  "colors" | "dress" | "version" | "tone" | "scheme" | "onTap" | "onPressOpen"
>;

// What every slot's page shares; kept still so a slot redraws only for its own props.
type SlotShared = {
  look: PageLook;
  pageUri: (page: number) => string;
  wordsUri: (page: number) => string;
  box: { w: number; h: number };
  spacing: number;
  length: number;
  onZoomed: (page: number, zoomed: boolean) => void;
  onFooterTurn?: (page: number) => void;
  renderPress: NonNullable<ComponentProps<typeof EnginePage>["renderPress"]>;
};

type SlotProps = {
  page: number;
  // The slot owns a native page: the page in view or a neighbour.
  near: boolean;
  active: boolean;
  recitedWord: RecitedWord | null;
  shared: SlotShared;
};

// One page's slot in the list, with a divider under every page but the last.
const ContinuousSlotView = ({ page, near, active, recitedWord, shared }: SlotProps) => {
  const { onFooterTurn } = shared;
  const turn = (by: number) => {
    const next = Math.min(TOTAL_PAGES, Math.max(1, page + by));
    if (next !== page) onFooterTurn?.(next);
  };
  return (
    <View style={{ height: shared.length, alignItems: "center" }}>
      {near ? (
        <View
          accessibilityElementsHidden={!active}
          importantForAccessibility={active ? "auto" : "no-hide-descendants"}>
          <EnginePage
            {...shared.look}
            page={page}
            pageUri={shared.pageUri(page)}
            wordsUri={shared.wordsUri(page)}
            box={shared.box}
            fill={engineFillFor(page, shared.spacing)}
            side={PageSide.SINGLE}
            footerInset={0}
            active={active}
            recitedWord={recitedWord}
            onZoomed={shared.onZoomed}
            onTurn={active && onFooterTurn ? turn : undefined}
            renderPress={shared.renderPress}
          />
        </View>
      ) : null}
      {page < TOTAL_PAGES && (
        <Divider
          pointerEvents="none"
          position="absolute"
          bottom={0}
          width={shared.box.w}
          alignSelf="center"
        />
      )}
    </View>
  );
};
const ContinuousSlot = memo(ContinuousSlotView);

type Props = PageLook & {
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
  // A similar ayah's Go to.
  onAyahJump: (jump: AyahJump) => void;
  /** A screen reader's turn from the foot of the page in view. */
  onFooterTurn?: (page: number) => void;
  /** The reader's finger or its coast starts or stops moving the list. */
  onMoving?: (moving: boolean) => void;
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
  const { w, h } = box;
  // Only the page in view holds the list while zoomed in.
  const zoomedHere = zoomed.includes(page);
  const canScroll = !held && !zoomedHere;
  // A zoomed page in view stops the glide, so its control shows it stopped.
  useEffect(() => {
    if (playing && zoomedHere) onPause();
  }, [playing, zoomedHere, onPause]);
  const manual = Platform.OS === PlatformType.IOS && !screenReader;
  const scroll = useAutoScroll<number>({
    playing: playing && canScroll,
    pxPerSec: ENGINE_AUTO_SCROLL_SPEED_PX[pace],
    initialOffset: (start - 1) * length,
    endOffset,
    onReachEnd: onPause,
    capFrames: true,
  });
  const { animatedRef, scrollHandler, jumpTo, liveOffset, layoutH, interacting } = scroll;
  const { gesture, stopPan, touchScrolled } = useContinuousPan(
    scroll,
    endOffset,
    manual && canScroll,
    playing && canScroll ? ENGINE_AUTO_SCROLL_SPEED_PX[pace] : null
  );

  const position = useRef<{
    page: number;
    landing: number;
    inView: number;
    pending: number | null;
    onPageChange: (next: number) => void;
    onMoving?: (moving: boolean) => void;
  }>({ page, landing, inView: page, pending: null, onPageChange, onMoving });
  useLayoutEffect(() => {
    position.current.onPageChange = onPageChange;
    position.current.onMoving = onMoving;
  }, [onPageChange, onMoving]);
  useLayoutEffect(() => {
    const current = position.current;
    if (current.page === page && current.landing === landing) return;
    current.page = page;
    current.landing = landing;
    // A jump within the page in view reports no change, so it waits for none.
    current.pending = current.inView === page ? null : page;
    // A jump ends the reader's movement, so the next drag is reported again.
    if (manual) stopPan();
    if (interacting.get()) interacting.set(false);
    jumpTo((page - 1) * length);
  }, [page, landing, length, jumpTo, manual, stopPan, interacting]);

  // Set when the list leaves: a report that arrives after, as on a remount
  // mid-touch, is dropped, so it cannot write over a newer place.
  const gone = useRef(false);
  // A programmatic jump owns the place until its destination is most in view.
  const [reportInView] = useState(() => (next: number) => {
    if (gone.current) return;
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
  // Says only a change; a list that leaves mid-move says it stopped.
  const moving = useRef(false);
  const [reportMoving] = useState(() => (next: boolean) => {
    if (gone.current) return;
    moving.current = next;
    position.current.onMoving?.(next);
  });
  useAnimatedReaction(
    () => interacting.get(),
    (next, before) => {
      if (before !== null && next !== before) scheduleOnRN(reportMoving, next);
    }
  );
  useEffect(
    () => () => {
      gone.current = true;
      if (moving.current) position.current.onMoving?.(false);
    },
    []
  );
  const viewHeight = frame.height;
  useAnimatedReaction(
    () => pageMostInView(liveOffset.get(), length, layoutH.get() || viewHeight),
    (next, before) => {
      if (next !== before) scheduleOnRN(reportInView, next);
    }
  );

  // Every slot has a fixed extent; only the nearby slots own native pages.
  const nearby = mountedPages(page);
  const wordOn = useRecitedWordOn();
  const renderPress = useCallback<SlotShared["renderPress"]>(
    (press, theme, close) => showPressSheet(press, theme, close, { onGoTo: onAyahJump, view }),
    [onAyahJump, view]
  );
  const shared = useMemo<SlotShared>(
    () => ({
      look: { colors, dress, version, tone, scheme, onTap, onPressOpen },
      pageUri,
      wordsUri,
      box: { w, h },
      spacing: ordinaryFillSpacing({ w, h }),
      length,
      onZoomed,
      onFooterTurn,
      renderPress,
    }),
    [
      colors,
      dress,
      version,
      tone,
      scheme,
      onTap,
      onPressOpen,
      pageUri,
      wordsUri,
      w,
      h,
      length,
      onZoomed,
      onFooterTurn,
      renderPress,
    ]
  );
  const list = (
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
      scrollEnabled={canScroll && !manual}
      scrollEventThrottle={16}
      onScroll={scrollHandler}
      onTouchStart={() => {
        position.current.pending = null;
      }}
      getItemLayout={(_, index) => ({ index, length, offset: index * length })}
      renderItem={({ item }) => (
        <ContinuousSlot
          page={item}
          near={nearby.includes(item)}
          active={item === page}
          recitedWord={wordOn(item)}
          shared={shared}
        />
      )}
    />
  );
  return (
    <GestureDetector gesture={gesture}>
      <View style={{ flex: 1 }}>
        <TouchScrolledContext value={touchScrolled}>{list}</TouchScrolledContext>
      </View>
    </GestureDetector>
  );
};

export default EngineContinuous;
