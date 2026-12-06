// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import StepScreen from "@/app/umrah/step";
import { AccessibilityInfo, Platform, StyleSheet, Text } from "react-native";
import { withTiming } from "react-native-reanimated";
import { usePathname } from "expo-router";
import { act, fireEvent, userEvent, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { getTokenValue } from "tamagui";
import Storage from "expo-sqlite/kv-store";

import { A11Y_FLAG_EVENT } from "@/constants/Accessibility";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { UMRAH_LAPS, UMRAH_STAGES } from "@/constants/UmrahGuide";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { AppLocale, PlatformType, TextSize, type TextSizeValue } from "@/enums/app";
import { COUNT_HOLD } from "@/components/umrah/UmrahCountButton";
import { COUNT_SLOT_HEIGHT, UNDO_MS } from "@/components/umrah/UmrahCounter";
import { ARC_FADE_MS } from "@/components/umrah/UmrahRoundRing";
import {
  UMRAH_AUDIENCE,
  UMRAH_COUNTED_RITE,
  UMRAH_STAGE,
  type CountedRite,
  type Gender,
} from "@/enums/umrah";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScreenReader } from "@/hooks/useScreenReader";
import { SimulatedClockContext } from "@/hooks/useTodayClock";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { UMRAH_GUIDE_STORAGE, useUmrahGuideStore } from "@/stores/umrahGuide";
import { clearHaptics, HAPTIC } from "@/test-helpers/hapticMock";
import { layOut } from "@/test-helpers/layout";
import { ThemeProvider } from "@/test-helpers/theme";
import type { ActiveProgress } from "@/types/umrah";
import { stageAt, stepAt } from "@/test-helpers/umrahStages";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: jest.fn(() => false) }));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: jest.fn(() => false) }));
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

/** Tuesday 24 November 2026, 9:00 PM in Makkah. */
const NOW = new Date("2026-11-24T21:00:00+03:00");
const PLATFORM = Platform.OS;
const HOLD_MS = COUNT_HOLD.MS;

const t = i18n.t.bind(i18n);
const store = () => useUmrahGuideStore.getState();
const progress = () => {
  const active = store().activeProgress;
  if (!active) throw new Error("no Umrah under way");
  return active;
};

const times = (n: number) => Array.from({ length: n }, () => NOW.toISOString());

/** On a rite's counting step with `counted` laps, its visit open since now. */
const counting = (stage: CountedRite, counted: number): ActiveProgress => {
  const tawafDone = stage === UMRAH_STAGE.SAI;
  return {
    currentStageIndex: stageAt(stage),
    currentStepIndex: stepAt(stage, tawafDone ? "sai-laps" : "tawaf-rounds"),
    completedStages: UMRAH_STAGES.slice(0, stageAt(stage)).map((s) => s.id),
    checklistState: {},
    visits: [],
    openVisit: { rite: stage, enteredAt: NOW.toISOString() },
    legacyStartedAt: null,
    updatedAt: NOW.toISOString(),
    laps: {
      [UMRAH_COUNTED_RITE.TAWAF]: times(tawafDone ? UMRAH_LAPS : counted),
      [UMRAH_COUNTED_RITE.SAI]: times(tawafDone ? counted : 0),
    },
  };
};

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

const open = async (
  stage: CountedRite,
  counted: number,
  audience: Gender | null = UMRAH_AUDIENCE.MAN
) => {
  useUmrahGuideStore.setState({
    activeProgress: counting(stage, counted),
    selectedGender: audience,
  });
  return renderStep(stage);
};

/** The rite's step screen, over whatever the store holds. */
const renderStep = (stage: CountedRite) =>
  renderRouter(
    {
      [BACK_DESTINATION.UMRAH.route]: () => <Pathname />,
      "umrah/step": () => <StepScreen />,
    },
    {
      initialUrl: `/umrah/step?stageIndex=${stageAt(stage)}`,
      wrapper: ({ children }) => (
        <ThemeProvider>
          <SimulatedClockContext value={NOW}>{children}</SimulatedClockContext>
        </ThemeProvider>
      ),
    }
  );

