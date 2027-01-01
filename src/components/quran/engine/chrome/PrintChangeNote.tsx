import { BookOpen } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { ICON_TILE_TONE } from "@/components/ui/icon-tile";
import { NOTICE_LINE, NoticeCard, type NoticeLine } from "@/components/ui/notice-card";
import { TEXT_ACTION_GAP, TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import { DownloadStatus } from "@/enums/quran";
import { EngineMushaf } from "@/enums/quranReader";
import { useEngineMushafs } from "@/hooks/useEngineMushafs";
import { useSpendsMobileData } from "@/hooks/useSpendsMobileData";
import { wholeMegabytesLabel } from "@/utils/number";

/** Tells a 1405 reader that page starts moved, and offers the 1405 pages. */
const PrintChangeNote = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  const { mushafs, choose } = useEngineMushafs();
  const spendsMobileData = useSpendsMobileData();
  const print1405 = mushafs.find(
    (m) => m.mushaf === EngineMushaf.MADINAH_1405 && m.state.status !== DownloadStatus.COMPLETE
  );
  const size = print1405?.sizeBytes ? wholeMegabytesLabel(print1405.sizeBytes, t) : null;
  // Mobile data is spent only once its cost shows.
  const offers1405 = size !== null || !spendsMobileData;
  const lines: NoticeLine[] = [{ text: t("quran.note1405.body"), kind: NOTICE_LINE.BODY }];
  if (size && spendsMobileData) {
    lines.push({ text: t("quran.download.cellularWarning", { size }), kind: NOTICE_LINE.FACT });
  }
  return (
    <NoticeCard
      icon={BookOpen}
      tone={ICON_TILE_TONE.ACCENT}
      opaque
      title={t("quran.note1405.title")}
      lines={lines}>
      <VStack gap={TEXT_ACTION_GAP}>
        {print1405 && offers1405 ? (
          <TextAction
            label={size ? t("quran.mushaf.get1405", { size }) : t("quran.mushaf.get1405NoSize")}
            onPress={() => {
              choose(print1405.mushaf);
              onClose();
            }}
          />
        ) : null}
        <TextAction label={t("common.ok")} onPress={onClose} />
      </VStack>
    </NoticeCard>
  );
};

export default PrintChangeNote;
