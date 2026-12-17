import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View, type ScrollViewProps } from "react-native";
import { act, fireEvent, screen, userEvent, waitFor, within } from "@testing-library/react-native";

const mockPush = jest.fn();
const mockBack = jest.fn();
type MockSaved = {
  id: number;
  source_athkar_id: number;
  source_category_id: number;
  user_count: number;
  sort_order: number;
};
/** The saved Hisn rows, as the table holds them. */
let mockSaved: MockSaved[] = [];
/** The counts a read of the day returns, by item id; none is zero. */
let mockDay: Record<number, number> = {};
/** The Hisn dhikr the topic's rows point to, and the topic's names. */
let mockTexts: { id: number; arabicText: string }[] = [];
let mockTopic = { titleAr: "", titleEn: "" };
/** The custom group's items, as the table holds them. */
let mockCustom: { id: number; target: number; arabicText: string }[] = [];
const mockGroup = { id: 3, title: "After prayer" };
/** Each read of the tables throws while set. */
let mockReadsFail = false;
/** The remove's write lands while set. */
let mockRemoveLands = true;
/** The remove's write throws while set. */
let mockRemoveThrows = false;
const mockRead = <T,>(rows: () => T) => {
  if (mockReadsFail) throw new Error("read failed");
  return rows();
};

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
  useIsFocused: () => true,
}));
jest.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: jest.fn(() => Promise.resolve()),
  deactivateKeepAwake: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/services/widgetSnapshot", () => ({ syncWidgetSnapshot: jest.fn(async () => {}) }));
// The real database is SQLite, which jest lacks.
jest.mock("@/services/athkar-db", () => ({
  AthkarDB: {
    initialize: jest.fn(async () => {}),
    updateMyAthkarDailyCount: jest.fn(async () => true),
    updateCustomAthkarDailyCount: jest.fn(async () => true),
    getMyAthkar: async () => mockRead(() => mockSaved),
    removeFromMyAthkar: async (id: number) => {
      if (mockRemoveThrows) throw new Error("write failed");
      if (mockRemoveLands) mockSaved = mockSaved.filter((row) => row.id !== id);
      return mockRemoveLands;
    },
    initializeMyAthkarDaily: jest.fn(async () => true),
    getMyAthkarDailyProgress: async () =>
      mockRead(() =>
        mockSaved.map((row) => ({
          my_athkar_id: row.id,
          current_count: mockDay[row.id] ?? 0,
          total_count: row.user_count,
        }))
      ),
    getCustomAthkarGroups: async () =>
      mockRead(() => [{ id: mockGroup.id, title: mockGroup.title, sort_order: 0 }]),
    getCustomAthkarItems: async () =>
      mockRead(() =>
        mockCustom.map(({ id, target, arabicText }, i) => ({
          id,
          group_id: mockGroup.id,
          arabic_text: arabicText,
          user_count: target,
          sort_order: i,
        }))
      ),
    initializeCustomAthkarDaily: jest.fn(async () => true),
    getCustomAthkarDailyProgress: async () =>
      mockRead(() =>
        mockCustom.map(({ id, target }) => ({
          custom_item_id: id,
          current_count: mockDay[id] ?? 0,
          total_count: target,
        }))
      ),
  },
}));
jest.mock("@/services/hisn-muslim-db", () => ({
  HisnMuslimDB: {
    getAthkarByIds: async (ids: number[]) => mockTexts.filter((text) => ids.includes(text.id)),
    getCategoryForAthkar: async (ids: number[]) => new Map(ids.map((id) => [id, mockTopic])),
  },
}));
jest.mock("@/services/athkar-player", () => ({ athkarPlayer: {} }));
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
  },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/components/feedback", () => ({ MessageToast: { showError: jest.fn() } }));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