const holdButton = (name: string) => screen.getByRole("button", { name });
const hold = (name: string, ms: number) =>
  userEvent.setup({ advanceTimers: jest.advanceTimersByTime }).longPress(holdButton(name), {
    duration: ms,
  });
const roundDone = (n: number) => t("umrah.count.roundDone", { number: n });
const undoButton = () => screen.queryByRole("button", { name: t("umrah.count.undo") });
const takeBack = (key = "umrah.count.takeBackRound") =>
  screen.queryByRole("button", { name: t(key) });
// iOS queues each line, so the focus move that follows cannot cut it.
const expectSaid = (message: string) =>
  expect(AccessibilityInfo.announceForAccessibilityWithOptions).toHaveBeenLastCalledWith(message, {
    queue: true,
  });
const said = () => jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
const slot = () => screen.getByTestId("umrah-count-slot");
type Node = ReturnType<typeof screen.getByTestId>;
/** True when `first` comes before `second` in the screen's tree. */
const comesBefore = (first: Node, second: Node) =>
  screen.container.queryAll((node) => node === first || node === second)[0] === first;
const liveRegions = () =>
  screen.container.queryAll((node) => node.props.accessibilityLiveRegion !== undefined);
const previousButton = () => screen.queryByRole("button", { name: t("umrah.step.previous") });
const press = (el: Parameters<ReturnType<typeof userEvent.setup>["press"]>[0]) =>
  userEvent.setup({ advanceTimers: jest.advanceTimersByTime }).press(el);

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
  clearHaptics();
  jest.mocked(useScreenReader).mockReturnValue(false);
  jest.mocked(useReducedMotion).mockReturnValue(false);
  jest.mocked(withTiming).mockClear();
  jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
  jest.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions").mockImplementation(() => {});
  // Both are jest.fn in the global setup, so their calls outlive each test.
  jest.mocked(AccessibilityInfo.announceForAccessibility).mockClear();
  said().mockClear();
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ useWesternNumerals: true, textSize: TextSize.DEFAULT });
});

