import { StyleSheet } from "react-native";
import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";

import { SurahListRow, type RowPlayback } from "@/components/quran/listen/SurahListRow";
import {
  QURAN_LISTEN_ROW_ACTION,
  QURAN_LISTEN_TEST_ID,
  SURAH_DOWNLOAD_STATE,
} from "@/constants/QuranListen";
import type { SurahDownloadState } from "@/constants/QuranListen";
import { AppLocale } from "@/enums/app";
import { RevelationPlace } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { usePreferencesStore } from "@/stores/preferences";
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const t = i18n.t.bind(i18n);
const AL_KAHF = 18;
const MB = 1024 * 1024;

type Options = {
  state?: SurahDownloadState;
  fraction?: number;
  playback?: RowPlayback | null;
  showDoneMark?: boolean;
  sizeBytes?: number;
  rtl?: boolean;
};

const handlers = {
  onPress: jest.fn(),
  onDownload: jest.fn(),
  onPause: jest.fn(),
  onActions: jest.fn(),
  onDelete: jest.fn(),
};

const renderRow = ({
  state = SURAH_DOWNLOAD_STATE.NONE,
  fraction,
  playback = null,
  showDoneMark = true,
  sizeBytes = 24 * MB,
  rtl = false,
}: Options = {}) =>
  renderWithTheme(
    <SurahListRow
      surah={AL_KAHF}
      ayahCount={110}
      revelationPlace={RevelationPlace.MAKKAH}
      sizeBytes={sizeBytes}
      downloadState={state}
      downloadFraction={fraction}
      playback={playback}
      showDoneMark={showDoneMark}
      {...handlers}
    />,
    { isRTL: rtl }
  );

