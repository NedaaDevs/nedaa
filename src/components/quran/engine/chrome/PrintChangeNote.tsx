import { BookOpen } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { ICON_TILE_TONE } from "@/components/ui/icon-tile";
import { NOTICE_LINE, NoticeCard } from "@/components/ui/notice-card";
import { TextAction } from "@/components/ui/text-action";

/** Tells a 1405 reader that page starts moved and their marks did not. */
const PrintChangeNote = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  return (
    <NoticeCard
      icon={BookOpen}
      tone={ICON_TILE_TONE.ACCENT}
      opaque
      title={t("quran.note1405.title")}
      lines={[{ text: t("quran.note1405.body"), kind: NOTICE_LINE.BODY }]}>
      <TextAction label={t("common.ok")} onPress={onClose} />
    </NoticeCard>
  );
};

export default PrintChangeNote;
