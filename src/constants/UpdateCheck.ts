import { ONE_DAY_MS } from "@/utils/phase";

/** Whether the app looks for updates by itself before the person chooses. */
export const AUTO_UPDATE_CHECK_DEFAULT = true;

/** Where every release page lives; no other address is opened. */
export const REPOSITORY_URL = "https://github.com/nedaa-app/nedaa/";

export const UPDATE_CHECK_GAP_MS = ONE_DAY_MS;
export const UPDATE_CHECK_TIMEOUT_MS = 15_000;

/** The server's answers that mean something other than a failure. */
export const UPDATE_STATUS = { NO_RELEASE: 404, TOO_MANY: 429 } as const;
/** The body code that tells "no release" from a missing route, both 404. */
export const NO_RELEASE_CODE = 404600;

/** Results that carry no release. */
const PLAIN_UPDATE_RESULT = {
  UP_TO_DATE: "upToDate",
  NO_RELEASE: "noRelease",
  RATE_LIMITED: "rateLimited",
  OFFLINE: "offline",
  FAILED: "failed",
} as const;
export type PlainUpdateResultKind = (typeof PLAIN_UPDATE_RESULT)[keyof typeof PLAIN_UPDATE_RESULT];

export const UPDATE_RESULT = { AVAILABLE: "available", ...PLAIN_UPDATE_RESULT } as const;

/** Apps that install from F-Droid, and so deliver its updates themselves. */
export const F_DROID_CLIENTS: readonly string[] = [
  "org.fdroid.fdroid",
  "org.fdroid.basic",
  "org.fdroid.fdroid.privileged",
  "com.machiav3lli.fdroid",
  "com.looker.droidify",
  "eu.bubu1.fdroidclassic",
  "com.aurora.adroid",
];
