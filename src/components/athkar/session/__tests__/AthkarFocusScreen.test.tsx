import { AccessibilityInfo } from "react-native";
import { act, fireEvent, render, screen, userEvent, within } from "@testing-library/react-native";
import { createGestureController } from "react-native-gesture-handler/jest-utils";

const mockBack = jest.fn();
const mockPlayer = {
  startAndJumpTo: jest.fn(async (_id: string) => {}),
  play: jest.fn(async () => {}),
  pause: jest.fn(async () => {}),
  stop: jest.fn(async () => {}),
  jumpTo: jest.fn(async (_id: string) => {}),
};

let mockFocused = true;
// The next-period line comes from the prayer times; its own test covers that.
const mockNextLine = "Next period line";
jest.mock("@/hooks/useAthkarNextLine", () => ({ useAthkarNextLine: () => mockNextLine }));
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack }),
  useIsFocused: () => mockFocused,
}));
jest.mock("@/services/athkar-player", () => ({
  // Read at use: the factory runs before `mockPlayer` holds its value.
  get athkarPlayer() {
    return mockPlayer;
  },
}));
jest.mock("@/services/widgetSnapshot", () => ({ syncWidgetSnapshot: jest.fn(async () => {}) }));
// The real database is SQLite, which jest lacks.
jest.mock("@/services/athkar-db", () => ({
  AthkarDB: {
    updateAthkarCount: jest.fn(async () => true),
    checkAndMarkSessionComplete: jest.fn(async () => {}),
    areBothSessionsCompleted: jest.fn(async () => false),
    updateStreakForDay: jest.fn(async () => {}),
    getStreakData: jest.fn(async () => null),
  },
}));
jest.mock("@/stores/location", () => ({
  __esModule: true,
  default: { getState: () => ({ locationDetails: { timezone: "Asia/Riyadh" } }) },
}));
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
    // The debug switch is saved at once.
    getItemSync: jest.fn(() => null),
    setItemSync: jest.fn(),
  },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));
jest.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: jest.fn(() => Promise.resolve()),
  deactivateKeepAwake: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("expo-blur", () => jest.requireActual("@/test-helpers/blurMock"));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
const mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("@/test-helpers/safeAreaMock"),
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("react-native-reserved-regions", () =>
  jest.requireActual("@/test-helpers/reservedRegionsMock")
);
jest.mock("@/components/athkar/looks/registry", () =>
  jest.requireActual("@/test-helpers/athkarLooks").registryWithTestLook()
);
jest.mock("@/components/athkar/AudioOnboarding", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    __esModule: true,
    default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <Text>audio-onboarding</Text> : null),
  };
});

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { HORIZON_FOCUS_PART } from "@/components/athkar/looks/horizon/HorizonFocus";
import { SUBHA_FOCUS_PART } from "@/components/athkar/looks/subha/SubhaFocus";
import { FOCUS_HINT_PART } from "@/components/athkar/session/FocusHint";
import { FOCUS_STAGE_PART } from "@/components/athkar/session/FocusStage";
import {
  ATHKAR_FOCUS_SCREEN_PART,
  AthkarFocusScreen,
} from "@/components/athkar/session/AthkarFocusScreen";
import { SESSION_DONE_ID, SESSION_DONE_PART } from "@/components/athkar/session/SessionDone";
import { SESSION_LIST_PART } from "@/components/athkar/session/SessionList";
import { OFF_FOLD_ID } from "@/components/ui/off-fold";
import { SKY_PART, SkyBackground } from "@/components/ui/sky-background";
import { ATHKAR_LOOK, type AthkarLookId } from "@/constants/AthkarLook";
import { A11Y_ACTION } from "@/constants/Accessibility";
import { ATHKAR_TYPE } from "@/constants/Athkar";
import { FOCUS_ACTION, FOCUS_AWAKE_TAG, FOCUS_IDLE_MS } from "@/constants/AthkarFocus";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { AppDirection, AppLocale } from "@/enums/app";
import { FOCUS_GESTURE_ID } from "@/hooks/useFocusGesture";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { AthkarDB } from "@/services/athkar-db";
import { useAthkarStore } from "@/stores/athkar";
import { useDebugModeStore } from "@/stores/debugMode";
import { useRatingMomentStore } from "@/stores/ratingMoment";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { RATING_MOMENT } from "@/constants/FeedbackPrompts";
import { useAthkarAudioStore } from "@/stores/athkar-audio";
import { TEST_LOOK_ID, TEST_LOOK_PART } from "@/test-helpers/athkarLooks";
import { reportRegions, resetRegions } from "@/test-helpers/reservedRegionsMock";
import { spaceWidth } from "@/components/ui/screen-content";
import { styleOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import { controlProblems } from "@/test-helpers/controls";
import { DUO_FOLD, FoldingTheme, TURNED_DUO } from "@/test-helpers/wideWindows";
import { PHONE, WINDOW_ROWS, cappedSpan, setWindow, type WindowSize } from "@/test-helpers/window";
import { athkarLarge } from "@/utils/athkarLarge";
import { YOGA_ERRATA, layOutHost, layOutHostRows } from "@/test-helpers/yogaPlacement";
import type { Athkar } from "@/types/athkar";
import { PLAYER_STATE } from "@/types/athkar-audio";
import { getTodayInt } from "@/utils/athkar";
import { timestampToDateInt } from "@/utils/date";
import { WINDOW_CONTROL_PROBE_ID } from "@/test-helpers/windowControlProbe";
/* eslint-enable import/first */

jest.mock("@/components/ui/top-chrome/window-control-probe", () =>
  jest.requireActual("@/test-helpers/windowControlProbe")
);

// A whole screen laid out on every window can pass the default timeout.
jest.setTimeout(20_000);

const ONBOARDING = "audio-onboarding";
const CELEBRATION = /%|\p{Extended_Pictographic}/u;
const STILL = { translationX: 0, translationY: 0, velocityX: 0, velocityY: 0, y: 0 };
const hidden = { includeHiddenElements: true };
const t = i18n.t.bind(i18n);

/** A text key no locale holds, so it draws as written. */
const textOf = (order: number) => `dhikr ${order}`;

const dhikr = (order: number): Athkar => ({
  id: `${order}-${ATHKAR_TYPE.MORNING}`,
  title: `title ${order}`,
  text: textOf(order),
  count: 3,
  type: ATHKAR_TYPE.MORNING,
  order,
});

const list = [dhikr(1), dhikr(2), dhikr(3)];
const mockInitialize = jest.fn(async () => {});
const allDone = Object.fromEntries(list.map((a) => [a.id, a.count]));

type Seed = { loaded?: boolean; counts?: Record<string, number> };

const seed = ({ loaded = true, counts = {} }: Seed = {}) =>
  useAthkarStore.setState({
    morningAthkarList: list,
    eveningAthkarList: [],
    currentType: ATHKAR_TYPE.MORNING,
    currentAthkarIndex: 0,
    lastMorningIndex: 0,
    lastEveningIndex: 0,
    advancePending: false,
    focusHintSeen: false,
    progressDay: loaded ? getTodayInt("Asia/Riyadh") : null,
    playerState: PLAYER_STATE.IDLE,
    currentAthkarId: null,
    initializeTodayData: mockInitialize,
    currentProgress: list.map((a) => ({
      athkarId: a.id,
      currentCount: counts[a.id] ?? 0,
      totalCount: a.count,
      completed: (counts[a.id] ?? 0) >= a.count,
    })),
  });

/** The screen on the sky its route draws. */
const renderFocus = (isRTL = false) =>
  renderWithTheme(
    <SkyBackground>
      <AthkarFocusScreen />
    </SkyBackground>,
    { isRTL }
  );

const announce = jest.mocked(AccessibilityInfo.announceForAccessibility);
const doneLine = () => t("athkar.session.done", { type: t("athkar.morning") });
const close = () => screen.getByRole("button", { name: t("a11y.athkar.focus.close") });
const audio = (label: string) => screen.getByRole("button", { name: t(label) });
const surface = () => screen.queryByTestId(FOCUS_STAGE_PART.SURFACE);
const perform = (actionName: string) =>
  act(() => {
    fireEvent(screen.getByTestId(FOCUS_STAGE_PART.SURFACE), "accessibilityAction", {
      nativeEvent: { actionName },
    });
  });

beforeAll(() => useAppStore.setState({ locale: AppLocale.EN }));

beforeEach(() => {
  jest.clearAllMocks();
  mockInitialize.mockImplementation(async () => {});
  useAthkarAudioStore.setState({ onboardingCompleted: true });
  seed();
});

describe("AthkarFocusScreen", () => {
  it.each([ATHKAR_LOOK.CLASSIC, ATHKAR_LOOK.HORIZON, TEST_LOOK_ID])(
    "leaves the sky no sun or moon in the %s look",
    async (look) => {
      useAthkarStore.setState((state) => ({ settings: { ...state.settings, look } }));
      try {
        await renderFocus();
        const drawn = { includeHiddenElements: true };
        expect(screen.getAllByTestId(SKY_PART.CANVAS, drawn)).toHaveLength(1);
        expect(screen.queryAllByTestId(SKY_PART.BODIES, drawn)).toHaveLength(0);
      } finally {
        useAthkarStore.setState((state) => ({ settings: { ...state.settings, look: null } }));
      }
    }
  );

  describe("the stored look", () => {
    const store = (look: typeof TEST_LOOK_ID | null) =>
      useAthkarStore.setState((state) => ({ settings: { ...state.settings, look } }));
    afterEach(() => store(null));

    it("draws the look a person chose", async () => {
      store(TEST_LOOK_ID);
      await renderFocus();

      expect(screen.getByTestId(TEST_LOOK_PART.FOCUS)).toBeOnTheScreen();
    });

    it("sits on that look's ground while the session is ready", async () => {
      store(TEST_LOOK_ID);
      await renderFocus();
      expect(
        within(screen.getByTestId(TEST_LOOK_PART.GROUND)).getByTestId(TEST_LOOK_PART.FOCUS)
      ).toBeOnTheScreen();
    });

    it("keeps the ground while the day loads", async () => {
      mockInitialize.mockImplementation(() => new Promise(() => {}));
      seed({ loaded: false });
      store(TEST_LOOK_ID);
      await renderFocus();
      expect(
        within(screen.getByTestId(TEST_LOOK_PART.GROUND)).getByTestId(
          ATHKAR_FOCUS_SCREEN_PART.LOADING
        )
      ).toBeOnTheScreen();
    });

    it("keeps the ground under a finished session", async () => {
      seed({ counts: allDone });
      store(TEST_LOOK_ID);
      await renderFocus();
      expect(
        within(screen.getByTestId(TEST_LOOK_PART.GROUND)).getByTestId(SESSION_DONE_ID)
      ).toBeOnTheScreen();
    });
  });

  it("shows the current dhikr with one close control and one audio control", async () => {
    await renderFocus();

    expect(screen.getByText(textOf(1))).toBeOnTheScreen();
    // Reading order: the two controls, then the surface.
    expect(screen.getAllByRole("button")).toEqual([
      audio("a11y.athkar.startAudioSession"),
      close(),
      surface(),
    ]);
  });

  it("opens on the place the reader left, a finished dhikr included", async () => {
    seed({ counts: { [list[0].id]: list[0].count } });
    await renderFocus();
    expect(screen.getByText(textOf(1))).toBeOnTheScreen();
    expect(useAthkarStore.getState().currentAthkarIndex).toBe(0);
  });

  it("keeps a finished session, and its way out, off a fold", async () => {
    seed({ counts: allDone });
    await setWindow(TURNED_DUO);
    await render(
      <SkyBackground>
        <AthkarFocusScreen />
      </SkyBackground>,
      { wrapper: FoldingTheme }
    );
    await reportRegions([DUO_FOLD]);
    const half = screen.getByTestId(OFF_FOLD_ID);

    expect(styleOf(half)).toMatchObject({ marginStart: 495.5, width: 455.5 });
    expect(within(half).getByTestId(SESSION_DONE_ID)).toBeOnTheScreen();
    expect(within(half).getByRole("button", { name: t("a11y.athkar.focus.close") })).toBe(close());
    expect(controlProblems()).toEqual([]);
    await act(async () => resetRegions());
    await setWindow(PHONE);
  });

  it("goes back from the close control", async () => {
    await renderFocus();
    await userEvent.press(close());
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("loads the day, and holds a quiet state with a way out meanwhile", async () => {
    mockInitialize.mockImplementation(() => new Promise(() => {}));
    seed({ loaded: false });
    await renderFocus();

    expect(mockInitialize).toHaveBeenCalledTimes(1);
    const loading = screen.getByTestId(ATHKAR_FOCUS_SCREEN_PART.LOADING);
    expect(loading).toHaveAccessibleName(t("athkar.loading.initializing"));
    expect(loading).not.toBeBusy();
    expect(surface()).toBeNull();
    expect(close()).toBeOnTheScreen();
  });

  it("offers a retry when the day does not load", async () => {
    seed({ loaded: false });
    await renderFocus();

    await userEvent.press(await screen.findByRole("button", { name: t("common.retry") }));
    expect(mockInitialize).toHaveBeenCalledTimes(2);
    expect(close()).toBeOnTheScreen();
  });

  it("counts a repeat on the surface's activation", async () => {
    await renderFocus();
    await perform(A11Y_ACTION.ACTIVATE);
    expect(useAthkarStore.getState().currentProgress[0].currentCount).toBe(1);
  });

  it("marks the hint seen at the first move to another dhikr, not a touch", async () => {
    await renderFocus();
    await act(() => createGestureController(FOCUS_GESTURE_ID).begin(STILL));
    expect(useAthkarStore.getState().focusHintSeen).toBe(false);
    await perform(FOCUS_ACTION.NEXT);
    expect(useAthkarStore.getState().focusHintSeen).toBe(true);
  });

  it("marks the hint seen when the session finishes here without a move", async () => {
    await renderFocus();
    await act(async () => {
      seed({ counts: allDone });
    });
    expect(useAthkarStore.getState().focusHintSeen).toBe(true);
  });

  it("keeps the hint for a session opened finished, where it never showed", async () => {
    seed({ counts: allDone });
    await renderFocus();
    expect(useAthkarStore.getState().focusHintSeen).toBe(false);
  });

  describe("the screen's sleep", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
      jest.clearAllTimers();
      jest.useRealTimers();
    });
    const idle = (ms: number) => act(() => jest.advanceTimersByTime(ms));

    it("stays awake while the session is ready, until it sits idle", async () => {
      await renderFocus();
      expect(activateKeepAwakeAsync).toHaveBeenCalledWith(FOCUS_AWAKE_TAG);
      await idle(FOCUS_IDLE_MS);
      expect(deactivateKeepAwake).toHaveBeenCalledWith(FOCUS_AWAKE_TAG);
    });

    it("counts a touch anywhere on the screen as use", async () => {
      await renderFocus();
      await idle(FOCUS_IDLE_MS - 1000);
      // A raw touch reaches the frame natively, past every responder inside it.
      await act(() => fireEvent(screen.getByTestId(ATHKAR_FOCUS_SCREEN_PART.FRAME), "touchStart"));
      await idle(FOCUS_IDLE_MS - 1000);
      expect(deactivateKeepAwake).not.toHaveBeenCalled();
    });

    it("keeps its buttons off a top edge with no inset, and under one with", async () => {
      const frame = () => styleOf(screen.getByTestId(ATHKAR_FOCUS_SCREEN_PART.FRAME));
      const view = await renderFocus();
      expect(frame()?.paddingTop).toBe(spaceWidth("$3.5"));
      await view.unmount();

      mockInsets.top = 59;
      mockInsets.right = 84;
      try {
        await renderFocus();
        expect(frame()?.paddingTop).toBe(59);
        // The sky holds its content off the sides.
        expect(frame()?.paddingRight).toBeUndefined();
      } finally {
        mockInsets.top = 0;
        mockInsets.right = 0;
      }
    });

    it("lets the screen sleep while another screen covers Focus", async () => {
      mockFocused = false;
      try {
        await renderFocus();
        expect(activateKeepAwakeAsync).not.toHaveBeenCalled();
      } finally {
        mockFocused = true;
      }
    });

    it("stays awake while recitation plays", async () => {
      useAthkarStore.setState({ playerState: PLAYER_STATE.PLAYING });
      await renderFocus();
      await idle(FOCUS_IDLE_MS * 2);
      expect(deactivateKeepAwake).not.toHaveBeenCalled();
    });
  });

  describe("a step", () => {
    it("moves the session's place by hand", async () => {
      await renderFocus();
      await perform(FOCUS_ACTION.NEXT);
      expect(useAthkarStore.getState().currentAthkarIndex).toBe(1);
      expect(mockPlayer.jumpTo).not.toHaveBeenCalled();
    });

    it("moves the player one dhikr while audio plays", async () => {
      useAthkarStore.setState({ playerState: PLAYER_STATE.PLAYING, currentAthkarIndex: 1 });
      await renderFocus();

      await perform(FOCUS_ACTION.NEXT);
      await perform(FOCUS_ACTION.PREVIOUS);
      expect(mockPlayer.jumpTo.mock.calls).toEqual([[list[2].id], [list[0].id]]);
      expect(useAthkarStore.getState().currentAthkarIndex).toBe(1);
    });

    it("moves by hand while audio is between two dhikr or still loading", async () => {
      useAthkarStore.setState({ playerState: PLAYER_STATE.LOADING });
      await renderFocus();
      await perform(FOCUS_ACTION.NEXT);
      expect(useAthkarStore.getState().currentAthkarIndex).toBe(1);
      expect(mockPlayer.jumpTo).not.toHaveBeenCalled();
    });

    it("moves by hand on paused audio, which stays paused", async () => {
      useAthkarStore.setState({ playerState: PLAYER_STATE.PAUSED });
      await renderFocus();
      await perform(FOCUS_ACTION.NEXT);
      expect(useAthkarStore.getState().currentAthkarIndex).toBe(1);
      expect(mockPlayer.jumpTo).not.toHaveBeenCalled();
    });
  });

  describe("audio", () => {
    it("starts the audio session on the current dhikr", async () => {
      await renderFocus();
      await userEvent.press(audio("a11y.athkar.startAudioSession"));
      expect(mockPlayer.startAndJumpTo).toHaveBeenCalledWith(list[0].id);
    });

    it("sets audio up first for a person who has not chosen a reciter", async () => {
      useAthkarAudioStore.setState({ onboardingCompleted: false });
      await renderFocus();
      await userEvent.press(audio("a11y.athkar.startAudioSession"));
      expect(screen.getByText(ONBOARDING)).toBeOnTheScreen();
      expect(mockPlayer.startAndJumpTo).not.toHaveBeenCalled();
    });

    it("pauses a playing session", async () => {
      useAthkarStore.setState({ playerState: PLAYER_STATE.PLAYING, currentAthkarId: list[0].id });
      await renderFocus();
      await userEvent.press(audio("a11y.athkar.audioPause"));
      expect(mockPlayer.pause).toHaveBeenCalledTimes(1);
    });

    it("resumes a paused session where it stopped", async () => {
      useAthkarStore.setState({ playerState: PLAYER_STATE.PAUSED, currentAthkarId: list[0].id });
      await renderFocus();
      await userEvent.press(audio("a11y.athkar.startAudioSession"));
      expect(mockPlayer.play).toHaveBeenCalledTimes(1);
      expect(mockPlayer.startAndJumpTo).not.toHaveBeenCalled();
    });
  });

  describe("a finished session", () => {
    const seeAll = () => screen.getByRole("button", { name: t("athkar.done.seeAll") });
    const undoLast = () => screen.queryByRole("button", { name: t("athkar.done.undoLast") });
    const finishHere = async () => {
      seed({ counts: { ...allDone, [list[0].id]: list[0].count - 1 } });
      await renderFocus();
      await act(async () => {
        seed({ counts: allDone });
      });
    };

    it("ends on the reader's finished card: the blessing, See all and when the next period starts", async () => {
      seed({ counts: allDone });
      await renderFocus();

      expect(screen.getByTestId(SESSION_DONE_ID)).toBeOnTheScreen();
      expect(screen.getByText(doneLine())).toBeOnTheScreen();
      expect(screen.getByText(t("athkar.focus.mayAllahAccept"))).toBeOnTheScreen();
      expect(screen.getByText(mockNextLine)).toBeOnTheScreen();
      expect(screen.getAllByRole("button")).toEqual([close(), seeAll()]);
      expect(screen.queryByText(CELEBRATION, hidden)).toBeNull();
    });

    describe("the streak", () => {
      const YESTERDAY = 1;
      /** The store reads a run whose last credited day is `daysAgo`. */
      const readRun = async (days: number, daysAgo = 0) => {
        const now = Date.now() / 1000 - daysAgo * 24 * 60 * 60;
        jest.mocked(AthkarDB.getStreakData).mockResolvedValueOnce({
          id: 1,
          current_streak: days,
          longest_streak: days,
          last_streak_date: timestampToDateInt(now, "Asia/Riyadh"),
          is_paused: 0,
          tolerance_days: 0,
          created_at: "",
          updated_at: "",
        });
        await act(() => useAthkarStore.getState().reloadStreakFromDB());
      };
      const line = () => screen.queryByTestId(SESSION_DONE_PART.STREAK);
      /** The line's place, kept unseen until the credit. */
      const reserved = () =>
        screen.getByTestId(SESSION_DONE_PART.STREAK, { includeHiddenElements: true });
      const { streak, todayCompleted } = useAthkarStore.getState();
      beforeEach(() => {
        seed({ counts: allDone });
        useAthkarStore.setState({ todayCompleted: { morning: true, evening: true } });
      });
      afterEach(() => useAthkarStore.setState({ streak, todayCompleted }));

      it("appears on the card when the day is credited", async () => {
        await readRun(11, YESTERDAY);
        await renderFocus();
        expect(screen.getByTestId(SESSION_DONE_ID)).toBeOnTheScreen();
        expect(line()).toBeNull();
        expect(reserved()).toBeOnTheScreen();

        await readRun(12);
        expect(line()).toHaveTextContent(t("athkar.streak.run", { count: 12 }));
      });
    });

    it("opens the finished session's list to read, not to move", async () => {
      seed({ counts: allDone });
      await renderFocus();
      await userEvent.press(seeAll());
      expect(screen.getAllByTestId(SESSION_LIST_PART.ROW, hidden)).toHaveLength(list.length);
      expect(screen.getByTestId(SESSION_DONE_ID, hidden)).toBeOnTheScreen();
    });

    // A new day takes the finish away, and the list with it.
    it("keeps the list shut when the session is finished again", async () => {
      seed({ counts: allDone });
      await renderFocus();
      await userEvent.press(seeAll());
      await act(async () => seed());

      await act(async () => seed({ counts: allDone }));

      expect(screen.getByTestId(SESSION_DONE_ID)).toBeOnTheScreen();
      expect(screen.queryAllByTestId(SESSION_LIST_PART.ROW, hidden)).toHaveLength(0);
    });

    it("takes back the last count of a session that ends here, back to the dhikr", async () => {
      await finishHere();
      await userEvent.press(undoLast()!);
      expect(screen.queryByTestId(SESSION_DONE_ID)).toBeNull();
      expect(useAthkarStore.getState().currentProgress[0].currentCount).toBe(list[0].count - 1);
      expect(surface()).toBeOnTheScreen();
    });

    it("closes on the completion page's Done, and notes the moment once left", async () => {
      useDebugModeStore.setState({ isEnabled: true });
      useRatingMomentStore.setState({ pending: null });
      await finishHere();
      expect(screen.getByTestId(SESSION_DONE_PART.PAGE)).toBeOnTheScreen();
      await userEvent.press(screen.getByRole("button", { name: t("feedback.success.done") }));
      expect(mockBack).toHaveBeenCalledTimes(1);
      expect(useRatingMomentStore.getState().pending).toBeNull();

      await screen.unmount();
      expect(useRatingMomentStore.getState().pending).toMatchObject({
        moment: RATING_MOMENT.ATHKAR,
        leaving: BACK_DESTINATION.ATHKAR_FOCUS.href,
      });
      useDebugModeStore.setState({ isEnabled: false });
    });

    it("says a session that ends here", async () => {
      await renderFocus();
      await act(async () => {
        seed({ counts: allDone });
      });
      expect(announce).toHaveBeenCalledWith(doneLine());
    });

    it("leaves one opened finished to the reader's focus, with no undo", async () => {
      seed({ counts: allDone });
      await renderFocus();
      expect(announce).not.toHaveBeenCalledWith(doneLine());
      expect(undoLast()).toBeNull();
    });

    it("stops audio that is still running", async () => {
      seed({ counts: allDone });
      useAthkarStore.setState({ playerState: PLAYER_STATE.PLAYING });
      await renderFocus();
      expect(mockPlayer.stop).toHaveBeenCalledTimes(1);
    });

    it("leaves a stopped player alone", async () => {
      seed({ counts: allDone });
      await renderFocus();
      expect(mockPlayer.stop).not.toHaveBeenCalled();
    });
  });
});

