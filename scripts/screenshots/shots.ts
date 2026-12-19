import { z } from "zod";
import {
  ATHKAR_WITH_AUDIO_PRESET,
  QIBLA_PRESET,
  SCREENSHOT_SCREENS,
  SCREENSHOT_THEMES,
  type ScreenshotTheme,
  SCREENSHOT_SCENARIO,
} from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import { SHOT_STEP, shotStepSchema } from "@/screenshot-mode/shotSteps";

const scenarioSchema = z.enum(Object.values(SCREENSHOT_SCENARIO));

// One capture: a still when it has no steps and no length, else a film. The
// app performs the steps itself, in order, once the screen is ready.
const shotSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    screen: z.enum(SCREENSHOT_SCREENS),
    seed: z.string().min(1),
    // The day, city and clock the app sets; omitted, the preset's own.
    scenario: scenarioSchema.optional(),
    // A scenario for each locale's light and dark shot, in place of one.
    scenarioBy: z
      .record(z.enum(AppLocale), z.record(z.enum(SCREENSHOT_THEMES), scenarioSchema))
      .optional(),
    // Pins one theme; omitted, the shot follows the run's themes.
    theme: z.enum(SCREENSHOT_THEMES).optional(),
    // How long the film runs from the ready moment.
    durationMs: z.number().int().positive().optional(),
    steps: z.array(shotStepSchema).default([]),
  })
  .strict()
  .refine((shot) => shot.steps.length === 0 || shot.durationMs !== undefined, {
    message: "a shot with steps needs durationMs",
  })
  .refine((shot) => shot.scenario === undefined || shot.scenarioBy === undefined, {
    message: "a shot sets one scenario or a table of them, not both",
  });

export type Shot = z.infer<typeof shotSchema>;
export type ShotInput = z.input<typeof shotSchema>;

export const isFilm = (shot: Shot): boolean => shot.durationMs !== undefined;

/** Where a shot's file goes under the raw folder: a png, or an mp4 film. */
export const shotFile = (
  shot: Shot,
  where: { platform: string; locale: string; theme: string; device: string }
): string =>
  `${where.platform}/${where.locale}/${where.theme}/${where.device}/${shot.id}` +
  (isFilm(shot) ? ".mp4" : ".png");

/** The shots each theme takes: a pinned shot in its own theme, whatever the run asks. */
export const shotsByTheme = (
  shots: readonly Shot[],
  themes: readonly ScreenshotTheme[]
): { theme: ScreenshotTheme; shots: Shot[] }[] => {
  const pinned = shots.flatMap((shot) => (shot.theme === undefined ? [] : [shot.theme]));
  return [...new Set([...themes, ...pinned])]
    .map((theme) => ({
      theme,
      shots: shots.filter(
        (shot) => (shot.theme ?? (themes.includes(theme) ? theme : null)) === theme
      ),
    }))
    .filter((group) => group.shots.length > 0);
};

/** Validates shots; throws on a malformed one or a repeated id. */
export const parseShots = (input: readonly unknown[]): Shot[] => {
  const shots = z.array(shotSchema).parse(input);
  const seen = new Set<string>();
  for (const { id } of shots) {
    if (seen.has(id)) throw new Error(`shot id "${id}" appears twice`);
    seen.add(id);
  }
  return shots;
};

const wait = (ms: number) => ({ do: SHOT_STEP.WAIT, ms });

/** The shortest a film with motion runs; a static screen's film may be shorter. */
export const MIN_FILM_MS = 12000;

const { ORDINARY_DAY, RAMADAN_DAY, DHUL_HIJJAH_DAY, MADINAH_DAY } = SCREENSHOT_SCENARIO;
const S = SCREENSHOT_SCENARIO;

// One set per day: the screens agree on the city, the date and the clock.
const SCENARIO_SHOTS: readonly ShotInput[] = [
  { id: "day-times", screen: "prayer-times", seed: "makkah-dhuhr-1h33m", scenario: ORDINARY_DAY },
  { id: "day-fajr-alarm", screen: "reliable-alarms", seed: "fajr-ringing", scenario: ORDINARY_DAY },
  { id: "day-athkar", screen: "athkar", seed: "morning-34-of-100", scenario: ORDINARY_DAY },
  {
    id: "day-qibla",
    screen: "qibla",
    seed: QIBLA_PRESET.MADINAH_ALIGNED_176,
    scenario: MADINAH_DAY,
  },
  {
    id: "day-listening",
    screen: "quran-listening",
    seed: "al-kahf-playing-3-saved",
    scenario: ORDINARY_DAY,
  },
  { id: "day-calendar", screen: "hijri-calendar", seed: "default", scenario: ORDINARY_DAY },
  {
    id: "ramadan-times",
    screen: "prayer-times",
    seed: "makkah-dhuhr-1h33m",
    scenario: RAMADAN_DAY,
  },
  { id: "ramadan-athkar", screen: "athkar", seed: "evening-34-of-100", scenario: RAMADAN_DAY },
  { id: "ramadan-calendar", screen: "hijri-calendar", seed: "default", scenario: RAMADAN_DAY },
  {
    id: "dhul-hijjah-times",
    screen: "prayer-times",
    seed: "makkah-dhuhr-1h33m",
    scenario: DHUL_HIJJAH_DAY,
  },
  {
    id: "dhul-hijjah-calendar",
    screen: "hijri-calendar",
    seed: "default",
    scenario: DHUL_HIJJAH_DAY,
  },
  { id: "day-umrah", screen: "umrah", seed: "tawaf-lap-4-of-7", scenario: ORDINARY_DAY },
  { id: "dhul-hijjah-umrah", screen: "umrah", seed: "tawaf-lap-4-of-7", scenario: DHUL_HIJJAH_DAY },
];

