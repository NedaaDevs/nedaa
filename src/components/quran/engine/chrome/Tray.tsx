import type { LucideIcon } from "lucide-react-native";
import { Headphones, List, Settings2 } from "lucide-react-native";
import type { SFSymbol } from "expo-symbols";
import { useEffect, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { HStack } from "@/components/ui/hstack";
import { VStack } from "@/components/ui/vstack";

import EnginePageSlider from "@/components/quran/engine/chrome/EnginePageSlider";
import ReaderIcon from "@/components/quran/ReaderIcon";
import { Material, MATERIAL } from "@/components/ui/material";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { TextSize } from "@/enums/app";
import { TrayItem } from "@/enums/quranReader";
import { usePreferencesStore } from "@/stores/preferences";

export const TRAY_PART = {
  FRAME: "reader-tray",
  SLIDER: "reader-tray-slider",
  ACTIONS: "reader-tray-actions",
} as const;

export const TRAY_ORDER = Object.values(TrayItem);

type TrayLook = { sf: SFSymbol; lucide: LucideIcon; label: string; hint?: string };

/** Each action's icon and name, shared by every reader view. */
export const TRAY_LOOK: Record<TrayItem, TrayLook> = {
  [TrayItem.INDEX]: { sf: "list.bullet", lucide: List, label: "quran.library.index" },
  [TrayItem.SETTINGS]: { sf: "gearshape", lucide: Settings2, label: "settings.title" },
  [TrayItem.LISTEN]: {
    sf: "headphones",
    lucide: Headphones,
    label: "quran.ayahSheet.listen",
    hint: "a11y.quran.trayListenHint",
  },
};

// While the player row shows, a press on Listen opens the player's sheet.
const LISTEN_LIVE: TrayLook = {
  ...TRAY_LOOK[TrayItem.LISTEN],
  label: "audioPlayer.group",
  hint: "a11y.audioPlayer.openHint",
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

type TrayButtonProps = {
  item: TrayItem;
  onPress: () => void;
  size: TrayButtonSize;
  /** The player row shows, so Listen opens the player's sheet. */
  live?: boolean;
};

/** One tray action by icon and word; a large one fills a share of its row. */
export const TrayButton = ({ item, onPress, size, live = false }: TrayButtonProps) => {
  const { t } = useTranslation();
  const large = size === TRAY_BUTTON_SIZE.LARGE;
  const ink = useThemeColor(large ? "$accent" : "$fg");
  const textSize = usePreferencesStore((s) => s.textSize);
  const look = live && item === TrayItem.LISTEN ? LISTEN_LIVE : TRAY_LOOK[item];
  const label = t(look.label);
  return (
    <Pressable
      testID={`${TRAY_PART.ACTIONS}-${item}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={look.hint ? t(look.hint) : undefined}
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

/** The tray's actions; an action left out draws nothing. */
export type TrayActions = Partial<Record<TrayItem, () => void>>;

type TrayProps = {
  page: number;
  /** Two pages show side by side. */
  spread: boolean;
  onTurn: (page: number) => void;
  actions: TrayActions;
  onSlidingChange: (sliding: boolean) => void;
  /** The recitation's player row; it draws nothing while nothing plays. */
  player?: ReactNode;
  /** The player row shows. */
  playerShows?: boolean;
};

/** The floating tray: the player row, the page slider, then the actions. */
const Tray = ({
  page,
  spread,
  onTurn,
  actions,
  onSlidingChange,
  player,
  playerShows = false,
}: TrayProps) => {
  // A drag cut off by the tray leaving never ends, so leaving ends the hold.
  useEffect(() => () => onSlidingChange(false), [onSlidingChange]);

  return (
    <Material material={MATERIAL.BAR} radius="$card" ring testID={TRAY_PART.FRAME}>
      <VStack gap="$inline" paddingHorizontal="$group" paddingVertical="$inline">
        {player}
        <View testID={TRAY_PART.SLIDER}>
          <EnginePageSlider
            page={page}
            spread={spread}
            onTurn={onTurn}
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
                live={playerShows}
              />,
            ];
          })}
        </HStack>
      </VStack>
    </Material>
  );
};

export default Tray;
