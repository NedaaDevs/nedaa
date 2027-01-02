import { useTranslation } from "react-i18next";

import { PlaceArc } from "@/components/places/PlaceArc";
import { PlaceScope } from "@/components/places/PlaceScope";
import { PlaceSky } from "@/components/places/PlaceSky";
import { PrayerTimeCell } from "@/components/today/PrayerTimeCell";
import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Pressable } from "@/components/ui/pressable";
import { usePressScale } from "@/components/ui/pressable/pressScale";
import { Skeleton } from "@/components/ui/skeleton";
import { SwipeToRemove } from "@/components/ui/swipe-to-remove";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import { HIDDEN_FROM_READER } from "@/constants/Accessibility";
import { PLACES_PART, placeCardId } from "@/constants/Places";
import { useShownPlace } from "@/contexts/ShownPlaceContext";
import { LocationMode } from "@/enums/location";
import { useCardDay } from "@/hooks/useCardDay";
import { useClockTime } from "@/hooks/useClockTime";
import { useNextPrayerLine } from "@/hooks/useNextPrayerLine";
import { usePlace } from "@/hooks/usePlace";
import { usePrayerCardText } from "@/hooks/usePrayerCardText";
import { useTodayClock } from "@/hooks/useTodayClock";
import { useYourTime } from "@/hooks/useYourTime";
import { refreshSavedPlaces } from "@/services/savedPlaces";
import { useLocationStore } from "@/stores/location";
import { useSavedPlacesStore } from "@/stores/savedPlaces";
import type { SavedPlace } from "@/types/places";
import { isLitCard, prayerCards } from "@/utils/prayerCards";

/** The five prayers in a row, the next one lit. */
const PrayerRow = () => {
  const { now, day, previous, following } = useCardDay();
  const cardText = usePrayerCardText();
  if (!day) return null;
  return (
    <HStack {...HIDDEN_FROM_READER} gap="$0.5">
      {prayerCards(day, now, following, previous).cards.map((card) => {
        const { name, figure, period } = cardText(card, day);
        const lit = isLitCard(card);
        return (
          <HStack
            key={card.id}
            flex={1}
            paddingVertical="$1"
            borderRadius="$control"
            borderWidth={1}
            borderColor={lit ? "$accentRing" : "transparent"}
            backgroundColor={lit ? "$accentSoft" : undefined}>
            <PrayerTimeCell name={name} figure={figure} period={period} lit={lit} centered />
          </HStack>
        );
      })}
    </HStack>
  );
};

/** What the card says under its name; each line is also what a reader hears. */
const useCardLines = () => {
  const { t } = useTranslation();
  const place = useShownPlace();
  const now = useTodayClock();
  const { day } = useCardDay();
  const { city, name } = usePlace();
  const clock = useClockTime();
  const next = useNextPrayerLine();
  const yourTime = useYourTime("places.atYourTime");
  const atDevice = useLocationStore((state) => state.locationMode === LocationMode.DEVICE);

  const title = city ?? name ?? t("settings.location.title");
  const local = place ? clock(now, place.city.timezone) : day ? clock(now, day.timezone) : null;
  const yours = place
    ? next && yourTime?.(next.time)
    : { shown: t(atDevice ? "places.here" : "places.ownCity"), spoken: null };
  const spoken = [title, local?.spoken, next?.line, yours?.spoken ?? yours?.shown]
    .filter((part) => part != null)
    .join(". ");
  return { title, local: local?.shown, next: next?.line, yours: yours?.shown, spoken };
};

type FaceProps = {
  lines: ReturnType<typeof useCardLines>;
  /** Its times did not load and none are stored. */
  failed: boolean;
};

const CardFace = ({ lines, failed }: FaceProps) => {
  const { t } = useTranslation();
  const bone = useThemeColor("$track");
  return (
    <VStack paddingVertical="$2.5" paddingHorizontal="$2" gap="$1.5">
      <HStack justifyContent="space-between" gap="$2" paddingHorizontal="$2">
        <VStack flex={1}>
          <HStack alignItems="baseline" columnGap="$2" flexWrap="wrap">
            <Text size="xl" fontWeight="600" typography="title" color="$fg" flexShrink={1}>
              {lines.title}
            </Text>
            {lines.local ? (
              <Text size="md" fontWeight="600" numeric color="$mutedSky">
                {lines.local}
              </Text>
            ) : null}
          </HStack>
          {failed ? (
            <Text size="helper" typography="helper" color="$mutedSky">
              {t("places.failed")}
            </Text>
          ) : lines.next ? (
            <Text size="helper" typography="helper" fontWeight="600" color="$accentText">
              {lines.next}
            </Text>
          ) : (
            <Box testID={PLACES_PART.LOADING} width="60%" height="$2" marginVertical="$1.5">
              <Skeleton variant="circular" startColor={bone} />
            </Box>
          )}
          {lines.yours ? (
            <Text size="helper" typography="helper" fontWeight="500" color="$mutedSky">
              {lines.yours}
            </Text>
          ) : null}
        </VStack>
        <PlaceArc />
      </HStack>
      <PrayerRow />
    </VStack>
  );
};

type BodyProps = { onPress: () => void; onRemove?: () => void };

const CardBody = ({ onPress, onRemove }: BodyProps) => {
  const { t } = useTranslation();
  const place = useShownPlace();
  const lines = useCardLines();
  const press = usePressScale();
  const failed = useSavedPlacesStore((state) => Boolean(place && state.times[place.id]?.failed));
  const label = failed ? `${lines.title}. ${t("places.failed")}` : lines.spoken;
  // A card with no times has nothing to open, so a tap asks for them again.
  const act = failed ? () => void refreshSavedPlaces() : onPress;

  // A removable card's row speaks for it, with the remove action.
  const reader = onRemove
    ? HIDDEN_FROM_READER
    : ({
        accessibilityRole: "button",
        accessibilityLabel: label,
      } as const);

  const card = (
    <Pressable
      testID={place ? placeCardId(place.id) : PLACES_PART.OWN_CARD}
      {...reader}
      onPress={act}
      {...press}>
      <PlaceSky>
        <CardFace lines={lines} failed={failed} />
      </PlaceSky>
    </Pressable>
  );
  if (!onRemove) return card;
  return (
    <Box borderRadius="$card" overflow="hidden">
      <SwipeToRemove
        label={t("places.removeShort")}
        rowLabel={label}
        onPress={act}
        onRemove={onRemove}>
        {card}
      </SwipeToRemove>
    </Box>
  );
};

type Props = BodyProps & {
  /** Null for the user's own place. */
  place: SavedPlace | null;
};

/** One place under its own sky: its clock, its next prayer, and that moment by your clock. */
export const PlaceCard = ({ place, ...body }: Props) => (
  <PlaceScope place={place} matched>
    <CardBody {...body} />
  </PlaceScope>
);
