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
import type { PageInfo } from "@quran.ws/qvp-react-native";
import { Platform, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import EnginePage from "@/components/quran/engine/EnginePage";
import { useTextAnchor } from "@/components/quran/engine/PageTextSizeContext";
import type { PageLine } from "@/components/quran/engine/useLargeTextReport";
import type { AyahJump } from "@/components/quran/engine/sheet/pagePress";
import { showPressSheet } from "@/components/quran/engine/sheet/showPressSheet";
import { useContinuousPan } from "@/components/quran/engine/useContinuousPan";
import { useRecitedWordOn } from "@/components/quran/engine/useEngineRecitationWord";
import { Divider } from "@/components/ui/divider";
import { TouchScrolledContext } from "@/components/quran/engine/TouchScrolledContext";
import { ENGINE_AUTO_SCROLL_SPEED_PX, TOTAL_PAGES } from "@/constants/Quran";
import { LANDING_READY_CAP_MS, REST_REACH_MS } from "@/constants/QuranEngine";
import { PlatformType } from "@/enums/app";
import type { AutoScrollSpeed } from "@/enums/quran";
import { PageSide, type ReaderView } from "@/enums/quranReader";
import { useAutoScroll } from "@/hooks/useAutoScroll";
import type { Frame } from "@/hooks/useMeasuredFrame";
import { useScreenReader } from "@/hooks/useScreenReader";
import { ayahLandingOffset, continuousSlots, pageMostInView } from "@/utils/continuousPage";
import { ENGINE_PAGE_HEADER, engineFillFor, ordinaryFillSpacing } from "@/utils/enginePageBox";
import type { AyahRef } from "@/utils/mushafAddress";
import { anchorOffset, type TextAnchor } from "@/utils/textAnchor";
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
  onLandingShift: (shift: number | null) => void;
  onAnchorLine: (page: number, line: PageLine) => void;
  // A list slot's page has loaded.
  onSlotLoad: (info: PageInfo) => void;
};

type SlotProps = {
  page: number;
  // The slot owns a native page: the page in view or a neighbour.
  near: boolean;
  active: boolean;
  recitedWord: RecitedWord | null;
  // The ayah a jump lands on, given only to the page that places it.
  landingAyah: AyahRef | null;
  anchorWord?: TextAnchor | null;
  shared: SlotShared;
  // The landing probe's slot, whose load is not a list slot's.
  probe?: boolean;
};

