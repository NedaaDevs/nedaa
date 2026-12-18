import { use, useEffect, useEffectEvent, useState, type ReactNode, type RefObject } from "react";
import { Platform, StyleSheet, View, type ViewInstance } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Material, MATERIAL } from "@/components/ui/material";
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
  TRAY_KEEPS_BARS,
  TRAY_ORDER,
  type TrayActions,
  type TrayOpeners,
} from "@/components/quran/engine/chrome/Tray";
import { useGoToSheet } from "@/components/quran/engine/chrome/useGoToSheet";
import { BARS_FADE_MS, useTapBars } from "@/components/quran/engine/chrome/useTapBars";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import { PlatformType } from "@/enums/app";
import type { MushafVersion, QuranThemeType } from "@/enums/quran";
import { TrayItem } from "@/enums/quranReader";
import { DEVICE_CLASS, useDeviceClass } from "@/hooks/useDeviceClass";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScreenLive } from "@/hooks/useScreenLive";
import { useToastFloorStore } from "@/stores/toastFloor";
import { clearOf } from "@/utils/hexAlpha";
import type { PageTapHandler } from "@/utils/readerGestures";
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

export { BARS_ARRIVAL_MS } from "@/components/quran/engine/chrome/useTapBars";

/** What the bars open; each lives with the screen that owns it. */
export type ChromeActions = {
  onBack: () => void;
  onSearch?: () => void;
  searchOpener?: RefObject<ViewInstance | null>;
  besideTools?: boolean;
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
  const reduceMotion = useReducedMotion();
  const goTo = useGoToSheet(quranTheme, onGoTo);
  const goToOpen = goTo.open;
  const [sliding, setSliding] = useState(false);
  const [playerOpen, setPlayerOpen] = useState(false);
  const [kept, setKept] = useState(0);
  // How far the pill's touch box rises from the foot; the notice sits above.
  const [pillLift, setPillLift] = useState<number | null>(null);
  const holdsBars = actions.holdsBars ?? false;
  const {
    shown,
    onTap,
    hide: hideBars,
    arrival,
  } = useTapBars({
    page,
    gliding: autoScroll?.playing ?? false,
    sheetOpen: goToOpen || playerOpen || holdsBars,
    sliding,
    kept,
  });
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

  // The screen owns the status bar and the controls that ride with the bars.
  const report = useEffectEvent((value: boolean | null) => actions.onShownChange?.(value));
  useEffect(() => {
    report(shown);
  }, [shown]);
  useEffect(() => () => report(null), []);

  // A beside panel gives the bars a fresh hide timer.
  const opening =
    (open: () => void, beside = false) =>
    () => {
      autoScroll?.onPlayingChange(false);
      if (beside) setKept((count) => count + 1);
      else hideBars();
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
    tray[item] = TRAY_KEEPS_BARS.has(item)
      ? keeping(go)
      : opening(go, item === TrayItem.SETTINGS && actions.besideTools);
  }

  // Paper behind the top bar hides the running head it would cut; the
  // title names the same place.
  const paper = QURAN_THEME_COLORS[quranTheme].background;
  const paperFade = `linear-gradient(180deg, ${paper}, ${clearOf(paper)})`;

  const fadeIn = reduceMotion ? undefined : FadeIn.duration(BARS_FADE_MS);
  const fadeOut = reduceMotion ? undefined : FadeOut.duration(BARS_FADE_MS);
  const slide = reduceMotion ? undefined : LinearTransition.duration(BARS_FADE_MS);

  // Apple's side column takes width only while the status bar shows. Two pages
  // stay centred on the window, so the bars never move them off the hinge.
  const recentre =
    spread && Platform.OS === PlatformType.IOS ? (insets.right - insets.left) / 2 : 0;

  const dockPlayer = useDeviceClass() === DEVICE_CLASS.EXPANDED;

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
                searchRef={actions.searchOpener}
                onSearch={actions.onSearch && opening(actions.onSearch, actions.besideTools)}
                titleTestID={FULL_CHROME_PART.TITLE}
              />
            </VStack>
          </Animated.View>
        )}
        <View
          testID={FULL_CHROME_PART.PAGE}
          style={[
            styles.fill,
            autoScroll && { paddingTop: underStatusBar },
            { transform: [{ translateX: recentre }] },
          ]}>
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
                  player={dockPlayer ? undefined : bar}
                  playerShows={shows}
                  mode={mode}
                  hiding={hiding}
                  openers={actions.trayOpeners}
                  modeRow={autoScroll && <EngineAutoScrollControl {...autoScroll} />}
                />
                {dockPlayer && bar ? (
                  <VStack paddingTop="$inline">
                    <Material material={MATERIAL.BAR} radius="$card" ring>
                      <VStack paddingHorizontal="$group" paddingVertical="$inline">
                        {bar}
                      </VStack>
                    </Material>
                  </VStack>
                ) : null}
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
