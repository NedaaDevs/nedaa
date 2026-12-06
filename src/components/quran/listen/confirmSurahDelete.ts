import { Alert } from "react-native";
import type { TFunction } from "i18next";

import { localizedSurahName } from "@/utils/surahName";

/** Asks before one surah leaves the device, on the landing and in Downloads. */
export const confirmSurahDelete = (t: TFunction, surah: number, onConfirm: () => void) => {
  const name = localizedSurahName(surah);
  Alert.alert(t("quran.listen.deleteSurah.title", { name }), t("quran.listen.deleteSurah.body"), [
    { text: t("common.cancel"), style: "cancel" },
    { text: t("common.delete"), style: "destructive", onPress: onConfirm },
  ]);
};
