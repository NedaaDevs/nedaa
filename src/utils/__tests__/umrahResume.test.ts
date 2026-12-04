import { UMRAH_RESUME, UMRAH_STAGE } from "@/enums/umrah";
import type { ActiveProgress } from "@/types/umrah";
import { hasTimedSomething, makkahDaysBetween, umrahResumeOf } from "@/utils/umrahResume";
import { noLaps } from "@/utils/umrahLaps";

const LAST_STEP = "2026-11-23T20:46:00.000Z";

const progress = (over: Partial<ActiveProgress> = {}): ActiveProgress => ({
  currentStageIndex: 2,
  currentStepIndex: 3,
  completedStages: [UMRAH_STAGE.IHRAM, UMRAH_STAGE.TAWAF],
  checklistState: {},
  visits: [],
  openVisit: null,
  legacyStartedAt: null,
  laps: noLaps(),
  updatedAt: LAST_STEP,
  ...over,
});

const after = (ms: number) => new Date(new Date(LAST_STEP).getTime() + ms);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("umrahResumeOf", () => {
  it("is not started with no Umrah", () => {
    expect(umrahResumeOf(null, after(0))).toBe(UMRAH_RESUME.NOT_STARTED);
  });

  it("is in progress within the hour", () => {
    expect(umrahResumeOf(progress(), after(59 * MINUTE))).toBe(UMRAH_RESUME.IN_PROGRESS);
  });

  it("is back after time away from the hour", () => {
    expect(umrahResumeOf(progress(), after(HOUR))).toBe(UMRAH_RESUME.AWAY);
    expect(umrahResumeOf(progress(), after(3 * DAY - MINUTE))).toBe(UMRAH_RESUME.AWAY);
  });

  it("is a long absence from the third day", () => {
    expect(umrahResumeOf(progress(), after(3 * DAY))).toBe(UMRAH_RESUME.LONG_ABSENCE);
  });

  it("treats a last step in the future as just now", () => {
    expect(umrahResumeOf(progress(), after(-HOUR))).toBe(UMRAH_RESUME.IN_PROGRESS);
  });
});

describe("hasTimedSomething", () => {
  const before = (minutes: number) => new Date(after(-minutes * MINUTE)).toISOString();

  it("is false while nothing past Ihram has been timed", () => {
    expect(hasTimedSomething(progress({ currentStageIndex: 0, completedStages: [] }))).toBe(false);
  });

  it("is false when the timed rites add up to no whole minute", () => {
    const visit = { rite: UMRAH_STAGE.TAWAF, enteredAt: LAST_STEP, leftAt: LAST_STEP };
    expect(hasTimedSomething(progress({ visits: [visit] }))).toBe(false);
    expect(
      hasTimedSomething(progress({ openVisit: { rite: UMRAH_STAGE.SAI, enteredAt: LAST_STEP } }))
    ).toBe(false);
  });

  it("is true with a timed minute, closed or open at the last step, or an old start", () => {
    const visit = { rite: UMRAH_STAGE.TAWAF, enteredAt: before(30), leftAt: LAST_STEP };
    expect(hasTimedSomething(progress({ visits: [visit] }))).toBe(true);
    expect(
      hasTimedSomething(progress({ openVisit: { rite: UMRAH_STAGE.SAI, enteredAt: before(5) } }))
    ).toBe(true);
    expect(hasTimedSomething(progress({ legacyStartedAt: LAST_STEP }))).toBe(true);
  });
});

describe("makkahDaysBetween", () => {
  it("counts a night past Makkah's midnight as a day, and a whole day as none", () => {
    // LAST_STEP is 11:46 PM in Makkah.
    expect(makkahDaysBetween(new Date(LAST_STEP), after(30 * MINUTE))).toBe(1);
    expect(makkahDaysBetween(new Date(LAST_STEP), after(10 * MINUTE))).toBe(0);
    expect(makkahDaysBetween(after(30 * MINUTE), after(23 * HOUR))).toBe(0);
    expect(makkahDaysBetween(new Date(LAST_STEP), after(3 * DAY))).toBe(3);
  });
});
