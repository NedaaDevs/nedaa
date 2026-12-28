import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";

import EngineAutoScrollControl, {
  type AutoScrollControls,
} from "@/components/quran/engine/chrome/EngineAutoScrollControl";
import { BarsArrivingContext } from "@/components/quran/engine/chrome/barsArriving";
import CalledBars from "@/components/quran/engine/chrome/CalledBars";
import { aroundPlayer, type ChromeActions } from "@/components/quran/engine/chrome/FullChrome";
import { TopBarRow } from "@/components/quran/engine/chrome/TopBar";
import {
  SIMPLE_TRAY_ORDER,
  TRAY_BUTTON_SIZE,
  TRAY_KEEPS_BARS,
  TrayButton,
} from "@/components/quran/engine/chrome/Tray";
import { useGoToSheet } from "@/components/quran/engine/chrome/useGoToSheet";
import { useReaderEdge } from "@/components/quran/engine/chrome/useReaderEdge";
import { BARS_FADE_MS, useTapBars } from "@/components/quran/engine/chrome/useTapBars";
import EnginePageSizeControl from "@/components/quran/engine/EnginePageSizeControl";
import { HStack } from "@/components/ui/hstack";
import { Material, MATERIAL } from "@/components/ui/material";
import { VStack } from "@/components/ui/vstack";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import type { QuranThemeType } from "@/enums/quran";
import type { EnginePageSize, TrayItem } from "@/enums/quranReader";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import type { PageTapHandler } from "@/utils/readerGestures";

export const SIMPLE_CHROME_PART = {
  TOP: "reader-simple-top-layer",
  TOP_BAR: "reader-simple-top",
  TOP_VEIL: "reader-simple-top-veil",
  TITLE: "reader-simple-title",
  PAGE: "reader-simple-page",
  FOOT: "reader-simple-foot",
  BOTTOM_MOTION: "reader-simple-bottom-layer",
  BOTTOM_BAR: "reader-simple-bottom",
  PLAYER_ROW: "reader-simple-player",
} as const;

/** The page size, where the screen offers two. */
export type SizeChoice = {
  value: EnginePageSize;
  onChange: (size: EnginePageSize) => void;
};

type SimpleChromeProps = {
  /** The page in view: an engine page, or a stored one in the text view. */
  page: number;
  /** Two facing pages show. */
  spread?: boolean;
  quranTheme: QuranThemeType;
  /** Jumps to a stored page chosen in Go to, on its engine page if given. */
  onGoTo: (page: number, enginePage?: number) => void;
  actions: ChromeActions;
  /** The page, given the handler for its taps; it fills the room the bars leave. */
  children: (onTap: PageTapHandler) => ReactNode;
  /** A pill at the foot of the page, above the bottom bar while it shows. */
  notice?: ReactNode;
  autoScroll?: AutoScrollControls;
  sizeChoice?: SizeChoice;
};

/**
 * The page alone; a tap shows bars with named buttons over it, and time hides
 * them. Bars a screen reader holds up sit above and below the page instead.
 */
