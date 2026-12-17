import { useTranslation } from "react-i18next";

import { SwitchGroup } from "@/components/ui/switch-group";
import { ReadingMode } from "@/enums/quranReader";
import { useEngineTwoPagesOffered } from "@/hooks/useEngineReaderLayout";
import { useReaderPage } from "@/hooks/useReaderPage";
import { useQuranReaderStore } from "@/stores/quranReader";

// Two facing pages or one; offered in Pages where two fit at full size.
const TwoPagesRow = () => {
  const { t } = useTranslation();
  const offered = useEngineTwoPagesOffered();
  const { readingMode } = useReaderPage();
  const on = useQuranReaderStore((s) => s.twoPages);
  const setOn = useQuranReaderStore((s) => s.setTwoPages);
  if (!offered || readingMode !== ReadingMode.PAGES) return null;
  return (
    <SwitchGroup
      label={t("quran.settings.twoPageSpread")}
      summary={t("quran.settings.twoPagesSummary")}
      value={on}
      onValueChange={setOn}
    />
  );
};

export default TwoPagesRow;
