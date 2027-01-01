// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import UmrahHome from "@/app/umrah/index";
import { StyleSheet, Text } from "react-native";
import { useLocalSearchParams, usePathname } from "expo-router";
import { act, userEvent, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { UMRAH_LARGE_PART } from "@/constants/UmrahLarge";
import { umrahRiteRowId, umrahRiteWordsId } from "@/components/umrah/UmrahRiteList";
import { STICKY_ACTION_PART } from "@/components/ui/sticky-action-bar";
import { PANE_PART } from "@/components/ui/pane-pair";
import { SKY_PART } from "@/components/ui/sky-background";
import { UMRAH_RESUME_PART } from "@/components/umrah/UmrahResumeCard";
import { UMRAH_MENU_PART } from "@/components/umrah/UmrahGuideMenu";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { TOAST_KIND } from "@/constants/Toast";
import { UMRAH_LAPS, UMRAH_STAGES, UMRAH_TIME_ZONE } from "@/constants/UmrahGuide";
import { AppLocale } from "@/enums/app";
import { UMRAH_AUDIENCE, UMRAH_COUNTED_RITE, UMRAH_FINISH, UMRAH_STAGE } from "@/enums/umrah";
import { SimulatedClockContext } from "@/hooks/useTodayClock";
import i18n from "@/localization/i18n";
import { UmrahDB } from "@/services/umrah-db";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useToastStore } from "@/stores/toast";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { ThemeProvider } from "@/test-helpers/theme";
import { stageAt } from "@/test-helpers/umrahStages";
import type { ActiveProgress, UmrahRecord } from "@/types/umrah";
import { formatPrayerTime } from "@/utils/date";
import { noLaps } from "@/utils/umrahLaps";
import { umrahLarge } from "@/utils/umrahLarge";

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

const t = i18n.t.bind(i18n);
const store = () => useUmrahGuideStore.getState();

/** Tuesday 24 November 2026, 9:00 PM in Makkah. */
const NOW = new Date("2026-11-24T21:00:00+03:00");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const SAI = stageAt(UMRAH_STAGE.SAI);
const stepOf = (stage: number, id: string) =>
  UMRAH_STAGES[stage].steps.findIndex((step) => step.id === id);

/** An Umrah on Sa'i's given lap, its last count made `ago` before now. */
const onSaiLap = (lap: number, ago: number): ActiveProgress => {
  const before = (minutes: number) => new Date(NOW.getTime() - ago - minutes * MINUTE);
  const lastStep = before(0).toISOString();
  return {
    currentStageIndex: SAI,
    currentStepIndex: stepOf(SAI, "sai-laps"),
    completedStages: [UMRAH_STAGE.IHRAM, UMRAH_STAGE.TAWAF],
    checklistState: {},
    visits: [
      {
        rite: UMRAH_STAGE.TAWAF,
        enteredAt: before(60).toISOString(),
        leftAt: before(30).toISOString(),
      },
    ],
    openVisit: { rite: UMRAH_STAGE.SAI, enteredAt: before(20).toISOString() },
    legacyStartedAt: null,
    updatedAt: lastStep,
    laps: {
      [UMRAH_COUNTED_RITE.TAWAF]: Array.from({ length: UMRAH_LAPS }, () =>
        before(30).toISOString()
      ),
      [UMRAH_COUNTED_RITE.SAI]: Array.from({ length: lap - 1 }, () => lastStep),
    },
  };
};

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

/** The step screen's stand-in: its path, and the rite it opens on. */
const Step = () => {
  const { stageIndex } = useLocalSearchParams<{ stageIndex?: string }>();
  return (
    <>
      <Pathname />
      <Text testID="stage-index">{stageIndex}</Text>
    </>
  );
};

const renderHome = () =>
  renderRouter(
    {
      [BACK_DESTINATION.UMRAH.route]: () => <UmrahHome />,
      [BACK_DESTINATION.TOOLS.route]: () => null,
      "umrah/step": () => <Step />,
      [BACK_DESTINATION.UMRAH_PREPARE.route]: () => <Pathname />,
      [BACK_DESTINATION.UMRAH_HISTORY.route]: () => <Pathname />,
    },
    {
      initialUrl: BACK_DESTINATION.UMRAH.href as string,
      wrapper: ({ children }) => (
        <ThemeProvider>
          <SimulatedClockContext value={NOW}>{children}</SimulatedClockContext>
        </ThemeProvider>
      ),
    }
  );

