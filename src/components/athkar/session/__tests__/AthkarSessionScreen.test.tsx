import { act, fireEvent, screen, userEvent, waitFor } from "@testing-library/react-native";
import { ScrollView } from "react-native";
import { FadeIn } from "react-native-reanimated";

const mockPush = jest.fn();
const mockStartAndJumpTo = jest.fn(async (_id: string) => {});
const mockPlay = jest.fn(async () => {});

let mockFocused = true;
// The next-period line comes from the prayer times; its own test covers that.
let mockNextLine: string | undefined = "Next period line";
jest.mock("@/hooks/useAthkarNextLine", () => ({ useAthkarNextLine: () => mockNextLine }));
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  useIsFocused: () => mockFocused,
}));
jest.mock("@/services/athkar-player", () => ({
  athkarPlayer: {
    startAndJumpTo: (id: string) => mockStartAndJumpTo(id),
    play: () => mockPlay(),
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
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => jest.fn() }));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
let mockReduced = false;
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockReduced }));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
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
import { AthkarSessionScreen } from "@/components/athkar/session/AthkarSessionScreen";
import { SESSION_DONE_ID, SESSION_DONE_PART } from "@/components/athkar/session/SessionDone";
import {
  SESSION_LIST_LEAD_ROWS,
  SESSION_LIST_PART,
  SESSION_LIST_ROW_MIN_HEIGHT,
} from "@/components/athkar/session/SessionList";
import { SESSION_READER_PART } from "@/components/athkar/session/SessionReader";
import { SKY_PART, SkyBackground } from "@/components/ui/sky-background";
import { ATHKAR_TYPE } from "@/constants/Athkar";
import { ATHKAR_LOOK, type AthkarLookId } from "@/constants/AthkarLook";
import { ATHKAR_FOCUS_HREF } from "@/constants/AthkarSession";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { AppDirection, AppLocale } from "@/enums/app";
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
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOW_ROWS, WINDOWS, cappedSpan, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";
import type { Athkar } from "@/types/athkar";
import { PLAYER_STATE } from "@/types/athkar-audio";
import { getTodayInt } from "@/utils/athkar";
import { timestampToDateInt } from "@/utils/date";
import { SAMPLE_SESSION } from "@/utils/athkarSampleSession";
/* eslint-enable import/first */

const ONBOARDING = "audio-onboarding";
const PERCENT = /%/;
// An open sheet hides its siblings from a reader; queries look past that.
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

const ring = () => screen.queryByRole("button", { name: t("a11y.athkar.addCount"), ...hidden });
const position = () => screen.getByHintText(t("a11y.athkar.sessionListHint"));

beforeAll(() => useAppStore.setState({ locale: AppLocale.EN }));

beforeEach(() => {
  jest.clearAllMocks();
  mockFocused = true;
  mockInitialize.mockImplementation(async () => {});
  useAthkarAudioStore.setState({ onboardingCompleted: true });
  seed();
});

