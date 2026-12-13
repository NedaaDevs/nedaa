import { useTranslation } from "react-i18next";

import { VIEW_KEYS, VIEW_ORDER } from "@/components/quran/engine/ViewChooser";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { useQuranReaderStore } from "@/stores/quranReader";
import { useReaderView } from "@/hooks/useReaderView";

/** Simple or Full: the switch between the reader's two views. */
const ReaderViewRow = () => {
  const { t } = useTranslation();
  const { view } = useReaderView();
  const setView = useQuranReaderStore((s) => s.setView);
  return (
    <SegmentedChoice
      options={VIEW_ORDER}
      value={view}
      onChange={setView}
      accessibilityLabel={t("quran.reader.view.title")}
      label={(option) => t(VIEW_KEYS[option].name)}
    />
  );
};

export default ReaderViewRow;
