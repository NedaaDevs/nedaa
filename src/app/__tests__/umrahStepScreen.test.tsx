// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import StepScreen from "@/app/umrah/step";
import { AppState, type AppStateStatus, Text } from "react-native";
import { usePathname } from "expo-router";
import { act } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { UMRAH_STAGES } from "@/constants/UmrahGuide";
import { AppLocale } from "@/enums/app";
import { UMRAH_STAGE } from "@/enums/umrah";
import { SimulatedClockContext } from "@/hooks/useTodayClock";
import { useAppStore } from "@/stores/app";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { ThemeProvider } from "@/test-helpers/theme";
import type { ActiveProgress } from "@/types/umrah";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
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

type Listener = (state: AppStateStatus) => void;

/** Tuesday 24 November 2026, 9:00 PM in Makkah. */
const NOW = new Date("2026-11-24T21:00:00+03:00");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const SAI = UMRAH_STAGES.findIndex((stage) => stage.id === UMRAH_STAGE.SAI);

/** On Sa'i's first step, its last step taken `ago` before now. */
const onSai = (ago: number): ActiveProgress => {
  const lastStep = new Date(NOW.getTime() - ago).toISOString();
  return {
    currentStageIndex: SAI,
    currentStepIndex: 0,
    completedStages: [UMRAH_STAGE.IHRAM, UMRAH_STAGE.TAWAF],
    checklistState: {},
    visits: [],
    openVisit: { rite: UMRAH_STAGE.SAI, enteredAt: lastStep },
    legacyStartedAt: null,
    updatedAt: lastStep,
  };
};

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

let listeners: Listener[];
// Reaches whoever is subscribed now; the screen may resubscribe between acts.
const emit = (state: AppStateStatus) => [...listeners].forEach((l) => l(state));

const renderStep = () =>
  renderRouter(
    {
      [BACK_DESTINATION.UMRAH.route]: () => <Pathname />,
      "umrah/step": () => <StepScreen />,
    },
    {
      initialUrl: `/umrah/step?stageIndex=${SAI}`,
      wrapper: ({ children }) => (
        <ThemeProvider>
          <SimulatedClockContext value={NOW}>{children}</SimulatedClockContext>
        </ThemeProvider>
      ),
    }
  );

beforeEach(() => {
  listeners = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    const l = handler as Listener;
    listeners.push(l);
    return { remove: () => listeners.splice(listeners.indexOf(l), 1) } as ReturnType<
      typeof AppState.addEventListener
    >;
  });
  useAppStore.setState({ locale: AppLocale.EN });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("coming back to the step screen", () => {
  it("sends the reader to the guide's home after days away", async () => {
    useUmrahGuideStore.setState({ activeProgress: onSai(4 * DAY) });
    await renderStep();

    await act(() => emit("background"));
    await act(() => emit("active"));

    expect(screen.getByTestId("pathname")).toHaveTextContent(BACK_DESTINATION.UMRAH.href);
  });

  it("stays on the step after a shorter break", async () => {
    useUmrahGuideStore.setState({ activeProgress: onSai(2 * HOUR) });
    await renderStep();

    await act(() => emit("background"));
    await act(() => emit("active"));

    expect(screen.queryByTestId("pathname")).toBeNull();
  });
});
