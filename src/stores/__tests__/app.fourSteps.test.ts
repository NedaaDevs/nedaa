// Records older builds left, read with the four-step flow on.
import { ONBOARDING_PATH, ONBOARDING_STEP as S } from "@/constants/Onboarding";
import { UPGRADE_PATH_STATE } from "@/constants/UpgradePath";
import { ALL_WHATS_NEW_IDS, WhatsNewId } from "@/constants/WhatsNew";
import { AppDirection, AppLocale, AppMode } from "@/enums/app";
import { useAppStore } from "@/stores/app";
import { onboardingPathFor } from "@/utils/onboardingPath";

const mockSaved = new Map<string, string>();
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((key: string) => Promise.resolve(mockSaved.get(key) ?? null)),
    setItem: jest.fn((key: string, value: string) => {
      mockSaved.set(key, value);
      return Promise.resolve();
    }),
    removeItem: jest.fn((key: string) => {
      mockSaved.delete(key);
      return Promise.resolve();
    }),
  },
}));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const STORAGE_KEY = useAppStore.persist.getOptions().name ?? "";

/** Everything a 2.x build persists: no saved step, no upgrade path. */
const RECORD_2X = {
  isFirstRun: false,
  locale: AppLocale.AR,
  mode: AppMode.DARK,
  direction: AppDirection.RTL,
  dismissedFeatureCards: [WhatsNewId.IMPORTANT_DAYS],
  hijriDaysOffset: -1,
};
/** The same person after a build with the longer flow has run. */
const RECORD_V3 = { ...RECORD_2X, onboardingStep: null, upgradePath: UPGRADE_PATH_STATE.PENDING };

const rehydrateWith = async (state: Record<string, unknown>) => {
  mockSaved.set(STORAGE_KEY, JSON.stringify({ state, version: 0 }));
  await useAppStore.persist.rehydrate();
  return useAppStore.getState();
};
/** A cold start: the disk as it was left, the memory at its defaults. */
const restart = async () => {
  await settle();
  const onDisk = mockSaved.get(STORAGE_KEY);
  if (onDisk === undefined) throw new Error("nothing was saved before the restart");
  useAppStore.setState(useAppStore.getInitialState());
  await settle();
  mockSaved.set(STORAGE_KEY, onDisk);
  await useAppStore.persist.rehydrate();
  return useAppStore.getState();
};
const opens = () => {
  const { isFirstRun, upgradePath } = useAppStore.getState();
  return onboardingPathFor({
    isFirstRun,
    upgradePath,
    launchedByAlert: false,
    alarmScreenSeen: false,
  });
};

beforeEach(() => {
  mockSaved.clear();
  useAppStore.setState(useAppStore.getInitialState());
});

describe("a full 2.x record", () => {
  it("opens the upgrade path and keeps every stored choice", async () => {
    const state = await rehydrateWith(RECORD_2X);

    expect(opens()).toBe(ONBOARDING_PATH.UPGRADE);
    expect(state).toMatchObject(RECORD_2X);
    expect(state.onboardingStep).toBeNull();
  });

  it("opens the path again after a close half-way, and not once it is done", async () => {
    await rehydrateWith(RECORD_2X);
    useAppStore.getState().markUpgradeShown();
    useAppStore.getState().setOnboardingStep(S.READER);
    await restart();
    expect(opens()).toBe(ONBOARDING_PATH.UPGRADE);

    useAppStore.getState().setUpgradePath(UPGRADE_PATH_STATE.DONE);
    await restart();

    expect(opens()).toBeNull();
  });
});

