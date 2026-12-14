import { useTranslation } from "react-i18next";

import { SwitchGroup } from "@/components/ui/switch-group";
import { useTajweedColours } from "@/hooks/useTajweedColours";

// Tajweed colours on the page, or the page in one ink.
const TajweedRow = () => {
  const { t } = useTranslation();
  const { on, setOn } = useTajweedColours();
  return <SwitchGroup label={t("quran.guide.category.tajweed")} value={on} onValueChange={setOn} />;
};

export default TajweedRow;