// The home page's stills. The times shot's scenario sets its city and clock.
const WEBSITE_SHOTS: readonly ShotInput[] = [
  {
    id: "website-alarm-math",
    screen: "alarm-challenge",
    seed: "fajr-ringing-math",
    scenario: ORDINARY_DAY,
  },
  {
    id: "website-prayer-times",
    screen: "prayer-times",
    seed: "makkah-dhuhr-1h33m",
    scenarioBy: {
      [AppLocale.EN]: { light: S.MAKKAH_DAY, dark: S.MAKKAH_NIGHT },
      [AppLocale.AR]: { light: S.MAKKAH_DAY, dark: S.MAKKAH_NIGHT },
      [AppLocale.MS]: { light: S.MAKKAH_DAY, dark: S.MAKKAH_NIGHT },
      [AppLocale.UR]: { light: S.MAKKAH_DAY, dark: S.MAKKAH_NIGHT },
    },
  },
  {
    id: "website-athkar-playing",
    screen: "athkar-with-audio",
    seed: ATHKAR_WITH_AUDIO_PRESET.MORNING_PLAYING,
    scenario: ORDINARY_DAY,
  },
  // Recites from the seeded ayah; the reader follows the recitation word by word.
  {
    id: "website-quran-readalong",
    screen: "quran",
    seed: "al-kahf-page-293",
    scenario: ORDINARY_DAY,
    durationMs: MIN_FILM_MS + 2000,
    steps: [{ do: SHOT_STEP.PLAY_AUDIO }, wait(MIN_FILM_MS + 2000)],
  },
];

// Stills and films. Their content is a draft; edit this list, not the runner.
export const SHOTS: readonly ShotInput[] = [
  {
    id: "qada-home",
    screen: "qada",
    seed: "batches-4-3-2-done-5",
    scenario: ORDINARY_DAY,
  },
  {
    id: "qada-batches",
    screen: "qada-batches",
    seed: "batches-4-3-2-done-5",
    scenario: ORDINARY_DAY,
  },
  {
    id: "dhikr-board-pinned",
    screen: "alarm-challenge",
    seed: "fajr-ringing-pinned",
    scenario: ORDINARY_DAY,
  },
  {
    id: "athkar-short-first",
    screen: "athkar",
    seed: "morning-3-of-10-short-first",
    scenario: ORDINARY_DAY,
  },
  {
    id: "hijri-arafah",
    screen: "hijri-calendar",
    seed: "dhul-hijjah-1447-arafah",
    scenario: DHUL_HIJJAH_DAY,
  },
  {
    id: "prayer-countdown",
    screen: "prayer-times",
    seed: "makkah-dhuhr-1h33m",
    scenario: ORDINARY_DAY,
    durationMs: MIN_FILM_MS,
    steps: [{ do: SHOT_STEP.RUN_CLOCK }, wait(MIN_FILM_MS)],
  },
  {
    id: "tools-grid",
    screen: "tools",
    seed: "default",
    scenario: ORDINARY_DAY,
    durationMs: 4000,
    steps: [wait(4000)],
  },
  {
    id: "athkar-audio",
    screen: "athkar-with-audio",
    seed: ATHKAR_WITH_AUDIO_PRESET.MORNING_COUNTED,
    scenario: ORDINARY_DAY,
    // Long enough for one repeat to end, so the count moves.
    durationMs: 28_000,
    steps: [{ do: SHOT_STEP.PLAY_AUDIO }, wait(28_000)],
  },
  { id: "quran-page", screen: "quran", seed: "al-kahf-page-293", scenario: ORDINARY_DAY },
  {
    id: "quran-page-turn",
    screen: "quran",
    seed: "al-kahf-page-293",
    scenario: ORDINARY_DAY,
    durationMs: MIN_FILM_MS,
    steps: [wait(2000), { do: SHOT_STEP.NEXT_PAGE }, wait(MIN_FILM_MS - 2000)],
  },
  {
    id: "quran-recitation",
    screen: "quran",
    seed: "al-kahf-page-293",
    scenario: ORDINARY_DAY,
    theme: "dark",
    durationMs: MIN_FILM_MS,
    steps: [{ do: SHOT_STEP.PLAY_AUDIO }, wait(MIN_FILM_MS)],
  },
  {
    id: "quran-recitation-light",
    screen: "quran",
    seed: "al-kahf-page-293",
    scenario: ORDINARY_DAY,
    theme: "light",
    durationMs: MIN_FILM_MS,
    steps: [{ do: SHOT_STEP.PLAY_AUDIO }, wait(MIN_FILM_MS)],
  },
  {
    id: "fajr-alarm",
    screen: "reliable-alarms",
    seed: "fajr-ringing",
    scenario: ORDINARY_DAY,
    durationMs: MIN_FILM_MS,
    steps: [wait(2000), { do: SHOT_STEP.OPEN, target: "task" }, wait(MIN_FILM_MS - 2000)],
  },
  ...SCENARIO_SHOTS,
  ...WEBSITE_SHOTS,
];
