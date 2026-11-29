/** The eight named phases, in cycle order from new. */
export const MOON_PHASE = {
  NEW: "new",
  WAXING_CRESCENT: "waxingCrescent",
  FIRST_QUARTER: "firstQuarter",
  WAXING_GIBBOUS: "waxingGibbous",
  FULL: "full",
  WANING_GIBBOUS: "waningGibbous",
  LAST_QUARTER: "lastQuarter",
  WANING_CRESCENT: "waningCrescent",
} as const;
export type MoonPhaseId = (typeof MOON_PHASE)[keyof typeof MOON_PHASE];

/** Each phase's name, as the calendar writes and says it. */
export const MOON_PHASE_NAME_KEY: Record<MoonPhaseId, string> = {
  [MOON_PHASE.NEW]: "hijriCalendar.moon.phases.new",
  [MOON_PHASE.WAXING_CRESCENT]: "hijriCalendar.moon.phases.waxingCrescent",
  [MOON_PHASE.FIRST_QUARTER]: "hijriCalendar.moon.phases.firstQuarter",
  [MOON_PHASE.WAXING_GIBBOUS]: "hijriCalendar.moon.phases.waxingGibbous",
  [MOON_PHASE.FULL]: "hijriCalendar.moon.phases.full",
  [MOON_PHASE.WANING_GIBBOUS]: "hijriCalendar.moon.phases.waningGibbous",
  [MOON_PHASE.LAST_QUARTER]: "hijriCalendar.moon.phases.lastQuarter",
  [MOON_PHASE.WANING_CRESCENT]: "hijriCalendar.moon.phases.waningCrescent",
};

/**
 * Each phase's last day of the month, in day order from the 1st. The name
 * follows this table; the drawn shape follows the cycle fraction.
 */
export const MOON_PHASE_LAST_DAY = [
  { id: MOON_PHASE.WAXING_CRESCENT, lastDay: 6 },
  { id: MOON_PHASE.FIRST_QUARTER, lastDay: 8 },
  { id: MOON_PHASE.WAXING_GIBBOUS, lastDay: 13 },
  { id: MOON_PHASE.FULL, lastDay: 15 },
  { id: MOON_PHASE.WANING_GIBBOUS, lastDay: 21 },
  { id: MOON_PHASE.LAST_QUARTER, lastDay: 23 },
  { id: MOON_PHASE.WANING_CRESCENT, lastDay: 28 },
  { id: MOON_PHASE.NEW, lastDay: 30 },
] as const satisfies readonly { id: MoonPhaseId; lastDay: number }[];

/** The Hijri day whose evening the next month's crescent is sought. */
export const SIGHTING_DAY = 29;

/** The day whose moon stands for every phase in the legend. */
export const LEGEND_MOON_DAY = 10;

/** A small disc beside a date: its phase, or the crescent sighting. */
export const MOON_GLYPH_VARIANT = {
  DISC: "disc",
  SIGHTING: "sighting",
} as const;

/** A disc's look: always a full outline; a sighting fills nothing. */
export const MOON_DISC = {
  [MOON_GLYPH_VARIANT.DISC]: {
    color: "$fg",
    stroke: 2.4,
    dash: undefined,
    testID: "moon-disc",
  },
  [MOON_GLYPH_VARIANT.SIGHTING]: {
    color: "$accent",
    stroke: 3,
    dash: "4 3",
    testID: "moon-disc-sighting",
  },
} as const;

/** The disc's geometry in its 24-unit box. */
export const MOON_DISC_BOX = { viewBox: "0 0 24 24", centre: 12, radius: 9 } as const;

/** Test ids for a disc's parts; the screen reader sees none of them. */
export const MOON_DISC_PART = {
  LIT: "moon-disc-lit",
  OUTLINE: "moon-disc-outline",
  GROUND: "moon-disc-ground",
} as const;
