/* eslint-disable import/first -- imports follow the jest.mock calls they need */
jest.mock("@/services/widgetSnapshot", () => ({ syncWidgetSnapshot: jest.fn(async () => {}) }));
jest.mock("@/services/athkar-db", () => ({ AthkarDB: {} }));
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

import { ATHKAR_PRESET } from "@/constants/Screenshot";
import { act, renderHook } from "@testing-library/react-native";
import { useAthkarLandingScreenshotSeed } from "@/components/athkar/useAthkarScreenshotSeed";
import { ATHKAR_TYPE } from "@/constants/Athkar";
import { DEFAULT_ATHKAR_DATA } from "@/constants/AthkarData";
import { getPreset } from "@/screenshot-mode/presets";
import { SHORT_DHIKR } from "@/screenshot-mode/presets/athkar";
import { useAthkarStore } from "@/stores/athkar";
import { useScreenshotStore } from "@/stores/screenshotStore";
import { AppLocale } from "@/enums/app";

const SEED_NAME = "morning-3-of-10";
const SEED = getPreset("athkar", SEED_NAME);

const MORNING = Array.from({ length: 12 }, (_, index) => ({
  id: `${index + 1}-morning`,
  title: "",
  text: "",
  count: 1,
  type: ATHKAR_TYPE.MORNING,
  order: index + 1,
}));

const EMPTY_STREAK = {
  currentStreak: 0,
  longestStreak: 0,
  lastCompletedDate: null,
  isPaused: false,
  toleranceDays: 0,
};

const done = () => useAthkarStore.getState().currentProgress.filter((p) => p.completed).length;

describe("useAthkarLandingScreenshotSeed", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    useAthkarStore.setState({ morningAthkarList: MORNING, currentProgress: [] });
    useScreenshotStore.getState().setShot({
      screen: "athkar",
      locale: AppLocale.EN,
      seed: SEED_NAME,
      payload: SEED ?? {},
    });
  });
  afterEach(() => {
    jest.useRealTimers();
    useScreenshotStore.getState().reset();
  });

  it("shows the seeded progress and streak", async () => {
    await renderHook(() => useAthkarLandingScreenshotSeed());

    expect(useAthkarStore.getState().morningAthkarList).toHaveLength(SEED?.progress.total ?? 0);
    expect(done()).toBe(SEED?.progress.completed);
    expect(useAthkarStore.getState().streak.currentStreak).toBeGreaterThan(0);
  });

  // The session reads today's progress from the database after the screen mounts.
  it("keeps the seed after the session reloads from the database", async () => {
    await renderHook(() => useAthkarLandingScreenshotSeed());
    await act(() => jest.advanceTimersByTime(5000));

    await act(() =>
      useAthkarStore.setState({
        morningAthkarList: MORNING,
        currentProgress: [],
        streak: EMPTY_STREAK,
      })
    );

    expect(useAthkarStore.getState().morningAthkarList).toHaveLength(SEED?.progress.total ?? 0);
    expect(done()).toBe(SEED?.progress.completed);
    expect(useAthkarStore.getState().streak.currentStreak).toBeGreaterThan(0);
  });
});

describe("the short-first Athkar preset", () => {
  const SHORT = `athkar.items.${SHORT_DHIKR}`;
  const seed = getPreset("athkar", ATHKAR_PRESET.MORNING_3_OF_10_SHORT_FIRST);

  beforeEach(() => {
    const list = MORNING.map((item, index) => (index === 10 ? { ...item, text: SHORT } : item));
    useAthkarStore.setState({
      morningAthkarList: list,
      currentProgress: [],
      currentAthkarIndex: 0,
    });
    useScreenshotStore.getState().setShot({
      screen: "athkar",
      locale: AppLocale.EN,
      seed: ATHKAR_PRESET.MORNING_3_OF_10_SHORT_FIRST,
      payload: seed ?? {},
    });
  });
  afterEach(() => useScreenshotStore.getState().reset());

  it("opens the session on the short dhikr, after the ones already done", async () => {
    await renderHook(() => useAthkarLandingScreenshotSeed());

    const { morningAthkarList, currentAthkarIndex } = useAthkarStore.getState();
    expect(morningAthkarList).toHaveLength(10);
    expect(currentAthkarIndex).toBe(3);
    expect(morningAthkarList[3].text).toBe(SHORT);
    expect(done()).toBe(3);
  });

  // A renamed key would otherwise capture another dhikr and report success.
  it("leaves the shot unready when the list has no such dhikr", async () => {
    useAthkarStore.setState({ morningAthkarList: MORNING });
    jest.spyOn(console, "error").mockImplementation(() => {});
    await renderHook(() => useAthkarLandingScreenshotSeed());

    expect(useScreenshotStore.getState().screen).toBeNull();
    expect(useAthkarStore.getState().morningAthkarList).toBe(MORNING);
  });
});

