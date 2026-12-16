import { useTranslation } from "react-i18next";
import { parseISO } from "date-fns";

import { ClockFigure } from "@/components/today/ClockFigure";
import { PRAYER_ICONS } from "@/components/today/prayerIcons";
import { Box } from "@/components/ui/box";
import { Card } from "@/components/ui/card";
import { HStack } from "@/components/ui/hstack";
import { Icon, type IconProps } from "@/components/ui/icon";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HIDDEN_FROM_READER } from "@/constants/Accessibility";
import { CLOCK_FIGURE_SIZE } from "@/constants/ClockFigure";
import { PRAYER_CARD_STATE } from "@/constants/PrayerCard";
import { useCardDay } from "@/hooks/useCardDay";
import { usePrayerCardText } from "@/hooks/usePrayerCardText";
import { prayerCards, type PrayerCard } from "@/utils/prayerCards";

/** A card keeps this much width, so two wrap to a column at large text. */
const CARD_MIN_WIDTH = 140;

const SPOKEN = {
  [PRAYER_CARD_STATE.CURRENT]: "a11y.today.prayerCardCurrent",
  [PRAYER_CARD_STATE.NEXT]: "a11y.today.prayerCardNext",
} as const;

type Props = {
  /** The leading prayer alone, or with the one before it. */
  count: 1 | 2;
  /** A silent mark on the leading card, such as a bell or a finger. */
  mark: IconProps["as"];
};

/** A still picture of Today's prayer cards; empty until times load. */
export const SamplePrayerCards = ({ count, mark }: Props) => {
  const { t } = useTranslation();
  const { now, day, following, previous } = useCardDay();
  const cardText = usePrayerCardText();

  if (!day) return null;

  const { lead, cards } = prayerCards(day, now, following, previous);
  const leadAt = cards.findIndex((card) => card.id === lead.id);
  // Nothing precedes the day's first prayer, so it stands alone.
  const shown: PrayerCard[] =
    count === 1 || leadAt === 0 ? [lead] : cards.slice(leadAt - 1, leadAt + 1);
  // Earliest first, whichever of the two leads.
  shown.sort((a, b) => parseISO(a.time).getTime() - parseISO(b.time).getTime());

  return (
    <SkyOccluder>
      <HStack flexWrap="wrap" gap="$2.5">
        {shown.map((card) => {
          const { name, figure, period, spoken } = cardText(card, day);
          const leading = card.id === lead.id;
          const label = t(
            card.state === PRAYER_CARD_STATE.CURRENT || card.state === PRAYER_CARD_STATE.NEXT
              ? SPOKEN[card.state]
              : "a11y.today.prayerCard",
            { prayer: name, time: spoken }
          );
          return (
            <Card
              key={card.id}
              flexGrow={1}
              flexBasis={CARD_MIN_WIDTH}
              padding="$3"
              accessible
              accessibilityLabel={label}>
              <HStack alignItems="center" gap="$2.5">
                <Icon as={PRAYER_ICONS[card.id]} size="md" color={leading ? "$accent" : "$muted"} />
                <VStack flex={1}>
                  <Text size="xs" color="$mutedSky">
                    {name}
                  </Text>
                  <ClockFigure
                    figure={figure}
                    period={period}
                    size={CLOCK_FIGURE_SIZE.CARD}
                    color="$fg"
                  />
                </VStack>
                {leading ? (
                  <Box {...HIDDEN_FROM_READER}>
                    <Icon as={mark} size="md" color="$accent" />
                  </Box>
                ) : null}
              </HStack>
            </Card>
          );
        })}
      </HStack>
    </SkyOccluder>
  );
};
