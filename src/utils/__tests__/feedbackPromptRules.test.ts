import { readdirSync } from "node:fs";
import { join } from "node:path";

import { PROMPT_MIN_AGE_MS, RATING_GAP_MS, RATING_MOMENT } from "@/constants/FeedbackPrompts";
import {
  hasSettledIn,
  isNearPrayer,
  isQuranPath,
  isRatingDue,
  mayShowMoreCard,
  type RatingFacts,
} from "@/utils/feedbackPromptRules";

const NOW = Date.parse("2027-02-10T12:00:00.000Z");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const iso = (time: number) => new Date(time).toISOString();

const day = (dhuhr: string) => ({
  timings: {
    fajr: iso(NOW - 7 * 60 * MINUTE),
    dhuhr,
    asr: iso(NOW + 3 * 60 * MINUTE),
    maghrib: iso(NOW + 6 * 60 * MINUTE),
    isha: iso(NOW + 8 * 60 * MINUTE),
  },
});

describe("Quran screens", () => {
  const APP = join(process.cwd(), "src/app");
  const quranRoutes = readdirSync(APP, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith(".tsx") && !file.includes("__tests__"))
    .map((file) => `/${file.replace(/\.tsx$/, "").replace(/\([^)]*\)\//g, "")}`)
    .filter((route) => /quran|engine/.test(route) && !route.startsWith("/settings"));

  it("covers the Mushaf reader", () => {
    expect(quranRoutes).toContain("/quran");
    expect(isQuranPath("/quran")).toBe(true);
  });

  it("covers every Quran screen the app has", () => {
    expect(quranRoutes.length).toBeGreaterThan(4);
    expect(quranRoutes.filter((route) => !isQuranPath(route))).toEqual([]);
  });

  it.each(["/", "/athkar", "/tools", "/feedback-questions", "/quranic"])(
    "leaves out %s",
    (path) => {
      expect(isQuranPath(path)).toBe(false);
    }
  );
});

describe("the quiet time around a prayer", () => {
  it.each([
    ["16 min before", NOW + 16 * MINUTE, false],
    ["15 min before", NOW + 15 * MINUTE, true],
    ["at the prayer", NOW, true],
    ["30 min after", NOW - 30 * MINUTE, true],
    ["31 min after", NOW - 31 * MINUTE, false],
  ])("%s", (_, dhuhr, near) => {
    expect(isNearPrayer(NOW, [null, day(iso(dhuhr)), null])).toBe(near);
  });

  it("reads the days on both sides, for a prayer across midnight", () => {
    const far = day(iso(NOW - 2 * 60 * MINUTE));
    expect(isNearPrayer(NOW, [day(iso(NOW - MINUTE)), far, null])).toBe(true);
    expect(isNearPrayer(NOW, [null, far, day(iso(NOW + MINUTE))])).toBe(true);
  });

  it("stays quiet with no times it can read", () => {
    expect(isNearPrayer(NOW, [null, null, null])).toBe(true);
    const unread = { fajr: "", dhuhr: "", asr: "", maghrib: "", isha: "" };
    expect(isNearPrayer(NOW, [{ timings: unread }])).toBe(true);
  });

  it("stays quiet when the times it holds are of other days", () => {
    const held = [day(iso(NOW))];
    expect(isNearPrayer(NOW + 2 * DAY, held)).toBe(true);
    expect(isNearPrayer(NOW - 2 * DAY, held)).toBe(true);
  });
});

describe("settling in on this major", () => {
  const settled = { now: NOW, majorSince: iso(NOW - PROMPT_MIN_AGE_MS), openedDays: 4 };

  it("needs 7 days and 4 opened days", () => {
    expect(hasSettledIn(settled)).toBe(true);
    expect(hasSettledIn({ ...settled, majorSince: iso(NOW - PROMPT_MIN_AGE_MS + 1) })).toBe(false);
    expect(hasSettledIn({ ...settled, openedDays: 3 })).toBe(false);
  });

  it("is never true without a recorded start", () => {
    expect(hasSettledIn({ ...settled, majorSince: null })).toBe(false);
    expect(hasSettledIn({ ...settled, majorSince: "not a date" })).toBe(false);
  });
});

describe("the new-user card's days", () => {
  const card = { today: "2027-2-10", shownDays: [], ratingDay: null };

  it("keeps off a day the rating was asked on", () => {
    expect(mayShowMoreCard(card)).toBe(true);
    expect(mayShowMoreCard({ ...card, ratingDay: "2027-2-10" })).toBe(false);
    expect(mayShowMoreCard({ ...card, ratingDay: "2027-2-9" })).toBe(true);
  });

  it("shows on three different days, and stays through the third", () => {
    const three = ["2027-2-7", "2027-2-8", "2027-2-9"];
    expect(mayShowMoreCard({ ...card, shownDays: three })).toBe(false);
    expect(mayShowMoreCard({ ...card, shownDays: three, today: "2027-2-9" })).toBe(true);
  });
});

describe("asking the store for its dialog", () => {
  const facts: RatingFacts = {
    moment: RATING_MOMENT.ATHKAR,
    now: NOW,
    newInstall: true,
    majorSince: iso(NOW - DAY),
    version: "3.0.1",
    lastVersion: null,
    lastAskedAt: null,
    launches: 1,
    moreCardShownToday: false,
  };

  it.each([RATING_MOMENT.ATHKAR, RATING_MOMENT.UMRAH])(
    "is due the first time after %s",
    (moment) => {
      expect(isRatingDue({ ...facts, moment })).toBe(true);
    }
  );

  it("is never due for an install that is not new", () => {
    expect(isRatingDue({ ...facts, newInstall: false })).toBe(false);
  });

  it("is due once per version", () => {
    expect(isRatingDue({ ...facts, lastVersion: "3.0.1" })).toBe(false);
  });

  it("waits 120 days and 5 launches before a second ask", () => {
    const again = {
      ...facts,
      lastVersion: "3.0.0",
      lastAskedAt: NOW - RATING_GAP_MS,
      launches: 5,
    };
    expect(isRatingDue(again)).toBe(true);
    expect(isRatingDue({ ...again, lastAskedAt: NOW - RATING_GAP_MS + 1 })).toBe(false);
    expect(isRatingDue({ ...again, launches: 4 })).toBe(false);
  });

  it("needs 7 days and 5 launches on a plain return to Today", () => {
    const back = {
      ...facts,
      moment: RATING_MOMENT.RETURN_TO_TODAY,
      majorSince: iso(NOW - PROMPT_MIN_AGE_MS),
      launches: 5,
    };
    expect(isRatingDue(back)).toBe(true);
    expect(isRatingDue({ ...back, launches: 4 })).toBe(false);
    expect(isRatingDue({ ...back, majorSince: iso(NOW - PROMPT_MIN_AGE_MS + 1) })).toBe(false);
    expect(isRatingDue({ ...back, majorSince: null })).toBe(false);
  });

  it("keeps off a day the new-user card showed", () => {
    expect(isRatingDue({ ...facts, moreCardShownToday: true })).toBe(false);
  });
});
