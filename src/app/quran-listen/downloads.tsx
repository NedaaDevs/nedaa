import { useCallback, useEffect, useMemo, useState } from "react";
import { SectionList, type ScrollViewProps, type SectionListRenderItem } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Paths } from "expo-file-system";
import { CloudOff, Download, HardDrive, Pause, Trash2 } from "lucide-react-native";

import { confirmSurahDelete } from "@/components/quran/listen/confirmSurahDelete";
import { DeleteDownloadsSheet } from "@/components/quran/listen/DeleteDownloadsSheet";
import { DownloadRow } from "@/components/quran/listen/DownloadRow";
import { ListNote } from "@/components/quran/listen/ListNote";
import { useMobileDataAsk } from "@/components/quran/listen/MobileDataSheet";
import { QuranMiniPlayer } from "@/components/quran/listen/QuranMiniPlayer";
import { ReciterMark } from "@/components/quran/listen/ReciterMark";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HStack } from "@/components/ui/hstack";
import { Progress, ProgressFilledTrack } from "@/components/ui/progress";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  QURAN_LISTEN_SIZE,
  QURAN_LISTEN_TEST_ID,
  SURAH_DOWNLOAD_STATE,
  SURAH_LIST_STATUS,
  type SurahDownloadState,
  type SurahListStatus,
} from "@/constants/QuranListen";
import { useIsOffline } from "@/hooks/useIsOffline";
import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { heldForWifi, splitKey, useQuranDownloadStore } from "@/stores/quranDownload";
import type { QuranRecitation } from "@/types/quran-audio";
import { AppLogger } from "@/utils/appLogger";
import { formatFileSizeLocale, formatNumberToLocale } from "@/utils/number";
import {
  ALL_SURAHS,
  joinSpoken,
  recitationStyleKey,
  spokenSize,
  surahBytesOf,
  surahDownloadState,
  surahsOnDevice,
  wholePercent,
} from "@/utils/quranListen";

/** A recitation and its reciter's name in the app language. */
type Voice = { recitation: QuranRecitation; name: string };

type Row = { recitation: QuranRecitation; surah: number; bytes: number; state: SurahDownloadState };

type Group = { key: string; voice: Voice | null; data: Row[] };

/** Each voice's saved files, and the phone's free space, as last read from disk. */
type Disk = {
  /** The voices this read was made for. */
  voices: Voice[];
  inventory: { voice: Voice; files: { surah: number; bytes: number }[] }[];
  free: number;
};

const DOWNLOADING_GROUP = "downloading";
const SAVED: SurahDownloadState = SURAH_DOWNLOAD_STATE.DONE;

const log = AppLogger.create("quran-downloads");

const GroupTitle = ({ title }: { title: string }) => (
  <HStack minHeight="$target" alignItems="center">
    <Text size="sm" fontWeight="600" color="$mutedSky" accessibilityRole="header">
      {title}
    </Text>
  </HStack>
);

