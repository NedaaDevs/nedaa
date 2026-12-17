import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Section, SettingRow } from "@/components/quran/settings/SettingsControls";
import { Switch } from "@/components/ui/switch";
import { SwitchGroup } from "@/components/ui/switch-group";
import type { QuranChromeColors } from "@/hooks/useQuranChromeColors";
import { canRunEngine } from "@/services/quran-engine/engineSupport";
import { useQuranReaderStore } from "@/stores/quranReader";
import { startedEarlier } from "@/utils/classicReader";

// On: the Classic reader; off: the new one. Both keep the reader's place.
const useClassicReader = () => {
  const classic = useQuranReaderStore((state) => !state.engineEnabled);
  const setEngineEnabled = useQuranReaderStore((state) => state.setEngineEnabled);
  return { classic, setClassic: (on: boolean) => setEngineEnabled(!on) };
};

/** The new reader's way to the Classic reader; its sheet closes as it goes. */
const ClassicReaderRow = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  const { classic, setClassic } = useClassicReader();
  // Read once per mount; each opening of the sheet reads anew.
  const [earlier] = useState(startedEarlier);
  // Onboarding promises this switch at any time, also over the edition's pages.
  if (!canRunEngine() || (!earlier && !classic)) return null;
  return (
    <SwitchGroup
      label={t("quran.settings.classicReader")}
      summary={t("quran.settings.classicReaderSummary")}
      value={classic}
      onValueChange={(on) => {
        setClassic(on);
        if (on) onClose();
      }}
    />
  );
};

/** The same choice in the Classic reader's settings: its way back. */
export const ClassicReaderSection = ({
  chrome,
  onClose,
}: {
  chrome: QuranChromeColors;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const { classic, setClassic } = useClassicReader();
  if (!canRunEngine()) return null;
  return (
    <Section title={t("quran.reader.view.title")} chrome={chrome}>
      <SettingRow label={t("quran.settings.classicReader")} chrome={chrome}>
        <Switch
          value={classic}
          onValueChange={(on) => {
            setClassic(on);
            if (!on) onClose();
          }}
          accessibilityLabel={t("quran.settings.classicReader")}
          accessibilityHint={t("quran.settings.classicReaderSummary")}
        />
      </SettingRow>
    </Section>
  );
};

export default ClassicReaderRow;
