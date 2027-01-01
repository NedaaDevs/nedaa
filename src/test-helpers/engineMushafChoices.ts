import { DownloadStatus } from "@/enums/quran";
import { EngineMushaf } from "@/enums/quranReader";
import type { EngineMushafChoice } from "@/hooks/useEngineMushafs";
import { EngineUpdate } from "@/services/quran-engine/engineDataPlan";

const MB = 1024 * 1024;

type Setup = {
  status?: DownloadStatus;
  progress?: number;
  held?: boolean;
  chosen?: boolean;
  sizeBytes?: number | null;
  bytes?: number | null;
};

/** One mushaf as `useEngineMushafs` gives it: on the phone unless told otherwise. */
export const mushafChoice = (
  mushaf: EngineMushaf,
  {
    status = DownloadStatus.COMPLETE,
    progress = 0,
    held = false,
    chosen = false,
    sizeBytes = 83 * MB,
    bytes = null,
  }: Setup = {}
): EngineMushafChoice => ({
  mushaf,
  chosen,
  sizeBytes,
  state: {
    mushaf,
    status,
    progress,
    held,
    dataVersion: null,
    bytes,
    byReader: false,
    update: EngineUpdate.NONE,
  },
});
