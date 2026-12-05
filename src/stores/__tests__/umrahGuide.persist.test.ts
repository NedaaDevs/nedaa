import { MIQAT_ID, UMRAH_STAGE } from "@/enums/umrah";
import { UMRAH_GUIDE_STORAGE, useUmrahGuideStore } from "@/stores/umrahGuide";
import { memoryKv, resetMemoryKv } from "@/test-helpers/memoryKvStore";
import { noLaps } from "@/utils/umrahLaps";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
jest.mock("@/services/umrah-db", () => ({ UmrahDB: {} }));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

const KEY = UMRAH_GUIDE_STORAGE.KEY;

/** An Umrah as version 0 stored it: one start time, no visits. */
const storeV0 = (currentStageIndex: number) =>
  memoryKv.set(
    KEY,
    JSON.stringify({
      version: 0,
      state: {
        activeProgress: {
          currentStageIndex,
          currentStepIndex: 1,
          completedStages: [UMRAH_STAGE.IHRAM],
          checklistState: {},
          startedAt: "2026-11-23T18:10:00.000Z",
          updatedAt: "2026-11-23T18:40:00.000Z",
        },
        selectedGender: null,
        hasSeenFlipHint: true,
        preChecklist: {},
      },
    })
  );

// A day after the stored Umrah's last step.
beforeEach(() => {
  resetMemoryKv();
  jest.useFakeTimers().setSystemTime(new Date("2026-11-24T12:00:00Z"));
});

afterEach(() => {
  jest.useRealTimers();
});

describe("umrah guide storage", () => {
  it("keeps an Umrah under way at the update, timed as one total", async () => {
    storeV0(1);
    await useUmrahGuideStore.persist.rehydrate();
    expect(useUmrahGuideStore.getState().activeProgress).toEqual({
      currentStageIndex: 1,
      currentStepIndex: 1,
      completedStages: [UMRAH_STAGE.IHRAM],
      checklistState: {},
      visits: [],
      openVisit: null,
      legacyStartedAt: "2026-11-23T18:10:00.000Z",
      laps: noLaps(),
      updatedAt: "2026-11-23T18:40:00.000Z",
    });
  });

  it("times an Umrah still in Ihram by visits", async () => {
    storeV0(0);
    await useUmrahGuideStore.persist.rehydrate();
    expect(useUmrahGuideStore.getState().activeProgress?.legacyStartedAt).toBeNull();
  });

  it("keeps an Umrah left more than three days, for the person to decide", async () => {
    storeV0(1);
    jest.setSystemTime(new Date("2026-12-01T00:00:00Z"));
    await useUmrahGuideStore.persist.rehydrate();
    expect(useUmrahGuideStore.getState().activeProgress?.currentStageIndex).toBe(1);
  });

  it("remembers the chosen miqat across launches", () => {
    useUmrahGuideStore.getState().setSelectedMiqat(MIQAT_ID.QARN_AL_MANAZIL);
    const stored = JSON.parse(memoryKv.get(KEY) ?? "{}");
    expect(stored.state.selectedMiqat).toBe(MIQAT_ID.QARN_AL_MANAZIL);
  });

  it("keeps a record whose save failed across launches", () => {
    const record = { id: "waiting" };
    useUmrahGuideStore.setState({ pendingRecords: [record as never] });
    const stored = JSON.parse(memoryKv.get(KEY) ?? "{}");
    expect(stored.state.pendingRecords).toEqual([record]);
    expect(stored.version).toBe(2);
  });
});
