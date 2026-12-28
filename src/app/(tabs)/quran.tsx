import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { Alert, BackHandler, Platform, Pressable, type ViewInstance } from "react-native";
import { XStack, YStack } from "tamagui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused, useRouter } from "expo-router";
import {
  ArrowLeft,
  ArrowRight,
  List,
  Bookmark,
  Search,
  Settings2,
  Palette,
  HelpCircle,
  AudioLines,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { Text } from "@/components/ui/text";
import { ScreenStatusBar } from "@/components/ui/screen-status-bar";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { usePersistHydrated } from "@/hooks/usePersistHydrated";
import { canRunEngine, useEngineOn } from "@/services/quran-engine/engineSupport";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { QURAN_PLAYER_STATE } from "@/types/quran-audio";
import { QuranContentDB } from "@/services/quran-content-db";
import { openAtAyah } from "@/services/quran-engine/ayahJump";
import { localizedSurahName } from "@/utils/surahName";
import { useQuranReveal } from "@/contexts/QuranRevealContext";
import { useRTL } from "@/contexts/RTLContext";
import { useReaderPage } from "@/hooks/useReaderPage";
import { useReaderStatusBarHides } from "@/hooks/useReaderStatusBarHides";
import { useResolvedQuranTheme, usePrefersDarkReader } from "@/hooks/useResolvedQuranTheme";
import {
  QURAN_LIBRARY_TAB,
  QURAN_SCREEN_ID,
  QURAN_THEME_COLORS,
  SIZE_HINT_MS,
  isColoredVersion,
  isDarkPaper,
} from "@/constants/Quran";
import { useLargeReaderControls } from "@/components/quran/engine/chrome/useLargeReaderControls";
import {
  AUDIO_HIDES_IN_READER,
  AUDIO_PLAYER_CONTROL_SIZE,
  AUDIO_PLAYER_PLACEMENT,
} from "@/constants/AudioPlayer";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { BRIGHTNESS } from "@/constants/Palette";
import {
  MushafVersion,
  DownloadStatus,
  QuranDbReadyState,
  ReaderViewMode,
  type QuranThemeType,
} from "@/enums/quran";
import { TrayItem } from "@/enums/quranReader";
import { PlatformType } from "@/enums/app";
import { QuranDownload } from "@/services/quran-download";
import QuranReader from "@/components/quran/QuranReader";
import { AudioPlayer, type AudioPlayerHandle } from "@/components/audio/AudioPlayer";
import { ReaderListeningSection } from "@/components/quran/engine/chrome/ReaderListeningSection";
import {
  ReaderReciterChoice,
  type ReaderReciterChoiceHandle,
} from "@/components/quran/engine/chrome/ReaderReciterChoice";
import ContinueReadingCard from "@/components/quran/engine/chrome/ContinueReadingCard";
import EngineReader from "@/components/quran/engine/EngineReader";
import { EnginePaperTheme } from "@/components/quran/engine/PaperTheme";
import QuranDbGate from "@/components/quran/QuranDbGate";
import PageSlider from "@/components/quran/PageSlider";
import AutoScrollControl from "@/components/quran/AutoScrollControl";
import ReaderAudioControl from "@/components/quran/ReaderAudioControl";
import { ReaderBesideContext } from "@/components/quran/sheets/ReaderBottomSheet";
import { DEVICE_CLASS, useDeviceClass } from "@/hooks/useDeviceClass";
import QuranSettingsSheet from "@/components/quran/QuranSettingsSheet";
import EngineSettingsSheet from "@/components/quran/engine/settings/EngineSettingsSheet";
import VersionSelectionScreen from "@/components/quran/VersionSelectionScreen";
import DownloadProgressScreen from "@/components/quran/DownloadProgressScreen";
import DownloadBanner from "@/components/quran/DownloadBanner";
import DarkOfferBanner from "@/components/quran/DarkOfferBanner";
import TextSizeControl from "@/components/quran/TextSizeControl";
import HighlightLegend from "@/components/quran/HighlightLegend";
import SurahInfoCard from "@/components/quran/SurahInfoCard";
import QuranSearchOverlay, { type QuranSearchHandle } from "@/components/quran/QuranSearchOverlay";
import ReaderLibraryDrawer, {
  type ReaderLibraryDrawerHandle,
} from "@/components/quran/ReaderLibraryDrawer";
import ReaderBarButton from "@/components/quran/ReaderBarButton";
import ReaderIcon from "@/components/quran/ReaderIcon";
import AyahActionSheet from "@/components/quran/sheets/AyahActionSheet";
import QuranIntroSheet from "@/components/quran/sheets/QuranIntroSheet";
import GuideSheet from "@/components/quran/sheets/GuideSheet";
import { useQuranContentDbReady } from "@/hooks/useQuranContentDbReady";
import { useScreenshotSeed } from "@/screenshot-mode/useScreenshotSeed";
import { useReadAlongWord } from "@/hooks/useReadAlongWord";
import { useStopReaderAudioOnLeave } from "@/hooks/useStopReaderAudioOnLeave";
import { GuideCategory, type GuideEntry } from "@/types/guide";
import { guideEntriesByCategory, guideEntryById } from "@/services/guide-content";
import type { QuranManifestVersion } from "@/types/quran";

const QuranBody = () => {
  const {
    currentPage,
    currentVersion,
    onboardingComplete,
    classicEditionGone,
    selectedVersion,
    versionDownloads,
    darkOfferDismissed,
    readerMode,
    fontSize,
    jumpReturn,
    setJumpReturn,
    holdJumpReturn,
    setFlashAyah,
    setCurrentPage,
    setOnboardingComplete,
    setSelectedVersion,
    setReaderMode,
    setFontSize,
    setReaderActive,
    updateDownloadState,
    dismissDarkOffer,
    hasSeenQuranGuide,
    setQuranGuideSeen,
    readAlong,
  } = useQuranStore();
  const quranPlayerState = useQuranAudioStore((s) => s.playerState);
  const playingSurah = useQuranAudioStore((s) => s.currentSurah);
  const playingAyah = useQuranAudioStore((s) => s.currentAyah);
  // Drives the per-word read-along highlight (no-op unless read-along is on).
  useReadAlongWord();
  // Reader (per-ayah) playback stops on leaving the reader / backgrounding; Listen
  // owns background playback.
  useStopReaderAudioOnLeave();
  const quranTheme = useResolvedQuranTheme();
  const setEngineEnabled = useQuranReaderStore((state) => state.setEngineEnabled);
  // The reader's choice loads late and defaults to on; the reader waits for it.
  const choiceLoaded = usePersistHydrated(useQuranReaderStore.persist);
  const largeReaderControls = useLargeReaderControls();
  const engineActive = useEngineOn();
  const engineSettingsPaper = useReaderPage().theme;
  // The paper on screen: the engine's while it paints, else today's. The
  // status bar, the screen behind, the sheets and the bar overlays follow it.
  const [enginePaper, setEnginePaper] = useState<QuranThemeType | null>(null);
  const pageTheme = enginePaper ?? quranTheme;
  // Whether the engine draws text; null while today's reader has the page.
  const [engineText, setEngineText] = useState<boolean | null>(null);
  const pageColors = QURAN_THEME_COLORS[pageTheme];
  const prefersDark = usePrefersDarkReader();
  const {
    state: dbState,
    requiresDownload,
    showGate: showDbGate,
    retry: retryDb,
  } = useQuranContentDbReady();
  // Screenshot runs open on a fixed page so every capture frames the same spread.
  const screenshotSeed = useScreenshotSeed("quran");
  const { t } = useTranslation();
  const themeColors = QURAN_THEME_COLORS[quranTheme];
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const reveal = useQuranReveal();
  const leaveReader = () => {
    if (reveal) reveal.close();
    else router.navigate(BACK_DESTINATION.HOME.href);
  };
  const { isRTL } = useRTL();
  const BackIcon = isRTL ? ArrowRight : ArrowLeft;
  const [showOverlay, setShowOverlay] = useState(false);
  // The engine's bars while they are up; null when today's reader has the page.
  const [chromeShown, setChromeShown] = useState<boolean | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showEngineSettings, setShowEngineSettings] = useState(false);
  const expanded = useDeviceClass() === DEVICE_CLASS.EXPANDED;
  // A compact settings sheet covers the controls; a panel sits beside them.
  const underSettings = !expanded && (showSettings || showEngineSettings);
  const overlayShown = showOverlay && !underSettings;
  const barsShown = chromeShown ?? overlayShown;
  const statusBarHides = useReaderStatusBarHides();
  const todayBarsShown = chromeShown === null && overlayShown;
  const settingsOpener = useRef<ViewInstance>(null);
  const classicSettingsOpener = useRef<ViewInstance>(null);
  const searchOpener = useRef<ViewInstance>(null);
  const pageFocus = useRef<ViewInstance>(null);
  // Text coming on screen shows the size rocker briefly, then it follows the chrome.
  const [sizeHintVisible, setSizeHintVisible] = useState(false);
  const [showIntro, setShowIntro] = useState(false);
  // The engine asks for the reader's view first; the walkthrough follows it.
  const [viewPending, setViewPending] = useState<boolean | null>(null);
  // The walkthrough waits while the engine's view question is open or to come.
  const introHeldForView = engineActive && (viewPending ?? true);
  const [actionAyah, setActionAyah] = useState<{ surah: number; ayah: number } | null>(null);
  const [infoSurah, setInfoSurah] = useState<number | null>(null);
  const [guideSheet, setGuideSheet] = useState<{ entries: GuideEntry[]; titleKey: string } | null>(
    null
  );
  const openGuide = (category: GuideCategory) => {
    setShowOverlay(false);
    setGuideSheet({
      entries: guideEntriesByCategory(category),
      titleKey: `quran.guide.category.${category}`,
    });
  };
  const [showVersionPicker, setShowVersionPicker] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  // The version whose download the user is actively watching on the progress
  // screen this session. Keeps that screen up through completion (so they can
  // tap "Start reading") and distinguishes it from an already-installed version
  // entered on launch. Not persisted — a killed/relaunched app shows the picker.
  const [downloadFlowVersion, setDownloadFlowVersion] = useState<MushafVersion | null>(null);
  const selectedManifestRef = useRef<QuranManifestVersion | null>(null);
  const searchRef = useRef<QuranSearchHandle>(null);
  const libraryRef = useRef<ReaderLibraryDrawerHandle>(null);
  const playerRef = useRef<AudioPlayerHandle>(null);
  const reciterChoiceRef = useRef<ReaderReciterChoiceHandle>(null);
  // The bars hold through the reciter hand-off; an ayah's sheet ends it.
  const [handingOff, setHandingOff] = useState(false);
  const [ayahSheet, setAyahSheet] = useState(false);

  const downloadState = selectedVersion ? versionDownloads[selectedVersion] : undefined;
  const downloadStatus = downloadState?.status ?? DownloadStatus.IDLE;

  // A mushaf version is selected but its images aren't fully on disk.
  const needsMushaf =
    readerMode !== ReaderViewMode.TEXT && downloadStatus !== DownloadStatus.COMPLETE;
  const legacyInstalled = versionDownloads[currentVersion]?.status === DownloadStatus.COMPLETE;
  // In the new reader's place, Classic reads text: no edition.
  const classicMode = engineActive && !legacyInstalled ? ReaderViewMode.TEXT : readerMode;
  // Text is on screen: the engine says so while it draws, else Classic's mode.
  const showsText = engineText ?? classicMode === ReaderViewMode.TEXT;
  // Classic has no pages to draw: the chosen edition's are missing, or, with
  // none chosen, the edition in hand's.
  const pagesMissing = needsMushaf && (!!selectedVersion || !legacyInstalled);
  // The user is watching this version's download on the progress screen.
  const inDownloadFlow = !!selectedVersion && downloadFlowVersion === selectedVersion;
  // The immersive reader is the visible surface only when no chrome screen wins
  // (mirrors the render branches below). Drives the status-bar safe-area theme.
  // The new reader brings its own pages, so it skips the edition screens.
  const classicReaderDue =
    choiceLoaded && !engineActive && onboardingComplete && !showVersionPicker && !inDownloadFlow;
  // Deleted by the new reader: the edition in hand is gone, so Classic first
  // moves to one on the phone, whatever edition was chosen.
  const classicSettling =
    classicReaderDue &&
    classicEditionGone &&
    readerMode !== ReaderViewMode.TEXT &&
    !legacyInstalled;
  const showReader =
    choiceLoaded && (engineActive || (classicReaderDue && !pagesMissing && !classicSettling));
  useEffect(() => {
    if (classicSettling) useQuranStore.getState().settleClassicEdition();
  }, [classicSettling]);

  useEffect(() => {
    setReaderActive(showReader);
    // Leaving the reader drops any pending "return to" target so a stale pill
    // never lingers when the user comes back later.
    if (!showReader) setJumpReturn(null);
  }, [showReader, setReaderActive, setJumpReturn]);

  // Text coming on screen reveals the size rocker for a few seconds so it's
  // discoverable, after which it follows the chrome like every other control.
  useEffect(() => {
    if (!showsText) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSizeHintVisible(true);
    const id = setTimeout(() => setSizeHintVisible(false), SIZE_HINT_MS);
    return () => clearTimeout(id);
  }, [showsText]);

  // The "return" pill auto-dismisses a few seconds after a jump, so it doesn't
  // linger once you've settled on the new verse; tap it before then to go back.
  useEffect(() => {
    if (jumpReturn === null) return;
    const id = setTimeout(() => setJumpReturn(null), 6000);
    return () => clearTimeout(id);
  }, [jumpReturn, setJumpReturn]);

  // Today's reader reports the page it opens on; only a new page is a turn,
  // so merely opening it keeps the engine's place.
  const classicTurn = (page: number) => {
    if (page !== useQuranStore.getState().currentPage) setCurrentPage(page);
  };

  // Mutashabihat "go to": close the action sheet and jump the reader to the picked verse.
  const subGoTo = useCallback(
    (surah: number, ayah: number, page: number) => {
      setActionAyah(null);
      holdJumpReturn();
      openAtAyah(setCurrentPage, { surah, ayah, page });
      setFlashAyah({ surah, ayah });
    },
    [holdJumpReturn, setCurrentPage, setFlashAyah]
  );

  // Jump the reader to the verse the player is currently reciting.
  const goToPlaying = useCallback(() => {
    if (playingSurah == null) return;
    const ayah = playingAyah ?? 1;
    QuranContentDB.getAyahMetadata(playingSurah, ayah)
      .then((meta) => {
        if (!meta) return;
        holdJumpReturn();
        openAtAyah(setCurrentPage, { surah: playingSurah, ayah, page: meta.page });
        setFlashAyah({ surah: playingSurah, ayah });
      })
      .catch(() => {});
  }, [playingSurah, playingAyah, holdJumpReturn, setCurrentPage, setFlashAyah]);

  useEffect(() => {
    if (screenshotSeed) setCurrentPage(screenshotSeed.page);
  }, [screenshotSeed, setCurrentPage]);

  // Ensure the edition's ayah-marker frames are installed (covers editions added
  // before the ornament pack shipped). Idempotent + tiny (~20KB); no-ops once on
  // disk. Only an edition on the phone gets them.
  useEffect(() => {
    if (showReader && legacyInstalled) QuranDownload.ensureOrnamentsInstalled(currentVersion);
  }, [showReader, legacyInstalled, currentVersion]);

  // First time the reader is shown, run the gesture walkthrough.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (showReader && !hasSeenQuranGuide) setShowIntro(true);
  }, [showReader, hasSeenQuranGuide]);

  const handleSelectVersion = useCallback(
    async (manifestVersion: QuranManifestVersion) => {
      const version = manifestVersion.id as MushafVersion;
      selectedManifestRef.current = manifestVersion;
      setSelectedVersion(version);
      setOnboardingComplete();

      // Already installed → switch and read, no download or progress screen.
      if (versionDownloads[version]?.status === DownloadStatus.COMPLETE) {
        setDownloadFlowVersion(null);
        return;
      }

      const sizeMB = Math.round(
        (manifestVersion.images.light.bytes + manifestVersion.meta.bytes) / 1e6
      );
      const spaceCheck = QuranDownload.checkDiskSpace(sizeMB);
      if (!spaceCheck.available) {
        Alert.alert(
          t("quran.download.noSpace", {
            required: sizeMB,
            available: spaceCheck.availableMB,
          })
        );
        return;
      }

      // Switch to the new edition and show its download progress screen; it
      // opens in the reader when the user taps Start reading.
      updateDownloadState(version, { status: DownloadStatus.DOWNLOADING });
      setDownloadFlowVersion(version);
      QuranDownload.start(version);
    },
    [versionDownloads, setSelectedVersion, setOnboardingComplete, updateDownloadState, t]
  );

  const handleSelectTextMode = useCallback(() => {
    setReaderMode(ReaderViewMode.TEXT);
    setOnboardingComplete();
  }, [setReaderMode, setOnboardingComplete]);

  // Leaving the progress screen for the reader: clear the flow so routing falls
  // through to the reader (the version is already COMPLETE at this point).
  const handleStartReading = useCallback(() => {
    setDownloadFlowVersion(null);
  }, []);

  // Cancel mid-download: abort the transfer and drop the flow, returning to the
  // picker so the user can choose again or re-download.
  const handleCancelDownload = useCallback(() => {
    if (selectedVersion) QuranDownload.cancel(selectedVersion);
    setDownloadFlowVersion(null);
  }, [selectedVersion]);

  // The Qur'an tab hides the tab bar, so onboarding needs its own way out of the flow.
  // Any in-flight download keeps running; only onCancel stops it.
  const handleExitQuran = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  }, [router]);

  // The Classic reader's way in (its edition picker and its download screen):
  // Back returns to the new reader where the phone runs it.
  const classicBack = canRunEngine() ? () => setEngineEnabled(true) : handleExitQuran;
  const downloading =
    downloadStatus === DownloadStatus.DOWNLOADING || downloadStatus === DownloadStatus.PAUSED;
  const onClassicWayIn =
    choiceLoaded &&
    !engineActive &&
    (!onboardingComplete ||
      (!showVersionPicker &&
        ((!!selectedVersion && (inDownloadFlow || downloading)) || pagesMissing)));
  const focused = useIsFocused();
  // Android's back leaves as the reader's own back does. It listens from before
  // any sheet or drawer opens, and keeps its place while another screen is in
  // front, so an open one always closes first.
  const backsHome = showReader && reveal !== null;
  const takeBackHome = useEffectEvent(() => {
    if (focused) leaveReader();
    return focused;
  });
  useEffect(() => {
    if (!backsHome) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => takeBackHome());
    return () => sub.remove();
  }, [backsHome]);
  const backsToEngine = focused && onClassicWayIn && canRunEngine();
  const takeBack = useEffectEvent(() => setEngineEnabled(true));
  useEffect(() => {
    if (!backsToEngine) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      takeBack();
      return true;
    });
    return () => sub.remove();
  }, [backsToEngine]);

  const handleDownloadMore = useCallback(() => {
    setShowSettings(false);
    setShowVersionPicker(true);
  }, []);

  // Until the reader's choice loads, or while Classic settles its edition,
  // the page ground alone: no reader shows first.
  if (!choiceLoaded || classicSettling) {
    return (
      <YStack
        flex={1}
        testID={QURAN_SCREEN_ID}
        style={{ backgroundColor: pageColors.background }}
      />
    );
  }

  // Route: onboarding → progress → reader; the new reader skips to the reader.
  if (!engineActive && !onboardingComplete) {
    return (
      <VersionSelectionScreen
        onSelectVersion={handleSelectVersion}
        onSelectTextMode={handleSelectTextMode}
        onBack={classicBack}
      />
    );
  }

  // "Download more" version picker — selecting an edition switches to it and
  // shows its download progress screen (or opens it if already installed).
  if (!engineActive && showVersionPicker) {
    return (
      <VersionSelectionScreen
        onSelectVersion={(manifest) => {
          setShowVersionPicker(false);
          handleSelectVersion(manifest);
        }}
        onSelectTextMode={() => setShowVersionPicker(false)}
        onBack={() => {
          setShowVersionPicker(false);
          setShowSettings(true);
        }}
      />
    );
  }

  // Active download → live progress screen. Shown for any in-progress download
  // of the selected edition (so it survives a remount that drops the ephemeral
  // flow flag), and kept up through completion via the flow so the user can tap
  // "Start reading".
  if (!engineActive && selectedVersion && (inDownloadFlow || downloading)) {
    return (
      <DownloadProgressScreen
        version={selectedVersion}
        versionName={t(`quran.version.${selectedVersion}`)}
        onStartReading={handleStartReading}
        onCancel={handleCancelDownload}
        onBack={classicBack}
      />
    );
  }

  // Classic's pages aren't on disk and no download is running (interrupted,
  // errored, or cleared on a previous launch) → picker, so the user can choose
  // or re-download instead of being trapped on a frozen progress screen.
  if (!engineActive && pagesMissing) {
    return (
      <VersionSelectionScreen
        onSelectVersion={handleSelectVersion}
        onSelectTextMode={handleSelectTextMode}
        onBack={classicBack}
      />
    );
  }

  if (dbState !== QuranDbReadyState.READY) {
    return (
      <QuranDbGate
        state={dbState}
        requiresDownload={requiresDownload}
        showLoading={showDbGate}
        quranTheme={quranTheme}
        onRetry={retryDb}
      />
    );
  }

  // Offer the dark page bundle only while reading a colored edition in dark
  // mode without it — and only until downloaded or dismissed (persisted).
  const darkStatus = versionDownloads[currentVersion]?.dark?.status;
  // Only the Classic reader's image pages draw the bundle.
  const showDarkOffer =
    !engineActive &&
    isColoredVersion(currentVersion) &&
    prefersDark &&
    darkStatus !== DownloadStatus.COMPLETE &&
    darkStatus !== DownloadStatus.DOWNLOADING &&
    !darkOfferDismissed[currentVersion];

  const classicAudio =
    chromeShown === null && !actionAyah && infoSurah == null && !guideSheet ? (
      <ReaderAudioControl quranTheme={pageTheme} visible={barsShown} onLocate={goToPlaying} />
    ) : null;

  return (
    <YStack flex={1} testID={QURAN_SCREEN_ID} style={{ backgroundColor: pageColors.background }}>
      {/* Wraps the reader so the pull-down search gesture is a parent of (and
          arbitrated with) the reader's tap + page long-press. */}
      <ReaderLibraryDrawer
        ref={libraryRef}
        header={
          engineActive
            ? (navigate) => (
                <EnginePaperTheme paper={enginePaper}>
                  <ContinueReadingCard onOpen={navigate} />
                </EnginePaperTheme>
              )
            : undefined
        }>
        <QuranSearchOverlay
          ref={searchRef}
          besidePaper={engineActive ? engineSettingsPaper : undefined}
          finalFocus={searchOpener}
          pageFocus={pageFocus}>
          <ScreenStatusBar
            hidden={statusBarHides && !barsShown}
            style={isDarkPaper(pageTheme) ? BRIGHTNESS.LIGHT : BRIGHTNESS.DARK}
          />
          <EngineReader
            enabled={engineActive}
            currentPage={currentPage}
            version={currentVersion}
            fontSize={fontSize}
            legacyInstalled={legacyInstalled}
            onPageChange={setCurrentPage}
            onTap={() => setShowOverlay((prev) => !prev)}
            chrome={{
              onBack: leaveReader,
              // The engine's bars take over from today's, which close.
              onShownChange: (shown) => {
                setChromeShown(shown);
                setShowOverlay(false);
              },
              onViewPendingChange: setViewPending,
              holdsBars: handingOff,
              onAyahSheetChange: setAyahSheet,
              onPaperChange: setEnginePaper,
              onTextShownChange: setEngineText,
              onSearch: () => searchRef.current?.open(),
              searchOpener,
              besideTools: expanded,
              tray: {
                [TrayItem.INDEX]: () => libraryRef.current?.open(QURAN_LIBRARY_TAB.INDEX),
                [TrayItem.SETTINGS]: () => setShowEngineSettings(true),
              },
              trayOpeners: { [TrayItem.SETTINGS]: settingsOpener },
              player: (host, reader) => (
                <AudioPlayer
                  ref={playerRef}
                  placement={AUDIO_PLAYER_PLACEMENT.TRAY}
                  controlSize={largeReaderControls ? AUDIO_PLAYER_CONTROL_SIZE.LARGE : undefined}
                  hides={AUDIO_HIDES_IN_READER}
                  section={(sheet) => (
                    <ReaderListeningSection
                      sheet={sheet}
                      onReciter={() => reciterChoiceRef.current?.choose()}
                      // The sheet steps aside so the page it turns to shows.
                      reader={
                        reader && {
                          ...reader,
                          locate: () => {
                            playerRef.current?.close();
                            reader.locate();
                          },
                        }
                      }
                    />
                  )}
                  {...host}
                />
              ),
              openPlayer: () => playerRef.current?.open() ?? false,
            }}>
            <QuranReader
              currentPage={currentPage}
              version={currentVersion}
              quranTheme={quranTheme}
              readerMode={classicMode}
              fontSize={fontSize}
              onPageChange={classicTurn}
              onFontSizeChange={setFontSize}
              onTap={() => setShowOverlay((prev) => !prev)}
              onAyahLongPress={(surah, ayah) => {
                // The ayah sheet is the focus — clear the reader chrome behind it.
                setShowOverlay(false);
                setActionAyah({ surah, ayah });
              }}
              onSurahLongPress={(surah) => {
                setShowOverlay(false);
                setInfoSurah(surah);
              }}
              onWaqfPress={(signId) => {
                const entry = guideEntryById(signId);
                if (entry)
                  setGuideSheet({ entries: [entry], titleKey: "quran.guide.category.waqf" });
              }}
              selectedAyah={actionAyah}
            />
          </EngineReader>
          {engineActive ? (
            <EnginePaperTheme paper={enginePaper}>
              <ReaderReciterChoice
                ref={reciterChoiceRef}
                player={playerRef}
                ayahSheet={ayahSheet}
                onActiveChange={setHandingOff}
              />
            </EnginePaperTheme>
          ) : null}

          {/* Auto-scroll floats above the chrome, with the audio card on compact windows. */}
          {!actionAyah && infoSurah == null && !guideSheet && (
            <YStack
              position="absolute"
              bottom={insets.bottom + 136}
              left={0}
              right={0}
              alignItems="center"
              gap="$2"
              zIndex={12}
              pointerEvents="box-none">
              {/* Hidden while read-along drives the viewport — one thing scrolls
              at a time. Unmounted rather than faded so the audio control closes
              the gap instead of sitting under dead space. */}
              {!readAlong && <AutoScrollControl quranTheme={pageTheme} visible={overlayShown} />}
              {!expanded && classicAudio}
            </YStack>
          )}

          {/* Top banners: an active background download, and/or the one-time dark
          page offer for a colored edition. */}
          {(!bannerDismissed || showDarkOffer) && (
            <EnginePaperTheme paper={enginePaper}>
              <YStack
                position="absolute"
                top={insets.top + 8}
                left={0}
                right={0}
                zIndex={5}
                gap="$2">
                {!bannerDismissed && <DownloadBanner onDismiss={() => setBannerDismissed(true)} />}
                {showDarkOffer && (
                  <DarkOfferBanner
                    version={currentVersion}
                    onDismiss={() => dismissDarkOffer(currentVersion)}
                  />
                )}
              </YStack>
            </EnginePaperTheme>
          )}

          {/* Reading-size rocker: down the end side, clear of the centred
              controls. Rides the chrome, and shows itself once on entry so
              it's findable. */}
          {showsText && !actionAyah && infoSurah == null && !guideSheet && (
            <YStack
              position="absolute"
              end={12}
              bottom={insets.bottom + 148}
              zIndex={12}
              pointerEvents="box-none">
              <TextSizeControl
                fontSize={fontSize}
                onFontSizeChange={setFontSize}
                quranTheme={pageTheme}
                visible={overlayShown || (sizeHintVisible && !underSettings)}
              />
            </YStack>
          )}

          {todayBarsShown && (
            <>
              {/* Top chrome bar — icon row plus the highlight legend, both on the bar
              so the chips sit on the chrome rather than over the page. */}
              <YStack
                position="absolute"
                top={0}
                left={0}
                right={0}
                zIndex={15}
                gap="$2"
                // The screen edge already pads insets.top on iOS, and on Android while
                // the status bar stays; only Android's immersive reader, which drops
                // that edge, adds the inset here.
                paddingTop={
                  (statusBarHides && Platform.OS === PlatformType.ANDROID ? insets.top : 0) + 6
                }
                paddingBottom="$2.5"
                paddingHorizontal="$3"
                backgroundColor={`${themeColors.background}F0`}
                borderBottomWidth={1}
                borderBottomColor={themeColors.frameColor}>
                {/* A 2 pt overhang lets 44 pt targets keep the bar height and icon spots. */}
                <XStack alignItems="center" gap="$1" margin="$-0.5">
                  <ReaderBarButton onPress={leaveReader} label={t("common.back")}>
                    <ReaderIcon
                      sf={isRTL ? "chevron.right" : "chevron.left"}
                      lucide={BackIcon}
                      color={themeColors.headerColor}
                      size={22}
                    />
                  </ReaderBarButton>
                  {quranPlayerState !== QURAN_PLAYER_STATE.IDLE && playingSurah != null ? (
                    <Pressable
                      onPress={goToPlaying}
                      accessibilityRole="button"
                      accessibilityLabel={t("a11y.quran.listen.goToPlaying")}
                      style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                      <XStack alignItems="center" gap="$1.5" maxWidth="80%">
                        <AudioLines size={13} color={themeColors.headerColor} />
                        <Text
                          fontSize={13}
                          fontWeight="700"
                          color={themeColors.headerColor}
                          numberOfLines={1}>
                          {localizedSurahName(playingSurah)}
                        </Text>
                      </XStack>
                    </Pressable>
                  ) : (
                    <YStack flex={1} />
                  )}
                  {isColoredVersion(currentVersion) && !showsText && (
                    <ReaderBarButton
                      onPress={() => openGuide(GuideCategory.TAJWEED)}
                      label={t("quran.guide.category.tajweed")}>
                      <ReaderIcon
                        sf="paintpalette"
                        lucide={Palette}
                        color={themeColors.headerColor}
                        size={20}
                      />
                    </ReaderBarButton>
                  )}
                  <ReaderBarButton
                    ref={searchOpener}
                    onPress={() => {
                      if (!expanded) setShowOverlay(false);
                      searchRef.current?.open();
                    }}
                    label={t("quran.search.placeholder")}>
                    <ReaderIcon
                      sf="magnifyingglass"
                      lucide={Search}
                      color={themeColors.headerColor}
                      size={20}
                    />
                  </ReaderBarButton>
                  <ReaderBarButton
                    onPress={() => {
                      setShowOverlay(false);
                      libraryRef.current?.open(QURAN_LIBRARY_TAB.BOOKMARKS);
                    }}
                    label={t("quran.library.bookmarks")}>
                    <ReaderIcon
                      sf="bookmark"
                      lucide={Bookmark}
                      color={themeColors.headerColor}
                      size={20}
                    />
                  </ReaderBarButton>
                  <ReaderBarButton
                    onPress={() => {
                      setShowOverlay(false);
                      setShowIntro(true);
                    }}
                    label={t("quran.intro.help")}>
                    <ReaderIcon
                      sf="questionmark.circle"
                      lucide={HelpCircle}
                      color={themeColors.headerColor}
                      size={20}
                    />
                  </ReaderBarButton>
                  <ReaderBarButton
                    ref={classicSettingsOpener}
                    onPress={() => {
                      if (!expanded) setShowOverlay(false);
                      // Over stand-in pages the new reader's settings open.
                      if (engineActive) setShowEngineSettings(true);
                      else setShowSettings(true);
                    }}
                    label={t("quran.settings.title")}>
                    <ReaderIcon
                      sf="gearshape"
                      lucide={Settings2}
                      color={themeColors.headerColor}
                      size={20}
                    />
                  </ReaderBarButton>
                </XStack>

                {/* Highlight legend — colours/labels/counts; renders only when ayahs
                are highlighted. Tap a chip to open the highlights list. */}
                <HighlightLegend
                  quranTheme={quranTheme}
                  onPress={() => {
                    setShowOverlay(false);
                    router.push("/quran-highlights");
                  }}
                />
              </YStack>

              {/* Bottom chrome bar — Surahs · scrubber · Go-to. */}
              <YStack
                position="absolute"
                bottom={0}
                left={0}
                right={0}
                zIndex={15}
                gap="$2"
                paddingTop="$3"
                paddingBottom={insets.bottom + 12}
                paddingHorizontal="$3"
                backgroundColor={`${themeColors.background}F0`}
                borderTopWidth={1}
                borderTopColor={themeColors.frameColor}>
                <XStack alignItems="center" justifyContent="space-between">
                  <Pressable
                    onPress={() => {
                      setShowOverlay(false);
                      libraryRef.current?.open(QURAN_LIBRARY_TAB.INDEX);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={t("quran.library.title")}
                    style={{
                      width: 44,
                      height: 44,
                      alignItems: "center",
                      justifyContent: "center",
                    }}>
                    <ReaderIcon
                      sf="list.bullet"
                      lucide={List}
                      color={themeColors.headerColor}
                      size={22}
                    />
                  </Pressable>
                </XStack>
                <PageSlider
                  currentPage={currentPage}
                  quranTheme={quranTheme}
                  onPageChange={setCurrentPage}
                />
                {expanded && classicAudio ? (
                  <YStack alignItems="center">{classicAudio}</YStack>
                ) : null}
              </YStack>
            </>
          )}

          {/* Engine settings */}
          {showEngineSettings && (
            <ReaderBesideContext value={expanded ? { pageFocus } : null}>
              <EngineSettingsSheet
                open
                onClose={() => setShowEngineSettings(false)}
                finalFocus={
                  chromeShown === null && expanded ? classicSettingsOpener : settingsOpener
                }
              />
            </ReaderBesideContext>
          )}

          {/* Classic settings */}
          {showSettings && (
            <QuranSettingsSheet
              beside={expanded}
              finalFocus={classicSettingsOpener}
              pageFocus={pageFocus}
              onClose={() => setShowSettings(false)}
              onDownloadMore={engineActive ? undefined : handleDownloadMore}
            />
          )}

          {/* Return-to pill after a mutashabihat "go to" jump */}
          {jumpReturn !== null && (
            <Pressable
              onPress={() => {
                setCurrentPage(jumpReturn.page, jumpReturn.enginePage ?? undefined);
                setJumpReturn(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={t("quran.mutashabihat.return")}
              style={{
                position: "absolute",
                alignSelf: "center",
                bottom: insets.bottom + 24,
                zIndex: 16,
              }}>
              <XStack
                alignItems="center"
                gap="$2"
                paddingVertical="$2"
                paddingHorizontal="$3.5"
                borderRadius={22}
                borderWidth={1}
                borderColor={pageColors.frameColor}
                style={{ backgroundColor: `${pageColors.background}F5` }}>
                <BackIcon size={16} color={pageColors.headerColor} />
                <Text fontSize={13} fontWeight="700" color={pageColors.headerColor}>
                  {t("quran.mutashabihat.return")}
                </Text>
              </XStack>
            </Pressable>
          )}

          {/* First-open (and replayable) reader walkthrough */}
          {showIntro && !introHeldForView && (
            <QuranIntroSheet
              quranTheme={pageTheme}
              onClose={() => {
                setShowIntro(false);
                setQuranGuideSeen();
              }}
            />
          )}

          {/* Long-press ayah action sheet. Sub-views (similar verses, tajweed, sajda)
            swap into its body — one sheet, so closing a sub-view returns to the actions. */}
          <AyahActionSheet
            target={actionAyah}
            quranTheme={pageTheme}
            onClose={() => setActionAyah(null)}
            onGoTo={subGoTo}
            onPlayStarted={() => setShowOverlay(true)}
          />

          {/* Long-press surah header → surah info sheet (controlled; stays mounted) */}
          <SurahInfoCard
            surahNumber={infoSurah}
            quranTheme={pageTheme}
            onClose={() => setInfoSurah(null)}
          />

          {/* Contextual reference sheet (tajweed legend, waqf sign, sajda + dua) */}
          {guideSheet && (
            <GuideSheet
              entries={guideSheet.entries}
              titleKey={guideSheet.titleKey}
              quranTheme={pageTheme}
              onClose={() => setGuideSheet(null)}
            />
          )}
        </QuranSearchOverlay>
      </ReaderLibraryDrawer>
    </YStack>
  );
};

/** The Quran in whichever state it opens. */
const QuranScreen = () => <QuranBody />;

export default QuranScreen;
