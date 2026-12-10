import type { ReactElement } from "react";
import { act, screen, userEvent } from "@testing-library/react-native";

import AthkarTabs, { TAB_LABEL_MIN_SCALE } from "@/components/athkar/AthkarTabs";
import { ATHKAR_TYPE } from "@/constants/Athkar";
import { SESSION_SOURCE } from "@/constants/AthkarSession";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";
import { collectionHref } from "@/utils/athkarSessionSource";
import { PLAYER_STATE } from "@/types/athkar-audio";

import { athkarPlayer } from "@/services/athkar-player";
import type { AthkarPeriod, AthkarPeriodNow } from "@/utils/athkarPeriod";

const mockStore = {
  currentType: ATHKAR_TYPE.MORNING as AthkarPeriod,
  // The day the counts in memory belong to.
  progressDay: 20261210 as number | null,
  setCurrentType: jest.fn(),
  validateDailyStreak: jest.fn(),
  syncDay: jest.fn(async () => {}),
  playerState: PLAYER_STATE.IDLE as string,
  // What a hand-picked tab reads to tell a part-counted dhikr.
  advancePending: false,
  morningAthkarList: [] as { id: string; count: number; text: string }[],
  eveningAthkarList: [] as { id: string; count: number; text: string }[],
  currentProgress: [] as { athkarId: string; currentCount: number }[],
  currentAthkarIndex: 0,
  settings: { groupOrder: undefined },
};
// The real store opens its database; the tabs read only these.
jest.mock("@/stores/athkar", () => ({
  useAthkarStore: Object.assign(
    (select: (state: typeof mockStore) => unknown = (state) => state) => select(mockStore),
    { getState: () => mockStore }
  ),
}));

