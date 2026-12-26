/** kv-store key of the last version a review was asked on. */
export const LAST_PROMPTED_VERSION_KEY = "review_last_version_prompted";

/** kv-store key of when a review was last asked, in milliseconds. */
export const LAST_ASKED_AT_KEY = "review_last_asked_at";

/** How one attempt to ask the store for its dialog ended. */
export const RATING_RESULT = {
  /** The store was asked. It never says whether its dialog opened. */
  ASKED: "asked",
  /** This device's store has no dialog to ask for. */
  UNAVAILABLE: "unavailable",
  /** Not due, or the person had moved on. */
  SKIPPED: "skipped",
} as const;
export type RatingResult = (typeof RATING_RESULT)[keyof typeof RATING_RESULT];