beforeEach(() => {
  jest.clearAllMocks();
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ useWesternNumerals: true, use24HourTime: false });
  useToastStore.setState({ toast: null });
  useUmrahGuideStore.setState({
    activeProgress: null,
    history: [],
    pendingRecords: [],
    selectedGender: null,
  });
});

describe("before an Umrah", () => {
  it("keeps the same rites when the guide goes from stacked to side by side", async () => {
    try {
      await setWindow({ ...PHONE, width: 390 });
      await renderHome();
      const rite = screen.getByTestId(umrahRiteRowId(0));
      expect(within(screen.getByTestId(PANE_PART.END)).getByTestId(umrahRiteRowId(0))).toBe(rite);
      // Wide, but too short for the large layout: the two panes stay.
      await setWindow(WINDOWS.freeForm);
      expect(within(screen.getByTestId(PANE_PART.END)).getByTestId(umrahRiteRowId(0))).toBe(rite);
      expect(
        within(screen.getByTestId(PANE_PART.START)).getByTestId(UMRAH_RESUME_PART.CARD)
      ).toBeOnTheScreen();
    } finally {
      await setWindow(PHONE);
    }
  });

  it("draws the sky under the screen", async () => {
    await renderHome();

    const sky = screen.getAllByTestId(SKY_PART.CANVAS, { includeHiddenElements: true });
    expect(sky).toHaveLength(1);
  });

  it("says what the guide does and lists each rite's content", async () => {
    await renderHome();

    expect(screen.getByText(t("umrah.home.newTitle"))).toBeTruthy();
    expect(screen.getByText(t("umrah.stages.sai.subtitle"))).toBeTruthy();
    expect(screen.queryByRole("button", { name: t("umrah.home.menu") })).toBeNull();
  });

  it("asks who the guide is for once, then opens the first rite", async () => {
    await renderHome();

    await userEvent.press(screen.getByRole("button", { name: t("umrah.startUmrah") }));
    const go = screen.getByRole("button", { name: t("umrah.continue") });
    expect(go).toBeDisabled();

    await userEvent.press(screen.getByText(t("umrah.audience.woman")));
    await userEvent.press(go);

    expect(store().selectedGender).toBe(UMRAH_AUDIENCE.WOMAN);
    expect(store().activeProgress?.currentStageIndex).toBe(0);
    expect(screen.getByTestId("pathname")).toHaveTextContent("/umrah/step");
  });

  it("opens the first rite at once when the choice is saved", async () => {
    useUmrahGuideStore.setState({ selectedGender: UMRAH_AUDIENCE.MAN });
    await renderHome();

    await userEvent.press(screen.getByRole("button", { name: t("umrah.startUmrah") }));

    expect(screen.queryByText(t("umrah.audience.title"))).toBeNull();
    expect(screen.getByTestId("pathname")).toHaveTextContent("/umrah/step");
  });

  it("asks who the guide is for before a new Umrah when nobody chose yet", async () => {
    useUmrahGuideStore.setState({ activeProgress: onSaiLap(4, 4 * DAY) });
    await renderHome();

    await userEvent.press(screen.getByTestId(UMRAH_RESUME_PART.START_NEW));
    await userEvent.press(screen.getByRole("button", { name: t("umrah.startOver.confirm") }));
    await userEvent.press(screen.getByText(t("umrah.audience.man")));
    await userEvent.press(screen.getByRole("button", { name: t("umrah.continue") }));

    expect(store().selectedGender).toBe(UMRAH_AUDIENCE.MAN);
    expect(store().activeProgress?.currentStageIndex).toBe(0);
    expect(screen.getByTestId("pathname")).toHaveTextContent("/umrah/step");
  });
});

