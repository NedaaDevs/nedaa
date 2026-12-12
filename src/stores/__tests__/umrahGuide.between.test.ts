import { IHRAM_INTENTION_STEP, UMRAH_STAGES } from "@/constants/UmrahGuide";
import { UMRAH_STAGE } from "@/enums/umrah";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { stageAt, stepAt } from "@/test-helpers/umrahStages";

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

const store = () => useUmrahGuideStore.getState();
const progress = () => {
  const active = store().activeProgress;
  if (!active) throw new Error("no Umrah under way");
  return active;
};

/** Moves the clock to a time in Makkah (UTC+3) on a day of November 2026. */
const at = (day: number, time: string) =>
  jest.setSystemTime(new Date(`2026-11-${day}T${time}:00+03:00`));
const iso = (day: number, time: string) =>
  new Date(`2026-11-${day}T${time}:00+03:00`).toISOString();

/** Ihram done, Tawaf entered at 9:10 PM. */
const inTawaf = () => {
  at(23, "20:00");
  store().startUmrah();
  store().completeStage();
  store().moveToNextStage();
  at(23, "21:10");
  return store().enterRite();
};

/** Sa'i entered at 10:40 PM, laps counted at 10:50 and 11:50. */
const inSai = () => {
  inTawaf();
  at(23, "22:05");
  store().completeStage();
  store().moveToNextStage();
  at(23, "22:40");
  store().enterRite();
  store().advanceStep();
  at(23, "22:50");
  store().countLap();
  at(23, "23:50");
  store().countLap();
};

