import { use, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { VStack } from "@/components/ui/vstack";
import type { AudioPlayerHost, AudioPlayerSlot } from "@/components/audio/AudioPlayer";

import EngineAutoScrollControl, {
  type AutoScrollControls,
} from "@/components/quran/engine/chrome/EngineAutoScrollControl";
import type { ReaderListening } from "@/components/quran/engine/chrome/ReaderListeningSection";
import { BarsArrivingContext } from "@/components/quran/engine/chrome/barsArriving";
import HidePill from "@/components/quran/engine/chrome/HidePill";
import TopBar from "@/components/quran/engine/chrome/TopBar";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import Tray, {
  TRAY_ORDER,
  type TrayActions,
  type TrayOpeners,
} from "@/components/quran/engine/chrome/Tray";
import { useGoToSheet } from "@/components/quran/engine/chrome/useGoToSheet";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import type { MushafVersion, QuranThemeType } from "@/enums/quran";
import { TrayItem } from "@/enums/quranReader";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScreenLive } from "@/hooks/useScreenLive";
import { useScreenReader } from "@/hooks/useScreenReader";
import { useSteady } from "@/hooks/useSteady";
import { useToastFloorStore } from "@/stores/toastFloor";
import { clearOf } from "@/utils/hexAlpha";
import {
  CHROME_HIDE_AFTER_MS,
  createArrival,
  createTapGate,
  ONE_FRAME_MS,
  shouldAutoHide,
  type PageTapHandler,
} from "@/utils/readerGestures";
import { pagesOfSpread, spreadOf } from "@/utils/readerSpread";

export const FULL_CHROME_PART = {
  PAGE: "reader-chrome-page",
  TOP_BAR: "reader-chrome-top",
  TITLE: "reader-chrome-title",
  TOP_VEIL: "reader-chrome-top-veil",
  TOP_FADE: "reader-chrome-top-fade",
  FOOT: "reader-chrome-foot",
  FOOT_STACK: "reader-chrome-foot-stack",
} as const;

const FADE_MS = 180;
/** The longest the bars may arrive: their fade and a frame. */
export const BARS_ARRIVAL_MS = FADE_MS + ONE_FRAME_MS;

const STAYS_UP: ReadonlySet<TrayItem> = new Set([TrayItem.LISTEN, TrayItem.HIDE]);

/** What the bars open; each lives with the screen that owns it. */
export type ChromeActions = {
  onBack: () => void;
  onSearch?: () => void;
  tray: TrayActions;
  trayOpeners?: TrayOpeners;
  /** The recitation's player, drawn around the bars; its row tops the tray. */
  player?: (host: AudioPlayerHost, reader?: ReaderListening) => ReactNode;
  /** Opens the player's sheet; false while no player row shows. */
  openPlayer?: () => boolean;
  /** Keeps the bars up while the screen hands one of its sheets to the next. */
  holdsBars?: boolean;
  /** Hears whether an ayah's sheet is open on the page. */
  onAyahSheetChange?: (open: boolean) => void;
  /** Whether the bars show, as it changes; null once the chrome leaves. */
  onShownChange?: (shown: boolean | null) => void;
  /** Whether the view question is still to come; null once the reader leaves. */
  onViewPendingChange?: (pending: boolean | null) => void;
  /** The paper the engine paints; null while today's pages stand in. */
  onPaperChange?: (paper: QuranThemeType | null) => void;
  /** Whether the engine draws text; null while today's pages stand in. */
  onTextShownChange?: (text: boolean | null) => void;
};

const NO_PLAYER: AudioPlayerSlot = { bar: null, shows: false };

/** Draws the bars inside the screen's player, so its sheet outlives them. */
export const aroundPlayer = (
  actions: ChromeActions,
  draw: (slot: AudioPlayerSlot) => ReactNode,
  onOpenChange?: (open: boolean) => void
) => (actions.player ? actions.player({ children: draw, onOpenChange }) : draw(NO_PLAYER));

type FullChromeProps = {
  /** The page in view: an engine page, or a stored one in the text view. */
  page: number;
  /** Two pages show side by side. */
  spread?: boolean;
  quranTheme: QuranThemeType;
  /** Turns to a page, counted as `page` is. */
  onTurn: (page: number) => void;
  /** Jumps to a stored page chosen in Go to, on its engine page if given. */
  onGoTo: (page: number, enginePage?: number) => void;
  actions: ChromeActions;
  /** The page, given the handler for the engine's taps. */
  children: (onTap: PageTapHandler) => ReactNode;
  /** A pill at the foot of the page, above the tray while it shows. */
  notice?: ReactNode;
  /** A mode's row: in the slider's place, or a pill while the bars hide. */
  mode?: ReactNode;
  /** Hide ayahs is on. */
  hiding?: boolean;
  /** The lowest ink in view, in window points: the pill sits under it. */
  inkBottom?: number | null;
  /** A page in view scrolls above the strip kept for Hide ayahs' pill. */
  scrolls?: boolean;
  /** The edition, for the page numbers the pill shows. */
  version?: MushafVersion;
  autoScroll?: AutoScrollControls;
};