afterEach(async () => {
  // A test that switches to Arabic may fail before it switches back.
  await act(() => i18n.changeLanguage(AppLocale.EN));
  Platform.OS = PLATFORM;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("counting a round of Tawaf", () => {
  it("counts the round after a full hold, with one light tap", async () => {
    await open(UMRAH_STAGE.TAWAF, 2);

    await hold(roundDone(3), HOLD_MS + 50);

    expect(progress().laps.tawaf).toHaveLength(3);
    expect(HAPTIC[HAPTIC_FEEDBACK.LIGHT]).toHaveBeenCalledTimes(1);
    expect(holdButton(roundDone(4))).toBeTruthy();
  });

  it("counts nothing when let go early", async () => {
    await open(UMRAH_STAGE.TAWAF, 2);

    await hold(roundDone(3), HOLD_MS - 200);
    await act(() => jest.advanceTimersByTime(HOLD_MS * 2));

    expect(progress().laps.tawaf).toHaveLength(2);
    expect(HAPTIC[HAPTIC_FEEDBACK.LIGHT]).not.toHaveBeenCalled();
  });

  it("taps once as the finger goes down", async () => {
    await open(UMRAH_STAGE.TAWAF, 2);

    await act(() => fireEvent(holdButton(roundDone(3)), "pressIn"));

    expect(HAPTIC[HAPTIC_FEEDBACK.SELECTION]).toHaveBeenCalledTimes(1);
    expect(HAPTIC[HAPTIC_FEEDBACK.LIGHT]).not.toHaveBeenCalled();
  });

  it("gives only the start tap to a hold let go early", async () => {
    await open(UMRAH_STAGE.TAWAF, 2);

    await hold(roundDone(3), HOLD_MS - 200);
    await act(() => jest.advanceTimersByTime(HOLD_MS * 2));

    expect(HAPTIC[HAPTIC_FEEDBACK.SELECTION]).toHaveBeenCalledTimes(1);
    expect(HAPTIC[HAPTIC_FEEDBACK.LIGHT]).not.toHaveBeenCalled();
  });

  it("counts at once on a screen reader's double-tap", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    await open(UMRAH_STAGE.TAWAF, 0);

    await act(() => fireEvent(holdButton(roundDone(1)), "accessibilityTap"));

    expect(progress().laps.tawaf).toHaveLength(1);
    // A double-tap is no press, so it gives no start tap.
    expect(HAPTIC[HAPTIC_FEEDBACK.SELECTION]).not.toHaveBeenCalled();
  });

  it("counts on TalkBack's activate action", async () => {
    await open(UMRAH_STAGE.TAWAF, 0);

    await act(() =>
      fireEvent(holdButton(roundDone(1)), "accessibilityAction", {
        nativeEvent: { actionName: "activate" },
      })
    );

    expect(progress().laps.tawaf).toHaveLength(1);
  });

  // A hold that ends as a double-tap lands is one count, not two.
  it("counts once when two triggers land before the screen catches up", async () => {
    await open(UMRAH_STAGE.TAWAF, 2);
    const button = holdButton(roundDone(3));

    await act(() => {
      fireEvent(button, "accessibilityTap");
      fireEvent(button, "accessibilityTap");
    });

    expect(progress().laps.tawaf).toHaveLength(3);
  });

  it("tells a screen reader what the button does", async () => {
    await open(UMRAH_STAGE.TAWAF, 0);

    expect(holdButton(roundDone(1)).props.accessibilityHint).toBe(t("a11y.umrah.count.hint"));
  });

  it("says the count once, with the rounds left, queued behind any focus move", async () => {
    await open(UMRAH_STAGE.TAWAF, 2);

    await hold(roundDone(3), HOLD_MS + 50);

    expectSaid(
      t("a11y.umrah.count.announce", {
        counted: t("a11y.umrah.count.roundCounted", { ordinal: t("a11y.umrah.ordinal.3") }),
        left: t("umrah.count.roundsLeft", { count: 4 }),
      })
    );
    expect(said()).toHaveBeenCalledTimes(1);
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });

  it("says the count through one live region on Android, and announces nothing", async () => {
    Platform.OS = PlatformType.ANDROID;
    await open(UMRAH_STAGE.TAWAF, 2);
    for (const region of liveRegions()) await layOut(region);

    await hold(roundDone(3), HOLD_MS + 50);

    const line = t("a11y.umrah.count.announce", {
      counted: t("a11y.umrah.count.roundCounted", { ordinal: t("a11y.umrah.ordinal.3") }),
      left: t("umrah.count.roundsLeft", { count: 4 }),
    });
    const saying = liveRegions().filter((node) => node.props.accessibilityLabel === line);
    expect(saying).toHaveLength(1);
    expect(said()).not.toHaveBeenCalled();
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });

  it("names the rounds left under the button", async () => {
    await open(UMRAH_STAGE.TAWAF, 3);

    expect(screen.getByText(t("umrah.count.roundsLeft", { count: 4 }))).toBeTruthy();
  });

  it("drops a hold under way when the screen is left", async () => {
    const view = await open(UMRAH_STAGE.TAWAF, 2);
    await act(() => fireEvent(holdButton(roundDone(3)), "pressIn"));

    await view.unmount();
    await act(() => jest.advanceTimersByTime(HOLD_MS * 2));

    expect(progress().laps.tawaf).toHaveLength(2);
  });

  it("closes the rite's visit on leaving mid-count, and keeps the count", async () => {
    const view = await open(UMRAH_STAGE.TAWAF, 2);
    await hold(roundDone(3), HOLD_MS + 50);

    jest.setSystemTime(new Date(NOW.getTime() + 60_000));
    await view.unmount();

    expect(progress().openVisit).toBeNull();
    expect(progress().visits).toEqual([
      {
        rite: UMRAH_STAGE.TAWAF,
        enteredAt: expect.any(String),
        leftAt: new Date(NOW.getTime() + 60_000).toISOString(),
      },
    ]);
    expect(progress().laps.tawaf).toHaveLength(3);
  });
});

describe("Undo", () => {
  it("takes back the last round", async () => {
    await open(UMRAH_STAGE.TAWAF, 2);
    await hold(roundDone(3), HOLD_MS + 50);
    expect(screen.getByText(t("umrah.count.roundCounted", { number: 3 }))).toBeTruthy();

    await userEvent.setup({ advanceTimers: jest.advanceTimersByTime }).press(undoButton()!);

    expect(progress().laps.tawaf).toHaveLength(2);
    expect(undoButton()).toBeNull();
    expect(holdButton(roundDone(3))).toBeTruthy();
  });

  it("stays for 10 seconds", async () => {
    await open(UMRAH_STAGE.TAWAF, 2);
    await hold(roundDone(3), HOLD_MS + 50);

    await act(() => jest.advanceTimersByTime(UNDO_MS - 1_000));
    expect(undoButton()).not.toBeNull();
    await act(() => jest.advanceTimersByTime(1_000));
    expect(undoButton()).toBeNull();
  });

  it("gives a screen reader the lasting take-back, with no timed Undo", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    await open(UMRAH_STAGE.TAWAF, 2);
    await act(() => fireEvent(holdButton(roundDone(3)), "accessibilityTap"));

    expect(undoButton()).toBeNull();
    await act(() => jest.advanceTimersByTime(UNDO_MS * 6));
    expect(takeBack()).not.toBeNull();
  });

  it("swaps Undo for the lasting take-back when a screen reader turns on", async () => {
    // Each subscriber hears the change, as on the OS; the screen and counter both do.
    const listeners: { event: string; listener: (on: boolean) => void }[] = [];
    jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(false);
    jest.spyOn(AccessibilityInfo, "addEventListener").mockImplementation((event, listener) => {
      const entry = { event, listener: listener as (on: boolean) => void };
      listeners.push(entry);
      return {
        remove: () => {
          const at = listeners.indexOf(entry);
          if (at >= 0) listeners.splice(at, 1);
        },
      } as ReturnType<typeof AccessibilityInfo.addEventListener>;
    });
    // The real hook, so the OS's change event is what turns the reader on.
    jest
      .mocked(useScreenReader)
      .mockImplementation(
        jest.requireActual<typeof import("@/hooks/useScreenReader")>("@/hooks/useScreenReader")
          .useScreenReader
      );
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => {});
    await open(UMRAH_STAGE.TAWAF, 2);
    await hold(roundDone(3), HOLD_MS + 50);
    expect(undoButton()).not.toBeNull();
    focus.mockClear();

    await act(() =>
      listeners
        .filter((entry) => entry.event === A11Y_FLAG_EVENT.SCREEN_READER)
        .forEach((entry) => entry.listener(true))
    );

    expect(undoButton()).toBeNull();
    expect(
      within(slot()).getByRole("button", { name: t("umrah.count.takeBackRound") })
    ).toBeTruthy();
    await act(() => jest.advanceTimersByTime(UNDO_MS));
    expect(undoButton()).toBeNull();
    expect(takeBack()).not.toBeNull();
    expect(focus).not.toHaveBeenCalled();
  });

  it("says the round was taken back, and puts focus on the hold button", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => {});
    await open(UMRAH_STAGE.TAWAF, 2);
    await act(() => fireEvent(holdButton(roundDone(3)), "accessibilityTap"));
    focus.mockClear();

    said().mockClear();
    await press(takeBack()!);

    expectSaid(t("a11y.umrah.count.roundUndone", { ordinal: t("a11y.umrah.ordinal.3") }));
    expect(said()).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith(expect.anything(), "focus");
  });

  it("says a Sa'i lap was taken back in its own word", async () => {
    await open(UMRAH_STAGE.SAI, 0);
    await act(() => fireEvent(holdButton(t("umrah.count.reachedMarwa")), "accessibilityTap"));

    await userEvent.setup({ advanceTimers: jest.advanceTimersByTime }).press(undoButton()!);

    expectSaid(t("a11y.umrah.count.lapUndone", { ordinal: t("a11y.umrah.ordinal.1") }));
  });

  it("leaves reader focus where the reader is while time passes", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => {});
    await open(UMRAH_STAGE.TAWAF, 2);
    await act(() => fireEvent(holdButton(roundDone(3)), "accessibilityTap"));
    focus.mockClear();

    await act(() => jest.advanceTimersByTime(UNDO_MS * 6));

    expect(focus).not.toHaveBeenCalled();
  });

  it("moves no focus when no screen reader is on", async () => {
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => {});
    await open(UMRAH_STAGE.TAWAF, 2);
    focus.mockClear();
    await hold(roundDone(3), HOLD_MS + 50);

    await act(() => jest.advanceTimersByTime(UNDO_MS));

    expect(focus).not.toHaveBeenCalled();
  });

  // The router and the UI kit keep timers of their own; this checks Undo's.
  it("stops Undo's timer once the screen is gone", async () => {
    const view = await open(UMRAH_STAGE.TAWAF, 2);
    const set = jest.spyOn(global, "setTimeout");
    const clear = jest.spyOn(global, "clearTimeout");
    await hold(roundDone(3), HOLD_MS + 50);
    const at = set.mock.calls.findIndex(([, ms]) => ms === UNDO_MS);
    expect(at).toBeGreaterThanOrEqual(0);

    await view.unmount();

    expect(clear).toHaveBeenCalledWith(set.mock.results[at].value);
  });
});

