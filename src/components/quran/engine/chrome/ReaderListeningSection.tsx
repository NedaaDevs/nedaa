import { useTranslation } from "react-i18next";

import { RepeatPanel } from "@/components/quran/engine/sheet/RepeatPanel";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { useWordTimedRecitation } from "@/components/quran/engine/useWordTimedRecitation";
import { ChoiceSetting } from "@/components/settings/ChoiceSetting";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { VStack } from "@/components/ui/vstack";
import {
  ReaderSurahDownload,
  RecitationFollowLevel,
  RecitedPlace,
  RecitedWordLook,
} from "@/enums/quranReader";
import { useCanRepeat } from "@/hooks/useCanRepeat";
import { useReaderReciterName } from "@/hooks/useReaderReciterName";
import { useReaderSurahDownload } from "@/hooks/useReaderSurahDownload";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { getEngineAyahsIn } from "@/services/quran-engine/engineAtlas";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranReaderStore } from "@/stores/quranReader";
import { useBandUnderInk } from "@/stores/recitedWordBand";
import type { AudioSheetHost } from "@/types/audioPlayer";
import { isReaderQueue } from "@/types/quran-audio";
import { availableFollowLevel } from "@/utils/recitationFollowLevel";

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

const FOLLOW_LEVELS = Object.values(RecitationFollowLevel);
const VERSE_LEVELS = FOLLOW_LEVELS.filter((level) => level !== RecitationFollowLevel.WORD);
const FOLLOW_LABEL = {
  [RecitationFollowLevel.OFF]: "common.off",
  [RecitationFollowLevel.VERSE]: "quran.settings.highlightAyah",
  [RecitationFollowLevel.WORD]: "quran.settings.highlightWord",
} as const satisfies Record<RecitationFollowLevel, string>;

const WORD_LOOKS = Object.values(RecitedWordLook);
const WORD_LOOK_LABEL = {
  [RecitedWordLook.BAND]: "quran.listen.wordLook.band",
  [RecitedWordLook.COLOURED]: "quran.listen.wordLook.coloured",
} as const satisfies Record<RecitedWordLook, string>;

/** The reader's rows in the player sheet. */
export const ReaderListeningSection = ({ onReciter, reader, sheet }: Props) => {
  const { t } = useTranslation();
  const surah = useReaderSurahDownload(reader?.surah ?? null);
  const downloadValue = surah.state ? DOWNLOAD_VALUE[surah.state] : null;
  const followLevel = useQuranReaderStore((s) => s.followLevel);
  const setFollowLevel = useQuranReaderStore((s) => s.setFollowLevel);
  const hasTimings = useWordTimedRecitation(true) != null;
  const shownLevel = availableFollowLevel(followLevel, hasTimings);
  const followLabel = t("quran.listen.followRecitation");
  const reciterName = useReaderReciterName();
  const repeat = useRepeatFromPlayer(sheet);
  return (
    <VStack>
      <ChoiceSetting
        variant={LIST_ROW_VARIANT.PLAIN}
        title={followLabel}
        summary={
          shownLevel === RecitationFollowLevel.OFF ? t("quran.listen.turnPages.off") : undefined
        }>
        <SegmentedChoice
          options={hasTimings ? FOLLOW_LEVELS : VERSE_LEVELS}
          value={shownLevel}
          onChange={setFollowLevel}
          accessibilityLabel={followLabel}
          label={(level) => t(FOLLOW_LABEL[level])}
          standIn={shownLevel !== followLevel}
        />
      </ChoiceSetting>
      {shownLevel === RecitationFollowLevel.WORD ? <WordLookSetting /> : null}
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

// How the recited word is marked; the ayah's mark stays a band.
const WordLookSetting = () => {
  const { t } = useTranslation();
  const look = useQuranReaderStore((s) => s.recitedWordLook);
  const setLook = useQuranReaderStore((s) => s.setRecitedWordLook);
  // The page keeps a coloured word's band only over drawn tajweed colours.
  const shaded = useBandUnderInk() && look === RecitedWordLook.COLOURED;
  const title = t("quran.listen.wordLook.title");
  return (
    <ChoiceSetting
      variant={LIST_ROW_VARIANT.PLAIN}
      title={title}
      summary={shaded ? t("quran.listen.wordLook.tajweedNote") : undefined}>
      <SegmentedChoice
        options={WORD_LOOKS}
        value={look}
        onChange={setLook}
        accessibilityLabel={title}
        label={(option) => t(WORD_LOOK_LABEL[option])}
      />
    </ChoiceSetting>
  );
};

// Opens Repeat from the recited ayah, for a reciter with a file per ayah.
const useRepeatFromPlayer = (sheet: AudioSheetHost | undefined) => {
  const { t } = useTranslation();
  const kind = useQuranAudioStore((s) => s.queue?.kind);
  const surah = useQuranAudioStore((s) => s.currentSurah);
  const ayah = useQuranAudioStore((s) => s.currentAyah);
  const canRepeat = useCanRepeat();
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
            const started = await quranAudioPlayer.playRepeat(choice, ayahsIn);
            if (started) sheet.back();
            return started;
          }}
        />
      ),
    });
};
