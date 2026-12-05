import { UMRAH_TIMED_RITES, UMRAH_TOO_LONG_HOURS } from "@/constants/UmrahGuide";
import { UMRAH_STAGE } from "@/enums/umrah";
import { stageAt } from "@/test-helpers/umrahStages";
import type { ActiveProgress, RiteVisit } from "@/types/umrah";
import { noLaps } from "@/utils/umrahLaps";
import {
  clockMinutesBetween,
  endTimeBounds,
  riteTime,
  riteSpan,
  tooLongRite,
  umrahMinutes,
  umrahSpan,
} from "@/utils/umrahTime";

/** An instant in Makkah time (UTC+3), the page's scenario. */
const makkah = (day: number, time: string) => `2026-11-${day}T${time}:00+03:00`;

const visit = (rite: RiteVisit["rite"], enteredAt: string, leftAt: string): RiteVisit => ({
  rite,
  enteredAt: new Date(enteredAt).toISOString(),
  leftAt: new Date(leftAt).toISOString(),
});

// Tawaf 9:10-10:05 PM, Sa'i 10:40-11:52 PM, Tahallul 12:20-12:45 AM.
const SCENARIO: RiteVisit[] = [
  visit(UMRAH_STAGE.TAWAF, makkah(23, "21:10"), makkah(23, "22:05")),
  visit(UMRAH_STAGE.SAI, makkah(23, "22:40"), makkah(23, "23:52")),
  visit(UMRAH_STAGE.TAHALLUL, makkah(24, "00:20"), makkah(24, "00:45")),
];

describe("clockMinutesBetween", () => {
  it("matches the minutes to the clock times shown, seconds dropped", () => {
    // Shown as 9:10 to 10:05 PM, so 55 minutes, not the 54 the seconds give.
    const minutes = clockMinutesBetween(
      new Date("2026-11-23T18:10:40Z"),
      new Date("2026-11-23T19:05:20Z")
    );
    expect(minutes).toBe(55);
  });

  it("is never negative", () => {
    expect(clockMinutesBetween(new Date(makkah(23, "22:00")), new Date(makkah(23, "21:00")))).toBe(
      0
    );
  });
});

describe("umrahSpan", () => {
  it("runs from the first Tawaf entry to the last Tahallul exit", () => {
    expect(umrahSpan(SCENARIO)).toEqual({
      start: new Date(makkah(23, "21:10")),
      end: new Date(makkah(24, "00:45")),
      minutes: 215,
    });
  });

  it("counts a pause inside a rite toward the Umrah", () => {
    const paused = [
      visit(UMRAH_STAGE.TAWAF, makkah(23, "21:10"), makkah(23, "21:30")),
      visit(UMRAH_STAGE.TAWAF, makkah(23, "21:50"), makkah(23, "22:05")),
      ...SCENARIO.slice(1),
    ];
    expect(umrahSpan(paused)?.minutes).toBe(215);
  });

  it("is null with nothing timed", () => {
    expect(umrahSpan([])).toBeNull();
  });
});

describe("umrahMinutes", () => {
  it("runs first entry to last exit for an Umrah taken in one go", () => {
    expect(umrahMinutes(SCENARIO, false)).toBe(215);
  });

  it("adds up only the visits for an Umrah resumed after an absence", () => {
    // 55 + 72 + 25 minutes; the gaps between visits are left out.
    expect(umrahMinutes(SCENARIO, true)).toBe(152);
  });
});

describe("riteSpan", () => {
  it("runs from a rite's first entry to its last exit", () => {
    const time = riteSpan(SCENARIO, UMRAH_STAGE.SAI);
    expect(time?.start).toEqual(new Date(makkah(23, "22:40")));
    expect(time?.end).toEqual(new Date(makkah(23, "23:52")));
    expect(time?.minutes).toBe(72);
  });

  it("is null for a rite not yet entered", () => {
    expect(riteSpan(SCENARIO.slice(0, 1), UMRAH_STAGE.SAI)).toBeNull();
  });
});