describe("a stored Umrah whose counts cannot be read", () => {
  it("leads back to the guide without a crash, and keeps what waits to be saved", async () => {
    const pending = [{ id: "waiting" }];
    jest.mocked(Storage.getItem).mockResolvedValueOnce(
      JSON.stringify({
        version: UMRAH_GUIDE_STORAGE.VERSION,
        state: {
          activeProgress: { ...counting(UMRAH_STAGE.TAWAF, 2), laps: null },
          pendingRecords: pending,
        },
      })
    );
    await act(() => useUmrahGuideStore.persist.rehydrate());

    await renderStep(UMRAH_STAGE.TAWAF);

    expect(screen.getByText(t("umrah.title"))).toBeTruthy();
    expect(screen.queryByRole("button", { name: roundDone(3) })).toBeNull();
    expect(store().activeProgress).toBeNull();
    expect(store().pendingRecords).toEqual(pending);
  });
});

describe("the slot under the hold button", () => {
  const expectSlotHolds = (name: string) => {
    expect(slot()).toHaveStyle({ height: getTokenValue(COUNT_SLOT_HEIGHT, "size") });
    expect(within(slot()).getByRole("button", { name })).toBeTruthy();
  };

  it("keeps one height and one place, whatever it holds", async () => {
    await open(UMRAH_STAGE.TAWAF, 0);
    expectSlotHolds(t("umrah.step.previous"));
    expect(comesBefore(holdButton(roundDone(1)), slot())).toBe(true);

    await hold(roundDone(1), HOLD_MS + 50);
    expectSlotHolds(t("umrah.count.undo"));
    expect(comesBefore(holdButton(roundDone(2)), slot())).toBe(true);

    await act(() => jest.advanceTimersByTime(UNDO_MS));
    expectSlotHolds(t("umrah.count.takeBackRound"));
    expect(comesBefore(holdButton(roundDone(2)), slot())).toBe(true);
  });

  it("holds the take-back under Next at seven", async () => {
    await open(UMRAH_STAGE.TAWAF, UMRAH_LAPS);

    expectSlotHolds(t("umrah.count.takeBackRound"));
    const next = screen.getByRole("button", { name: t("umrah.count.tawafNext") });
    expect(comesBefore(next, slot())).toBe(true);
  });
});