describe("an Umrah under way", () => {
  it("names the lap, where it leads and when the last step was", async () => {
    useUmrahGuideStore.setState({ activeProgress: onSaiLap(3, 10 * MINUTE) });
    await renderHome();

    const step = t("umrah.steps.sai.lap.title", { number: 3 });
    const rite = t("umrah.stages.sai.title");
    expect(screen.getByText(t("umrah.home.riteStep", { rite, step }))).toBeTruthy();
    expect(screen.getByText(t("umrah.home.toMarwa"))).toBeTruthy();
    expect(screen.getByText(/^Last step at 8:50/)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: t("umrah.home.continueRite", { rite }) })
    ).toBeTruthy();
  });

  it("marks each rite, the current one by its highlight and its spoken state", async () => {
    useUmrahGuideStore.setState({ activeProgress: onSaiLap(3, 10 * MINUTE) });
    await renderHome();

    const row = (index: number) => screen.getByTestId(umrahRiteRowId(index));
    const spoken = (index: number, state: string) =>
      t("a11y.join", { first: t(UMRAH_STAGES[index].titleKey), second: state });
    expect(row(1)).toHaveProp("accessibilityLabel", spoken(1, t("umrah.home.riteDone")));
    expect(row(SAI)).toHaveProp("accessibilityLabel", spoken(SAI, t("a11y.umrah.riteNow")));
    expect(row(3)).toHaveProp("accessibilityLabel", spoken(3, t("umrah.home.riteNotStarted")));
    expect(screen.queryByText(t("a11y.umrah.riteNow"))).toBeNull();
  });

  it("says how long ago the last step was, from the hour", async () => {
    useUmrahGuideStore.setState({ activeProgress: onSaiLap(3, 3 * HOUR) });
    await renderHome();

    expect(screen.getByText(/^Last step 3 hours ago, at 6:00/)).toBeTruthy();
  });

  it("names the day once the last step was before Makkah's midnight", async () => {
    useUmrahGuideStore.setState({ activeProgress: onSaiLap(3, 22 * HOUR) });
    await renderHome();

    expect(screen.getByText(/^Last step 22 hours ago, on 23 November at 11:00/)).toBeTruthy();
  });

  it("clears the Umrah from the menu once confirmed, keeping past ones", async () => {
    useUmrahGuideStore.setState({ activeProgress: onSaiLap(3, 10 * MINUTE) });
    await renderHome();

    await userEvent.press(screen.getByRole("button", { name: t("umrah.home.menu") }));
    await userEvent.press(screen.getByTestId(UMRAH_MENU_PART.START_OVER));
    await userEvent.press(screen.getByRole("button", { name: t("umrah.startOver.confirm") }));

    expect(store().activeProgress).toBeNull();
    expect(screen.getByRole("button", { name: t("umrah.startUmrah") })).toBeTruthy();
  });
});

