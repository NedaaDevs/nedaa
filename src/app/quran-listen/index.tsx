import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, type ListRenderItem, type ScrollViewProps } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Bookmark, CloudOff, Download, Search } from "lucide-react-native";

import { confirmSurahDelete } from "@/components/quran/listen/confirmSurahDelete";
import { ContinueCard } from "@/components/quran/listen/ContinueCard";
import { FirstVisitCard } from "@/components/quran/listen/FirstVisitCard";
import { ListNote } from "@/components/quran/listen/ListNote";
import { ListeningPlayerLayout } from "@/components/quran/listen/ListeningPlayerLayout";
import { ListenLibrary } from "@/components/quran/listen/ListenLibrary";
import { TimerLine } from "@/components/audio/PlaybackTimer";
import { useTimerHeaderEntry } from "@/components/audio/TimerHeaderEntry";
import { useMobileDataAsk } from "@/components/quran/listen/MobileDataSheet";
import { OfflineNote } from "@/components/quran/listen/OfflineNote";
import { OnDeviceChip } from "@/components/quran/listen/OnDeviceChip";
import { ReciterLine } from "@/components/quran/listen/ReciterLine";
import { ReciterSheet } from "@/components/quran/listen/ReciterSheet";
import { SavedSheet } from "@/components/quran/listen/SavedSheet";
import { SurahActionsSheet } from "@/components/quran/listen/SurahActionsSheet";
import { SurahListRow, type RowPlayback } from "@/components/quran/listen/SurahListRow";
import { HStack } from "@/components/ui/hstack";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { StatePanel } from "@/components/ui/state-panel";
import { TextAction } from "@/components/ui/text-action";
import { useThemeColor } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import { TIMER_ITEM } from "@/constants/AudioPlayer";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PANES } from "@/constants/Panes";
import {
  QURAN_LISTEN_SIZE,
  QURAN_LISTEN_TEST_ID,
  SAVED_SHEET_PAGE,
  SKELETON_ROWS,
  SURAH_LIST_STATUS,
  type SavedSheetPage,
  type SurahListStatus,
} from "@/constants/QuranListen";
import { useContinuePlace } from "@/hooks/useContinuePlace";
import { useIsOffline } from "@/hooks/useIsOffline";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { QuranContentDB } from "@/services/quran-content-db";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import {
  downloadKey,
  heldForWifi,
  progressForReciter,
  surahsForReciter,
  useQuranDownloadStore,
} from "@/stores/quranDownload";
import type { SurahMeta } from "@/types/quran";
import { QURAN_PLAYER_STATE, QURAN_QUEUE_KIND, type QuranRecitation } from "@/types/quran-audio";
import {
  canStartDownload,
  styleLabel,
  surahBytesOf,
  surahDownloadState,
  visibleSurahs,
} from "@/utils/quranListen";

/** A typed query, isolated from the sentence's direction. */
const isolate = (text: string) => `⁨${text}⁩`;

/** The loading list: a row's medallion and two lines, held still. */
const SkeletonRows = () => {
  const fill = useThemeColor("$track");
  return (
    <ScreenContent testID={QURAN_LISTEN_TEST_ID.SKELETON} aria-hidden>
      {Array.from({ length: SKELETON_ROWS }, (_, i) => (
        <HStack key={i} minHeight={QURAN_LISTEN_SIZE.ROW_MIN_HEIGHT} alignItems="center" gap="$3">
          <Skeleton
            variant="circular"
            startColor={fill}
            style={{ width: QURAN_LISTEN_SIZE.MEDALLION, height: QURAN_LISTEN_SIZE.MEDALLION }}
          />
          <VStack flex={1} gap="$2">
            <Skeleton startColor={fill} style={{ width: "42%", height: 14 }} />
            <Skeleton startColor={fill} style={{ width: "28%", height: 10 }} />
          </VStack>
        </HStack>
      ))}
    </ScreenContent>
  );
};