/** What is on this phone: space used, Download all, transfers, saved surahs. */
const QuranDownloadsScreen = () => {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { ask, sheet: mobileDataSheet } = useMobileDataAsk();
  const listenRecitationId = useQuranAudioStore((s) => s.listenRecitationId);
  const offline = useIsOffline();

  const downloading = useQuranDownloadStore((s) => s.downloading);
  const queued = useQuranDownloadStore((s) => s.queued);
  const failed = useQuranDownloadStore((s) => s.failed);
  const wifiOnly = useQuranDownloadStore((s) => s.wifiOnly);
  const networkHoldsWifiOnly = useQuranDownloadStore((s) => s.networkHoldsWifiOnly);
  const resumeStates = useQuranDownloadStore((s) => s.resumeStates);
  const allActive = useQuranDownloadStore((s) => s.allActive);
  const batchRecitationId = useQuranDownloadStore((s) => s.batchRecitationId);
  const allDone = useQuranDownloadStore((s) => s.allDone);
  const allTotal = useQuranDownloadStore((s) => s.allTotal);
  const revision = useQuranDownloadStore((s) => s.revision);
  const downloadOne = useQuranDownloadStore((s) => s.downloadOne);
  const pauseOne = useQuranDownloadStore((s) => s.pauseOne);
  const deleteOne = useQuranDownloadStore((s) => s.deleteOne);
  const downloadAll = useQuranDownloadStore((s) => s.downloadAll);
  const pauseAll = useQuranDownloadStore((s) => s.pauseAll);
  const cancelAll = useQuranDownloadStore((s) => s.cancelAll);
  const deleteAll = useQuranDownloadStore((s) => s.deleteAll);

  const [voices, setVoices] = useState<Voice[]>([]);
  const [current, setCurrent] = useState<QuranRecitation | null>(null);
  const [status, setStatus] = useState<SurahListStatus>(SURAH_LIST_STATUS.LOADING);
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    // In turn, so the chosen voice reads the manifest the list has just cached.
    quranReciterRegistry
      .listenReciters()
      .then(async (reciters) => {
        // With no reciters the files on disk can't be named, so none are listed.
        if (reciters.length === 0) throw new Error("no reciters");
        const chosen = await quranReciterRegistry.resolveListenRecitation(listenRecitationId);
        return { reciters, chosen };
      })
      .then(({ reciters, chosen }) => {
        if (!alive) return;
        setVoices(
          reciters.flatMap((reciter) =>
            reciter.recitations.map((recitation) => ({
              recitation,
              name: quranReciterRegistry.localizedName(reciter, i18n.language),
            }))
          )
        );
        setCurrent(chosen);
        setStatus(SURAH_LIST_STATUS.READY);
      })
      // A failed reload keeps the voices of the last good one.
      .catch((error: unknown) => {
        if (!alive) return;
        log.w("Load", `reciters failed: ${(error as Error)?.message}`);
        setStatus(SURAH_LIST_STATUS.FAILED);
      });
    return () => {
      alive = false;
    };
    // Coming back online tries again.
  }, [listenRecitationId, i18n.language, offline]);

  // The files on disk, read again whenever one is saved or deleted (`revision`).
  // The read runs after the frame is drawn, so it never holds up the screen.
  const [disk, setDisk] = useState<Disk | null>(null);
  useEffect(() => {
    const read = setTimeout(() =>
      setDisk({
        voices,
        inventory: voices.map((voice) => ({
          voice,
          files: quranAudioDownload.savedSurahs(voice.recitation.id, voice.recitation.fileFormat),
        })),
        free: Paths.availableDiskSpace,
      })
    );
    return () => clearTimeout(read);
  }, [voices, revision]);
  const inventory = useMemo(() => disk?.inventory ?? [], [disk]);
  const freeBytes = disk?.free ?? 0;
  // A read made before the reciters loaded lists nothing yet.
  const listed = voices.length > 0 && disk?.voices === voices;
  const savedCount = inventory.reduce((sum, item) => sum + item.files.length, 0);
  const usedBytes = inventory.reduce(
    (sum, item) => sum + item.files.reduce((s, file) => s + file.bytes, 0),
    0
  );

  const voiceById = useMemo(
    () => new Map(voices.map((voice) => [voice.recitation.id, voice])),
    [voices]
  );

  // Running first, then waiting, failed and paused, each in its store order.
  const transfers = useMemo(() => {
    const running = new Set(downloading);
    const waiting = new Set(queued);
    const keys = [
      ...downloading,
      ...queued,
      ...Object.keys(failed).filter((k) => !running.has(k) && !waiting.has(k)),
      ...Object.keys(resumeStates).filter((k) => !running.has(k) && !waiting.has(k) && !failed[k]),
    ];
    return keys.flatMap((key): Row[] => {
      const { recitationId, surah } = splitKey(key);
      const recitation = voiceById.get(recitationId)?.recitation;
      if (!recitation) return [];
      const state = surahDownloadState({
        downloaded: false,
        downloading: running.has(key),
        queued: waiting.has(key),
        heldForWifi: heldForWifi({ wifiOnly, networkHoldsWifiOnly }, key),
        failed: Boolean(failed[key]),
        paused: key in resumeStates,
      });
      return [{ recitation, surah, bytes: surahBytesOf(recitation, surah), state }];
    });
  }, [downloading, queued, failed, wifiOnly, networkHoldsWifiOnly, resumeStates, voiceById]);
  // Transfers name their voice only when they mix voices.
  const transfersMixVoices = new Set(transfers.map((row) => row.recitation.id)).size > 1;

  const groups = useMemo<Group[]>(
    () => [
      ...(transfers.length > 0 ? [{ key: DOWNLOADING_GROUP, voice: null, data: transfers }] : []),
      ...inventory
        .filter((item) => item.files.length > 0)
        .map((item) => ({
          key: item.voice.recitation.id,
          voice: item.voice,
          data: item.files.map((file) => ({
            recitation: item.voice.recitation,
            surah: file.surah,
            bytes: file.bytes,
            state: SAVED,
          })),
        })),
    ],
    [transfers, inventory]
  );
  const firstVoice = groups.find((group) => group.voice !== null)?.key;

  // "Download all" covers the surahs of the current voice not yet saved.
  const { savedHere, missing, totalBytes, leftBytes } = useMemo(() => {
    const here = new Set(
      inventory
        .find((item) => item.voice.recitation.id === current?.id)
        ?.files.map((file) => file.surah) ?? []
    );
    const left = current ? ALL_SURAHS.filter((surah) => !here.has(surah)) : [];
    const bytesOf = (surahs: readonly number[]) =>
      surahs.reduce((sum, s) => sum + surahBytesOf(current, s), 0);
    return {
      savedHere: here,
      missing: left,
      totalBytes: bytesOf(ALL_SURAHS),
      leftBytes: bytesOf(left),
    };
  }, [inventory, current]);
  // A running Download all names the voice it is saving, which may not be the current one.
  const cardVoiceId = allActive && batchRecitationId ? batchRecitationId : current?.id;
  const cardVoice = (cardVoiceId && voiceById.get(cardVoiceId)) || null;

  const voiceLabel = (voice: Voice) =>
    t("quran.listen.downloads.voice", {
      name: voice.name,
      style: t(recitationStyleKey(voice.recitation.style), voice.recitation.style),
    });

  // On mobile data a download asks first; waiting for Wi-Fi is the default.
  const startAll = () => {
    if (current) ask(leftBytes, (options) => downloadAll(current, missing, options));
  };
  const onDownload = useCallback(
    (recitation: QuranRecitation, surah: number) =>
      ask(surahBytesOf(recitation, surah), (options) => downloadOne(recitation, surah, options)),
    [ask, downloadOne]
  );
  const onDelete = useCallback(
    (recitation: QuranRecitation, surah: number) =>
      confirmSurahDelete(t, surah, () => deleteOne(recitation, surah)),
    [t, deleteOne]
  );
  // Every voice with a saved file, a transfer or a partial file.
  const removeEverything = () => {
    const ids = new Set([
      ...inventory.filter((item) => item.files.length > 0).map((item) => item.voice.recitation.id),
      ...[...downloading, ...queued, ...Object.keys(resumeStates), ...Object.keys(failed)].map(
        (key) => splitKey(key).recitationId
      ),
    ]);
    for (const id of ids) {
      const recitation = voiceById.get(id)?.recitation;
      if (recitation) deleteAll(recitation);
    }
  };

  const renderItem: SectionListRenderItem<Row, Group> = ({ item, section }) => {
    const voice =
      section.voice === null && transfersMixVoices ? voiceById.get(item.recitation.id) : undefined;
    return (
      <ScreenContent>
        <DownloadRow
          recitation={item.recitation}
          surah={item.surah}
          sizeBytes={item.bytes}
          state={item.state}
          voice={voice ? voiceLabel(voice) : undefined}
          onDownload={onDownload}
          onPause={pauseOne}
          onDelete={onDelete}
          onDiscard={deleteOne}
        />
      </ScreenContent>
    );
  };

  const renderSectionHeader = ({ section }: { section: Group }) => (
    <ScreenContent paddingTop="$4">
      {section.voice === null ? (
        <GroupTitle title={t("quran.listen.downloads.downloadingGroup")} />
      ) : (
        <>
          {section.key === firstVoice ? <GroupTitle title={t("quran.listen.onDevice")} /> : null}
          <HStack minHeight="$target" alignItems="center" gap="$2">
            <ReciterMark name={section.voice.name} size={QURAN_LISTEN_SIZE.VOICE_MARK} />
            <Text
              size="sm"
              fontWeight="600"
              color="$fg"
              numberOfLines={1}
              flexShrink={1}
              accessibilityRole="header">
              {voiceLabel(section.voice)}
            </Text>
          </HStack>
        </>
      )}
    </ScreenContent>
  );

  const usedLabel = formatFileSizeLocale(usedBytes, t);
  const onDeviceLabel = surahsOnDevice(t, savedCount);
  // Some phones report no free space; then the line is left out.
  const freeKnown = typeof freeBytes === "number" && freeBytes > 0;
  const freeLabel = freeKnown
    ? t("quran.listen.downloads.freeSpace", { size: formatFileSizeLocale(freeBytes, t) })
    : null;
  const spokenFree = freeKnown
    ? t("quran.listen.downloads.freeSpace", { size: spokenSize(t, freeBytes) })
    : null;
  const allSizedLabel =
    totalBytes > 0
      ? t("quran.listen.downloads.downloadAllSize", { size: formatFileSizeLocale(totalBytes, t) })
      : t("quran.listen.downloads.allTitle");
  const allLabel = savedHere.size > 0 ? t("quran.listen.downloads.downloadRest") : allSizedLabel;
  const spokenAllLabel =
    savedHere.size === 0 && totalBytes > 0
      ? t("quran.listen.downloads.downloadAllSize", { size: spokenSize(t, totalBytes) })
      : allLabel;

  const percent = formatNumberToLocale(String(wholePercent(allTotal > 0 ? allDone / allTotal : 0)));

  const allProgress = (
    <>
      <Progress
        value={allTotal > 0 ? (allDone / allTotal) * 100 : 0}
        size="sm"
        backgroundColor="$track"
        accessibilityLabel={t("quran.listen.downloads.running")}>
        <ProgressFilledTrack backgroundColor="$accent" />
      </Progress>
      <HStack justifyContent="space-between" gap="$3">
        <Text size="sm" fontWeight="600" color="$fg" numeric>
          {t("quran.listen.downloads.position", {
            current: formatNumberToLocale(String(Math.min(allDone + 1, allTotal))),
            total: formatNumberToLocale(String(allTotal)),
          })}
        </Text>
        <Text size="sm" fontWeight="600" color="$fg" numeric>
          {t("quran.listen.downloads.percent", { percent })}
        </Text>
      </HStack>
      <HStack gap="$2">
        <Button
          flex={1}
          intent="outline"
          onPress={pauseAll}
          accessibilityRole="button"
          accessibilityLabel={t("a11y.quran.listen.pauseAll")}>
          <Button.Icon as={Pause} />
          <Button.Text>{t("quran.listen.downloads.pause")}</Button.Text>
        </Button>
        <Button
          flex={1}
          intent="outline"
          onPress={cancelAll}
          accessibilityRole="button"
          accessibilityLabel={t("a11y.quran.listen.cancelAll")}>
          <Button.Text>{t("common.cancel")}</Button.Text>
        </Button>
      </HStack>
    </>
  );
  const allSavedNote = (
    <Text size="sm" color="$mutedSky">
      {t("quran.listen.downloads.allSaved")}
    </Text>
  );
  const allButton = (
    <>
      {savedHere.size > 0 && totalBytes > 0 ? (
        <Text size="sm" color="$mutedSky" numeric>
          {t("quran.listen.downloads.left", {
            left: formatFileSizeLocale(leftBytes, t),
            total: formatFileSizeLocale(totalBytes, t),
          })}
        </Text>
      ) : null}
      <Button
        size="lg"
        intent="primary"
        onPress={startAll}
        accessibilityRole="button"
        accessibilityLabel={spokenAllLabel}>
        <Button.Icon as={Download} />
        <Button.Text>{allLabel}</Button.Text>
      </Button>
    </>
  );

  const allCard = current ? (
    <Card testID={QURAN_LISTEN_TEST_ID.DOWNLOAD_ALL} gap="$3">
      <VStack gap="$1">
        <Text size="lg" fontWeight="700" color="$fg">
          {allActive ? t("quran.listen.downloads.running") : t("quran.listen.downloads.allTitle")}
        </Text>
        {cardVoice ? (
          <HStack alignItems="center" gap="$2">
            <ReciterMark name={cardVoice.name} size={QURAN_LISTEN_SIZE.VOICE_MARK} />
            <Text size="sm" color="$mutedSky" numberOfLines={1} flexShrink={1}>
              {voiceLabel(cardVoice)}
            </Text>
          </HStack>
        ) : null}
      </VStack>
      {allActive ? allProgress : null}
      {!allActive && missing.length === 0 ? allSavedNote : null}
      {!allActive && missing.length > 0 ? allButton : null}
    </Card>
  ) : null;

  const header = (
    <VStack>
      <SkyOccluder>
        <ScreenHeader
          title={t("quran.listen.downloads.title")}
          back={{ fallback: BACK_DESTINATION.QURAN_LISTEN }}
        />
      </SkyOccluder>
      {status === SURAH_LIST_STATUS.FAILED && voices.length === 0 ? (
        <ListNote
          icon={CloudOff}
          title={t("quran.listen.savedUnknown.title")}
          body={t("quran.listen.savedUnknown.body")}
        />
      ) : null}
      {listed && savedCount === 0 && transfers.length === 0 ? (
        <ListNote
          icon={HardDrive}
          title={t("quran.listen.emptyOnDevice.title")}
          body={t("quran.listen.emptyOnDevice.body")}
        />
      ) : null}
      <ScreenContent gap="$4" paddingTop="$3">
        {savedCount > 0 ? (
          <Card
            gap="$0.5"
            accessible
            accessibilityLabel={joinSpoken(t, [
              t("quran.listen.storageUsed"),
              spokenSize(t, usedBytes),
              onDeviceLabel,
              spokenFree,
            ])}>
            <Text size="sm" fontWeight="500" color="$mutedSky">
              {t("quran.listen.storageUsed")}
            </Text>
            <Text size="figure" fontWeight="600" color="$fg" typography="display" numeric>
              {usedLabel}
            </Text>
            <Text size="sm" color="$mutedSky" numeric>
              {onDeviceLabel}
            </Text>
            {freeLabel ? (
              <Text size="sm" color="$mutedSky" numeric>
                {freeLabel}
              </Text>
            ) : null}
          </Card>
        ) : null}
        {allCard}
      </ScreenContent>
    </VStack>
  );

  const footer =
    savedCount > 0 ? (
      <ScreenContent paddingTop="$5" paddingBottom="$section" alignItems="flex-start">
        <Button
          size="md"
          intent="destructive"
          onPress={() => setDeleteAllOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={t("quran.listen.downloads.deleteAll")}>
          <Button.Icon as={Trash2} />
          <Button.Text>{t("quran.listen.downloads.deleteAll")}</Button.Text>
        </Button>
      </ScreenContent>
    ) : undefined;

  return (
    <ScreenSky>
      <SectionList
        sections={groups}
        keyExtractor={(row) => `${row.recitation.id}:${row.surah}`}
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        contentContainerStyle={{ paddingTop: insets.top, flexGrow: 1 }}
        renderScrollComponent={(props: ScrollViewProps) => <SkyScrollView {...props} />}
      />
      <QuranMiniPlayer padBottomInset />
      {mobileDataSheet}
      <DeleteDownloadsSheet
        isOpen={deleteAllOpen}
        count={savedCount}
        bytes={usedBytes}
        onConfirm={removeEverything}
        onClose={() => setDeleteAllOpen(false)}
      />
    </ScreenSky>
  );
};

export default QuranDownloadsScreen;
