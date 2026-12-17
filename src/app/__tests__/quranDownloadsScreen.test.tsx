// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import QuranDownloads from "@/app/quran-listen/downloads";
import { Alert } from "react-native";
import type { DownloadPauseState } from "expo-file-system";
import { act, userEvent } from "@testing-library/react-native";
import { renderRouter, screen, within } from "expo-router/testing-library";

import { PANE_PART } from "@/components/ui/pane-pair";
import { AUDIO_PLAYER_PART, AUDIO_PLAYER_STATE } from "@/constants/AudioPlayer";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PANES } from "@/constants/Panes";
import { QURAN_LISTEN_TEST_ID } from "@/constants/QuranListen";
import { AppLocale } from "@/enums/app";
import { useSpendsMobileData } from "@/hooks/useSpendsMobileData";
import i18n from "@/localization/i18n";
import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { downloadKey, useQuranDownloadStore } from "@/stores/quranDownload";
import { usePreferencesStore } from "@/stores/preferences";
import { liveView } from "@/test-helpers/audioPlayerView";
import { PHONE, setWindow, WINDOWS } from "@/test-helpers/window";
import type { AudioPlayerView } from "@/types/audioPlayer";
import { controlProblems } from "@/test-helpers/controls";
import { later } from "@/test-helpers/promises";
import { escapeForRegExp } from "@/test-helpers/routeTree";
import { ThemeProvider } from "@/test-helpers/theme";
import { QURAN_GRANULARITY, type QuranRecitation } from "@/types/quran-audio";
import { formatFileSizeLocale } from "@/utils/number";
import { recitationStyleKey, spokenSize } from "@/utils/quranListen";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
const mockPlayer: { view: AudioPlayerView | null } = { view: null };
jest.mock("@/hooks/useAudioPlayerView", () => ({ useAudioPlayerView: () => mockPlayer.view }));
jest.mock("@/hooks/useSpendsMobileData", () => ({ useSpendsMobileData: jest.fn(() => false) }));
jest.mock("@/hooks/useIsOffline", () => ({ useIsOffline: jest.fn(() => false) }));
jest.mock("expo-file-system", () => ({
  Directory: class {},
  File: class {},
  Paths: { document: "", cache: "", availableDiskSpace: 18 * 1024 ** 3 },
}));
jest.mock("@/services/quran-audio/quranAudioDownload", () => ({
  quranAudioDownload: { savedSurahs: jest.fn(() => []) },
}));
jest.mock("@/services/quran-audio/quranReciterRegistry", () => ({
  quranReciterRegistry: {
    resolveListenRecitation: jest.fn(),
    listenReciters: jest.fn(),
    localizedName: jest.fn((r: { nameEnglish: string }) => r.nameEnglish),
  },
}));

const t = i18n.t.bind(i18n);
const mockPaths: { availableDiskSpace: number } = jest.requireMock("expo-file-system").Paths;
const MB = 1024 * 1024;
const RESUME = { url: "https://cdn/16.mp3", fileUri: "file:///16.part" } as DownloadPauseState;
const SIZE = 24 * MB;
const { route: ROUTE, href: HREF } = BACK_DESTINATION.QURAN_DOWNLOADS;

const rec = (id: string, style: string): QuranRecitation => ({
  id,
  style,
  riwayah: "hafs",
  granularity: QURAN_GRANULARITY.SURAH,
  basePath: `audio/${id}/`,
  fileFormat: "mp3",
  ayahCount: 6236,
  bytesApprox: 0,
  surahBytes: Array.from({ length: 114 }, () => SIZE),
  published: true,
});
const MINSHAWI = rec("minshawi-murattal", "Murattal");
const HUSARY = rec("husary-mujawwad", "Mujawwad");
const RECITERS = [
  { id: "minshawi", nameArabic: "المنشاوي", nameEnglish: "Al-Minshawi", recitations: [MINSHAWI] },
  { id: "husary", nameArabic: "الحصري", nameEnglish: "Al-Husary", recitations: [HUSARY] },
];