// The header reads the navigator for a route back; this one is handled by the screen.
// The header reads the module's contexts too, so only its hooks are stubbed.
jest.mock("@/components/ui/screen-header/useBackDestination", () => ({
  ...jest.requireActual("@/components/ui/screen-header/useBackDestination"),
  useBackDestination: () => undefined,
  useBackBehind: () => ({}),
}));
jest.mock("@/components/athkar/AudioOnboarding", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/athkar/looks/registry", () =>
  jest.requireActual("@/test-helpers/athkarLooks").registryWithTestLook()
);

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { deactivateKeepAwake } from "expo-keep-awake";
import {
  ATHKAR_FOCUS_SCREEN_PART,
  AthkarFocusScreen,
} from "@/components/athkar/session/AthkarFocusScreen";
import { CLASSIC_READER_PART } from "@/components/athkar/looks/classic/ClassicReader";
import { HORIZON_READER_PART } from "@/components/athkar/looks/horizon/HorizonReader";
import { SUBHA_READER_PART } from "@/components/athkar/looks/subha/SubhaReader";
import { SUBHA_SLAB_PART } from "@/components/athkar/looks/subha/SubhaSlab";
import { COLLECTION_EDIT_PART } from "@/components/athkar/session/CollectionEditSheet";
import { CollectionSessionScreen } from "@/components/athkar/session/CollectionSessionScreen";
import { READER_PAGE_PART } from "@/components/athkar/session/ReaderPage";
import { MessageToast } from "@/components/feedback";
import { SESSION_DONE_ID, SESSION_DONE_PART } from "@/components/athkar/session/SessionDone";
import { SkyBackground } from "@/components/ui/sky-background";
import { STATE_PANEL_ROOT_ID } from "@/components/ui/state-panel";
import { customAthkarEditHref } from "@/constants/Athkar";
import {
  ATHKAR_LOOK,
  ATHKAR_LOOK_IDS,
  DEFAULT_ATHKAR_LOOK,
  type AthkarLookId,
} from "@/constants/AthkarLook";
import { FOCUS_AWAKE_TAG, FOCUS_IDLE_MS } from "@/constants/AthkarFocus";
import { ADVANCE_PAUSE_MS, SESSION_SOURCE, type CollectionSource } from "@/constants/AthkarSession";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { AppDirection, TextSize } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAthkarStore } from "@/stores/athkar";
import { dateIntToString, getTodayInt } from "@/utils/athkar";
import { collectionSession, useAthkarCollectionSession } from "@/stores/athkarCollectionSession";
import { useCustomAthkarStore } from "@/stores/custom-athkar";
import { useMyAthkarStore } from "@/stores/my-athkar";
import { usePreferencesStore } from "@/stores/preferences";
import { TEST_LOOK_ID, TEST_LOOK_PART } from "@/test-helpers/athkarLooks";
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";
import { PANE_PART } from "@/components/ui/pane-pair";
import {
  SESSION_LIST_LEAD_ROWS,
  SESSION_LIST_PART,
  SESSION_LIST_ROW_MIN_HEIGHT,
} from "@/components/athkar/session/SessionList";
import { SESSION_READER_PART } from "@/components/athkar/session/SessionReader";
import { SKY_PART } from "@/components/ui/sky-background/parts";
import { PANES } from "@/constants/Panes";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { TabBarScrollContext } from "@/contexts/TabBarScrollContext";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import { paneLayout } from "@/utils/paneLayout";
import { PHONE, WINDOWS, WINDOW_ROWS, cappedSpan, setWindow } from "@/test-helpers/window";
import { useSharedValue } from "react-native-reanimated";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";
import { PLAYER_STATE } from "@/types/athkar-audio";
import { focusHref } from "@/utils/athkarSessionSource";
/* eslint-enable import/first */

// A whole screen laid out on every window can pass the default timeout.
jest.setTimeout(20_000);

const t = i18n.t.bind(i18n);
const LOOKS = ATHKAR_LOOK_IDS.filter((id) => id !== TEST_LOOK_ID);
const CELEBRATION = /%|\p{Extended_Pictographic}/u;

const TOPIC = { id: 7, titleAr: "أذكار النوم", titleEn: "Before sleep" };
const HISN: CollectionSource = { kind: SESSION_SOURCE.HISN, categoryId: TOPIC.id };
const HISN_WORDS = ["باسمك اللهم أموت وأحيا", "اللهم قني عذابك", "سبحان الله وبحمده"];
const CUSTOM_WORDS = ["أستغفر الله", "سبحان الله"];
const GROUP = mockGroup;
const TARGET = 2;
const ALL_DONE = HISN_WORDS.map(() => TARGET);
const CUSTOM: CollectionSource = { kind: SESSION_SOURCE.CUSTOM, groupId: GROUP.id };
/** A day long past: the counts in memory are not today's. */
const PAST_DAY = 20000101;
const hisnId = (index: number) => index + 11;
const customId = (index: number) => index + 30;

/** Both collections, with these counts by position on `day`; a count not given is zero. */
const seed = (counts: readonly number[] = [], day: number | null = null) => {
  const countAt = (index: number) => counts[index] ?? 0;
  const texts = HISN_WORDS.map((arabicText, i) => ({
    id: i + 1,
    categoryId: TOPIC.id,
    arabicText,
    transliteration: `said ${i + 1}`,
    translation: `meaning ${i + 1}`,
    repeatCount: TARGET,
    audioUrl: null,
    sortOrder: i,
  }));
  mockSaved = texts.map((text, i) => ({
    id: hisnId(i),
    source_athkar_id: text.id,
    source_category_id: TOPIC.id,
    user_count: TARGET,
    sort_order: i,
  }));
  mockTexts = texts;
  mockTopic = { titleAr: TOPIC.titleAr, titleEn: TOPIC.titleEn };
  mockCustom = CUSTOM_WORDS.map((arabicText, i) => ({
    id: customId(i),
    target: TARGET,
    arabicText,
  }));
  mockDay = {};

  useMyAthkarStore.setState({
    isInitialized: true,
    loadFailed: false,
    progressDay: day,
    items: mockSaved.map((row) => ({
      id: row.id,
      sourceAthkarId: row.source_athkar_id,
      sourceCategoryId: row.source_category_id,
      userCount: row.user_count,
      sortOrder: row.sort_order,
    })),
    displayData: new Map(
      texts.map((text) => [
        text.id,
        { ...text, categoryTitleAr: TOPIC.titleAr, categoryTitleEn: TOPIC.titleEn },
      ])
    ),
    progress: HISN_WORDS.map((_, i) => ({
      myAthkarId: hisnId(i),
      currentCount: countAt(i),
      totalCount: TARGET,
      completed: countAt(i) >= TARGET,
    })),
  });
  useCustomAthkarStore.setState({
    isInitialized: true,
    loadFailed: false,
    progressDay: day,
    groups: [{ id: GROUP.id, title: GROUP.title, sortOrder: 0 }],
    items: CUSTOM_WORDS.map((arabicText, i) => ({
      id: customId(i),
      groupId: GROUP.id,
      arabicText,
      userCount: TARGET,
      sortOrder: i,
    })),
    progress: CUSTOM_WORDS.map((_, i) => ({
      customItemId: customId(i),
      currentCount: countAt(i),
      totalCount: TARGET,
      completed: countAt(i) >= TARGET,
    })),
  });
};

