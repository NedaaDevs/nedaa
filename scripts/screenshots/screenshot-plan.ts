import { QIBLA_PRESET } from "@/constants/Screenshot";
import type { Platform } from "./devices.ts";
import type { Locale, Theme } from "./locales.ts";

export const SCREEN_STATE = { READY: "ready", NOT_READY: "not-ready" } as const;

type ReadyScreen = {
  state: typeof SCREEN_STATE.READY;
  // The app preset the deep link names; null for a cell drawn only as text.
  seed: string | null;
  // An id that shows only once the content has loaded; the capture waits for it.
  content?: string;
  // An id shown while the screen loads; the capture fails if it stays.
  loading?: string;
};

type NotReadyScreen = {
  state: typeof SCREEN_STATE.NOT_READY;
  seed: string;
  // Printed on every run that skips the screen.
  why: string;
};

export type ScreenEntry = ReadyScreen | NotReadyScreen;

// Every capture target, in capture order. A screen's readiness lives here and
// nowhere else: a run skips a not-ready screen and names it in the output.
export const SCREENS = {
  "prayer-times": { state: SCREEN_STATE.READY, seed: "makkah-dhuhr-1h33m", content: "today-focus" },
  "quran-listening": {
    state: SCREEN_STATE.READY,
    seed: "al-kahf-paused",
    content: "audio-player-bar",
    loading: "quran-listen-skeleton",
  },
  umrah: { state: SCREEN_STATE.READY, seed: "sai-2-of-4" },
  "hijri-calendar": { state: SCREEN_STATE.READY, seed: "default", content: "hijri-content" },
  qibla: { state: SCREEN_STATE.READY, seed: QIBLA_PRESET.MADINAH_ALIGNED_176 },
  qada: { state: SCREEN_STATE.READY, seed: "missed-3-2-4-1-2" },
  athkar: { state: SCREEN_STATE.READY, seed: "morning-3-of-10" },
  "athkar-with-audio": { state: SCREEN_STATE.READY, seed: "track-2-at-1m14s" },
  privacy: { state: SCREEN_STATE.READY, seed: null },
  quran: {
    state: SCREEN_STATE.NOT_READY,
    seed: "al-kahf-page-293",
    why: "the reader is being rebuilt",
  },
  "reliable-alarms": {
    state: SCREEN_STATE.READY,
    seed: "fajr-ringing",
    content: "emergency-quiet-button",
  },
  // The link opens the alarm's task; its board shows once the task draws.
  "alarm-challenge": { state: SCREEN_STATE.READY, seed: "fajr-ringing", content: "dhikr-slot" },
  tools: { state: SCREEN_STATE.NOT_READY, seed: "default", why: "the grid is about to change" },
} as const satisfies Record<string, ScreenEntry>;

export type ScreenKey = keyof typeof SCREENS;
export type ScreenRegistry = Record<ScreenKey, ScreenEntry>;

export const isScreenKey = (value: string): value is ScreenKey => Object.hasOwn(SCREENS, value);

export const SCREEN_KEYS: readonly ScreenKey[] = Object.keys(SCREENS).filter(isScreenKey);

export type TargetPlatform = Platform;
export type Variant = "hero" | "honest" | "athkar";

export type PlanCell = {
  idx: number;
  screen: ScreenKey;
  variant: Variant;
  // Omitted = light. A screen may appear twice if the themes differ.
  theme?: Theme;
};

// Store order per platform. A not-ready cell keeps its number, so no ready
// cell's file name moves when it ships.
export const STORE_PLAN: Record<TargetPlatform, PlanCell[]> = {
  ios: [
    { idx: 1, screen: "prayer-times", variant: "hero" },
    { idx: 2, screen: "quran-listening", variant: "hero" },
    { idx: 3, screen: "umrah", variant: "hero" },
    { idx: 4, screen: "quran", variant: "hero" },
    { idx: 5, screen: "quran", variant: "hero", theme: "dark" },
    { idx: 6, screen: "athkar-with-audio", variant: "hero" },
    { idx: 7, screen: "qibla", variant: "hero" },
    { idx: 8, screen: "qada", variant: "hero" },
    { idx: 9, screen: "reliable-alarms", variant: "hero" },
    { idx: 10, screen: "tools", variant: "hero" },
    { idx: 11, screen: "privacy", variant: "honest" },
  ],
  android: [
    { idx: 1, screen: "prayer-times", variant: "hero" },
    { idx: 2, screen: "quran-listening", variant: "hero" },
    { idx: 3, screen: "umrah", variant: "hero" },
    { idx: 4, screen: "reliable-alarms", variant: "hero" },
    { idx: 5, screen: "quran", variant: "hero" },
    { idx: 6, screen: "athkar-with-audio", variant: "hero" },
    { idx: 7, screen: "qada", variant: "hero" },
    { idx: 8, screen: "tools", variant: "hero" },
    { idx: 9, screen: "privacy", variant: "honest" },
  ],
};

