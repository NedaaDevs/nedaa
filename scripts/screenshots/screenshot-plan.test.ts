import { describe, expect, test } from "bun:test";
import {
  SCREENS,
  SCREEN_KEYS,
  SCREEN_STATE,
  STORE_PLAN,
  fileStem,
  parseScreensFilter,
  planFor,
  rawMatrix,
  readyCells,
  validatePlan,
  type PlanCell,
  type ScreenKey,
  type ScreenRegistry,
} from "./screenshot-plan.ts";

const ready = (seed = "default") => ({ state: SCREEN_STATE.READY, seed }) as const;
const notReady = (why = "not built") =>
  ({ state: SCREEN_STATE.NOT_READY, seed: "x", why }) as const;

/** Every screen ready, so a test can flip one without restating the rest. */
const allReady = (): ScreenRegistry =>
  Object.fromEntries(SCREEN_KEYS.map((key) => [key, ready()])) as ScreenRegistry;

describe("store plan", () => {
  test("both platforms validate", () => {
    expect(() => planFor("ios")).not.toThrow();
    expect(() => planFor("android")).not.toThrow();
  });

  test("both platforms lead with prayer times, Quran Listening and Umrah", () => {
    for (const platform of ["ios", "android"] as const) {
      const lead = STORE_PLAN[platform].slice(0, 3).map((c) => c.screen);
      expect(lead).toEqual(["prayer-times", "quran-listening", "umrah"]);
    }
  });

  test("privacy closes both plans as the honest text cell", () => {
    for (const platform of ["ios", "android"] as const) {
      const last = STORE_PLAN[platform].at(-1);
      expect(last?.screen).toBe("privacy");
      expect(last?.variant).toBe("honest");
    }
  });

  test("ios keeps the reader in light and dark", () => {
    const iosQuran = STORE_PLAN.ios.filter((c) => c.screen === "quran");
    expect(iosQuran.map((c) => c.theme)).toEqual([undefined, "dark"]);
  });

  test("fileStem zero-pads the index", () => {
    expect(fileStem({ idx: 2, screen: "qibla" })).toBe("02-qibla");
  });
});

describe("validatePlan", () => {
  test("rejects a screen key the registry does not hold", () => {
    expect(() =>
      validatePlan([{ idx: 1, screen: "widgets" as ScreenKey, variant: "hero" }])
    ).toThrow(/Unknown screen in plan: widgets/);
  });
  test("allows one screen in two themes but not the same theme twice", () => {
    expect(() =>
      validatePlan([
        { idx: 1, screen: "quran", variant: "hero" },
        { idx: 2, screen: "quran", variant: "hero", theme: "dark" },
      ])
    ).not.toThrow();
    expect(() =>
      validatePlan([
        { idx: 1, screen: "quran", variant: "hero", theme: "dark" },
        { idx: 2, screen: "quran", variant: "hero", theme: "dark" },
      ])
    ).toThrow();
  });

  test("rejects a slot number no cell holds", () => {
    expect(() =>
      validatePlan([
        { idx: 1, screen: "qibla", variant: "hero" },
        { idx: 3, screen: "qada", variant: "hero" },
      ])
    ).toThrow(/contiguous/);
  });

  test("accepts a slot held by a screen that is not ready", () => {
    const screens = { ...allReady(), quran: notReady() };
    expect(() =>
      validatePlan(
        [
          { idx: 1, screen: "qibla", variant: "hero" },
          { idx: 2, screen: "quran", variant: "hero" },
          { idx: 3, screen: "qada", variant: "hero" },
        ],
        { screens }
      )
    ).not.toThrow();
  });

  test("rejects more ready cells than the store takes", () => {
    const cells: PlanCell[] = [
      { idx: 1, screen: "qibla", variant: "hero" },
      { idx: 2, screen: "qada", variant: "hero" },
      { idx: 3, screen: "umrah", variant: "hero" },
    ];
    expect(() => validatePlan(cells, { screens: allReady(), cap: 2 })).toThrow(/store takes 2/);
    const screens = { ...allReady(), umrah: notReady() };
    expect(() => validatePlan(cells, { screens, cap: 2 })).not.toThrow();
  });
});