describe("a record from the longer flow", () => {
  // This path has no Later and no card on Today to come back from.
  it.each([UPGRADE_PATH_STATE.PENDING, "later", "resumed"])(
    "opens the path for an upgrader who stood at %s",
    async (upgradePath) => {
      const state = await rehydrateWith({ ...RECORD_V3, upgradePath });

      expect(state.upgradePath).toBe(UPGRADE_PATH_STATE.PENDING);
      expect(opens()).toBe(ONBOARDING_PATH.UPGRADE);
    }
  );

  it("opens nothing for a person who finished", async () => {
    await rehydrateWith({ ...RECORD_V3, upgradePath: UPGRADE_PATH_STATE.DONE });

    expect(opens()).toBeNull();
  });

  it("keeps the step a first run stopped at, for the flow to resume from", async () => {
    const state = await rehydrateWith({ ...RECORD_V3, isFirstRun: true, onboardingStep: S.TIMES });

    expect(opens()).toBe(ONBOARDING_PATH.FIRST_RUN);
    expect(state.onboardingStep).toBe(S.TIMES);
  });

  it("resumes the longer flow's step at the step that took it over", async () => {
    const state = await rehydrateWith({
      ...RECORD_V3,
      isFirstRun: true,
      onboardingStep: "textSize",
    });

    expect(opens()).toBe(ONBOARDING_PATH.FIRST_RUN);
    expect(state.onboardingStep).toBe(S.CITY);
  });
});

describe("the counted steps of a first run", () => {
  const COUNTED = [S.CITY, S.TIMES, S.ALERTS];

  it("are kept over a restart half-way", async () => {
    useAppStore.getState().setOnboardingCounted(COUNTED);

    expect((await restart()).onboardingCounted).toEqual(COUNTED);
  });

  it.each([
    ["a 2.x record", RECORD_2X],
    ["a record from the longer flow", { ...RECORD_V3, isFirstRun: true, onboardingStep: S.CITY }],
  ])("are none in %s, and the rest loads", async (_, record) => {
    const state = await rehydrateWith(record);

    expect(state.onboardingCounted).toBeNull();
    expect(state).toMatchObject(record);
  });

  it.each<[string, unknown, unknown]>([
    ["drop a step this build does not know", [S.CITY, "gone"], [S.CITY]],
    ["are none when no saved step is known", ["gone"], null],
    ["are none when the saved value is not a list", 4, null],
  ])("%s", async (_, onboardingCounted, expected) => {
    const state = await rehydrateWith({ ...RECORD_V3, onboardingCounted });

    expect(state.onboardingCounted).toEqual(expected);
  });

  it.each<[string, () => void]>([
    ["the first run ends", () => useAppStore.getState().setIsFirstRun(false)],
    ["the first run starts again", () => useAppStore.getState().restartOnboarding()],
  ])("are cleared when %s", (_, act) => {
    useAppStore.getState().setOnboardingCounted(COUNTED);

    act();

    expect(useAppStore.getState().onboardingCounted).toBeNull();
  });

  // A build that knows another version number would drop the whole record.
  it("leave the record's version and its other fields as an older build reads them", async () => {
    await rehydrateWith(RECORD_V3);
    useAppStore.getState().setOnboardingCounted(COUNTED);
    await settle();

    const { state, version } = JSON.parse(mockSaved.get(STORAGE_KEY) ?? "");

    expect(version).toBe(0);
    expect(state).toEqual({ ...RECORD_V3, onboardingCounted: COUNTED });
  });
});

describe("a first run", () => {
  it("keeps its step over a restart half-way, and stays a first run", async () => {
    useAppStore.getState().setOnboardingStep(S.ALERTS);

    const state = await restart();

    expect(state.onboardingStep).toBe(S.ALERTS);
    expect(opens()).toBe(ONBOARDING_PATH.FIRST_RUN);
  });

  it("once done, never opens the upgrade path", async () => {
    useAppStore.getState().setOnboardingStep(S.ALARMS);
    useAppStore.getState().setIsFirstRun(false);

    const state = await restart();

    expect(opens()).toBeNull();
    expect(state.onboardingStep).toBeNull();
    expect(state.dismissedFeatureCards).toEqual(expect.arrayContaining([...ALL_WHATS_NEW_IDS]));
  });
});

// The path has no text size page, so What's New still has to offer it.
it("showing the upgrade path leaves the text size offer unseen", () => {
  useAppStore.setState({ dismissedFeatureCards: [WhatsNewId.IMPORTANT_DAYS] });

  useAppStore.getState().markUpgradeShown();

  expect(useAppStore.getState().upgradeShownThisLaunch).toBe(true);
  expect(useAppStore.getState().dismissedFeatureCards).toEqual([WhatsNewId.IMPORTANT_DAYS]);
});