// Cells each store takes; only ready cells count.
export const STORE_CAP: Record<TargetPlatform, number> = { ios: 10, android: 8 };

export function fileStem(cell: Pick<PlanCell, "idx" | "screen">): string {
  return `${String(cell.idx).padStart(2, "0")}-${cell.screen}`;
}

const cellKey = (c: PlanCell): string => `${c.screen}:${c.theme ?? "light"}`;

export type Skipped = { label: string; why: string };

/** A plan's ready cells, and a reason for each one left out. */
export function readyCells(
  cells: readonly PlanCell[],
  screens: ScreenRegistry = SCREENS
): { cells: PlanCell[]; skipped: Skipped[] } {
  const skipped = cells.flatMap((cell) => {
    const entry = screens[cell.screen];
    return entry.state === SCREEN_STATE.NOT_READY
      ? [{ label: fileStem(cell), why: entry.why }]
      : [];
  });
  const kept = cells.filter((cell) => screens[cell.screen].state === SCREEN_STATE.READY);
  return { cells: kept, skipped };
}

// Throws if a cell names a screen the registry lacks, a slot number is held by no cell, a screen repeats in one theme, or
// more cells are ready than the store takes: each would drop or collide a slot.
export function validatePlan(
  cells: readonly PlanCell[],
  opts: { screens?: ScreenRegistry; cap?: number } = {}
): void {
  const unknown = cells.map((c) => c.screen).filter((screen) => !isScreenKey(screen));
  if (unknown.length) {
    throw new Error(
      `Unknown screen in plan: ${unknown.join(", ")}. Valid: ${SCREEN_KEYS.join(", ")}`
    );
  }
  const indices = cells.map((c) => c.idx).sort((a, b) => a - b);
  indices.forEach((idx, i) => {
    if (idx !== i + 1) {
      throw new Error(`Plan indices must be contiguous 1..N; got ${indices.join(",")}`);
    }
  });
  const keys = new Set(cells.map(cellKey));
  if (keys.size !== cells.length) {
    throw new Error(`Plan has duplicate screen/theme cells: ${cells.map(cellKey).join(",")}`);
  }
  if (opts.cap !== undefined) {
    const count = readyCells(cells, opts.screens).cells.length;
    if (count > opts.cap) {
      throw new Error(`Plan has ${count} ready cells; the store takes ${opts.cap}`);
    }
  }
}

export function planFor(platform: TargetPlatform): PlanCell[] {
  const plan = STORE_PLAN[platform];
  validatePlan(plan, { cap: STORE_CAP[platform] });
  return plan;
}

export type RawJob = { screen: ScreenKey; locale: Locale; theme: Theme };

// Ready screens in registry order, each in every locale and theme asked; a
// not-ready or text-only screen is skipped with a reason even when named.
export const rawMatrix = (opts: {
  locales: readonly Locale[];
  themes: readonly Theme[];
  screens?: ScreenRegistry;
  only?: readonly ScreenKey[];
}): { jobs: RawJob[]; skipped: Skipped[] } => {
  const screens = opts.screens ?? SCREENS;
  const wanted = SCREEN_KEYS.filter((key) => opts.only?.includes(key) ?? true);
  const skipped: Skipped[] = [];
  const jobs = wanted.flatMap((screen) => {
    const entry = screens[screen];
    if (entry.state === SCREEN_STATE.NOT_READY) {
      skipped.push({ label: screen, why: entry.why });
      return [];
    }
    if (entry.seed === null) {
      skipped.push({ label: screen, why: "drawn as text, nothing to capture" });
      return [];
    }
    return opts.locales.flatMap((locale) =>
      opts.themes.map((theme) => ({ screen, locale, theme }))
    );
  });
  return { jobs, skipped };
};

/** The seed a screen opens with; only a screen with something to capture has one. */
export const seedFor = (screen: ScreenKey): string => {
  const { seed } = SCREENS[screen] as ScreenEntry;
  if (seed === null) throw new Error(`${screen} is drawn as text and has no seed`);
  return seed;
};

/** Where a raw capture lives, under the raw folder. */
export const rawFile = (job: RawJob & { platform: Platform; device: string }): string =>
  `${job.platform}/${job.locale}/${job.theme}/${job.device}/${job.screen}.png`;
