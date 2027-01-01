import { useSyncExternalStore } from "react";

import { DownloadStatus } from "@/enums/quran";
import { EngineMushaf } from "@/enums/quranReader";
import { useEngineInstall } from "@/hooks/useEngineData";
import { EngineData, type EngineInstallState } from "@/services/quran-engine/engineData";
import { useQuranReaderStore } from "@/stores/quranReader";

export type EngineMushafChoice = {
  mushaf: EngineMushaf;
  state: EngineInstallState;
  // The size of its download; null while the source is unknown.
  sizeBytes: number | null;
  chosen: boolean;
};

const MUSHAFS = Object.values(EngineMushaf);

const stateOf = {
  [EngineMushaf.MADINAH_1441]: () => EngineData.of(EngineMushaf.MADINAH_1441).snapshot(),
  [EngineMushaf.MADINAH_1405]: () => EngineData.of(EngineMushaf.MADINAH_1405).snapshot(),
} satisfies Record<EngineMushaf, () => EngineInstallState>;

const isWhole = (mushaf: EngineMushaf) => stateOf[mushaf]().status === DownloadStatus.COMPLETE;

// A mushaf not on the phone downloads at once: the tap on its size asks for it.
const choose = (mushaf: EngineMushaf) => {
  useQuranReaderStore.getState().setMushaf(mushaf);
  if (!isWhole(mushaf)) void EngineData.start({ byReader: true });
};

// The reader goes on in the other mushaf when it deletes the one in use. It
// settles once the pages are off the phone.
const remove = (mushaf: EngineMushaf): Promise<void> => {
  const { mushaf: chosen, setMushaf } = useQuranReaderStore.getState();
  const other = MUSHAFS.find((m) => m !== mushaf && isWhole(m));
  if (mushaf === chosen && other) setMushaf(other);
  return EngineData.remove(mushaf);
};

const pause = () => EngineData.pause();

// The mushafs to choose from: those published, on the phone, or chosen.
export const useEngineMushafs = () => {
  const { sizes } = useEngineInstall();
  const chosen = useQuranReaderStore((s) => s.mushaf);
  const states = {
    [EngineMushaf.MADINAH_1441]: useSyncExternalStore(
      EngineData.subscribe,
      stateOf[EngineMushaf.MADINAH_1441]
    ),
    [EngineMushaf.MADINAH_1405]: useSyncExternalStore(
      EngineData.subscribe,
      stateOf[EngineMushaf.MADINAH_1405]
    ),
  };
  const mushafs = MUSHAFS.map((mushaf): EngineMushafChoice => ({
    mushaf,
    state: states[mushaf],
    sizeBytes: sizes[mushaf],
    chosen: mushaf === chosen,
  })).filter(
    (m) =>
      m.mushaf === EngineMushaf.MADINAH_1441 ||
      m.chosen ||
      m.sizeBytes !== null ||
      m.state.status === DownloadStatus.COMPLETE
  );
  return { mushafs, choose, pause, remove };
};
