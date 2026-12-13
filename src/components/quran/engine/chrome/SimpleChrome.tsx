import { use, useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { type ChromeActions } from "@/components/quran/engine/chrome/FullChrome";
import GoToSheet from "@/components/quran/engine/chrome/GoToSheet";
import { TopBarRow } from "@/components/quran/engine/chrome/TopBar";
import { TRAY_LOOK, TRAY_ORDER } from "@/components/quran/engine/chrome/Tray";
import ReaderIcon from "@/components/quran/ReaderIcon";
import { HStack } from "@/components/ui/hstack";
import { Material, MATERIAL } from "@/components/ui/material";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import { TextSize } from "@/enums/app";
import type { QuranThemeType } from "@/enums/quran";
import { usePreferencesStore } from "@/stores/preferences";

export const SIMPLE_CHROME_PART = {
  TOP_BAR: "reader-simple-top",
  TITLE: "reader-simple-title",
  BOTTOM_BAR: "reader-simple-bottom",
} as const;

// A large button's height; taller at the largest app text size, which has
// no token. The icon takes points.
const BUTTON_HEIGHT = "$16";
const BUTTON_HEIGHT_MAX_TEXT = 84;
const ICON_SIZE = 24;

const noTap = () => {};

type SimpleChromeProps = {
  /** The engine page in view. */
  page: number;
  quranTheme: QuranThemeType;
  /** Jumps to a stored page chosen in Go to. */
  onGoTo: (page: number) => void;
  actions: ChromeActions;
  /** The page, sized between the bars; a tap there changes nothing. */
  children: (onTap: () => void) => ReactNode;
};

/** Bars that stay in place above and below the page, with named buttons. */
const SimpleChrome = ({ page, quranTheme, onGoTo, actions, children }: SimpleChromeProps) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // The screen pads its top unless it draws under the status bar.
  const underStatusBar = use(UnderStatusBarContext) ?? 0;
  const ink = useThemeColor("$accent");
  const textSize = usePreferencesStore((s) => s.textSize);
  const [goToOpen, setGoToOpen] = useState(false);
  const buttonHeight = textSize === TextSize.MAX ? BUTTON_HEIGHT_MAX_TEXT : BUTTON_HEIGHT;

  // The screen owns the status bar and the controls that ride with the bars.
  const report = useEffectEvent((value: boolean | null) => actions.onShownChange?.(value));
  useEffect(() => {
    report(true);
    return () => report(null);
  }, []);

  return (
    <View style={styles.fill}>
      <Material
        material={MATERIAL.BAR}
        testID={SIMPLE_CHROME_PART.TOP_BAR}
        style={{ paddingTop: underStatusBar }}>
        <VStack paddingHorizontal="$screen" paddingVertical="$tight">
          <TopBarRow
            page={page}
            onBack={actions.onBack}
            onGoTo={() => setGoToOpen(true)}
            titleTestID={SIMPLE_CHROME_PART.TITLE}
          />
        </VStack>
      </Material>
      <View style={styles.fill}>{children(noTap)}</View>
      <Material
        material={MATERIAL.BAR}
        testID={SIMPLE_CHROME_PART.BOTTOM_BAR}
        style={{ paddingBottom: insets.bottom }}>
        <HStack gap="$inline" paddingHorizontal="$screen" paddingVertical="$inline">
          {TRAY_ORDER.flatMap((item) => {
            const onPress = actions.tray[item];
            if (!onPress) return [];
            const look = TRAY_LOOK[item];
            const label = t(look.label);
            return [
              <Pressable
                key={item}
                onPress={onPress}
                accessibilityRole="button"
                accessibilityLabel={label}
                flex={1}
                minHeight={buttonHeight}
                borderRadius="$control"
                backgroundColor="$accentSoft"
                alignItems="center"
                justifyContent="center"
                gap="$tight"
                paddingHorizontal="$inline">
                <ReaderIcon sf={look.sf} lucide={look.lucide} size={ICON_SIZE} color={ink} />
                <Text size="sm" fontWeight="600" color="$fg" numberOfLines={1}>
                  {label}
                </Text>
              </Pressable>,
            ];
          })}
        </HStack>
      </Material>
      <GoToSheet
        open={goToOpen}
        quranTheme={quranTheme}
        onJump={onGoTo}
        onClose={() => setGoToOpen(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({ fill: { flex: 1 } });

export default SimpleChrome;
