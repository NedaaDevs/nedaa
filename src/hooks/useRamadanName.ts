import { useTranslation } from "react-i18next";

import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { localizeDigits } from "@/utils/digits";

/** Writes a Ramadan by its Hijri year, "Ramadan 1447", in the reader's language and digits. */
export const useRamadanName = () => {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  return (year: number) => localizeDigits(t("qada.ramadanOf", { year }), locale, western);
};
