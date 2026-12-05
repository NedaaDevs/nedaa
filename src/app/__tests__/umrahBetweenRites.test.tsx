// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import StepScreen from "@/app/umrah/step";
import { AccessibilityInfo, AppState, type AppStateStatus, Text } from "react-native";
import { usePathname } from "expo-router";
import { act, fireEvent, userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  IHRAM_INTENTION_STEP,
  LONG_ABSENCE_DAYS,
  UMRAH_LAPS,
  UMRAH_STAGES,
  UMRAH_TIME_ZONE,
  UMRAH_TOO_LONG_HOURS,
} from "@/constants/UmrahGuide";
import { STEPPER_PART } from "@/components/ui/stepper";
import {
  FINISHED_EARLIER_PART,
  READER_STEP_MINUTES,
} from "@/components/umrah/UmrahFinishedEarlierSheet";
import { A11Y_ACTION } from "@/constants/Accessibility";
import { AppLocale } from "@/enums/app";
import { UMRAH_AUDIENCE, UMRAH_COUNTED_RITE, UMRAH_STAGE, type StageId } from "@/enums/umrah";
import { useScreenReader } from "@/hooks/useScreenReader";
import { SimulatedClockContext } from "@/hooks/useTodayClock";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { ThemeProvider } from "@/test-helpers/theme";
import { stageAt, stepAt } from "@/test-helpers/umrahStages";
import type { ActiveProgress } from "@/types/umrah";
import { formatPrayerTime } from "@/utils/date";
import { noLaps } from "@/utils/umrahLaps";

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
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: jest.fn(() => false) }));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

type Listener = (state: AppStateStatus) => void;

/** Tuesday 24 November 2026, 10:05 PM in Makkah. */
const NOW = new Date("2026-11-24T22:05:00+03:00");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

const t = i18n.t.bind(i18n);
const store = () => useUmrahGuideStore.getState();
const progress = () => {
  const active = store().activeProgress;
  if (!active) throw new Error("no Umrah under way");
  return active;
};
const rite = (stage: StageId) => t(UMRAH_STAGES[stageAt(stage)].titleKey);
const time = (iso: string) =>
  formatPrayerTime(new Date(iso), UMRAH_TIME_ZONE, { locale: AppLocale.EN, use24HourTime: true });
const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
const button = (name: string) => screen.getByRole("button", { name });
const said = () => jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);

/** Tawaf's checklist ticked, Tawaf entered 55 minutes ago. */
const tawafReady = (): ActiveProgress => ({
  currentStageIndex: stageAt(UMRAH_STAGE.TAWAF),
  currentStepIndex: stepAt(UMRAH_STAGE.TAWAF, "tawaf-checklist"),
  completedStages: [UMRAH_STAGE.IHRAM],
  checklistState: { "umrah.checklist.tawaf.prayer": true, "umrah.checklist.tawaf.zamzam": true },
  visits: [],
  openVisit: { rite: UMRAH_STAGE.TAWAF, enteredAt: ago(55 * MINUTE) },
  legacyStartedAt: null,
  updatedAt: ago(MINUTE),
  laps: { ...noLaps(), [UMRAH_COUNTED_RITE.TAWAF]: Array(UMRAH_LAPS).fill(ago(10 * MINUTE)) },
});

/** Sa'i entered past its limit; its sixth lap counted `lapAgo` before now. */
const saiLeftRunning = (lapAgo: number): ActiveProgress => {
  const entered = ago(UMRAH_TOO_LONG_HOURS[UMRAH_STAGE.SAI] * HOUR + 30 * MINUTE);
  return {
    ...tawafReady(),
    currentStageIndex: stageAt(UMRAH_STAGE.SAI),
    currentStepIndex: stepAt(UMRAH_STAGE.SAI, "sai-laps"),
    completedStages: [UMRAH_STAGE.IHRAM, UMRAH_STAGE.TAWAF],
    visits: [{ rite: UMRAH_STAGE.TAWAF, enteredAt: ago(4 * HOUR), leftAt: ago(3 * HOUR) }],
    openVisit: { rite: UMRAH_STAGE.SAI, enteredAt: entered },
    laps: {
      ...noLaps(),
      [UMRAH_COUNTED_RITE.TAWAF]: Array(UMRAH_LAPS).fill(ago(3 * HOUR)),
      [UMRAH_COUNTED_RITE.SAI]: Array(UMRAH_LAPS - 1).fill(ago(lapAgo)),
    },
  };
};