/** The surahs in the chosen reciter's voice: play, find, download. */
const QuranListenScreen = () => {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();
  const { ask: askMobileData, sheet: mobileDataSheet } = useMobileDataAsk();
  const router = useRouter();

  const listenRecitationId = useQuranAudioStore((s) => s.listenRecitationId);
  const reciterChosen = useQuranAudioStore((s) => s.listenReciterChosen);
  const currentSurah = useQuranAudioStore((s) => s.currentSurah);
  const playerState = useQuranAudioStore((s) => s.playerState);
  const position = useQuranAudioStore((s) => s.position);
  const duration = useQuranAudioStore((s) => s.duration);
  const queue = useQuranAudioStore((s) => s.queue);
  const continuePlace = useContinuePlace();
  const paired = usePaneLayout().panes === PANES.TWO;
  const idle = playerState === QURAN_PLAYER_STATE.IDLE;
  const timerEntry = useTimerHeaderEntry(TIMER_ITEM.SURAH);

  const downloadsFor = useQuranDownloadStore((s) => s.recitationId);
  const downloaded = useQuranDownloadStore((s) => s.downloaded);
  const downloading = useQuranDownloadStore((s) => s.downloading);
  const progress = useQuranDownloadStore((s) => s.progress);
  const resumeStates = useQuranDownloadStore((s) => s.resumeStates);
  const queued = useQuranDownloadStore((s) => s.queued);
  const failed = useQuranDownloadStore((s) => s.failed);
  const wifiOnly = useQuranDownloadStore((s) => s.wifiOnly);
  const networkHoldsWifiOnly = useQuranDownloadStore((s) => s.networkHoldsWifiOnly);
  const refresh = useQuranDownloadStore((s) => s.refresh);
  const downloadOne = useQuranDownloadStore((s) => s.downloadOne);
  const pauseOne = useQuranDownloadStore((s) => s.pauseOne);
  const deleteOne = useQuranDownloadStore((s) => s.deleteOne);

  // The last read, tagged with the reciter and attempt it answered.
  const [loaded, setLoaded] = useState<{
    key: string;
    rec: QuranRecitation | null;
    name: string | null;
  } | null>(null);
  // The surah last tapped here, which shows loading before its queue exists.
  const [tapped, setTapped] = useState<number | null>(null);
  const [surahMeta, setSurahMeta] = useState<Map<number, SurahMeta>>(new Map());
  const [query, setQuery] = useState("");
  const [onDeviceOnly, setOnDeviceOnly] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // The surah whose actions sheet is open.
  const [actionsFor, setActionsFor] = useState<number | null>(null);
  const [reciterSheetOpen, setReciterSheetOpen] = useState(false);
  // The page Saved and recent opens on; null while it is closed.
  const [savedPage, setSavedPage] = useState<SavedSheetPage | null>(null);
  // A surah tapped before any reciter was chosen; it plays after the pick.
  const [waitingSurah, setWaitingSurah] = useState<number | null>(null);

  // undefined while the manifest is read, null when it could not be.
  const loadKey = `${listenRecitationId}#${attempt}`;
  const recitation = loaded?.key === loadKey ? loaded.rec : undefined;
  const reciterName = loaded?.key === loadKey ? loaded.name : null;
  const status: SurahListStatus =
    recitation === undefined
      ? SURAH_LIST_STATUS.LOADING
      : recitation === null
        ? SURAH_LIST_STATUS.FAILED
        : SURAH_LIST_STATUS.READY;
  // The player falls back from a missing id; the list follows the same pick.
  const recitationId = recitation?.id ?? listenRecitationId;
  // Saved surahs are read from disk for one recitation; another's list, or
  // none yet on a cold start, is not this one's.
  const savedKnown = downloadsFor === recitationId;
  const saved = useMemo(() => (savedKnown ? downloaded : []), [savedKnown, downloaded]);
  // Offline, only a saved surah can play, so the filter holds on.
  const filterOn = onDeviceOnly || offline;

  useEffect(() => {
    void quranAudioPlayer.warmUp();
  }, []);

  // Ayah counts and places, read once; a failure leaves only the size.
  useEffect(() => {
    let alive = true;
    QuranContentDB.getAllSurahs()
      .then((all) => {
        if (alive) setSurahMeta(new Map(all.map((m) => [m.number, m])));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    quranReciterRegistry
      .resolveListenRecitation(listenRecitationId)
      .then(async (rec) => {
        const reciter = rec ? await quranReciterRegistry.reciterOf(rec.id) : null;
        if (!alive) return;
        const name = reciter ? quranReciterRegistry.localizedName(reciter, i18n.language) : null;
        setLoaded({ key: loadKey, rec, name });
        if (rec) refresh(rec);
      })
      .catch(() => {
        if (alive) setLoaded({ key: loadKey, rec: null, name: null });
      });
    return () => {
      alive = false;
    };
  }, [listenRecitationId, loadKey, i18n.language, refresh]);

  const downloadingSet = useMemo(
    () => new Set(surahsForReciter(downloading, recitationId)),
    [downloading, recitationId]
  );
  const progressBySurah = useMemo(
    () => progressForReciter(progress, recitationId),
    [progress, recitationId]
  );
  // A resume point with no transfer running is a paused download.
  const pausedSet = useMemo(
    () =>
      new Set(
        surahsForReciter(Object.keys(resumeStates), recitationId).filter(
          (n) => !downloadingSet.has(n)
        )
      ),
    [resumeStates, recitationId, downloadingSet]
  );
  const downloadedSet = useMemo(() => new Set(saved), [saved]);
  const queuedSet = useMemo(
    () => new Set(surahsForReciter(queued, recitationId)),
    [queued, recitationId]
  );
  const failedSet = useMemo(
    () => new Set(surahsForReciter(Object.keys(failed), recitationId)),
    [failed, recitationId]
  );

  const data = useMemo(
    () => visibleSurahs({ query, onDeviceOnly: filterOn, downloaded: saved }),
    [query, filterOn, saved]
  );

  // Only a whole surah in this recitation is a row's; the reader's ayah
  // playback has its own file times.
  const listening = queue?.kind === QURAN_QUEUE_KIND.SURAH && queue.recitationId === recitationId;
  // A tapped surah loads before its queue replaces the reader's or another reciter's.
  const loadingTap = playerState === QURAN_PLAYER_STATE.LOADING && currentSurah === tapped;
  const playback: RowPlayback | null =
    (listening || loadingTap) && currentSurah !== null && playerState !== QURAN_PLAYER_STATE.IDLE
      ? {
          playing: playerState === QURAN_PLAYER_STATE.PLAYING,
          loading: playerState === QURAN_PLAYER_STATE.LOADING,
          position: loadingTap ? 0 : position,
          duration: loadingTap ? 0 : duration,
        }
      : null;

  const play = useCallback((surah: number) => {
    setTapped(surah);
    void quranAudioPlayer.playSurah(surah);
  }, []);
  const onPress = useCallback(
    (surah: number) => {
      if (reciterChosen) return play(surah);
      setWaitingSurah(surah);
      setReciterSheetOpen(true);
    },
    [reciterChosen, play]
  );
  const openReciters = useCallback(() => {
    setWaitingSurah(null);
    setReciterSheetOpen(true);
  }, []);
  const sizeOf = useCallback((surah: number) => surahBytesOf(recitation, surah), [recitation]);
  const stateOf = (surah: number) =>
    surahDownloadState({
      downloaded: downloadedSet.has(surah),
      downloading: downloadingSet.has(surah),
      queued: queuedSet.has(surah),
      heldForWifi: heldForWifi(
        { wifiOnly, networkHoldsWifiOnly },
        downloadKey(recitationId, surah)
      ),
      failed: failedSet.has(surah),
      paused: pausedSet.has(surah),
    });
  // On cellular a download asks first; waiting for Wi-Fi is the default.
  const onDownload = useCallback(
    (surah: number) => {
      if (!recitation) return;
      askMobileData(sizeOf(surah), (options) => downloadOne(recitation, surah, options));
    },
    [recitation, askMobileData, sizeOf, downloadOne]
  );
  const onPause = useCallback(
    (surah: number) => {
      if (recitation) pauseOne(recitation, surah);
    },
    [recitation, pauseOne]
  );
  const confirmDelete = useCallback(
    (surah: number) => {
      if (recitation) confirmSurahDelete(t, surah, () => deleteOne(recitation, surah));
    },
    [recitation, deleteOne, t]
  );

  const renderItem: ListRenderItem<number> = ({ item: surah }) => {
    const meta = surahMeta.get(surah);
    return (
      <SurahListRow
        surah={surah}
        ayahCount={meta?.ayahCount}
        revelationPlace={meta?.revelationPlace}
        sizeBytes={sizeOf(surah)}
        downloadState={stateOf(surah)}
        downloadFraction={progressBySurah[surah]}
        playback={currentSurah === surah ? playback : null}
        showDoneMark={!filterOn}
        onPress={onPress}
        onDownload={onDownload}
        onPause={onPause}
        onActions={setActionsFor}
        onDelete={confirmDelete}
      />
    );
  };

  const recitationStyle = recitation ? styleLabel(t, recitation.style) : null;
  const activeDownloads = downloadingSet.size + queuedSet.size;
  // Online with no recitation, no row can play, so the list waits on Retry.
  const failedOnline = status === SURAH_LIST_STATUS.FAILED && !filterOn;
  // Failed with no saved list for this recitation, the device's surahs are unknown.
  const savedUnknown = status === SURAH_LIST_STATUS.FAILED && !savedKnown;

  const continueCard = continuePlace ? (
    <ContinueCard
      surah={continuePlace.surah}
      reciter={continuePlace.reciter}
      style={continuePlace.style}
      position={continuePlace.position}
      duration={continuePlace.duration}
      spoken={continuePlace.spoken}
      onPress={() => {
        setTapped(continuePlace.surah);
        continuePlace.resume();
      }}
    />
  ) : null;
  const playing =
    queue && currentSurah !== null
      ? { recitationId: queue.recitationId, surah: currentSurah }
      : null;
  // Continue stands beside the list while nothing plays; the player takes its place.
  const beside = (
    <VStack gap="$group">
      {idle ? continueCard : null}
      <ListenLibrary
        cards
        above={idle ? continuePlace : playing}
        onAdd={recitation ? () => setSavedPage(SAVED_SHEET_PAGE.ADD) : null}
      />
    </VStack>
  );

  const header = (
    <VStack paddingBottom="$2">
      <SkyOccluder column>
        <ScreenHeader
          title={t("tools.quranListen.title")}
          back={{ fallback: BACK_DESTINATION.TOOLS }}
          actions={[
            timerEntry.action,
            {
              icon: Bookmark,
              label: t("quran.listen.saved.title"),
              hint: t("a11y.quran.listen.savedHint"),
              onPress: () => setSavedPage(SAVED_SHEET_PAGE.LIST),
            },
            {
              icon: Download,
              text: t("quran.listen.downloads.title"),
              count: activeDownloads > 0 ? activeDownloads : undefined,
              label:
                activeDownloads > 0
                  ? t("a11y.quran.listen.downloadsActive", { count: activeDownloads })
                  : t("quran.listen.downloads.title"),
              hint: t("a11y.quran.listen.downloadsHint"),
              onPress: () => router.push(BACK_DESTINATION.QURAN_DOWNLOADS.href),
            },
          ]}
        />
      </SkyOccluder>
      <ScreenContent gap="$3" paddingTop="$3">
        {reciterChosen ? (
          <ReciterLine name={reciterName} style={recitationStyle} onChange={openReciters} />
        ) : (
          <FirstVisitCard onOpen={openReciters} />
        )}
        {paired ? null : continueCard}
        {/* A timer set with nothing playing waits here for the next surah. */}
        {idle ? <TimerLine item={TIMER_ITEM.SURAH} waiting /> : null}
        <HStack alignItems="center" gap="$2">
          <VStack flex={1} minWidth={0}>
            <SearchField
              value={query}
              onChangeText={setQuery}
              placeholder={t("quran.listen.surahSearchHint")}
              accessibilityLabel={t("quran.listen.surahSearchPlaceholder")}
            />
          </VStack>
          <OnDeviceChip
            on={filterOn}
            locked={offline}
            onToggle={() => setOnDeviceOnly((on) => !on)}
          />
        </HStack>
        {offline ? <OfflineNote body={t("quran.listen.offline.body")} /> : null}
      </ScreenContent>
    </VStack>
  );

  const empty =
    status === SURAH_LIST_STATUS.LOADING ? (
      <VStack
        accessible
        accessibilityLabel={t("a11y.quran.listen.loadingSurahs")}
        accessibilityState={{ busy: true }}>
        <SkeletonRows />
      </VStack>
    ) : query.trim() !== "" ? (
      <ListNote
        icon={Search}
        title={t("quran.listen.noMatch.title", { query: isolate(query.trim()) })}
        body={t("quran.listen.noMatch.body")}
      />
    ) : savedUnknown ? (
      <ListNote
        icon={CloudOff}
        title={t("quran.listen.savedUnknown.title")}
        body={t("quran.listen.savedUnknown.body")}
      />
    ) : (
      <ListNote
        icon={Download}
        title={t("quran.listen.emptyOnDevice.title")}
        body={t("quran.listen.emptyOnDevice.body")}
      />
    );

  return (
    // The sky runs under the status bar; the list scrolls clear of the mini player.
    <ScreenSky>
      <ListeningPlayerLayout beside={beside}>
        {failedOnline ? (
          <SkyScrollView contentContainerStyle={{ paddingTop: insets.top, flexGrow: 1 }}>
            {header}
            <ScreenContent gap="$3" paddingTop="$section" alignItems="center">
              <StatePanel
                title={t("quran.listen.loadFailed.title")}
                body={t("quran.listen.loadFailed.body")}
                action={{ label: t("common.retry"), onPress: () => setAttempt((n) => n + 1) }}
              />
              <TextAction
                label={t("quran.listen.loadFailed.showOnDevice")}
                onPress={() => setOnDeviceOnly(true)}
              />
            </ScreenContent>
          </SkyScrollView>
        ) : (
          <FlatList
            testID={QURAN_LISTEN_TEST_ID.LIST}
            data={status === SURAH_LIST_STATUS.LOADING ? [] : data}
            keyExtractor={(surah) => String(surah)}
            renderItem={renderItem}
            ListHeaderComponent={header}
            ListEmptyComponent={empty}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingTop: insets.top, flexGrow: 1 }}
            renderScrollComponent={(props: ScrollViewProps) => <SkyScrollView {...props} />}
          />
        )}
      </ListeningPlayerLayout>
      <SurahActionsSheet
        surah={actionsFor}
        saved={actionsFor !== null && downloadedSet.has(actionsFor) && recitation != null}
        downloadable={
          actionsFor !== null && recitation != null && canStartDownload(stateOf(actionsFor))
        }
        sizeBytes={actionsFor !== null ? sizeOf(actionsFor) : 0}
        onPlay={onPress}
        onDownload={onDownload}
        onDelete={confirmDelete}
        onClose={() => setActionsFor(null)}
      />
      {mobileDataSheet}
      {timerEntry.sheet}
      <SavedSheet
        isOpen={savedPage !== null}
        startOn={savedPage ?? undefined}
        onClose={() => setSavedPage(null)}
        // Only a resolved voice saves; a stored id may have left the catalogue.
        recitationId={recitation?.id ?? null}
      />
      <ReciterSheet
        isOpen={reciterSheetOpen}
        contextSurah={waitingSurah}
        onClose={() => setReciterSheetOpen(false)}
        onPicked={() => {
          if (waitingSurah !== null) play(waitingSurah);
          setWaitingSurah(null);
        }}
      />
    </ScreenSky>
  );
};

export default QuranListenScreen;
