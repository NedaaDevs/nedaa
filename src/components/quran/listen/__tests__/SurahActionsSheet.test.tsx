import { screen, userEvent } from "@testing-library/react-native";

import { SurahActionsSheet } from "@/components/quran/listen/SurahActionsSheet";
import i18n from "@/localization/i18n";
import { usePreferencesStore } from "@/stores/preferences";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);

const t = i18n.t.bind(i18n);
const AL_KAHF = 18;
const MB = 1024 * 1024;

const handlers = {
  onPlay: jest.fn(),
  onDownload: jest.fn(),
  onDelete: jest.fn(),
  onClose: jest.fn(),
};

const renderSheet = (options: { saved?: boolean; downloadable?: boolean }) =>
  renderWithTheme(
    <SurahActionsSheet
      surah={AL_KAHF}
      saved={options.saved ?? false}
      downloadable={options.downloadable ?? false}
      sizeBytes={24 * MB}
      {...handlers}
    />
  );

describe("SurahActionsSheet", () => {
  beforeAll(() => usePreferencesStore.setState({ useWesternNumerals: true }));
  beforeEach(() => jest.clearAllMocks());

  it("offers a download for a surah not on the device", async () => {
    await renderSheet({ downloadable: true });

    await userEvent.press(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.downloadSurahNamed", { name: "Al-Kahf", size: "24" }),
      })
    );

    expect(handlers.onClose).toHaveBeenCalled();
    expect(handlers.onDownload).toHaveBeenCalledWith(AL_KAHF);
    expect(screen.queryByText(t("quran.listen.deleteFromDevice"))).toBeNull();
  });

  it("offers a delete, and no download, for a saved surah", async () => {
    await renderSheet({ saved: true });

    expect(screen.getByText(t("quran.listen.deleteFromDevice"))).toBeTruthy();
    expect(screen.queryByText(t("quran.listen.download"))).toBeNull();
  });
});
