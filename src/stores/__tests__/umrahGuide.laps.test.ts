import { UMRAH_LAPS, UMRAH_STAGES } from "@/constants/UmrahGuide";
import { UMRAH_COUNTED_RITE, UMRAH_STAGE, type StageId } from "@/enums/umrah";
import { UMRAH_GUIDE_STORAGE, useUmrahGuideStore } from "@/stores/umrahGuide";
import { memoryKv, resetMemoryKv } from "@/test-helpers/memoryKvStore";
import { noLaps } from "@/utils/umrahLaps";
import { stageAt, stepAt } from "@/test-helpers/umrahStages";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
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

const KEY = UMRAH_GUIDE_STORAGE.KEY;
const store = () => useUmrahGuideStore.getState();
const progress = () => {
  const active = store().activeProgress;
  if (!active) throw new Error("no Umrah under way");
  return active;
};

const at = (time: string) => jest.setSystemTime(new Date(`2026-11-23T${time}:00+03:00`));
const iso = (time: string) => new Date(`2026-11-23T${time}:00+03:00`).toISOString();

/** Ends the current rite through its last step and opens the next. */
const nextRite = () => {
  store().completeStage();
  store().moveToNextStage();
};

/** Walks to Tawaf's rounds at 9:10 PM, the rite entered. */
const toRounds = () => {
  at("20:00");
  store().startUmrah();
  nextRite();
  at("21:10");
  const leave = store().enterRite();
  store().advanceStep();
  store().advanceStep();
  return leave;
};