const SimpleChrome = ({
  page,
  spread = false,
  quranTheme,
  onGoTo,
  actions,
  children,
  notice,
  autoScroll,
  sizeChoice,
}: SimpleChromeProps) => {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const goTo = useGoToSheet(quranTheme, onGoTo);
  const [playerOpen, setPlayerOpen] = useState(false);
  const [kept, setKept] = useState(0);
  // The bars show as the reader opens, so they can be found.
  const { shown, held, onTap, call, hide, arrival } = useTapBars({
    page,
    gliding: autoScroll?.playing ?? false,
    sheetOpen: goTo.open || playerOpen || Boolean(actions.holdsBars),
    kept,
    opensShown: true,
  });

  const { barTop, pageStyle } = useReaderEdge({
    shown,
    beside: held,
    scrolls: Boolean(autoScroll),
    spread,
    onShownChange: actions.onShownChange,
  });

  const fadeIn = reduceMotion ? undefined : FadeIn.duration(BARS_FADE_MS);
  const fadeOut = reduceMotion ? undefined : FadeOut.duration(BARS_FADE_MS);

  // Over the page the bars float as cards, as the app's own tab bar does; held
  // up beside it, they run edge to edge.
  const floats = held
    ? {}
    : ({ paddingHorizontal: "$screen", paddingVertical: "$inline" } as const);
  const shape = held ? ({ radius: "$0" } as const) : ({ radius: "$card", ring: true } as const);

  // A button that opens its own screen puts the bars away first.
  const press = (item: TrayItem, open: () => void) => () => {
    autoScroll?.onPlayingChange(false);
    if (TRAY_KEEPS_BARS.has(item)) setKept((count) => count + 1);
    else hide();
    open();
  };
  // A size picked on the bars restarts their wait, so the pick stays in view.
  const size = sizeChoice && {
    value: sizeChoice.value,
    onChange: (next: EnginePageSize) => {
      setKept((count) => count + 1);
      sizeChoice.onChange(next);
    },
  };
  // Held bars cover the screen's edges, so the page between them has no insets.
  const pageInsets = held ? { ...insets, top: 0, bottom: 0 } : insets;
  const notes = notice ? (
    <VStack paddingBottom="$inline" pointerEvents="box-none">
      {notice}
    </VStack>
  ) : null;

  return aroundPlayer(
    actions,
    ({ bar, shows }) => (
      <View style={styles.fill}>
        {/* Top bar first, so a screen reader meets it first. */}
        {shown && (
          <Animated.View
            testID={SIMPLE_CHROME_PART.TOP}
            entering={fadeIn}
            exiting={fadeOut}
            onLayout={arrival.land}
            style={held ? undefined : [styles.floatTop, { paddingTop: barTop }]}>
            {/* Paper behind the floating bar hides the running head it would
                cut, up to the status bar; the title names the same place. */}
            {held ? null : (
              <View
                testID={SIMPLE_CHROME_PART.TOP_VEIL}
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  { backgroundColor: QURAN_THEME_COLORS[quranTheme].background },
                ]}
              />
            )}
            <VStack {...floats}>
              <Material
                material={MATERIAL.BAR}
                {...shape}
                testID={SIMPLE_CHROME_PART.TOP_BAR}
                style={held ? { paddingTop: barTop } : undefined}>
                <VStack
                  paddingHorizontal={held ? "$screen" : "$0"}
                  paddingVertical={held ? "$tight" : "$0"}>
                  <TopBarRow
                    page={page}
                    onBack={actions.onBack}
                    onGoTo={() => {
                      autoScroll?.onPlayingChange(false);
                      goTo.show();
                    }}
                    titleRef={goTo.opener}
                    titleTestID={SIMPLE_CHROME_PART.TITLE}
                  />
                </VStack>
              </Material>
            </VStack>
          </Animated.View>
        )}
        <View testID={SIMPLE_CHROME_PART.PAGE} style={[styles.fill, pageStyle]}>
          <SafeAreaInsetsContext value={pageInsets}>
            <BarsArrivingContext value={arrival.meantForBars}>
              {children(onTap)}
            </BarsArrivingContext>
          </SafeAreaInsetsContext>
          {held && notes ? (
            <VStack style={styles.pageFoot} pointerEvents="box-none">
              {notes}
            </VStack>
          ) : null}
        </View>
        {held ? null : <CalledBars shown={shown} call={call} hide={hide} />}
        <VStack
          testID={SIMPLE_CHROME_PART.FOOT}
          style={
            held ? undefined : [styles.floatFoot, { paddingBottom: shown ? 0 : insets.bottom }]
          }
          pointerEvents="box-none">
          {held ? null : notes}
          {shown && (
            <Animated.View
              testID={SIMPLE_CHROME_PART.BOTTOM_MOTION}
              entering={fadeIn}
              exiting={fadeOut}>
              <VStack {...floats} style={held ? undefined : { marginBottom: insets.bottom }}>
                <Material
                  material={MATERIAL.BAR}
                  {...shape}
                  testID={SIMPLE_CHROME_PART.BOTTOM_BAR}
                  style={held ? { paddingBottom: insets.bottom } : undefined}>
                  <VStack
                    gap="$inline"
                    paddingHorizontal={held ? "$screen" : "$inline"}
                    paddingVertical="$inline">
                    {shows ? (
                      <View testID={SIMPLE_CHROME_PART.PLAYER_ROW}>{bar}</View>
                    ) : autoScroll ? (
                      <EngineAutoScrollControl {...autoScroll} />
                    ) : null}
                    {size ? <EnginePageSizeControl {...size} /> : null}
                    <HStack gap="$inline">
                      {SIMPLE_TRAY_ORDER.flatMap((item) => {
                        const onPress = actions.tray[item];
                        if (!onPress) return [];
                        return [
                          <TrayButton
                            key={item}
                            item={item}
                            onPress={press(item, onPress)}
                            size={TRAY_BUTTON_SIZE.LARGE}
                            live={shows}
                            opener={actions.trayOpeners?.[item]}
                          />,
                        ];
                      })}
                    </HStack>
                  </VStack>
                </Material>
              </VStack>
            </Animated.View>
          )}
        </VStack>
        {goTo.sheet}
      </View>
    ),
    setPlayerOpen
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  floatTop: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 1 },
  floatFoot: { position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 1 },
  pageFoot: { position: "absolute", bottom: 0, left: 0, right: 0 },
});

export default SimpleChrome;
