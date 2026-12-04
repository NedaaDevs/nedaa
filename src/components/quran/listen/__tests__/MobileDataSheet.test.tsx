import { screen, userEvent } from "@testing-library/react-native";

import { MobileDataSheet } from "@/components/quran/listen/MobileDataSheet";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);

const t = i18n.t.bind(i18n);
const onChoose = jest.fn();
const onClose = jest.fn();

describe("MobileDataSheet", () => {
  beforeEach(() => jest.clearAllMocks());

  it("says how much data the download uses", async () => {
    await renderWithTheme(
      <MobileDataSheet isOpen sizeLabel="24 MB" onChoose={onChoose} onClose={onClose} />
    );
    expect(screen.getByText(t("quran.listen.cellular.body", { size: "24 MB" }))).toBeTruthy();
  });

  it("puts waiting for Wi-Fi first, and it holds the download", async () => {
    await renderWithTheme(<MobileDataSheet isOpen onChoose={onChoose} onClose={onClose} />);
    const [first, second] = screen
      .getAllByRole("button")
      .filter((b) =>
        [t("quran.listen.cellular.wait"), t("quran.listen.cellular.now")].includes(
          b.props.accessibilityLabel
        )
      );

    expect(first.props.accessibilityLabel).toBe(t("quran.listen.cellular.wait"));
    expect(second.props.accessibilityLabel).toBe(t("quran.listen.cellular.now"));
    expect(screen.getByText(t("quran.listen.cellular.bodyUnsized"))).toBeTruthy();

    await userEvent.press(first);
    expect(onChoose).toHaveBeenCalledWith({ waitForWifi: true });
    expect(onClose).toHaveBeenCalled();
  });

  it("starts the download now on request", async () => {
    await renderWithTheme(<MobileDataSheet isOpen onChoose={onChoose} onClose={onClose} />);
    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.cellular.now") }));
    expect(onChoose).toHaveBeenCalledWith({ waitForWifi: false });
    expect(onClose).toHaveBeenCalled();
  });
});
