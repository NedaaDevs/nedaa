import type { ReactElement } from "react";
import { act, screen, userEvent } from "@testing-library/react-native";

import AthkarTabs, { ATHKAR_TABS_PART, TAB_LABEL_MIN_SCALE } from "@/components/athkar/AthkarTabs";
import { ATHKAR_TYPE } from "@/constants/Athkar";
import { DEFAULT_ATHKAR_LOOK } from "@/constants/AthkarLook";
import { CHOOSER_MODE } from "@/constants/AthkarLookChooser";
import { SESSION_SOURCE } from "@/constants/AthkarSession";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { AppDirection, AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { hostNodesIn } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOW_ROWS, cappedSpan, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";
import { collectionHref } from "@/utils/athkarSessionSource";
import { PLAYER_STATE } from "@/types/athkar-audio";

import type { AthkarLookChooser } from "@/hooks/useAthkarLookChooser";
import { athkarPlayer } from "@/services/athkar-player";
import type { AthkarPeriod, AthkarPeriodNow } from "@/utils/athkarPeriodRule";

const mockStore = {
  currentType: ATHKAR_TYPE.MORNING as AthkarPeriod,
  setCurrentType: jest.fn(),
  validateDailyStreak: jest.fn(),
  playerState: PLAYER_STATE.IDLE as string,
};
// The real store opens its database; the tabs read only these four.
jest.mock("@/stores/athkar", () => ({
  useAthkarStore: (select: (state: typeof mockStore) => unknown = (state) => state) =>
    select(mockStore),
}));

let mockPeriod: AthkarPeriod;
let mockNext: { period: AthkarPeriod; at: Date } | null = null;
let mockSeedPeriod: AthkarPeriod | null = null;
// A test may read the period from the clock instead.
let mockReading: (() => AthkarPeriodNow) | null = null;
const mockTimesChanged = new Set<() => void>();
jest.mock("@/utils/athkarPeriod", () => ({
  ...jest.requireActual("@/utils/athkarPeriod"),
  currentAthkarNow: () => mockReading?.() ?? { period: mockPeriod, day: 20261210, next: mockNext },
  subscribeAthkarTimes: (onChange: () => void) => {
    mockTimesChanged.add(onChange);
    return () => mockTimesChanged.delete(onChange);
  },
}));
let mockCounting = false;
jest.mock("@/hooks/useAthkarCountInProgress", () => ({
  useAthkarCountInProgress: () => mockCounting,
}));
let mockReturnedAt = 0;
jest.mock("@/hooks/useAppVisibility", () => ({
  useAppVisibility: () => ({ isActive: true, becameActiveAt: mockReturnedAt }),
}));
jest.mock("@/components/athkar/useAthkarScreenshotSeed", () => ({
  useAthkarLandingScreenshotSeed: () => mockSeedPeriod,
}));
jest.mock("@/hooks/useInitializeAthkar", () => ({ useInitializeAthkar: () => {} }));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
// The chooser reads the real store; its own suite covers it.
let mockChooser: AthkarLookChooser | null = null;
jest.mock("@/hooks/useAthkarLookChooser", () => ({ useAthkarLookChooser: () => mockChooser }));
jest.mock("@/components/athkar/looks/LookDock", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return { LookDock: () => <Text>look-dock</Text> };
});
jest.mock("@/hooks/useTabBarInset", () => ({ useTabBarInset: () => 0 }));
jest.mock("@/services/athkar-player", () => ({ athkarPlayer: { stop: jest.fn() } }));
const mockPush = jest.fn();
let mockFocused = true;
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  useIsFocused: () => mockFocused,
}));
jest.mock("@/components/athkar/session/AthkarSessionScreen", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return { AthkarSessionScreen: () => <Text>session-screen</Text> };
});
const mockGroup = { kind: SESSION_SOURCE.CUSTOM, groupId: 3 } as const;
jest.mock("@/components/athkar/MyAthkarList", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    __esModule: true,
    default: ({ onOpen }: { onOpen: (source: typeof mockGroup) => void }) => (
      <Text onPress={() => onOpen(mockGroup)}>my-athkar-list</Text>
    ),
  };
});

