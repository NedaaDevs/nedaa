// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import FinishScreen, { UMRAH_FINISH_PART } from "@/app/umrah/complete";
import { AccessibilityInfo, Text } from "react-native";
import { usePathname } from "expo-router";
import { act, userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { STEPPER_PART } from "@/components/ui/stepper";
import { CORRECTION_SHEET_PART } from "@/components/umrah/UmrahCorrectionSheet";
import { UMRAH_CORRECTION_LINE } from "@/components/umrah/UmrahCorrectionLine";
import { UMRAH_TIME_TABLE_PART } from "@/components/umrah/UmrahTimeTable";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { UMRAH_STAGES, UMRAH_TIME_ZONE } from "@/constants/UmrahGuide";
import { AppLocale } from "@/enums/app";
import { UMRAH_AUDIENCE, UMRAH_FINISH, UMRAH_STAGE, type StageId } from "@/enums/umrah";
import i18n from "@/localization/i18n";
import { UmrahDB } from "@/services/umrah-db";
import { RATING_MOMENT } from "@/constants/FeedbackPrompts";
import { useAppStore } from "@/stores/app";
import { useDebugModeStore } from "@/stores/debugMode";
import { useRatingMomentStore } from "@/stores/ratingMoment";
import { usePreferencesStore } from "@/stores/preferences";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { captureAppState } from "@/test-helpers/appStateMock";
import { ThemeProvider } from "@/test-helpers/theme";
import { stageAt, stepAt } from "@/test-helpers/umrahStages";
import type { ActiveProgress, RiteVisit, UmrahRecord } from "@/types/umrah";
import { formatPrayerTime } from "@/utils/date";
import { durationText } from "@/utils/durationText";
import { noLaps } from "@/utils/umrahLaps";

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

/** Tuesday 24 November 2026, 11:30 PM in Makkah. */
const NOW = new Date("2026-11-24T23:30:00+03:00");
const at = (clock: string) => new Date(`2026-11-24T${clock}:00+03:00`).toISOString();

const t = i18n.t.bind(i18n);
const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
const button = (name: string) => screen.getByRole("button", { name });
const time = (iso: string) =>
  formatPrayerTime(new Date(iso), UMRAH_TIME_ZONE, { locale: AppLocale.EN, use24HourTime: true });
const range = (start: string, end: string) =>
  t("umrah.timeRange", { start: time(at(start)), end: time(at(end)) });
/** The test id of each view screen-reader focus was sent to, in order. */
const focusedIds = () =>
  jest
    .mocked(AccessibilityInfo.sendAccessibilityEvent)
    .mock.calls.map(([node]) => (node as unknown as { props?: { testID?: string } }).props?.testID);
const announced = () =>
  jest.mocked(AccessibilityInfo.announceForAccessibility).mock.calls.map(([said]) => said);
/** The test ids among `ids`, in the order the screen draws them. */
const drawnOrder = (ids: string[]) => [
  ...new Set(
    screen.container
      .queryAll((node) => ids.includes(node.props.testID))
      .map((node) => node.props.testID as string)
  ),
];
const rite = (stage: StageId) => t(UMRAH_STAGES[stageAt(stage)].titleKey);

/** Tawaf 9:00 to 9:55, Sa'i 10:10 to 11:05, Tahallul 11:10 to 11:20 PM. */
const VISITS: RiteVisit[] = [
  { rite: UMRAH_STAGE.TAWAF, enteredAt: at("21:00"), leftAt: at("21:55") },
  { rite: UMRAH_STAGE.SAI, enteredAt: at("22:10"), leftAt: at("23:05") },
  { rite: UMRAH_STAGE.TAHALLUL, enteredAt: at("23:10"), leftAt: at("23:20") },
];

const saved = (over: Partial<UmrahRecord> = {}): UmrahRecord => ({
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

/** Tahallul under way, every earlier rite timed. */
const tahallulUnderWay = (): ActiveProgress => ({
  currentStageIndex: stageAt(UMRAH_STAGE.TAHALLUL),
  currentStepIndex: stepAt(
    UMRAH_STAGE.TAHALLUL,
    UMRAH_STAGES[stageAt(UMRAH_STAGE.TAHALLUL)].steps[0].id
  ),
  completedStages: [UMRAH_STAGE.IHRAM, UMRAH_STAGE.TAWAF, UMRAH_STAGE.SAI],
  checklistState: {},
  visits: VISITS.slice(0, 2),
  openVisit: { rite: UMRAH_STAGE.TAHALLUL, enteredAt: at("23:10") },
  legacyStartedAt: null,
  updatedAt: at("23:20"),
  laps: noLaps(),
});

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

const renderFinish = () =>
  renderRouter(
    {
      [BACK_DESTINATION.TOOLS.route]: () => <Pathname />,
      [BACK_DESTINATION.UMRAH.route]: () => <Pathname />,
      "umrah/complete": () => <FinishScreen />,
    },
    {
      initialUrl: "/umrah/complete",
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

/** The screen opened again after its Umrah was finished. */
const reopen = async (record: UmrahRecord, waiting = false) => {
  useUmrahGuideStore.setState({
    activeProgress: null,
    history: [record],
    pendingRecords: waiting ? [record] : [],
  });
  await renderFinish();
};

/** A deferred write, so a test can see the screen while it saves. */
const holdSave = () => {
  let release: (fail?: boolean) => void = () => {};
  jest.mocked(UmrahDB.saveRecord).mockImplementationOnce(
    () =>
      new Promise<void>((resolve, reject) => {
        release = (fail) => (fail ? reject(new Error("disk full")) : resolve());
      })
  );
  return (fail?: boolean) => act(async () => release(fail));
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
  captureAppState();
  jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
  jest.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions").mockImplementation(() => {});
  jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockImplementation(() => {});
  jest.mocked(AccessibilityInfo.announceForAccessibility).mockClear();
  jest.mocked(AccessibilityInfo.sendAccessibilityEvent).mockClear();
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ useWesternNumerals: true, use24HourTime: true });
  useUmrahGuideStore.setState({
    selectedGender: UMRAH_AUDIENCE.MAN,
    selectedMiqat: null,
    history: [],
    pendingRecords: [],
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  jest.mocked(UmrahDB.saveRecord).mockReset().mockResolvedValue(undefined);
  jest.mocked(UmrahDB.correctRecord).mockReset().mockResolvedValue(true);
});

describe("the rating moment", () => {
  const pending = () => useRatingMomentStore.getState().pending;
  beforeEach(() => {
    useDebugModeStore.setState({ isEnabled: true });
    useRatingMomentStore.setState({ pending: null });
  });
  afterEach(() => useDebugModeStore.setState({ isEnabled: false }));

  it("follows a finished, saved Umrah once it is left", async () => {
    const release = holdSave();
    useUmrahGuideStore.setState({ activeProgress: tahallulUnderWay() });
    await renderFinish();
    await release();
    expect(pending()).toBeNull();
    await screen.unmount();
    expect(pending()).toMatchObject({
      moment: RATING_MOMENT.UMRAH,
      leaving: BACK_DESTINATION.UMRAH_COMPLETE.href,
    });
  });

  it("does not follow one that could not be saved", async () => {
    const release = holdSave();
    useUmrahGuideStore.setState({ activeProgress: tahallulUnderWay() });
    await renderFinish();
    await release(true);
    await screen.unmount();
    expect(pending()).toBeNull();
  });

  it("does not follow an old record opened again", async () => {
    await reopen(saved());
    await screen.unmount();
    expect(pending()).toBeNull();
  });
});

describe("finishing the Umrah", () => {
  it("shows the times while saving, then says where the record is kept", async () => {
    const release = holdSave();
    useUmrahGuideStore.setState({ activeProgress: tahallulUnderWay() });
    await renderFinish();

    expect(screen.getByRole("header", { name: t("umrah.finish.complete") })).toBeTruthy();
    expect(screen.getByTestId(UMRAH_FINISH_PART.STATUS).props.accessibilityLabel).toBe(
      t("umrah.finish.saving")
    );
    expect(screen.getAllByTestId(UMRAH_TIME_TABLE_PART.ROW)).toHaveLength(3);
    expect(screen.getByTestId(UMRAH_FINISH_PART.CORRECT).props.accessibilityState).toMatchObject({
      disabled: true,
    });

    expect(announced()).toEqual([]);
    await release();

    expect(screen.getByTestId(UMRAH_FINISH_PART.STATUS).props.accessibilityLabel).toBe(
      t("umrah.finish.saved")
    );
    expect(announced()).toEqual([t("umrah.finish.saved")]);
    expect(drawnOrder([UMRAH_FINISH_PART.STATUS, UMRAH_TIME_TABLE_PART.TABLE])).toEqual([
      UMRAH_FINISH_PART.STATUS,
      UMRAH_TIME_TABLE_PART.TABLE,
    ]);
    expect(useUmrahGuideStore.getState().activeProgress).toBeNull();
  });

  it("puts a failed save under the dates and saves again on Try again", async () => {
    const release = holdSave();
    useUmrahGuideStore.setState({ activeProgress: tahallulUnderWay() });
    await renderFinish();
    await release(true);

    expect(screen.getByTestId(UMRAH_FINISH_PART.FAILED)).toBeTruthy();
    expect(screen.getByText(t("umrah.finish.saveFailedTitle"))).toBeTruthy();
    // The body is spoken with the title: the record is kept.
    expect(announced()).toEqual([
      t("a11y.join", {
        first: t("umrah.finish.saveFailedTitle"),
        second: t("umrah.finish.saveFailedBody"),
      }),
    ]);
    expect(drawnOrder([UMRAH_FINISH_PART.FAILED, UMRAH_TIME_TABLE_PART.TABLE])).toEqual([
      UMRAH_FINISH_PART.FAILED,
      UMRAH_TIME_TABLE_PART.TABLE,
    ]);
    expect(screen.queryByTestId(UMRAH_FINISH_PART.CORRECT)).toBeNull();
    // The table still shows: the record is kept in the app.
    expect(screen.getByTestId(UMRAH_TIME_TABLE_PART.TABLE)).toBeTruthy();

    const retried = holdSave();
    await user().press(button(t("umrah.finish.tryAgain")));

    // While it retries, the failed card and a busy Try again stay in place.
    expect(screen.getByTestId(UMRAH_FINISH_PART.FAILED)).toBeTruthy();
    expect(screen.getByTestId(UMRAH_FINISH_PART.RETRY).props.accessibilityState).toMatchObject({
      disabled: true,
      busy: true,
    });
    await retried();

    expect(screen.queryByTestId(UMRAH_FINISH_PART.FAILED)).toBeNull();
    expect(screen.getByTestId(UMRAH_FINISH_PART.STATUS).props.accessibilityLabel).toBe(
      t("umrah.finish.saved")
    );
    expect(useUmrahGuideStore.getState().pendingRecords).toEqual([]);
  });

  it("says the failure again when Try again fails", async () => {
    const release = holdSave();
    useUmrahGuideStore.setState({ activeProgress: tahallulUnderWay() });
    await renderFinish();
    await release(true);
    const failure = t("a11y.join", {
      first: t("umrah.finish.saveFailedTitle"),
      second: t("umrah.finish.saveFailedBody"),
    });
    expect(announced()).toEqual([failure]);

    const retried = holdSave();
    await user().press(button(t("umrah.finish.tryAgain")));
    await retried(true);

    expect(screen.getByTestId(UMRAH_FINISH_PART.FAILED)).toBeTruthy();
    expect(announced()).toEqual([failure, failure]);
  });

  it("calls this record saved on Try again while an older one still waits", async () => {
    const older = saved({ id: "umrah-0", startedAt: at("09:00"), completedAt: at("11:00") });
    const latest = saved();
    useUmrahGuideStore.setState({
      activeProgress: null,
      history: [latest, older],
      pendingRecords: [latest, older],
    });
    jest
      .mocked(UmrahDB.saveRecord)
      .mockImplementation(async (record) =>
        record.id === older.id ? Promise.reject(new Error("disk full")) : undefined
      );
    await renderFinish();
    expect(screen.getByTestId(UMRAH_FINISH_PART.FAILED)).toBeTruthy();

    await user().press(button(t("umrah.finish.tryAgain")));

    expect(screen.queryByTestId(UMRAH_FINISH_PART.FAILED)).toBeNull();
    expect(screen.getByTestId(UMRAH_FINISH_PART.STATUS).props.accessibilityLabel).toBe(
      t("umrah.finish.saved")
    );
    expect(useUmrahGuideStore.getState().pendingRecords).toEqual([older]);
  });

  it("gives an Umrah begun before rite times its total alone", async () => {
    useUmrahGuideStore.setState({
      activeProgress: { ...tahallulUnderWay(), legacyStartedAt: at("21:00") },
    });
    await renderFinish();

    const total = screen.getByTestId(UMRAH_FINISH_PART.TOTAL_ONLY);
    expect(total).toHaveTextContent(durationText(150, t), { exact: false });
    expect(screen.queryByTestId(UMRAH_TIME_TABLE_PART.TABLE)).toBeNull();
    expect(screen.queryByTestId(UMRAH_FINISH_PART.CORRECT)).toBeNull();
  });

  it("goes to Tools on Done", async () => {
    await reopen(saved());
    await user().press(screen.getByTestId(UMRAH_FINISH_PART.DONE));
    expect(screen.getByTestId("pathname").props.children).toBe(
      BACK_DESTINATION.TOOLS.href.replace("/(tabs)", "")
    );
  });
});

describe("the time table", () => {
  it("lists each rite, the rests between them, and the total with its range", async () => {
    await reopen(saved());

    expect(screen.getAllByTestId(UMRAH_TIME_TABLE_PART.ROW)).toHaveLength(3);
    expect(screen.getAllByTestId(UMRAH_TIME_TABLE_PART.REST)).toHaveLength(2);
    expect(
      screen.getByText(
        t("umrah.finish.rest", { after: rite(UMRAH_STAGE.TAWAF), before: rite(UMRAH_STAGE.SAI) })
      )
    ).toBeTruthy();
    expect(screen.getByText(range("21:00", "23:20"))).toBeTruthy();
    expect(screen.getByText(t("umrah.finish.makkahTimes"))).toBeTruthy();
    expect(screen.queryByTestId(UMRAH_TIME_TABLE_PART.TAG)).toBeNull();
  });

  it("gives a resumed Umrah its total with no range and no rests", async () => {
    await reopen(saved({ resumed: true }));

    expect(screen.getByTestId(UMRAH_TIME_TABLE_PART.TOTAL)).toBeTruthy();
    expect(screen.queryByText(range("21:00", "23:20"))).toBeNull();
    expect(screen.queryByTestId(UMRAH_TIME_TABLE_PART.REST)).toBeNull();
  });

  it("shows a record that is still waiting to be saved as failed", async () => {
    await reopen(saved(), true);
    expect(screen.getByTestId(UMRAH_FINISH_PART.FAILED)).toBeTruthy();
  });

  it("calls a waiting record saved once a write elsewhere lands", async () => {
    await reopen(saved(), true);
    await act(async () => useUmrahGuideStore.setState({ pendingRecords: [] }));

    expect(screen.queryByTestId(UMRAH_FINISH_PART.FAILED)).toBeNull();
    expect(screen.getByTestId(UMRAH_FINISH_PART.STATUS).props.accessibilityLabel).toBe(
      t("umrah.finish.saved")
    );
  });
});

describe("correcting a time", () => {
  it("moves Tawaf's start, says what it was, and spends the one correction", async () => {
    await reopen(saved());
    await user().press(button(t("umrah.correction.title")));

    expect(screen.getByTestId(CORRECTION_SHEET_PART.START).props.children).toBe(time(at("21:00")));
    const save = screen.getByTestId(CORRECTION_SHEET_PART.SAVE);
    expect(save.props.accessibilityState).toMatchObject({ disabled: true });

    const [startDown] = screen.getAllByTestId(STEPPER_PART.DECREMENT, {
      includeHiddenElements: true,
    });
    await user().press(startDown);

    expect(screen.getByTestId(CORRECTION_SHEET_PART.START).props.children).toBe(time(at("20:59")));
    expect(screen.getByText(t("umrah.correction.was", { time: time(at("21:00")) }))).toBeTruthy();

    await user().press(screen.getByTestId(CORRECTION_SHEET_PART.SAVE));

    expect(UmrahDB.correctRecord).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId(UMRAH_TIME_TABLE_PART.TAG)).toBeTruthy();
    expect(screen.getByTestId(UMRAH_CORRECTION_LINE)).toBeTruthy();
    expect(screen.getByText(range("20:59", "23:20"))).toBeTruthy();
    expect(screen.queryByTestId(UMRAH_FINISH_PART.CORRECT)).toBeNull();
    // Focus lands on the line, which reads the change; nothing else is said.
    expect(focusedIds().at(-1)).toBe(UMRAH_CORRECTION_LINE);
    expect(announced()).toEqual([t("umrah.finish.saved")]);
  });

  it("keeps the sheet open with the times when the correction can't be saved", async () => {
    jest.mocked(UmrahDB.correctRecord).mockRejectedValueOnce(new Error("disk full"));
    await reopen(saved());
    await user().press(button(t("umrah.correction.title")));
    const [startDown] = screen.getAllByTestId(STEPPER_PART.DECREMENT, {
      includeHiddenElements: true,
    });
    await user().press(startDown);
    await user().press(screen.getByTestId(CORRECTION_SHEET_PART.SAVE));

    expect(screen.getByText(t("umrah.correction.failed"))).toBeTruthy();
    expect(screen.getByTestId(CORRECTION_SHEET_PART.START).props.children).toBe(time(at("20:59")));
    expect(screen.queryByTestId(UMRAH_TIME_TABLE_PART.TAG)).toBeNull();
  });

  it("switches between the rites it timed", async () => {
    await reopen(saved());
    await user().press(button(t("umrah.correction.title")));
    await user().press(screen.getByTestId(CORRECTION_SHEET_PART.RITE(UMRAH_STAGE.SAI)));

    expect(screen.getByTestId(CORRECTION_SHEET_PART.START).props.children).toBe(time(at("22:10")));
    expect(screen.getByTestId(CORRECTION_SHEET_PART.END).props.children).toBe(time(at("23:05")));
  });

  it("says less than a minute for a rite and a total of no minutes", async () => {
    const instant = [{ rite: UMRAH_STAGE.TAWAF, enteredAt: at("21:00"), leftAt: at("21:00") }];
    await reopen(saved({ visits: instant, completedAt: at("21:00"), durationMinutes: 0 }));

    expect(screen.getByTestId(UMRAH_TIME_TABLE_PART.ROW)).toHaveTextContent(
      t("common.underMinute"),
      { exact: false }
    );
    expect(screen.getByTestId(UMRAH_TIME_TABLE_PART.TOTAL)).toHaveTextContent(
      t("common.underMinute"),
      { exact: false }
    );

    await user().press(button(t("umrah.correction.title")));
    expect(
      screen.getByText(t("umrah.correction.total", { duration: t("common.underMinute") }))
    ).toBeTruthy();
  });

  it("is not offered for a record already corrected", async () => {
    await reopen(saved({ correctedAt: at("23:25"), originalVisits: VISITS }));
    expect(screen.queryByTestId(UMRAH_FINISH_PART.CORRECT)).toBeNull();
  });
});
