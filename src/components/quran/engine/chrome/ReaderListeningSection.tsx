import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { RepeatPanel } from "@/components/quran/engine/sheet/RepeatPanel";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { SwitchGroup } from "@/components/ui/switch-group";
import { VStack } from "@/components/ui/vstack";
import { ReaderSurahDownload, RecitedPlace } from "@/enums/quranReader";
import { useReaderReciterName } from "@/hooks/useReaderReciterName";
import { useReaderSurahDownload } from "@/hooks/useReaderSurahDownload";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { getEngineAyahsIn } from "@/services/quran-engine/engineAtlas";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranReaderStore } from "@/stores/quranReader";
import type { AudioSheetHost } from "@/types/audioPlayer";
import { isReaderQueue } from "@/types/quran-audio";

/** What the reader shows the player: its surah and the recited ayah's place. */
export type ReaderListening = {
  place: RecitedPlace;
  /** Goes to the recited ayah, as the reader's pill does. */
  locate: () => void;
  /** The recited surah, else the first one in view; null without pages. */
  surah: number | null;
};

type Props = {
  /** Opens the reciter chooser; without it the section has no reciter row. */
  onReciter?: () => void;
  reader?: ReaderListening;
  /** The player sheet, which opens Repeat as its own page. */
  sheet?: AudioSheetHost;
};

const DOWNLOAD_VALUE = {
  [ReaderSurahDownload.NONE]: "quran.listen.download",
  [ReaderSurahDownload.DOWNLOADING]: "quran.download.phaseDownloading",
  [ReaderSurahDownload.DONE]: "quran.onboarding.downloaded",
  [ReaderSurahDownload.FAILED]: "quran.download.retry",
  [ReaderSurahDownload.OFFLINE]: "quran.listen.saved.needsConnection",
} as const;

/** The reader's rows in the player sheet: turns, reciter, download, locate. */
export const ReaderListeningSection = ({ onReciter, reader, sheet }: Props) => {
  const { t } = useTranslation();
  const surah = useReaderSurahDownload(reader?.surah ?? null);
  const downloadValue = surah.state ? DOWNLOAD_VALUE[surah.state] : null;
  const followPages = useQuranReaderStore((s) => s.followPages);
  const setFollowPages = useQuranReaderStore((s) => s.setFollowPages);
  const reciterName = useReaderReciterName();
  const repeat = useRepeatFromPlayer(sheet);
  return (
    <VStack>
      <SwitchGroup
        label={t("quran.listen.turnPages.title")}
        summary={t("quran.listen.turnPages.off")}
        value={followPages}
        onValueChange={setFollowPages}
      />
      {onReciter ? (
        <ListRow
          variant={LIST_ROW_VARIANT.PLAIN}
          title={t("quran.reader.reciter")}
          value={reciterName ?? undefined}
          hint={t("a11y.quran.listen.changeReciterHint")}
          onPress={onReciter}
        />
      ) : null}
      {surah.state ? (
        <ListRow
          variant={LIST_ROW_VARIANT.PLAIN}
          title={t("quran.listen.surahAudio")}
          value={downloadValue ? t(downloadValue) : undefined}
          disabled={
            surah.state !== ReaderSurahDownload.NONE && surah.state !== ReaderSurahDownload.FAILED
          }
          busy={surah.state === ReaderSurahDownload.DOWNLOADING}
          onPress={surah.download}
        />
      ) : null}
      {repeat ? (
        <ListRow
          variant={LIST_ROW_VARIANT.PLAIN}
          title={t("quran.repeat.title")}
          onPress={repeat}
        />
      ) : null}
      {/* Stays while the recitation plays, so focus and scroll hold. */}
      {reader && reader.place !== RecitedPlace.NONE ? (
        <ListRow
          variant={LIST_ROW_VARIANT.PLAIN}
          title={t("quran.listen.goToRecited")}
          disabled={reader.place === RecitedPlace.SHOWN}
          onPress={reader.locate}
        />
      ) : null}
    </VStack>
  );
};

// Opens Repeat from the recited ayah, for a reciter with a file per ayah.
const useRepeatFromPlayer = (sheet: AudioSheetHost | undefined) => {
  const { t } = useTranslation();
  const kind = useQuranAudioStore((s) => s.queue?.kind);
  const surah = useQuranAudioStore((s) => s.currentSurah);
  const ayah = useQuranAudioStore((s) => s.currentAyah);
  const recitationId = useQuranAudioStore((s) => s.readerRecitationId);
  const [canRepeat, setCanRepeat] = useState(false);
  useEffect(() => {
    let live = true;
    void quranAudioPlayer
      .canRepeat()
      .catch(() => false)
      .then((can) => live && setCanRepeat(can));
    return () => {
      live = false;
    };
  }, [recitationId]);
  const ayahsIn = getEngineAyahsIn();
  if (!sheet || !canRepeat || !ayahsIn || !isReaderQueue(kind) || !surah || !ayah) return null;
  return () =>
    sheet.open({
      title: t("quran.repeat.title"),
      body: (
        <RepeatPanel
          start={{ surah, ayah }}
          ayahsIn={ayahsIn}
          onStart={async (choice) => {
            const started = await quranAudioPlayer.playRepeat(choice);
            if (started) sheet.back();
            return started;
          }}
        />
      ),
    });
};
