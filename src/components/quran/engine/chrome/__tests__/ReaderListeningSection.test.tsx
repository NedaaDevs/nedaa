import { act, screen, userEvent } from "@testing-library/react-native";

import { ReaderListeningSection } from "@/components/quran/engine/chrome/ReaderListeningSection";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranReaderStore } from "@/stores/quranReader";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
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

beforeEach(() => {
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
});
