import { useTranslation } from "react-i18next";

import { SwitchGroup } from "@/components/ui/switch-group";
import { useTajweedColours } from "@/hooks/useTajweedColours";

// Tajweed colours on the page, or the page in one ink. Pages without a
// tajweed set have nothing to colour, so the row is left out.
const TajweedRow = () => {
  const { t } = useTranslation();
  const { on, available, setOn } = useTajweedColours();
  if (!available) return null;
  return <SwitchGroup label={t("quran.guide.category.tajweed")} value={on} onValueChange={setOn} />;
};

export default TajweedRow;