const COLLECTIONS = [
  {
    name: "a saved topic",
    source: HISN,
    title: TOPIC.titleEn,
    words: HISN_WORDS,
    unload: () => useMyAthkarStore.setState({ isInitialized: false }),
  },
  {
    name: "a custom group",
    source: CUSTOM,
    title: GROUP.title,
    words: CUSTOM_WORDS,
    unload: () => useCustomAthkarStore.setState({ isInitialized: false }),
  },
] as const;

const loadError = () => screen.queryByText(t("athkar.session.loadError.title"));
const retry = () => screen.getByRole("button", { name: t("common.retry") });

const mockOnBack = jest.fn();
const renderReader = (source: CollectionSource, title: string, isRTL = false) =>
  renderWithTheme(
    <SkyBackground>
      <CollectionSessionScreen source={source} title={title} onBack={mockOnBack} />
    </SkyBackground>,
    { isRTL }
  );
const renderFocus = (source: CollectionSource) =>
  renderWithTheme(
    <SkyBackground>
      <AthkarFocusScreen source={source} />
    </SkyBackground>
  );
type Settings = ReturnType<typeof useAthkarStore.getState>["settings"];
const useSettings = (settings: Partial<Settings>) =>
  useAthkarStore.setState((s) => ({ settings: { ...s.settings, ...settings } }));
const useLook = (look: AthkarLookId) => useSettings({ look });

beforeEach(() => {
  jest.clearAllMocks();
  mockReadsFail = false;
  mockRemoveLands = true;
  mockRemoveThrows = false;
  useAthkarCollectionSession.setState({ places: {}, pending: null });
  useSettings({ look: DEFAULT_ATHKAR_LOOK, autoMoveToNext: true, showTranslation: true });
  seed();
});