// One page's slot in the list, with a divider under every page but the last.
const ContinuousSlotView = ({
  page,
  near,
  active,
  recitedWord,
  landingAyah,
  anchorWord,
  shared,
  probe = false,
}: SlotProps) => {
  const { onFooterTurn, onSlotLoad } = shared;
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
            landingAyah={landingAyah}
            onLandingShift={shared.onLandingShift}
            anchorWord={anchorWord}
            onAnchorLine={shared.onAnchorLine}
            onPageLoad={probe ? undefined : onSlotLoad}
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

// An ayah a jump lands on, and the page that prints it.
type AyahLanding = { page: number; ayah: AyahRef };

export const CONTINUOUS_LANDING_PROBE = "continuous-landing-probe";

type Props = PageLook & {
  page: number;
  /** Changes with each jump, so a jump to the page in view lands at its top. */
  landing?: number;
  /** The ayah that jump lands on, and its page; null lands at the page's top. */
  landOn?: AyahLanding | null;
  frame: Frame;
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
  /** A landing shows: its line rests, or its page's top shows in its stead. */
  onLanded?: (at: AyahLanding) => void;
};

const EngineContinuous = ({
  page,
  landing = 0,
  landOn = null,
  frame,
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
  onLanded,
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
  // The list runs to the screen's foot, over the home indicator.
  const foot = insets.bottom;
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
  // The offset a landing rests at while it names the ayah's page; -1 for none.
  const restAt = useSharedValue(-1);
  const restReached = useSharedValue(false);
  const restTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Set when the list leaves: a report that arrives after, as on a remount
  // mid-touch, is dropped, so it cannot write over a newer place.
  const gone = useRef(false);
  // The list leaves a landing's rest: the page then most in view is named.
  const [leaveRest] = useState(() => () => {
    if (gone.current) return;
    const current = position.current;
    current.pending = null;
    if (current.inView === current.page) return;
    current.page = current.inView;
    current.onPageChange(current.inView);
  });

  // The ayah the latest jump waits to place, and the page the list holds
  // meanwhile (`from`), until the ayah's page reports ready or failed.
  const [placeFor, setPlaceFor] = useState(landing);
  const [place, setPlace] = useState<(AyahLanding & { from: number }) | null>(null);
  const [shown, setShown] = useState(page);
  if (placeFor !== landing) {
    setPlaceFor(landing);
    setPlace(landOn && { ...landOn, from: place ? place.from : shown });
  } else if (!place && shown !== page) setShown(page);
  const viewHeight = frame.height;
  // The place and the zoomed pages, read by a report that keeps one identity.
  const landingNow = useRef({ place, zoomed, onLanded });
  useLayoutEffect(() => {
    landingNow.current = { place, zoomed, onLanded };
  }, [place, zoomed, onLanded]);
  // Ends the wait and, unless the reader moved elsewhere, hands the landing on; once.
  const [settle] = useState(() => (handOn = true) => {
    const now = landingNow.current;
    if (!now.place) return;
    landingNow.current = { ...now, place: null };
    setPlace(null);
    if (handOn) now.onLanded?.({ page: now.place.page, ayah: now.place.ayah });
  });
  // The probe's page after the move: drawn over the ayah's slot until that
  // slot's own page loads, so the landed page never shows blank.
  const [cover, setCover] = useState<(AyahLanding & { landing: number }) | null>(null);
  // The cover's slot top in list offsets, -1 while the probe measures. Set on
  // the UI thread with the move, so the cover shows in the frame the list moves.
  const coverTop = useSharedValue(-1);
  const onSlotLoad = useCallback(
    ({ page: loaded }: PageInfo) => setCover((now) => (now?.page === loaded ? null : now)),
    []
  );
  useLayoutEffect(() => {
    position.current.onPageChange = onPageChange;
    position.current.onMoving = onMoving;
  }, [onPageChange, onMoving]);
  useLayoutEffect(() => {
    const current = position.current;
    if (current.page === page && current.landing === landing) return;
    // A page change without a new landing leaves the landing's page.
    if (current.landing === landing && page !== landingNow.current.place?.page) settle(false);
    restAt.set(-1);
    clearTimeout(restTimer.current);
    current.page = page;
    current.landing = landing;
    // A jump ends the reader's movement, so the next drag is reported again.
    if (manual) stopPan();
    if (interacting.get()) interacting.set(false);
    // A landing on an ayah holds the list until its page is ready.
    if (landingNow.current.place) {
      current.pending = null;
      return;
    }
    // A jump within the page in view reports no change, so it waits for none.
    current.pending = current.inView === page ? null : page;
    jumpTo((page - 1) * length);
  }, [page, landing, length, jumpTo, manual, stopPan, interacting, restAt, settle]);

  // Moves the list once: the ayah's line rests where a page's first line rests, its page named
  // meanwhile; no shift, a failed load or a zoomed page (measured zoomed) takes the page's top.
  const onLandingShift = useCallback(
    (shift: number | null) => {
      const { place: at, zoomed: held } = landingNow.current;
      if (!at || gone.current) return;
      // The probe placed it: it stays on screen over the slot the list mounts anew.
      if (!mountedPages(at.from).includes(at.page)) {
        coverTop.set((at.page - 1) * length);
        setCover({ page: at.page, ayah: at.ayah, landing: position.current.landing });
      }
      const onLine = shift !== null && shift > 0 && !held.includes(at.page);
      const offset = onLine
        ? ayahLandingOffset(at.page, length, endOffset, shift)
        : (at.page - 1) * length;
      const inView = pageMostInView(offset, length, layoutH.get() || viewHeight);
      const current = position.current;
      // A move that stays on the page in view reports no change, so it waits for none.
      current.pending = current.inView === at.page && inView === at.page ? null : at.page;
      if (inView !== at.page) {
        restReached.set(false);
        restAt.set(offset);
        // A list that never reaches the rest, as one held short of it, ends it.
        clearTimeout(restTimer.current);
        restTimer.current = setTimeout(() => {
          if (restReached.get() || restAt.get() !== offset) return;
          restAt.set(-1);
          leaveRest();
        }, REST_REACH_MS);
      }
      jumpTo(offset);
      settle();
    },
    [
      length,
      endOffset,
      layoutH,
      viewHeight,
      jumpTo,
      restAt,
      restReached,
      leaveRest,
      settle,
      coverTop,
    ]
  );
  // The word a pinch was on stays in view: a page that shows it from its top
  // rests there, and a taller one brings it back to the fingers' height.
  const { anchor, release } = useTextAnchor(page);
  // A touch takes the place at once, ahead of the render that drops the word.
  const touched = useRef(false);
  const onAnchorLine = useCallback(
    (at: number, { top, bottom }: PageLine) => {
      const from = (at - 1) * length + ENGINE_PAGE_HEADER;
      if (anchor && !touched.current && ENGINE_PAGE_HEADER + bottom > viewHeight) {
        const to = anchorOffset({ top: from + top, bottom: from + bottom }, anchor.y);
        jumpTo(Math.min(endOffset, to));
      }
      release();
    },
    [anchor, release, length, viewHeight, endOffset, jumpTo]
  );
  // A page that never reports ready or failed lands at its top.
  useEffect(() => {
    if (!place) return;
    const timer = setTimeout(() => onLandingShift(null), LANDING_READY_CAP_MS);
    return () => clearTimeout(timer);
  }, [place, onLandingShift]);

  // A programmatic jump owns the place until its destination is most in view.
  const [reportInView] = useState(() => (next: number) => {
    if (gone.current) return;
    const current = position.current;
    current.inView = next;
    // Another page named before the ayah's page answers drops the landing.
    if (landingNow.current.place && next !== landingNow.current.place.page) settle(false);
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
      clearTimeout(restTimer.current);
      if (moving.current) position.current.onMoving?.(false);
    },
    []
  );
  useAnimatedReaction(
    () => pageMostInView(liveOffset.get(), length, layoutH.get() || viewHeight),
    (next, before) => {
      if (next !== before) scheduleOnRN(reportInView, next);
    }
  );

  // 0 with no rest, 1 at it, 2 away, 3 dragged; a drag, or a move away after
  // the arrival by glide or a screen reader's scroll, ends the rest.
  useAnimatedReaction(
    () => {
      const at = restAt.get();
      if (at < 0) return 0;
      if (interacting.get()) return 3;
      return Math.abs(liveOffset.get() - at) < 1 ? 1 : 2;
    },
    (next) => {
      if (next === 1) restReached.set(true);
      if (next < 2 || (next === 2 && !restReached.get())) return;
      restAt.set(-1);
      restReached.set(false);
      scheduleOnRN(leaveRest);
    }
  );

  // Every slot has a fixed extent; only the nearby slots own native pages. A
  // landing keeps the page it left mounted; a page outside them is placed by a probe.
  const holding = place ? place.from : page;
  const nearby = mountedPages(holding);
  const probe = place && !nearby.includes(place.page) ? place : null;
  // A newer landing, or a list that unmounts the cover's slot, ends the cover.
  const covering =
    cover && !place && cover.landing === landing && mountedPages(page).includes(cover.page)
      ? cover
      : null;
  if (cover && !covering) setCover(null);
  useLayoutEffect(() => {
    if (!covering) coverTop.set(-1);
  }, [covering, coverTop]);
  // A slot whose page never loads, as one that failed, ends the cover.
  useEffect(() => {
    if (!covering) return;
    const timer = setTimeout(() => setCover(null), LANDING_READY_CAP_MS);
    return () => clearTimeout(timer);
  }, [covering]);
  // One instance measures, then covers: the same slot at the same place in the tree.
  const measured = probe ?? covering;
  const coverStyle = useAnimatedStyle(() => {
    const top = coverTop.get();
    if (top < 0) return { opacity: 0, transform: [{ translateY: 0 }] };
    return { opacity: 1, transform: [{ translateY: top - liveOffset.get() }] };
  });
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
      onLandingShift,
      onAnchorLine,
      onSlotLoad,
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
      onLandingShift,
      onAnchorLine,
      onSlotLoad,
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
        touched.current = true;
        release();
        // A touch while a landing waits keeps the reader on the page in view.
        if (!landingNow.current.place) return;
        settle(false);
        leaveRest();
      }}
      getItemLayout={(_, index) => ({ index, length, offset: index * length })}
      renderItem={({ item }) => (
        <ContinuousSlot
          page={item}
          near={nearby.includes(item)}
          active={item === holding}
          recitedWord={wordOn(item)}
          landingAyah={place?.page === item && !probe ? place.ayah : null}
          anchorWord={anchor?.page === item ? anchor : null}
          shared={shared}
        />
      )}
    />
  );
  return (
    <GestureDetector gesture={gesture}>
      <View style={{ flex: 1 }}>
        <TouchScrolledContext value={touchScrolled}>{list}</TouchScrolledContext>
        {/* Over the list and untouchable: unseen while it loads and measures the
            ayah's page, then shown over that page's slot until the slot loads. */}
        {measured ? (
          <Animated.View
            testID={CONTINUOUS_LANDING_PROBE}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[{ position: "absolute", top: 0, left: 0, right: 0 }, coverStyle]}>
            <ContinuousSlot
              page={measured.page}
              near
              active={false}
              recitedWord={null}
              landingAyah={measured.ayah}
              shared={shared}
              probe
            />
          </Animated.View>
        ) : null}
      </View>
    </GestureDetector>
  );
};

export default EngineContinuous;