describe("taking back a count, any time", () => {
  it("offers to take back the last round once Undo has gone", async () => {
    await open(UMRAH_STAGE.TAWAF, 2);
    await hold(roundDone(3), HOLD_MS + 50);
    expect(takeBack()).toBeNull();

    await act(() => jest.advanceTimersByTime(UNDO_MS));
    await press(takeBack()!);

    expect(progress().laps.tawaf).toHaveLength(2);
    expect(holdButton(roundDone(3))).toBeTruthy();
    expectSaid(t("a11y.umrah.count.roundUndone", { ordinal: t("a11y.umrah.ordinal.3") }));
    expect(takeBack()).not.toBeNull();
  });

  it("is there on coming back to a count already begun, with no Previous", async () => {
    await open(UMRAH_STAGE.TAWAF, 1);

    expect(takeBack()).not.toBeNull();
    expect(previousButton()).toBeNull();
  });

  it("goes to the step before with nothing counted, and offers no take-back", async () => {
    await open(UMRAH_STAGE.TAWAF, 0);
    expect(takeBack()).toBeNull();

    await press(previousButton()!);

    expect(store().getCurrentStep()?.id).toBe("tawaf-start");
  });

  it("takes the seventh round back to counting it", async () => {
    await open(UMRAH_STAGE.TAWAF, UMRAH_LAPS);

    await press(takeBack()!);

    expect(progress().laps.tawaf).toHaveLength(UMRAH_LAPS - 1);
    expect(holdButton(roundDone(7))).toBeTruthy();
    expect(screen.queryByRole("button", { name: t("umrah.count.tawafNext") })).toBeNull();
  });

  it("puts focus on the hold button after a take-back, with a screen reader on", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => {});
    await open(UMRAH_STAGE.TAWAF, UMRAH_LAPS);
    focus.mockClear();

    await press(takeBack()!);

    expectSaid(t("a11y.umrah.count.roundUndone", { ordinal: t("a11y.umrah.ordinal.7") }));
    expect(said()).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith(expect.anything(), "focus");
  });

  it("is there after stepping back from the step after the seventh", async () => {
    await open(UMRAH_STAGE.TAWAF, UMRAH_LAPS);
    await press(screen.getByRole("button", { name: t("umrah.count.tawafNext") }));
    expect(store().getCurrentStep()?.id).toBe("tawaf-checklist");

    await press(previousButton()!);

    expect(store().getCurrentStep()?.id).toBe("tawaf-rounds");
    expect(takeBack()).not.toBeNull();
  });

  it("keeps the rite's visits and their times", async () => {
    await open(UMRAH_STAGE.TAWAF, 3);
    const visit = {
      rite: UMRAH_STAGE.TAWAF,
      enteredAt: NOW.toISOString(),
      leftAt: NOW.toISOString(),
    };
    useUmrahGuideStore.setState({ activeProgress: { ...progress(), visits: [visit] } });
    const before = { visits: progress().visits, openVisit: progress().openVisit };

    await press(takeBack()!);

    expect(progress().laps.tawaf).toHaveLength(2);
    expect({ visits: progress().visits, openVisit: progress().openVisit }).toEqual(before);
  });

  it("names a Sa'i lap in its own word", async () => {
    await open(UMRAH_STAGE.SAI, 2);

    await press(takeBack("umrah.count.takeBackLap")!);

    expect(progress().laps.sai).toHaveLength(1);
  });
});

