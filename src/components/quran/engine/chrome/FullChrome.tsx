import { use, useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { type GestureResponderEvent, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { VStack } from "@/components/ui/vstack";

import TopBar from "@/components/quran/engine/chrome/TopBar";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import Tray, { TRAY_ORDER, type TrayActions } from "@/components/quran/engine/chrome/Tray";
import { useGoToSheet } from "@/components/quran/engine/chrome/useGoToSheet";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import type { QuranThemeType } from "@/enums/quran";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScreenReader } from "@/hooks/useScreenReader";
import { clearOf } from "@/utils/hexAlpha";
import { CHROME_HIDE_AFTER_MS, createTapWatch, shouldAutoHide } from "@/utils/readerGestures";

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

/** What the bars open; each lives with the screen that owns it. */
export type ChromeActions = {
  onBack: () => void;
  onSearch?: () => void;
  tray: TrayActions;
  /** Whether the bars show, as it changes; null once the chrome leaves. */
  onShownChange?: (shown: boolean | null) => void;
  /** Whether the view question is still to come; null once the reader leaves. */
  onViewPendingChange?: (pending: boolean | null) => void;
  /** The paper the engine paints; null while today's pages stand in. */
  onPaperChange?: (paper: QuranThemeType | null) => void;
};

type FullChromeProps = {
  /** The engine page in view. */
  page: number;
  /** Two pages show side by side. */
  spread?: boolean;
  quranTheme: QuranThemeType;
  /** Turns to an engine page. */
  onTurn: (page: number) => void;
  /** Jumps to a stored page chosen in Go to. */
  onGoTo: (page: number) => void;
  actions: ChromeActions;
  /** The page, given the handler for the engine's taps. */
  children: (onTap: () => void) => ReactNode;
  /** A pill at the foot of the page, above the tray while it shows. */
  notice?: ReactNode;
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
  const [watch] = useState(createTapWatch);
  const shown = tapShown || screenReader;

  useEffect(() => {
    watch.settle();
  }, [watch, page]);

  // The screen owns the status bar and the controls that ride with the bars.
  const report = useEffectEvent((value: boolean | null) => actions.onShownChange?.(value));
  useEffect(() => {
    report(shown);
  }, [shown]);
  useEffect(() => () => report(null), []);

  useEffect(() => {
    if (!tapShown) return;
    const timer = setTimeout(() => {
      if (shouldAutoHide({ sheetOpen: goToOpen, sliding, screenReader })) setTapShown(false);
    }, CHROME_HIDE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [tapShown, goToOpen, sliding, screenReader, page]);

  const toggleIf = (clean: boolean | undefined) => {
    if (clean) setTapShown((was) => !was);
  };

  // The engine reports a bare tap, so the touch here measures it.
  const onTap = () => {
    if (!screenReader) toggleIf(watch.tap());
  };

  const onTouchStart = ({ nativeEvent: e }: GestureResponderEvent) =>
    watch.down(e.pageX, e.pageY, e.touches.length);
  const onTouchMove = ({ nativeEvent: e }: GestureResponderEvent) =>
    watch.move(e.pageX, e.pageY, e.touches.length);
  const onTouchEnd = ({ nativeEvent: e }: GestureResponderEvent) =>
    toggleIf(watch.up(e.pageX, e.pageY));

  // An action that opens its own screen puts the bars away first.
  const opening = (open: () => void) => () => {
    setTapShown(false);
    open();
  };
  const tray: TrayActions = {};
  for (const item of TRAY_ORDER) {
    const open = actions.tray[item];
    if (open) tray[item] = opening(open);
  }

  // Paper behind the top bar hides the running head it would cut; the
  // title names the same place.
  const paper = QURAN_THEME_COLORS[quranTheme].background;
  const paperFade = `linear-gradient(180deg, ${paper}, ${clearOf(paper)})`;

  const fadeIn = reduceMotion ? undefined : FadeIn.duration(FADE_MS);
  const fadeOut = reduceMotion ? undefined : FadeOut.duration(FADE_MS);
  const slide = reduceMotion ? undefined : LinearTransition.duration(FADE_MS);

  return (
    <View style={styles.fill}>
      {/* Top bar first, so a screen reader meets it first. */}
      {shown && (
        <Animated.View
          testID={FULL_CHROME_PART.TOP_BAR}
          entering={fadeIn}
          exiting={fadeOut}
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
              onGoTo={goTo.show}
              onSearch={actions.onSearch && opening(actions.onSearch)}
              titleTestID={FULL_CHROME_PART.TITLE}
            />
          </VStack>
        </Animated.View>
      )}
      <View
        testID={FULL_CHROME_PART.PAGE}
        style={styles.fill}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={watch.cancel}>
        {children(onTap)}
      </View>
      {/* One foot stack: the notice stays mounted and slides with the tray.
          The inset sits on the outer node, so the inner spacing adds to it. */}
      <VStack
        testID={FULL_CHROME_PART.FOOT}
        style={[styles.bottom, { paddingBottom: insets.bottom }]}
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
              />
            </Animated.View>
          )}
        </VStack>
      </VStack>
      {goTo.sheet}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 1 },
  bottom: { position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 1 },
});

export default FullChrome;
