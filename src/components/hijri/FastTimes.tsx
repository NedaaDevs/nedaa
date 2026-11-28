import { useTranslation } from "react-i18next";
import { Info } from "lucide-react-native";

import { PrayerTimeCell } from "@/components/today/PrayerTimeCell";
import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import { FAST_TIMES_STATE, HIJRI_CALENDAR_TEST_ID } from "@/constants/HijriCalendar";
import { PRAYER_TIME_CELL_SIZE, TIME_PLACEHOLDER } from "@/constants/Prayer";
import type { FastDay, FastDayRow } from "@/hooks/useFastTimes";

type Props = {
  day: FastDay;
  /** Each row is a screen-reader stop; false while a parent says them. */
  rowsAccessible: boolean;
};

const Row = ({ row, accessible }: { row: FastDayRow; accessible: boolean }) => {
  const { t } = useTranslation();
  const accent = useThemeColor("$accent");
  return (
    <HStack
      testID={HIJRI_CALENDAR_TEST_ID.FAST_ROW[row.id]}
      accessible={accessible}
      accessibilityLabel={row.label}
      minHeight="$14"
      marginTop="$inline"
      paddingVertical="$1.5"
      paddingHorizontal="$3.5"
      alignItems="center"
      gap="$stack"
      borderRadius="$control"
      backgroundColor="$surface"
      borderWidth={1}
      borderColor={row.next ? "$accent" : "$track"}
      // The next row's second point is inset, so marking it moves nothing.
      style={{ boxShadow: row.next ? `inset 0 0 0 1px ${accent}` : undefined }}>
      <Text size="lg" fontWeight="600" color="$fg" flex={1}>
        {row.role}
      </Text>
      {row.next && (
        <Box
          minHeight="$7"
          paddingHorizontal="$2.5"
          justifyContent="center"
          borderRadius="$chip"
          borderWidth={1.5}
          borderColor="$accent">
          <Text size="helper" fontWeight="600" color="$accent">
            {t("hijriCalendar.fastTimes.next")}
          </Text>
        </Box>
      )}
      <Box>
        <PrayerTimeCell
          name={row.name}
          size={PRAYER_TIME_CELL_SIZE.LARGE}
          time={row.time?.shown ?? TIME_PLACEHOLDER}
          muted={row.time === undefined}
        />
      </Box>
    </HStack>
  );
};

/** A fast day's beginning and end, or a line saying they are not stored. */
export const FastTimes = ({ day, rowsAccessible }: Props) => {
  const { t } = useTranslation();
  return (
    <VStack marginTop="$stack" paddingTop="$stack" borderTopWidth={1} borderColor="$track">
      <Text size="helper" fontWeight="600" color="$muted" accessibilityRole="header">
        {day.title}
      </Text>
      {day.state === FAST_TIMES_STATE.MISSING ? (
        <HStack gap="$inline" marginTop="$inline" alignItems="flex-start">
          <Box marginTop="$0.5">
            <Icon as={Info} size="md" color="$muted" />
          </Box>
          <Text size="md" color="$fg" flex={1}>
            {t("hijriCalendar.fastTimes.notAvailable")}
          </Text>
        </HStack>
      ) : (
        day.rows.map((row) => <Row key={row.id} row={row} accessible={rowsAccessible} />)
      )}
    </VStack>
  );
};
