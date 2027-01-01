import { useTranslation } from "react-i18next";

import MushafOnPhoneRow from "@/components/quran/engine/settings/MushafOnPhoneRow";
import LibraryRow from "@/components/quran/settings/LibraryRow";
import { ENGINE_MUSHAF_COPY } from "@/constants/EngineMushafs";
import { DownloadStatus, MushafVersion } from "@/enums/quran";
import { useEngineData } from "@/hooks/useEngineData";
import { useEngineMushafs } from "@/hooks/useEngineMushafs";
import { useQuranStore } from "@/stores/quran";

const EngineDataRow = () => {
  const data = useEngineData();
  return (
    <MushafOnPhoneRow
      status={data.state.status}
      progress={data.state.progress}
      sizeBytes={data.sizeBytes}
      savedBytes={data.savedBytes}
      spendsMobileData={data.spendsMobileData}
      offline={data.offline}
      resumesOnline={data.resumesOnline}
      download={data.download}
      pause={data.pause}
      remove={data.remove}
    />
  );
};

/** Each mushaf on the phone; the download to make while there is none. */
const EngineMushafRows = ({ focusHead }: { focusHead?: () => void }) => {
  const { t } = useTranslation();
  const { mushafs, choose, pause, remove } = useEngineMushafs();
  const saved = mushafs.filter((m) => m.state.status === DownloadStatus.COMPLETE);
  if (mushafs.length === 1 || saved.length === 0) return <EngineDataRow />;
  return saved.map(({ mushaf, state, sizeBytes }) => (
    <MushafOnPhoneRow
      key={mushaf}
      name={t(ENGINE_MUSHAF_COPY[mushaf].name)}
      status={state.status}
      progress={state.progress}
      sizeBytes={sizeBytes}
      savedBytes={state.bytes}
      spendsMobileData={false}
      offline={false}
      resumesOnline={false}
      download={() => choose(mushaf)}
      pause={pause}
      // The closing ask puts focus on this row, so the head takes it after.
      remove={() => void remove(mushaf).then(focusHead)}
    />
  ));
};

/** The engine reader's pages on the phone, then each edition's saved images. */
const EngineLibraryRow = ({
  onClose,
  focusHead,
}: {
  onClose: () => void;
  focusHead?: () => void;
}) => {
  const downloads = useQuranStore((state) => state.versionDownloads);
  const editions = Object.values(MushafVersion).flatMap((version) => {
    const state = downloads[version];
    return state?.status === DownloadStatus.COMPLETE ? [{ version, state }] : [];
  });

  return (
    <>
      <EngineMushafRows focusHead={focusHead} />
      {editions.map(({ version, state }) => (
        <LibraryRow
          key={version}
          version={version}
          state={state}
          onClose={onClose}
          onDeleted={focusHead}
          imagesOnly
        />
      ))}
    </>
  );
};

export default EngineLibraryRow;
