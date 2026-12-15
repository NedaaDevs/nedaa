import { useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { Section, SettingRow } from "@/components/quran/settings/SettingsControls";
import { Switch } from "@/components/ui/switch";
import { SwitchGroup } from "@/components/ui/switch-group";
import { RECORDING_SINCE_MAJOR } from "@/constants/FirstVersion";
import { DownloadStatus } from "@/enums/quran";
import type { QuranChromeColors } from "@/hooks/useQuranChromeColors";
import { getStartMajor } from "@/services/firstVersion";
import { canRunEngine } from "@/services/quran-engine/engineSupport";
import { EngineData } from "@/services/quran-engine/engineData";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";

// On: the Classic reader; off: the new one. Both keep the reader's place.
const useClassicReader = () => {
  const classic = useQuranReaderStore((state) => !state.engineEnabled);
  const setEngineEnabled = useQuranReaderStore((state) => state.setEngineEnabled);
  return { classic, setClassic: (on: boolean) => setEngineEnabled(!on) };
};

// The new reader shows the edition's pages until its own are installed.
const useClassicPagesStandIn = () => {
  const engine = useSyncExternalStore(EngineData.subscribe, EngineData.snapshot);
  const edition = useQuranStore(
    (state) => state.versionDownloads[state.currentVersion]?.status === DownloadStatus.COMPLETE
  );
  return edition && engine.status !== DownloadStatus.COMPLETE;
};

// Classic is for those who started before 3; an unknown start counts too.
const startedEarlier = () => {
  const major = getStartMajor();
  return major === null || major < RECORDING_SINCE_MAJOR;
};

/** The new reader's way to the Classic reader; its sheet closes as it goes. */
const ClassicReaderRow = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  const { classic, setClassic } = useClassicReader();
  // Over the edition's pages the switch would read off over Classic pages.
  const standIn = useClassicPagesStandIn();
  // Read at mount, in sync: no flicker; each opening of the sheet reads anew.
  const [earlier] = useState(startedEarlier);
  if (standIn || !canRunEngine() || (!earlier && !classic)) return null;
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
