import { act, screen, userEvent, within } from "@testing-library/react-native";

import { ReciterSheet } from "@/components/quran/listen/ReciterSheet";
import { RECITER_PICK_CLOSE_MS } from "@/constants/QuranListen";
import i18n from "@/localization/i18n";
import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { controlProblems } from "@/test-helpers/controls";
import { resetOffline, setOffline } from "@/test-helpers/offlineMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { QURAN_GRANULARITY, type QuranRecitation, type QuranReciter } from "@/types/quran-audio";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("@/hooks/useIsOffline", () => jest.requireActual("@/test-helpers/offlineMock"));
jest.mock("@/services/quran-audio/quranAudioDownload", () => ({
  quranAudioDownload: { downloadedSurahs: jest.fn(() => []) },
}));
jest.mock("@/services/quran-audio/quranReciterRegistry", () => ({
  quranReciterRegistry: {
    listenReciters: jest.fn(),
    resolveListenRecitation: jest.fn(),
    localizedName: jest.fn((r: QuranReciter) => r.nameEnglish),
  },
}));

const t = i18n.t.bind(i18n);

const rec = (id: string, style: string): QuranRecitation => ({
  id,
  style,
  riwayah: "hafs",
  granularity: QURAN_GRANULARITY.SURAH,
  basePath: `audio/${id}/`,
  fileFormat: "mp3",
  ayahCount: 6236,
  bytesApprox: 0,
  published: true,
});

const person = (
  id: string,
  nameEnglish: string,
  recitations: QuranRecitation[],
  nameArabic = nameEnglish
) => ({
  id,
  nameArabic,
  nameEnglish,
  recitations,
});

const MINSHAWI = person("minshawi", "Mohamed Siddiq Al-Minshawi", [
  rec("minshawi-murattal", "Murattal"),
  rec("minshawi-mujawwad", "Mujawwad"),
]);
const AFASY = person("afasy", "Mishary Alafasy", [rec("afasy-murattal", "Murattal")]);
const ABDUL_BASIT = person("abdulbasit", "Abdul Basit", [rec("abdulbasit-mujawwad", "Mujawwad")]);

/** Saved surahs per recitation id. */
let saved: Record<string, number> = {};

const renderSheet = async (props: Partial<Parameters<typeof ReciterSheet>[0]> = {}) => {
  const handlers = { onClose: jest.fn(), onPicked: jest.fn() };
  await renderWithTheme(<ReciterSheet isOpen {...handlers} {...props} />);
  return handlers;
};

const option = (name: string) => screen.getByRole("radio", { name: new RegExp(`^${name}`) });
const names = () =>
  screen.getAllByText(/Minshawi|Alafasy|Abdul Basit/).map((node) => node.props.children as string);

