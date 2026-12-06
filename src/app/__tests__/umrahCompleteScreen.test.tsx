// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import FinishScreen from "@/app/umrah/complete";
import { router, Tabs } from "expo-router";
import { act, userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { AppLocale } from "@/enums/app";
import { UMRAH_FINISH } from "@/enums/umrah";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { routesNamed } from "@/test-helpers/hijriDateRoute";
import { ThemeProvider } from "@/test-helpers/theme";
import type { UmrahRecord } from "@/types/umrah";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
jest.mock("@/services/umrah-db", () => ({
  UmrahDB: {
    initialize: jest.fn(async () => {}),
    saveRecord: jest.fn(async () => {}),
    correctRecord: jest.fn(async () => true),
    getHistory: jest.fn(async () => []),
  },
}));
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: jest.fn(() => false) }));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

const COMPLETE = BACK_DESTINATION.UMRAH_COMPLETE;
const t = i18n.t.bind(i18n);
const DONE = { name: t("umrah.complete.done") };

/** A finished Umrah, already kept. */
const RECORD: UmrahRecord = {
  id: "umrah-1",
  startedAt: "2026-11-24T18:00:00.000Z",
  completedAt: "2026-11-24T20:20:00.000Z",
  durationMinutes: 140,
  hijriDate: "14 6 1448",
  gregorianDate: "2026-11-24",
  visits: null,
  originalVisits: null,
  correctedAt: null,
  finishedBy: UMRAH_FINISH.COMPLETE,
  seen: false,
  resumed: false,
};

/** The tabs on Tools, then the guide's home, then the Finish screen. */
const renderFromGuide = async () => {
  const result = await renderRouter(
    {
      "(tabs)/_layout": () => <Tabs />,
      [BACK_DESTINATION.TOOLS.route]: () => null,
      [BACK_DESTINATION.UMRAH.route]: () => null,
      [COMPLETE.route]: () => <FinishScreen />,
    },
    {
      initialUrl: BACK_DESTINATION.TOOLS.href,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );
  await act(() => router.push(BACK_DESTINATION.UMRAH.href));
  await act(() => router.push(COMPLETE.href));
  await screen.findByRole("button", DONE);
  return result;
};

beforeEach(() => {
  useAppStore.setState({ locale: AppLocale.EN });
  useUmrahGuideStore.setState({ activeProgress: null, history: [RECORD], pendingRecords: [] });
});

describe("leaving the finished Umrah", () => {
  // The guide's routes sit in the root stack, so Done must close them all.
  it("returns to Tools with the guide closed", async () => {
    const result = await renderFromGuide();

    await userEvent.press(screen.getByRole("button", DONE));

    const state = result.getRouterState();
    expect(result.getSegments().join("/")).toBe(BACK_DESTINATION.TOOLS.route);
    expect(routesNamed(state, BACK_DESTINATION.UMRAH.route)).toBe(0);
    expect(routesNamed(state, COMPLETE.route)).toBe(0);
  });
});
