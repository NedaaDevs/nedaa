import { Box } from "@/components/ui/box";
import { Text } from "@/components/ui/text";
import { HIJRI_CALENDAR_TEST_ID, TODAY_MARK, type TodayMarkScale } from "@/constants/HijriCalendar";

type Props = {
  /** The numeral the disc sits behind: today's day, or this month's number. */
  label: string;
  scale: TodayMarkScale;
};

/** Today's filled disc with its numeral on it, a shape no observance uses. */
export const TodayMark = ({ label, scale }: Props) => {
  const { DISC, TEXT } = TODAY_MARK[scale];

  return (
    <Box minWidth={DISC} minHeight={DISC} alignItems="center" justifyContent="center">
      <Box
        testID={HIJRI_CALENDAR_TEST_ID.TODAY_MARK}
        position="absolute"
        width={DISC}
        height={DISC}
        borderRadius="$pill"
        backgroundColor="$fg"
      />
      <Text size={TEXT} fontWeight="700" color="$bg" numeric>
        {label}
      </Text>
    </Box>
  );
};
