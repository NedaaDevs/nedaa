import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { PLACES_PART } from "@/constants/Places";
import { useRTL } from "@/contexts/RTLContext";
import { useClockTime } from "@/hooks/useClockTime";
import { useTodayClock } from "@/hooks/useTodayClock";
import { useClockGap } from "@/hooks/useYourTime";

/** The time there now, and how far that is from the reader's own. */
export const PlaceClock = ({ timezone }: { timezone: string }) => {
  const now = useTodayClock();
  const { shown, spoken } = useClockTime()(now, timezone);
  const gap = useClockGap();
  const { isRTL } = useRTL();
  return (
    <SkyOccluder style={{ flexShrink: 1 }}>
      <VStack
        testID={PLACES_PART.CLOCK}
        accessible
        accessibilityLabel={`${spoken}. ${gap}`}
        alignItems="flex-end">
        <Text size="xl" fontWeight="600" typography="title" numeric color="$fg">
          {shown}
        </Text>
        <Text
          size="helper"
          typography="helper"
          fontWeight="500"
          color="$mutedSky"
          textAlign={isRTL ? "left" : "right"}>
          {gap}
        </Text>
      </VStack>
    </SkyOccluder>
  );
};