describe("the round ring", () => {
  const arc = (i: number) =>
    screen.getByTestId(`umrah-ring-arc-${i}`, { includeHiddenElements: true }).props;

  it("names the round under way, and fills as rounds are counted", async () => {
    await open(UMRAH_STAGE.TAWAF, 2);

    expect(
      screen.getByRole("image", {
        name: t("a11y.umrah.count.tawafRing", { ordinal: t("a11y.umrah.ordinal.3") }),
      })
    ).toBeTruthy();
    // Done, done, under way, still to walk.
    expect(arc(0).stroke).toEqual(arc(1).stroke);
    expect(arc(2).stroke).not.toEqual(arc(1).stroke);
    expect(arc(3).stroke).not.toEqual(arc(2).stroke);
    expect(arc(3).stroke).toEqual(arc(6).stroke);
  });

  // Counter-clockwise from the Black Stone line at the top: round 1 heads left.
  it("runs round 1 to the left of the start line", async () => {
    await open(UMRAH_STAGE.TAWAF, 0);
    const [, x0, , , , , , , x1] = String(arc(0).d)
      .split(/[\s,A-Z]+/)
      .map(Number);

    expect(x1).toBeLessThan(x0);
  });

  // The way round the Kaaba does not change with the reader's language.
  it("keeps the ring unmirrored right to left", async () => {
    useAppStore.setState({ locale: AppLocale.AR });
    await act(() => i18n.changeLanguage(AppLocale.AR));
    await open(UMRAH_STAGE.TAWAF, 2);

    const drawing = screen.getByTestId("umrah-ring-drawing", { includeHiddenElements: true });
    expect(drawing).toHaveStyle({ direction: "ltr" });
    expect(drawing.props.style).not.toEqual(
      expect.objectContaining({ transform: expect.anything() })
    );
  });

  it("fades the counted arc in", async () => {
    await open(UMRAH_STAGE.TAWAF, 2);
    await hold(roundDone(3), HOLD_MS + 50);

    expect(withTiming).toHaveBeenCalledWith(1, expect.objectContaining({ duration: ARC_FADE_MS }));
  });

  it("shows the counted arc at once under Reduce Motion", async () => {
    jest.mocked(useReducedMotion).mockReturnValue(true);
    await open(UMRAH_STAGE.TAWAF, 2);
    await hold(roundDone(3), HOLD_MS + 50);

    expect(withTiming).not.toHaveBeenCalledWith(
      1,
      expect.objectContaining({ duration: ARC_FADE_MS })
    );
  });

  // Its centre text grows with the text size, so the ring grows with it.
  it("grows the ring with the text size", async () => {
    const ringWidth = async (size: TextSizeValue) => {
      usePreferencesStore.setState({ textSize: size });
      await open(UMRAH_STAGE.TAWAF, 2);
      const ring = screen.getByRole("image", {
        name: t("a11y.umrah.count.tawafRing", { ordinal: t("a11y.umrah.ordinal.3") }),
      });
      const { width, height } = StyleSheet.flatten(ring.props.style);
      await screen.unmount();
      expect(height).toBe(width);
      return Number(width);
    };

    const standard = await ringWidth(TextSize.DEFAULT);
    const largest = await ringWidth(TextSize.MAX);

    expect(largest).toBeGreaterThan(standard);
    expect(largest).toBeCloseTo(standard * TEXT_SIZE_MULTIPLIERS[TextSize.MAX]);
  });

  it("numbers the round in the reader's digits", async () => {
    useAppStore.setState({ locale: AppLocale.AR });
    usePreferencesStore.setState({ useWesternNumerals: false });
    await open(UMRAH_STAGE.TAWAF, 3);

    expect(screen.getByText("٤", { includeHiddenElements: true })).toBeTruthy();
    expect(holdButton(t("umrah.count.roundDone", { number: "٤" }))).toBeTruthy();
  });
});

