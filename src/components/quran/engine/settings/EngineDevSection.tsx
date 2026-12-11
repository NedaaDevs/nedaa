import { useTranslation } from "react-i18next";

import {
  ENGINE_PAGE_SIZE_LABEL,
  ENGINE_PAGE_SIZES,
} from "@/components/quran/engine/pageSizeLabels";
import MushafOnPhoneRow from "@/components/quran/engine/settings/MushafOnPhoneRow";
import { Section, Segmented, SettingRow } from "@/components/quran/settings/SettingsControls";
import { Switch } from "@/components/ui/switch";
import type { QuranChromeColors } from "@/hooks/useQuranChromeColors";
import { useEngineData } from "@/hooks/useEngineData";
import { useEnginePageSizeOffered } from "@/hooks/useEnginePageSize";
import { useQuranReaderStore } from "@/stores/quranReader";
import { DEFAULT_ENGINE_PAGE_SIZE } from "@/utils/enginePageBox";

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

// Whole page or larger page, on a screen where the two differ.
const PageSizeRow = ({ chrome }: { chrome: QuranChromeColors }) => {
  const { t } = useTranslation();
  const stored = useQuranReaderStore((state) => state.pageSize);
  const setPageSize = useQuranReaderStore((state) => state.setPageSize);
  const offered = useEnginePageSizeOffered();
  if (!offered) return null;
  const label = t("quran.engine.pageSize.label");

  return (
    <SettingRow label={label} chrome={chrome} stacked>
      <Segmented
        options={ENGINE_PAGE_SIZES.map((value) => ({
          value,
          label: t(ENGINE_PAGE_SIZE_LABEL[value]),
        }))}
        selected={stored ?? DEFAULT_ENGINE_PAGE_SIZE}
        onSelect={setPageSize}
        chrome={chrome}
        label={label}
      />
    </SettingRow>
  );
};

// Developer builds: the engine reader's switch, its page size and page data.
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
      {enabled ? <PageSizeRow chrome={chrome} /> : null}
      {enabled ? <EngineDataRow /> : null}
    </Section>
  );
};

export default EngineDevSection;
