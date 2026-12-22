import { useTranslation } from "react-i18next";

import { SwitchGroup } from "@/components/ui/switch-group";
import { useQuranReaderStore } from "@/stores/quranReader";

// Whether the status bar leaves with the reader's bars, in either view.
const StatusBarRow = () => {
  const { t } = useTranslation();
  const on = useQuranReaderStore((s) => s.hideStatusBar);
  const setOn = useQuranReaderStore((s) => s.setHideStatusBar);
  return (
    <SwitchGroup
      label={t("quran.settings.hideStatusBar")}
      summary={t("quran.settings.hideStatusBarSummary")}
      value={on}
      onValueChange={setOn}
    />
  );
};

export default StatusBarRow;