describe.each(COLLECTIONS)("$name as a session", ({ source, title, words, unload }) => {
  test.each(LOOKS)("the %s look reads its first dhikr under its name", async (look) => {
    useLook(look);
    await renderReader(source, title);

    expect(screen.getByRole("header", { name: title })).toBeOnTheScreen();
    expect(screen.getAllByText(words[0]).length).toBeGreaterThan(0);
  });

  test.each(LOOKS)("the %s look offers no audio session", async (look) => {
    useLook(look);
    await renderReader(source, title);
    expect(screen.queryByRole("button", { name: t("a11y.athkar.startAudioSession") })).toBeNull();
  });

  test("counting a dhikr to its target opens the next after the pause", async () => {
    jest.useFakeTimers();
    useLook(TEST_LOOK_ID);
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await renderReader(source, title);

    await user.press(screen.getByTestId(TEST_LOOK_PART.READER));
    await user.press(screen.getByTestId(TEST_LOOK_PART.READER));
    expect(screen.getByTestId(TEST_LOOK_PART.COUNT)).toHaveTextContent(String(TARGET));

    await act(() => jest.advanceTimersByTime(ADVANCE_PAUSE_MS));
    expect(screen.getByTestId(TEST_LOOK_PART.COUNT)).toHaveTextContent("0");
    jest.useRealTimers();
  });

  test("a finished collection says so, with no celebration", async () => {
    seed(ALL_DONE);
    await renderReader(source, title);

    const done = screen.getByTestId(SESSION_DONE_ID);
    expect(within(done).getByText(t("athkar.session.collectionDone"))).toBeOnTheScreen();
    expect(done).not.toHaveTextContent(CELEBRATION);
  });

  // A streak counts mornings and evenings, so a collection has none to show.
  test.each([
    ["reader", () => renderReader(source, title)],
    ["Focus", () => renderFocus(source)],
  ])(
    "a collection finished in the %s shows no streak, with the day credited",
    async (_view, open) => {
      const { streak, progressDay } = useAthkarStore.getState();
      const day = getTodayInt("Asia/Riyadh");
      useAthkarStore.setState({
        progressDay: day,
        streak: { ...streak, currentStreak: 12, lastCompletedDate: dateIntToString(day) },
      });
      try {
        seed(ALL_DONE);
        await open();

        expect(screen.getByTestId(SESSION_DONE_ID)).toBeOnTheScreen();
        expect(screen.queryByTestId(SESSION_DONE_PART.STREAK)).toBeNull();
      } finally {
        useAthkarStore.setState({ streak, progressDay });
      }
    }
  );

  // Only morning and evening have a next period.
  test("a finished collection names no next period", async () => {
    seed(ALL_DONE);
    await renderReader(source, title);

    expect(screen.getByText(t("athkar.focus.mayAllahAccept"))).toBeOnTheScreen();
    expect(screen.queryByTestId(SESSION_DONE_PART.NEXT)).toBeNull();
  });

  test("opened on a new day, it reads that day's counts", async () => {
    seed(ALL_DONE, PAST_DAY);
    await renderReader(source, title);

    await waitFor(() => expect(screen.queryByTestId(SESSION_DONE_ID)).toBeNull());
    expect(screen.getAllByText(words[0]).length).toBeGreaterThan(0);
  });

  test("back returns to My Athkar", async () => {
    const user = userEvent.setup();
    await renderReader(source, title);

    await user.press(
      screen.getByRole("button", { name: t("a11y.backTo", { screen: t("athkar.myAthkar") }) })
    );
    expect(mockOnBack).toHaveBeenCalledTimes(1);
  });

  test("Focus opens on the same collection", async () => {
    const user = userEvent.setup();
    useLook(ATHKAR_LOOK.CLASSIC);
    await renderReader(source, title);

    await user.press(
      screen.getByRole("button", { name: new RegExp(t("athkar.session.focus.title")) })
    );
    expect(mockPush).toHaveBeenCalledWith(focusHref(source));
  });

  test.each(LOOKS)(
    "the %s look's Focus shows its dhikr, centred under its name, with no audio control",
    async (look) => {
      useLook(look);
      await renderFocus(source);

      expect(screen.getAllByText(words[0]).length).toBeGreaterThan(0);
      expect(screen.getByText(title)).toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: t("a11y.athkar.startAudioSession") })).toBeNull();
      // The title sits between two controls' widths.
      expect(screen.getByTestId(ATHKAR_FOCUS_SCREEN_PART.NO_AUDIO)).toHaveStyle({
        width: StyleSheet.flatten(
          screen.getByRole("button", { name: t("a11y.athkar.focus.close") }).props.style
        ).width,
      });
    }
  );

  test("Focus lets the screen sleep while the daily recitation plays elsewhere", async () => {
    useAthkarStore.setState({ playerState: PLAYER_STATE.PLAYING });
    jest.useFakeTimers();
    try {
      await renderFocus(source);
      await act(() => jest.advanceTimersByTime(FOCUS_IDLE_MS));
      expect(deactivateKeepAwake).toHaveBeenCalledWith(FOCUS_AWAKE_TAG);
    } finally {
      jest.useRealTimers();
      useAthkarStore.setState({ playerState: PLAYER_STATE.IDLE });
    }
  });

  test("Focus keeps the reader's place on a finished dhikr", async () => {
    useSettings({ autoMoveToNext: false });
    seed([TARGET]);
    await act(() => collectionSession.jumpTo(source, 0));
    const place = useAthkarCollectionSession.getState().places;
    await renderFocus(source);

    expect(screen.getAllByText(words[0]).length).toBeGreaterThan(0);
    expect(useAthkarCollectionSession.getState().places).toEqual(place);
  });

  test("every control is named and has a full target", async () => {
    await renderReader(source, title);
    expect(controlProblems()).toEqual([]);
  });

  test("a load that fails says so, and Retry loads the collection", async () => {
    const user = userEvent.setup();
    mockReadsFail = true;
    unload();
    await renderReader(source, title);

    await waitFor(() => expect(loadError()).toBeOnTheScreen());
    mockReadsFail = false;
    await user.press(retry());

    await waitFor(() => expect(loadError()).toBeNull());
    expect(screen.getAllByText(words[0]).length).toBeGreaterThan(0);
  });

  test("a new day that fails to load says so, not the last day's counts", async () => {
    const user = userEvent.setup();
    seed(ALL_DONE, PAST_DAY);
    mockReadsFail = true;
    await renderReader(source, title);

    await waitFor(() => expect(loadError()).toBeOnTheScreen());
    expect(screen.queryByTestId(SESSION_DONE_ID)).toBeNull();
    mockReadsFail = false;
    await user.press(retry());

    await waitFor(() => expect(loadError()).toBeNull());
    expect(screen.queryByTestId(SESSION_DONE_ID)).toBeNull();
    expect(screen.getAllByText(words[0]).length).toBeGreaterThan(0);
  });

  test("Focus on a load that fails says so, and Retry loads the collection", async () => {
    const user = userEvent.setup();
    mockReadsFail = true;
    unload();
    await renderFocus(source);

    await waitFor(() => expect(loadError()).toBeOnTheScreen());
    mockReadsFail = false;
    await user.press(retry());

    await waitFor(() => expect(loadError()).toBeNull());
    expect(screen.getAllByText(words[0]).length).toBeGreaterThan(0);
  });
});

