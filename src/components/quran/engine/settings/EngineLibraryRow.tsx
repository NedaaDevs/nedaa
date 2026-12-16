import MushafOnPhoneRow from "@/components/quran/engine/settings/MushafOnPhoneRow";
import LibraryRow from "@/components/quran/settings/LibraryRow";
import { DownloadStatus, MushafVersion } from "@/enums/quran";
import { useEngineData } from "@/hooks/useEngineData";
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
      <EngineDataRow />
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
