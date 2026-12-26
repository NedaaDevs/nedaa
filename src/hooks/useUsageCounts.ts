import { useTranslation } from "react-i18next";

/** What the app counts while usage stats are shared: one item per counter. */
export const useUsageCounts = () => {
  const { t } = useTranslation();
  return {
    intro: t("settings.usageCounts.intro"),
    items: [
      t("settings.usageCounts.plays"),
      t("settings.usageCounts.mushafs"),
      t("settings.usageCounts.declines"),
    ],
    without: t("settings.usageCounts.without"),
  };
};