describe("between two rites", () => {
  /** Tawaf finished `ago` before now, Sa'i not begun. */
  const tawafDone = (ago: number, resting?: boolean): ActiveProgress => {
    const left = new Date(NOW.getTime() - ago).toISOString();
    return {
      ...onSaiLap(1, ago),
      currentStageIndex: stageAt(UMRAH_STAGE.TAWAF),
      currentStepIndex: UMRAH_STAGES[stageAt(UMRAH_STAGE.TAWAF)].steps.length - 1,
      visits: [{ rite: UMRAH_STAGE.TAWAF, enteredAt: left, leftAt: left }],
      openVisit: null,
      updatedAt: left,
      ...(resting ? { resting } : {}),
    };
  };
  const tawaf = () => t("umrah.stages.tawaf.title");
  const sai = () => t("umrah.stages.sai.title");

  it("names the rite complete and the one after it", async () => {
    useUmrahGuideStore.setState({ activeProgress: tawafDone(5 * MINUTE) });
    await renderHome();

    expect(screen.getByText(t("umrah.riteDone.title", { rite: tawaf() }))).toBeTruthy();
    expect(screen.getByText(t("umrah.nextStage", { name: sai() }))).toBeTruthy();
  });

  it("after Ihram, says the person is in Ihram", async () => {
    const ihram = stageAt(UMRAH_STAGE.IHRAM);
    useUmrahGuideStore.setState({
      activeProgress: {
        ...tawafDone(5 * MINUTE),
        currentStageIndex: ihram,
        currentStepIndex: UMRAH_STAGES[ihram].steps.length - 1,
        completedStages: [UMRAH_STAGE.IHRAM],
        visits: [],
        laps: noLaps(),
      },
    });
    await renderHome();

    expect(screen.getByText(t("umrah.riteDone.ihramTitle"))).toBeTruthy();
    expect(
      screen.queryByText(t("umrah.riteDone.title", { rite: t("umrah.stages.ihram.title") }))
    ).toBeNull();
  });

  it("shows a rest by the time it began, with no hours counted", async () => {
    useUmrahGuideStore.setState({ activeProgress: tawafDone(2 * HOUR, true) });
    await renderHome();

    expect(screen.getByText(t("umrah.rest.title", { rite: sai() }))).toBeTruthy();
    const began = new Date(NOW.getTime() - 2 * HOUR);
    const time = formatPrayerTime(began, UMRAH_TIME_ZONE, {
      locale: AppLocale.EN,
      use24HourTime: false,
    });
    expect(screen.getByText(t("umrah.rest.began", { time }))).toBeTruthy();
    expect(screen.queryByText(t("umrah.home.lastStepHoursAgo", { count: 2, time }))).toBeNull();
  });

  it("starts the next rite from the button", async () => {
    useUmrahGuideStore.setState({ activeProgress: tawafDone(2 * HOUR, true) });
    await renderHome();

    await userEvent.press(
      screen.getByRole("button", { name: t("umrah.riteDone.start", { rite: sai() }) })
    );

    expect(store().activeProgress?.currentStageIndex).toBe(SAI);
    expect(store().activeProgress?.resting).toBeUndefined();
    expect(screen.getByTestId("pathname")).toHaveTextContent("/umrah/step");
    expect(screen.getByTestId("stage-index")).toHaveTextContent(String(SAI));
  });

  it("after days away, names the next rite and goes on into it", async () => {
    useUmrahGuideStore.setState({ activeProgress: tawafDone(4 * DAY) });
    await renderHome();

    expect(screen.getByText(t("umrah.home.unfinishedTitle"))).toBeTruthy();
    expect(screen.getByText(t("umrah.riteDone.title", { rite: tawaf() }))).toBeTruthy();
    expect(screen.queryByText(t("umrah.home.stoppedAt", { place: sai() }))).toBeNull();
    await userEvent.press(
      screen.getByRole("button", { name: t("umrah.riteDone.start", { rite: sai() }) })
    );

    expect(store().activeProgress?.resumedAfterAbsence).toBe(true);
    expect(store().activeProgress?.currentStageIndex).toBe(SAI);
    expect(screen.getByTestId("pathname")).toHaveTextContent("/umrah/step");
    expect(screen.getByTestId("stage-index")).toHaveTextContent(String(SAI));
  });
});

describe("past Umrahs", () => {
  const past: UmrahRecord = {
    id: "past-1",
    startedAt: "2026-11-20T09:00:00+03:00",
    completedAt: "2026-11-20T11:30:00+03:00",
    durationMinutes: 150,
    hijriDate: "9 6 1448",
    gregorianDate: "2026-11-20",
    visits: null,
    originalVisits: null,
    correctedAt: null,
    finishedBy: UMRAH_FINISH.COMPLETE,
    seen: true,
    resumed: false,
  };

  it.each([
    [[], false],
    [[past], true],
  ])("lists the way to past Umrahs only once one is saved", async (history, shown) => {
    useUmrahGuideStore.setState({ activeProgress: onSaiLap(3, 10 * MINUTE), history });
    await renderHome();

    expect(screen.queryByText(t("umrah.history.title")) !== null).toBe(shown);
    await userEvent.press(screen.getByRole("button", { name: t("umrah.home.menu") }));
    expect(screen.queryByTestId(UMRAH_MENU_PART.HISTORY) !== null).toBe(shown);
  });
});

