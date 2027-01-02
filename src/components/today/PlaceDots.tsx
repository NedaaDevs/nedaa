import { Navigation } from "lucide-react-native";
import type { AccessibilityActionEvent } from "react-native";
import { useTranslation } from "react-i18next";

import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { A11Y_ACTION, adjustActions } from "@/constants/Accessibility";
import { PLACE_DOT, PLACES_PART } from "@/constants/Places";
import { usePlace } from "@/hooks/usePlace";
import { usePlacePages } from "@/hooks/usePlacePages";

/** One mark for each place Today can swipe to, the first an arrow for the user's own. */
export const PlaceDots = () => {
  const { t } = useTranslation();
  const { ids, index, turnTo } = usePlacePages();
  const { city, name } = usePlace();
  if (ids.length < 2) return null;

  const onAction = ({ nativeEvent: { actionName } }: AccessibilityActionEvent) => {
    if (actionName === A11Y_ACTION.INCREMENT) turnTo(index + 1);
    if (actionName === A11Y_ACTION.DECREMENT) turnTo(index - 1);
  };

  return (
    <HStack
      testID={PLACES_PART.DOTS}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t("a11y.places.pager")}
      accessibilityValue={{
        text: t("a11y.places.position", {
          place: city ?? name ?? t("settings.location.title"),
          index: index + 1,
          total: ids.length,
        }),
      }}
      accessibilityActions={adjustActions()}
      onAccessibilityAction={onAction}
      alignItems="center"
      gap="$1.5"
      minHeight="$target"
      flexShrink={0}>
      {ids.map((id, at) => {
        const color = at === index ? "$fg" : "$mutedSky";
        const opacity = at === index ? 1 : PLACE_DOT.restOpacity;
        return (
          <Box key={id ?? PLACES_PART.OWN_CARD} opacity={opacity}>
            {id === null ? (
              <Icon as={Navigation} size={PLACE_DOT.arrow} color={color} fill={color} />
            ) : (
              <Box
                width={PLACE_DOT.size}
                height={PLACE_DOT.size}
                borderRadius="$pill"
                backgroundColor={color}
              />
            )}
          </Box>
        );
      })}
    </HStack>
  );
};
