// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import RecordScreen, { UMRAH_RECORD_PART } from "@/app/umrah/record";
import { AccessibilityInfo, Text } from "react-native";
import { router, usePathname } from "expo-router";
import { act, userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { STEPPER_PART } from "@/components/ui/stepper";
import { CORRECTION_SHEET_PART } from "@/components/umrah/UmrahCorrectionSheet";
import { UMRAH_CORRECTION_LINE } from "@/components/umrah/UmrahCorrectionLine";
import { UMRAH_RECORD_TIMES_PART } from "@/components/umrah/UmrahRecordTimes";
import { UMRAH_TIME_TABLE_PART } from "@/components/umrah/UmrahTimeTable";
import { AppLocale } from "@/enums/app";
import { UMRAH_FINISH, UMRAH_STAGE } from "@/enums/umrah";
import i18n from "@/localization/i18n";
import { UmrahDB } from "@/services/umrah-db";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { captureAppState } from "@/test-helpers/appStateMock";
import { ThemeProvider } from "@/test-helpers/theme";
import type { RiteVisit, UmrahRecord } from "@/types/umrah";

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

const NOW = new Date("2026-11-30T12:00:00+03:00");
const at = (clock: string) => new Date(`2026-11-24T${clock}:00+03:00`).toISOString();
const t = i18n.t.bind(i18n);
const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

const VISITS: RiteVisit[] = [
  { rite: UMRAH_STAGE.TAWAF, enteredAt: at("21:00"), leftAt: at("21:55") },
  { rite: UMRAH_STAGE.SAI, enteredAt: at("22:10"), leftAt: at("23:05") },
  { rite: UMRAH_STAGE.TAHALLUL, enteredAt: at("23:10"), leftAt: at("23:20") },
];

const record = (over: Partial<UmrahRecord> = {}): UmrahRecord => ({
  id: "umrah-1",
  startedAt: at("21:00"),
  completedAt: at("23:20"),
  durationMinutes: 140,
  hijriDate: "14 6 1448",
  gregorianDate: "2026-11-24",
  visits: VISITS,
  originalVisits: null,
  correctedAt: null,
  finishedBy: UMRAH_FINISH.COMPLETE,
  seen: false,
  resumed: false,
  ...over,
});

const Pathname = () => <Text testID="list">{usePathname()}</Text>;

const renderAt = (id: string) =>
  renderRouter(
    {
      "umrah/record": () => <RecordScreen />,
      "umrah/history": () => <Pathname />,
    },
    {
      initialUrl: `/umrah/record?id=${id}`,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

const renderRecord = (kept: UmrahRecord, waiting = false) => {
  useUmrahGuideStore.setState({ history: [kept], pendingRecords: waiting ? [kept] : [] });
  return renderAt(kept.id);
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
  captureAppState();
  jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
  jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockImplementation(() => {});
  useAppStore.setState({ locale: AppLocale.EN });
  useUmrahGuideStore.setState({
    history: [],
    pendingRecords: [],
    historyRead: true,
    historyFailed: false,
  });
  usePreferencesStore.setState({ useWesternNumerals: true, use24HourTime: true });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  jest.mocked(UmrahDB.markSeen).mockClear();
  jest.mocked(UmrahDB.correctRecord).mockReset().mockResolvedValue(true);
});

describe("an Umrah's record", () => {
  it("shows its days and the time of each rite, and marks it opened", async () => {
    await renderRecord(record());
    expect(screen.getByText("24 November 2026")).toBeTruthy();
    expect(screen.getByTestId(UMRAH_TIME_TABLE_PART.TOTAL)).toBeTruthy();
    expect(screen.getByText(t("umrah.finish.makkahTimes"))).toBeTruthy();
    expect(UmrahDB.markSeen).toHaveBeenCalledWith("umrah-1");
    expect(useUmrahGuideStore.getState().history[0]?.seen).toBe(true);
  });

  it("offers the one correction, and spends it", async () => {
    await renderRecord(record({ seen: true }));
    await user().press(screen.getByRole("button", { name: t("umrah.correction.title") }));

    const [startDown] = screen.getAllByTestId(STEPPER_PART.DECREMENT, {
      includeHiddenElements: true,
    });
    await user().press(startDown);
    await user().press(screen.getByTestId(CORRECTION_SHEET_PART.SAVE));

    expect(UmrahDB.correctRecord).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId(UMRAH_CORRECTION_LINE)).toBeTruthy();
    expect(screen.queryByTestId(UMRAH_RECORD_PART.CORRECT)).toBeNull();
  });

  it("returns focus to the new record's opener after cancelling its correction", async () => {
    const first = record({ seen: true });
    const second = record({ id: "umrah-2", seen: true });
    useUmrahGuideStore.setState({ history: [first, second] });
    await renderAt(first.id);
    await user().press(screen.getByTestId(UMRAH_RECORD_PART.CORRECT));
    await user().press(
      screen.getAllByTestId(STEPPER_PART.DECREMENT, { includeHiddenElements: true })[0]
    );
    await user().press(screen.getByTestId(CORRECTION_SHEET_PART.SAVE));
    expect(screen.getByTestId(UMRAH_CORRECTION_LINE)).toBeOnTheScreen();

    await act(() => router.setParams({ id: second.id }));
    await user().press(screen.getByTestId(UMRAH_RECORD_PART.CORRECT));
    const focus = jest.mocked(AccessibilityInfo.sendAccessibilityEvent);
    focus.mockClear();
    await user().press(screen.getByTestId(CORRECTION_SHEET_PART.CANCEL));
    await act(() => jest.runOnlyPendingTimers());

    expect(focus).toHaveBeenLastCalledWith(
      expect.objectContaining({
        props: expect.objectContaining({ testID: UMRAH_RECORD_PART.CORRECT }),
      }),
      "focus"
    );
  });

  it("says a corrected record was corrected, with no second correction", async () => {
    await renderRecord(record({ seen: true, originalVisits: VISITS, correctedAt: at("23:30") }));
    expect(screen.getByTestId(UMRAH_CORRECTION_LINE)).toBeTruthy();
    expect(screen.queryByTestId(UMRAH_RECORD_PART.CORRECT)).toBeNull();
  });

  it("shows an old record's total, and says why there is no more", async () => {
    await renderRecord(record({ seen: true, visits: null }));
    expect(screen.getByTestId(UMRAH_RECORD_TIMES_PART.TOTAL_ONLY)).toBeTruthy();
    expect(screen.getByText(t("umrah.record.oldRecord"))).toBeTruthy();
    expect(screen.queryByTestId(UMRAH_RECORD_PART.CORRECT)).toBeNull();
  });

  it("offers no correction while the record waits to be saved", async () => {
    await renderRecord(record(), true);
    expect(screen.queryByTestId(UMRAH_RECORD_PART.CORRECT)).toBeNull();
    expect(UmrahDB.markSeen).not.toHaveBeenCalled();
  });

  it("marks a record opened when it arrives after the screen", async () => {
    useUmrahGuideStore.setState({ historyRead: false });
    await renderAt("umrah-1");
    expect(UmrahDB.markSeen).not.toHaveBeenCalled();
    await act(async () => useUmrahGuideStore.setState({ history: [record()] }));
    expect(UmrahDB.markSeen).toHaveBeenCalledWith("umrah-1");
  });

  it("says nothing while the first read is under way", async () => {
    useUmrahGuideStore.setState({ historyRead: false });
    await renderAt("missing");
    expect(screen.queryByText(t("umrah.record.missingTitle"))).toBeNull();
  });

  it("says a record it can't find is missing, and leads back to the list", async () => {
    await renderAt("missing");
    expect(screen.getByText(t("umrah.record.missingTitle"))).toBeTruthy();
    await user().press(screen.getByRole("button", { name: t("umrah.record.openList") }));
    expect(screen.getByTestId("list").props.children).toBe("/umrah/history");
  });

  it("closes the sheet when the screen moves to another record", async () => {
    const other = record({ id: "umrah-2", seen: true });
    useUmrahGuideStore.setState({ history: [record({ seen: true }), other], pendingRecords: [] });
    await renderAt("umrah-1");
    await user().press(screen.getByRole("button", { name: t("umrah.correction.title") }));
    expect(screen.getByTestId(CORRECTION_SHEET_PART.SAVE)).toBeTruthy();

    await act(() => router.setParams({ id: "umrah-2" }));

    expect(
      screen.queryByTestId(CORRECTION_SHEET_PART.SAVE, { includeHiddenElements: true })
    ).toBeNull();
    expect(UmrahDB.correctRecord).not.toHaveBeenCalled();
  });

  it("says a failed read, not a missing record, and reads again on Try again", async () => {
    useUmrahGuideStore.setState({ historyFailed: true });
    jest.mocked(UmrahDB.getHistory).mockResolvedValueOnce([record({ seen: true })]);
    await renderAt("umrah-1");
    expect(screen.getByText(t("umrah.history.loadFailedTitle"))).toBeTruthy();
    expect(screen.queryByText(t("umrah.record.missingTitle"))).toBeNull();

    await user().press(screen.getByRole("button", { name: t("umrah.finish.tryAgain") }));

    expect(screen.queryByText(t("umrah.history.loadFailedTitle"))).toBeNull();
    expect(screen.getByTestId(UMRAH_TIME_TABLE_PART.TOTAL)).toBeTruthy();
  });
});
