import { addMinutes, parseISO } from "date-fns";
import { useTranslation } from "react-i18next";

import { methodName } from "@/components/calculation/calculationOptions";
import { TUNED_PRAYERS } from "@/components/calculation/tuning";
import { PrayerTimeCell } from "@/components/today/PrayerTimeCell";
import { PrayerTimesState } from "@/components/today/PrayerTimesState";
import { HStack } from "@/components/ui/hstack";
import { SkyHero } from "@/components/ui/sky-preview";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { CALCULATION_PREVIEW_PART } from "@/constants/Calculation";
import { PRAYER_ID, PRAYER_IDS } from "@/constants/Prayer";
import { useClockTime } from "@/hooks/useClockTime";
import { useDraftTimes } from "@/hooks/useDraftTimes";
import { usePlace } from "@/hooks/usePlace";
import type { AladhanSettings } from "@/types/providers/aladhan";
import { prayerNameKey } from "@/utils/prayerName";
import { isFridayInTimeZone } from "@/utils/weekdayTimeZone";

/** Test id of a previewed prayer's time. */
export const previewTimeId = (prayer: string) => `calculation-preview-${prayer}`;

type Props = { draft: AladhanSettings };

/** Today's times as the draft would move them, or Today's own missing state. */
export const TodayPreview = ({ draft }: Props) => {
  const { t } = useTranslation();
  const { today, source, shift, pending } = useDraftTimes(draft);
  const clock = useClockTime();
  const place = usePlace().name;

  if (!today) return <PrayerTimesState />;

  const friday = isFridayInTimeZone(parseISO(today.timings[PRAYER_ID.DHUHR]), today.timezone);
  const prayers = PRAYER_IDS.map((prayer) => {
    const time = addMinutes(parseISO(today.timings[prayer]), shift(prayer));
    return { prayer, name: t(prayerNameKey(prayer, friday)), ...clock(time, today.timezone) };
  });
  const adjusted = TUNED_PRAYERS.some((timing) => shift(timing) !== 0);
  // A drafted method has no times to show yet.
  const method = source ? methodName(source.method, t) : undefined;
  const kicker = t(
    adjusted ? "settings.calculation.today.adjusted" : "settings.calculation.today.title"
  );
  const spoken = [
    kicker,
    method,
    place,
    ...prayers.map(({ name, spoken: time }) => t("a11y.join", { first: name, second: time })),
    pending ? t("settings.calculation.today.pending") : undefined,
  ]
    .filter((part): part is string => Boolean(part))
    .reduce((first, second) => t("a11y.sentences", { first, second }));

  return (
    <SkyHero compact accessibilityLabel={spoken}>
      <VStack gap="$1">
        <Text size="xs" fontWeight="600" color="$mutedSky">
          {kicker}
        </Text>
        <HStack
          flexWrap="wrap"
          alignItems="flex-end"
          justifyContent="space-between"
          gap="$2.5"
          testID={CALCULATION_PREVIEW_PART.METHOD_AND_PLACE}>
          {method ? (
            <Text size="lg" bold typography="title" color="$fg">
              {method}
            </Text>
          ) : null}
          {place ? (
            <Text size="xs" color="$mutedSky">
              {place}
            </Text>
          ) : null}
        </HStack>
        <HStack
          gap="$2"
          marginTop="$3"
          paddingTop="$2.5"
          borderTopWidth={1}
          borderColor="$hairline">
          {prayers.map(({ prayer, name, figure, period }) => (
            <PrayerTimeCell
              key={prayer}
              name={name}
              figure={figure}
              period={period}
              timeTestID={previewTimeId(prayer)}
            />
          ))}
        </HStack>
        {pending ? (
          <Text size="xs" color="$mutedSky" marginTop="$2">
            {t("settings.calculation.today.pending")}
          </Text>
        ) : null}
      </VStack>
    </SkyHero>
  );
};