describe("AthkarSessionScreen", () => {
  describe("the stored look", () => {
    const store = (look: typeof TEST_LOOK_ID | null) =>
      useAthkarStore.setState((state) => ({ settings: { ...state.settings, look } }));
    afterEach(() => store(null));

    it("draws the look a person chose", async () => {
      store(TEST_LOOK_ID);
      await renderWithTheme(<AthkarSessionScreen />);

      expect(screen.getByTestId(TEST_LOOK_PART.READER)).toBeOnTheScreen();
    });
  });

  describe("the page sky's sun and moon", () => {
    const bodies = () => screen.queryAllByTestId(SKY_PART.BODIES, hidden);
    const renderUnderSky = (look: AthkarLookId) =>
      renderWithTheme(
        <SkyBackground>
          <AthkarSessionScreen trying={look} />
        </SkyBackground>
      );

    it("stay under a look that draws none", async () => {
      await renderUnderSky(ATHKAR_LOOK.CLASSIC);
      expect(bodies()).toHaveLength(1);
    });

    it("leave for a look that draws its own sun", async () => {
      await renderUnderSky(ATHKAR_LOOK.HORIZON);
      expect(bodies()).toHaveLength(0);
    });
  });

  describe("a look tried on", () => {
    const store = (look: typeof TEST_LOOK_ID | null) =>
      useAthkarStore.setState((state) => ({ settings: { ...state.settings, look } }));
    afterEach(() => store(null));

    it("draws the tried look in place of the stored one, as a try", async () => {
      await renderWithTheme(<AthkarSessionScreen trying={TEST_LOOK_ID} />);

      expect(screen.getByTestId(TEST_LOOK_PART.TRYING)).toBeOnTheScreen();
      expect(ring()).toBeNull();
    });

    it("counts in the session, and the count stays when the look changes", async () => {
      const view = await renderWithTheme(<AthkarSessionScreen trying={TEST_LOOK_ID} />);
      await userEvent.press(screen.getByTestId(TEST_LOOK_PART.READER));
      expect(screen.getByTestId(TEST_LOOK_PART.COUNT)).toHaveTextContent("1");

      await view.rerender(<AthkarSessionScreen trying={ATHKAR_LOOK.CLASSIC} />);
      expect(ring()).toHaveAccessibilityValue({
        text: t("a11y.athkar.cardProgress", { current: "1", total: "3" }),
      });
    });

    it("keeps the reader in place when the tried look becomes the stored one", async () => {
      const view = await renderWithTheme(<AthkarSessionScreen trying={TEST_LOOK_ID} />);
      const reader = screen.getByTestId(TEST_LOOK_PART.READER);

      store(TEST_LOOK_ID);
      await view.rerender(<AthkarSessionScreen />);
      expect(screen.getByTestId(TEST_LOOK_PART.READER)).toBe(reader);
      expect(screen.queryByTestId(TEST_LOOK_PART.TRYING)).toBeNull();
    });

    describe("the switch between looks", () => {
      const stage = () => screen.getByTestId(TEST_LOOK_PART.READER).parent;
      const switchToTestLook = async () => {
        const view = await renderWithTheme(<AthkarSessionScreen trying={ATHKAR_LOOK.CLASSIC} />);
        await view.rerender(<AthkarSessionScreen trying={TEST_LOOK_ID} />);
      };
      afterEach(() => {
        mockReduced = false;
      });

      it("draws the look a screen opens in at once", async () => {
        await renderWithTheme(<AthkarSessionScreen trying={TEST_LOOK_ID} />);

        expect(stage()?.props.entering).toBeUndefined();
      });

      it("fades in a look switched to", async () => {
        await switchToTestLook();

        expect(stage()?.props.entering).toBe(FadeIn);
      });

      it("draws a look switched to at once under Reduce Motion", async () => {
        mockReduced = true;
        await switchToTestLook();

        expect(stage()?.props.entering).toBeUndefined();
      });
    });

    it("shows the look over a sample when the session is finished", async () => {
      seed({ counts: Object.fromEntries(list.map((a) => [a.id, a.count])) });
      await renderWithTheme(<AthkarSessionScreen trying={TEST_LOOK_ID} />);

      expect(screen.getByTestId(TEST_LOOK_PART.COUNT, hidden)).toHaveTextContent(
        `${SAMPLE_SESSION.current?.count}`
      );
      expect(
        screen.queryByText(t("athkar.session.done", { type: t("athkar.morning") }))
      ).toBeNull();
    });
  });

  it("shows the count ring and the place for a loaded session", async () => {
    await renderWithTheme(<AthkarSessionScreen />);

    expect(ring()).toBeOnTheScreen();
    expect(position()).toBeOnTheScreen();
    expect(screen.getByText(textOf(1))).toBeOnTheScreen();
    expect(mockInitialize).toHaveBeenCalledTimes(1);
  });

  it("holds the reader's place with a skeleton while the day loads", async () => {
    mockInitialize.mockImplementation(() => new Promise(() => {}));
    seed({ loaded: false });
    await renderWithTheme(<AthkarSessionScreen />);

    expect(screen.getByTestId(SESSION_READER_PART.LOADING)).toBeOnTheScreen();
    expect(ring()).toBeNull();
  });

  it.each(WINDOW_ROWS)(
    "$name $orientation ($width x $height): the skeleton keeps the reader's column",
    async (window) => {
      mockInitialize.mockImplementation(() => new Promise(() => {}));
      seed({ loaded: false });
      await renderWithTheme(<AthkarSessionScreen />);
      const layout = await layOutHost(screen.container, {
        width: window.width,
        direction: AppDirection.LTR,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });

      expect(layout.span(screen.getByTestId(SESSION_READER_PART.LOADING))).toEqual(
        cappedSpan(window, EXPANDED_WIDTH.COLUMN - 2 * 16, 16)
      );
    }
  );

  it("tracks the current row until a manual scroll and resets the offset for a new day", async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => {});
    const listMoves = () =>
      scrollTo.mock.calls.filter(
        (_, i) => scrollTo.mock.contexts[i].props.testID === SESSION_READER_PART.LIST
      );
    const lead = SESSION_LIST_LEAD_ROWS * SESSION_LIST_ROW_MIN_HEIGHT;
    const rowLayout = async (index: number, y: number) =>
      act(() =>
        fireEvent(screen.getAllByTestId(SESSION_LIST_PART.ROW)[index], "layout", {
          nativeEvent: { layout: { x: 0, y, width: 300, height: SESSION_LIST_ROW_MIN_HEIGHT } },
        })
      );
    try {
      await setWindow(WINDOWS.ipad11);
      await renderWithTheme(<AthkarSessionScreen />);
      await rowLayout(0, 0);
      await rowLayout(1, lead + 40);
      await act(() => useAthkarStore.setState({ currentAthkarIndex: 1 }));
      expect(listMoves().at(-1)).toEqual([{ y: 40, animated: false }]);

      const pane = screen.getByTestId(SESSION_READER_PART.LIST);
      await act(() =>
        fireEvent(pane, "scrollEndDrag", { nativeEvent: { contentOffset: { y: 70 } } })
      );
      scrollTo.mockClear();
      await act(() => useAthkarStore.setState({ currentAthkarIndex: 0 }));
      await rowLayout(0, 0);
      expect(listMoves()).toHaveLength(0);

      const tomorrow = timestampToDateInt(Date.now() / 1000 + 86_400, "Asia/Riyadh");
      await act(() => useAthkarStore.setState({ progressDay: tomorrow }));
      await rowLayout(0, 0);
      expect(listMoves().at(-1)).toEqual([{ y: 0, animated: false }]);
    } finally {
      scrollTo.mockRestore();
      await setWindow(PHONE);
    }
  });

  it("opens the list from the place, and a row opens its dhikr", async () => {
    await renderWithTheme(<AthkarSessionScreen />);
    expect(screen.queryByTestId(SESSION_LIST_PART.ROW, hidden)).toBeNull();

    await userEvent.press(position());
    const rows = screen.getAllByTestId(SESSION_LIST_PART.ROW, hidden);
    expect(rows).toHaveLength(list.length);

    await userEvent.press(rows[2]);
    expect(useAthkarStore.getState().currentAthkarIndex).toBe(2);
    expect(screen.queryByTestId(SESSION_LIST_PART.ROW, hidden)).toBeNull();
    expect(screen.getByText(textOf(3))).toBeOnTheScreen();
  });

  it.each([
    ["the load rejects", () => Promise.reject(new Error("no database"))],
    ["the load ends with no day", async () => {}],
  ])("offers a retry when %s", async (_case, load) => {
    mockInitialize.mockImplementation(load);
    seed({ loaded: false });
    await renderWithTheme(<AthkarSessionScreen />);

    const retry = await screen.findByRole("button", { name: t("common.retry") });
    expect(screen.getByText(t("athkar.session.loadError.title"))).toBeOnTheScreen();

    mockInitialize.mockImplementation(async () => {
      seed();
    });
    await userEvent.press(retry);

    await waitFor(() => expect(ring()).toBeOnTheScreen());
    expect(mockInitialize).toHaveBeenCalledTimes(2);
  });

  it.each([
    [ATHKAR_TYPE.MORNING, "athkar.morning"],
    [ATHKAR_TYPE.EVENING, "athkar.evening"],
  ] as const)("says a finished %s session is complete, with no score", async (type, name) => {
    seed({ counts: Object.fromEntries(list.map((a) => [a.id, a.count])) });
    useAthkarStore.setState({ currentType: type, eveningAthkarList: list });
    await renderWithTheme(<AthkarSessionScreen />);

    expect(screen.getByText(t("athkar.session.done", { type: t(name) }))).toBeOnTheScreen();
    expect(ring()).toBeNull();
    expect(screen.queryByText(PERCENT)).toBeNull();
  });

  describe("a finished session", () => {
    // A finish starts the store's completion checks (400 ms, then 1000 ms).
    afterEach(() => act(() => new Promise<void>((done) => setTimeout(done, 1500))));
    const allDone = Object.fromEntries(list.map((a) => [a.id, a.count]));
    const seeAll = () => screen.getByRole("button", { name: t("athkar.done.seeAll") });
    const undoLast = () => screen.queryByRole("button", { name: t("athkar.done.undoLast") });
    const doneCard = () => screen.queryByTestId(SESSION_DONE_ID);
    // The last count, on the reader: a slip there is what undo puts right.
    const finishHere = async () => {
      seed({ counts: { ...allDone, [list[2].id]: list[2].count - 1 } });
      useAthkarStore.setState((s) => ({
        currentAthkarIndex: 2,
        lastMorningIndex: 2,
        settings: { ...s.settings, autoMoveToNext: false },
      }));
      const view = await renderWithTheme(<AthkarSessionScreen />);
      await userEvent.press(ring()!);
      return view;
    };

    it("blesses, and names when the other period starts", async () => {
      seed({ counts: allDone });
      await renderWithTheme(<AthkarSessionScreen />);
      expect(screen.getByText(t("athkar.focus.mayAllahAccept"))).toBeOnTheScreen();
      expect(screen.getByText("Next period line")).toBeOnTheScreen();
    });

    it("leaves the next period out while no prayer times decide it", async () => {
      mockNextLine = undefined;
      seed({ counts: allDone });
      await renderWithTheme(<AthkarSessionScreen />);
      expect(screen.queryByTestId(SESSION_DONE_PART.NEXT)).toBeNull();
      mockNextLine = "Next period line";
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
        await renderWithTheme(<AthkarSessionScreen />);
        expect(screen.getByTestId(SESSION_DONE_ID)).toBeOnTheScreen();
        expect(line()).toBeNull();
        expect(reserved()).toBeOnTheScreen();

        await readRun(12);
        expect(line()).toHaveTextContent(t("athkar.streak.run", { count: 12 }));
      });
    });

    it("opens the list to read again, and a row moves nothing", async () => {
      seed({ counts: allDone });
      await renderWithTheme(<AthkarSessionScreen />);
      await userEvent.press(seeAll());
      const rows = screen.getAllByTestId(SESSION_LIST_PART.ROW, hidden);
      expect(rows).toHaveLength(list.length);
      await userEvent.press(rows[1]);
      expect(useAthkarStore.getState().currentAthkarIndex).toBe(0);
      expect(screen.getByTestId(SESSION_DONE_ID, hidden)).toBeOnTheScreen();
    });

    it("offers no undo for a session opened finished", async () => {
      seed({ counts: allDone });
      await renderWithTheme(<AthkarSessionScreen />);
      expect(undoLast()).toBeNull();
    });

    it("takes back the last count of a session that ends here", async () => {
      await finishHere();
      expect(doneCard()).toBeOnTheScreen();
      await userEvent.press(undoLast()!);
      expect(doneCard()).toBeNull();
      expect(ring()).toBeOnTheScreen();
      expect(useAthkarStore.getState().currentProgress[2].currentCount).toBe(list[2].count - 1);
    });

    describe("the completion page", () => {
      const page = () => screen.queryByTestId(SESSION_DONE_PART.PAGE);
      const done = () => screen.getByRole("button", { name: t("feedback.success.done") });
      const pending = () => useRatingMomentStore.getState().pending;
      beforeEach(() => {
        useDebugModeStore.setState({ isEnabled: true });
        useRatingMomentStore.setState({ pending: null });
      });
      afterEach(() => act(async () => useDebugModeStore.setState({ isEnabled: false })));

      it("stays away while the gate is off, and notes no moment", async () => {
        useDebugModeStore.setState({ isEnabled: false });
        const view = await finishHere();
        expect(page()).toBeNull();
        expect(doneCard()).toBeOnTheScreen();
        await view.unmount();
        expect(pending()).toBeNull();
      });

      it("takes a session that ends here, and folds to the card on Done", async () => {
        await finishHere();
        expect(page()).toBeOnTheScreen();
        expect(pending()).toBeNull();

        await userEvent.press(done());
        expect(page()).toBeNull();
        expect(doneCard()).toBeOnTheScreen();
        expect(pending()).toMatchObject({ moment: RATING_MOMENT.ATHKAR, leaving: null });
      });

      it("is not for a session opened finished", async () => {
        seed({ counts: allDone });
        await renderWithTheme(<AthkarSessionScreen />);
        expect(page()).toBeNull();
      });

      it("notes the moment when the tab is left", async () => {
        const { rerender } = await finishHere();
        mockFocused = false;
        await rerender(<AthkarSessionScreen />);
        expect(pending()).toMatchObject({
          moment: RATING_MOMENT.ATHKAR,
          leaving: BACK_DESTINATION.ATHKAR.href,
        });
      });

      it("notes none when the last count is taken back", async () => {
        await finishHere();
        await userEvent.press(undoLast()!);
        expect(page()).toBeNull();
        expect(pending()).toBeNull();
      });
    });

    it("drops the undo once the tab is left", async () => {
      const { rerender } = await finishHere();
      expect(undoLast()).not.toBeNull();
      mockFocused = false;
      await rerender(<AthkarSessionScreen />);
      mockFocused = true;
      await rerender(<AthkarSessionScreen />);
      expect(undoLast()).toBeNull();
    });
  });

  it("opens Focus from its row", async () => {
    await renderWithTheme(<AthkarSessionScreen />);
    await userEvent.press(screen.getByText(t("athkar.session.focus.title")));
    expect(mockPush).toHaveBeenCalledWith(ATHKAR_FOCUS_HREF);
  });

  describe("audio", () => {
    const start = () =>
      userEvent.press(screen.getByRole("button", { name: t("a11y.athkar.startAudioSession") }));

    it("starts the audio session on the current dhikr", async () => {
      await renderWithTheme(<AthkarSessionScreen />);
      await start();
      expect(mockStartAndJumpTo).toHaveBeenCalledWith(list[0].id);
    });

    it("sets audio up first for a person who has not chosen a reciter", async () => {
      useAthkarAudioStore.setState({ onboardingCompleted: false });
      await renderWithTheme(<AthkarSessionScreen />);
      await start();
      expect(screen.getByText(ONBOARDING)).toBeOnTheScreen();
      expect(mockStartAndJumpTo).not.toHaveBeenCalled();
    });

    it("resumes a paused session where it stopped", async () => {
      useAthkarStore.setState({ playerState: PLAYER_STATE.PAUSED, currentAthkarId: list[0].id });
      await renderWithTheme(<AthkarSessionScreen />);
      await start();
      expect(mockPlay).toHaveBeenCalledTimes(1);
      expect(mockStartAndJumpTo).not.toHaveBeenCalled();
    });
  });
});
