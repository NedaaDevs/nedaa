import { useTranslation } from "react-i18next";

import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { localizeDigits } from "@/utils/digits";

/** The rites done of an Umrah under way, as read: "2/7 done". */
export const useUmrahDone = (): string => {
  const { t } = useTranslation();
  // Called inside the selectors so they re-run on every store change.
  const completed = useUmrahGuideStore((state) => state.getOverallProgress().completed);
  const total = useUmrahGuideStore((state) => state.getOverallProgress().total);
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  // No spaces round the slash: with them, right-to-left text reverses the pair.
  return t("tools.umrah.done", {
    progress: localizeDigits(`${completed}/${total}`, locale, western),
  });
};
