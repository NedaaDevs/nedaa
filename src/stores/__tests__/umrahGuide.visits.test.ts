import { PRE_UMRAH_CHECKLIST } from "@/constants/UmrahChecklist";
import { MIQAT_ID, UMRAH_FINISH, UMRAH_STAGE } from "@/enums/umrah";
import { UmrahDB } from "@/services/umrah-db";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { isOrderedVisits } from "@/test-helpers/umrahVisits";
import { noLaps } from "@/utils/umrahLaps";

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

const db = jest.mocked(UmrahDB);
const store = () => useUmrahGuideStore.getState();
const progress = () => {
  const active = store().activeProgress;
  if (!active) throw new Error("no Umrah under way");
  return active;
};

/** Moves the clock to a time in Makkah (UTC+3) on 23 or 24 November 2026. */
const at = (day: number, time: string) =>
  jest.setSystemTime(new Date(`2026-11-${day}T${time}:00+03:00`));
const iso = (day: number, time: string) =>
  new Date(`2026-11-${day}T${time}:00+03:00`).toISOString();

/** Ends the current rite through its last step and opens the next. */
const nextRite = () => {
  store().completeStage();
  store().moveToNextStage();
};

/** Tawaf 9:10-10:05 PM, Sa'i 10:40-11:52 PM, Tahallul 12:20-12:45 AM. */
const performScenario = () => {
  at(23, "20:00");
  store().startUmrah();
  nextRite();
  at(23, "21:10");
  const leaveTawaf = store().enterRite();
  at(23, "22:05");
  nextRite();
  leaveTawaf();
  at(23, "22:40");
  const leaveSai = store().enterRite();
  at(23, "23:52");
  nextRite();
  leaveSai();
  at(24, "00:20");
  store().enterRite();
  at(24, "00:45");
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  useUmrahGuideStore.setState({ activeProgress: null, history: [], pendingRecords: [] });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("visits", () => {
  it("does not time Ihram", () => {
    at(23, "20:00");
    store().startUmrah();
    store().enterRite()();
    expect(progress().visits).toEqual([]);
    expect(progress().openVisit).toBeNull();
  });

  it("opens a visit on entry and closes it on leaving", () => {
    at(23, "20:00");
    store().startUmrah();
    nextRite();
    at(23, "21:10");
    const leave = store().enterRite();
    expect(progress().openVisit).toEqual({
      rite: UMRAH_STAGE.TAWAF,
      enteredAt: iso(23, "21:10"),
    });
    at(23, "21:40");
    leave();
    expect(progress().openVisit).toBeNull();
    expect(progress().visits).toEqual([
      { rite: UMRAH_STAGE.TAWAF, enteredAt: iso(23, "21:10"), leftAt: iso(23, "21:40") },
    ]);
  });

  it("keeps a visit still open when the rite is entered again", () => {
    at(23, "20:00");
    store().startUmrah();
    nextRite();
    at(23, "21:10");
    store().enterRite();
    at(23, "23:00");
    store().enterRite();
    expect(progress().openVisit?.enteredAt).toBe(iso(23, "21:10"));
    expect(progress().visits).toEqual([]);
  });

  it("does not let a screen that has gone close the next rite's visit", () => {
    at(23, "20:00");
    store().startUmrah();
    nextRite();
    at(23, "21:10");
    const leaveTawaf = store().enterRite();
    at(23, "22:05");
    nextRite();
    // The next rite's screen can open before the last one unmounts.
    store().enterRite();
    leaveTawaf();
    expect(progress().openVisit?.rite).toBe(UMRAH_STAGE.SAI);
  });

  it("ends the rite's visit with its last step", () => {
    performScenario();
    store().completeStage();
    expect(progress().openVisit).toBeNull();
    expect(progress().visits.map((visit) => visit.rite)).toEqual([
      UMRAH_STAGE.TAWAF,
      UMRAH_STAGE.SAI,
      UMRAH_STAGE.TAHALLUL,
    ]);
  });

  it("keeps the rites in order after a step back and forward", async () => {
    at(23, "20:00");
    store().startUmrah();
    nextRite();
    at(23, "21:10");
    const leaveTawaf = store().enterRite();
    at(23, "22:05");
    nextRite();
    leaveTawaf();
    at(23, "22:40");
    store().enterRite();
    at(23, "22:50");
    store().returnToPreviousStage();
    // The step back undoes Sa'i, so Tawaf runs on from its first entry.
    store().enterRite();
    at(23, "23:00");
    nextRite();
    at(23, "23:10");
    store().enterRite();
    at(23, "23:40");
    store().completeStage();

    expect(isOrderedVisits(progress().visits)).toBe(true);
    const { record } = await store().completeUmrah();
    expect(record).toMatchObject({ startedAt: iso(23, "21:10"), durationMinutes: 150 });
  });

  it("drops the rite left by a step back", () => {
    at(23, "20:00");
    store().startUmrah();
    nextRite();
    at(23, "21:10");
    store().enterRite();
    at(23, "21:12");
    store().returnToPreviousStage();
    expect(progress().openVisit).toBeNull();
    expect(progress().visits).toEqual([]);
  });
});

describe("completing the Umrah", () => {
  it("saves the visits with the total, in Makkah time", async () => {
    performScenario();
    store().completeStage();
    const { record, saved } = await store().completeUmrah();

    expect(saved).toBe(true);
    expect(record).toMatchObject({
      startedAt: iso(23, "21:10"),
      completedAt: iso(24, "00:45"),
      durationMinutes: 215,
      gregorianDate: "2026-11-23",
      finishedBy: UMRAH_FINISH.COMPLETE,
      originalVisits: null,
      correctedAt: null,
      seen: false,
      resumed: false,
    });
    expect(record.visits).toHaveLength(3);
    expect(db.saveRecord).toHaveBeenCalledWith(record);
    expect(store().activeProgress).toBeNull();
    expect(store().history[0]).toEqual(record);
  });

  it("dates the record by Makkah's day, not the UTC day", async () => {
    at(24, "00:30");
    store().startUmrah();
    nextRite();
    store().enterRite();
    at(24, "01:30");
    store().completeStage();
    const { record } = await store().completeUmrah();
    expect(record.gregorianDate).toBe("2026-11-24");
  });

  it("keeps a record whose save failed and saves it at the next launch", async () => {
    db.saveRecord.mockRejectedValueOnce(new Error("disk full"));
    performScenario();
    const { record, saved } = await store().completeUmrah();

    expect(saved).toBe(false);
    expect(store().pendingRecords).toEqual([record]);
    expect(store().history[0]).toEqual(record);

    useUmrahGuideStore.setState({ isDbInitialized: false });
    await store().initializeDb();
    expect(db.saveRecord).toHaveBeenLastCalledWith(record);
    expect(store().pendingRecords).toEqual([]);
  });

  it("lists a record still waiting to be saved beside the stored ones", async () => {
    db.saveRecord.mockRejectedValue(new Error("disk full"));
    performScenario();
    const { record } = await store().completeUmrah();
    await store().loadHistory();
    expect(store().history).toEqual([record]);
    db.saveRecord.mockResolvedValue(undefined);
  });

  it("saves an Umrah begun before visits were kept as one total", async () => {
    at(23, "23:00");
    useUmrahGuideStore.setState({
      activeProgress: {
        currentStageIndex: 3,
        currentStepIndex: 2,
        completedStages: [UMRAH_STAGE.IHRAM, UMRAH_STAGE.TAWAF, UMRAH_STAGE.SAI],
        checklistState: {},
        visits: [],
        openVisit: null,
        legacyStartedAt: iso(23, "21:10"),
        laps: noLaps(),
        updatedAt: iso(23, "22:50"),
      },
    });
    const { record } = await store().completeUmrah();
    expect(record).toMatchObject({ visits: null, durationMinutes: 110 });
  });

  it("times an Umrah begun before visits by its visits once it steps back to Ihram", async () => {
    at(23, "21:30");
    useUmrahGuideStore.setState({
      activeProgress: {
        currentStageIndex: 1,
        currentStepIndex: 0,
        completedStages: [UMRAH_STAGE.IHRAM],
        checklistState: {},
        visits: [],
        openVisit: null,
        legacyStartedAt: iso(23, "21:10"),
        laps: noLaps(),
        updatedAt: iso(23, "21:20"),
      },
    });
    store().returnToPreviousStage();
    store().completeStage();
    store().moveToNextStage();
    at(23, "22:00");
    store().enterRite();
    at(23, "22:30");
    store().completeStage();
    const { record } = await store().completeUmrah();
    expect(record).toMatchObject({ startedAt: iso(23, "22:00"), durationMinutes: 30 });
    expect(record.visits).toHaveLength(1);
  });
});

describe("opening the guide's storage", () => {
  // Launch setup awaits this before it schedules notifications.
  it("never rejects when the table cannot be read", async () => {
    db.getHistory.mockRejectedValueOnce(new Error("locked"));
    useUmrahGuideStore.setState({ isDbInitialized: false });
    await expect(store().initializeDb()).resolves.toBeUndefined();
  });

  it("never rejects when the table cannot be set up", async () => {
    db.initialize.mockRejectedValueOnce(new Error("locked"));
    useUmrahGuideStore.setState({ isDbInitialized: false });
    await expect(store().initializeDb()).resolves.toBeUndefined();
    expect(store().isDbInitialized).toBe(false);
  });
});

describe("a long absence", () => {
  it("saves a record ending at the last step taken", async () => {
    at(23, "20:00");
    store().startUmrah();
    nextRite();
    at(23, "21:10");
    store().enterRite();
    at(23, "21:40");
    store().advanceStep();
    at(27, "09:00");
    const { record, saved } = await store().finishFromAbsence();

    expect(saved).toBe(true);
    expect(record).toMatchObject({
      completedAt: iso(23, "21:40"),
      durationMinutes: 30,
      finishedBy: UMRAH_FINISH.ABSENCE,
    });
    expect(db.saveRecord).toHaveBeenCalledWith(record);
    expect(store().activeProgress).toBeNull();
    expect(store().history[0]).toEqual(record);
  });

  it("goes on without counting the days away to the rite left open", () => {
    at(23, "20:00");
    store().startUmrah();
    nextRite();
    at(23, "21:10");
    store().enterRite();
    at(23, "21:40");
    store().advanceStep();
    at(27, "09:00");
    store().resumeFromAbsence();

    expect(progress().openVisit).toBeNull();
    expect(progress().visits).toEqual([
      { rite: UMRAH_STAGE.TAWAF, enteredAt: iso(23, "21:10"), leftAt: iso(23, "21:40") },
    ]);
    expect(progress().updatedAt).toBe(iso(27, "09:00"));

    // Back on the step, the rite opens a new visit from now.
    store().enterRite();
    expect(progress().openVisit).toEqual({ rite: UMRAH_STAGE.TAWAF, enteredAt: iso(27, "09:00") });
  });

  it("ends a rite left on screen through the absence at the last step", () => {
    at(23, "20:00");
    store().startUmrah();
    nextRite();
    at(23, "21:10");
    const leaveTawaf = store().enterRite();
    at(23, "21:40");
    store().advanceStep();
    at(27, "09:00");
    leaveTawaf();

    expect(progress().visits).toEqual([
      { rite: UMRAH_STAGE.TAWAF, enteredAt: iso(23, "21:10"), leftAt: iso(23, "21:40") },
    ]);
    expect(progress().updatedAt).toBe(iso(23, "21:40"));
  });

  it("totals a resumed Umrah as the sum of its visits, leaving out the days away", async () => {
    at(23, "20:00");
    store().startUmrah();
    nextRite();
    at(23, "21:10");
    store().enterRite();
    at(23, "21:40");
    store().advanceStep();
    at(27, "09:00");
    store().resumeFromAbsence();
    const leaveTawaf = store().enterRite();
    at(27, "09:20");
    nextRite();
    leaveTawaf();
    at(27, "09:30");
    store().enterRite();
    at(27, "10:00");
    const { record } = await store().completeUmrah();

    // Tawaf 30 + 20 minutes, Sa'i 30 minutes.
    expect(record).toMatchObject({ durationMinutes: 80, resumed: true });
    expect(record.startedAt).toBe(iso(23, "21:10"));
  });

  it("times an Umrah begun before visits by its visits once it resumes", async () => {
    at(27, "09:00");
    useUmrahGuideStore.setState({
      activeProgress: {
        currentStageIndex: 3,
        currentStepIndex: 0,
        completedStages: [UMRAH_STAGE.IHRAM, UMRAH_STAGE.TAWAF, UMRAH_STAGE.SAI],
        checklistState: {},
        visits: [],
        openVisit: null,
        legacyStartedAt: iso(23, "21:10"),
        laps: noLaps(),
        updatedAt: iso(23, "22:50"),
      },
    });
    store().resumeFromAbsence();
    store().enterRite();
    at(27, "09:15");
    const { record } = await store().completeUmrah();

    expect(record).toMatchObject({ durationMinutes: 15, resumed: true });
    expect(record.visits).toHaveLength(1);
  });
});

describe("items left for later", () => {
  it("keeps the Tawaf items ticked or not after moving on to Sa'i", () => {
    store().startUmrah();
    nextRite();
    store().toggleChecklistItem("umrah.checklist.tawaf.zamzam");
    nextRite();
    expect(progress().checklistState).toEqual({ "umrah.checklist.tawaf.zamzam": true });
  });
});

describe("what was prepared", () => {
  it("stays through a start over and the next start", () => {
    const [ticked] = PRE_UMRAH_CHECKLIST;
    useUmrahGuideStore.setState({ preChecklist: {} });
    store().startUmrah();
    store().setSelectedMiqat(MIQAT_ID.QARN_AL_MANAZIL);
    store().togglePreChecklistItem(ticked.id);
    store().resetProgress();
    store().startUmrah();

    expect(store().selectedMiqat).toBe(MIQAT_ID.QARN_AL_MANAZIL);
    expect(store().preChecklist).toEqual({ [ticked.id]: true });
  });
});
