import { screen, userEvent } from "@testing-library/react-native";

import { ReaderListeningSection } from "@/components/quran/engine/chrome/ReaderListeningSection";
import i18n from "@/localization/i18n";
import { useQuranReaderStore } from "@/stores/quranReader";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

// The row reads its label, then what Off means.
const name = {
  name: `${i18n.t("quran.listen.turnPages.title")}, ${i18n.t("quran.listen.turnPages.off")}`,
};

beforeEach(() => useQuranReaderStore.setState({ followPages: true }));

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
});
