import { useTranslation } from "react-i18next";
import { parseISO } from "date-fns";

import { Disclosure } from "@/components/ui/disclosure";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { OTHER_TIME_LABEL_KEY, OTHER_TIMING, type OtherTimingName } from "@/constants/Prayer";
import { useClockTime } from "@/hooks/useClockTime";
import { useShownDay } from "@/hooks/useShownDay";
import { todayOtherTimes } from "@/utils/todayOtherTimes";

/** Sunrise on the closed row; the night's times under it. */
export const OtherTimes = () => {
  const { t } = useTranslation();
  const { day } = useShownDay();
  const clock = useClockTime();

  if (!day) return null;

  const timeOf = (name: OtherTimingName) => clock(parseISO(day.otherTimings[name]), day.timezone);

  const row = (name: OtherTimingName) => {
    const label = t(OTHER_TIME_LABEL_KEY[name]);
    const { shown, spoken } = timeOf(name);
    return (
      <HStack
        key={name}
        accessible
        accessibilityLabel={t("a11y.join", { first: label, second: spoken })}
        alignItems="center"
        justifyContent="space-between"
        gap="$3"
        minHeight="$9">
        <Text size="md" typography="helper" color="$mutedSky" flexShrink={1}>
          {label}
        </Text>
        <Text size="md" fontWeight="600" numeric color="$fg">
          {shown}
        </Text>
      </HStack>
    );
  };

  const sunriseLabel = t(OTHER_TIME_LABEL_KEY[OTHER_TIMING.SUNRISE]);
  const sunrise = timeOf(OTHER_TIMING.SUNRISE);
  // Sunrise stays in sight on the closed row; the drawn pair reads as one line.
  const summary = {
    spoken: t("a11y.join", { first: sunriseLabel, second: sunrise.spoken }),
    content: (
      <HStack alignItems="baseline" gap="$1.5" flexShrink={1}>
        <Text size="md" typography="helper" color="$mutedSky" flexShrink={1}>
          {sunriseLabel}
        </Text>
        <Text size="md" fontWeight="600" numeric color="$fg">
          {sunrise.shown}
        </Text>
      </HStack>
    ),
  };

  return (
    <Disclosure title={t("otherTimings.title")} quiet summary={summary}>
      <VStack paddingBottom="$2">{todayOtherTimes(day).map(row)}</VStack>
    </Disclosure>
  );
};