const store = {
  downloadOne: jest.fn(),
  pauseOne: jest.fn(),
  deleteOne: jest.fn(),
  downloadAll: jest.fn(),
  pauseAll: jest.fn(),
  cancelAll: jest.fn(),
  deleteAll: jest.fn(),
};

/** Surahs saved per recitation id. */
const saved = (map: Record<string, number[]>) =>
  jest
    .mocked(quranAudioDownload.savedSurahs)
    .mockImplementation((id: string) => (map[id] ?? []).map((surah) => ({ surah, bytes: SIZE })));

const renderScreen = () =>
  renderRouter(
    { [ROUTE]: () => <QuranDownloads /> },
    {
      initialUrl: HREF,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

const size = (bytes: number) => formatFileSizeLocale(bytes, t);
/** A voice as the screen names it: the reciter, then the style. */
const voiceOf = (name: string, recitation: QuranRecitation) =>
  t("quran.listen.downloads.voice", {
    name,
    style: t(recitationStyleKey(recitation.style), recitation.style),
  });
const MINSHAWI_VOICE = voiceOf("Al-Minshawi", MINSHAWI);
const HUSARY_VOICE = voiceOf("Al-Husary", HUSARY);
/** Matches a spoken label that says `text` anywhere in it. */
const saying = (text: string) => new RegExp(escapeForRegExp(text));

const turned = ({ width, height }: { width: number; height: number }) => ({
  width: height,
  height: width,
});
const DOWNLOADS_WINDOWS = [
  [PHONE, PANES.ONE],
  [WINDOWS.duoInner, PANES.ONE],
  [turned(WINDOWS.duoInner), PANES.TWO],
  [WINDOWS.ipad11, PANES.TWO],
  [turned(WINDOWS.ipad11), PANES.TWO],
  [WINDOWS.ipad11Half, PANES.ONE],
  [WINDOWS.ipad13Half, PANES.ONE],
  [WINDOWS.freeForm, PANES.TWO],
] as const;

describe("Quran Listening downloads", () => {
  beforeAll(() => usePreferencesStore.setState({ useWesternNumerals: true }));
  afterEach(async () => {
    mockPlayer.view = null;
    await setWindow(PHONE);
  });

  it.each(DOWNLOADS_WINDOWS)("places the active player at %j", async (window, panes) => {
    await setWindow(window);
    mockPlayer.view = liveView(AUDIO_PLAYER_STATE.PLAYING);
    await renderScreen();

    const listPane = within(screen.getByTestId(PANE_PART.START));
    expect(
      listPane.getByRole("header", { name: t("quran.listen.downloads.title") })
    ).toBeOnTheScreen();
    if (panes === PANES.TWO) {
      expect(
        within(screen.getByTestId(PANE_PART.END)).getByTestId(AUDIO_PLAYER_PART.PLAY)
      ).toBeOnTheScreen();
      expect(screen.queryByTestId(AUDIO_PLAYER_PART.BAR)).toBeNull();
    } else {
      expect(screen.queryByTestId(PANE_PART.END)).toBeNull();
      expect(listPane.getByTestId(AUDIO_PLAYER_PART.BAR)).toBeOnTheScreen();
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useSpendsMobileData).mockReturnValue(false);
    jest.mocked(quranReciterRegistry.listenReciters).mockResolvedValue(RECITERS);
    jest.mocked(quranReciterRegistry.resolveListenRecitation).mockResolvedValue(MINSHAWI);
    useQuranAudioStore.setState({ listenRecitationId: MINSHAWI.id });
    useQuranDownloadStore.setState({
      ...store,
      downloading: [],
      queued: [],
      failed: {},
      wifiOnly: {},
      networkHoldsWifiOnly: false,
      progress: {},
      resumeStates: {},
      allActive: false,
      batchRecitationId: null,
      allDone: 0,
      allTotal: 0,
      revision: 0,
    });
    saved({});
    mockPaths.availableDiskSpace = 18 * 1024 ** 3;
  });

  it("says the space used and the count, grouped per recitation", async () => {
    saved({ [MINSHAWI.id]: [1, 18], [HUSARY.id]: [36] });
    await renderScreen();

    expect(await screen.findByText(size(3 * SIZE))).toBeTruthy();
    expect(screen.getByText(t("quran.listen.surahsOnDevice", { count: 3 }))).toBeTruthy();
    expect(
      screen.getByText(t("quran.listen.downloads.freeSpace", { size: size(18 * 1024 ** 3) }))
    ).toBeTruthy();
    // The current voice is named on the Download all card and on its group.
    expect(screen.getAllByText("Al-Minshawi · " + t("quran.listen.style.murattal"))).toHaveLength(
      2
    );
    expect(screen.getByText("Al-Husary · " + t("quran.listen.style.mujawwad"))).toBeTruthy();
    expect(controlProblems()).toEqual([]);
  });

  it("says what is left and downloads the rest of the current voice", async () => {
    saved({ [MINSHAWI.id]: [1] });
    await renderScreen();

    expect(
      await screen.findByText(
        t("quran.listen.downloads.left", { left: size(113 * SIZE), total: size(114 * SIZE) })
      )
    ).toBeTruthy();
    await userEvent.press(
      screen.getByRole("button", { name: t("quran.listen.downloads.downloadRest") })
    );
    const surahs = store.downloadAll.mock.calls[0][1] as number[];
    expect(store.downloadAll.mock.calls[0][0]).toBe(MINSHAWI);
    expect(surahs).toHaveLength(113);
    expect(surahs).not.toContain(1);
  });

  it("on mobile data, asks before downloading all", async () => {
    jest.mocked(useSpendsMobileData).mockReturnValue(true);
    await renderScreen();

    await userEvent.press(
      await screen.findByRole("button", {
        name: t("quran.listen.downloads.downloadAllSize", { size: spokenSize(t, 114 * SIZE) }),
      })
    );
    expect(store.downloadAll).not.toHaveBeenCalled();
    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.cellular.now") }));
    expect(store.downloadAll).toHaveBeenCalledWith(MINSHAWI, expect.any(Array), {
      waitForWifi: false,
    });
  });

  it("while downloading all, shows the position and pauses or cancels it", async () => {
    useQuranDownloadStore.setState({ allActive: true, allDone: 14, allTotal: 114 });
    await renderScreen();

    expect(
      await screen.findByText(t("quran.listen.downloads.position", { current: 15, total: 114 }))
    ).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: t("a11y.quran.listen.pauseAll") }));
    expect(store.pauseAll).toHaveBeenCalled();
    await userEvent.press(screen.getByRole("button", { name: t("a11y.quran.listen.cancelAll") }));
    expect(store.cancelAll).toHaveBeenCalled();
  });

  it("lists running, waiting and failed surahs under Downloading", async () => {
    useQuranDownloadStore.setState({
      downloading: [`${MINSHAWI.id}:3`],
      progress: { [`${MINSHAWI.id}:3`]: 0.42 },
      queued: [`${MINSHAWI.id}:4`],
      failed: { [`${MINSHAWI.id}:16`]: true },
    });
    await renderScreen();

    expect(await screen.findByText(t("quran.listen.downloads.downloadingGroup"))).toBeTruthy();
    expect(
      screen.getByText(t("quran.listen.rowState.downloading", { percent: "42" }))
    ).toBeTruthy();
    expect(screen.getByText(t("quran.listen.rowState.waiting"))).toBeTruthy();
    await userEvent.press(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.retrySurahDownload", { name: "An-Nahl" }),
      })
    );
    expect(store.downloadOne).toHaveBeenCalledWith(MINSHAWI, 16, { waitForWifi: true });
  });

  it("names the reciter on each transfer when more than one is downloading", async () => {
    // A failed and a paused surah are transfers too.
    useQuranDownloadStore.setState({
      failed: { [downloadKey(MINSHAWI.id, 16)]: true },
      resumeStates: { [downloadKey(HUSARY.id, 36)]: RESUME },
    });
    await renderScreen();

    expect(await screen.findByText(HUSARY_VOICE)).toBeTruthy();
    // The Download all card names the current voice too.
    expect(screen.getAllByText(MINSHAWI_VOICE)).toHaveLength(2);
    expect(screen.getByLabelText(saying(HUSARY_VOICE))).toBeTruthy();
    expect(screen.getAllByLabelText(saying(MINSHAWI_VOICE))).toHaveLength(1);
  });

  it("shows a Wi-Fi-only surah as waiting for Wi-Fi only while the network holds it", async () => {
    useQuranDownloadStore.setState({
      downloading: [downloadKey(HUSARY.id, 36)],
      queued: [downloadKey(HUSARY.id, 18)],
      wifiOnly: { [downloadKey(HUSARY.id, 36)]: true, [downloadKey(HUSARY.id, 18)]: true },
      networkHoldsWifiOnly: false,
    });
    await renderScreen();

    expect(await screen.findByText(t("quran.listen.rowState.waiting"))).toBeTruthy();
    expect(screen.queryByText(t("quran.listen.rowState.waitingWifi"))).toBeNull();

    await act(() => useQuranDownloadStore.setState({ networkHoldsWifiOnly: true }));
    expect(screen.getByText(t("quran.listen.rowState.waitingWifi"))).toBeTruthy();
    expect(screen.queryByText(t("quran.listen.rowState.waiting"))).toBeNull();
  });

  it("leaves the reciter off the transfers when only one is downloading", async () => {
    useQuranDownloadStore.setState({
      downloading: [downloadKey(HUSARY.id, 36)],
      queued: [downloadKey(HUSARY.id, 18), downloadKey(HUSARY.id, 2)],
      wifiOnly: { [downloadKey(HUSARY.id, 2)]: true },
      failed: { [downloadKey(HUSARY.id, 5)]: true },
      resumeStates: { [downloadKey(HUSARY.id, 7)]: RESUME },
    });
    await renderScreen();

    expect(await screen.findByText(t("quran.listen.downloads.downloadingGroup"))).toBeTruthy();
    expect(screen.queryByText(HUSARY_VOICE)).toBeNull();
    expect(screen.queryByLabelText(saying(HUSARY_VOICE))).toBeNull();
  });

  it("deletes one surah once confirmed", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    saved({ [HUSARY.id]: [36] });
    await renderScreen();

    await userEvent.press(
      await screen.findByRole("button", {
        name: new RegExp(`^${t("a11y.quran.listen.deleteSurah", { name: "Ya-Sin" })}`),
      })
    );
    expect(store.deleteOne).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2] ?? [];
    buttons.find((b) => b.style === "destructive")?.onPress?.();
    expect(store.deleteOne).toHaveBeenCalledWith(HUSARY, 36);
    alert.mockRestore();
  });

  it("deletes every download after a confirm", async () => {
    saved({ [MINSHAWI.id]: [1], [HUSARY.id]: [36] });
    await renderScreen();

    await userEvent.press(
      await screen.findByRole("button", { name: t("quran.listen.downloads.deleteAll") })
    );
    expect(
      screen.getByText(
        t("quran.listen.downloads.deleteAllBody", { count: 2, size: size(2 * SIZE) })
      )
    ).toBeTruthy();
    await userEvent.press(
      screen.getByRole("button", { name: t("quran.listen.downloads.deleteConfirm") })
    );
    expect(store.deleteAll).toHaveBeenCalledWith(MINSHAWI);
    expect(store.deleteAll).toHaveBeenCalledWith(HUSARY);
  });

  it("discards a paused or failed transfer", async () => {
    useQuranDownloadStore.setState({
      resumeStates: { [`${MINSHAWI.id}:16`]: RESUME },
      failed: { [`${HUSARY.id}:36`]: true },
    });
    await renderScreen();

    await userEvent.press(
      await screen.findByRole("button", {
        name: t("a11y.quran.listen.discardSurahDownload", { name: "An-Nahl" }),
      })
    );
    expect(store.deleteOne).toHaveBeenCalledWith(MINSHAWI, 16);
    await userEvent.press(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.discardSurahDownload", { name: "Ya-Sin" }),
      })
    );
    expect(store.deleteOne).toHaveBeenCalledWith(HUSARY, 36);
  });

  it("while downloading all, names the voice that started it", async () => {
    useQuranDownloadStore.setState({
      allActive: true,
      batchRecitationId: HUSARY.id,
      allDone: 1,
      allTotal: 114,
    });
    await renderScreen();

    const card = await screen.findByTestId(QURAN_LISTEN_TEST_ID.DOWNLOAD_ALL);
    expect(within(card).getByText("Al-Husary · " + t("quran.listen.style.mujawwad"))).toBeTruthy();
  });

  it("Delete all also clears a voice that has only transfers", async () => {
    saved({ [MINSHAWI.id]: [1] });
    useQuranDownloadStore.setState({ resumeStates: { [`${HUSARY.id}:36`]: RESUME } });
    await renderScreen();

    await userEvent.press(
      await screen.findByRole("button", { name: t("quran.listen.downloads.deleteAll") })
    );
    await userEvent.press(
      screen.getByRole("button", { name: t("quran.listen.downloads.deleteConfirm") })
    );
    expect(store.deleteAll).toHaveBeenCalledWith(MINSHAWI);
    expect(store.deleteAll).toHaveBeenCalledWith(HUSARY);
  });

  it("hides the free space when the phone does not report it", async () => {
    mockPaths.availableDiskSpace = 0;
    saved({ [MINSHAWI.id]: [1] });
    await renderScreen();

    expect(await screen.findByText(t("quran.listen.surahsOnDevice", { count: 1 }))).toBeTruthy();
    expect(screen.queryByText(t("quran.listen.downloads.freeSpace", { size: size(0) }))).toBeNull();
  });

  it("names Download all without a size when the sizes are unknown", async () => {
    jest
      .mocked(quranReciterRegistry.resolveListenRecitation)
      .mockResolvedValue({ ...MINSHAWI, surahBytes: [] });
    await renderScreen();

    expect(
      await screen.findByRole("button", { name: t("quran.listen.downloads.allTitle") })
    ).toBeTruthy();
  });

  it("when the reciters can't load, says so instead of nothing saved", async () => {
    jest.mocked(quranReciterRegistry.listenReciters).mockResolvedValue([]);
    useQuranDownloadStore.setState({ downloading: [`${MINSHAWI.id}:3`] });
    await renderScreen();

    expect(await screen.findByText(t("quran.listen.savedUnknown.title"))).toBeTruthy();
    expect(screen.queryByText(t("quran.listen.emptyOnDevice.title"))).toBeNull();
  });

  it("keeps the saved list when a later load of the reciters fails", async () => {
    saved({ [HUSARY.id]: [36] });
    await renderScreen();
    expect(await screen.findByText(t("quran.listen.downloads.deleteAll"))).toBeTruthy();

    jest.mocked(quranReciterRegistry.listenReciters).mockRejectedValue(new Error("offline"));
    await act(() => i18n.changeLanguage(AppLocale.AR));

    expect(screen.queryByText(t("quran.listen.savedUnknown.title"))).toBeNull();
    expect(screen.getByText(t("quran.listen.downloads.deleteAll"))).toBeTruthy();
    await act(() => i18n.changeLanguage(AppLocale.EN));
  });

  // One manifest request: the chosen voice is resolved once the list is cached.
  it("loads the reciters before resolving the chosen voice", async () => {
    const reciters = later<typeof RECITERS>();
    jest
      .mocked(quranReciterRegistry.listenReciters)
      .mockReturnValue(reciters.promise as ReturnType<typeof quranReciterRegistry.listenReciters>);
    await renderScreen();

    expect(quranReciterRegistry.resolveListenRecitation).not.toHaveBeenCalled();
    await act(async () => reciters.release(RECITERS));
    expect(quranReciterRegistry.resolveListenRecitation).toHaveBeenCalledWith(MINSHAWI.id);
  });

  it("with nothing saved, says what to do", async () => {
    await renderScreen();

    expect(await screen.findByText(t("quran.listen.emptyOnDevice.title"))).toBeTruthy();
    expect(screen.queryByText(t("quran.listen.downloads.deleteAll"))).toBeNull();
    expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.DOWNLOAD_ALL)).toBeTruthy();
  });
});