describe("an Umrah left for days", () => {
  it("offers to go on from the lap, to save it, or to start anew", async () => {
    useUmrahGuideStore.setState({ activeProgress: onSaiLap(4, 4 * DAY) });
    await renderHome();

    expect(screen.getByText(t("umrah.home.unfinishedTitle"))).toBeTruthy();
    expect(screen.getByText(/^Last step 4 days ago, on 20 November at 9:00/)).toBeTruthy();
    const step = t("umrah.steps.sai.lap.title", { number: 4 });
    expect(
      screen.getByRole("button", { name: t("umrah.home.continueFrom", { step }) })
    ).toBeTruthy();
    expect(screen.getByTestId(UMRAH_RESUME_PART.FINISH)).toBeTruthy();
    expect(screen.queryByRole("button", { name: t("umrah.startUmrah") })).toBeNull();
  });

  it("goes on from the lap without counting the days away", async () => {
    const progress = onSaiLap(4, 4 * DAY);
    useUmrahGuideStore.setState({ activeProgress: progress });
    await renderHome();

    await userEvent.press(screen.getByTestId(UMRAH_RESUME_PART.CONTINUE));

    const resumed = store().activeProgress;
    expect(resumed?.openVisit).toBeNull();
    expect(resumed?.visits.at(-1)).toEqual({
      rite: UMRAH_STAGE.SAI,
      enteredAt: progress.openVisit?.enteredAt,
      leftAt: progress.updatedAt,
    });
    expect(Date.parse(resumed?.updatedAt ?? "")).toBeGreaterThan(Date.parse(progress.updatedAt));
    expect(screen.getByTestId("pathname")).toHaveTextContent("/umrah/step");
  });

  it("saves it ending at the last step, and says so", async () => {
    const progress = onSaiLap(4, 4 * DAY);
    useUmrahGuideStore.setState({ activeProgress: progress });
    await renderHome();

    await userEvent.press(screen.getByTestId(UMRAH_RESUME_PART.FINISH));

    expect(UmrahDB.saveRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        completedAt: progress.updatedAt,
        finishedBy: UMRAH_FINISH.ABSENCE,
      })
    );
    expect(store().activeProgress).toBeNull();
    expect(useToastStore.getState().toast).toMatchObject({
      kind: TOAST_KIND.SUCCESS,
      message: t("umrah.absence.saved"),
    });
  });

  it("offers no save when no rite was timed", async () => {
    useUmrahGuideStore.setState({
      activeProgress: {
        ...onSaiLap(4, 4 * DAY),
        currentStageIndex: 0,
        currentStepIndex: 0,
        completedStages: [],
        visits: [],
        openVisit: null,
      },
    });
    await renderHome();

    expect(screen.queryByTestId(UMRAH_RESUME_PART.FINISH)).toBeNull();
  });

  it("starts a new Umrah after asking first", async () => {
    useUmrahGuideStore.setState({
      activeProgress: onSaiLap(4, 4 * DAY),
      selectedGender: UMRAH_AUDIENCE.BOTH,
    });
    await renderHome();

    await userEvent.press(screen.getByTestId(UMRAH_RESUME_PART.START_NEW));
    await userEvent.press(screen.getByRole("button", { name: t("umrah.startOver.confirm") }));

    expect(store().activeProgress?.currentStageIndex).toBe(0);
    expect(store().activeProgress?.completedStages).toEqual([]);
    expect(screen.getByTestId("pathname")).toHaveTextContent("/umrah/step");
  });

  it("asks who the guide is for before a new Umrah when nobody chose yet", async () => {
    useUmrahGuideStore.setState({ activeProgress: onSaiLap(4, 4 * DAY) });
    await renderHome();

    await userEvent.press(screen.getByTestId(UMRAH_RESUME_PART.START_NEW));
    await userEvent.press(screen.getByRole("button", { name: t("umrah.startOver.confirm") }));
    await userEvent.press(screen.getByText(t("umrah.audience.man")));
    await userEvent.press(screen.getByRole("button", { name: t("umrah.continue") }));

    expect(store().selectedGender).toBe(UMRAH_AUDIENCE.MAN);
    expect(store().activeProgress?.currentStageIndex).toBe(0);
    expect(screen.getByTestId("pathname")).toHaveTextContent("/umrah/step");
  });
});

