import type {
  CountedRite,
  Gender,
  MiqatId,
  PreChecklistId,
  StageId,
  TimedRite,
  UmrahFinish,
  UmrahNoteDrawing,
  UmrahStepContent,
} from "@/enums/umrah";

import type { QuranRef } from "@/types/quran";

export type { CountedRite, MiqatId, PreChecklistId, StageId, TimedRite } from "@/enums/umrah";

export type DuaContent = {
  id: string;
  /** The words as written; a du'a with `verse` draws them only as a fallback. */
  arabic: string;
  /** The verse the du'a quotes, drawn in the Quran font by reference. */
  verse?: QuranRef;
  transliteration: Record<string, string>;
  translation: Record<string, string>;
  audioKey?: string;
  source: string;
  /** Who said it and who narrated it, shown under the du'a in every language. */
  narrationKey?: string;
  repeatCount?: number;
};

export type SubStepType = "instruction" | "dua" | "checklist" | "count" | "reference";

/** Locale keys for a line that differs for men and women. */
export type AudienceKeys = {
  men: string;
  women: string;
  /** The line when the guide shows both; otherwise both lines are shown. */
  both?: string;
};

export type SubStep = {
  id: string;
  type: SubStepType;
  titleKey: string;
  descriptionKey?: string;
  /** The description, where it differs for men and women. */
  audienceDescription?: AudienceKeys;
  /** A ruling for men, for women, or for each, set apart under the description. */
  audienceNote?: Partial<AudienceKeys> & {
    /** Drawn after the dua card instead of before it. */
    afterDua?: boolean;
    /** A drawing beside the men's line. */
    menDrawing?: UmrahNoteDrawing;
  };
  /** What the step draws beyond its text and dua. */
  content?: UmrahStepContent;
  /** The person may skip the step. */
  optional?: boolean;
  /** The checklist may be left for later, to finish after the rite. */
  deferrable?: boolean;
  dua?: DuaContent;
  checklistItems?: string[];
  /** The rite whose seven laps the step counts. */
  counts?: CountedRite;
  /** The last lap the audience note shows on; every lap without it. */
  noteThroughLap?: number;
};

export type Stage = {
  id: StageId;
  titleKey: string;
  subtitleKey: string;
  iconName: string;
  steps: SubStep[];
};

/** One time a rite's steps were open: entered, then left. ISO instants. */
export type RiteVisit = {
  rite: TimedRite;
  enteredAt: string;
  leftAt: string;
};

/** When each lap of a rite was counted, oldest first; the count is its length. */
export type LapCounts = Record<CountedRite, string[]>;

/** The visit still open: its rite and when it was entered. */
export type OpenVisit = {
  rite: TimedRite;
  enteredAt: string;
  /** Set once the guide has asked whether the rite ended earlier. */
  asked?: boolean;
};

export type UmrahRecord = {
  id: string;
  /** The first Tawaf entry; for an old record, when its timing began. */
  startedAt: string;
  /** The last Tahallul exit; for an old record, when it was completed. */
  completedAt: string;
  durationMinutes: number;
  /** Day, month and year in Makkah, as numbers: "12 6 1448". */
  hijriDate: string;
  /** The Gregorian day in Makkah: "2026-11-23". */
  gregorianDate: string;
  /** Null for an old record, saved with one total and no breakdown. */
  visits: RiteVisit[] | null;
  /** The visits as first recorded, when they differ from `visits`; otherwise null. */
  originalVisits: RiteVisit[] | null;
  correctedAt: string | null;
  finishedBy: UmrahFinish;
  /** Whether the record has been opened. A new record starts false. */
  seen: boolean;
  /** Went on after a long absence: its total is the sum of its visits. */
  resumed: boolean;
};

export type ActiveProgress = {
  currentStageIndex: number;
  currentStepIndex: number;
  completedStages: StageId[];
  checklistState: Record<string, boolean>;
  visits: RiteVisit[];
  openVisit: OpenVisit | null;
  /** Set only for an Umrah begun before visits were kept. */
  legacyStartedAt: string | null;
  laps: LapCounts;
  /** The last step taken; the time away counts from it. */
  updatedAt: string;
  /** Set once the Umrah goes on after a long absence; absent until then. */
  resumedAfterAbsence?: boolean;
  /** Resting after the rite just finished; cleared when the next begins. */
  resting?: boolean;
};

export type { Gender } from "@/enums/umrah";

export type MiqatPoint = {
  id: MiqatId;
  nameAr: string;
  nameEn: string;
  alternateNameAr?: string;
  alternateNameEn?: string;
  distanceFromMakkahKm: number;
  /** Where a person comes from to reach Makkah through this miqat. */
  originKey: string;
  isInsideMakkah: boolean;
};

export type IhramProhibition = {
  id: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  appliesTo: Gender;
};

export type PreChecklistItem = {
  id: PreChecklistId;
  titleKey: string;
};
