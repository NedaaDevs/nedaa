// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import MiqatScreen from "@/app/umrah/prepare/miqat";
import { userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { MIQAT_POINTS } from "@/constants/UmrahMiqat";
import i18n from "@/localization/i18n";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { ThemeProvider } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/services/umrah-db", () => ({
  UmrahDB: {
    initialize: jest.fn(async () => {}),
    saveRecord: jest.fn(async () => {}),
    getHistory: jest.fn(async () => []),
  },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

const t = i18n.t.bind(i18n);
const chosen = () => useUmrahGuideStore.getState().selectedMiqat;

const renderFinder = () =>
  renderRouter(
    { "umrah/prepare/miqat": () => <MiqatScreen /> },
    {
      initialUrl: "/umrah/prepare/miqat",
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

beforeEach(() => {
  useUmrahGuideStore.setState({ selectedMiqat: null });
});

describe("the miqat finder", () => {
  it("keeps the miqat found from inside Makkah for the guide's first step", async () => {
    await renderFinder();

    await userEvent.press(
      screen.getByRole("button", { name: t("umrah.prepare.miqat.fromInside") })
    );

    expect(chosen()).toBe(MIQAT_POINTS.find((point) => point.isInsideMakkah)?.id);
  });

  it("keeps the miqat found by direction", async () => {
    await renderFinder();

    await userEvent.press(
      screen.getByRole("button", { name: t("umrah.prepare.miqat.fromOutside") })
    );
    await userEvent.press(
      screen.getByRole("button", { name: t("umrah.prepare.miqat.fromMadinah") })
    );

    expect(chosen()).toBe("dhul-hulayfah");
  });

  it("names the miqat found with its distance", async () => {
    await renderFinder();

    await userEvent.press(
      screen.getByRole("button", { name: t("umrah.prepare.miqat.fromInside") })
    );

    const inside = MIQAT_POINTS.find((point) => point.isInsideMakkah);
    expect(screen.getByText(inside?.nameEn ?? "")).toBeOnTheScreen();
    expect(
      screen.getByText(new RegExp(`${inside?.distanceFromMakkahKm} km from Makkah`))
    ).toBeOnTheScreen();
  });
});
