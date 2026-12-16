import { RECORDING_SINCE_MAJOR } from "@/constants/FirstVersion";
import { DownloadStatus } from "@/enums/quran";
import { getStartMajor } from "@/services/firstVersion";
import type { useQuranStore } from "@/stores/quran";

type QuranState = ReturnType<typeof useQuranStore.getState>;

/** Classic is for those who started before 3; an unknown start counts too. */
export const startedEarlier = (): boolean => {
  const major = getStartMajor();
  return major === null || major < RECORDING_SINCE_MAJOR;
};

/** Whether the edition the Classic reader opens is whole on the phone. */
export const hasCurrentEdition = ({
  currentVersion,
  versionDownloads,
}: Pick<QuranState, "currentVersion" | "versionDownloads">): boolean =>
  versionDownloads[currentVersion]?.status === DownloadStatus.COMPLETE;