const SESSION = "session-screen";
const MY_ATHKAR = "my-athkar-list";
const DOCK = "look-dock";
const CHOOSER: AthkarLookChooser = {
  mode: CHOOSER_MODE.FIRST,
  look: DEFAULT_ATHKAR_LOOK,
  current: DEFAULT_ATHKAR_LOOK,
  pick: () => {},
  confirm: () => {},
};
/** The host view a React Native scroll view draws. */
const SCROLL_VIEW = "RCTScrollView";

const tab = (key: string) => screen.getByRole("tab", { name: i18n.t(key) });

describe("AthkarTabs", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPeriod = ATHKAR_TYPE.MORNING;
    mockNext = null;
    mockReading = null;
    mockCounting = false;
    mockStore.playerState = PLAYER_STATE.IDLE;
    mockSeedPeriod = null;
    mockStore.currentType = ATHKAR_TYPE.MORNING;
    mockReturnedAt = 0;
    mockFocused = true;
    mockChooser = null;
  });
  afterEach(() => act(() => i18n.changeLanguage(AppLocale.EN)));

  it("opens on the current period and checks the streak once", async () => {
    mockPeriod = ATHKAR_TYPE.EVENING;
    const { rerender } = await renderWithTheme(<AthkarTabs />);
    await rerender(<AthkarTabs />);

    expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
    expect(mockStore.setCurrentType).toHaveBeenCalledWith(ATHKAR_TYPE.EVENING);
    expect(mockStore.validateDailyStreak).toHaveBeenCalledTimes(1);
  });

  it("opens on the seeded period in a screenshot run", async () => {
    mockSeedPeriod = ATHKAR_TYPE.EVENING;
    await renderWithTheme(<AthkarTabs />);

    expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
    expect(tab("athkar.morning").props.accessibilityState).toMatchObject({ selected: false });
    expect(mockStore.setCurrentType).toHaveBeenLastCalledWith(ATHKAR_TYPE.EVENING);
  });

  it.each([ATHKAR_TYPE.MORNING, ATHKAR_TYPE.EVENING])(
    "shows the session on the %s tab, with no streak and no floating button",
    async (period) => {
      mockPeriod = period;
      await renderWithTheme(<AthkarTabs />);

      expect(screen.getByText(SESSION)).toBeOnTheScreen();
      expect(screen.queryByText(MY_ATHKAR)).toBeNull();
      expect(screen.queryByText(i18n.t("athkar.dailyStreak"))).toBeNull();
      expect(screen.queryByLabelText(i18n.t("athkar.enterFocusMode"))).toBeNull();
    }
  );

  it.each([
    ["athkar.morning", "athkar.tab.morning"],
    ["athkar.evening", "athkar.tab.evening"],
  ] as const)("speaks %s in full and draws the short %s", async (full, short) => {
    await renderWithTheme(<AthkarTabs />);

    expect(tab(full)).toHaveTextContent(i18n.t(short));
    expect(i18n.t(short)).not.toBe(short);
    expect(screen.queryByText(i18n.t(full))).toBeNull();
  });

  it.each(["athkar.tab.morning", "athkar.tab.evening", "athkar.myAthkar"])(
    "holds the %s label to one line, shrinking before it wraps",
    async (key) => {
      await renderWithTheme(<AthkarTabs />);

      const label = screen.getByText(i18n.t(key));
      expect(label).toHaveProp("numberOfLines", 1);
      expect(label).toHaveProp("adjustsFontSizeToFit", true);
      expect(label).toHaveProp("minimumFontScale", TAB_LABEL_MIN_SCALE);
      // Android shrinks a label only inside a fixed width.
      expect(label).toHaveStyle({ alignSelf: "stretch" });
    }
  );

  it("keeps the My Athkar list on its tab", async () => {
    await renderWithTheme(<AthkarTabs />);
    await userEvent.press(tab("athkar.myAthkar"));

    expect(screen.getByText(MY_ATHKAR)).toBeOnTheScreen();
    expect(screen.queryByText(SESSION)).toBeNull();
    expect(tab("athkar.myAthkar").props.accessibilityState).toMatchObject({ selected: true });
  });

  it("opens a collection on its own screen, and keeps the list under it", async () => {
    await renderWithTheme(<AthkarTabs />);
    await userEvent.press(tab("athkar.myAthkar"));
    await userEvent.press(screen.getByText(MY_ATHKAR));

    expect(mockPush).toHaveBeenCalledWith(collectionHref(mockGroup));
    expect(screen.getByText(MY_ATHKAR)).toBeOnTheScreen();
    expect(tab("athkar.myAthkar").props.accessibilityState).toMatchObject({ selected: true });
  });

  it("shows the session's period when a language without My Athkar takes its tab away", async () => {
    mockStore.currentType = ATHKAR_TYPE.EVENING;
    await renderWithTheme(<AthkarTabs />);
    await userEvent.press(tab("athkar.myAthkar"));
    await act(() => i18n.changeLanguage(AppLocale.MS));

    expect(screen.getByText(SESSION)).toBeOnTheScreen();
    expect(screen.queryByText(MY_ATHKAR)).toBeNull();
    expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
  });

  it("follows a period another screen gave the session", async () => {
    const { rerender } = await renderWithTheme(<AthkarTabs />);
    mockStore.currentType = ATHKAR_TYPE.EVENING;
    await rerender(<AthkarTabs />);

    expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
  });

  it("keeps My Athkar open when another screen moves the session's period", async () => {
    const { rerender } = await renderWithTheme(<AthkarTabs />);
    await userEvent.press(tab("athkar.myAthkar"));
    mockStore.currentType = ATHKAR_TYPE.EVENING;
    await rerender(<AthkarTabs />);

    expect(tab("athkar.myAthkar").props.accessibilityState).toMatchObject({ selected: true });
  });

  it("moves the session to the pressed period", async () => {
    await renderWithTheme(<AthkarTabs />);
    await userEvent.press(tab("athkar.evening"));

    expect(mockStore.setCurrentType).toHaveBeenLastCalledWith(ATHKAR_TYPE.EVENING);
    expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
  });

  describe("when the period changes", () => {
    // Another screen covers this one, then it shows again.
    const showAgain = async (rerender: (ui: ReactElement) => Promise<void>) => {
      mockFocused = false;
      await rerender(<AthkarTabs />);
      mockFocused = true;
      await rerender(<AthkarTabs />);
    };

    it("moves to the new period when the screen shows again", async () => {
      const { rerender } = await renderWithTheme(<AthkarTabs />);
      mockPeriod = ATHKAR_TYPE.EVENING;
      await showAgain(rerender);

      expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
      expect(mockStore.setCurrentType).toHaveBeenLastCalledWith(ATHKAR_TYPE.EVENING);
    });

    it("moves to the new period when the app comes back", async () => {
      const { rerender } = await renderWithTheme(<AthkarTabs />);
      mockPeriod = ATHKAR_TYPE.EVENING;
      mockReturnedAt = 1;
      await rerender(<AthkarTabs />);

      expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
    });

    it("keeps a period picked by hand while the period has not changed", async () => {
      const { rerender } = await renderWithTheme(<AthkarTabs />);
      await userEvent.press(tab("athkar.evening"));
      await showAgain(rerender);

      expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
    });

    it("holds the tab while the screen stays in view", async () => {
      const { rerender } = await renderWithTheme(<AthkarTabs />);
      mockPeriod = ATHKAR_TYPE.EVENING;
      await rerender(<AthkarTabs />);

      expect(tab("athkar.morning").props.accessibilityState).toMatchObject({ selected: true });
    });

    describe("at the boundary, in view", () => {
      beforeEach(() => jest.useFakeTimers({ now: new Date("2026-12-10T15:00:00+03:00") }));
      afterEach(() => jest.useRealTimers());
      const ASR = new Date("2026-12-10T15:22:00+03:00");

      it("moves when the next period starts", async () => {
        mockNext = { period: ATHKAR_TYPE.EVENING, at: ASR };
        await renderWithTheme(<AthkarTabs />);
        mockPeriod = ATHKAR_TYPE.EVENING;
        await act(() => jest.advanceTimersByTimeAsync(22 * 60_000));

        expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
        expect(mockStore.setCurrentType).toHaveBeenLastCalledWith(ATHKAR_TYPE.EVENING);
      });

      // Morning until Asr by the clock, then evening.
      const byClock = () => {
        mockReading = () =>
          Date.now() < ASR.getTime()
            ? {
                period: ATHKAR_TYPE.MORNING,
                day: 20261210,
                next: { period: ATHKAR_TYPE.EVENING, at: ASR },
              }
            : { period: ATHKAR_TYPE.EVENING, day: 20261210, next: null };
      };

      it("arms again when the clock is set back under its timer", async () => {
        byClock();
        await renderWithTheme(<AthkarTabs />);
        // The timer fires at 15:12 by the clock, ten minutes short.
        jest.setSystemTime(new Date("2026-12-10T14:50:00+03:00"));
        await act(() => jest.advanceTimersByTimeAsync(22 * 60_000));
        expect(tab("athkar.morning").props.accessibilityState).toMatchObject({ selected: true });

        await act(() => jest.advanceTimersByTimeAsync(10 * 60_000));
        expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
      });

      it("reads times that arrive after it opens, and moves at their start", async () => {
        await renderWithTheme(<AthkarTabs />);
        byClock();
        await act(async () => mockTimesChanged.forEach((changed) => changed()));
        await act(() => jest.advanceTimersByTimeAsync(22 * 60_000));

        expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
      });

      it("waits for the start itself", async () => {
        mockNext = { period: ATHKAR_TYPE.EVENING, at: ASR };
        await renderWithTheme(<AthkarTabs />);
        mockPeriod = ATHKAR_TYPE.EVENING;
        await act(() => jest.advanceTimersByTimeAsync(22 * 60_000 - 1));

        expect(tab("athkar.morning").props.accessibilityState).toMatchObject({ selected: true });
      });
    });

    it("waits for the audio to end", async () => {
      mockStore.playerState = PLAYER_STATE.PLAYING;
      const { rerender } = await renderWithTheme(<AthkarTabs />);
      mockPeriod = ATHKAR_TYPE.EVENING;
      await showAgain(rerender);
      expect(tab("athkar.morning").props.accessibilityState).toMatchObject({ selected: true });

      mockStore.playerState = PLAYER_STATE.IDLE;
      await rerender(<AthkarTabs />);
      expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
      expect(athkarPlayer.stop).not.toHaveBeenCalled();
    });

    it("waits for a count in progress to end", async () => {
      mockCounting = true;
      const { rerender } = await renderWithTheme(<AthkarTabs />);
      mockPeriod = ATHKAR_TYPE.EVENING;
      await showAgain(rerender);
      expect(tab("athkar.morning").props.accessibilityState).toMatchObject({ selected: true });

      mockCounting = false;
      await rerender(<AthkarTabs />);
      expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
    });

    it("keeps My Athkar open", async () => {
      const { rerender } = await renderWithTheme(<AthkarTabs />);
      await userEvent.press(tab("athkar.myAthkar"));
      mockPeriod = ATHKAR_TYPE.EVENING;
      await showAgain(rerender);

      expect(tab("athkar.myAthkar").props.accessibilityState).toMatchObject({ selected: true });
    });
  });

  describe("a reminder tap", () => {
    it("opens the period the reminder names", async () => {
      await renderWithTheme(<AthkarTabs opened={{ period: ATHKAR_TYPE.EVENING, key: "a" }} />);

      expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
      expect(mockStore.setCurrentType).toHaveBeenLastCalledWith(ATHKAR_TYPE.EVENING);
    });

    it("opens it again for the next reminder, even from My Athkar", async () => {
      const first = { period: ATHKAR_TYPE.EVENING, key: "a" } as const;
      const { rerender } = await renderWithTheme(<AthkarTabs opened={first} />);
      await userEvent.press(tab("athkar.myAthkar"));
      await rerender(<AthkarTabs opened={{ ...first, key: "b" }} />);

      expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
    });

    it("stops audio playing on the period it leaves", async () => {
      mockStore.playerState = PLAYER_STATE.PLAYING;
      const { rerender } = await renderWithTheme(<AthkarTabs />);
      await rerender(<AthkarTabs opened={{ period: ATHKAR_TYPE.EVENING, key: "a" }} />);

      expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
      expect(athkarPlayer.stop).toHaveBeenCalledTimes(1);
    });

    it("leaves audio playing on the period it opens", async () => {
      mockStore.playerState = PLAYER_STATE.PLAYING;
      const { rerender } = await renderWithTheme(<AthkarTabs />);
      await rerender(<AthkarTabs opened={{ period: ATHKAR_TYPE.MORNING, key: "a" }} />);

      expect(athkarPlayer.stop).not.toHaveBeenCalled();
    });

    it("does not reopen a tap already shown", async () => {
      const opened = { period: ATHKAR_TYPE.EVENING, key: "a" } as const;
      const { rerender } = await renderWithTheme(<AthkarTabs opened={opened} />);
      await userEvent.press(tab("athkar.morning"));
      await rerender(<AthkarTabs opened={opened} />);

      expect(tab("athkar.morning").props.accessibilityState).toMatchObject({ selected: true });
    });
  });

  describe.each([AppDirection.LTR, AppDirection.RTL])("on every window, %s", (direction) => {
    /** The page's side padding, inside the column. */
    const PAD = 16;
    const inColumn = (window: { width: number; height: number }) =>
      cappedSpan(window, EXPANDED_WIDTH.COLUMN - 2 * PAD, PAD);
    const layOut = async (window: { width: number; height: number }) => {
      await setWindow(window);
      return layOutHost(screen.container, {
        width: window.width,
        direction,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
    };
    const render = () => renderWithTheme(<AthkarTabs />, { isRTL: direction === AppDirection.RTL });
    afterEach(() => setWindow(PHONE));

    it.each(WINDOW_ROWS)(
      "$name $orientation ($width x $height): the tabs keep the column, and the session the window",
      async (window) => {
        await render();
        const layout = await layOut(window);

        expect(layout.span(tab("athkar.morning").parent!)).toEqual(inColumn(window));
        // The session caps what it draws and takes a touch across the window.
        expect(layout.span(screen.getByText(SESSION))).toEqual({ left: 0, width: window.width });
        // The sky's sun dims behind the column, not over the bare margins.
        expect(layout.span(screen.getByTestId(ATHKAR_TABS_PART.READING))).toEqual(
          cappedSpan(window, EXPANDED_WIDTH.COLUMN)
        );
      }
    );

    it.each(WINDOW_ROWS)(
      "$name $orientation ($width x $height): My Athkar keeps the column and scrolls across the window",
      async (window) => {
        await render();
        await userEvent.press(tab("athkar.myAthkar"));
        const layout = await layOut(window);

        expect(layout.span(screen.getByText(MY_ATHKAR))).toEqual(inColumn(window));
        const lists = hostNodesIn(screen.container).filter(({ type }) => type === SCROLL_VIEW);
        expect(lists.map(layout.span)).toEqual([{ left: 0, width: window.width }]);
      }
    );

    it.each(WINDOW_ROWS)(
      "$name $orientation ($width x $height): the look chooser keeps the reader's column",
      async (window) => {
        mockChooser = CHOOSER;
        await render();
        const layout = await layOut(window);

        expect(layout.span(screen.getByText(DOCK))).toEqual(
          cappedSpan(window, EXPANDED_WIDTH.COLUMN)
        );
      }
    );
  });
});