describe("a saved topic's edit sheet", () => {
  const openSheet = async () => {
    const user = userEvent.setup();
    await renderReader(HISN, TOPIC.titleEn);
    await user.press(screen.getByRole("button", { name: t("athkar.collection.edit") }));
    return user;
  };
  const rows = () => screen.queryAllByTestId(COLLECTION_EDIT_PART.ROW);

  test("lists the topic's dhikr", async () => {
    await openSheet();
    expect(screen.getByText(t("athkar.collection.edit"))).toBeOnTheScreen();
    expect(rows()).toHaveLength(HISN_WORDS.length);
  });

  test("a row names its dhikr as the session's list does", async () => {
    await openSheet();
    expect(rows()[0]).toHaveTextContent("meaning 1");
    expect(rows()[0]).toHaveProp("accessibilityLabel", "meaning 1");
  });

  test("a row's remove control takes that dhikr out of the collection", async () => {
    const user = await openSheet();
    await user.press(
      screen.getByRole("button", { name: t("a11y.athkar.removeDhikr", { number: 2 }) })
    );

    await waitFor(() => expect(rows()).toHaveLength(HISN_WORDS.length - 1));
    expect(rows().map((row) => row.props.accessibilityLabel)).toEqual(["meaning 1", "meaning 3"]);
  });

  test("removing a dhikr before the place keeps the place on its dhikr", async () => {
    // Each dhikr's count tells the place apart under the test look.
    seed([0, 1, 0]);
    mockDay = { [hisnId(1)]: 1 };
    useLook(TEST_LOOK_ID);
    await act(() => collectionSession.jumpTo(HISN, 1));
    const user = await openSheet();
    // The reader sits under the open sheet.
    const count = () => screen.getByTestId(TEST_LOOK_PART.COUNT, { includeHiddenElements: true });
    expect(count()).toHaveTextContent("1");

    await user.press(
      screen.getByRole("button", { name: t("a11y.athkar.removeDhikr", { number: 1 }) })
    );

    await waitFor(() => expect(rows()).toHaveLength(HISN_WORDS.length - 1));
    expect(count()).toHaveTextContent("1");
  });

  test.each([
    ["is not written", () => (mockRemoveLands = false)],
    ["throws", () => (mockRemoveThrows = true)],
  ])("a remove that %s says so and keeps the dhikr", async (_, fail) => {
    fail();
    const user = await openSheet();
    await user.press(
      screen.getByRole("button", { name: t("a11y.athkar.removeDhikr", { number: 2 }) })
    );

    await waitFor(() =>
      expect(MessageToast.showError).toHaveBeenCalledWith(t("athkar.collection.removeFailed"))
    );
    expect(rows()).toHaveLength(HISN_WORDS.length);
  });

  test("a row opens the dhikr with how it is said and what it means", async () => {
    const user = await openSheet();
    await user.press(rows()[1]);

    expect(screen.getByTestId(COLLECTION_EDIT_PART.DETAIL)).toBeOnTheScreen();
    expect(screen.getByText("said 2")).toBeOnTheScreen();
    expect(screen.getByText("meaning 2")).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: t("common.back") }));
    expect(screen.queryByTestId(COLLECTION_EDIT_PART.DETAIL)).toBeNull();
  });
});

test("a custom group's action opens its editor", async () => {
  const user = userEvent.setup();
  await renderReader(CUSTOM, GROUP.title);
  await user.press(screen.getByRole("button", { name: t("athkar.collection.edit") }));
  expect(mockPush).toHaveBeenCalledWith(customAthkarEditHref(GROUP.id));
});

test("Focus on a collection that is gone says it could not load, under the way out", async () => {
  useCustomAthkarStore.setState({ groups: [], items: [], progress: [] });
  await renderFocus(CUSTOM);

  expect(screen.getByRole("button", { name: t("a11y.athkar.focus.close") })).toBeOnTheScreen();
  expect(screen.getByText(t("athkar.session.loadError.title"))).toBeOnTheScreen();
  expect(screen.queryByTestId(SESSION_DONE_ID)).toBeNull();
});

const turned = ({ width, height }: { width: number; height: number }) => ({
  width: height,
  height: width,
});
const SESSION_WINDOWS = [
  { ...WINDOWS.phone, paired: false },
  { ...WINDOWS.duoInner, paired: false },
  { ...turned(WINDOWS.duoInner), paired: true },
  { ...WINDOWS.ipad11, paired: true },
  { ...turned(WINDOWS.ipad11), paired: true },
  { ...WINDOWS.ipad11Half, paired: false },
  { ...WINDOWS.ipad13Half, paired: false },
  { ...WINDOWS.freeForm, paired: true },
];