describe("SurahListRow", () => {
  beforeAll(() => usePreferencesStore.setState({ useWesternNumerals: true }));
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => act(() => i18n.changeLanguage(AppLocale.EN)));

  // 110 falls in the "few" form, so it takes "آيات", not "آية".
  it("states the ayah count in the form its number takes", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    await renderRow({ rtl: true });

    expect(screen.getByText(/110 آيات/)).toBeOnTheScreen();
  });

  it("speaks the surah, its number, place, ayahs and size, and plays on a press", async () => {
    await renderRow();
    const name = [
      "Al-Kahf",
      t("a11y.quran.listen.surahNumber", { number: "18" }),
      t("quran.surah.makki"),
      t("quran.surah.ayahCount", { count: 110 }),
      t("a11y.quran.listen.sizeMegabytes", { size: "24" }),
    ].reduce((first, second) => t("a11y.join", { first, second }));

    await userEvent.press(screen.getByRole("button", { name }));

    expect(handlers.onPress).toHaveBeenCalledWith(AL_KAHF);
    expect(controlProblems()).toEqual([]);
  });

  it("offers the download with its size", async () => {
    await renderRow();
    await userEvent.press(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.downloadSurahNamed", { name: "Al-Kahf", size: "24" }),
      })
    );
    expect(handlers.onDownload).toHaveBeenCalledWith(AL_KAHF);
  });

  it("pauses a running download", async () => {
    await renderRow({ state: SURAH_DOWNLOAD_STATE.DOWNLOADING, fraction: 0.42 });
    expect(
      screen.getByText(t("quran.listen.rowState.downloading", { percent: "42" }))
    ).toBeTruthy();
    await userEvent.press(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.pauseSurahDownload", { name: "Al-Kahf", percent: "42" }),
      })
    );
    expect(handlers.onPause).toHaveBeenCalledWith(AL_KAHF);
  });

  it("resumes a paused download where it stopped", async () => {
    await renderRow({ state: SURAH_DOWNLOAD_STATE.PAUSED, fraction: 0.3 });

    expect(screen.getByText(t("quran.listen.rowState.paused", { percent: "30" }))).toBeTruthy();
    await userEvent.press(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.resumeSurahDownload", { name: "Al-Kahf", percent: "30" }),
      })
    );
    expect(handlers.onDownload).toHaveBeenCalledWith(AL_KAHF);
  });

  // The locale string carries the sign, so each language places its own.
  it("writes the percent sign from the locale", async () => {
    await renderRow({ state: SURAH_DOWNLOAD_STATE.PAUSED, fraction: 0.3 });

    expect(screen.getByText("Paused · 30%")).toBeTruthy();
  });

  // After a relaunch only the resume point is kept, not how far it got.
  it("names no amount for a paused download of unknown progress", async () => {
    await renderRow({ state: SURAH_DOWNLOAD_STATE.PAUSED });

    expect(screen.getByText(t("quran.listen.rowState.pausedNoPercent"))).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.resumeSurahDownloadNoPercent", { name: "Al-Kahf" }),
      })
    ).toBeTruthy();
    expect(screen.queryByText(/0%/)).toBeNull();
  });

  // "On this device" is spoken in the row's label, never drawn: the check is
  // the only mark, and hidden so the screen reader does not say it twice.
  it("marks a saved surah with the check alone", async () => {
    await renderRow({ state: SURAH_DOWNLOAD_STATE.DONE });

    expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.ON_DEVICE_MARK)).toBeNull();
    expect(
      screen.getByTestId(QURAN_LISTEN_TEST_ID.ON_DEVICE_MARK, { includeHiddenElements: true })
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: new RegExp(`${t("quran.listen.onDevice")}$`) })
    ).toBeTruthy();
    expect(screen.queryByText(t("quran.listen.onDevice"))).toBeNull();
    expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.DOWNLOAD)).toBeNull();
  });

  it("offers the download without a size it does not know", async () => {
    await renderRow({ sizeBytes: 0 });

    expect(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.downloadSurahUnsized", { name: "Al-Kahf" }),
      })
    ).toBeTruthy();
  });

  it("opens the other actions on a long press", async () => {
    await renderRow();
    await userEvent.longPress(screen.getByRole("button", { name: /^Al-Kahf, / }));
    expect(handlers.onActions).toHaveBeenCalledWith(AL_KAHF);
  });

  it("offers the screen reader a delete on a saved surah only", async () => {
    await renderRow({ state: SURAH_DOWNLOAD_STATE.DONE });
    const row = screen.getByRole("button", { name: /^Al-Kahf, / });

    expect(row.props.accessibilityActions).toContainEqual({
      name: QURAN_LISTEN_ROW_ACTION.DELETE,
      label: t("a11y.quran.listen.deleteSurah", { name: "Al-Kahf" }),
    });
    expect(row.props.accessibilityActions).not.toContainEqual(
      expect.objectContaining({ name: QURAN_LISTEN_ROW_ACTION.DOWNLOAD })
    );
    await fireEvent(row, "accessibilityAction", {
      nativeEvent: { actionName: QURAN_LISTEN_ROW_ACTION.DELETE },
    });
    expect(handlers.onDelete).toHaveBeenCalledWith(AL_KAHF);
  });

  it("says a queued surah is waiting, and a tap takes it out of the queue", async () => {
    await renderRow({ state: SURAH_DOWNLOAD_STATE.WAITING });

    expect(screen.getByText(t("quran.listen.rowState.waiting"))).toBeTruthy();
    await userEvent.press(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.cancelWaitingSurah", { name: "Al-Kahf" }),
      })
    );
    expect(handlers.onPause).toHaveBeenCalledWith(AL_KAHF);
  });

  it("says a surah held for Wi-Fi is waiting for it", async () => {
    await renderRow({ state: SURAH_DOWNLOAD_STATE.WAITING_WIFI });

    expect(screen.getByText(t("quran.listen.rowState.waitingWifi"))).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: new RegExp(`${t("a11y.quran.listen.state.waitingWifi")}$`),
      })
    ).toBeTruthy();
  });

  it("says a download failed, and a tap tries it again", async () => {
    await renderRow({ state: SURAH_DOWNLOAD_STATE.FAILED });

    expect(screen.getByText(t("quran.listen.rowState.failed"))).toBeTruthy();
    await userEvent.press(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.retrySurahDownload", { name: "Al-Kahf" }),
      })
    );
    expect(handlers.onDownload).toHaveBeenCalledWith(AL_KAHF);
  });

  it("offers the screen reader Play and Download on a surah not saved", async () => {
    await renderRow();
    const row = screen.getByRole("button", { name: /^Al-Kahf, / });
    const names = row.props.accessibilityActions.map((a: { name: string }) => a.name);

    expect(names).toEqual(
      expect.arrayContaining([QURAN_LISTEN_ROW_ACTION.PLAY, QURAN_LISTEN_ROW_ACTION.DOWNLOAD])
    );
    expect(names).not.toContain(QURAN_LISTEN_ROW_ACTION.DELETE);
    await fireEvent(row, "accessibilityAction", {
      nativeEvent: { actionName: QURAN_LISTEN_ROW_ACTION.PLAY },
    });
    await fireEvent(row, "accessibilityAction", {
      nativeEvent: { actionName: QURAN_LISTEN_ROW_ACTION.DOWNLOAD },
    });
    expect(handlers.onPress).toHaveBeenCalledWith(AL_KAHF);
    expect(handlers.onDownload).toHaveBeenCalledWith(AL_KAHF);
  });

  it("draws no mark on a saved surah while the list shows only those", async () => {
    await renderRow({ state: SURAH_DOWNLOAD_STATE.DONE, showDoneMark: false });
    expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.ON_DEVICE_MARK)).toBeNull();
  });

  it("shows where the playing surah is, with the edge bar", async () => {
    await renderRow({
      playback: { playing: true, loading: false, position: 252, duration: 1637 },
    });

    expect(
      screen.getByText(t("quran.listen.rowState.playing", { position: "4:12", duration: "27:17" }))
    ).toBeTruthy();
    expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.EDGE_BAR)).toBeTruthy();
    expect(screen.getByRole("button", { selected: true })).toBeTruthy();
  });

  // The position and length are unknown until the file loads.
  it("says a loading surah is loading, with no times", async () => {
    await renderRow({
      playback: { playing: false, loading: true, position: 0, duration: 0 },
    });

    expect(screen.getByText(t("quran.listen.loading"))).toBeTruthy();
    expect(screen.queryByText(/0:00/)).toBeNull();
    expect(
      screen.getByRole("button", { name: new RegExp(`${t("quran.listen.loading")}$`) })
    ).toBeTruthy();
  });

  it("keeps a row that is not playing free of the bar", async () => {
    await renderRow();

    expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.EDGE_BAR)).toBeNull();
    expect(screen.queryByTestId(QURAN_LISTEN_TEST_ID.ROW_STATE)).toBeNull();
  });

  // The playback line is about the player, not the transfer behind it.
  it("draws the playback line in the plain colour while the download has failed", async () => {
    const playback = { playing: true, loading: false, position: 12, duration: 3510 };
    const lineColour = () =>
      StyleSheet.flatten(
        screen.getByText(/0:12/, { exact: false }).props.style as Parameters<
          typeof StyleSheet.flatten
        >[0]
      )?.color;

    await renderRow({ playback, state: SURAH_DOWNLOAD_STATE.NONE });
    const plain = lineColour();
    screen.unmount();
    await renderRow({ playback, state: SURAH_DOWNLOAD_STATE.FAILED });

    expect(lineColour()).toBe(plain);
  });
});
