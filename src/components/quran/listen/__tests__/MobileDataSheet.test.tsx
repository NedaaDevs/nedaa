import { screen, userEvent } from "@testing-library/react-native";
import { getNetworkStateAsync, NetworkStateType, useNetworkState } from "expo-network";
import { Pressable, Text } from "react-native";

import { MobileDataSheet, useMobileDataAsk } from "@/components/quran/listen/MobileDataSheet";
import i18n from "@/localization/i18n";
import { NETWORK_TYPE_RULES } from "@/test-helpers/networkTypes";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);

jest.mock("expo-network", () => ({
  ...jest.requireActual("expo-network"),
  useNetworkState: jest.fn(() => ({})),
  getNetworkStateAsync: jest.fn(),
}));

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

const DOWNLOAD = "download";
const run = jest.fn();

const Asker = () => {
  const { ask, sheet } = useMobileDataAsk();
  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => ask(0, run)}>
        <Text>{DOWNLOAD}</Text>
      </Pressable>
      {sheet}
    </>
  );
};

const sheetShown = () => screen.queryByText(t("quran.listen.cellular.bodyUnsized")) !== null;
const hookSees = (type: NetworkStateType | undefined) =>
  jest.mocked(useNetworkState).mockReturnValue(type === undefined ? {} : { type });
const tapReads = (type: NetworkStateType | undefined) =>
  jest
    .mocked(getNetworkStateAsync)
    .mockResolvedValue({ type } as Awaited<ReturnType<typeof getNetworkStateAsync>>);

describe("useMobileDataAsk", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    hookSees(undefined);
    tapReads(undefined);
  });

  describe.each(NETWORK_TYPE_RULES)("on $type", (rule) => {
    it(`${rule.spendsMobileData ? "asks first" : "starts Wi-Fi only"}`, async () => {
      hookSees(rule.type);
      tapReads(rule.type);
      await renderWithTheme(<Asker />);
      await userEvent.press(screen.getByRole("button", { name: DOWNLOAD }));

      expect(sheetShown()).toBe(rule.spendsMobileData);
      if (rule.spendsMobileData) expect(run).not.toHaveBeenCalled();
      else expect(run).toHaveBeenCalledWith({ waitForWifi: true });
    });
  });

  describe("before the first read of the network", () => {
    it("reads it at the tap, and on Wi-Fi starts without the sheet", async () => {
      tapReads(NetworkStateType.WIFI);
      await renderWithTheme(<Asker />);
      await userEvent.press(screen.getByRole("button", { name: DOWNLOAD }));

      expect(sheetShown()).toBe(false);
      expect(run).toHaveBeenCalledWith({ waitForWifi: true });
    });

    it("reads it at the tap, and on mobile data asks first", async () => {
      tapReads(NetworkStateType.CELLULAR);
      await renderWithTheme(<Asker />);
      await userEvent.press(screen.getByRole("button", { name: DOWNLOAD }));

      expect(sheetShown()).toBe(true);
      expect(run).not.toHaveBeenCalled();
    });
  });
});