/** The place control of each look. */
const POSITION = {
  [ATHKAR_LOOK.CLASSIC]: CLASSIC_READER_PART.POSITION,
  [ATHKAR_LOOK.HORIZON]: HORIZON_READER_PART.POSITION,
  [ATHKAR_LOOK.SUBHA]: SUBHA_READER_PART.POSITION,
};

const TAB_LIST = "tab-bar-list";
const TabList = ({ children }: Omit<ScrollViewProps, "onScroll">) => (
  <View testID={TAB_LIST}>{children}</View>
);
/** A tab under the status bar: its lists fade there and fold the tab bar. */
const OnATab = ({ children }: { children: ReactNode }) => {
  const progress = useSharedValue(0);
  const collapsed = useSharedValue(false);
  const restUntil = useSharedValue(0);
  const enabled = useSharedValue(true);
  const reduced = useSharedValue(false);
  const scroll = { progress, collapsed, restUntil, enabled, reduced, ScrollView: TabList };
  return (
    <UnderStatusBarContext value={24}>
      <TabBarScrollContext value={scroll}>{children}</TabBarScrollContext>
    </UnderStatusBarContext>
  );
};

/** Watches every scroll view's moves; each call's `this` is the view that moved. */
const watchScrolls = () =>
  jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => {});

describe("the session list beside the reader", () => {
  let scrollTo: ReturnType<typeof watchScrolls>;
  beforeEach(() => {
    scrollTo = watchScrolls();
  });
  afterEach(async () => {
    scrollTo.mockRestore();
    await setWindow(PHONE);
  });
  /** Where the pane's list was moved to, in order. */
  const listMoves = () =>
    scrollTo.mock.calls.filter(
      (_, i) => scrollTo.mock.contexts[i].props.testID === SESSION_READER_PART.LIST
    );
  const layOutRow = (index: number, y: number) =>
    fireEvent(
      within(screen.getByTestId(PANE_PART.END)).getAllByTestId(SESSION_LIST_PART.ROW)[index],
      "layout",
      { nativeEvent: { layout: { x: 0, y, width: 400, height: SESSION_LIST_ROW_MIN_HEIGHT } } }
    );

  test("the list scrolls on its own: no status-bar fade, and the tab bar stays", async () => {
    useLook(TEST_LOOK_ID);
    await setWindow(WINDOWS.freeForm);
    await renderWithTheme(
      <SkyBackground>
        <OnATab>
          <CollectionSessionScreen source={HISN} title={TOPIC.titleEn} onBack={mockOnBack} />
        </OnATab>
      </SkyBackground>
    );
    const end = screen.getByTestId(PANE_PART.END);

    expect(within(end).getAllByTestId(SESSION_LIST_PART.ROW)).toHaveLength(HISN_WORDS.length);
    expect(within(end).queryByTestId(SKY_PART.STATUS_BAR_MASK)).toBeNull();
    expect(within(end).queryByTestId(TAB_LIST)).toBeNull();
    expect(within(end).getByTestId(SESSION_READER_PART.LIST).type).toBe("RCTScrollView");
  });

  test("the list opens at the current dhikr and keeps its place across a fold", async () => {
    useLook(TEST_LOOK_ID);
    seed([TARGET, TARGET]);
    await setWindow(WINDOWS.freeForm);
    await renderReader(HISN, TOPIC.titleEn);
    const ROW_Y = 300;
    const opensAt = ROW_Y - SESSION_LIST_LEAD_ROWS * SESSION_LIST_ROW_MIN_HEIGHT;

    await layOutRow(2, ROW_Y);
    expect(listMoves()).toEqual([[{ y: opensAt, animated: false }]]);

    const SCROLLED = 120;
    await fireEvent(screen.getByTestId(SESSION_READER_PART.LIST), "momentumScrollEnd", {
      nativeEvent: { contentOffset: { x: 0, y: SCROLLED } },
    });
    await setWindow(PHONE);
    await setWindow(WINDOWS.freeForm);
    await fireEvent(screen.getByTestId(SESSION_READER_PART.LIST), "contentSizeChange", 400, 900);
    await layOutRow(2, ROW_Y);

    expect(listMoves().at(-1)).toEqual([{ y: SCROLLED, animated: false }]);
    expect(listMoves()).toHaveLength(2);
  });

  test.each(LOOKS)("the %s look keeps its place control across a fold", async (look) => {
    useLook(look);
    await renderReader(HISN, TOPIC.titleEn);
    const before = screen.getByTestId(POSITION[look]);
    const label = before.props.accessibilityLabel;
    expect(label).toBeDefined();
    expect(before).toHaveProp("accessibilityHint", t("a11y.athkar.sessionListHint"));

    await setWindow(WINDOWS.freeForm);
    const beside = screen.getByTestId(POSITION[look]);
    expect(beside).toBe(before);
    // Beside its list the place is read, not offered as a button.
    expect(beside).not.toHaveProp("role", "button");
    expect(beside.props.accessibilityHint).toBeUndefined();
    expect(beside).toHaveProp("accessibilityLabel", label);
  });

  test("the list's name is a header in the pane", async () => {
    useLook(TEST_LOOK_ID);
    await setWindow(WINDOWS.freeForm);
    await renderReader(HISN, TOPIC.titleEn);
    expect(
      within(screen.getByTestId(PANE_PART.END)).getByRole("header", { name: TOPIC.titleEn })
    ).toBeOnTheScreen();
  });

  test.each(LOOKS)("the %s look follows the pane rule on every window", async (look) => {
    useLook(look);
    await renderReader(HISN, TOPIC.titleEn);
    for (const { width, height, paired } of SESSION_WINDOWS) {
      await setWindow({ width, height });
      const end = screen.queryByTestId(PANE_PART.END);
      if (paired) {
        expect(end).toBeOnTheScreen();
        expect(screen.getAllByTestId(SESSION_LIST_PART.ROW)).toHaveLength(HISN_WORDS.length);
      } else {
        expect(end).toBeNull();
        expect(screen.queryAllByTestId(SESSION_LIST_PART.ROW)).toHaveLength(0);
      }
    }
  });

  test("a phone opens the sheet and closes it after jumping", async () => {
    useLook(ATHKAR_LOOK.HORIZON);
    const user = userEvent.setup();
    await renderReader(HISN, TOPIC.titleEn);
    await user.press(screen.getByTestId(HORIZON_READER_PART.POSITION));
    await user.press(screen.getAllByTestId(SESSION_LIST_PART.ROW)[1]);
    await waitFor(() => expect(screen.queryAllByTestId(SESSION_LIST_PART.ROW)).toHaveLength(0));
    expect(screen.getByText(HISN_WORDS[1])).toBeOnTheScreen();
  });

  test("a row jumps and the count and selection survive a fold", async () => {
    useLook(TEST_LOOK_ID);
    const user = userEvent.setup();
    await renderReader(HISN, TOPIC.titleEn);
    await setWindow(WINDOWS.freeForm);
    const rows = () => screen.getAllByTestId(SESSION_LIST_PART.ROW);
    await user.press(rows()[1]);
    expect(rows()[1]).toHaveProp("accessibilityState", expect.objectContaining({ selected: true }));
    await user.press(screen.getByTestId(TEST_LOOK_PART.READER));

    await setWindow(PHONE);
    expect(screen.getByTestId(TEST_LOOK_PART.COUNT)).toHaveTextContent("1");
    await setWindow(WINDOWS.freeForm);
    expect(screen.getByTestId(TEST_LOOK_PART.COUNT)).toHaveTextContent("1");
    expect(rows()[1]).toHaveProp("accessibilityState", expect.objectContaining({ selected: true }));
  });
});