/** Tawaf entered past its limit on its rounds; four rounds counted. */
const tawafLeftRunning = (): ActiveProgress => ({
  ...tawafReady(),
  currentStepIndex: stepAt(UMRAH_STAGE.TAWAF, "tawaf-rounds"),
  checklistState: {},
  openVisit: {
    rite: UMRAH_STAGE.TAWAF,
    enteredAt: ago(UMRAH_TOO_LONG_HOURS[UMRAH_STAGE.TAWAF] * HOUR + 30 * MINUTE),
  },
  laps: { ...noLaps(), [UMRAH_COUNTED_RITE.TAWAF]: Array(4).fill(ago(2 * HOUR)) },
});

/** Ihram finished and Tawaf not yet begun. */
const ihramDone = (): ActiveProgress => ({
  ...tawafReady(),
  currentStageIndex: stageAt(UMRAH_STAGE.IHRAM),
  currentStepIndex: UMRAH_STAGES[stageAt(UMRAH_STAGE.IHRAM)].steps.length - 1,
  completedStages: [UMRAH_STAGE.IHRAM],
  openVisit: null,
  laps: noLaps(),
});

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

let listeners: Listener[];
const emit = (state: AppStateStatus) => [...listeners].forEach((l) => l(state));

// Without the clock override, the screen reads the time on each return.
const renderStep = (stage: StageId, simulated = true) =>
  renderRouter(
    {
      [BACK_DESTINATION.UMRAH.route]: () => <Pathname />,
      "umrah/complete": () => <Pathname />,
      "umrah/step": () => <StepScreen />,
    },
    {
      initialUrl: `/umrah/step?stageIndex=${stageAt(stage)}`,
      wrapper: ({ children }) => (
        <ThemeProvider>
          {simulated ? (
            <SimulatedClockContext value={NOW}>{children}</SimulatedClockContext>
          ) : (
            children
          )}
        </ThemeProvider>
      ),
    }
  );

const open = (start: ActiveProgress, stage: StageId, simulated = true) => {
  useUmrahGuideStore.setState({ activeProgress: start });
  return renderStep(stage, simulated);
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
  listeners = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    const l = handler as Listener;
    listeners.push(l);
    return { remove: () => listeners.splice(listeners.indexOf(l), 1) } as ReturnType<
      typeof AppState.addEventListener
    >;
  });
  jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
  jest.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions").mockImplementation(() => {});
  // Both are jest.fn in the global setup, so their calls outlive each test.
  jest.mocked(AccessibilityInfo.announceForAccessibility).mockClear();
  said().mockClear();
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ useWesternNumerals: true, use24HourTime: true });
  useUmrahGuideStore.setState({ selectedGender: UMRAH_AUDIENCE.MAN, selectedMiqat: null });
});

