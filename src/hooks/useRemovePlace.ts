import { useTranslation } from "react-i18next";

import { MessageToast } from "@/components/feedback/MessageToast";
import { removePlace } from "@/services/savedPlaces";
import type { SavedPlace } from "@/types/places";
import { resolveLocalizedName } from "@/utils/cities";

/** Removes a place at once, with an Undo in the toast. */
export const useRemovePlace = () => {
  const { t, i18n } = useTranslation();
  return ({ id, city }: SavedPlace) => {
    const undo = removePlace(id);
    const place = resolveLocalizedName(city.name, city.names, i18n.language);
    MessageToast.showInfo(t("places.removed", { place }), {
      action: { label: t("athkar.session.undo"), onPress: undo },
    });
  };
};