beforeEach(() => {
  jest.useFakeTimers();
  useUmrahGuideStore.setState({ activeProgress: null, history: [], pendingRecords: [] });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("a rite finished, the next not yet begun", () => {
  it("keeps the finished rite as the one under way until the next is started", () => {
    inTawaf();
    at(23, "22:05");
    store().completeStage();

    expect(progress().currentStageIndex).toBe(stageAt(UMRAH_STAGE.TAWAF));
    expect(progress().completedStages).toContain(UMRAH_STAGE.TAWAF);
    expect(progress().openVisit).toBeNull();
    expect(progress().visits).toEqual([
      { rite: UMRAH_STAGE.TAWAF, enteredAt: iso(23, "21:10"), leftAt: iso(23, "22:05") },
    ]);
  });

  it("opens no visit to a finished rite when its screen opens again", () => {
    const leave = inTawaf();
    at(23, "22:05");
    store().completeStage();
    leave();
    at(23, "22:20");
    store().enterRite()();

    expect(progress().openVisit).toBeNull();
    expect(progress().visits).toHaveLength(1);
  });

  it("rests until the next rite is started, and the rest is no rite's time", () => {
    inTawaf();
    at(23, "22:05");
    store().completeStage();
    store().startRest();
    expect(progress().resting).toBe(true);

    at(23, "22:40");
    store().moveToNextStage();
    store().enterRite();
    expect(progress().resting).toBeUndefined();
    expect(progress().currentStageIndex).toBe(stageAt(UMRAH_STAGE.SAI));
    expect(progress().openVisit).toEqual({ rite: UMRAH_STAGE.SAI, enteredAt: iso(23, "22:40") });
    expect(progress().visits.at(-1)?.leftAt).toBe(iso(23, "22:05"));
  });

  it("does not rest after Ihram, which has no end time", () => {
    at(23, "20:00");
    store().startUmrah();
    store().completeStage();
    store().startRest();
    expect(progress().resting).toBeUndefined();
  });

  it("drops a visit left open on a finished rite, so it is no rite's time", () => {
    inTawaf();
    at(23, "22:05");
    store().completeStage();
    const stale = { rite: UMRAH_STAGE.TAWAF, enteredAt: iso(23, "22:10") };
    useUmrahGuideStore.setState({ activeProgress: { ...progress(), openVisit: stale } });
    const visits = progress().visits;

    store().enterRite();
    at(23, "23:00");
    store().moveToNextStage();

    expect(progress().openVisit).toBeNull();
    expect(progress().visits).toEqual(visits);
  });

  it("drops the rest on a step back, so it is not kept for another rite", () => {
    inTawaf();
    at(23, "22:05");
    store().completeStage();
    store().startRest();

    store().returnToPreviousStage();
    expect(progress().resting).toBeUndefined();
    store().completeStage();

    expect(progress().currentStageIndex).toBe(stageAt(UMRAH_STAGE.IHRAM));
    expect(progress().resting).toBeUndefined();
  });

  it("unfinishes a finished rite on a step back, so it is entered and timed again", () => {
    inTawaf();
    at(23, "22:05");
    store().completeStage();

    store().returnToPreviousStage();
    expect(progress().completedStages).not.toContain(UMRAH_STAGE.TAWAF);

    store().completeStage();
    store().moveToNextStage();
    at(23, "22:30");
    store().enterRite();
    expect(progress().openVisit).toEqual({ rite: UMRAH_STAGE.TAWAF, enteredAt: iso(23, "22:30") });
  });

  it("does not rest before a rite is finished", () => {
    inTawaf();
    store().startRest();
    expect(progress().resting).toBeUndefined();
  });
});

describe("Not finished yet", () => {
  it("takes the rite back to the step it ended on, keeping its visits, laps and time", () => {
    inSai();
    at(23, "23:55");
    store().advanceStep();
    store().completeStage();
    store().startRest();
    const { visits, laps } = progress();

    store().reopenRite();

    const sai = UMRAH_STAGES[stageAt(UMRAH_STAGE.SAI)];
    expect(progress().currentStageIndex).toBe(stageAt(UMRAH_STAGE.SAI));
    expect(progress().currentStepIndex).toBe(sai.steps.length - 1);
    expect(progress().completedStages).not.toContain(UMRAH_STAGE.SAI);
    expect(progress().resting).toBeUndefined();
    expect(progress().visits).toEqual(visits);
    expect(progress().laps).toEqual(laps);

    // Entered again, the rite runs on from the first entry.
    at(24, "00:10");
    store().enterRite();
    at(24, "00:20");
    store().completeStage();
    expect(progress().visits.filter((v) => v.rite === UMRAH_STAGE.SAI)).toEqual([
      { rite: UMRAH_STAGE.SAI, enteredAt: iso(23, "22:40"), leftAt: iso(23, "23:55") },
      { rite: UMRAH_STAGE.SAI, enteredAt: iso(24, "00:10"), leftAt: iso(24, "00:20") },
    ]);
  });

  it("returns to the lap counter when the end was set there, two laps counted", () => {
    inSai();
    expect(progress().currentStepIndex).toBe(stepAt(UMRAH_STAGE.SAI, "sai-laps"));
    at(24, "03:10");
    store().endRiteAt(new Date(iso(24, "00:05")));

    store().reopenRite();

    expect(progress().currentStepIndex).toBe(stepAt(UMRAH_STAGE.SAI, "sai-laps"));
    expect(progress().laps[UMRAH_STAGE.SAI]).toHaveLength(2);
    expect(progress().completedStages).not.toContain(UMRAH_STAGE.SAI);
  });

  it("takes Ihram back at the intention, where it is entered", () => {
    at(23, "20:00");
    store().startUmrah();
    store().completeStage();

    store().reopenRite();

    expect(progress().currentStepIndex).toBe(stepAt(UMRAH_STAGE.IHRAM, IHRAM_INTENTION_STEP));
    expect(progress().completedStages).toEqual([]);
  });

  it("changes nothing while the rite is still under way", () => {
    inSai();
    const before = progress();
    store().reopenRite();
    expect(progress()).toBe(before);
  });
});

describe("Did you finish earlier?", () => {
  it("is not asked again in the same visit once answered", () => {
    inTawaf();
    store().dismissTooLong();
    expect(progress().openVisit).toEqual({
      rite: UMRAH_STAGE.TAWAF,
      enteredAt: iso(23, "21:10"),
      asked: true,
    });
  });

  it("counts the answer as a step, so a visit left after it keeps the hours confirmed", () => {
    const leave = inTawaf();
    at(24, "00:10");
    store().dismissTooLong();
    expect(progress().updatedAt).toBe(iso(24, "00:10"));

    // Left days later: the visit ends at the last step, the answer.
    at(28, "09:00");
    leave();
    expect(progress().visits.at(-1)).toEqual({
      rite: UMRAH_STAGE.TAWAF,
      enteredAt: iso(23, "21:10"),
      leftAt: iso(24, "00:10"),
    });
  });

  it("is asked again in the rite's next visit", () => {
    const leave = inTawaf();
    store().dismissTooLong();
    at(23, "21:30");
    leave();
    at(23, "21:50");
    store().enterRite();
    expect(progress().openVisit?.asked).toBeUndefined();
  });

  it("ends the rite at the chosen time, and the rest from it", () => {
    inSai();
    at(24, "03:10");
    store().endRiteAt(new Date(iso(24, "00:05")));

    expect(progress().openVisit).toBeNull();
    expect(progress().completedStages).toContain(UMRAH_STAGE.SAI);
    expect(progress().currentStageIndex).toBe(stageAt(UMRAH_STAGE.SAI));
    expect(progress().visits.at(-1)).toEqual({
      rite: UMRAH_STAGE.SAI,
      enteredAt: iso(23, "22:40"),
      leftAt: iso(24, "00:05"),
    });
  });

  it.each([
    ["before the last lap counted", iso(23, "23:00"), iso(23, "23:50")],
    ["after now", iso(24, "04:00"), iso(24, "03:10")],
  ])("holds an end %s to the limit", (_, chosen, kept) => {
    inSai();
    at(24, "03:10");
    store().endRiteAt(new Date(chosen));
    expect(progress().visits.at(-1)?.leftAt).toBe(kept);
  });

  it("keeps the laps counted", () => {
    inSai();
    at(24, "03:10");
    store().endRiteAt(new Date(iso(24, "00:05")));
    expect(progress().laps[UMRAH_STAGE.SAI]).toHaveLength(2);
  });

  it("counts a rite already finished once, dropping its stale visit", () => {
    inSai();
    const done = [...progress().completedStages, UMRAH_STAGE.SAI];
    useUmrahGuideStore.setState({ activeProgress: { ...progress(), completedStages: done } });
    const visits = progress().visits;
    at(24, "03:10");
    store().endRiteAt(new Date(iso(24, "00:05")));
    expect(progress().completedStages).toEqual(done);
    expect(progress().openVisit).toBeNull();
    expect(progress().visits).toEqual(visits);
  });

  it("changes nothing with no visit open", () => {
    inTawaf();
    at(23, "22:05");
    store().completeStage();
    const before = progress();
    store().endRiteAt(new Date(iso(23, "22:00")));
    store().dismissTooLong();
    expect(progress()).toBe(before);
  });
});
