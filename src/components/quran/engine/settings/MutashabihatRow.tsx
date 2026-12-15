import { useTranslation } from "react-i18next";

import { SwitchGroup } from "@/components/ui/switch-group";
import { useQuranStore } from "@/stores/quran";

// A dot over each ayah that has similar verses elsewhere; off by default.
const MutashabihatRow = () => {
  const { t } = useTranslation();
  const on = useQuranStore((s) => s.showMutashabihatMarkers);
  const setOn = useQuranStore((s) => s.setShowMutashabihatMarkers);
  return (
    <SwitchGroup
      label={t("quran.settings.showMutashabihatMarkers")}
      value={on}
      onValueChange={setOn}
    />
  );
};

export default MutashabihatRow;
