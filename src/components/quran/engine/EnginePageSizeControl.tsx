import { useTranslation } from "react-i18next";

import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { EnginePageSize } from "@/enums/quranReader";

// The page sizes in the order a reader sees them, and each one's locale key.
const SIZES = [EnginePageSize.WHOLE, EnginePageSize.LARGER] as const;
const LABEL = {
  [EnginePageSize.WHOLE]: "quran.engine.pageSize.whole",
  [EnginePageSize.LARGER]: "quran.engine.pageSize.larger",
} as const satisfies Record<EnginePageSize, string>;

type EnginePageSizeControlProps = {
  value: EnginePageSize;
  onChange: (size: EnginePageSize) => void;
};

// Whole page or larger page: the one control that shows and sets the size.
const EnginePageSizeControl = ({ value, onChange }: EnginePageSizeControlProps) => {
  const { t } = useTranslation();
  return (
    <SegmentedChoice
      options={SIZES}
      value={value}
      onChange={onChange}
      accessibilityLabel={t("quran.engine.pageSize.label")}
      label={(size) => t(LABEL[size])}
    />
  );
};

export default EnginePageSizeControl;