afterEach(async () => {
  // A test that switches to Arabic may fail before it switches back.
  await act(() => i18n.changeLanguage(AppLocale.EN));
  jest.mocked(useScreenReader).mockReturnValue(false);
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("a rite complete", () => {
  const finishTawaf = async () => {
    await open(tawafReady(), UMRAH_STAGE.TAWAF);
    await user().press(button(t("umrah.step.continueTo", { name: rite(UMRAH_STAGE.SAI) })));
  };

  it("says how long the rite took and when, and what comes next", async () => {
    await finishTawaf();
    const tawaf = rite(UMRAH_STAGE.TAWAF);

    expect(
      screen.getByRole("header", { name: t("umrah.riteDone.title", { rite: tawaf }) })
    ).toBeTruthy();
    expect(
      screen.getByText(
        t("umrah.riteDone.took", { rite: tawaf, duration: t("common.minute", { count: 55 }) })
      )
    ).toBeTruthy();
    expect(
      screen.getByText(
        t("umrah.timeRange", { start: time(ago(55 * MINUTE)), end: time(NOW.toISOString()) })
      )
    ).toBeTruthy();
    expect(screen.getByText(t("umrah.stages.sai.subtitle"))).toBeTruthy();
  });

  it("keeps Tawaf as the rite under way until Sa'i is started", async () => {
    await finishTawaf();

    expect(progress().currentStageIndex).toBe(stageAt(UMRAH_STAGE.TAWAF));
    expect(progress().openVisit).toBeNull();
    expect(screen.getAllByText(rite(UMRAH_STAGE.TAWAF)).length).toBeGreaterThan(0);
  });

  it("says the rite is complete once", async () => {
    await finishTawaf();
    const tawaf = rite(UMRAH_STAGE.TAWAF);
    const done = t("umrah.riteDone.title", { rite: tawaf });
    const took = t("umrah.riteDone.took", {
      rite: tawaf,
      duration: t("common.minute", { count: 55 }),
    });
    const message = t("a11y.sentences", {
      first: t("a11y.sentences", { first: done, second: took }),
      second: t("umrah.nextStage", { name: rite(UMRAH_STAGE.SAI) }),
    });

    expect(said().mock.calls.filter(([m]) => m === message)).toHaveLength(1);
  });

  it("starts Sa'i from its first step and opens its visit", async () => {
    await finishTawaf();
    const sai = rite(UMRAH_STAGE.SAI);

    await user().press(button(t("umrah.riteDone.start", { rite: sai })));

    expect(progress().currentStageIndex).toBe(stageAt(UMRAH_STAGE.SAI));
    expect(progress().openVisit?.rite).toBe(UMRAH_STAGE.SAI);
    expect(screen.getByText(t("umrah.steps.sai.safaStart.title"))).toBeTruthy();
  });

  it("rests with no running clock: the time it began and Sa'i's first step", async () => {
    await finishTawaf();
    const sai = rite(UMRAH_STAGE.SAI);

    await user().press(button(t("umrah.riteDone.rest", { rite: sai })));

    expect(progress().resting).toBe(true);
    expect(screen.getByRole("header", { name: t("umrah.rest.title", { rite: sai }) })).toBeTruthy();
    expect(screen.getByText(t("umrah.rest.began", { time: time(NOW.toISOString()) }))).toBeTruthy();
    expect(screen.getByText(t("umrah.steps.sai.safaStart.title"))).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: t("umrah.riteDone.rest", { rite: sai }) })
    ).toBeNull();
    const resting = said().mock.calls.filter(([m]) =>
      m.startsWith(t("umrah.rest.title", { rite: sai }))
    );
    expect(resting).toHaveLength(1);
  });

  it("is not said again when the screen opens on it later", async () => {
    await open(
      {
        ...tawafReady(),
        openVisit: null,
        completedStages: [UMRAH_STAGE.IHRAM, UMRAH_STAGE.TAWAF],
        visits: [{ rite: UMRAH_STAGE.TAWAF, enteredAt: ago(HOUR), leftAt: ago(5 * MINUTE) }],
      },
      UMRAH_STAGE.TAWAF
    );

    expect(
      screen.getByRole("header", {
        name: t("umrah.riteDone.title", { rite: rite(UMRAH_STAGE.TAWAF) }),
      })
    ).toBeTruthy();
    expect(said()).not.toHaveBeenCalled();
  });

  it("shows no time and keeps no rest after Ihram", async () => {
    await open(ihramDone(), UMRAH_STAGE.IHRAM);
    const tawaf = rite(UMRAH_STAGE.TAWAF);

    expect(screen.getByRole("header", { name: t("umrah.riteDone.ihramTitle") })).toBeTruthy();
    const ihram = rite(UMRAH_STAGE.IHRAM);
    // Both forms of the line begin "Ihram took", so neither is drawn.
    const took = t("umrah.riteDone.took", { rite: ihram, duration: "" });
    const exact = took.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    expect(screen.queryByText(new RegExp(`^${exact}`))).toBeNull();
    expect(
      screen.queryByRole("button", { name: t("umrah.riteDone.rest", { rite: tawaf }) })
    ).toBeNull();
    expect(button(t("umrah.riteDone.start", { rite: tawaf }))).toBeTruthy();
  });
});

