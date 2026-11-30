import { useTranslation } from "react-i18next";
import { Sun } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { IconTile, ICON_TILE_TONE } from "@/components/ui/icon-tile";
import { Pill, PILL_TONE } from "@/components/ui/pill";
import { SkyHero } from "@/components/ui/sky-preview";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ALARM_TYPE } from "@/constants/Alarm";
import {
  ALARM_HERO_STATE,
  ALARM_HUB_PART,
  ALARM_STREAK_MIN,
  type AlarmHeroState,
} from "@/constants/AlarmHub";
import { useAlarmOn } from "@/hooks/useAlarmOn";
import { useAlarmRingTime } from "@/hooks/useAlarmRingTime";
import { usePlace } from "@/hooks/usePlace";
import { useAlarmStreakStore } from "@/stores/alarmStreak";

const TITLE_KEY = {
  [ALARM_HERO_STATE.READY]: "alarm.hub.hero.readyTitle",
  [ALARM_HERO_STATE.ON]: "alarm.hub.hero.onTitle",
  [ALARM_HERO_STATE.OFF]: "alarm.hub.hero.offTitle",
} as const satisfies Record<AlarmHeroState, string>;

const STATE_KEY = {
  [ALARM_HERO_STATE.READY]: "alarm.hub.hero.ready",
  [ALARM_HERO_STATE.ON]: "common.on",
  [ALARM_HERO_STATE.OFF]: "common.off",
} as const satisfies Record<AlarmHeroState, string>;

/** The Fajr alarm at a glance: whether it is set, and when it next rings. */
export const FajrAlarmHero = () => {
  const { t } = useTranslation();
  const on = useAlarmOn(ALARM_TYPE.FAJR);
  const ring = useAlarmRingTime(ALARM_TYPE.FAJR);
  const { city } = usePlace();
  const streak = useAlarmStreakStore((state) => state.streak);

  const state = ring ? ALARM_HERO_STATE.READY : on ? ALARM_HERO_STATE.ON : ALARM_HERO_STATE.OFF;
  const title = t(TITLE_KEY[state]);
  const note = on
    ? city
      ? t("alarm.hub.hero.followsCity", { city })
      : t("alarm.hub.hero.follows")
    : city
      ? t("alarm.hub.hero.offNoteCity", { city })
      : t("alarm.hub.hero.offNote");
  const shownStreak = streak >= ALARM_STREAK_MIN ? streak : null;

  // Read in drawn order. The note ends in its own full stop, so the parts
  // after it follow a space and nothing doubles the stop.
  const head = t("a11y.sentences", { first: title, second: note });
  const rest = [
    ring ? t("a11y.join", { first: t("alarm.hub.hero.rings"), second: ring.line.spoken }) : null,
    shownStreak ? t("a11y.alarm.streak", { count: shownStreak }) : null,
  ].filter((part): part is string => Boolean(part));
  const label = rest.length
    ? `${head} ${rest.reduce((first, second) => t("a11y.sentences", { first, second }))}`
    : head;

  return (
    <Box testID={ALARM_HUB_PART.HERO}>
      <SkyHero compact accessibilityLabel={label}>
        <HStack alignItems="center" gap="$3">
          <IconTile icon={Sun} tone={on ? ICON_TILE_TONE.ACCENT : ICON_TILE_TONE.MUTED} />
          <VStack flex={1} gap="$0.5">
            <Text size="lg" fontWeight="600" typography="title" color="$fg">
              {title}
            </Text>
            <Text size="helper" typography="helper" fontWeight="500" color="$mutedSky">
              {note}
            </Text>
          </VStack>
          <Pill tone={PILL_TONE.NEUTRAL}>{t(STATE_KEY[state])}</Pill>
        </HStack>

        {ring ? (
          <HStack
            marginTop="$4"
            paddingTop="$3"
            borderTopWidth={1}
            borderColor="$border"
            alignItems="baseline"
            justifyContent="space-between"
            gap="$3">
            <Text size="sm" typography="helper" color="$fg">
              {t("alarm.hub.hero.rings")}
            </Text>
            <Text size="xl" bold typography="title" color="$fg" numeric flexShrink={1}>
              {ring.line.shown}
            </Text>
          </HStack>
        ) : null}

        {shownStreak ? (
          <Text size="sm" typography="helper" color="$mutedSky" marginTop="$2">
            {t("alarm.settings.streakStat", { count: shownStreak })}
          </Text>
        ) : null}
      </SkyHero>
    </Box>
  );
};
