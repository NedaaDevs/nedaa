import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { MessageToast } from "@/components/feedback/MessageToast";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { MAX_SAVED_PLACES } from "@/constants/Places";
import { savePlace } from "@/services/savedPlaces";
import type { ManualLocation } from "@/types/location";

/** Saves the picked city beside the user's own and returns to Places. */
export const useSavePlace = () => {
  const { t } = useTranslation();
  const router = useRouter();
  return (city: ManualLocation) => {
    if (!savePlace(city)) MessageToast.showInfo(t("places.full", { max: MAX_SAVED_PLACES }));
    router.dismissTo(BACK_DESTINATION.PLACES.href);
  };
};
