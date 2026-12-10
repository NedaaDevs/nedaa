import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Info } from "lucide-react-native";

import { PrayerTimeCell } from "@/components/today/PrayerTimeCell";
import { Box } from "@/components/ui/box";
import { Divider } from "@/components/ui/divider";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Pill } from "@/components/ui/pill";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { FAST_TIMES_STATE, HIJRI_CALENDAR_TEST_ID } from "@/constants/HijriCalendar";
import { PRAYER_TIME_CELL_SIZE, TIME_PLACEHOLDER } from "@/constants/Prayer";
import type { FastDay, FastDayRow } from "@/hooks/useFastTimes";

type Props = {
  day: FastDay;
};

/** A row inside the day's card, so it draws no surface of its own. */
const Row = ({ row }: { row: FastDayRow }) => {
  const { t } = useTranslation();
  return (
    <HStack
      testID={HIJRI_CALENDAR_TEST_ID.FAST_ROW[row.id]}
      accessible
      accessibilityLabel={row.label}
      minHeight="$14"
      alignItems="center"
      gap="$stack">
      <Text size="lg" fontWeight="600" color="$fg" flex={1}>
        {row.role}
      </Text>
      {row.next && <Pill>{t("hijriCalendar.fastTimes.next")}</Pill>}
      <Box>
        <PrayerTimeCell
          name={row.name}
          size={PRAYER_TIME_CELL_SIZE.LARGE}
          figure={row.time?.figure ?? TIME_PLACEHOLDER}
          period={row.time?.period ?? ""}
          muted={row.time === undefined}
        />
      </Box>
    </HStack>
  );
};

/** A fast day's beginning and end, or a line saying they are not stored. */
export const FastTimes = ({ day }: Props) => {
  const { t } = useTranslation();
  return (
    <VStack marginTop="$stack" gap="$stack">
      <Divider />
      <Text size="helper" fontWeight="600" color="$muted" accessibilityRole="header">
        {day.title}
      </Text>
      {day.state === FAST_TIMES_STATE.MISSING ? (
        <HStack gap="$inline" alignItems="flex-start">
          <Box marginTop="$0.5">
            <Icon as={Info} size="md" color="$muted" />
          </Box>
          <Text size="md" color="$fg" flex={1}>
            {t("hijriCalendar.fastTimes.notAvailable")}
          </Text>
        </HStack>
      ) : (
        <VStack>
          {day.rows.map((row, index) => (
            <Fragment key={row.id}>
              {index > 0 && <Divider />}
              <Row row={row} />
            </Fragment>
          ))}
        </VStack>
      )}
    </VStack>
  );
};
