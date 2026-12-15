import { act, screen, userEvent } from "@testing-library/react-native";

import {
  ReaderListeningSection,
  type ReaderListening,
} from "@/components/quran/engine/chrome/ReaderListeningSection";
import { AppLocale } from "@/enums/app";
import { ReaderSurahDownload, RecitedPlace } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranReaderStore } from "@/stores/quranReader";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
let mockDownload: { state: ReaderSurahDownload | null; download: jest.Mock } = {
  state: null,
  download: jest.fn(),
};
jest.mock("@/hooks/useReaderSurahDownload", () => ({
  useReaderSurahDownload: () => mockDownload,
}));
jest.mock("@/services/quran-audio/quranReciterRegistry", () => {
  const actual = jest.requireActual("@/services/quran-audio/quranReciterRegistry");
  const minshawi = { id: "minshawi", nameEnglish: "Al-Minshawi", nameArabic: "المنشاوي" };
  return {
    quranReciterRegistry: {
      ...actual.quranReciterRegistry,
      reciterOf: (id: string) => Promise.resolve(id === "minshawi-murattal" ? minshawi : null),
    },
  };
});

// The row reads its label, then what Off means.
const name = {
  name: `${i18n.t("quran.listen.turnPages.title")}, ${i18n.t("quran.listen.turnPages.off")}`,
};

const reader = (place: RecitedPlace, locate = jest.fn()): ReaderListening => ({
  place,
  surah: 2,
  locate,
});
// The title names the surah's audio; the value says what a tap does.
const downloadRow = (value: string) => ({
  name: `${i18n.t("quran.listen.surahAudio")}, ${value}`,
});
const locateRow = { name: i18n.t("quran.listen.goToRecited") };

beforeEach(() => {
  mockDownload = { state: null, download: jest.fn() };
  useQuranReaderStore.setState({ followPages: true });
  useQuranAudioStore.setState({ readerRecitationId: "minshawi-murattal" });
});

describe("ReaderListeningSection", () => {
  it("shows the saved choice on a switch, and keeps the reader's change", async () => {
    await renderWithTheme(<ReaderListeningSection />);
    const row = () => screen.getByRole("switch", name);
    expect(row()).toBeChecked();

    await userEvent.press(row());
    expect(useQuranReaderStore.getState().followPages).toBe(false);
    expect(row()).not.toBeChecked();
    expect(screen.getByText(i18n.t("quran.listen.turnPages.off"))).toBeOnTheScreen();
  });

  it("names the reader's reciter on a row that opens the chooser", async () => {
    const onReciter = jest.fn();
    await renderWithTheme(<ReaderListeningSection onReciter={onReciter} />);
    const row = await screen.findByRole("button", {
      name: `${i18n.t("quran.reader.reciter")}, Al-Minshawi`,
    });
    expect(row).toHaveProp("accessibilityHint", i18n.t("a11y.quran.listen.changeReciterHint"));

    await userEvent.press(row);
    expect(onReciter).toHaveBeenCalledTimes(1);
  });

  it("names the reciter in Arabic for an Arabic reader", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    try {
      await renderWithTheme(<ReaderListeningSection onReciter={jest.fn()} />);
      expect(await screen.findByText("المنشاوي")).toBeOnTheScreen();
      expect(screen.getByText(i18n.t("quran.reader.reciter"))).toBeOnTheScreen();
    } finally {
      await act(() => i18n.changeLanguage(AppLocale.EN));
    }
  });

  it("has no reciter row without a way to choose one", async () => {
    await renderWithTheme(<ReaderListeningSection />);
    expect(screen.queryByText(i18n.t("quran.reader.reciter"))).toBeNull();
  });

  it("downloads the surah from its row", async () => {
    mockDownload.state = ReaderSurahDownload.NONE;
    await renderWithTheme(<ReaderListeningSection reader={reader(RecitedPlace.NONE)} />);
    await userEvent.press(screen.getByRole("button", downloadRow(i18n.t("quran.listen.download"))));
    expect(mockDownload.download).toHaveBeenCalledTimes(1);
  });

  it.each([
    [ReaderSurahDownload.DOWNLOADING, "quran.download.phaseDownloading", true],
    [ReaderSurahDownload.DONE, "quran.onboarding.downloaded", true],
    [ReaderSurahDownload.FAILED, "quran.download.retry", false],
    [ReaderSurahDownload.OFFLINE, "quran.listen.saved.needsConnection", true],
  ])("reads a %s download aloud with its state", async (state, key, disabled) => {
    mockDownload.state = state;
    await renderWithTheme(<ReaderListeningSection reader={reader(RecitedPlace.NONE)} />);
    const row = screen.getByRole("button", downloadRow(i18n.t(key)));
    if (disabled) expect(row).toBeDisabled();
    else expect(row).toBeEnabled();
    if (state === ReaderSurahDownload.DOWNLOADING) expect(row).toBeBusy();
    else expect(row).not.toBeBusy();
  });

  it("goes to the recited ayah from the last row", async () => {
    const locate = jest.fn();
    mockDownload.state = ReaderSurahDownload.NONE;
    await renderWithTheme(
      <ReaderListeningSection
        onReciter={jest.fn()}
        reader={reader(RecitedPlace.ELSEWHERE, locate)}
      />
    );
    const row = screen.getByRole("button", locateRow);
    const buttons = screen.getAllByRole("button");
    expect(buttons.at(-1)).toBe(row);

    await userEvent.press(row);
    expect(locate).toHaveBeenCalledTimes(1);
  });

  // The row stays in place, so a screen reader's focus and the scroll hold.
  it("holds the locate row still while the recited ayah is in view", async () => {
    const locate = jest.fn();
    const view = await renderWithTheme(
      <ReaderListeningSection reader={reader(RecitedPlace.ELSEWHERE, locate)} />
    );
    const before = screen.getByRole("button", locateRow);
    await view.rerender(<ReaderListeningSection reader={reader(RecitedPlace.SHOWN, locate)} />);
    const after = screen.getByRole("button", locateRow);
    expect(after).toBe(before);
    expect(after).toBeDisabled();
  });

  it("has no locate row while nothing is recited, and no rows without a reader", async () => {
    const view = await renderWithTheme(
      <ReaderListeningSection reader={reader(RecitedPlace.NONE)} />
    );
    expect(screen.queryByRole("button", locateRow)).toBeNull();
    await view.rerender(<ReaderListeningSection />);
    expect(screen.queryByText(i18n.t("quran.listen.surahAudio"))).toBeNull();
  });
});
