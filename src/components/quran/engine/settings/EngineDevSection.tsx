import { useTranslation } from "react-i18next";

import MushafOnPhoneRow from "@/components/quran/engine/settings/MushafOnPhoneRow";
import { Section, SettingRow } from "@/components/quran/settings/SettingsControls";
import { Switch } from "@/components/ui/switch";
import type { QuranChromeColors } from "@/hooks/useQuranChromeColors";
import { useEngineData } from "@/hooks/useEngineData";
import { useQuranReaderStore } from "@/stores/quranReader";

const EngineDataRow = () => {
  const data = useEngineData();
  return (
    <MushafOnPhoneRow
      status={data.state.status}
      progress={data.state.progress}
      sizeBytes={data.sizeBytes}
      spendsMobileData={data.spendsMobileData}
      offline={data.offline}
      resumesOnline={data.resumesOnline}
      download={data.download}
      pause={data.pause}
      remove={data.remove}
    />
  );
};

// Developer builds: the engine reader's switch and its page data.
const EngineDevSection = ({ chrome }: { chrome: QuranChromeColors }) => {
  const { t } = useTranslation();
  const enabled = useQuranReaderStore((state) => state.engineEnabled);
  const setEnabled = useQuranReaderStore((state) => state.setEngineEnabled);

  return (
    <Section title={t("quran.engine.devSwitch")} chrome={chrome}>
      <SettingRow label={t("quran.engine.devSwitch")} chrome={chrome}>
        <Switch
          value={enabled}
          onValueChange={setEnabled}
          accessibilityLabel={t("quran.engine.devSwitch")}
        />
      </SettingRow>
      {enabled ? <EngineDataRow /> : null}
    </Section>
  );
};

export default EngineDevSection;