describe("on a window with room for the large layout", () => {
  afterEach(() => setWindow(PHONE));

  const large = async (
    activeProgress: ActiveProgress | null,
    window: { width: number; height: number } = WINDOWS.ipad13
  ) => {
    await setWindow(window);
    useUmrahGuideStore.setState({ activeProgress });
    await renderHome();
  };
  const drawing = () => within(screen.getByTestId(UMRAH_LARGE_PART.DRAWING));
  const hidden = { includeHiddenElements: true };
  /** Tawaf under way with `counted` rounds done. */
  const inTawaf = (counted: number): ActiveProgress => {
    const tawaf = stageAt(UMRAH_STAGE.TAWAF);
    const at = new Date(NOW.getTime() - 10 * MINUTE).toISOString();
    return {
      ...onSaiLap(1, 10 * MINUTE),
      currentStageIndex: tawaf,
      currentStepIndex: UMRAH_STAGES[tawaf].steps.findIndex((step) => step.counts !== undefined),
      completedStages: [UMRAH_STAGE.IHRAM],
      visits: [],
      openVisit: { rite: UMRAH_STAGE.TAWAF, enteredAt: at },
      laps: { ...noLaps(), [UMRAH_COUNTED_RITE.TAWAF]: Array.from({ length: counted }, () => at) },
    };
  };
  /** The rite finished, the next not begun. */
  const finished = (rite: typeof UMRAH_STAGE.IHRAM | typeof UMRAH_STAGE.TAWAF) => {
    const index = stageAt(rite);
    return {
      ...inTawaf(rite === UMRAH_STAGE.TAWAF ? UMRAH_LAPS : 0),
      currentStageIndex: index,
      currentStepIndex: UMRAH_STAGES[index].steps.length - 1,
      completedStages: UMRAH_STAGES.slice(0, index + 1).map((stage) => stage.id),
      openVisit: null,
    };
  };
  const inTahallul = (): ActiveProgress => ({
    ...onSaiLap(1, 10 * MINUTE),
    currentStageIndex: stageAt(UMRAH_STAGE.TAHALLUL),
    currentStepIndex: 0,
    completedStages: [UMRAH_STAGE.IHRAM, UMRAH_STAGE.TAWAF, UMRAH_STAGE.SAI],
  });

  it("shows the Kaaba and starts from the page, with no bar at its foot", async () => {
    useUmrahGuideStore.setState({ selectedGender: UMRAH_AUDIENCE.MAN });
    await large(null);

    expect(drawing().getByTestId("umrah-drawing-kaaba", hidden)).toBeTruthy();
    expect(drawing().queryByTestId("umrah-drawing-badge-1", hidden)).toBeNull();
    expect(screen.getByText(t("umrah.home.newNote"))).toBeTruthy();
    expect(screen.getByText(t("umrah.stages.sai.subtitle"))).toBeTruthy();
    expect(screen.queryByTestId(STICKY_ACTION_PART.ROOT)).toBeNull();

    await userEvent.press(screen.getByRole("button", { name: t("umrah.startUmrah") }));
    expect(screen.getByTestId("pathname")).toHaveTextContent("/umrah/step");
  });

  it("shows the round on the ring and only the rite in the title", async () => {
    await large(inTawaf(3));

    const label = t("a11y.umrah.count.tawafRing", { ordinal: t("a11y.umrah.ordinal.4") });
    expect(drawing().getByLabelText(label)).toBeTruthy();
    expect(screen.getByRole("header", { name: t("umrah.stages.tawaf.title") })).toBeTruthy();
    expect(screen.getByText(/^Last step at 8:50/)).toBeTruthy();
    const rite = t("umrah.stages.tawaf.title");
    await userEvent.press(
      screen.getByRole("button", { name: t("umrah.home.continueRite", { rite }) })
    );
    expect(screen.getByTestId("stage-index")).toHaveTextContent(String(stageAt(UMRAH_STAGE.TAWAF)));
  });

  it("shows the lap over the way between the hills in Sa'i", async () => {
    await large(onSaiLap(3, 10 * MINUTE));

    expect(
      drawing().getByText(t("umrah.count.lapOf", { number: 3, total: UMRAH_LAPS }), hidden)
    ).toBeTruthy();
    expect(drawing().getByTestId("umrah-masa-to-marwa", hidden)).toBeTruthy();
    expect(screen.queryByText(t("umrah.home.toMarwa"))).toBeNull();
  });

  it("says the lap and the way in Sa'i, each once", async () => {
    await large(onSaiLap(3, 10 * MINUTE));

    const ordinal = t("a11y.umrah.ordinal.3");
    const lap = drawing().getByLabelText(t("a11y.umrah.count.saiLap", { ordinal }));
    expect(within(lap).queryByLabelText(t("umrah.safaToMarwa"))).toBeNull();
    expect(drawing().getByRole("image", { name: t("umrah.safaToMarwa") })).toBeTruthy();
  });

  it("counts no lap before the counting step", async () => {
    await large({ ...inTawaf(0), currentStepIndex: 0 });
    expect(drawing().getByTestId("umrah-drawing-kaaba", hidden)).toBeTruthy();
    expect(drawing().queryByTestId("umrah-ring-drawing", hidden)).toBeNull();

    await act(async () =>
      useUmrahGuideStore.setState({
        activeProgress: { ...onSaiLap(1, 10 * MINUTE), currentStepIndex: 0 },
      })
    );
    expect(drawing().getByTestId("umrah-drawing-masa", hidden)).toBeTruthy();
    expect(drawing().queryByTestId("umrah-drawing-badge-1", hidden)).toBeNull();
    expect(
      drawing().queryByText(t("umrah.count.lapOf", { number: 1, total: UMRAH_LAPS }), hidden)
    ).toBeNull();
  });

  it.each([0, 4])(
    "shows no lap under way once a rite is finished with %i of its laps counted",
    async (counted) => {
      await large({ ...finished(UMRAH_STAGE.TAWAF), laps: inTawaf(counted).laps });
      expect(drawing().getByTestId("umrah-drawing-kaaba", hidden)).toBeTruthy();
      expect(drawing().queryByTestId("umrah-ring-drawing", hidden)).toBeNull();

      const sai = onSaiLap(counted + 1, 10 * MINUTE);
      await act(async () =>
        useUmrahGuideStore.setState({
          activeProgress: {
            ...sai,
            completedStages: [...sai.completedStages, UMRAH_STAGE.SAI],
            openVisit: null,
          },
        })
      );
      const lap = t("umrah.count.lapOf", { number: counted + 1, total: UMRAH_LAPS });
      expect(drawing().getByTestId("umrah-drawing-masa", hidden)).toBeTruthy();
      expect(drawing().queryByText(lap, hidden)).toBeNull();
    }
  );

  it("covers the sky only as wide as what it draws", async () => {
    await large(inTawaf(3));
    const ring = umrahLarge({
      window: WINDOWS.ipad13,
      frame: WINDOWS.ipad13.width,
      textScale: 1,
      folded: false,
    })?.ring;
    const width = () =>
      StyleSheet.flatten(drawing().getByTestId(UMRAH_LARGE_PART.COVER).props.style).width;
    expect(width()).toBe(ring);

    await act(async () => useUmrahGuideStore.setState({ activeProgress: inTahallul() }));
    expect(width()).toBe(
      StyleSheet.flatten(drawing().getByTestId("umrah-drawing-heads", hidden).props.style).maxWidth
    );
  });

  it.each([
    [WINDOWS.ipad13, false],
    [{ width: 951, height: 669 }, true],
  ])("sets the words beside the drawing on a wide window only: %j", async (window, beside) => {
    await large(inTawaf(3), window);

    const row = screen
      .getByTestId(UMRAH_LARGE_PART.ROOT)
      .queryAll(
        (node) =>
          StyleSheet.flatten(node.props.style)?.flexDirection === "row" &&
          within(node).queryByTestId(UMRAH_LARGE_PART.DRAWING) !== null &&
          within(node).queryByTestId(UMRAH_LARGE_PART.WORDS) !== null
      );
    expect(row.length > 0).toBe(beside);
  });

  it.each([
    [UMRAH_AUDIENCE.MAN, "umrah-drawing-heads"],
    [UMRAH_AUDIENCE.WOMAN, "umrah-drawing-fingertip"],
    [UMRAH_AUDIENCE.BOTH, "umrah-drawing-heads"],
  ])("draws the hair for the guide's reader in Tahallul: %s", async (selectedGender, id) => {
    useUmrahGuideStore.setState({ selectedGender });
    await large(inTahallul());

    expect(drawing().getByTestId(id, hidden)).toBeTruthy();
  });

  it.each([UMRAH_AUDIENCE.MAN, UMRAH_AUDIENCE.WOMAN])(
    "draws the hair as wide as the way between the hills: %s",
    async (selectedGender) => {
      const widthOf = (id: string) =>
        StyleSheet.flatten(drawing().getByTestId(id, hidden).props.style).maxWidth;
      useUmrahGuideStore.setState({ selectedGender });
      await large(onSaiLap(3, 10 * MINUTE));
      const hills = widthOf("umrah-drawing-masa");

      await act(async () => useUmrahGuideStore.setState({ activeProgress: inTahallul() }));
      const hair = selectedGender === UMRAH_AUDIENCE.MAN ? "heads" : "fingertip";
      expect(widthOf(`umrah-drawing-${hair}`)).toBe(hills);
    }
  );

  it("keeps the whole ring between Tawaf and Sa'i, and starts Sa'i", async () => {
    await large(finished(UMRAH_STAGE.TAWAF));

    expect(drawing().getByLabelText(t("umrah.count.allRounds"))).toBeTruthy();
    const sai = t("umrah.stages.sai.title");
    await userEvent.press(
      screen.getByRole("button", { name: t("umrah.riteDone.start", { rite: sai }) })
    );
    expect(screen.getByTestId("stage-index")).toHaveTextContent(String(SAI));
  });

  it("offers the choices of a long absence once, in the page", async () => {
    await large(onSaiLap(4, 4 * DAY));

    expect(screen.getByText(t("umrah.home.unfinishedTitle"))).toBeTruthy();
    expect(screen.getAllByTestId(UMRAH_RESUME_PART.CONTINUE)).toHaveLength(1);
    expect(screen.getByTestId(UMRAH_RESUME_PART.FINISH)).toBeTruthy();
    expect(screen.getByTestId(UMRAH_RESUME_PART.START_NEW)).toBeTruthy();
    const rite = t("umrah.stages.sai.title");
    expect(
      screen.queryByRole("button", { name: t("umrah.home.continueRite", { rite }) })
    ).toBeNull();
  });

  it.each([WINDOWS.ipad13, { width: 951, height: 669 }])(
    "says each rite's state on its card at $width x $height",
    async (window) => {
      await large(onSaiLap(3, 10 * MINUTE), window);

      const page = within(screen.getByTestId(UMRAH_LARGE_PART.ROOT));
      const label = (index: number) => page.getByTestId(umrahRiteRowId(index));
      const spoken = (index: number, state: string) =>
        t("a11y.join", { first: t(UMRAH_STAGES[index].titleKey), second: state });
      expect(label(1)).toHaveProp("accessibilityLabel", spoken(1, t("umrah.home.riteDone")));
      expect(label(SAI)).toHaveProp("accessibilityLabel", spoken(SAI, t("a11y.umrah.riteNow")));
      expect(label(3)).toHaveProp("accessibilityLabel", spoken(3, t("umrah.home.riteNotStarted")));
    }
  );
});