describe("ReciterSheet", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetOffline();
    saved = {};
    jest
      .mocked(quranAudioDownload.downloadedSurahs)
      .mockImplementation((id: string) => Array.from({ length: saved[id] ?? 0 }, (_, i) => i + 1));
    jest
      .mocked(quranReciterRegistry.listenReciters)
      .mockResolvedValue([MINSHAWI, AFASY, ABDUL_BASIT]);
    jest
      .mocked(quranReciterRegistry.resolveListenRecitation)
      .mockResolvedValue(MINSHAWI.recitations[0]);
    useQuranAudioStore.setState({
      listenRecitationId: "minshawi-murattal",
      listenReciterChosen: true,
    });
  });

  it("puts the current reciter first, then the rest by name", async () => {
    await renderSheet();

    expect(await screen.findByText(t("quran.listen.reciterSheet.current"))).toBeTruthy();
    expect(names()).toEqual(["Mohamed Siddiq Al-Minshawi", "Abdul Basit", "Mishary Alafasy"]);
    // The scrim fills the screen; under jest it has no frame to measure.
    const scrim = `${t("a11y.dismiss")}: under 44pt`;
    expect(controlProblems().filter((problem) => problem !== scrim)).toEqual([]);
  });

  it("names a style on screen only when it is not Murattal, and always aloud", async () => {
    await renderSheet();
    await screen.findByText(t("quran.listen.reciterSheet.all"));

    expect(
      within(option("Mishary Alafasy")).queryByText(t("quran.listen.style.murattal"))
    ).toBeNull();
    expect(within(option("Abdul Basit")).getByText(t("quran.listen.style.mujawwad"))).toBeTruthy();
    expect(option("Mishary Alafasy").props.accessibilityLabel).toBe(
      t("a11y.join", { first: "Mishary Alafasy", second: t("quran.listen.style.murattal") })
    );
  });

  it("offers each style of a reciter who has more than one, the current one checked", async () => {
    await renderSheet();
    await screen.findByText(t("quran.listen.reciterSheet.all"));

    expect(
      screen.getByLabelText(
        t("a11y.quran.listen.reciterStyles", { name: "Mohamed Siddiq Al-Minshawi" })
      )
    ).toBeTruthy();
    expect(screen.getByRole("radio", { name: t("quran.listen.style.murattal") })).toBeChecked();
    expect(screen.getByRole("radio", { name: t("quran.listen.style.mujawwad") })).not.toBeChecked();
  });

  it("checks no reciter on a first visit and names the surah that waits", async () => {
    useQuranAudioStore.setState({ listenReciterChosen: false });
    await renderSheet({ contextSurah: 18 });

    expect(
      await screen.findByText(t("quran.listen.reciterSheet.context", { name: "Al-Kahf" }))
    ).toBeTruthy();
    expect(screen.queryByText(t("quran.listen.reciterSheet.current"))).toBeNull();
    expect(screen.queryAllByRole("radio", { checked: true })).toEqual([]);
  });

  it("finds a reciter in either script, and says how many", async () => {
    await renderSheet();
    await screen.findByText(t("quran.listen.reciterSheet.all"));

    await userEvent.type(screen.getByLabelText(t("a11y.quran.listen.searchReciters")), "alafasy");
    expect(screen.getByText(t("quran.listen.reciterSheet.found", { count: 1 }))).toBeTruthy();
    expect(names()).toEqual(["Mishary Alafasy"]);

    await userEvent.type(screen.getByLabelText(t("a11y.quran.listen.searchReciters")), "zzz");
    expect(screen.getByText(t("quran.listen.reciterSheet.noMatch.title"))).toBeTruthy();
  });

  it("offline, holds back the reciters with nothing on the device", async () => {
    saved = { "afasy-murattal": 3 };
    await setOffline(true);
    await renderSheet();
    await screen.findByText(t("quran.listen.reciterSheet.all"));

    expect(option("Abdul Basit")).toBeDisabled();
    expect(option("Abdul Basit").props.accessibilityLabel).toContain(
      t("quran.listen.reciterSheet.needsConnection")
    );
    expect(option("Mishary Alafasy")).toBeEnabled();
    expect(screen.getByText(t("quran.listen.reciterSheet.onDevice", { count: 3 }))).toBeTruthy();
  });

  it("notes that other voices' downloads stay, only when the current reciter has some", async () => {
    await renderSheet();
    await screen.findByText(t("quran.listen.reciterSheet.all"));
    expect(screen.queryByText(t("quran.listen.reciterSheet.foot"))).toBeNull();

    await screen.unmount();
    saved = { "minshawi-mujawwad": 2 };
    await renderSheet();
    expect(await screen.findByText(t("quran.listen.reciterSheet.foot"))).toBeTruthy();
  });

  it("keeps a pick and closes once the check has moved", async () => {
    jest.useFakeTimers();
    const { onClose, onPicked } = await renderSheet();
    await act(async () => {});

    await userEvent.press(option("Mishary Alafasy"));
    expect(useQuranAudioStore.getState().listenRecitationId).toBe("afasy-murattal");
    expect(option("Mishary Alafasy")).toBeChecked();
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => jest.advanceTimersByTime(RECITER_PICK_CLOSE_MS));
    expect(onClose).toHaveBeenCalled();
    expect(onPicked).toHaveBeenCalledWith("afasy-murattal");
    jest.useRealTimers();
  });

  it("holds the sections still while a pick closes the sheet", async () => {
    jest.useFakeTimers();
    const all = [MINSHAWI, AFASY, ABDUL_BASIT].flatMap((r) => r.recitations);
    jest
      .mocked(quranReciterRegistry.resolveListenRecitation)
      .mockImplementation(async (id) => all.find((r) => r.id === id) ?? null);
    await renderSheet();
    await act(async () => {});

    await userEvent.press(option("Mishary Alafasy"));
    await act(async () => {});
    expect(names()).toEqual(["Mohamed Siddiq Al-Minshawi", "Abdul Basit", "Mishary Alafasy"]);
    expect(option("Mishary Alafasy")).toBeChecked();
    jest.useRealTimers();
  });

  it("on a first visit, a pick adds no current section", async () => {
    jest.useFakeTimers();
    useQuranAudioStore.setState({ listenReciterChosen: false });
    await renderSheet();
    await act(async () => {});

    await userEvent.press(option("Mishary Alafasy"));
    await act(async () => {});
    expect(screen.queryByText(t("quran.listen.reciterSheet.current"))).toBeNull();
    jest.useRealTimers();
  });

  it("keeps the search results while a pick closes the sheet", async () => {
    jest.useFakeTimers();
    await renderSheet();
    await act(async () => {});

    await userEvent.type(screen.getByLabelText(t("a11y.quran.listen.searchReciters")), "alafasy");
    await userEvent.press(option("Mishary Alafasy"));
    expect(names()).toEqual(["Mishary Alafasy"]);
    jest.useRealTimers();
  });

  it("still hands on a pick when the sheet is closed before it settles", async () => {
    jest.useFakeTimers();
    const { onClose, onPicked } = await renderSheet();
    await act(async () => {});

    await userEvent.press(option("Mishary Alafasy"));
    await userEvent.press(screen.getByRole("button", { name: t("common.close") }));
    expect(onClose).toHaveBeenCalled();
    expect(onPicked).toHaveBeenCalledWith("afasy-murattal");

    await act(async () => jest.advanceTimersByTime(RECITER_PICK_CLOSE_MS));
    expect(onPicked).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it.each([
    ["احمد", "Ahmed Al-Ajamy"],
    ["الحصرى", "Mahmoud Al-Husary"],
    ["الحُصري", "Mahmoud Al-Husary"],
  ])("finds %s in an Arabic name however it is spelled", async (typed, english) => {
    jest
      .mocked(quranReciterRegistry.listenReciters)
      .mockResolvedValue([
        person("ajamy", "Ahmed Al-Ajamy", [rec("ajamy-murattal", "Murattal")], "أحمد العجمي"),
        person(
          "husary",
          "Mahmoud Al-Husary",
          [rec("husary-murattal", "Murattal")],
          "محمود خليل الحصري"
        ),
      ]);
    await renderSheet();
    await screen.findByText(t("quran.listen.reciterSheet.all"));

    await userEvent.type(screen.getByLabelText(t("a11y.quran.listen.searchReciters")), typed);
    expect(screen.getByText(t("quran.listen.reciterSheet.found", { count: 1 }))).toBeTruthy();
    expect(screen.getByText(english)).toBeTruthy();
  });

  it("offers a retry when the reciters can't be read", async () => {
    jest.mocked(quranReciterRegistry.listenReciters).mockRejectedValueOnce(new Error("offline"));
    await renderSheet();

    await userEvent.press(await screen.findByRole("button", { name: t("common.retry") }));
    expect(await screen.findByText(t("quran.listen.reciterSheet.all"))).toBeTruthy();
    expect(quranReciterRegistry.listenReciters).toHaveBeenCalledTimes(2);
  });
});
