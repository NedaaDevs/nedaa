import { Alert } from "react-native";
import { act, screen, userEvent, within } from "@testing-library/react-native";

import { SavedSheet } from "@/components/quran/listen/SavedSheet";
import { QURAN_LISTEN_ROW_ACTION, QURAN_LISTEN_TEST_ID } from "@/constants/QuranListen";
import i18n from "@/localization/i18n";
import { useListenVoices } from "@/services/quran-audio/listenVoices";
import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useListenPlaceStore } from "@/stores/quranListenPlace";
import { useListenSavedStore } from "@/stores/quranListenSaved";
import { controlProblems } from "@/test-helpers/controls";
import { finishedPlace, LISTEN_VOICE, listenVoice, stoppedPlace } from "@/test-helpers/listenPlace";
import { resetOffline, setOffline } from "@/test-helpers/offlineMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { localizedSurahName } from "@/utils/surahName";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("@/hooks/useIsOffline", () => jest.requireActual("@/test-helpers/offlineMock"));
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({
  quranAudioPlayer: { playSurah: jest.fn(async () => {}) },
}));
jest.mock("@/services/quran-audio/quranAudioDownload", () => ({
  quranAudioDownload: { getSurahFilePath: jest.fn(() => null) },
}));
jest.mock("@/services/quran-audio/quranReciterRegistry", () => ({
  quranReciterRegistry: {
    fetchReciters: jest.fn(async () => []),
    localizedName: jest.fn((r: { nameEnglish: string }) => r.nameEnglish),
  },
}));

const t = i18n.t.bind(i18n);
const MINSHAWI = listenVoice(LISTEN_VOICE.MINSHAWI);
const HUSARY = listenVoice(LISTEN_VOICE.HUSARY);
const KAHF = 18;
const YA_SIN = 36;
const MULK = 67;
const saved = () => useListenSavedStore.getState().saved;
const surahName = (surah: number) => t("a11y.quran.surah", { name: localizedSurahName(surah) });

/** A row's button, found by the surah its spoken name starts with. */
const row = (surah: number) =>
  screen.getByRole("button", { name: new RegExp(`^${surahName(surah)}\\b`) });

/** Control problems, past the scrim, which jest cannot measure. */
const problems = () =>
  controlProblems().filter((problem) => problem !== `${t("a11y.dismiss")}: under 44pt`);

const renderSheet = async () => {
  const onClose = jest.fn();
  await renderWithTheme(
    <SavedSheet isOpen onClose={onClose} recitationId={LISTEN_VOICE.MINSHAWI} />
  );
  return { onClose };
};

