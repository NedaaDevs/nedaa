import { useTranslation } from "react-i18next";

import { UMRAH_AUDIENCE, UMRAH_STAGE } from "@/enums/umrah";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import type { Stage } from "@/types/umrah";

/** A finished rite's title; after Ihram it names the state the person is in. */
export const useRiteDoneTitle = () => {
  const { t } = useTranslation();
  const audience = useUmrahGuideStore((state) => state.selectedGender);
  return (stage: Stage) => {
    if (stage.id !== UMRAH_STAGE.IHRAM) {
      return t("umrah.riteDone.title", { rite: t(stage.titleKey) });
    }
    return audience === UMRAH_AUDIENCE.WOMAN
      ? t("umrah.riteDone.ihramTitleWoman")
      : t("umrah.riteDone.ihramTitle");
  };
};
