import { use, useEffect, useEffectEvent, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import EngineAutoScrollControl, {
  type AutoScrollControls,
} from "@/components/quran/engine/chrome/EngineAutoScrollControl";
import { aroundPlayer, type ChromeActions } from "@/components/quran/engine/chrome/FullChrome";
import { TopBarRow } from "@/components/quran/engine/chrome/TopBar";
import {
  SIMPLE_TRAY_ORDER,
  TRAY_BUTTON_SIZE,
  TrayButton,
} from "@/components/quran/engine/chrome/Tray";
import { useGoToSheet } from "@/components/quran/engine/chrome/useGoToSheet";
import { HStack } from "@/components/ui/hstack";
import { Material, MATERIAL } from "@/components/ui/material";
import { VStack } from "@/components/ui/vstack";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import type { QuranThemeType } from "@/enums/quran";
import type { PageTapHandler } from "@/utils/readerGestures";

export const SIMPLE_CHROME_PART = {
  TOP_BAR: "reader-simple-top",
  TITLE: "reader-simple-title",
  BOTTOM_BAR: "reader-simple-bottom",
  PLAYER_ROW: "reader-simple-player",
} as const;

const noTap = () => {};

type SimpleChromeProps = {
  /** The page in view: an engine page, or a stored one in the text view. */
  page: number;
  quranTheme: QuranThemeType;
  /** Jumps to a stored page chosen in Go to, on its engine page if given. */
  onGoTo: (page: number, enginePage?: number) => void;
  actions: ChromeActions;
  /** The page, sized between the bars; a tap there changes nothing. */
  children: (onTap: PageTapHandler) => ReactNode;
  /** A pill at the foot of the page, above the bottom bar. */
  notice?: ReactNode;
  autoScroll?: AutoScrollControls;
};

/** Bars that stay in place above and below the page, with named buttons. */
const SimpleChrome = ({
  page,
  quranTheme,
  onGoTo,
  actions,
  children,
  notice,
  autoScroll,
}: SimpleChromeProps) => {
  const insets = useSafeAreaInsets();
  // The screen pads its top unless it draws under the status bar.
  const underStatusBar = use(UnderStatusBarContext) ?? 0;
  const goTo = useGoToSheet(quranTheme, onGoTo);

  // The screen owns the status bar and the controls that ride with the bars.
  const report = useEffectEvent((value: boolean | null) => actions.onShownChange?.(value));
  useEffect(() => {
    report(true);
    return () => report(null);
  }, []);

  return aroundPlayer(actions, ({ bar, shows }) => (
    <View style={styles.fill}>
      <Material
        material={MATERIAL.BAR}
        radius="$0"
        testID={SIMPLE_CHROME_PART.TOP_BAR}
        style={{ paddingTop: underStatusBar }}>
        <VStack paddingHorizontal="$screen" paddingVertical="$tight">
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
      <View style={styles.fill}>
        {children(noTap)}
        {notice ? (
          <VStack style={styles.foot} paddingBottom="$inline" pointerEvents="box-none">
            {notice}
          </VStack>
        ) : null}
      </View>
      <Material
        material={MATERIAL.BAR}
        radius="$0"
        testID={SIMPLE_CHROME_PART.BOTTOM_BAR}
        style={{ paddingBottom: insets.bottom }}>
        <VStack gap="$inline" paddingHorizontal="$screen" paddingVertical="$inline">
          {/* The row stays mounted through pause and loading; its height
              changes only when the bar's own content does. */}
          {shows ? (
            <View testID={SIMPLE_CHROME_PART.PLAYER_ROW}>{bar}</View>
          ) : autoScroll ? (
            <EngineAutoScrollControl {...autoScroll} />
          ) : null}
          <HStack gap="$inline">
            {SIMPLE_TRAY_ORDER.flatMap((item) => {
              const onPress = actions.tray[item];
              if (!onPress) return [];
              return [
                <TrayButton
                  key={item}
                  item={item}
                  onPress={() => {
                    autoScroll?.onPlayingChange(false);
                    onPress();
                  }}
                  size={TRAY_BUTTON_SIZE.LARGE}
                  live={shows}
                  opener={actions.trayOpeners?.[item]}
                />,
              ];
            })}
          </HStack>
        </VStack>
      </Material>
      {goTo.sheet}
    </View>
  ));
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  foot: { position: "absolute", bottom: 0, left: 0, right: 0 },
});

export default SimpleChrome;