/** Floating bars over the engine page: a tap shows them, time hides them. */
const FullChrome = ({
  page,
  spread = false,
  quranTheme,
  onTurn,
  onGoTo,
  actions,
  children,
  notice,
  mode,
  hiding = false,
  inkBottom = null,
  scrolls = false,
  version,
  autoScroll,
}: FullChromeProps) => {
  const insets = useSafeAreaInsets();
  // The screen pads its top unless it draws under the status bar.
  const underStatusBar = use(UnderStatusBarContext) ?? 0;
  const screenReader = useScreenReader();
  const reduceMotion = useReducedMotion();
  const [tapShown, setTapShown] = useState(false);
  const goTo = useGoToSheet(quranTheme, onGoTo);
  const goToOpen = goTo.open;
  const [sliding, setSliding] = useState(false);
  const [playerOpen, setPlayerOpen] = useState(false);
  const [kept, setKept] = useState(0);
  // How far the pill's touch box rises from the foot; the notice sits above.
  const [pillLift, setPillLift] = useState<number | null>(null);
  const holdsBars = actions.holdsBars ?? false;
  const [gate] = useState(() => createTapGate());
  const [arrival] = useState(() => createArrival(BARS_ARRIVAL_MS));
  useEffect(() => () => arrival.end(), [arrival]);
  const shown = tapShown || screenReader;
  // The foot drops to the inset in the commit that takes the pill away.
  const pillShows = Boolean(mode) && !shown;
  // A toast sits above the foot while it holds the tray, a notice or a pill,
  // and the reader is the screen in front; a glide alone leaves it its place.
  const setToastFloor = useToastFloorStore((state) => state.setFloor);
  const live = useScreenLive();
  const footHolds = live && (shown || Boolean(notice) || Boolean(mode));
  const [footHeight, setFootHeight] = useState(0);
  useEffect(() => {
    setToastFloor(footHolds ? footHeight : 0);
  }, [setToastFloor, footHolds, footHeight]);
  useEffect(() => () => setToastFloor(0), [setToastFloor]);

  // A turn by hand settles before a tap counts. While the glide plays no
  // turn settles, a drag included: without a screen reader the bars hide, and
  // a tap is the only way back to Pause, so none is dropped. A screen reader
  // keeps the bars up. The reader opening takes a tap at once too.
  const settledPage = useRef(page);
  const settleTurn = useEffectEvent(() => {
    if (settledPage.current === page) return;
    settledPage.current = page;
    if (autoScroll?.playing) return;
    gate.settle();
    arrival.end();
  });
  useEffect(() => {
    settleTurn();
  }, [page]);

  const hideBars = () => {
    arrival.end();
    setTapShown(false);
  };

  // The screen owns the status bar and the controls that ride with the bars.
  const report = useEffectEvent((value: boolean | null) => actions.onShownChange?.(value));
  useEffect(() => {
    report(shown);
  }, [shown]);
  useEffect(() => () => report(null), []);

  useEffect(() => {
    if (!tapShown) return;
    const timer = setTimeout(() => {
      const sheetOpen = goToOpen || playerOpen || holdsBars;
      if (!shouldAutoHide({ sheetOpen, sliding, screenReader })) return;
      arrival.end();
      setTapShown(false);
    }, CHROME_HIDE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [tapShown, goToOpen, playerOpen, holdsBars, sliding, screenReader, page, kept, arrival]);

  // A down within BARS_ARRIVAL_MS of the showing lift keeps the bars up, a
  // double tap's second too; a slower double tap leaves them as they were.
  // Steady, so the pages it is handed to do not redraw with the bars.
  const onTap: PageTapHandler = useSteady((touch) => {
    if (screenReader || !gate.admit()) return;
    if (!tapShown) {
      arrival.start(touch?.upAt);
      setTapShown(true);
    } else if (!arrival.meantForBars(touch?.downAt)) hideBars();
  });

  // An action that opens its own screen puts the bars away first. Listen
  // and Hide ayahs change the tray itself, so the bars stay a full wait.
  const opening = (open: () => void) => () => {
    autoScroll?.onPlayingChange(false);
    hideBars();
    open();
  };
  const keeping = (open: () => void) => () => {
    setKept((count) => count + 1);
    open();
  };
  const tray: TrayActions = {};
  for (const item of TRAY_ORDER) {
    const open = actions.tray[item];
    if (!open) continue;
    // Listen stops the glide before it opens.
    const go =
      item === TrayItem.LISTEN
        ? () => {
            autoScroll?.onPlayingChange(false);
            open();
          }
        : open;
    tray[item] = STAYS_UP.has(item) ? keeping(go) : opening(go);
  }

  // Paper behind the top bar hides the running head it would cut; the
  // title names the same place.
  const paper = QURAN_THEME_COLORS[quranTheme].background;
  const paperFade = `linear-gradient(180deg, ${paper}, ${clearOf(paper)})`;

  const fadeIn = reduceMotion ? undefined : FadeIn.duration(FADE_MS);
  const fadeOut = reduceMotion ? undefined : FadeOut.duration(FADE_MS);
  const slide = reduceMotion ? undefined : LinearTransition.duration(FADE_MS);

  return aroundPlayer(
    actions,
    ({ bar, shows }) => (
      <View style={styles.fill}>
        {/* Top bar first, so a screen reader meets it first. */}
        {shown && (
          <Animated.View
            testID={FULL_CHROME_PART.TOP_BAR}
            entering={fadeIn}
            exiting={fadeOut}
            onLayout={arrival.land}
            style={[styles.top, { paddingTop: underStatusBar }]}>
            <View
              testID={FULL_CHROME_PART.TOP_VEIL}
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: paper }]}
            />
            <VStack
              testID={FULL_CHROME_PART.TOP_FADE}
              pointerEvents="none"
              position="absolute"
              top="100%"
              left={0}
              right={0}
              paddingTop="$inline"
              style={{ experimental_backgroundImage: paperFade }}
            />
            <VStack paddingHorizontal="$screen" paddingTop="$inline">
              <TopBar
                page={page}
                onBack={actions.onBack}
                onGoTo={() => {
                  autoScroll?.onPlayingChange(false);
                  goTo.show();
                }}
                titleRef={goTo.opener}
                onSearch={actions.onSearch && opening(actions.onSearch)}
                titleTestID={FULL_CHROME_PART.TITLE}
              />
            </VStack>
          </Animated.View>
        )}
        <View
          testID={FULL_CHROME_PART.PAGE}
          style={[styles.fill, autoScroll && { paddingTop: underStatusBar }]}>
          <BarsArrivingContext value={arrival.meantForBars}>{children(onTap)}</BarsArrivingContext>
        </View>
        {/* One foot stack: the notice stays mounted and slides with the tray.
          The inset sits on the outer node, so the inner spacing adds to it. */}
        <VStack
          testID={FULL_CHROME_PART.FOOT}
          style={[
            styles.bottom,
            { paddingBottom: pillShows && pillLift !== null ? pillLift : insets.bottom },
          ]}
          onLayout={(e) => setFootHeight(e.nativeEvent.layout.height)}
          pointerEvents="box-none">
          <VStack
            testID={FULL_CHROME_PART.FOOT_STACK}
            paddingHorizontal="$screen"
            paddingBottom="$inline"
            gap="$inline"
            pointerEvents="box-none">
            {notice ? (
              <Animated.View layout={slide} pointerEvents="box-none">
                {notice}
              </Animated.View>
            ) : null}
            {shown && (
              <Animated.View entering={fadeIn} exiting={fadeOut}>
                <Tray
                  page={page}
                  spread={spread}
                  onTurn={onTurn}
                  actions={tray}
                  onSlidingChange={setSliding}
                  player={bar}
                  playerShows={shows}
                  mode={mode}
                  hiding={hiding}
                  openers={actions.trayOpeners}
                  modeRow={autoScroll && <EngineAutoScrollControl {...autoScroll} />}
                />
              </Animated.View>
            )}
          </VStack>
        </VStack>
        {pillShows ? (
          <HidePill
            inkBottom={inkBottom}
            scrolls={scrolls}
            numbers={
              version === undefined
                ? undefined
                : { pages: spread ? pagesOfSpread(spreadOf(page)) : [page], version, quranTheme }
            }
            onLift={setPillLift}
            entering={fadeIn}
            exiting={fadeOut}>
            {mode}
          </HidePill>
        ) : null}
        {goTo.sheet}
      </View>
    ),
    setPlayerOpen
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 1 },
  bottom: { position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 1 },
});

export default FullChrome;
