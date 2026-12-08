import type {
  EstimateSource,
  FIRST_VERSION_ORIGIN,
  FIRST_VERSION_SCHEMA,
  PriorStateKey,
} from "@/constants/FirstVersion";

/** A date that is not observed, only inferred, with where it came from. */
export type EstimatedDate = {
  readonly estimatedAt: string;
  readonly source: EstimateSource;
};

/** The first launch of a major on this device. */
export type MajorRow = {
  readonly major: number;
  readonly version: string;
  readonly firstSeenAt: string;
};

export type FirstVersionStart =
  | {
      readonly origin: typeof FIRST_VERSION_ORIGIN.NEW_INSTALL;
      readonly major: number;
      readonly version: string;
    }
  | {
      readonly origin: typeof FIRST_VERSION_ORIGIN.UPGRADE;
      readonly major: number;
      /** The last earlier version run; the first one is stored nowhere. */
      readonly lastPriorVersion: string | null;
      readonly setupCompleted: boolean;
      readonly estimatedStart: EstimatedDate | null;
    }
  | { readonly origin: typeof FIRST_VERSION_ORIGIN.UNKNOWN };

/** Start fixed once; its estimate filled once; `majors` grows per major. */
export type FirstVersionRecord = {
  readonly schema: typeof FIRST_VERSION_SCHEMA;
  readonly start: FirstVersionStart;
  /** Exact: when this record was created. */
  readonly recordedAt: string;
  readonly majors: readonly MajorRow[];
};

/** Raw earlier-state values, read before other startup code runs. */
export type PriorStateSnapshot = Readonly<Record<PriorStateKey, string | null>>;