describe("Saved and recent", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(quranReciterRegistry.fetchReciters).mockImplementation(async () => []);
    resetOffline();
    useListenVoices.setState({
      voices: { [LISTEN_VOICE.MINSHAWI]: MINSHAWI, [LISTEN_VOICE.HUSARY]: HUSARY },
      failed: {},
    });
    useListenPlaceStore.setState({
      recent: [stoppedPlace(KAHF, { position: 760 }), finishedPlace(MULK)],
    });
    useListenSavedStore.setState({
      saved: [
        { recitationId: LISTEN_VOICE.MINSHAWI, surah: KAHF },
        { recitationId: LISTEN_VOICE.HUSARY, surah: YA_SIN },
      ],
    });
  });

  it("lists the surahs for later, then the recently played, with where each plays from", async () => {
    await renderSheet();

    const later = within(screen.getByTestId(QURAN_LISTEN_TEST_ID.SAVED_LATER));
    expect(later.getAllByText(t("quran.listen.continue.from", { time: "12:40" }))).toHaveLength(1);
    expect(later.getByText(t("quran.listen.saved.fromStart"))).toBeTruthy();
    const recent = within(screen.getByTestId(QURAN_LISTEN_TEST_ID.SAVED_RECENT));
    expect(recent.getByText(t("quran.listen.saved.finished"))).toBeTruthy();
  });

  it("says a row's surah, voice and place", async () => {
    await renderSheet();

    expect(row(YA_SIN).props.accessibilityLabel).toBe(
      [
        t("a11y.quran.listen.reciterControl", {
          name: HUSARY.reciter.nameEnglish,
          style: "Murattal",
        }),
        t("a11y.quran.listen.saved.fromStart"),
      ].reduce((first, second) => t("a11y.join", { first, second }), surahName(YA_SIN))
    );
  });

  it("plays a saved surah from where its voice stopped, and closes", async () => {
    const { onClose } = await renderSheet();

    await userEvent.press(
      within(screen.getByTestId(QURAN_LISTEN_TEST_ID.SAVED_LATER)).getAllByRole("button", {
        name: new RegExp(`^${surahName(KAHF)}, `),
      })[0]
    );

    expect(quranAudioPlayer.playSurah).toHaveBeenCalledWith(KAHF, MINSHAWI.recitation, 760);
    expect(onClose).toHaveBeenCalled();
  });

  it("plays a finished surah from the start", async () => {
    await renderSheet();

    await userEvent.press(row(MULK));

    expect(quranAudioPlayer.playSurah).toHaveBeenCalledWith(MULK, MINSHAWI.recitation, undefined);
  });

  it("says how to save a surah while none is saved", async () => {
    useListenSavedStore.setState({ saved: [] });
    await renderSheet();

    expect(screen.getByText(t("quran.listen.saved.empty.title"))).toBeTruthy();
    expect(screen.getByText(t("quran.listen.saved.empty.body"))).toBeTruthy();
  });

  it("removes a saved surah after a long press asks", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await renderSheet();

    await userEvent.longPress(row(YA_SIN));
    const remove = alert.mock.calls[0][2]?.find((b) => b.style === "destructive");
    expect(remove?.text).toBe(t("quran.listen.saved.remove"));
    await act(async () => remove?.onPress?.());

    expect(saved()).toEqual([{ recitationId: LISTEN_VOICE.MINSHAWI, surah: KAHF }]);
  });

  it("offers Remove to a screen reader on a saved row only", async () => {
    await renderSheet();

    expect(row(YA_SIN).props.accessibilityActions).toContainEqual({
      name: QURAN_LISTEN_ROW_ACTION.REMOVE,
      label: t("quran.listen.saved.remove"),
    });
    expect(row(MULK).props.accessibilityActions ?? []).toEqual([]);
  });

  it("holds offline the surahs that are not on the device, and says why", async () => {
    await setOffline(true);
    jest
      .mocked(quranAudioDownload.getSurahFilePath)
      .mockImplementation((_id, surah) => (surah === MULK ? "file:///67.mp3" : null));
    await renderSheet();

    expect(row(YA_SIN).props.accessibilityLabel).toContain(t("quran.listen.saved.needsConnection"));
    expect(row(YA_SIN).props.accessibilityHint).toBeUndefined();
    expect(row(MULK).props.accessibilityHint).toBe(t("a11y.quran.listen.playSurah"));
  });

  it("keeps a held row removable, and a press on it plays nothing", async () => {
    await setOffline(true);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await renderSheet();

    await userEvent.press(row(YA_SIN));
    expect(quranAudioPlayer.playSurah).not.toHaveBeenCalled();

    await userEvent.longPress(row(YA_SIN));
    const remove = alert.mock.calls[0][2]?.find((b) => b.style === "destructive");
    await act(async () => remove?.onPress?.());
    expect(saved()).toEqual([{ recitationId: LISTEN_VOICE.MINSHAWI, surah: KAHF }]);
  });

  it("offers Remove to a screen reader on a held row", async () => {
    await setOffline(true);
    await renderSheet();

    expect(row(YA_SIN).props.accessibilityActions).toContainEqual({
      name: QURAN_LISTEN_ROW_ACTION.REMOVE,
      label: t("quran.listen.saved.remove"),
    });
  });

  it("shows the loading rows until the voices are read, not the empty state", async () => {
    useListenVoices.setState({ voices: {}, failed: {} });
    let settle = () => {};
    jest.mocked(quranReciterRegistry.fetchReciters).mockImplementation(
      () =>
        new Promise((resolve) => {
          settle = () => resolve([]);
        })
    );
    useListenSavedStore.setState({ saved: [] });
    await renderSheet();

    expect(
      screen.getByTestId(QURAN_LISTEN_TEST_ID.SAVED_LOADING, { includeHiddenElements: true })
    ).toBeTruthy();
    expect(screen.queryByText(t("quran.listen.saved.empty.title"))).toBeNull();
    await act(async () => settle());
  });

  it("keeps a saved surah whose voice could not be read, held for a connection", async () => {
    useListenVoices.setState({
      voices: { [LISTEN_VOICE.MINSHAWI]: MINSHAWI, [LISTEN_VOICE.HUSARY]: null },
      failed: { [LISTEN_VOICE.HUSARY]: true },
    });
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await renderSheet();

    expect(row(YA_SIN).props.accessibilityLabel).toBe(
      t("a11y.sentences", {
        first: surahName(YA_SIN),
        second: t("quran.listen.saved.needsConnection"),
      })
    );
    await userEvent.press(row(YA_SIN));
    expect(quranAudioPlayer.playSurah).not.toHaveBeenCalled();
    await userEvent.longPress(row(YA_SIN));
    expect(alert).toHaveBeenCalled();
  });

  it("keeps a saved surah whose voice is no longer offered, and says so", async () => {
    useListenVoices.setState({
      voices: { [LISTEN_VOICE.MINSHAWI]: MINSHAWI, [LISTEN_VOICE.HUSARY]: null },
      failed: {},
    });
    await renderSheet();

    expect(screen.getByText(t("quran.listen.saved.voiceGone"))).toBeTruthy();
    expect(row(YA_SIN).props.accessibilityLabel).toBe(
      t("a11y.sentences", { first: surahName(YA_SIN), second: t("quran.listen.saved.voiceGone") })
    );
  });

  it("reads nothing while closed, and reads a failed voice again on opening", async () => {
    useListenVoices.setState({
      voices: { [LISTEN_VOICE.MINSHAWI]: MINSHAWI, [LISTEN_VOICE.HUSARY]: null },
      failed: { [LISTEN_VOICE.HUSARY]: true },
    });
    // Offline, each row asks the disk whether its surah is there.
    await setOffline(true);
    const props = { onClose: jest.fn(), recitationId: LISTEN_VOICE.MINSHAWI };
    await renderWithTheme(<SavedSheet isOpen={false} {...props} />);

    expect(quranAudioDownload.getSurahFilePath).not.toHaveBeenCalled();
    expect(quranReciterRegistry.fetchReciters).not.toHaveBeenCalled();

    await screen.rerender(<SavedSheet isOpen {...props} />);
    expect(quranAudioDownload.getSurahFilePath).toHaveBeenCalled();
    expect(quranReciterRegistry.fetchReciters).toHaveBeenCalled();
  });

  it("saves a surah in the chosen voice from Add a surah, without playing it", async () => {
    await renderSheet();

    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.saved.add") }));
    expect(screen.getByText(t("quran.listen.saved.addTitle"))).toBeTruthy();
    const toggle = screen.getByRole("button", {
      name: t("a11y.quran.listen.saveSurah", { name: localizedSurahName(YA_SIN) }),
    });
    expect(toggle.props.accessibilityState?.checked).toBeUndefined();

    await userEvent.press(toggle);

    expect(saved()[0]).toEqual({ recitationId: LISTEN_VOICE.MINSHAWI, surah: YA_SIN });
    expect(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.unsaveSurah", { name: localizedSurahName(YA_SIN) }),
      })
    ).toBeTruthy();
    expect(quranAudioPlayer.playSurah).not.toHaveBeenCalled();
    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.saved.done") }));
    expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.SAVED_LATER)).toBeTruthy();
  });

  it("shows a surah saved in the chosen voice as saved", async () => {
    await renderSheet();
    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.saved.add") }));

    const kahf = screen.getByRole("button", {
      name: t("a11y.quran.listen.unsaveSurah", { name: localizedSurahName(KAHF) }),
    });
    await userEvent.press(kahf);
    expect(saved()).toEqual([{ recitationId: LISTEN_VOICE.HUSARY, surah: YA_SIN }]);
  });

  it("returns to the list when the voice goes away on Add a surah", async () => {
    const props = { isOpen: true, onClose: jest.fn() };
    await renderWithTheme(<SavedSheet {...props} recitationId={LISTEN_VOICE.MINSHAWI} />);
    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.saved.add") }));

    await screen.rerender(<SavedSheet {...props} recitationId={null} />);
    await screen.rerender(<SavedSheet {...props} recitationId={LISTEN_VOICE.MINSHAWI} />);

    expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.SAVED_LATER)).toBeTruthy();
    expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.SAVED_ADD)).toBeNull();
  });

  it("gives every control a role, a name and a 44pt target on both pages", async () => {
    await renderSheet();
    expect(problems()).toEqual([]);

    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.saved.add") }));
    expect(problems()).toEqual([]);
  });
});
