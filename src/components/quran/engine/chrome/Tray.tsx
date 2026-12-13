import type { LucideIcon } from "lucide-react-native";
import { List, Settings2 } from "lucide-react-native";
import type { SFSymbol } from "expo-symbols";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { AccessibilityActionEvent } from "react-native";
import { View } from "react-native";
import { HStack } from "@/components/ui/hstack";
import { VStack } from "@/components/ui/vstack";

import PageSlider from "@/components/quran/PageSlider";
import ReaderIcon from "@/components/quran/ReaderIcon";
import { Material, MATERIAL } from "@/components/ui/material";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { TOTAL_PAGES } from "@/constants/Quran";
import { TextSize } from "@/enums/app";
import type { QuranThemeType } from "@/enums/quran";
import { TrayItem } from "@/enums/quranReader";
import { usePreferencesStore } from "@/stores/preferences";

export const TRAY_PART = {
  FRAME: "reader-tray",
  SLIDER: "reader-tray-slider",
  ACTIONS: "reader-tray-actions",
} as const;

export const TRAY_ORDER = Object.values(TrayItem);

/** Each action's icon and name, shared by every reader view. */
export const TRAY_LOOK: Record<TrayItem, { sf: SFSymbol; lucide: LucideIcon; label: string }> = {
  [TrayItem.INDEX]: { sf: "list.bullet", lucide: List, label: "quran.library.index" },
  [TrayItem.SETTINGS]: { sf: "gearshape", lucide: Settings2, label: "settings.title" },
};

export const TRAY_BUTTON_SIZE = { COMPACT: "compact", LARGE: "large" } as const;
export type TrayButtonSize = (typeof TRAY_BUTTON_SIZE)[keyof typeof TRAY_BUTTON_SIZE];

// Icons take points. A large button is taller at the largest app text size,
// which has no token.
const ICON_SIZE: Record<TrayButtonSize, number> = {
  [TRAY_BUTTON_SIZE.COMPACT]: 22,
  [TRAY_BUTTON_SIZE.LARGE]: 24,
};
const LARGE_HEIGHT = "$16";
const LARGE_HEIGHT_MAX_TEXT = 84;

type TrayButtonProps = { item: TrayItem; onPress: () => void; size: TrayButtonSize };

/** One tray action by icon and word; a large one fills a share of its row. */
export const TrayButton = ({ item, onPress, size }: TrayButtonProps) => {
  const { t } = useTranslation();
  const large = size === TRAY_BUTTON_SIZE.LARGE;
  const ink = useThemeColor(large ? "$accent" : "$fg");
  const textSize = usePreferencesStore((s) => s.textSize);
  const look = TRAY_LOOK[item];
  const label = t(look.label);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      alignItems="center"
      justifyContent="center"
      gap="$tight"
      paddingHorizontal="$inline"
      {...(large && {
        flex: 1,
        minHeight: textSize === TextSize.MAX ? LARGE_HEIGHT_MAX_TEXT : LARGE_HEIGHT,
        borderRadius: "$control",
        backgroundColor: "$accentSoft",
      })}>
      <ReaderIcon sf={look.sf} lucide={look.lucide} size={ICON_SIZE[size]} color={ink} />
      <Text
        size={large ? "sm" : "xs"}
        fontWeight={large ? "600" : undefined}
        color="$fg"
        numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
};

const ADJUST = { INCREMENT: "increment", DECREMENT: "decrement" } as const;
const ADJUST_STEP: Record<string, number> = { [ADJUST.INCREMENT]: 1, [ADJUST.DECREMENT]: -1 };
const ADJUST_ACTIONS = Object.keys(ADJUST_STEP).map((name) => ({ name }));

/** The tray's actions; an action left out draws nothing. */
export type TrayActions = Partial<Record<TrayItem, () => void>>;

type TrayProps = {
  page: number;
  quranTheme: QuranThemeType;
  onTurn: (page: number) => void;
  actions: TrayActions;
  onSlidingChange: (sliding: boolean) => void;
};

/** The floating tray: the page slider, then the actions. */
const Tray = ({ page, quranTheme, onTurn, actions, onSlidingChange }: TrayProps) => {
  const { t } = useTranslation();

  // A drag cut off by the tray leaving never ends, so leaving ends the hold.
  useEffect(() => () => onSlidingChange(false), [onSlidingChange]);

  // Next page is "increment", as the Mushaf reads: page 1 at the right end.
  const adjust = ({ nativeEvent }: AccessibilityActionEvent) => {
    const step = ADJUST_STEP[nativeEvent.actionName];
    if (step === undefined) return;
    const next = page + step;
    if (next >= 1 && next <= TOTAL_PAGES) onTurn(next);
  };

  return (
    <Material material={MATERIAL.BAR} radius="$card" ring testID={TRAY_PART.FRAME}>
      <VStack gap="$inline" paddingHorizontal="$group" paddingVertical="$inline">
        <View
          testID={TRAY_PART.SLIDER}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t("quran.goto.page")}
          accessibilityValue={{
            min: 1,
            max: TOTAL_PAGES,
            now: page,
            text: t("a11y.quran.chromeSliderValue", { page, total: TOTAL_PAGES }),
          }}
          accessibilityActions={ADJUST_ACTIONS}
          onAccessibilityAction={adjust}>
          <PageSlider
            currentPage={page}
            quranTheme={quranTheme}
            onPageChange={onTurn}
            onSlidingChange={onSlidingChange}
          />
        </View>
        <HStack testID={TRAY_PART.ACTIONS} justifyContent="space-around">
          {TRAY_ORDER.flatMap((item) => {
            const onPress = actions[item];
            if (!onPress) return [];
            return [
              <TrayButton
                key={item}
                item={item}
                onPress={onPress}
                size={TRAY_BUTTON_SIZE.COMPACT}
              />,
            ];
          })}
        </HStack>
      </VStack>
    </Material>
  );
};

export default Tray;
