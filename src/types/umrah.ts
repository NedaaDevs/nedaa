import type { StageId, TimedRite, UmrahFinish } from "@/enums/umrah";

export type { StageId, TimedRite } from "@/enums/umrah";

export type DuaContent = {
  id: string;
  arabic: string;
  transliteration: Record<string, string>;
  translation: Record<string, string>;
  audioKey?: string;
  source: string;
  hadithSource?: string;
  hadithTranslation?: string;
  repeatCount?: number;
};

export type SubStepType = "instruction" | "dua" | "checklist" | "lap" | "reference";

export type SubStep = {
  id: string;
  type: SubStepType;
  titleKey: string;
  descriptionKey?: string;
  dua?: DuaContent;
  checklistItems?: string[];
  lapNumber?: number;
  lapDirection?: "safaToMarwa" | "marwaToSafa";
  route?: string;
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

/** The visit still open: its rite and when it was entered. */
export type OpenVisit = {
  rite: TimedRite;
  enteredAt: string;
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
  /** The last step taken; the auto reset counts from it. */
  updatedAt: string;
};

export type Gender = "male" | "female";

export type MiqatId =
  "dhul-hulayfah" | "juhfah" | "yalamlam" | "qarn-al-manazil" | "dhat-irq" | "tanim";

export type MiqatPoint = {
  id: MiqatId;
  nameAr: string;
  nameEn: string;
  alternateNameAr?: string;
  alternateNameEn?: string;
  distanceFromMakkahKm: number;
  fromDirections: string[];
  isInsideMakkah: boolean;
};

export type IhramProhibition = {
  id: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  appliesTo: "men" | "women" | "both";
  icon: string;
};

export type PreChecklistItem = {
  id: string;
  titleKey: string;
};