beforeEach(() => {
  resetMemoryKv();
  jest.useFakeTimers();
  useUmrahGuideStore.setState({ activeProgress: null, history: [], pendingRecords: [] });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("counting laps", () => {
  it("opens Tawaf on the step that counts its rounds", () => {
    toRounds();
    expect(store().getCurrentStep()?.id).toBe("tawaf-rounds");
  });

  it("counts a round with its time, and takes it as the last step", () => {
    toRounds();
    at("21:18");
    store().countLap();
    expect(progress().laps.tawaf).toEqual([iso("21:18")]);
    expect(progress().laps.sai).toEqual([]);
    expect(progress().updatedAt).toBe(iso("21:18"));
  });

  it("undoes the last count only, back to the one before it", () => {
    toRounds();
    at("21:18");
    store().countLap();
    at("21:25");
    store().countLap();
    store().undoLap();
    expect(progress().laps.tawaf).toEqual([iso("21:18")]);
  });

  it("stops at seven", () => {
    toRounds();
    for (let i = 0; i < 9; i += 1) store().countLap();
    expect(progress().laps.tawaf).toHaveLength(7);
  });

  it("has nothing to undo before the first count", () => {
    toRounds();
    store().undoLap();
    expect(progress().laps.tawaf).toEqual([]);
  });

  it("tells no one when a count or an undo changes nothing", () => {
    toRounds();
    const heard = jest.fn();
    const stop = useUmrahGuideStore.subscribe(heard);
    store().undoLap();
    for (let i = 0; i < 7; i += 1) store().countLap();
    heard.mockClear();

    store().countLap();
    stop();

    expect(heard).not.toHaveBeenCalled();
  });

  it("counts nothing on a step that does not count", () => {
    at("20:00");
    store().startUmrah();
    nextRite();
    store().countLap();
    expect(progress().laps).toEqual(noLaps());
  });

  it("counts Sa'i's laps apart from Tawaf's rounds", () => {
    toRounds();
    for (let i = 0; i < 7; i += 1) store().countLap();
    store().advanceStep();
    nextRite();
    store().advanceStep();
    expect(store().getCurrentStep()?.id).toBe("sai-laps");
    store().countLap();
    expect(progress().laps.tawaf).toHaveLength(7);
    expect(progress().laps.sai).toHaveLength(1);
  });

  it("keeps the count on a step back to the rite's start", () => {
    toRounds();
    store().countLap();
    store().goToPreviousStep();
    store().advanceStep();
    expect(progress().laps.tawaf).toHaveLength(1);
  });

  it("drops the rite's count when the person steps back out of it", () => {
    toRounds();
    for (let i = 0; i < 7; i += 1) store().countLap();
    store().advanceStep();
    nextRite();
    store().advanceStep();
    store().countLap();
    store().returnToPreviousStage();
    expect(progress().laps).toEqual({ ...noLaps(), [UMRAH_COUNTED_RITE.TAWAF]: expect.any(Array) });
    expect(progress().laps.tawaf).toHaveLength(7);
  });

  it("starts a new Umrah with nothing counted", () => {
    toRounds();
    store().countLap();
    store().startUmrah();
    expect(progress().laps).toEqual(noLaps());
  });
});

describe("the rite's visit while counting", () => {
  it("is left open by counting and by undo", () => {
    toRounds();
    at("21:18");
    store().countLap();
    store().undoLap();
    expect(progress().visits).toEqual([]);
    expect(progress().openVisit).toEqual({ rite: UMRAH_STAGE.TAWAF, enteredAt: iso("21:10") });
  });

  it("closes when the screen is left mid-count, and the count stays", () => {
    const leave = toRounds();
    at("21:18");
    store().countLap();
    at("21:20");
    leave();
    expect(progress().visits).toEqual([
      { rite: UMRAH_STAGE.TAWAF, enteredAt: iso("21:10"), leftAt: iso("21:20") },
    ]);
    expect(progress().laps.tawaf).toEqual([iso("21:18")]);
  });

  it("opens a new visit on coming back, and counting goes on from where it was", () => {
    const leave = toRounds();
    store().countLap();
    at("21:20");
    leave();
    at("21:30");
    store().enterRite();
    store().countLap();
    expect(progress().openVisit).toEqual({ rite: UMRAH_STAGE.TAWAF, enteredAt: iso("21:30") });
    expect(progress().laps.tawaf).toHaveLength(2);
  });
});

describe("an Umrah stored before laps were counted", () => {
  /** Version 1: Tawaf's round pages were steps 2 to 8. */
  const storeV1 = (stage: StageId, page: number) =>
    memoryKv.set(
      KEY,
      JSON.stringify({
        version: 1,
        state: {
          activeProgress: {
            currentStageIndex: stageAt(stage),
            currentStepIndex: page,
            completedStages: UMRAH_STAGES.slice(0, stageAt(stage)).map((s) => s.id),
            checklistState: {},
            visits: [],
            openVisit: { rite: UMRAH_STAGE.TAWAF, enteredAt: "2026-11-23T18:10:00.000Z" },
            legacyStartedAt: null,
            updatedAt: "2026-11-23T18:40:00.000Z",
          },
          pendingRecords: [],
          selectedGender: null,
          selectedMiqat: null,
          preChecklist: {},
        },
      })
    );

  it("lands mid-Tawaf on round 4, 3 rounds counted, its visit kept", async () => {
    storeV1(UMRAH_STAGE.TAWAF, 5);
    await useUmrahGuideStore.persist.rehydrate();
    expect(store().getCurrentStep()?.id).toBe("tawaf-rounds");
    expect(progress().currentStepIndex).toBe(stepAt(UMRAH_STAGE.TAWAF, "tawaf-rounds"));
    expect(progress().laps.tawaf).toHaveLength(3);
    expect(progress().openVisit).toEqual({
      rite: UMRAH_STAGE.TAWAF,
      enteredAt: "2026-11-23T18:10:00.000Z",
    });
  });

  it("goes on counting from round 4", async () => {
    storeV1(UMRAH_STAGE.TAWAF, 5);
    await useUmrahGuideStore.persist.rehydrate();
    store().countLap();
    expect(progress().laps.tawaf).toHaveLength(4);
  });
});

describe("every stored shape, through a launch", () => {
  const UPDATED = "2026-11-23T18:40:00.000Z";
  const STARTED = "2026-11-23T15:10:00.000Z";
  const TAWAF_VISIT = {
    rite: UMRAH_STAGE.TAWAF,
    enteredAt: "2026-11-23T16:00:00.000Z",
    leftAt: "2026-11-23T17:30:00.000Z",
  };
  const PENDING = [{ id: "waiting" }];
  const idAt = (stage: StageId, index: number) => UMRAH_STAGES[stageAt(stage)].steps[index].id;
  const completed = (stage: StageId) => UMRAH_STAGES.slice(0, stageAt(stage)).map((s) => s.id);

  /** The rite's visits as version 1 kept them: Tawaf's closed once Sa'i began. */
  const keptVisits = (stage: StageId) => ({
    visits: stageAt(stage) > stageAt(UMRAH_STAGE.TAWAF) ? [TAWAF_VISIT] : [],
    openVisit: { rite: stage, enteredAt: "2026-11-23T18:00:00.000Z" },
    legacyStartedAt: null,
  });

  const launch = async (version: number, activeProgress: object) => {
    memoryKv.set(
      KEY,
      JSON.stringify({
        version,
        state: {
          activeProgress,
          pendingRecords: PENDING,
          selectedGender: null,
          selectedMiqat: null,
          preChecklist: {},
        },
      })
    );
    await useUmrahGuideStore.persist.rehydrate();
  };

  const v1 = (stage: StageId, page: number, updatedAt = UPDATED) => ({
    currentStageIndex: stageAt(stage),
    currentStepIndex: page,
    completedStages: completed(stage),
    checklistState: {},
    ...keptVisits(stage),
    updatedAt,
  });

  const v0 = (stage: StageId, page: number) => ({
    currentStageIndex: stageAt(stage),
    currentStepIndex: page,
    completedStages: completed(stage),
    checklistState: {},
    startedAt: STARTED,
    updatedAt: UPDATED,
  });

  const landed = () => ({
    step: store().getCurrentStep()?.id,
    tawaf: progress().laps[UMRAH_COUNTED_RITE.TAWAF].length,
    sai: progress().laps[UMRAH_COUNTED_RITE.SAI].length,
  });

  it.each([
    [UMRAH_STAGE.TAWAF, 5, "tawaf-rounds", 3, 0],
    [UMRAH_STAGE.SAI, 4, "sai-laps", 7, 3],
  ])("brings a 2.x Umrah on %s page %i to %s", async (stage, page, step, tawaf, sai) => {
    await launch(0, v0(stage, page));
    expect(landed()).toEqual({ step, tawaf, sai });
    expect(progress().visits).toEqual([]);
    expect(progress().openVisit).toBeNull();
    expect(progress().legacyStartedAt).toBe(STARTED);
    expect(store().pendingRecords).toEqual(PENDING);
  });

  it.each([
    [1, idAt(UMRAH_STAGE.TAWAF, 1), 0],
    [2, "tawaf-rounds", 0],
    [3, "tawaf-rounds", 1],
    [4, "tawaf-rounds", 2],
    [5, "tawaf-rounds", 3],
    [6, "tawaf-rounds", 4],
    [7, "tawaf-rounds", 5],
    [8, "tawaf-rounds", 6],
    [9, "tawaf-checklist", 7],
  ])("brings version 1 on Tawaf page %i to %s, %i rounds counted", async (page, step, tawaf) => {
    await launch(1, v1(UMRAH_STAGE.TAWAF, page));
    expect(landed()).toEqual({ step, tawaf, sai: 0 });
    expect(progress()).toMatchObject(keptVisits(UMRAH_STAGE.TAWAF));
    expect(store().pendingRecords).toEqual(PENDING);
  });

  it.each([
    [0, idAt(UMRAH_STAGE.SAI, 0), 0],
    [1, "sai-laps", 0],
    [2, "sai-laps", 1],
    [3, "sai-laps", 2],
    [4, "sai-laps", 3],
    [5, "sai-laps", 4],
    [6, "sai-laps", 5],
    [7, "sai-laps", 6],
    [8, "sai-complete", 7],
  ])("brings version 1 on Sa'i page %i to %s, %i laps counted", async (page, step, sai) => {
    await launch(1, v1(UMRAH_STAGE.SAI, page));
    expect(landed()).toEqual({ step, tawaf: 7, sai });
    expect(progress()).toMatchObject(keptVisits(UMRAH_STAGE.SAI));
    expect(progress().laps[UMRAH_COUNTED_RITE.TAWAF][0]).toBe(TAWAF_VISIT.leftAt);
    expect(store().pendingRecords).toEqual(PENDING);
  });

  it("brings version 1 in Tahallul with both rites counted in full", async () => {
    await launch(1, v1(UMRAH_STAGE.TAHALLUL, 0));
    expect(landed()).toEqual({ step: idAt(UMRAH_STAGE.TAHALLUL, 0), tawaf: 7, sai: 7 });
    expect(progress()).toMatchObject(keptVisits(UMRAH_STAGE.TAHALLUL));
  });

  // The long-absence choice reads updatedAt, so the move must keep it.
  it("keeps an Umrah left for days with its last step's time", async () => {
    const days = "2026-11-18T18:40:00.000Z";
    await launch(1, v1(UMRAH_STAGE.SAI, 4, days));
    expect(landed()).toEqual({ step: "sai-laps", tawaf: 7, sai: 3 });
    expect(progress().updatedAt).toBe(days);
  });

  it("leaves a version 2 Umrah exactly as stored", async () => {
    const stored = {
      ...v1(UMRAH_STAGE.TAWAF, stepAt(UMRAH_STAGE.TAWAF, "tawaf-rounds")),
      laps: { ...noLaps(), [UMRAH_COUNTED_RITE.TAWAF]: [UPDATED, UPDATED] },
    };
    await launch(2, stored);
    expect(progress()).toEqual(stored);
  });

  it("keeps a version 2 Umrah resting after Tawaf exactly as stored", async () => {
    const tawaf = stageAt(UMRAH_STAGE.TAWAF);
    const stored = {
      ...v1(UMRAH_STAGE.TAWAF, UMRAH_STAGES[tawaf].steps.length - 1),
      completedStages: [...completed(UMRAH_STAGE.TAWAF), UMRAH_STAGE.TAWAF],
      visits: [TAWAF_VISIT],
      openVisit: null,
      laps: { ...noLaps(), [UMRAH_COUNTED_RITE.TAWAF]: Array(UMRAH_LAPS).fill(UPDATED) },
      resting: true,
    };
    await launch(2, stored);
    expect(progress()).toEqual(stored);
  });

  it("keeps a version 2 visit already asked whether it ended earlier", async () => {
    const base = v1(UMRAH_STAGE.SAI, stepAt(UMRAH_STAGE.SAI, "sai-laps"));
    const stored = {
      ...base,
      openVisit: { ...base.openVisit, asked: true },
      laps: { ...noLaps(), [UMRAH_COUNTED_RITE.SAI]: [UPDATED] },
    };
    await launch(2, stored);
    expect(progress()).toEqual(stored);
  });

  it("drops a visit an older build left open on a rite already finished", async () => {
    const tawaf = stageAt(UMRAH_STAGE.TAWAF);
    const stored = {
      ...v1(UMRAH_STAGE.TAWAF, UMRAH_STAGES[tawaf].steps.length - 1),
      completedStages: [...completed(UMRAH_STAGE.TAWAF), UMRAH_STAGE.TAWAF],
      visits: [TAWAF_VISIT],
      laps: { ...noLaps(), [UMRAH_COUNTED_RITE.TAWAF]: Array(UMRAH_LAPS).fill(UPDATED) },
    };
    await launch(2, stored);
    expect(progress()).toEqual({ ...stored, openVisit: null });
  });

  it("keeps an Umrah from a newer build exactly as stored", async () => {
    const stored = {
      ...v1(UMRAH_STAGE.SAI, stepAt(UMRAH_STAGE.SAI, "sai-laps")),
      laps: { ...noLaps(), [UMRAH_COUNTED_RITE.SAI]: [UPDATED] },
    };
    await launch(UMRAH_GUIDE_STORAGE.VERSION + 1, stored);
    expect(progress()).toEqual(stored);
  });

  const counted = v1(UMRAH_STAGE.SAI, stepAt(UMRAH_STAGE.SAI, "sai-laps"));
  it.each([
    ["no laps at all", null],
    ["no Sa'i laps", { [UMRAH_COUNTED_RITE.TAWAF]: [UPDATED] }],
    ["Tawaf's rounds not a list", { ...noLaps(), [UMRAH_COUNTED_RITE.TAWAF]: 3 }],
  ])("drops an Umrah with %s, stored by this build or a newer one", async (_, laps) => {
    for (const version of [UMRAH_GUIDE_STORAGE.VERSION, UMRAH_GUIDE_STORAGE.VERSION + 1]) {
      useUmrahGuideStore.setState({ activeProgress: null, pendingRecords: [] });
      await launch(version, { ...counted, laps });

      expect(store().activeProgress).toBeNull();
      expect(store().pendingRecords).toEqual(PENDING);
      expect(() => store().countLap()).not.toThrow();
    }
  });

  it("drops an Umrah it cannot read, and keeps the rest of what was stored", async () => {
    const { visits: _visits, ...unreadable } = v1(UMRAH_STAGE.SAI, 0);
    await launch(1, unreadable);

    expect(store().activeProgress).toBeNull();
    expect(store().pendingRecords).toEqual(PENDING);
  });
});