// The counter draws a step's note as a callout only, gated by lap.
it("counts on steps whose notes need no more than a callout", () => {
  const counters = UMRAH_STAGES.flatMap((stage) => stage.steps).filter((step) => step.counts);

  expect(counters).toHaveLength(2);
  for (const step of counters) {
    expect(step.audienceDescription).toBeUndefined();
    expect(step.audienceNote?.afterDua).toBeUndefined();
    expect(step.audienceNote?.menDrawing).toBeUndefined();
  }
});

describe("Raml", () => {
  const raml = () => screen.queryByText(t("umrah.steps.tawaf.lap.raml"));

  it.each<[string, Gender | null, number, boolean]>([
    ["a man on round 1", UMRAH_AUDIENCE.MAN, 0, true],
    ["a man on round 3", UMRAH_AUDIENCE.MAN, 2, true],
    ["a man on round 4", UMRAH_AUDIENCE.MAN, 3, false],
    ["a woman on round 1", UMRAH_AUDIENCE.WOMAN, 0, false],
    ["both on round 2", UMRAH_AUDIENCE.BOTH, 1, true],
    ["a reader never asked, on round 1", null, 0, true],
  ])("shows for %s", async (_, audience, counted, shown) => {
    await open(UMRAH_STAGE.TAWAF, counted, audience);
    expect(raml() !== null).toBe(shown);
  });

  it("goes once the third round is counted", async () => {
    await open(UMRAH_STAGE.TAWAF, 2);
    expect(raml()).not.toBeNull();

    await hold(roundDone(3), HOLD_MS + 50);

    expect(raml()).toBeNull();
  });
});