/** An Umrah with a visit to `rite` open since `enteredAt`. */
const open = (
  rite: RiteVisit["rite"],
  enteredAt: string,
  extra: Partial<ActiveProgress> = {}
): ActiveProgress => ({
  currentStageIndex: stageAt(rite),
  currentStepIndex: 0,
  completedStages: [],
  checklistState: {},
  visits: [],
  openVisit: { rite, enteredAt: new Date(enteredAt).toISOString() },
  legacyStartedAt: null,
  laps: noLaps(),
  updatedAt: new Date(enteredAt).toISOString(),
  ...extra,
});

const hoursAfter = (instant: string, hours: number, minutes = 0) =>
  new Date(new Date(instant).getTime() + (hours * 60 + minutes) * 60_000);

describe("too long", () => {
  it.each(UMRAH_TIMED_RITES)("asks about %s once it has run past its limit", (rite) => {
    const hours = UMRAH_TOO_LONG_HOURS[rite];
    const entered = makkah(23, "21:10");
    const progress = open(rite, entered);
    expect(tooLongRite(progress, hoursAfter(entered, hours, -1))).toBeNull();
    expect(tooLongRite(progress, hoursAfter(entered, hours))).toBe(rite);
  });

  it("times only the open visit: a return to a rite left for hours does not ask", () => {
    const back = makkah(23, "13:05");
    const progress = open(UMRAH_STAGE.TAWAF, back, {
      visits: [visit(UMRAH_STAGE.TAWAF, makkah(23, "10:00"), makkah(23, "10:40"))],
      laps: { ...noLaps(), [UMRAH_STAGE.TAWAF]: [new Date(makkah(23, "10:38")).toISOString()] },
    });
    const limit = UMRAH_TOO_LONG_HOURS[UMRAH_STAGE.TAWAF];
    expect(tooLongRite(progress, hoursAfter(back, 0, 5))).toBeNull();
    expect(tooLongRite(progress, hoursAfter(back, limit, -1))).toBeNull();
    expect(tooLongRite(progress, hoursAfter(back, limit))).toBe(UMRAH_STAGE.TAWAF);
  });

  it("does not ask again in a visit already asked", () => {
    const entered = makkah(23, "21:10");
    const progress = open(UMRAH_STAGE.TAWAF, entered);
    const asked = {
      ...progress,
      openVisit: progress.openVisit && { ...progress.openVisit, asked: true },
    };
    expect(tooLongRite(asked, hoursAfter(entered, 10))).toBeNull();
  });

  it("does not ask with no visit open", () => {
    const progress = { ...open(UMRAH_STAGE.TAWAF, makkah(23, "21:10")), openVisit: null };
    expect(tooLongRite(progress, hoursAfter(makkah(23, "21:10"), 10))).toBeNull();
  });
});

