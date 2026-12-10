import { useCallback, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { router, useFocusEffect } from "expo-router";

import { CityChangeOffer } from "@/components/location/CityChangeOffer";
import { StandInNotice, useStandInNotice } from "@/components/location/StandInNotice";
import { NotificationAccessCallout } from "@/components/NotificationAccessCallout";
import { SkyOccluder } from "@/components/ui/sky-background";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { CITY_OFFER_STAGE } from "@/constants/CityOffer";
import { TODAY_SCREEN_PART } from "@/constants/Today";
import { useNotificationAccess } from "@/hooks/useNotificationAccess";
import { useLocationStore } from "@/stores/location";

/** The notes Today's one slot can hold. */
export const TODAY_NOTE = {
  STAND_IN: "stand-in",
  NOTIFICATIONS: "notifications",
  CITY_OFFER: "city-offer",
} as const;

export type TodayNoteKind = (typeof TODAY_NOTE)[keyof typeof TODAY_NOTE];

/** The first note that applies: stand-in times, notifications not allowed, the city offer. */
export const useTodayNote = (): TodayNoteKind | null => {
  const standIn = useStandInNotice();
  const { blocked } = useNotificationAccess();
  const offered = useLocationStore((state) => state.cityOffer !== null);
  if (standIn) return TODAY_NOTE.STAND_IN;
  if (blocked) return TODAY_NOTE.NOTIFICATIONS;
  return offered ? TODAY_NOTE.CITY_OFFER : null;
};

/** Today's one note, or no slot at all when none applies. */
export const TodayNote = () => {
  const { t } = useTranslation();
  const kind = useTodayNote();
  const access = useNotificationAccess();

  // A settled offer stays until Today shows again; an unanswered offer stays.
  useFocusEffect(
    useCallback(() => {
      const { cityOffer, dismissCityOffer } = useLocationStore.getState();
      if (cityOffer && cityOffer.stage.kind !== CITY_OFFER_STAGE.OFFER) dismissCityOffer();
    }, [])
  );

  const note = ((): ReactNode => {
    if (kind === TODAY_NOTE.STAND_IN) {
      return (
        <StandInNotice
          action={{
            label: t("today.defaultLocation.action"),
            hint: t("a11y.today.locationHint"),
            onPress: () => router.push(BACK_DESTINATION.SETTINGS_LOCATION.href),
          }}
        />
      );
    }
    if (kind === TODAY_NOTE.NOTIFICATIONS) {
      return (
        <NotificationAccessCallout
          access={access}
          notAsked={t("today.notice.notifications.notAsked")}
          denied={t("today.notice.notifications.denied")}
        />
      );
    }
    return kind === TODAY_NOTE.CITY_OFFER ? <CityChangeOffer /> : null;
  })();

  if (!note) return null;
  return <SkyOccluder testID={TODAY_SCREEN_PART.NOTE}>{note}</SkyOccluder>;
};
