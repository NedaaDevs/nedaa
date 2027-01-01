import { useTranslation } from "react-i18next";

import { ENGINE_MUSHAF_COPY } from "@/constants/EngineMushafs";
import { DownloadStatus } from "@/enums/quran";
import type { EngineMushafChoice } from "@/hooks/useEngineMushafs";
import { useIsOffline } from "@/hooks/useIsOffline";
import { useSpendsMobileData } from "@/hooks/useSpendsMobileData";
import { resumesWhenOnline } from "@/services/quran-engine/engineDataPlan";
import { wholeMegabytes } from "@/utils/number";

const { COMPLETE, DOWNLOADING, PAUSED, ERROR } = DownloadStatus;

/** The line under each mushaf's name: its print, or how its download stands. */
export const useMushafDetail = (mushafs: readonly EngineMushafChoice[]) => {
  const { t } = useTranslation();
  const offline = useIsOffline();
  const spendsMobileData = useSpendsMobileData();
  // The one on its way, while the reader draws its pages from the other.
  const awaited = mushafs.find((m) => m.chosen && m.state.status !== COMPLETE);

  return ({ mushaf, state, sizeBytes }: EngineMushafChoice): string => {
    const { status, progress } = state;
    const print = t(ENGINE_MUSHAF_COPY[mushaf].print);
    if (status === COMPLETE) {
      return awaited
        ? t("quran.mushaf.readingUntil", { name: t(ENGINE_MUSHAF_COPY[awaited.mushaf].name) })
        : t("quran.mushaf.saved", { print });
    }
    if (offline && mushaf === awaited?.mushaf) {
      return t(resumesWhenOnline(state) ? "quran.engine.offline" : "quran.engine.needsConnection");
    }
    if (status === PAUSED) return t("quran.download.paused");
    if (status === ERROR) return t("quran.engine.failed");
    if (sizeBytes === null) return print;
    const total = wholeMegabytes(sizeBytes);
    if (status === DOWNLOADING) {
      return t("quran.download.sizeProgress", {
        downloaded: wholeMegabytes(sizeBytes * progress),
        total,
      });
    }
    const size = t("quran.download.sizeMB", { size: total });
    return spendsMobileData
      ? t("quran.download.cellularWarning", { size })
      : t("quran.mushaf.toDownload", { print, size });
  };
};