describe("readyCells", () => {
  const cells: PlanCell[] = [
    { idx: 1, screen: "prayer-times", variant: "hero" },
    { idx: 2, screen: "quran", variant: "hero" },
    { idx: 3, screen: "quran", variant: "hero", theme: "dark" },
    { idx: 4, screen: "qada", variant: "hero" },
  ];

  test("skips a screen that is not ready, with its reason", () => {
    const screens = { ...allReady(), quran: notReady("being rebuilt") };
    const { cells: kept, skipped } = readyCells(cells, screens);
    expect(kept.map((c) => c.screen)).toEqual(["prayer-times", "qada"]);
    expect(skipped).toEqual([
      { label: "02-quran", why: "being rebuilt" },
      { label: "03-quran", why: "being rebuilt" },
    ]);
  });

  test("keeps every file name when a screen becomes ready", () => {
    const before = readyCells(cells, { ...allReady(), quran: notReady() }).cells.map(fileStem);
    const after = readyCells(cells, allReady()).cells.map(fileStem);
    expect(before).toEqual(["01-prayer-times", "04-qada"]);
    expect(after).toEqual(["01-prayer-times", "02-quran", "03-quran", "04-qada"]);
  });
});

describe("parseScreensFilter", () => {
  test("reads a comma list of keys", () => {
    expect(parseScreensFilter("umrah, prayer-times")).toEqual(["umrah", "prayer-times"]);
  });

  test("rejects an unknown key and names the valid ones", () => {
    expect(() => parseScreensFilter("umrah,nope")).toThrow(/nope.*prayer-times/s);
  });

  test("rejects an empty list", () => {
    expect(() => parseScreensFilter(" , ")).toThrow();
  });
});

describe("rawMatrix", () => {
  test("captures every ready screen in en and ar, light and dark, in registry order", () => {
    const screens = { ...allReady(), quran: notReady() };
    const { jobs } = rawMatrix({ screens, only: ["umrah", "prayer-times"] });
    expect(jobs.map((j) => `${j.screen}/${j.locale}/${j.theme}`)).toEqual([
      "prayer-times/en/light",
      "prayer-times/en/dark",
      "prayer-times/ar/light",
      "prayer-times/ar/dark",
      "umrah/en/light",
      "umrah/en/dark",
      "umrah/ar/light",
      "umrah/ar/dark",
    ]);
  });

  test("skips a screen that is not ready, even when the filter names it", () => {
    const screens = { ...allReady(), quran: notReady("being rebuilt") };
    const { jobs, skipped } = rawMatrix({ screens, only: ["quran", "qada"] });
    expect(new Set(jobs.map((j) => j.screen))).toEqual(new Set(["qada"]));
    expect(skipped).toEqual([{ label: "quran", why: "being rebuilt" }]);
  });

  test("leaves out a screen drawn only as text", () => {
    const screens = { ...allReady(), privacy: { state: SCREEN_STATE.READY, seed: null } } as const;
    const { jobs, skipped } = rawMatrix({ screens });
    expect(jobs.some((j) => j.screen === "privacy")).toBe(false);
    expect(skipped.map((s) => s.label)).toContain("privacy");
  });

  test("runs the whole registry without a filter", () => {
    const { jobs } = rawMatrix({ screens: allReady() });
    expect(jobs).toHaveLength(SCREEN_KEYS.length * 4);
  });
});

describe("screen registry", () => {
  test("marks the screens with no V3 build as not ready", () => {
    for (const key of ["quran", "reliable-alarms", "tools"] as const) {
      expect(SCREENS[key].state).toBe(SCREEN_STATE.NOT_READY);
    }
  });

  test("marks the lead three as ready", () => {
    for (const key of ["prayer-times", "quran-listening", "umrah"] as const) {
      expect(SCREENS[key].state).toBe(SCREEN_STATE.READY);
    }
  });
});
