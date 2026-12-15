import { useTranslation } from "react-i18next";

import { SwitchGroup } from "@/components/ui/switch-group";
import { useQuranReaderStore } from "@/stores/quranReader";

/**
 * The reader's rows in the player sheet: whether the page turns with the
 * recitation.
 */
export const ReaderListeningSection = () => {
  const { t } = useTranslation();
  const followPages = useQuranReaderStore((s) => s.followPages);
  const setFollowPages = useQuranReaderStore((s) => s.setFollowPages);
  return (
    <SwitchGroup
      label={t("quran.listen.turnPages.title")}
      summary={t("quran.listen.turnPages.off")}
      value={followPages}
      onValueChange={setFollowPages}
    />
  );
};