describe("the Athkar presets", () => {
  it("each open on a dhikr their period's list holds", () => {
    for (const name of Object.values(ATHKAR_PRESET)) {
      const preset = getPreset("athkar", name);
      if (preset?.first === undefined) continue;
      const type = preset.period === "evening" ? ATHKAR_TYPE.EVENING : ATHKAR_TYPE.MORNING;
      const held = DEFAULT_ATHKAR_DATA.some(
        (item) =>
          item.text === `athkar.items.${preset.first}` &&
          (item.type === type || item.type === ATHKAR_TYPE.ALL)
      );
      expect({ name, held }).toEqual({ name, held: true });
    }
  });
});

describe("the mid-count Athkar preset", () => {
  const SHORT = `athkar.items.${SHORT_DHIKR}`;
  const seed = getPreset("athkar", ATHKAR_PRESET.MORNING_34_OF_100);

  beforeEach(() => {
    const list = MORNING.map((item, index) => {
      if (index === 10) return { ...item, text: SHORT, count: 100 };
      return index === 1 ? { ...item, count: 9 } : item;
    });
    useAthkarStore.setState({
      morningAthkarList: list,
      currentProgress: [],
      currentAthkarIndex: 0,
    });
    useScreenshotStore.getState().setShot({
      screen: "athkar",
      locale: AppLocale.EN,
      seed: ATHKAR_PRESET.MORNING_34_OF_100,
      payload: seed ?? {},
    });
  });
  afterEach(() => useScreenshotStore.getState().reset());

  it("stands on the short dhikr part way through its hundred", async () => {
    await renderHook(() => useAthkarLandingScreenshotSeed());

    const { morningAthkarList, currentProgress, currentAthkarIndex } = useAthkarStore.getState();
    const open = morningAthkarList[currentAthkarIndex];
    expect(open.text).toBe(SHORT);
    expect(currentProgress.find((entry) => entry.athkarId === open.id)).toEqual({
      athkarId: open.id,
      currentCount: 34,
      totalCount: 100,
      completed: false,
    });
    expect(done()).toBe(3);
  });

  it("counts each done dhikr in full, so the reader marks it done", async () => {
    await renderHook(() => useAthkarLandingScreenshotSeed());

    const { morningAthkarList, currentProgress } = useAthkarStore.getState();
    const nine = morningAthkarList.find((item) => item.count === 9);
    expect(currentProgress.find((entry) => entry.athkarId === nine?.id)).toEqual({
      athkarId: nine?.id,
      currentCount: 9,
      totalCount: 9,
      completed: true,
    });
  });
});

describe("the evening mid-count Athkar preset", () => {
  const SHORT = `athkar.items.${SHORT_DHIKR}`;
  const seed = getPreset("athkar", ATHKAR_PRESET.EVENING_34_OF_100);
  const EVENING = MORNING.map((item, index) => ({
    ...item,
    id: `${index + 1}-evening`,
    type: ATHKAR_TYPE.EVENING,
    ...(index === 10 ? { text: SHORT, count: 100 } : {}),
  }));

  beforeEach(() => {
    useAthkarStore.setState({
      morningAthkarList: MORNING,
      eveningAthkarList: EVENING,
      currentProgress: [],
      currentAthkarIndex: 0,
    });
    useScreenshotStore.getState().setShot({
      screen: "athkar",
      locale: AppLocale.EN,
      seed: ATHKAR_PRESET.EVENING_34_OF_100,
      payload: seed ?? {},
    });
  });
  afterEach(() => useScreenshotStore.getState().reset());

  it("stands on the short dhikr in the evening list", async () => {
    await renderHook(() => useAthkarLandingScreenshotSeed());

    const state = useAthkarStore.getState();
    const open = state.eveningAthkarList[state.currentAthkarIndex];
    expect(state.currentType).toBe(ATHKAR_TYPE.EVENING);
    expect(open.text).toBe(SHORT);
    expect(state.currentProgress.find((entry) => entry.athkarId === open.id)).toMatchObject({
      currentCount: 34,
      totalCount: 100,
    });
    expect(state.morningAthkarList).toBe(MORNING);
    expect(done()).toBe(3);
  });
});