describe.each([AppDirection.LTR, AppDirection.RTL])(
  "the reader on every window, %s",
  (direction) => {
    /** The page's side padding, inside the column. */
    const PAD = 16;
    /** The widest part each look draws. */
    const WIDEST = {
      [ATHKAR_LOOK.CLASSIC]: CLASSIC_READER_PART.HERO,
      [ATHKAR_LOOK.HORIZON]: HORIZON_READER_PART.NEXT,
      [ATHKAR_LOOK.SUBHA]: SUBHA_SLAB_PART.SURFACE,
    };
    /** From the column's edge to the dhikr's own lines, in each look. */
    const TEXT_EDGE = {
      [ATHKAR_LOOK.CLASSIC]: PAD + 16,
      [ATHKAR_LOOK.HORIZON]: PAD + 8,
      [ATHKAR_LOOK.SUBHA]: PAD + 30,
    };
    /** The parts of each look a finger drags or taps. */
    const LISTENS = {
      [ATHKAR_LOOK.CLASSIC]: [READER_PAGE_PART.SCROLL, CLASSIC_READER_PART.TEXT_SCROLL],
      [ATHKAR_LOOK.HORIZON]: [
        READER_PAGE_PART.SCROLL,
        HORIZON_READER_PART.TEXT_SCROLL,
        HORIZON_READER_PART.TEXT,
      ],
      [ATHKAR_LOOK.SUBHA]: [
        READER_PAGE_PART.SCROLL,
        SUBHA_READER_PART.SCROLL,
        SUBHA_READER_PART.TEXT,
      ],
    };
    const isRTL = direction === AppDirection.RTL;

    const layOut = async (window: { width: number; height: number }) => {
      await setWindow(window);
      return layOutHost(screen.container, {
        width: window.width,
        direction,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
    };
    const render = () => renderReader(HISN, TOPIC.titleEn, isRTL);
    const readerSpan = (
      window: { width: number; height: number },
      cap = window.width,
      edge = 0,
      paired = true
    ) => {
      const textScale = TEXT_SIZE_MULTIPLIERS[usePreferencesStore.getState().textSize];
      const layout = paneLayout({ width: window.width, insets: { left: 0, right: 0 }, textScale });
      if (!paired || layout.panes === PANES.ONE) return cappedSpan(window, cap, edge);
      const span = cappedSpan({ ...window, width: layout.start }, cap, edge);
      const offset = isRTL ? window.width - layout.lead - layout.start : layout.lead;
      return { left: span.left + offset, width: span.width };
    };
    /** Every row's span of one part, named by its window. */
    const spansOf = async (part: () => ReturnType<typeof screen.getByTestId>) => {
      const spans = [];
      for (const window of WINDOW_ROWS) {
        const layout = await layOut(window);
        spans.push({ ...window, span: layout.span(part()) });
      }
      return spans;
    };

    afterEach(async () => {
      await setWindow(PHONE);
      await act(() => usePreferencesStore.setState({ textSize: TextSize.DEFAULT }));
    });

    const WORN = [ATHKAR_LOOK.CLASSIC, ATHKAR_LOOK.HORIZON, ATHKAR_LOOK.SUBHA].flatMap((look) =>
      [TextSize.DEFAULT, TextSize.MAX].map((textSize) => ({ look, textSize }))
    );
    test.each(WORN)(
      "the $look look keeps the column at the $textSize text size",
      async ({ look, textSize }) => {
        useLook(look);
        await act(() => usePreferencesStore.setState({ textSize }));
        await render();

        expect(await spansOf(() => screen.getByTestId(WIDEST[look]))).toEqual(
          WINDOW_ROWS.map((window) => ({
            ...window,
            span: readerSpan(window, EXPANDED_WIDTH.COLUMN - 2 * PAD, PAD),
          }))
        );
      }
    );

    test.each(LOOKS)("the %s look keeps the dhikr in the column", async (look) => {
      useLook(look);
      await render();
      const edge = TEXT_EDGE[look];

      expect(
        await spansOf(
          () => within(screen.getByTestId(PANE_PART.START)).getByText(HISN_WORDS[0]).parent!
        )
      ).toEqual(
        WINDOW_ROWS.map((window) => ({
          ...window,
          span: readerSpan(window, EXPANDED_WIDTH.COLUMN - 2 * edge, edge),
        }))
      );
    });

    test("the sun dims behind the reader's column, in the reader's pane", async () => {
      useLook(ATHKAR_LOOK.CLASSIC);
      await render();

      expect(await spansOf(() => screen.getByTestId(SESSION_READER_PART.SKY))).toEqual(
        WINDOW_ROWS.map((window) => ({
          ...window,
          span: readerSpan(window, EXPANDED_WIDTH.COLUMN),
        }))
      );
    });

    // The margins beside the column scroll and count as the text does.
    test.each(LOOKS.flatMap((look) => LISTENS[look].map((part) => ({ look, part }))))(
      "in the $look look, $part takes a touch across the reader pane",
      async ({ look, part }) => {
        useLook(look);
        await render();

        expect(await spansOf(() => screen.getByTestId(part))).toEqual(
          WINDOW_ROWS.map((window) => ({ ...window, span: readerSpan(window) }))
        );
      }
    );

    test("a finished session keeps the column", async () => {
      seed(ALL_DONE);
      await render();

      expect(await spansOf(() => screen.getByTestId(SESSION_DONE_ID))).toEqual(
        WINDOW_ROWS.map((window) => ({
          ...window,
          span: readerSpan(window, EXPANDED_WIDTH.COLUMN - 2 * PAD, PAD),
        }))
      );
    });

    test("a collection that did not load keeps its notice in the column", async () => {
      mockReadsFail = true;
      useMyAthkarStore.setState({ isInitialized: false });
      await render();
      await waitFor(() => expect(loadError()).toBeOnTheScreen());

      expect(await spansOf(() => screen.getByTestId(STATE_PANEL_ROOT_ID))).toEqual(
        WINDOW_ROWS.map((window) => ({
          ...window,
          span: readerSpan(window, EXPANDED_WIDTH.COLUMN - 2 * PAD, PAD, false),
        }))
      );
    });

    // The ring is a target for a thumb: a wider window gives it no more size.
    test("the count ring keeps its size, centred", async () => {
      useLook(ATHKAR_LOOK.CLASSIC);
      await render();
      const ring = () => screen.getByRole("button", { name: t("a11y.athkar.addCount") });
      const phone = (await layOut(PHONE)).span(ring());

      expect(await spansOf(ring)).toEqual(
        WINDOW_ROWS.map((window) => ({ ...window, span: readerSpan(window, phone.width) }))
      );
    });

    // The bar is window chrome, so the way back stays at the window's start edge.
    test("the bar's way back stays at the window's edge", async () => {
      await render();
      const back = () =>
        screen.getByRole("button", { name: t("a11y.backTo", { screen: t("athkar.myAthkar") }) });
      const { left, width } = (await layOut(PHONE)).span(back());
      const edge = isRTL ? PHONE.width - left - width : left;

      expect(await spansOf(back)).toEqual(
        WINDOW_ROWS.map((window) => ({
          ...window,
          span: { left: isRTL ? window.width - edge - width : edge, width },
        }))
      );
    });
  }
);