let mockPeriod: AthkarPeriod;
let mockNext: { period: AthkarPeriod; at: Date } | null = null;
let mockSeedPeriod: AthkarPeriod | null = null;
// A test may read the period from the clock instead.
let mockReading: (() => AthkarPeriodNow) | null = null;
jest.mock("@/utils/athkarPeriod", () => ({
  ...jest.requireActual("@/utils/athkarPeriod"),
  currentAthkarNow: () => mockReading?.() ?? { period: mockPeriod, day: 20261210, next: mockNext },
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
jest.mock("@/hooks/useAthkarLookChooser", () => ({ useAthkarLookChooser: () => null }));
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

const tab = (key: string) => screen.getByRole("tab", { name: i18n.t(key) });

describe("AthkarTabs", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPeriod = ATHKAR_TYPE.MORNING;
    mockNext = null;
    mockReading = null;
    mockStore.advancePending = false;
    mockStore.eveningAthkarList = [];
    mockStore.morningAthkarList = [];
    mockStore.currentProgress = [];
    mockStore.playerState = PLAYER_STATE.IDLE;
    mockSeedPeriod = null;
    mockStore.currentType = ATHKAR_TYPE.MORNING;
    mockStore.progressDay = 20261210;
    mockReturnedAt = 0;
    mockFocused = true;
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

    it("moves the tab only once the new day has loaded", async () => {
      let loaded = () => {};
      mockStore.syncDay.mockImplementationOnce(() => new Promise((done) => (loaded = done)));
      const { rerender } = await renderWithTheme(<AthkarTabs />);
      mockPeriod = ATHKAR_TYPE.EVENING;
      await showAgain(rerender);
      expect(tab("athkar.morning").props.accessibilityState).toMatchObject({ selected: true });

      await act(async () => loaded());
      expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
    });

    describe("a tab picked by hand after the period changed in view", () => {
      // Opened on the evening of the 10th; morning of the 11th by now.
      const morningNext = () => {
        mockPeriod = ATHKAR_TYPE.EVENING;
        mockStore.currentType = ATHKAR_TYPE.EVENING;
      };
      const pastFajr = () => {
        mockReading = () => ({ period: ATHKAR_TYPE.MORNING, day: 20261211, next: null });
      };

      it("loads the new day for the clock's period, then opens it", async () => {
        morningNext();
        await renderWithTheme(<AthkarTabs />);
        pastFajr();
        await userEvent.press(tab("athkar.morning"));

        expect(mockStore.syncDay).toHaveBeenCalledTimes(1);
        expect(tab("athkar.morning").props.accessibilityState).toMatchObject({ selected: true });
        expect(mockStore.setCurrentType).toHaveBeenLastCalledWith(ATHKAR_TYPE.MORNING);
      });

      // The evening's counts stay on the 10th; the load writes them first.
      it("loads the new day when the evening left is part-counted", async () => {
        morningNext();
        mockStore.eveningAthkarList = [{ id: "e1", count: 3, text: "e1" }];
        mockStore.currentProgress = [{ athkarId: "e1", currentCount: 1 }];
        await renderWithTheme(<AthkarTabs />);
        pastFajr();
        await userEvent.press(tab("athkar.morning"));

        expect(mockStore.syncDay).toHaveBeenCalledTimes(1);
        expect(tab("athkar.morning").props.accessibilityState).toMatchObject({ selected: true });
      });

      it("keeps the old day for the session in view while a dhikr is part-counted", async () => {
        // Opened on the morning of the 10th; the morning of the 11th by now.
        await renderWithTheme(<AthkarTabs />);
        mockStore.morningAthkarList = [{ id: "m1", count: 3, text: "m1" }];
        mockStore.currentProgress = [{ athkarId: "m1", currentCount: 1 }];
        pastFajr();
        await userEvent.press(tab("athkar.morning"));

        expect(mockStore.syncDay).not.toHaveBeenCalled();
      });

      it("keeps the old day for a period that is not the clock's", async () => {
        morningNext();
        await renderWithTheme(<AthkarTabs />);
        pastFajr();
        await userEvent.press(tab("athkar.evening"));

        expect(mockStore.syncDay).not.toHaveBeenCalled();
      });
    });

    // Launched the evening before, kept in memory, opened after Fajr.
    it("loads today on the first show when memory holds an earlier day", async () => {
      mockStore.progressDay = 20261209;
      await renderWithTheme(<AthkarTabs />);

      expect(mockStore.syncDay).toHaveBeenCalledTimes(1);
      expect(tab("athkar.morning").props.accessibilityState).toMatchObject({ selected: true });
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

    it("loads the new day as it moves, and not before", async () => {
      const { rerender } = await renderWithTheme(<AthkarTabs />);
      mockPeriod = ATHKAR_TYPE.EVENING;
      await rerender(<AthkarTabs />);
      expect(mockStore.syncDay).not.toHaveBeenCalled();

      await showAgain(rerender);
      expect(mockStore.syncDay).toHaveBeenCalledTimes(1);
    });

    it("does not move at the boundary while in view", async () => {
      jest.useFakeTimers({ now: new Date("2026-12-10T15:00:00+03:00") });
      const ASR = new Date("2026-12-10T15:22:00+03:00");
      mockReading = () =>
        Date.now() < ASR.getTime()
          ? {
              period: ATHKAR_TYPE.MORNING,
              day: 20261210,
              next: { period: ATHKAR_TYPE.EVENING, at: ASR },
            }
          : { period: ATHKAR_TYPE.EVENING, day: 20261210, next: null };
      await renderWithTheme(<AthkarTabs />);
      await act(() => jest.advanceTimersByTimeAsync(30 * 60_000));
      jest.useRealTimers();

      expect(tab("athkar.morning").props.accessibilityState).toMatchObject({ selected: true });
      expect(mockStore.syncDay).not.toHaveBeenCalled();
    });

    it("keeps the period of audio playing on return, and moves on the next", async () => {
      mockStore.playerState = PLAYER_STATE.PLAYING;
      const { rerender } = await renderWithTheme(<AthkarTabs />);
      mockPeriod = ATHKAR_TYPE.EVENING;
      await showAgain(rerender);
      expect(tab("athkar.morning").props.accessibilityState).toMatchObject({ selected: true });

      mockStore.playerState = PLAYER_STATE.IDLE;
      await rerender(<AthkarTabs />);
      expect(tab("athkar.morning").props.accessibilityState).toMatchObject({ selected: true });

      await showAgain(rerender);
      expect(tab("athkar.evening").props.accessibilityState).toMatchObject({ selected: true });
      expect(athkarPlayer.stop).not.toHaveBeenCalled();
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
});
