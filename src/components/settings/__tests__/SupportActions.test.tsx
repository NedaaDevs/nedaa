import { screen } from "@testing-library/react-native";

import { SupportActions } from "@/components/settings/SupportActions";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";
import { isFossBuild } from "@/utils/androidVariant";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/utils/androidVariant", () => ({ isFossBuild: jest.fn(() => false) }));

const button = (key: string) => screen.queryByRole("button", { name: i18n.t(key) });

describe("SupportActions", () => {
  afterEach(() => jest.mocked(isFossBuild).mockReturnValue(false));

  it("offers Rate and Share in a store build", async () => {
    await renderWithTheme(<SupportActions />);
    expect(button("settings.rateApp")).toBeOnTheScreen();
    expect(button("settings.shareApp")).toBeOnTheScreen();
  });

  it("offers Share alone, as a row, in the foss build, which has no store page", async () => {
    jest.mocked(isFossBuild).mockReturnValue(true);
    await renderWithTheme(<SupportActions />);
    expect(button("settings.rateApp")).toBeNull();
    expect(button("settings.shareApp")).toBeNull();
    expect(
      screen.getByRole("button", { name: new RegExp(i18n.t("settings.shareApp")) })
    ).toBeOnTheScreen();
    expect(screen.getByText(i18n.t("settings.summary.share"))).toBeOnTheScreen();
  });
});
