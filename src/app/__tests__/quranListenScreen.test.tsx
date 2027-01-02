// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import QuranListen from "@/app/quran-listen";
import { Alert } from "react-native";
import { act, userEvent, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import {
  AUDIO_PLAYER_PART,
  AUDIO_PLAYER_STATE,
  AUDIO_PROGRESS,
  TIMER_ITEM,
  TIMER_PART,
} from "@/constants/AudioPlayer";
import { PANE_PART } from "@/components/ui/pane-pair";
import { PANES } from "@/constants/Panes";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { AUDIO_NORMAL_RATE } from "@/constants/AudioEngine";
import { QURAN_LISTEN_TEST_ID, QURAN_PLAYBACK_RATES } from "@/constants/QuranListen";
import { SCREEN_HEADER_TEST_ID } from "@/components/ui/screen-header";
import { RevelationPlace } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { QuranContentDB } from "@/services/quran-content-db";
import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useSpendsMobileData } from "@/hooks/useSpendsMobileData";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { downloadKey, useQuranDownloadStore } from "@/stores/quranDownload";
import { useListenVoices } from "@/services/quran-audio/listenVoices";
import { useListenPlaceStore, type ListenPlace } from "@/stores/quranListenPlace";
import { useListenSavedStore } from "@/stores/quranListenSaved";
import { usePlaybackTimerStore } from "@/stores/playbackTimer";
import { usePreferencesStore } from "@/stores/preferences";
import { liveView } from "@/test-helpers/audioPlayerView";
import { PHONE, setWindow, WINDOWS } from "@/test-helpers/window";
import { controlProblems } from "@/test-helpers/controls";
import { finishedPlace, stoppedPlace } from "@/test-helpers/listenPlace";
import { resetOffline, setOffline } from "@/test-helpers/offlineMock";
import { ThemeProvider } from "@/test-helpers/theme";
import {
  QURAN_GRANULARITY,
  QURAN_PLAYER_STATE,
  QURAN_QUEUE_KIND,
  type QuranRecitation,
} from "@/types/quran-audio";
import type { SurahMeta } from "@/types/quran";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/hooks/useIsOffline", () => jest.requireActual("@/test-helpers/offlineMock"));
jest.mock("@/hooks/useAudioPlayerView", () => ({
  useAudioPlayerView: () => mockUseAudioPlayerView(),
}));
jest.mock("@/hooks/useSpendsMobileData", () => ({ useSpendsMobileData: jest.fn(() => false) }));
// On Wi-Fi, so a download the real store holds for Wi-Fi starts.
jest.mock("expo-network", () => {
  const actual = jest.requireActual("expo-network");
  return {
    ...actual,
    getNetworkStateAsync: jest.fn(async () => ({ type: actual.NetworkStateType.WIFI })),
    addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
  };
});
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { getAllSurahs: jest.fn() },
}));
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({
  quranAudioPlayer: { warmUp: jest.fn(async () => {}), playSurah: jest.fn(async () => {}) },
}));
jest.mock("@/services/quran-audio/quranAudioDownload", () => ({
  quranAudioDownload: {
    downloadSurahFile: jest.fn(),
    pauseSurahDownload: jest.fn(),
    surahStorageBytes: jest.fn(() => 0),
    deleteSurahFile: jest.fn(),
    downloadedSurahs: jest.fn(() => []),
    getSurahFilePath: jest.fn(() => null),
  },
}));
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { fetchManifest: jest.fn(async () => ({ baseUrl: "https://cdn" })) },
}));
jest.mock("@/services/quran-audio/quranReciterRegistry", () => ({
  quranReciterRegistry: {
    resolveListenRecitation: jest.fn(),
    getRecitationById: jest.fn(),
    reciterOf: jest.fn(),
    fetchReciters: jest.fn(),
    listenReciters: jest.fn(),
    localizedName: jest.fn((r: { nameEnglish: string }) => r.nameEnglish),
  },
}));

const t = i18n.t.bind(i18n);
/** Past the pause between a pick and the sheet closing; the router fakes timers. */
const PICK_SETTLE_MS = 250;
const MB = 1024 * 1024;
const AL_KAHF = 18;
const YA_SIN = 36;

const RECITATION: QuranRecitation = {
  id: "minshawi-murattal",
  style: "Murattal",
  riwayah: "hafs",
  granularity: QURAN_GRANULARITY.SURAH,
  basePath: "audio/minshawi-murattal/",
  fileFormat: "mp3",
  ayahCount: 6236,
  bytesApprox: 0,
  surahBytes: Array.from({ length: 114 }, () => 24 * MB),
  published: true,
};

const MINSHAWI = {
  id: "minshawi",
  nameArabic: "محمد صديق المنشاوي",
  nameEnglish: "Mohamed Siddiq Al-Minshawi",
  recitations: [RECITATION],
};
const HUSARY_VOICE: QuranRecitation = { ...RECITATION, id: "husary-murattal" };
const HUSARY = {
  id: "husary",
  nameArabic: "محمود خليل الحصري",
  nameEnglish: "Mahmoud Khalil Al-Husary",
  recitations: [HUSARY_VOICE],
};

const meta = (number: number, ayahCount: number): SurahMeta =>
  ({ number, ayahCount, revelationPlace: RevelationPlace.MAKKAH }) as SurahMeta;

/** The store's own transfer actions, before the tests stub them. */
const realStore = useQuranDownloadStore.getState();

const store = {
  refresh: jest.fn(),
  downloadOne: jest.fn(async () => {}),
  pauseOne: jest.fn(),
  deleteOne: jest.fn(),
};

const renderScreen = (isRTL = false) =>
  renderRouter(
    { [BACK_DESTINATION.QURAN_LISTEN.route]: () => <QuranListen /> },
    {
      initialUrl: BACK_DESTINATION.QURAN_LISTEN.href as string,
      wrapper: ({ children }) => <ThemeProvider isRTL={isRTL}>{children}</ThemeProvider>,
    }
  );

