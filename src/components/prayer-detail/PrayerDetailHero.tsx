import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDownUp } from "lucide-react-native";

import { CLOCK_FIGURE_SIZE, ClockFigure } from "@/components/today/ClockFigure";
import { PRAYER_COUNT_ALIGN, PRAYER_COUNT_SIZE, PrayerCount } from "@/components/today/PrayerCount";
import { PRAYER_ICONS } from "@/components/today/prayerIcons";
import { ActionsheetHero, ActionsheetTitle } from "@/components/ui/actionsheet";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { COUNT_AXIS } from "@/constants/Countdown";
import type { PrayerId } from "@/constants/Prayer";
import { usePrayerCountdown } from "@/hooks/useCountdownTimer";
import { usePrayerCardText } from "@/hooks/usePrayerCardText";
import { useShownDay } from "@/hooks/useShownDay";
import { isLitCard, prayerCards } from "@/utils/prayerCards";
import { useAppStore } from "@/stores/app";
import { spokenCountKey } from "@/utils/focusCount";
import { spokenDuration } from "@/utils/spokenDuration";

/** The prayer's name and time, and how long until or since its athan. */
export const PrayerDetailHero = ({ prayerId }: { prayerId: PrayerId }) => {
  const { t } = useTranslation();
  const [flipped, setFlipped] = useState(false);
  const count = usePrayerCountdown(prayerId, flipped);
  const { now, day, following } = useShownDay();
  const cardText = usePrayerCardText();
  const hijriOffset = useAppStore((state) => state.hijriDaysOffset);

  if (!day) return null;
  const { cards } = prayerCards(day, now, following);
  const card = cards.find((each) => each.id === prayerId);
  if (!card) return null;

  const { name, figure, period, spoken } = cardText(card, day);
  const until = count?.axis === COUNT_AXIS.UNTIL;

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
          <Pressable
            accessibilityRole="togglebutton"
            accessibilityLabel={t(spokenCountKey(count, hijriOffset), {
              prayer: name,
              duration: spokenDuration(count, t),
            })}
            accessibilityHint={t(until ? "a11y.today.showElapsed" : "a11y.today.showRemaining")}
            accessibilityState={{ checked: !until }}
            onPress={() => setFlipped((value) => !value)}
            flexDirection="row"
            alignItems="center"
            gap="$3"
            minHeight="$target">
            <VStack flex={1}>
              <PrayerCount
                count={count}
                countedName={name}
                size={PRAYER_COUNT_SIZE.SHEET}
                openKey={0}
                align={PRAYER_COUNT_ALIGN.START}
              />
            </VStack>
            <Icon as={ArrowDownUp} size="md" color="$muted" />
          </Pressable>
        )}
      </VStack>
    </ActionsheetHero>
  );
};
