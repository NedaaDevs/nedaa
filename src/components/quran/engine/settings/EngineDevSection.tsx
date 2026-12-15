import { useTranslation } from "react-i18next";

import EnginePageSizeControl from "@/components/quran/engine/EnginePageSizeControl";
import MushafOnPhoneRow from "@/components/quran/engine/settings/MushafOnPhoneRow";
import { Section, SettingRow } from "@/components/quran/settings/SettingsControls";
import { Switch } from "@/components/ui/switch";
import type { QuranChromeColors } from "@/hooks/useQuranChromeColors";
import { useEngineData } from "@/hooks/useEngineData";
import { enginePageSizeOf, useEnginePageSizeOffered } from "@/hooks/useEnginePageSize";
import { useEngineDevAids } from "@/stores/engineDevAids";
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

// A line at each ayah mark's centre, to check the page's overlays line up.
const MarkLinesRow = ({ chrome }: { chrome: QuranChromeColors }) => {
  const { t } = useTranslation();
  const on = useEngineDevAids((state) => state.markLines);
  const setOn = useEngineDevAids((state) => state.setMarkLines);
  return (
    <SettingRow label={t("quran.engine.devMarkLines")} chrome={chrome}>
      <Switch
        value={on}
        onValueChange={setOn}
        accessibilityLabel={t("quran.engine.devMarkLines")}
      />
    </SettingRow>
  );
};

// Whole page or larger page, on a screen where the two differ.
const PageSizeRow = ({ chrome }: { chrome: QuranChromeColors }) => {
  const { t } = useTranslation();
  const stored = useQuranReaderStore((state) => state.pageSize);
  const setPageSize = useQuranReaderStore((state) => state.setPageSize);
  const offered = useEnginePageSizeOffered();
  if (!offered) return null;
  return (
    <SettingRow label={t("quran.engine.pageSize.label")} chrome={chrome} stacked>
      <EnginePageSizeControl value={enginePageSizeOf(stored)} onChange={setPageSize} />
    </SettingRow>
  );
};

// Developer builds: the engine reader's switch, its page size and page data.
const EngineDevSection = ({
  chrome,
  onSwitchedOff,
}: {
  chrome: QuranChromeColors;
  /** Called once the switch turns the engine reader off. */
  onSwitchedOff?: () => void;
}) => {
  const { t } = useTranslation();
  const enabled = useQuranReaderStore((state) => state.engineEnabled);
  const setEnabled = useQuranReaderStore((state) => state.setEngineEnabled);

  return (
    <Section title={t("quran.engine.devSwitch")} chrome={chrome}>
      <SettingRow label={t("quran.engine.devSwitch")} chrome={chrome}>
        <Switch
          value={enabled}
          onValueChange={(on) => {
            setEnabled(on);
            if (!on) onSwitchedOff?.();
          }}
          accessibilityLabel={t("quran.engine.devSwitch")}
        />
      </SettingRow>
      {enabled ? <PageSizeRow chrome={chrome} /> : null}
      {enabled ? <EngineDataRow /> : null}
      {enabled ? <MarkLinesRow chrome={chrome} /> : null}
    </Section>
  );
};

export default EngineDevSection;
