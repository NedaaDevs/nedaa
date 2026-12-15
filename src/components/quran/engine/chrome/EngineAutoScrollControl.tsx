import { Pause, Play } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import ReaderIcon from "@/components/quran/ReaderIcon";
import { HStack } from "@/components/ui/hstack";
import { ICON_SIZES } from "@/components/ui/icon/sizing";
import { Material, MATERIAL } from "@/components/ui/material";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { AutoScrollSpeed } from "@/enums/quran";

const PACE_LABEL: Record<AutoScrollSpeed, string> = {
  [AutoScrollSpeed.SLOW]: "quran.autoScroll.slow",
  [AutoScrollSpeed.MEDIUM]: "quran.autoScroll.medium",
  [AutoScrollSpeed.FAST]: "quran.autoScroll.fast",
};

export const AUTO_SCROLL_PART = { SPEEDS: "auto-scroll-speeds" } as const;

export type AutoScrollControls = {
  pace: AutoScrollSpeed;
  playing: boolean;
  disabled: boolean;
  onPlayingChange: (playing: boolean) => void;
  onPaceChange: (pace: AutoScrollSpeed) => void;
};

const EngineAutoScrollControl = ({
  pace,
  playing,
  disabled,
  onPlayingChange,
  onPaceChange,
  compact = false,
}: AutoScrollControls & { compact?: boolean }) => {
  const { t } = useTranslation();
  const ink = useThemeColor("$accent");

  const toggle = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(playing ? "a11y.quran.autoScrollPause" : "a11y.quran.autoScrollPlay")}
      accessibilityHint={playing ? undefined : t("a11y.quran.autoScrollHint")}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => onPlayingChange(!playing)}
      flexDirection="row"
      alignItems="center"
      justifyContent="center"
      gap="$tight"
      paddingHorizontal={compact ? "$group" : undefined}>
      <ReaderIcon
        sf={playing ? "pause.fill" : "play.fill"}
        lucide={playing ? Pause : Play}
        size={ICON_SIZES.md}
        color={ink}
      />
      {compact && (
        <Text size="sm" fontWeight="600" color="$fg" numberOfLines={1}>
          {t(PACE_LABEL[pace])}
        </Text>
      )}
    </Pressable>
  );

  if (compact) {
    return (
      <Material material={MATERIAL.BAR} radius="$pill" ring alignSelf="center">
        {toggle}
      </Material>
    );
  }

  return (
    <HStack alignItems="center" gap="$tight">
      {toggle}
      <HStack
        flex={1}
        alignItems="center"
        gap="$tight"
        accessibilityRole="radiogroup"
        accessibilityLabel={t("quran.autoScroll.title")}
        testID={AUTO_SCROLL_PART.SPEEDS}>
        {Object.values(AutoScrollSpeed).map((speed) => {
          const selected = pace === speed;
          const label = t(PACE_LABEL[speed]);
          return (
            <Pressable
              key={speed}
              accessibilityRole="radio"
              accessibilityLabel={t("a11y.quran.autoScrollSpeed", { speed: label })}
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              onPress={() => onPaceChange(speed)}
              flex={1}
              alignItems="center"
              justifyContent="center"
              backgroundColor={selected ? "$accentSoft" : undefined}
              borderRadius="$control">
              <Text size="sm" textAlign="center" fontWeight={selected ? "600" : undefined}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </HStack>
    </HStack>
  );
};

export default EngineAutoScrollControl;