/** The row of a surah, found by the spoken name its play button opens with. */
const rowButton = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}, `) });
const search = () => screen.getByLabelText(t("quran.listen.surahSearchPlaceholder"));
const chip = () => screen.getByRole("switch", { name: t("a11y.quran.listen.onDeviceFilter") });

const mockStop = jest.fn();
const mockSpeed = { rates: QURAN_PLAYBACK_RATES, rate: AUDIO_NORMAL_RATE, onSelect: jest.fn() };
const useTestAudioPlayerView = () => {
  const state = useQuranAudioStore((s) => s.playerState);
  const position = useQuranAudioStore((s) => s.position);
  return state === QURAN_PLAYER_STATE.PLAYING
    ? liveView(AUDIO_PLAYER_STATE.PLAYING, {
        progress: {
          kind: AUDIO_PROGRESS.ITEMS,
          fraction: position / 600,
          caption: String(position),
        },
        onStop: mockStop,
        speed: mockSpeed,
      })
    : null;
};
const mockUseAudioPlayerView = useTestAudioPlayerView;

const turned = ({ width, height }: { width: number; height: number }) => ({
  width: height,
  height: width,
});
const DUO_TURNED = turned(WINDOWS.duoInner);
const LISTEN_WINDOWS = [
  [PHONE, PANES.ONE],
  [WINDOWS.duoInner, PANES.ONE],
  [DUO_TURNED, PANES.TWO],
  [WINDOWS.ipad11, PANES.TWO],
  [turned(WINDOWS.ipad11), PANES.TWO],
  [WINDOWS.ipad11Half, PANES.ONE],
  [WINDOWS.ipad13Half, PANES.ONE],
  [WINDOWS.freeForm, PANES.TWO],
] as const;

// The options page's Speed row, at the normal rate.
const SPEED_ROW = `${t("audioPlayer.speed.title")}, ${t("audioPlayer.speed.rate.1")}`;

const startPlayback = () =>
  useQuranAudioStore.setState({
    playerState: QURAN_PLAYER_STATE.PLAYING,
    currentSurah: AL_KAHF,
    position: 30,
    duration: 600,
  });

describe("Quran Listening", () => {
  afterEach(() => setWindow(PHONE));

  it.each(LISTEN_WINDOWS)("places the active player at %j", async (window, panes) => {
    await setWindow(window);
    startPlayback();
    await renderScreen();

    const listPane = within(screen.getByTestId(PANE_PART.START));
    expect(listPane.getByTestId(QURAN_LISTEN_TEST_ID.LIST)).toBeOnTheScreen();
    if (panes === PANES.TWO) {
      const playerPane = within(screen.getByTestId(PANE_PART.END));
      expect(playerPane.getByTestId(AUDIO_PLAYER_PART.PLAY)).toBeOnTheScreen();
      expect(screen.queryByTestId(AUDIO_PLAYER_PART.BAR)).toBeNull();
    } else {
      expect(screen.queryByTestId(PANE_PART.END)).toBeNull();
      expect(listPane.getByTestId(AUDIO_PLAYER_PART.BAR)).toBeOnTheScreen();
      expect(screen.queryByLabelText("30")).toBeNull();
    }
  });

  it("keeps the phone sheet and its playing position through an unfold and fold", async () => {
    startPlayback();
    await renderScreen();
    await userEvent.press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
    expect(screen.getByRole("progressbar", { name: "30" })).toBeOnTheScreen();

    await setWindow(DUO_TURNED);
    const playerPane = within(screen.getByTestId(PANE_PART.END));
    expect(playerPane.getByRole("progressbar", { name: "30" })).toBeOnTheScreen();
    expect(screen.getAllByRole("progressbar", { name: "30" })).toHaveLength(1);
    expect(screen.queryByTestId(AUDIO_PLAYER_PART.BAR)).toBeNull();

    await act(() => useQuranAudioStore.setState({ position: 42 }));
    await setWindow(PHONE);
    expect(screen.queryByTestId(PANE_PART.END)).toBeNull();
    expect(screen.getByRole("progressbar", { name: "42" })).toBeOnTheScreen();
    expect(useQuranAudioStore.getState()).toMatchObject({
      currentSurah: AL_KAHF,
      playerState: QURAN_PLAYER_STATE.PLAYING,
      position: 42,
    });
    expect(mockStop).not.toHaveBeenCalled();
  });

  it("keeps the list and the player's page through an unfold and fold", async () => {
    startPlayback();
    await renderScreen();
    const list = screen.getByTestId(QURAN_LISTEN_TEST_ID.LIST);
    await userEvent.press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
    await userEvent.press(screen.getByLabelText(t("audioPlayer.options.title")));
    expect(screen.getByLabelText(SPEED_ROW)).toBeOnTheScreen();

    await setWindow(DUO_TURNED);
    expect(within(screen.getByTestId(PANE_PART.END)).getByLabelText(SPEED_ROW)).toBeOnTheScreen();
    expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.LIST)).toBe(list);

    await setWindow(PHONE);
    expect(screen.getByLabelText(SPEED_ROW)).toBeOnTheScreen();
    // The sheet is modal again, so the list sits behind it.
    expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.LIST, { includeHiddenElements: true })).toBe(
      list
    );
  });

  it("keeps a page opened beside the list for the sheet after a fold", async () => {
    await setWindow(DUO_TURNED);
    startPlayback();
    await renderScreen();
    const pane = within(screen.getByTestId(PANE_PART.END));
    await userEvent.press(pane.getByLabelText(t("audioPlayer.options.title")));
    expect(pane.getByLabelText(SPEED_ROW)).toBeOnTheScreen();

    await setWindow(PHONE);
    await userEvent.press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
    expect(screen.getByLabelText(SPEED_ROW)).toBeOnTheScreen();
  });

  describe("the library beside the list", () => {
    const endPane = () => within(screen.getByTestId(PANE_PART.END));
    const savedForLater = () =>
      useListenSavedStore.setState({ saved: [{ recitationId: RECITATION.id, surah: YA_SIN }] });
    const addASurah = () => endPane().findByRole("button", { name: t("quran.listen.saved.add") });

    it.each(LISTEN_WINDOWS)(
      "shows it where two panes fit, nothing playing: %j",
      async (window, panes) => {
        await setWindow(window);
        savedForLater();
        useListenPlaceStore.setState({ recent: [finishedPlace(AL_KAHF)] });
        await renderScreen();

        const listPane = within(screen.getByTestId(PANE_PART.START));
        expect(listPane.getByTestId(QURAN_LISTEN_TEST_ID.LIST)).toBeOnTheScreen();
        if (panes === PANES.TWO) {
          expect(endPane().getByTestId(QURAN_LISTEN_TEST_ID.SAVED_LATER)).toBeOnTheScreen();
          expect(endPane().getByTestId(QURAN_LISTEN_TEST_ID.SAVED_RECENT)).toBeOnTheScreen();
        } else {
          expect(screen.queryByTestId(PANE_PART.END)).toBeNull();
          expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.SAVED_LATER)).toBeNull();
        }
      }
    );

    it("keeps the list and the library in place as the player comes and goes above them", async () => {
      await setWindow(WINDOWS.ipad11);
      savedForLater();
      await renderScreen();
      const list = screen.getByTestId(QURAN_LISTEN_TEST_ID.LIST);
      const later = screen.getByTestId(QURAN_LISTEN_TEST_ID.SAVED_LATER);

      await act(async () => startPlayback());
      expect(endPane().getByTestId(AUDIO_PLAYER_PART.PLAY)).toBeOnTheScreen();
      expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.LIST)).toBe(list);
      expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.SAVED_LATER)).toBe(later);

      await act(async () =>
        useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.IDLE, currentSurah: null })
      );
      expect(screen.queryByTestId(AUDIO_PLAYER_PART.PLAY)).toBeNull();
      expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.LIST)).toBe(list);
      expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.SAVED_LATER)).toBe(later);
    });

    it("marks a row beside the list with its surah's number", async () => {
      await setWindow(WINDOWS.ipad11);
      savedForLater();
      await renderScreen();
      const later = within(endPane().getByTestId(QURAN_LISTEN_TEST_ID.SAVED_LATER));
      expect(later.getByText(String(YA_SIN))).toBeOnTheScreen();
    });

    it("leaves out of Recently played the surah shown above it", async () => {
      await setWindow(WINDOWS.ipad11);
      const MARYAM = 19;
      useListenPlaceStore.setState({
        recent: [
          stoppedPlace(AL_KAHF, { recitationId: RECITATION.id, position: 760 }),
          finishedPlace(MARYAM),
        ],
      });
      await renderScreen();
      const recent = () => within(endPane().getByTestId(QURAN_LISTEN_TEST_ID.SAVED_RECENT));

      expect(await endPane().findByTestId(QURAN_LISTEN_TEST_ID.CONTINUE)).toBeOnTheScreen();
      expect(recent().getByText(String(MARYAM))).toBeOnTheScreen();
      expect(recent().queryByText(String(AL_KAHF))).toBeNull();

      await act(async () => {
        startPlayback();
        useQuranAudioStore.setState({
          queue: {
            kind: QURAN_QUEUE_KIND.SURAH,
            surah: AL_KAHF,
            fromAyah: 1,
            toAyah: 110,
            recitationId: RECITATION.id,
          },
        });
      });
      expect(recent().queryByText(String(AL_KAHF))).toBeNull();
    });

    it("plays a saved surah from the side", async () => {
      await setWindow(WINDOWS.ipad11);
      savedForLater();
      await renderScreen();

      await userEvent.press(await endPane().findByRole("button", { name: /^Surah Ya-Sin, / }));
      expect(quranAudioPlayer.playSurah).toHaveBeenCalledWith(YA_SIN, RECITATION, undefined);
    });

    it("says how to save a surah on a first visit", async () => {
      await setWindow(WINDOWS.ipad11);
      await renderScreen();

      expect(endPane().getByText(t("quran.listen.saved.empty.title"))).toBeOnTheScreen();
      expect(await addASurah()).toBeOnTheScreen();
      expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.SAVED_RECENT)).toBeNull();
      expect(controlProblems()).toEqual([]);
    });

    it("opens the sheet on Add a surah, and Done returns to the library", async () => {
      await setWindow(WINDOWS.ipad11);
      await renderScreen();

      await userEvent.press(await addASurah());
      expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.SAVED_ADD)).toBeOnTheScreen();

      await userEvent.press(screen.getByRole("button", { name: t("quran.listen.saved.done") }));
      expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.SAVED_ADD)).toBeNull();
      expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.SAVED_SHEET)).toBeNull();
    });

    it("opens the sheet on its list from the bar after an add from the side", async () => {
      await setWindow(WINDOWS.ipad11);
      await renderScreen();
      await userEvent.press(await addASurah());
      await userEvent.press(screen.getByRole("button", { name: t("quran.listen.saved.done") }));

      await userEvent.press(screen.getByRole("button", { name: t("quran.listen.saved.title") }));
      expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.SAVED_SHEET)).toBeOnTheScreen();
    });
  });

  beforeAll(() => usePreferencesStore.setState({ useWesternNumerals: true }));
  beforeEach(() => {
    jest.clearAllMocks();
    // clearAllMocks keeps implementations, so a test's mobile data would leak on.
    jest.mocked(useSpendsMobileData).mockReturnValue(false);
    resetOffline();
    jest.mocked(quranReciterRegistry.resolveListenRecitation).mockResolvedValue(RECITATION);
    jest.mocked(quranReciterRegistry.reciterOf).mockResolvedValue({
      id: "minshawi",
      nameArabic: "محمد صديق المنشاوي",
      nameEnglish: "Mohamed Siddiq Al-Minshawi",
      recitations: [RECITATION],
    });
    jest.mocked(quranReciterRegistry.listenReciters).mockResolvedValue([MINSHAWI, HUSARY]);
    jest.mocked(quranReciterRegistry.fetchReciters).mockResolvedValue([MINSHAWI, HUSARY]);
    jest
      .mocked(quranReciterRegistry.getRecitationById)
      .mockImplementation(async (id) => (id === HUSARY_VOICE.id ? HUSARY_VOICE : RECITATION));
    jest.mocked(quranAudioDownload.getSurahFilePath).mockReturnValue(null);
    useListenPlaceStore.setState({ recent: [] });
    useListenSavedStore.setState({ saved: [] });
    usePlaybackTimerStore.setState({ timer: null, owner: null, playing: false });
    useListenVoices.setState({ voices: {} });
    jest.mocked(QuranContentDB.getAllSurahs).mockResolvedValue([meta(1, 7), meta(AL_KAHF, 110)]);
    useQuranAudioStore.setState({
      listenRecitationId: RECITATION.id,
      listenReciterChosen: true,
      currentSurah: null,
      playerState: QURAN_PLAYER_STATE.IDLE,
      position: 0,
      duration: 0,
      queue: null,
    });
    useQuranDownloadStore.setState({
      ...store,
      recitationId: RECITATION.id,
      downloaded: [],
      downloading: [],
      queued: [],
      failed: {},
      wifiOnly: {},
      networkHoldsWifiOnly: false,
      progress: {},
      resumeStates: {},
    });
  });

  it("leads with the title, the reciter, the search and the surahs", async () => {
    await renderScreen();

    expect(screen.getByRole("header", { name: t("tools.quranListen.title") })).toBeTruthy();
    expect(
      await screen.findByRole("button", {
        name: t("a11y.quran.listen.reciterControl", {
          name: "Mohamed Siddiq Al-Minshawi",
          style: t("quran.listen.style.murattal"),
        }),
      })
    ).toBeTruthy();
    expect(search()).toBeTruthy();
    expect(rowButton("Al-Fatihah")).toBeTruthy();
    expect(store.refresh).toHaveBeenCalledWith(RECITATION);
    expect(controlProblems()).toEqual([]);
  });

  it("shows a timer set with nothing playing, waiting for the next surah", async () => {
    usePlaybackTimerStore.getState().setMinutes(30, TIMER_ITEM.SURAH);
    await renderScreen();

    const length = t("audioPlayer.timer.minutes", { count: 30 });
    expect(screen.getByText(t("audioPlayer.timer.pending", { length }))).toBeTruthy();

    await act(async () => useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.PLAYING }));
    expect(screen.queryByTestId(TIMER_PART.LINE)).toBeNull();
  });

  it("shows no waiting line while the timer counts for the athkar", async () => {
    usePlaybackTimerStore.getState().setMinutes(30, TIMER_ITEM.ATHKAR);
    usePlaybackTimerStore.getState().setPlaying(true);
    await renderScreen();

    expect(screen.queryByTestId(TIMER_PART.LINE)).toBeNull();
  });

  it("hides the waiting line once a Saved and recent row starts its surah", async () => {
    usePlaybackTimerStore.getState().setMinutes(30, TIMER_ITEM.SURAH);
    useListenPlaceStore.setState({
      recent: [stoppedPlace(AL_KAHF, { recitationId: RECITATION.id, position: 760 })],
    });
    jest.mocked(quranAudioPlayer.playSurah).mockImplementationOnce(async () => {
      useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.LOADING });
    });
    await renderScreen();
    expect(screen.getByTestId(TIMER_PART.LINE)).toBeOnTheScreen();

    await userEvent.press(
      await screen.findByRole("button", { name: t("quran.listen.saved.title") })
    );
    const sheet = await screen.findByTestId(QURAN_LISTEN_TEST_ID.SAVED_SHEET);
    await userEvent.press(await within(sheet).findByText("Al-Kahf"));

    expect(quranAudioPlayer.playSurah).toHaveBeenCalledWith(AL_KAHF, RECITATION, 760);
    expect(screen.queryByTestId(TIMER_PART.LINE)).toBeNull();
  });

  describe("header actions", () => {
    const actionNames = () =>
      within(screen.getByTestId(SCREEN_HEADER_TEST_ID.ACTIONS))
        .getAllByRole("button")
        .map((button) => button.props.accessibilityLabel as string);

    it.each([
      ["left to right", false],
      ["right to left", true],
    ])("leads with Timer, then Saved, then Downloads, %s", async (_, isRTL) => {
      await renderScreen(isRTL);

      expect(actionNames()).toEqual([
        t("quran.listen.timer.name"),
        t("quran.listen.saved.title"),
        t("quran.listen.downloads.title"),
      ]);
    });

    it("opens the timer page from Timer", async () => {
      await renderScreen();
      const timer = screen.getByRole("button", { name: t("quran.listen.timer.name") });
      expect(timer).toHaveProp("accessibilityHint", t("a11y.audioPlayer.timerHint"));
      expect(screen.queryByText(t("audioPlayer.timer.help"))).toBeNull();

      await userEvent.press(timer);

      expect(await screen.findByText(t("audioPlayer.timer.help"))).toBeOnTheScreen();
    });

    it("names what is left on Timer while a timer runs", async () => {
      usePlaybackTimerStore.getState().setMinutes(30, TIMER_ITEM.SURAH);
      await renderScreen();

      const [timer] = actionNames();
      expect(timer).toMatch(new RegExp(`^${t("quran.listen.timer.name")}, `));
      expect(timer).toContain("30");
    });
  });

  it.each([
    ["the end of the athkar", () => usePlaybackTimerStore.getState().setItemEnd(TIMER_ITEM.ATHKAR)],
    ["a length", () => usePlaybackTimerStore.getState().setMinutes(30, TIMER_ITEM.ATHKAR)],
  ])("shows no waiting line for %s set on the paused athkar", async (_, set) => {
    set();
    await renderScreen();

    expect(screen.queryByTestId(TIMER_PART.LINE)).toBeNull();
  });

  it("shows no timer line when no timer is set", async () => {
    await renderScreen();
    expect(screen.queryByTestId(TIMER_PART.LINE)).toBeNull();
  });

  it("holds a still list while the recitation is read", async () => {
    jest
      .mocked(quranReciterRegistry.resolveListenRecitation)
      .mockReturnValue(new Promise(() => {}));
    await renderScreen();

    expect(
      screen.getByTestId(QURAN_LISTEN_TEST_ID.SKELETON, { includeHiddenElements: true })
    ).toBeTruthy();
    expect(screen.getByLabelText(t("a11y.quran.listen.loadingSurahs"))).toBeTruthy();
  });

  it("shows a short search hint and speaks the full one", async () => {
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);

    expect(search().props.placeholder).toBe(t("quran.listen.surahSearchHint"));
    expect(i18n.exists("quran.listen.surahSearchHint")).toBe(true);
  });

  it("plays a surah on a press and downloads one from its control", async () => {
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);

    await userEvent.press(rowButton("Al-Fatihah"));
    expect(quranAudioPlayer.playSurah).toHaveBeenCalledWith(1);

    await userEvent.press(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.downloadSurahNamed", { name: "Al-Fatihah", size: "24" }),
      })
    );
    expect(store.downloadOne).toHaveBeenCalledWith(RECITATION, 1, { waitForWifi: true });
  });

  it("on mobile data, asks first and holds the download for Wi-Fi by default", async () => {
    jest.mocked(useSpendsMobileData).mockReturnValue(true);
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);

    await userEvent.press(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.downloadSurahNamed", { name: "Al-Fatihah", size: "24" }),
      })
    );
    expect(store.downloadOne).not.toHaveBeenCalled();
    expect(screen.getByText(t("quran.listen.cellular.title"))).toBeTruthy();

    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.cellular.wait") }));
    expect(store.downloadOne).toHaveBeenCalledWith(RECITATION, 1, { waitForWifi: true });
  });

  it("shows a Wi-Fi-only surah queued on Wi-Fi as waiting its turn", async () => {
    useQuranDownloadStore.setState({
      downloading: [downloadKey(RECITATION.id, 2)],
      queued: [downloadKey(RECITATION.id, 3)],
      wifiOnly: { [downloadKey(RECITATION.id, 2)]: true, [downloadKey(RECITATION.id, 3)]: true },
      networkHoldsWifiOnly: false,
    });
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);

    expect(screen.getByText(t("quran.listen.rowState.waiting"))).toBeTruthy();
    expect(screen.queryByText(t("quran.listen.rowState.waitingWifi"))).toBeNull();
  });

  // Surahs near the top, so the list has drawn their rows.
  it("shows a waiting surah, one waiting for Wi-Fi and a failed one in their rows", async () => {
    useQuranDownloadStore.setState({
      queued: [downloadKey(RECITATION.id, 2), downloadKey(RECITATION.id, 3)],
      wifiOnly: { [downloadKey(RECITATION.id, 3)]: true },
      networkHoldsWifiOnly: true,
      failed: { [downloadKey(RECITATION.id, 1)]: true },
    });
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);

    expect(screen.getByText(t("quran.listen.rowState.waiting"))).toBeTruthy();
    expect(screen.getByText(t("quran.listen.rowState.waitingWifi"))).toBeTruthy();
    expect(screen.getByText(t("quran.listen.rowState.failed"))).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.retrySurahDownload", { name: "Al-Fatihah" }),
      })
    ).toBeTruthy();
  });

  it("finds a surah by name, and says when none matches", async () => {
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);

    await userEvent.type(search(), "kahf");
    expect(rowButton("Al-Kahf")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Al-Fatihah, / })).toBeNull();

    await userEvent.clear(search());
    await userEvent.type(search(), "zzzz");
    expect(screen.getByText(t("quran.listen.noMatch.title", { query: "⁨zzzz⁩" }))).toBeTruthy();
  });

  it("keeps the list to the device's surahs, with no per-row mark", async () => {
    useQuranDownloadStore.setState({ downloaded: [AL_KAHF, YA_SIN] });
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);
    expect(chip()).not.toBeChecked();

    await userEvent.press(chip());

    expect(chip()).toBeChecked();
    expect(rowButton("Al-Kahf")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Al-Fatihah, / })).toBeNull();
    expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.ON_DEVICE_MARK)).toBeNull();
  });

  it("offline, says so and shows only the device's surahs, the filter held on", async () => {
    useQuranDownloadStore.setState({ downloaded: [YA_SIN] });
    await setOffline(true);
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);

    expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.OFFLINE)).toBeTruthy();
    expect(chip()).toBeChecked();
    expect(chip()).toBeDisabled();
    expect(rowButton("Ya-Sin")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Al-Fatihah, / })).toBeNull();
  });

  it("offers a retry and the device's surahs when the recitation fails", async () => {
    jest
      .mocked(quranReciterRegistry.resolveListenRecitation)
      .mockRejectedValueOnce(new Error("offline"));
    await renderScreen();

    expect(await screen.findByText(t("quran.listen.loadFailed.title"))).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: t("common.retry") }));
    expect(await screen.findByTestId(QURAN_LISTEN_TEST_ID.LIST)).toBeTruthy();
    expect(quranReciterRegistry.resolveListenRecitation).toHaveBeenCalledTimes(2);
  });

  it("shows the device's surahs from the failed state", async () => {
    jest
      .mocked(quranReciterRegistry.resolveListenRecitation)
      .mockRejectedValue(new Error("offline"));
    await renderScreen();

    await userEvent.press(
      await screen.findByRole("button", { name: t("quran.listen.loadFailed.showOnDevice") })
    );

    expect(screen.getByText(t("quran.listen.emptyOnDevice.title"))).toBeTruthy();
  });

  it("names the downloads running in the Downloads action", async () => {
    useQuranDownloadStore.setState({
      downloading: [`${RECITATION.id}:${AL_KAHF}`, `${RECITATION.id}:${YA_SIN}`],
    });
    await renderScreen();

    expect(
      await screen.findByRole("button", {
        name: t("a11y.quran.listen.downloadsActive", { count: 2 }),
      })
    ).toBeTruthy();
  });

  it("shows the count of downloads running beside the Downloads name", async () => {
    useQuranDownloadStore.setState({
      downloading: [`${RECITATION.id}:${AL_KAHF}`, `${RECITATION.id}:${YA_SIN}`],
    });
    await renderScreen();
    const button = await screen.findByRole("button", {
      name: t("a11y.quran.listen.downloadsActive", { count: 2 }),
    });

    expect(button).toHaveTextContent(`${t("quran.listen.downloads.title")}2`);
    expect(button).toHaveProp("accessibilityHint", t("a11y.quran.listen.downloadsHint"));
  });

  it("names Downloads alone when nothing is downloading", async () => {
    await renderScreen();
    const button = await screen.findByRole("button", {
      name: t("quran.listen.downloads.title"),
    });

    expect(button).toHaveTextContent(t("quran.listen.downloads.title"));
  });

  // A stored voice may have left the catalogue; only a resolved one saves.
  it("offers Add a surah only once the voice resolves", async () => {
    let resolve: (recitation: QuranRecitation) => void = () => {};
    jest.mocked(quranReciterRegistry.resolveListenRecitation).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      })
    );
    await renderScreen();
    await userEvent.press(
      await screen.findByRole("button", { name: t("quran.listen.saved.title") })
    );
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.SAVED_SHEET);
    expect(screen.queryByRole("button", { name: t("quran.listen.saved.add") })).toBeNull();

    await act(async () => resolve(RECITATION));
    expect(screen.getByRole("button", { name: t("quran.listen.saved.add") })).toBeTruthy();
  });

  it("opens Saved and recent from the bar", async () => {
    await renderScreen();
    const saved = await screen.findByRole("button", { name: t("quran.listen.saved.title") });

    expect(saved).toHaveProp("accessibilityHint", t("a11y.quran.listen.savedHint"));
    expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.SAVED_SHEET)).toBeNull();

    await userEvent.press(saved);

    expect(await screen.findByTestId(QURAN_LISTEN_TEST_ID.SAVED_SHEET)).toBeOnTheScreen();
  });

  it("shows where the playing surah is", async () => {
    useQuranAudioStore.setState({
      queue: {
        kind: QURAN_QUEUE_KIND.SURAH,
        surah: 1,
        fromAyah: 1,
        toAyah: 1,
        recitationId: RECITATION.id,
      },
      currentSurah: 1,
      playerState: QURAN_PLAYER_STATE.PLAYING,
      position: 12,
      duration: 60,
    });
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);

    expect(
      screen.getByText(t("quran.listen.rowState.playing", { position: "0:12", duration: "1:00" }))
    ).toBeTruthy();
    await act(async () => useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.PAUSED }));
    expect(
      screen.getByText(
        t("quran.listen.rowState.playbackPaused", { position: "0:12", duration: "1:00" })
      )
    ).toBeTruthy();
  });

  // The reader plays ayah files; their times are not the surah's.
  it("leaves the rows alone while the reader plays an ayah", async () => {
    useQuranAudioStore.setState({
      queue: {
        kind: QURAN_QUEUE_KIND.AYAH,
        surah: 1,
        fromAyah: 2,
        toAyah: 2,
        recitationId: "reader",
      },
      currentSurah: 1,
      playerState: QURAN_PLAYER_STATE.PLAYING,
      position: 3,
      duration: 9,
    });
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);

    expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.ROW_STATE)).toBeNull();
    expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.EDGE_BAR)).toBeNull();
  });

  it("lists no other recitation's saved surahs as this one's", async () => {
    useQuranDownloadStore.setState({ recitationId: "husary-mujawwad", downloaded: [YA_SIN] });
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);

    await userEvent.press(chip());

    expect(screen.queryByRole("button", { name: /^Ya-Sin, / })).toBeNull();
    expect(screen.getByText(t("quran.listen.emptyOnDevice.title"))).toBeTruthy();
  });

  // Offline from a cold start, nothing has read the saved files yet.
  it("says the device's surahs can't be listed when nothing has read them", async () => {
    useQuranDownloadStore.setState({ recitationId: null, downloaded: [] });
    jest
      .mocked(quranReciterRegistry.resolveListenRecitation)
      .mockRejectedValue(new Error("offline"));
    await setOffline(true);
    await renderScreen();

    expect(await screen.findByText(t("quran.listen.savedUnknown.title"))).toBeTruthy();
    expect(screen.queryByText(t("quran.listen.emptyOnDevice.title"))).toBeNull();
  });

  it("deletes a saved surah from its long-press actions, once confirmed", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    useQuranDownloadStore.setState({ downloaded: [AL_KAHF] });
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);

    await userEvent.type(search(), "kahf");
    await userEvent.longPress(rowButton("Al-Kahf"));
    await userEvent.press(
      await screen.findByRole("button", {
        name: t("a11y.quran.listen.deleteSurah", { name: "Al-Kahf" }),
      })
    );

    expect(store.deleteOne).not.toHaveBeenCalled();
    const [title, , buttons] = alert.mock.calls[0];
    expect(title).toBe(t("quran.listen.deleteSurah.title", { name: "Al-Kahf" }));
    await act(async () => buttons?.find((b) => b.style === "destructive")?.onPress?.());
    expect(store.deleteOne).toHaveBeenCalledWith(RECITATION, AL_KAHF);
    alert.mockRestore();
  });

  it("keeps a paused download's percent, and names none after a relaunch", async () => {
    let finish: (result: { done: boolean; resume: unknown }) => void = () => {};
    jest
      .mocked(quranAudioDownload.downloadSurahFile)
      .mockImplementation((_rec, _surah, _base, { onProgress }) => {
        onProgress?.(0.4);
        return new Promise((resolve) => {
          finish = resolve as typeof finish;
        });
      });
    jest.mocked(quranAudioDownload.pauseSurahDownload).mockImplementation(() => {
      finish({ done: false, resume: { url: "u", fileUri: "f", options: {} } });
      return true;
    });
    useQuranDownloadStore.setState({
      downloadOne: realStore.downloadOne,
      pauseOne: realStore.pauseOne,
    });
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);

    await userEvent.press(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.downloadSurahNamed", { name: "Al-Fatihah", size: "24" }),
      })
    );
    await userEvent.press(
      await screen.findByRole("button", {
        name: t("a11y.quran.listen.pauseSurahDownload", { name: "Al-Fatihah", percent: "40" }),
      })
    );
    expect(
      await screen.findByText(t("quran.listen.rowState.paused", { percent: "40" }))
    ).toBeTruthy();

    // Only the resume point is persisted.
    await act(async () => useQuranDownloadStore.setState({ progress: {} }));
    expect(screen.getByText(t("quran.listen.rowState.pausedNoPercent"))).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.resumeSurahDownloadNoPercent", { name: "Al-Fatihah" }),
      })
    ).toBeTruthy();
  });

  it("shows a tapped surah loading while the reader's queue is still loaded", async () => {
    useQuranAudioStore.setState({
      queue: {
        kind: QURAN_QUEUE_KIND.AYAH,
        surah: 2,
        fromAyah: 1,
        toAyah: 1,
        recitationId: "reader",
      },
      currentSurah: 2,
      playerState: QURAN_PLAYER_STATE.PAUSED,
    });
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);

    await userEvent.press(rowButton("Al-Fatihah"));
    await act(async () =>
      useQuranAudioStore.setState({ currentSurah: 1, playerState: QURAN_PLAYER_STATE.LOADING })
    );
    expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.ROW_STATE)).toHaveTextContent(
      t("quran.listen.loading")
    );
  });

  it("offers no delete for a surah that is not saved", async () => {
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER);

    await userEvent.longPress(rowButton("Al-Fatihah"));

    expect(await screen.findByTestId(QURAN_LISTEN_TEST_ID.ACTIONS)).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: t("a11y.quran.listen.deleteSurah", { name: "Al-Fatihah" }),
      })
    ).toBeNull();
  });

  it("asks for a reciter on a first visit, then shows the pick", async () => {
    useQuranAudioStore.setState({ listenReciterChosen: false });
    await renderScreen();

    expect(await screen.findByTestId(QURAN_LISTEN_TEST_ID.FIRST_VISIT)).toBeTruthy();
    expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.RECITER)).toBeNull();
    await userEvent.press(
      screen.getByRole("button", { name: t("quran.listen.firstVisit.action") })
    );
    await userEvent.press(
      await screen.findByRole("radio", { name: new RegExp("^Mahmoud Khalil Al-Husary") })
    );
    await act(async () => jest.advanceTimersByTime(PICK_SETTLE_MS));

    expect(useQuranAudioStore.getState()).toMatchObject({
      listenRecitationId: "husary-murattal",
      listenReciterChosen: true,
    });
    expect(await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER)).toBeTruthy();
    expect(quranAudioPlayer.playSurah).not.toHaveBeenCalled();
  });

  it("plays a surah tapped on a first visit once a reciter is chosen", async () => {
    useQuranAudioStore.setState({ listenReciterChosen: false });
    await renderScreen();
    await screen.findByTestId(QURAN_LISTEN_TEST_ID.FIRST_VISIT);

    await userEvent.type(search(), "kahf");
    await userEvent.press(rowButton("Al-Kahf"));
    expect(quranAudioPlayer.playSurah).not.toHaveBeenCalled();
    expect(
      await screen.findByText(t("quran.listen.reciterSheet.context", { name: "Al-Kahf" }))
    ).toBeTruthy();

    await userEvent.press(
      await screen.findByRole("radio", { name: new RegExp("^Mohamed Siddiq Al-Minshawi") })
    );
    await act(async () => jest.advanceTimersByTime(PICK_SETTLE_MS));
    expect(quranAudioPlayer.playSurah).toHaveBeenCalledWith(AL_KAHF);
  });

  it("opens the reciter sheet from the reciter line, the current reciter first", async () => {
    await renderScreen();
    await userEvent.press(await screen.findByTestId(QURAN_LISTEN_TEST_ID.RECITER));

    expect(await screen.findByText(t("quran.listen.reciterSheet.current"))).toBeTruthy();
    expect(
      screen.getByRole("radio", { name: new RegExp("^Mohamed Siddiq Al-Minshawi") })
    ).toBeChecked();
  });

  describe("Continue", () => {
    const listened = (...recent: ListenPlace[]) => useListenPlaceStore.setState({ recent });
    const stoppedIn = (recitationId: string, position = 760) =>
      listened(stoppedPlace(AL_KAHF, { recitationId, position, duration: 1640 }));
    const continueCard = () => screen.queryByTestId(QURAN_LISTEN_TEST_ID.CONTINUE);
    const offeredAlKahf = () =>
      screen.findByRole("button", { name: /^Continue Surah Al-Kahf from 12 minutes 40 seconds, / });

    it("resumes a stopped surah where it stopped, in the voice it played in", async () => {
      jest
        .mocked(quranReciterRegistry.reciterOf)
        .mockImplementation(async (id) => (id === HUSARY_VOICE.id ? HUSARY : MINSHAWI));
      stoppedIn(HUSARY_VOICE.id);
      await renderScreen();

      const card = await screen.findByTestId(QURAN_LISTEN_TEST_ID.CONTINUE);
      expect(screen.getByText(/^Mahmoud Khalil Al-Husary · /)).toBeTruthy();
      expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.CONTINUE_TIME)).toHaveTextContent(
        "· from 12:40"
      );
      expect(card).toHaveProp("accessibilityHint", t("a11y.quran.listen.continueHint"));
      await userEvent.press(card);
      expect(quranAudioPlayer.playSurah).toHaveBeenCalledWith(AL_KAHF, HUSARY_VOICE, 760);
      expect(controlProblems()).toEqual([]);
    });

    it("is not offered for a surah barely started", async () => {
      stoppedIn(RECITATION.id, 4);
      await renderScreen();
      await screen.findByRole("button", { name: /^Reciter: / });

      expect(continueCard()).toBeNull();
    });

    it("is not offered for a surah that played to its end", async () => {
      listened(finishedPlace(AL_KAHF));
      await renderScreen();
      await screen.findByRole("button", { name: /^Reciter: / });

      expect(continueCard()).toBeNull();
    });

    it("hides while its surah is in the player", async () => {
      stoppedIn(RECITATION.id);
      useQuranAudioStore.setState({
        currentSurah: AL_KAHF,
        playerState: QURAN_PLAYER_STATE.PAUSED,
        queue: {
          kind: QURAN_QUEUE_KIND.SURAH,
          surah: AL_KAHF,
          fromAyah: 1,
          toAyah: 1,
          recitationId: RECITATION.id,
        },
      });
      await renderScreen();
      await screen.findByRole("button", { name: /^Reciter: / });

      expect(continueCard()).toBeNull();
    });

    it.each(LISTEN_WINDOWS)(
      "is offered once, beside the list where it fits: %j",
      async (window, panes) => {
        await setWindow(window);
        stoppedIn(RECITATION.id);
        await renderScreen();

        const card = await screen.findByTestId(QURAN_LISTEN_TEST_ID.CONTINUE);
        const pane = panes === PANES.TWO ? PANE_PART.END : PANE_PART.START;
        expect(within(screen.getByTestId(pane)).getByTestId(QURAN_LISTEN_TEST_ID.CONTINUE)).toBe(
          card
        );
        await userEvent.press(card);
        expect(quranAudioPlayer.playSurah).toHaveBeenCalledWith(AL_KAHF, RECITATION, 760);
      }
    );

    it("gives its place beside the list to the player", async () => {
      await setWindow(WINDOWS.ipad11);
      listened(stoppedPlace(YA_SIN, { position: 300 }));
      await renderScreen();
      expect(await screen.findByTestId(QURAN_LISTEN_TEST_ID.CONTINUE)).toBeTruthy();

      await act(async () => startPlayback());
      expect(continueCard()).toBeNull();
      expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.SAVED_RECENT)).toBeOnTheScreen();
    });

    it("offline, shows only a surah saved on this device", async () => {
      await setOffline(true);
      stoppedIn(RECITATION.id);
      await renderScreen();
      await screen.findByRole("button", { name: /^Reciter: / });
      expect(continueCard()).toBeNull();

      jest.mocked(quranAudioDownload.getSurahFilePath).mockReturnValue("file:///18.mp3");
      await act(async () => useQuranDownloadStore.setState({ revision: 1 }));
      expect(await screen.findByTestId(QURAN_LISTEN_TEST_ID.CONTINUE)).toBeTruthy();
    });

    it("offers the next surah when the latest was barely started", async () => {
      listened(
        stoppedPlace(YA_SIN, { position: 0.4 }),
        stoppedPlace(AL_KAHF, { position: 760, duration: 1640 })
      );
      await renderScreen();

      expect(await offeredAlKahf()).toBeTruthy();
    });

    it("offers the next surah when the latest one's reciter is gone", async () => {
      jest
        .mocked(quranReciterRegistry.getRecitationById)
        .mockImplementation(async (id) => (id === "removed-voice" ? null : RECITATION));
      listened(
        stoppedPlace(YA_SIN, { recitationId: "removed-voice", position: 300 }),
        stoppedPlace(AL_KAHF, { position: 760, duration: 1640 })
      );
      await renderScreen();

      expect(await offeredAlKahf()).toBeTruthy();
    });

    it("offline, offers the next surah when the latest is not saved here", async () => {
      await setOffline(true);
      jest
        .mocked(quranAudioDownload.getSurahFilePath)
        .mockImplementation((_id, surah) => (surah === AL_KAHF ? "file:///18.mp3" : null));
      listened(
        stoppedPlace(YA_SIN, { position: 300 }),
        stoppedPlace(AL_KAHF, { position: 760, duration: 1640 })
      );
      await renderScreen();

      expect(await offeredAlKahf()).toBeTruthy();
    });

    it("keeps the list and the last card while a new voice is read", async () => {
      stoppedIn(RECITATION.id);
      await renderScreen();
      expect(await offeredAlKahf()).toBeTruthy();

      let readVoice: () => void = () => {};
      jest.mocked(quranReciterRegistry.fetchReciters).mockReturnValue(
        new Promise((resolve) => {
          readVoice = () => resolve([MINSHAWI, HUSARY]);
        })
      );
      await act(async () =>
        useListenPlaceStore
          .getState()
          .record(stoppedPlace(YA_SIN, { recitationId: HUSARY_VOICE.id, position: 300 }))
      );
      expect(rowButton("Al-Fatihah")).toBeTruthy();
      expect(await offeredAlKahf()).toBeTruthy();

      await act(async () => readVoice());
      expect(
        await screen.findByRole("button", { name: /^Continue Surah Ya-Sin from 5 minutes, / })
      ).toBeTruthy();
      expect(rowButton("Al-Fatihah")).toBeTruthy();
    });
  });
});