describe("on a closed Duo", () => {
  afterEach(() => setWindow(PHONE));

  const ground = () =>
    StyleSheet.flatten(screen.getByTestId(STICKY_ACTION_PART.ROOT).props.style).backgroundColor;
  const rowStyle = () =>
    StyleSheet.flatten(
      within(screen.getByTestId(umrahRiteRowId(0))).getByTestId(umrahRiteWordsId(0)).props.style
    );

  it("says each rite's state on the rite's own line, with the bar straight on the sky", async () => {
    await setWindow(WINDOWS.duoOuter);
    useUmrahGuideStore.setState({ activeProgress: onSaiLap(3, 10 * MINUTE) });
    await renderHome();

    expect(rowStyle().flexDirection).toBe("row");
    // Large text takes the state to a second line.
    expect(rowStyle().flexWrap).toBe("wrap");
    expect(ground()).toBeUndefined();
  });

  it("keeps what each rite holds under its name before starting", async () => {
    await setWindow(WINDOWS.duoOuter);
    useUmrahGuideStore.setState({ activeProgress: null });
    await renderHome();

    expect(rowStyle().flexDirection).toBe("column");
  });

  it("leaves a phone's rows and bar as they are", async () => {
    await setWindow(PHONE);
    useUmrahGuideStore.setState({ activeProgress: onSaiLap(3, 10 * MINUTE) });
    await renderHome();

    expect(rowStyle().flexDirection).toBe("column");
    expect(ground()).toBeTruthy();
  });
});