describe("endTimeBounds", () => {
  it("offers the last counted lap, and allows no end before it or after now", () => {
    const entered = makkah(23, "22:40");
    const lastLap = new Date(makkah(23, "23:50")).toISOString();
    const progress = open(UMRAH_STAGE.SAI, entered, {
      laps: {
        ...noLaps(),
        [UMRAH_STAGE.SAI]: [new Date(makkah(23, "22:50")).toISOString(), lastLap],
      },
    });
    const now = new Date(makkah(24, "03:10"));
    expect(endTimeBounds(progress, now)).toEqual({
      earliest: new Date(lastLap),
      latest: now,
      lastLap: new Date(lastLap),
    });
  });

  it("starts the limits at the visit's entry when its laps came before it", () => {
    const entered = makkah(23, "22:40");
    const progress = open(UMRAH_STAGE.SAI, entered, {
      laps: { ...noLaps(), [UMRAH_STAGE.SAI]: [new Date(makkah(23, "21:00")).toISOString()] },
    });
    const bounds = endTimeBounds(progress, new Date(makkah(24, "03:10")));
    expect(bounds?.earliest).toEqual(new Date(entered));
    expect(bounds?.lastLap).toBeNull();
  });

  it("offers no lap counted after now, so the rite cannot end after the next begins", () => {
    const entered = makkah(23, "22:40");
    const progress = open(UMRAH_STAGE.SAI, entered, {
      laps: { ...noLaps(), [UMRAH_STAGE.SAI]: [new Date(makkah(23, "23:50")).toISOString()] },
    });
    // The clock moved back 15 minutes after the lap was counted.
    const now = new Date(makkah(23, "23:40"));
    expect(endTimeBounds(progress, now)).toEqual({
      earliest: new Date(entered),
      latest: now,
      lastLap: null,
    });
  });

  it.each([
    ["kept in order", ["22:50", "23:50"]],
    ["kept out of order after the clock moved back", ["23:50", "22:50"]],
  ])("offers the latest lap, %s", (_order, times) => {
    const entered = makkah(23, "22:40");
    const laps = times.map((time) => new Date(makkah(23, time)).toISOString());
    const progress = open(UMRAH_STAGE.SAI, entered, {
      laps: { ...noLaps(), [UMRAH_STAGE.SAI]: laps },
    });
    const now = new Date(makkah(23, "23:55"));
    const latest = new Date(makkah(23, "23:50"));
    expect(endTimeBounds(progress, now)).toEqual({
      earliest: latest,
      latest: now,
      lastLap: latest,
    });
  });

  it("keeps an earlier lap when the last one kept falls after now", () => {
    const entered = makkah(23, "22:40");
    const counted = new Date(makkah(23, "22:50"));
    const progress = open(UMRAH_STAGE.SAI, entered, {
      laps: {
        ...noLaps(),
        [UMRAH_STAGE.SAI]: [counted.toISOString(), new Date(makkah(23, "23:50")).toISOString()],
      },
    });
    const now = new Date(makkah(23, "23:40"));
    expect(endTimeBounds(progress, now)).toEqual({
      earliest: counted,
      latest: now,
      lastLap: counted,
    });
  });

  it("leaves the entry as the only end when now precedes the visit", () => {
    const entered = new Date(makkah(23, "22:40"));
    const progress = open(UMRAH_STAGE.SAI, makkah(23, "22:40"));
    expect(endTimeBounds(progress, new Date(makkah(23, "22:30")))).toEqual({
      earliest: entered,
      latest: entered,
      lastLap: null,
    });
  });

  it("offers nothing for Tahallul, which counts no laps", () => {
    const entered = makkah(24, "00:20");
    const bounds = endTimeBounds(
      open(UMRAH_STAGE.TAHALLUL, entered),
      new Date(makkah(24, "05:00"))
    );
    expect(bounds).toEqual({
      earliest: new Date(entered),
      latest: new Date(makkah(24, "05:00")),
      lastLap: null,
    });
  });
});

describe("riteTime", () => {
  const progress = (extra: Partial<ActiveProgress> = {}): ActiveProgress => ({
    currentStageIndex: stageAt(UMRAH_STAGE.TAWAF),
    currentStepIndex: 0,
    completedStages: [],
    checklistState: {},
    visits: [],
    openVisit: null,
    legacyStartedAt: null,
    laps: noLaps(),
    updatedAt: makkah(26, "09:30"),
    ...extra,
  });
  const visits = [
    visit(UMRAH_STAGE.TAWAF, makkah(23, "10:00"), makkah(23, "10:20")),
    visit(UMRAH_STAGE.TAWAF, makkah(26, "09:00"), makkah(26, "09:30")),
  ];

  it("runs from first entry to last exit, ranged, in an Umrah not resumed", () => {
    expect(riteTime(progress(), visits, UMRAH_STAGE.TAWAF)).toEqual({
      ...riteSpan(visits, UMRAH_STAGE.TAWAF),
      ranged: true,
    });
  });

  it("adds up the visits after a resume, with no range across the days away", () => {
    const resumed = progress({ resumedAfterAbsence: true });
    expect(riteTime(resumed, visits, UMRAH_STAGE.TAWAF)).toEqual({
      start: new Date(makkah(23, "10:00")),
      end: new Date(makkah(26, "09:30")),
      minutes: 50,
      ranged: false,
    });
  });

  it("is null for a rite not yet entered", () => {
    expect(riteTime(progress(), visits, UMRAH_STAGE.SAI)).toBeNull();
  });
});
