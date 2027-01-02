import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { TOOL_ID, type ToolId } from "@/constants/Tools";
import { useTodayClock } from "@/hooks/useTodayClock";
import { useTodayDates } from "@/hooks/useTodayDates";
import { useUmrahDone } from "@/hooks/useUmrahDone";
import { useCompassStore } from "@/stores/compass";
import { useLocationStore } from "@/stores/location";
import { useQadaStore } from "@/stores/qada";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { qiblaBearingText } from "@/utils/qiblaDegrees";
import { knownQiblaBearing } from "@/utils/qiblaPlace";

export type ToolLine = {
  status: string;
  /** The line as spoken, where its signs would not read aloud. */
  spokenStatus?: string;
};

/** The Qibla from here, or null before a place is known. */
const useQiblaLine = (): ToolLine | null => {
  const { t } = useTranslation();
  const saved = useCompassStore((state) => state.lastVerifiedFix);
  const details = useLocationStore((state) => state.locationDetails);
  const now = useTodayClock().getTime();

  const known = details.fix !== null || details.address !== null;
  const bearing = knownQiblaBearing({ saved, place: known ? details.coords : null, now });
  if (bearing === null) return null;
  const { degrees, text } = qiblaBearingText(bearing, t);
  return { status: text, spokenStatus: t("a11y.compass.degrees", { count: degrees }) };
};

/** The days left to make up; null before they load, and while the count is hidden. */
const useQadaLine = (): ToolLine | null => {
  const { t } = useTranslation();
  const loaded = useQadaStore((state) => state.loaded);
  const failed = useQadaStore((state) => state.hasError);
  const hidden = useQadaStore((state) => state.privacyMode);
  const added = useQadaStore((state) => state.totalOriginal);
  const left = useQadaStore((state) => state.totalMissed);

  useEffect(() => {
    const store = useQadaStore.getState();
    if (!store.loaded) void store.loadData();
  }, []);

  if (!loaded || failed || hidden) return null;
  if (added === 0) return { status: t("tools.qada.empty") };
  if (left === 0) return { status: t("tools.qada.done") };
  return { status: t("tools.qada.left", { count: left }) };
};

/** What each tool says before it opens; null where it has nothing sure to say. */
export const useToolLines = (): Record<ToolId, ToolLine | null> => {
  const { t } = useTranslation();
  const { hijriDay } = useTodayDates();
  const qibla = useQiblaLine();
  const qada = useQadaLine();
  const umrahDone = useUmrahDone();
  const umrahStarted = useUmrahGuideStore((state) => state.activeProgress !== null);

  return {
    [TOOL_ID.COMPASS]: qibla,
    [TOOL_ID.HIJRI_CALENDAR]: { status: hijriDay },
    [TOOL_ID.QADA]: qada,
    [TOOL_ID.UMRAH_GUIDE]: { status: umrahStarted ? umrahDone : t("tools.umrah.notStarted") },
  };
};
