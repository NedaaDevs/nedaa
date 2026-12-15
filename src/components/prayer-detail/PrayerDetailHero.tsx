import { useState } from "react";

import { ClockFigure } from "@/components/today/ClockFigure";
import { PRAYER_COUNT_ALIGN, PRAYER_COUNT_SIZE, PrayerCount } from "@/components/today/PrayerCount";
import { PRAYER_ICONS } from "@/components/today/prayerIcons";
import { ActionsheetHero, ActionsheetTitle } from "@/components/ui/actionsheet";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { CLOCK_FIGURE_SIZE } from "@/constants/ClockFigure";
import type { PrayerId } from "@/constants/Prayer";
import { usePrayerCountdown } from "@/hooks/useCountdownTimer";
import { usePrayerCardText } from "@/hooks/usePrayerCardText";
import { useCardDay } from "@/hooks/useCardDay";
import { isLitCard, prayerCards } from "@/utils/prayerCards";

/** The prayer's name and time, and how long until or since its athan. */
export const PrayerDetailHero = ({ prayerId }: { prayerId: PrayerId }) => {
  const [flipped, setFlipped] = useState(false);
  const count = usePrayerCountdown(prayerId, flipped);
  const { now, day, following, previous } = useCardDay();
  const cardText = usePrayerCardText();

  if (!day) return null;
  const { cards } = prayerCards(day, now, following, previous);
  const card = cards.find((each) => each.id === prayerId);
  if (!card) return null;

  const { name, figure, period, spoken } = cardText(card, day);

  return (
    <ActionsheetHero>
      <VStack gap="$2" paddingTop="$2">
        {/* The end stays clear for the sheet's close button. */}
        <HStack alignItems="center" gap="$2.5" paddingEnd="$11">
          <Icon
            as={PRAYER_ICONS[prayerId]}
            size="xl"
            color={isLitCard(card) ? "$accent" : "$muted"}
          />
          <VStack flexShrink={1}>
            <ActionsheetTitle>
              <Text size="heading" bold typography="display" color="$fg">
                {name}
              </Text>
            </ActionsheetTitle>
          </VStack>
        </HStack>
        <ClockFigure
          figure={figure}
          period={period}
          size={CLOCK_FIGURE_SIZE.SHEET}
          spoken={spoken}
        />
        {count && (
          <PrayerCount
            count={count}
            countedName={name}
            size={PRAYER_COUNT_SIZE.SHEET}
            openKey={0}
            align={PRAYER_COUNT_ALIGN.START}
            onFlip={() => setFlipped((value) => !value)}
          />
        )}
      </VStack>
    </ActionsheetHero>
  );
};
