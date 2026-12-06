// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import HistoryScreen, { UMRAH_HISTORY_PART } from "@/app/umrah/history";
import { AccessibilityInfo, Text } from "react-native";
import { useGlobalSearchParams, usePathname } from "expo-router";
import { userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { UMRAH_RECORD_ROW } from "@/components/umrah/UmrahRecordRow";
import { AppLocale } from "@/enums/app";
import { UMRAH_FINISH, UMRAH_STAGE } from "@/enums/umrah";
import i18n from "@/localization/i18n";
import { UmrahDB } from "@/services/umrah-db";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { captureAppState } from "@/test-helpers/appStateMock";
import { ThemeProvider } from "@/test-helpers/theme";
import type { UmrahRecord } from "@/types/umrah";
import { DURATION_JOIN, durationText } from "@/utils/durationText";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
jest.mock("@/services/umrah-db", () => ({
  UmrahDB: {
    initialize: jest.fn(async () => {}),
    saveRecord: jest.fn(async () => {}),
    correctRecord: jest.fn(async () => true),
    markSeen: jest.fn(async () => {}),
    getHistory: jest.fn(async () => []),
  },
}));
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: jest.fn(() => false) }));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

const t = i18n.t.bind(i18n);
const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
const at = (day: number, clock: string) =>
  new Date(`2026-11-${day}T${clock}:00+03:00`).toISOString();

const record = (id: string, over: Partial<UmrahRecord> = {}): UmrahRecord => ({
  id,
  startedAt: at(23, "21:00"),
  completedAt: at(23, "23:20"),
  durationMinutes: 140,
  hijriDate: "13 6 1448",
  gregorianDate: "2026-11-23",
  visits: [{ rite: UMRAH_STAGE.TAWAF, enteredAt: at(23, "21:00"), leftAt: at(23, "23:20") }],
  originalVisits: null,
  correctedAt: null,
  finishedBy: UMRAH_FINISH.COMPLETE,
  seen: true,
  resumed: false,
  ...over,
});

const Opened = () => {
  const { id } = useGlobalSearchParams<{ id: string }>();
  return <Text testID="opened">{`${usePathname()} ${id}`}</Text>;
};

const renderHistory = () =>
  renderRouter(
    {
      "umrah/history": () => <HistoryScreen />,
      "umrah/record": () => <Opened />,
    },
    {
      initialUrl: "/umrah/history",
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

const rows = () => screen.getAllByTestId(UMRAH_RECORD_ROW);

beforeEach(() => {
  jest.useFakeTimers();
  captureAppState();
  jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ useWesternNumerals: true, use24HourTime: true });
  useUmrahGuideStore.setState({ history: [], pendingRecords: [], historyFailed: false });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("Past Umrahs", () => {
  it("says what will appear, and that it stays on the device", async () => {
    await renderHistory();
    expect(screen.getByText(t("umrah.history.emptyTitle"))).toBeTruthy();
    expect(screen.getByText(t("umrah.history.emptyBody"))).toBeTruthy();
    expect(screen.getByTestId(UMRAH_HISTORY_PART.DEVICE)).toBeTruthy();
    expect(screen.queryAllByTestId(UMRAH_RECORD_ROW)).toHaveLength(0);
  });

  it("lists the records in the store's order, with the device note under them", async () => {
    useUmrahGuideStore.setState({
      history: [record("newer", { gregorianDate: "2026-11-30" }), record("older")],
    });
    await renderHistory();
    expect(rows()).toHaveLength(2);
    expect(rows()[0].props.accessibilityLabel).toContain("30 November 2026");
    expect(rows()[0].props.accessibilityHint).toBe(t("a11y.umrah.history.rowHint"));
    expect(screen.getByTestId(UMRAH_HISTORY_PART.DEVICE)).toBeTruthy();
    expect(screen.queryByText(t("umrah.history.emptyTitle"))).toBeNull();
  });

  it("reads a row as its days, its total, then New", async () => {
    useUmrahGuideStore.setState({ history: [record("new", { seen: false })] });
    await renderHistory();
    const label = rows()[0].props.accessibilityLabel as string;
    expect(label).toContain("23 November 2026");
    expect(label).toContain(durationText(140, t, DURATION_JOIN.SPOKEN));
    expect(label.endsWith(t("a11y.sentences", { first: "", second: t("umrah.history.new") }))).toBe(
      true
    );
    expect(screen.getByText(t("umrah.history.new"))).toBeTruthy();
  });

  it("marks a record kept with one total, and nothing on an opened record", async () => {
    useUmrahGuideStore.setState({
      history: [record("old", { visits: null }), record("opened")],
    });
    await renderHistory();
    expect(screen.getAllByText(t("umrah.history.totalOnly"))).toHaveLength(1);
    expect(screen.queryByText(t("umrah.history.new"))).toBeNull();
  });

  it("opens the record pressed", async () => {
    useUmrahGuideStore.setState({ history: [record("first"), record("second")] });
    await renderHistory();
    await user().press(rows()[1]);
    expect(screen.getByTestId("opened").props.children).toBe("/umrah/record second");
  });

  it("says the list couldn't be loaded, and reads it again on Try again", async () => {
    useUmrahGuideStore.setState({ historyFailed: true });
    jest.mocked(UmrahDB.getHistory).mockResolvedValueOnce([record("back")]);
    await renderHistory();
    expect(screen.getByText(t("umrah.history.loadFailedTitle"))).toBeTruthy();
    expect(screen.queryByText(t("umrah.history.emptyTitle"))).toBeNull();

    await user().press(screen.getByRole("button", { name: t("umrah.finish.tryAgain") }));

    expect(screen.queryByText(t("umrah.history.loadFailedTitle"))).toBeNull();
    expect(rows()).toHaveLength(1);
  });

  it("keeps the list it has when a read fails, with Try again above it", async () => {
    useUmrahGuideStore.setState({ history: [record("kept")], historyFailed: true });
    jest.mocked(UmrahDB.getHistory).mockResolvedValueOnce([record("kept"), record("found")]);
    await renderHistory();
    expect(screen.getByText(t("umrah.history.loadFailedTitle"))).toBeTruthy();
    expect(rows()).toHaveLength(1);

    await user().press(screen.getByRole("button", { name: t("umrah.finish.tryAgain") }));

    expect(screen.queryByText(t("umrah.history.loadFailedTitle"))).toBeNull();
    expect(rows()).toHaveLength(2);
  });
});