describe("Not finished yet", () => {
  const finishTawaf = async () => {
    await open(tawafReady(), UMRAH_STAGE.TAWAF);
    await user().press(button(t("umrah.step.continueTo", { name: rite(UMRAH_STAGE.SAI) })));
  };
  const reopen = () => screen.getByRole("button", { name: t("umrah.riteDone.notFinished") });
  const stepTitle = (stage: StageId, id: string) =>
    t(UMRAH_STAGES[stageAt(stage)].steps[stepAt(stage, id)].titleKey);

  it("takes the rite back to the step it ended on and times it again", async () => {
    await finishTawaf();
    const tawaf = rite(UMRAH_STAGE.TAWAF);
    const { visits, laps } = progress();

    expect(reopen().props.accessibilityHint).toBe(t("a11y.umrah.reopenRiteHint", { rite: tawaf }));
    await user().press(reopen());

    expect(progress().completedStages).not.toContain(UMRAH_STAGE.TAWAF);
    expect(progress().currentStepIndex).toBe(stepAt(UMRAH_STAGE.TAWAF, "tawaf-checklist"));
    expect(progress().visits).toEqual(visits);
    expect(progress().laps).toEqual(laps);
    // Entered again: the rite's time runs on.
    expect(progress().openVisit?.rite).toBe(UMRAH_STAGE.TAWAF);
    expect(
      screen.queryByRole("header", { name: t("umrah.riteDone.title", { rite: tawaf }) })
    ).toBeNull();
  });

  it("returns to the lap counter when the end was set there, laps short of seven", async () => {
    await open(saiLeftRunning(2 * HOUR), UMRAH_STAGE.SAI);
    await user().press(button(t("umrah.tooLong.setEnd")));
    await user().press(button(t("umrah.tooLong.save")));
    expect(progress().completedStages).toContain(UMRAH_STAGE.SAI);

    await user().press(reopen());

    expect(progress().currentStepIndex).toBe(stepAt(UMRAH_STAGE.SAI, "sai-laps"));
    expect(progress().laps[UMRAH_COUNTED_RITE.SAI]).toHaveLength(UMRAH_LAPS - 1);
    expect(progress().completedStages).not.toContain(UMRAH_STAGE.SAI);
  });

  it("says the rite and step it returns to, once", async () => {
    await finishTawaf();
    await user().press(reopen());

    const back = t("a11y.sentences", {
      first: rite(UMRAH_STAGE.TAWAF),
      second: stepTitle(UMRAH_STAGE.TAWAF, "tawaf-checklist"),
    });
    expect(said().mock.calls.filter(([m]) => m === back)).toHaveLength(1);
  });

  // Ended early on a count step, the line names the lap still to come.
  it.each([
    [UMRAH_STAGE.SAI, "sai-laps", saiLeftRunning(2 * HOUR), UMRAH_LAPS],
    [UMRAH_STAGE.TAWAF, "tawaf-rounds", tawafLeftRunning(), 5],
  ] as const)("on %s's count step, says the lap to come", async (stage, id, start, lap) => {
    await open(start, stage);
    await user().press(button(t("umrah.tooLong.setEnd")));
    await user().press(button(t("umrah.tooLong.save")));
    said().mockClear();

    await user().press(reopen());

    const step = UMRAH_STAGES[stageAt(stage)].steps[stepAt(stage, id)];
    const back = t("a11y.sentences", {
      first: rite(stage),
      second: t(step.titleKey, { number: String(lap) }),
    });
    const lines = said().mock.calls.map(([m]) => m);
    expect(lines.filter((m) => m === back)).toHaveLength(1);
    expect(lines.join(" ")).not.toContain("{{");
  });

  it("moves reader focus to the step it returns to", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => {});
    await finishTawaf();
    focus.mockClear();

    await user().press(reopen());

    const count = t("umrah.step.count", {
      current: stepAt(UMRAH_STAGE.TAWAF, "tawaf-checklist") + 1,
      total: UMRAH_STAGES[stageAt(UMRAH_STAGE.TAWAF)].steps.length,
    });
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus.mock.calls[0][1]).toBe("focus");
    // The step count, the first thing on the step it returns to.
    const target = focus.mock.calls[0][0] as unknown as { props: { children?: unknown } };
    expect(target.props.children).toBe(count);
    expect(screen.getByText(count)).toBeTruthy();
  });

  it("is not offered in a rest, which is about the rite ahead", async () => {
    await finishTawaf();
    await user().press(button(t("umrah.riteDone.rest", { rite: rite(UMRAH_STAGE.SAI) })));

    expect(screen.queryByRole("button", { name: t("umrah.riteDone.notFinished") })).toBeNull();
  });

  it("after Ihram, takes it back at the intention, where Ihram is entered", async () => {
    await open(ihramDone(), UMRAH_STAGE.IHRAM);

    await user().press(button(t("umrah.riteDone.notInIhram")));

    expect(progress().completedStages).toEqual([]);
    expect(progress().currentStepIndex).toBe(stepAt(UMRAH_STAGE.IHRAM, IHRAM_INTENTION_STEP));
    expect(
      screen.getByRole("header", { name: stepTitle(UMRAH_STAGE.IHRAM, IHRAM_INTENTION_STEP) })
    ).toBeTruthy();
  });

  // In Arabic the two titles differ, so the test sees which one was picked.
  it.each([
    [UMRAH_AUDIENCE.WOMAN, "umrah.riteDone.ihramTitleWoman", "umrah.riteDone.ihramTitle"],
    [UMRAH_AUDIENCE.MAN, "umrah.riteDone.ihramTitle", "umrah.riteDone.ihramTitleWoman"],
    [UMRAH_AUDIENCE.BOTH, "umrah.riteDone.ihramTitle", "umrah.riteDone.ihramTitleWoman"],
    [null, "umrah.riteDone.ihramTitle", "umrah.riteDone.ihramTitleWoman"],
  ])("after Ihram, says the person is in Ihram, for %s", async (audience, shown, other) => {
    useAppStore.setState({ locale: AppLocale.AR });
    await act(() => i18n.changeLanguage(AppLocale.AR));
    useUmrahGuideStore.setState({ selectedGender: audience });
    await open(ihramDone(), UMRAH_STAGE.IHRAM);

    expect(t(shown)).not.toBe(t(other));
    expect(screen.getByRole("header", { name: t(shown) })).toBeTruthy();
    expect(screen.queryByRole("header", { name: t(other) })).toBeNull();
  });
});