describe.each([AppDirection.LTR, AppDirection.RTL])("Focus on every window, %s", (direction) => {
  /** The side padding of the top row and of a state with no dhikr to touch. */
  const ROW_PAD = 14;
  /** The side padding of what the stage draws. */
  const STAGE_PAD = 20;
  /** What a place draws, inside the frame that fades it. */
  const firstChildOf = (frame: ReturnType<typeof screen.getByTestId>) => {
    const [child] = frame.children;
    if (typeof child === "string") throw new Error("the place draws a part, not bare text");
    return child;
  };
  const isRTL = direction === AppDirection.RTL;
  const largeOn = (window: WindowSize) =>
    athkarLarge({ window, frame: window.width, textScale: 1, folded: false });
  const columnOn = (window: WindowSize) => largeOn(window)?.column ?? EXPANDED_WIDTH.COLUMN;
  /** The room inside a capped part, on each window. */
  const columnSpans = (pad: number, column = columnOn) =>
    WINDOW_ROWS.map((window) => ({
      ...window,
      span: cappedSpan(window, column(window) - 2 * pad, pad),
    }));
  /** The room inside the dhikr's side or the count's, where the two stand side by side. */
  const sideSpans = (side: "pager" | "foot", pad: number, together: typeof cappedSpan) =>
    WINDOW_ROWS.map((window) => {
      const large = largeOn(window);
      if (!large?.beside) {
        return { ...window, span: together(window, columnOn(window) - 2 * pad, pad) };
      }
      // The count stands at the start edge, the dhikr after it.
      const first = (side === "foot") !== isRTL;
      const before = first ? 0 : large[side === "foot" ? "pager" : "foot"];
      const left = Math.round((window.width - large.column) / 2) + before + pad;
      return { ...window, span: { left, width: large[side] - 2 * pad } };
    });
  const wear = (look: AthkarLookId | null) =>
    useAthkarStore.setState((state) => ({ settings: { ...state.settings, look } }));
  /** The room inside one part on each window. */
  const spansOf = async (part: () => ReturnType<typeof screen.getByTestId>) => {
    const spans = [];
    for (const window of WINDOW_ROWS) {
      await setWindow(window);
      const layout = await layOutHost(screen.container, {
        width: window.width,
        direction,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      spans.push({ ...window, span: layout.content(part()) });
    }
    return spans;
  };
  afterEach(async () => {
    wear(null);
    await setWindow(PHONE);
  });

  it.each([ATHKAR_LOOK.CLASSIC, ATHKAR_LOOK.HORIZON, ATHKAR_LOOK.SUBHA, null])(
    "clears the close target (look %s)",
    async (look) => {
      const finished = look === null;
      wear(look);
      if (finished) seed({ counts: allDone });
      await renderFocus(isRTL);
      const clearance = 96;
      const width = 408;
      await fireEvent(screen.getByTestId(WINDOW_CONTROL_PROBE_ID), "clearanceChange", {
        nativeEvent: { left: isRTL ? clearance : 0, right: isRTL ? 0 : clearance },
      });
      const layout = await layOutHost(screen.container, {
        width,
        direction,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      const target = layout.span(close());
      expect(target.width).toBeGreaterThanOrEqual(44);
      expect(close()).toHaveStyle({ minHeight: 44 });
      expect(isRTL ? target.left : width - target.left - target.width).toBeGreaterThanOrEqual(
        clearance + (finished ? ROW_PAD : 0)
      );
      await userEvent.press(close());
      expect(mockBack).toHaveBeenCalledTimes(1);
    }
  );

  it("draws Horizon's side hints under its figures, which share their edge", async () => {
    wear(ATHKAR_LOOK.HORIZON);
    await renderFocus(isRTL);

    for (const window of WINDOW_ROWS) {
      await setWindow(window);
      const rows = await layOutHostRows(screen.container, {
        width: window.width,
        direction,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      const figures = rows(firstChildOf(screen.getByTestId(HORIZON_FOCUS_PART.FIGURES, hidden)));
      expect(rows(screen.getByTestId(FOCUS_HINT_PART.SIDES, hidden)).top).toBeGreaterThanOrEqual(
        figures.top + figures.height
      );
    }
  });

  it("keeps a finished session and its way out in the column", async () => {
    seed({ counts: allDone });
    await renderFocus(isRTL);

    expect(await spansOf(() => screen.getByTestId(SESSION_DONE_ID))).toEqual(
      columnSpans(ROW_PAD, () => EXPANDED_WIDTH.COLUMN)
    );
    expect(await spansOf(() => close().parent!)).toEqual(columnSpans(ROW_PAD));
  });

  describe.each([
    { look: ATHKAR_LOOK.CLASSIC, place: FOCUS_STAGE_PART.PLACE },
    { look: ATHKAR_LOOK.HORIZON, place: HORIZON_FOCUS_PART.FIGURES },
    { look: ATHKAR_LOOK.SUBHA, place: SUBHA_FOCUS_PART.PLACE },
  ])("in the $look look", ({ look, place }) => {
    const part = (testID: string) => screen.getByTestId(testID, hidden);

    it("keeps the dhikr, its place and the side hints in the column", async () => {
      wear(look);
      await renderFocus(isRTL);

      expect(await spansOf(() => part(FOCUS_STAGE_PART.TEXT))).toEqual(
        sideSpans("pager", STAGE_PAD, cappedSpan)
      );
      expect(await spansOf(() => firstChildOf(part(place)))).toEqual(columnSpans(STAGE_PAD));
      expect(await spansOf(() => part(FOCUS_HINT_PART.SIDES))).toEqual(columnSpans(STAGE_PAD));
    });

    it("keeps the line under the count in the column", async () => {
      wear(look);
      await renderFocus(isRTL);

      expect(await spansOf(() => part(FOCUS_STAGE_PART.FOOT))).toEqual(
        sideSpans("foot", STAGE_PAD, cappedSpan)
      );
    });

    // The finished session's row has the same span, so the way out stays put.
    it("keeps the audio and the way out in the column", async () => {
      wear(look);
      await renderFocus(isRTL);

      expect(await spansOf(() => close().parent!)).toEqual(columnSpans(ROW_PAD));
    });

    it("takes a touch across the whole window, and turns its pages across the dhikr's side", async () => {
      wear(look);
      await renderFocus(isRTL);
      const whole = (window: WindowSize) => ({ left: 0, width: window.width });
      const wholeWindow = WINDOW_ROWS.map((window) => ({ ...window, span: whole(window) }));

      expect(await spansOf(() => part(FOCUS_STAGE_PART.SURFACE))).toEqual(wholeWindow);
      expect(await spansOf(() => part(FOCUS_STAGE_PART.PAGER))).toEqual(
        sideSpans("pager", 0, whole)
      );
    });
  });
});
