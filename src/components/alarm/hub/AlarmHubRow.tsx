import { useTranslation } from "react-i18next";
import { Check, type LucideIcon } from "lucide-react-native";

import { RingTime } from "@/components/alarm/RingTime";
import { Box } from "@/components/ui/box";
import { Icon } from "@/components/ui/icon";
import { IconTile, ICON_TILE_TONE } from "@/components/ui/icon-tile";
import { LIST_ROW_PART, LIST_ROW_STYLE, LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ALARM_HUB_PART, RING_TIME_SIZE } from "@/constants/AlarmHub";
import { useAlarmRingTime } from "@/hooks/useAlarmRingTime";
import { useEnlargedText } from "@/hooks/useTextScale";
import type { AlarmType } from "@/types/alarm";

const STYLE = LIST_ROW_STYLE[LIST_ROW_VARIANT.GROUPED];

type Props = {
  type: AlarmType;
  icon: LucideIcon;
  title: string;
  /** Its wake-up tasks and sound, in one line. */
  summary: string;
  on: boolean;
  /** Its page shows beside the list now. */
  selected?: boolean;
  onPress: () => void;
};

/** One alarm in the hub's list: its name, a summary, and when it rings. */
export const AlarmHubRow = ({
  type,
  icon,
  title,
  summary,
  on,
  selected = false,
  onPress,
}: Props) => {
  const { t } = useTranslation();
  const ring = useAlarmRingTime(type);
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
      accessibilityState={selected ? { selected } : undefined}
      // An open row leads nowhere, so it has nothing to hint.
      accessibilityHint={selected ? undefined : t("a11y.opens", { name: title })}
      flexDirection="row"
      alignItems="center"
      gap="$3"
      {...STYLE.frame}
      {...(selected && { backgroundColor: STYLE.press?.backgroundColor })}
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
      {ring ? (
        <RingTime ring={ring} size={RING_TIME_SIZE.COMPACT} />
      ) : (
        <Text
          testID={ALARM_HUB_PART.ROW_STATE}
          {...STYLE.status}
          color={on ? "$accentText" : "$muted"}
          numberOfLines={1}
          flexShrink={0}>
          {onOff}
        </Text>
      )}
      {selected ? (
        // A check, not the tint alone, marks the row whose page is open.
        <Box testID={LIST_ROW_PART.SELECTED}>
          <Icon as={Check} size="md" color="$fg" />
        </Box>
      ) : null}
    </Pressable>
  );
};