describe("all seven rounds counted", () => {
  it("says so and moves on to the two rak'ahs", async () => {
    await open(UMRAH_STAGE.TAWAF, UMRAH_LAPS);

    expect(screen.getByText(t("umrah.count.allRounds"))).toBeTruthy();
    expect(screen.queryByRole("button", { name: /done$/ })).toBeNull();
    await userEvent
      .setup({ advanceTimers: jest.advanceTimersByTime })
      .press(screen.getByRole("button", { name: t("umrah.count.tawafNext") }));

    expect(store().getCurrentStep()?.id).toBe("tawaf-checklist");
  });

  it("says all seven are counted and puts focus on Next", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => {});
    await open(UMRAH_STAGE.TAWAF, 6);
    focus.mockClear();

    await act(() => fireEvent(holdButton(roundDone(7)), "accessibilityTap"));

    expectSaid(
      t("a11y.umrah.count.announce", {
        counted: t("a11y.umrah.count.roundCounted", { ordinal: t("a11y.umrah.ordinal.7") }),
        left: t("umrah.count.allRounds"),
      })
    );
    expect(said()).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith(expect.anything(), "focus");
  });

  it("keeps Undo for the seventh round", async () => {
    await open(UMRAH_STAGE.TAWAF, 6);
    await hold(roundDone(7), HOLD_MS + 50);

    expect(undoButton()).not.toBeNull();
    expect(screen.getByRole("button", { name: t("umrah.count.tawafNext") })).toBeTruthy();
  });
});

describe("a lap of Sa'i", () => {
  it.each([
    [0, "umrah.home.toMarwa", "umrah.count.reachedMarwa", "umrah.safaToMarwa"],
    [1, "umrah.home.toSafa", "umrah.count.reachedSafa", "umrah.marwaToSafa"],
    [6, "umrah.home.toMarwa", "umrah.count.reachedMarwa", "umrah.safaToMarwa"],
  ])("after %i laps heads the right way", async (counted, heading, button, track) => {
    await open(UMRAH_STAGE.SAI, counted);

    expect(screen.getByRole("header", { name: t(heading) })).toBeTruthy();
    expect(holdButton(t(button))).toBeTruthy();
    expect(screen.getByRole("image", { name: t(track) })).toBeTruthy();
  });

  it("names the lap, and counts it on a hold", async () => {
    await open(UMRAH_STAGE.SAI, 3);

    expect(
      screen.getByRole("image", {
        name: t("a11y.umrah.count.saiLap", { ordinal: t("a11y.umrah.ordinal.4") }),
      })
    ).toBeTruthy();
    await hold(t("umrah.count.reachedSafa"), HOLD_MS + 50);

    expect(progress().laps.sai).toHaveLength(4);
    expect(screen.getByText(t("umrah.count.lapCounted", { number: 4 }))).toBeTruthy();
    expect(screen.getByRole("header", { name: t("umrah.home.toMarwa") })).toBeTruthy();
  });

  it("gives a man the fast walk between the green markers, and not a woman", async () => {
    await open(UMRAH_STAGE.SAI, 0, UMRAH_AUDIENCE.WOMAN);
    expect(screen.queryByText(t("umrah.steps.sai.lap.pace"))).toBeNull();
    await screen.unmount();

    await open(UMRAH_STAGE.SAI, 0, UMRAH_AUDIENCE.MAN);
    expect(screen.getByText(t("umrah.steps.sai.lap.pace"))).toBeTruthy();
  });

  it("moves on to the dua at Marwa after the seventh lap", async () => {
    await open(UMRAH_STAGE.SAI, UMRAH_LAPS);

    expect(screen.getByText(t("umrah.count.allLaps"))).toBeTruthy();
    await userEvent
      .setup({ advanceTimers: jest.advanceTimersByTime })
      .press(screen.getByRole("button", { name: t("umrah.count.saiNext") }));

    expect(store().getCurrentStep()?.id).toBe("sai-complete");
  });
});