describe("Did you finish earlier?", () => {
  const sai = () => rite(UMRAH_STAGE.SAI);
  const asked = () => screen.queryByText(t("umrah.tooLong.title", { rite: sai() }));

  it("asks once a rite has run past its limit", async () => {
    await open(saiLeftRunning(2 * HOUR), UMRAH_STAGE.SAI);

    expect(asked()).toBeTruthy();
  });

  it("does not ask after days away, where the guide's home asks instead", async () => {
    const start = saiLeftRunning(2 * HOUR);
    const days = ago(LONG_ABSENCE_DAYS * DAY);
    await open({ ...start, updatedAt: days }, UMRAH_STAGE.SAI);

    expect(asked()).toBeNull();
  });

  it("does not ask before the limit", async () => {
    const start = saiLeftRunning(2 * HOUR);
    await open(
      { ...start, openVisit: { rite: UMRAH_STAGE.SAI, enteredAt: ago(HOUR) } },
      UMRAH_STAGE.SAI
    );

    expect(asked()).toBeNull();
  });

  it("is not asked again in this visit once the person is still doing it", async () => {
    await open(saiLeftRunning(2 * HOUR), UMRAH_STAGE.SAI);

    await user().press(button(t("umrah.tooLong.still", { rite: sai() })));
    await act(() => emit("background"));
    await act(() => emit("active"));

    expect(progress().openVisit?.asked).toBe(true);
    expect(asked()).toBeNull();
  });

  it("asks on a return to the app past the limit, and not after Still", async () => {
    const limit = UMRAH_TOO_LONG_HOURS[UMRAH_STAGE.SAI] * HOUR;
    const start = saiLeftRunning(5 * MINUTE);
    await open(
      { ...start, openVisit: { rite: UMRAH_STAGE.SAI, enteredAt: ago(limit - 10 * MINUTE) } },
      UMRAH_STAGE.SAI,
      false
    );
    expect(asked()).toBeNull();

    const later = async (minutes: number) => {
      jest.setSystemTime(NOW.getTime() + minutes * MINUTE);
      await act(() => emit("background"));
      await act(() => emit("active"));
    };
    await later(20);
    expect(asked()).toBeTruthy();

    await user().press(button(t("umrah.tooLong.still", { rite: sai() })));
    await later(40);
    expect(asked()).toBeNull();
  });

  it("ends the rite at the last lap counted, a minute later on the stepper", async () => {
    const lapAt = ago(2 * HOUR);
    const start = saiLeftRunning(2 * HOUR);
    await open(start, UMRAH_STAGE.SAI);

    await user().press(button(t("umrah.tooLong.setEnd")));
    // The suggestion and the field both open on the last lap's time.
    expect(screen.getAllByText(time(lapAt))).toHaveLength(2);
    await user().press(screen.getByTestId(STEPPER_PART.INCREMENT, { includeHiddenElements: true }));
    await user().press(button(t("umrah.tooLong.save")));

    const end = new Date(new Date(lapAt).getTime() + MINUTE).toISOString();
    expect(progress().visits.at(-1)).toEqual({
      rite: UMRAH_STAGE.SAI,
      enteredAt: start.openVisit?.enteredAt,
      leftAt: end,
    });
    expect(progress().completedStages).toContain(UMRAH_STAGE.SAI);
    expect(
      screen.getByRole("header", { name: t("umrah.riteDone.title", { rite: sai() }) })
    ).toBeTruthy();
  });

  it("holds the end at the last lap counted", async () => {
    const lapAt = ago(2 * HOUR);
    await open(saiLeftRunning(2 * HOUR), UMRAH_STAGE.SAI);

    await user().press(button(t("umrah.tooLong.setEnd")));
    await user().press(screen.getByTestId(STEPPER_PART.DECREMENT, { includeHiddenElements: true }));
    await user().press(button(t("umrah.tooLong.save")));

    expect(progress().visits.at(-1)?.leftAt).toBe(lapAt);
  });

  it("moves the end five minutes a screen-reader swipe, one a button press", async () => {
    const lapAt = new Date(ago(2 * HOUR)).getTime();
    await open(saiLeftRunning(2 * HOUR), UMRAH_STAGE.SAI);
    await user().press(button(t("umrah.tooLong.setEnd")));
    const field = () => screen.getByRole("adjustable");

    await act(() =>
      fireEvent(field(), "accessibilityAction", {
        nativeEvent: { actionName: A11Y_ACTION.INCREMENT },
      })
    );
    expect(field().props.accessibilityValue.now).toBe(READER_STEP_MINUTES);
    await user().press(screen.getByTestId(STEPPER_PART.DECREMENT, { includeHiddenElements: true }));
    expect(field().props.accessibilityValue.now).toBe(READER_STEP_MINUTES - 1);
    await user().press(button(t("umrah.tooLong.save")));

    const end = new Date(lapAt + (READER_STEP_MINUTES - 1) * MINUTE).toISOString();
    expect(progress().visits.at(-1)?.leftAt).toBe(end);
  });

  it("holds a screen-reader swipe to the latest end, now", async () => {
    await open(saiLeftRunning(3 * MINUTE), UMRAH_STAGE.SAI);
    await user().press(button(t("umrah.tooLong.setEnd")));

    await act(() =>
      fireEvent(screen.getByRole("adjustable"), "accessibilityAction", {
        nativeEvent: { actionName: A11Y_ACTION.INCREMENT },
      })
    );
    // The field itself stops at now, three minutes past the last lap.
    expect(screen.getByRole("adjustable").props.accessibilityValue.now).toBe(3);
    await user().press(button(t("umrah.tooLong.save")));

    expect(progress().visits.at(-1)?.leftAt).toBe(NOW.toISOString());
  });

  it("holds a screen-reader swipe back to the earliest end, the last lap", async () => {
    await open(saiLeftRunning(2 * HOUR), UMRAH_STAGE.SAI);
    await user().press(button(t("umrah.tooLong.setEnd")));

    await act(() =>
      fireEvent(screen.getByRole("adjustable"), "accessibilityAction", {
        nativeEvent: { actionName: A11Y_ACTION.DECREMENT },
      })
    );

    expect(screen.getByRole("adjustable").props.accessibilityValue.now).toBe(0);
  });

  it("says the time question once as it replaces the first", async () => {
    await open(saiLeftRunning(2 * HOUR), UMRAH_STAGE.SAI);

    await user().press(button(t("umrah.tooLong.setEnd")));

    const pick = t("umrah.tooLong.pickTitle", { rite: sai() });
    expect(said().mock.calls.filter(([m]) => m === pick)).toHaveLength(1);
  });

  it("goes to the summary when Tahallul's end is set", async () => {
    const start = saiLeftRunning(2 * HOUR);
    const entered = ago(UMRAH_TOO_LONG_HOURS[UMRAH_STAGE.TAHALLUL] * HOUR + MINUTE);
    await open(
      {
        ...start,
        currentStageIndex: stageAt(UMRAH_STAGE.TAHALLUL),
        currentStepIndex: 0,
        completedStages: [UMRAH_STAGE.IHRAM, UMRAH_STAGE.TAWAF, UMRAH_STAGE.SAI],
        openVisit: { rite: UMRAH_STAGE.TAHALLUL, enteredAt: entered },
      },
      UMRAH_STAGE.TAHALLUL
    );

    await user().press(button(t("umrah.tooLong.setEnd")));
    expect(screen.queryByTestId(FINISHED_EARLIER_PART.LAST_LAP)).toBeNull();
    await user().press(button(t("umrah.tooLong.save")));

    expect(screen.getByTestId("pathname")).toHaveTextContent("/umrah/complete");
  });
});
