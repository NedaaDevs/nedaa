import { useTranslation } from "react-i18next";
import type { LucideIcon } from "lucide-react-native";

import { IconTile, ICON_TILE_TONE } from "@/components/ui/icon-tile";
import { LIST_ROW_STYLE, LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ALARM_HUB_PART } from "@/constants/AlarmHub";
import type { AlarmRingTime } from "@/hooks/useAlarmRingTime";
import { useEnlargedText } from "@/hooks/useTextScale";

const STYLE = LIST_ROW_STYLE[LIST_ROW_VARIANT.GROUPED];

type Props = {
  icon: LucideIcon;
  title: string;
  /** Its wake-up tasks and sound, in one line. */
  summary: string;
  on: boolean;
  ring: AlarmRingTime | null;
  onPress: () => void;
};

/** One alarm in the hub's list: its name, a summary, and when it rings. */
export const AlarmHubRow = ({ icon, title, summary, on, ring, onPress }: Props) => {
  const { t } = useTranslation();
  const enlarged = useEnlargedText();
  const onOff = on ? t("common.on") : t("common.off");

  const label = [summary, ring?.line.spoken]
    .filter((part): part is string => Boolean(part))
    .reduce(
      (first, second) => t("a11y.sentences", { first, second }),
      t("a11y.join", { first: title, second: onOff })
    );

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t("a11y.opens", { name: title })}
      flexDirection="row"
      alignItems="center"
      gap="$3"
      {...STYLE.frame}
      pressStyle={STYLE.press}>
      <IconTile icon={icon} tone={on ? ICON_TILE_TONE.ACCENT : ICON_TILE_TONE.MUTED} />
      <VStack flex={1}>
        <Text {...STYLE.title} color="$fg">
          {title}
        </Text>
        <Text {...STYLE.status} color="$muted" numberOfLines={enlarged ? undefined : 1}>
          {summary}
        </Text>
      </VStack>
      <VStack alignItems="flex-end" flexShrink={0}>
        {ring ? (
          <Text
            testID={ALARM_HUB_PART.ROW_TIME}
            size="label"
            fontWeight="600"
            color="$fg"
            numeric
            numberOfLines={1}>
            {ring.time.shown}
          </Text>
        ) : null}
        <Text
          testID={ALARM_HUB_PART.ROW_STATE}
          {...STYLE.status}
          color={on ? "$accentText" : "$muted"}
          numberOfLines={1}>
          {ring ? ring.day : onOff}
        </Text>
      </VStack>
    </Pressable>
  );
};
