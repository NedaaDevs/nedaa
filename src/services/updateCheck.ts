import { APP_RELEASES } from "@/constants/ApiRoutes";
import { SURVEY_USER_AGENT } from "@/constants/FeedbackPrompts";
import {
  UPDATE_CHECK_TIMEOUT_MS,
  UPDATE_RESULT,
  UPDATE_STATUS,
  type PlainUpdateResultKind,
} from "@/constants/UpdateCheck";
import { useUpdateCheckStore } from "@/stores/updateCheck";
import { AppLogger } from "@/utils/appLogger";
import { appVersion } from "@/utils/appVersion";
import { errorText } from "@/utils/errorText";
import { readOffline } from "@/utils/network";
import { offersUpdateCheck } from "@/utils/updateCheckOffered";
import { withDeadline } from "@/utils/withTimeout";
import {
  isCheckDue,
  isNewerVersion,
  isVersion,
  readRelease,
  type Release,
  saysNoRelease,
} from "@/utils/updateRules";

const log = AppLogger.create("app");

type Available = typeof UPDATE_RESULT.AVAILABLE;
export type UpdateResult =
  | { readonly kind: Available; readonly release: Release }
  | { readonly kind: PlainUpdateResultKind };

const failed = (reason: string): UpdateResult => {
  log.w("UpdateCheck", `No result: ${reason}`);
  return { kind: UPDATE_RESULT.FAILED };
};

const askServer = async (signal: AbortSignal): Promise<UpdateResult> => {
  // The base already includes the /v3 prefix (see .env EXPO_PUBLIC_API_URL).
  const base = process.env.EXPO_PUBLIC_API_URL;
  if (!base) return failed("no server address");

  const response = await fetch(`${base}${APP_RELEASES.LATEST}`, {
    // Names the app alone: no version, phone, person or place.
    headers: { Accept: "application/json", "User-Agent": SURVEY_USER_AGENT },
    credentials: "omit",
    signal,
  });
  if (response.status === UPDATE_STATUS.TOO_MANY) return { kind: UPDATE_RESULT.RATE_LIMITED };
  if (response.status === UPDATE_STATUS.NO_RELEASE) {
    const body: unknown = await response.json().catch(() => null);
    if (!saysNoRelease(body)) return failed("unknown 404");
    // A withdrawn release is no longer offered.
    useUpdateCheckStore.getState().noteLatest(null);
    return { kind: UPDATE_RESULT.NO_RELEASE };
  }
  if (!response.ok) return failed(`status ${response.status}`);

  const release = readRelease(await response.json());
  const installed = appVersion();
  if (!release || !isVersion(installed)) return failed("unreadable release or version");

  useUpdateCheckStore.getState().noteLatest(release);
  return isNewerVersion(release.version, installed)
    ? { kind: UPDATE_RESULT.AVAILABLE, release }
    : { kind: UPDATE_RESULT.UP_TO_DATE };
};

const askWithinTime = async (): Promise<UpdateResult> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPDATE_CHECK_TIMEOUT_MS);
  try {
    return await askServer(controller.signal);
  } finally {
    clearTimeout(timer);
  }
};

// Every failure, a storage write included, ends as a result and never a throw.
const runCheck = async (): Promise<UpdateResult> => {
  try {
    const offline = await withDeadline(readOffline, UPDATE_CHECK_TIMEOUT_MS, "network state");
    if (offline) return { kind: UPDATE_RESULT.OFFLINE };
    useUpdateCheckStore.getState().noteChecked(Date.now());
    return await askWithinTime();
  } catch (error) {
    return failed(errorText(error));
  }
};

let running: Promise<UpdateResult> | null = null;

/** Asks for the latest release now; null in an install that never asks. */
export const checkForUpdate = async (): Promise<UpdateResult | null> => {
  if (!offersUpdateCheck()) return null;
  running ??= runCheck().finally(() => {
    running = null;
  });
  return running;
};

/** The automatic check: once a day at most, and silent whatever it finds. */
export const checkForUpdateIfDue = async (): Promise<void> => {
  if (!offersUpdateCheck()) return;
  const { autoCheck, lastCheckedAt } = useUpdateCheckStore.getState();
  if (autoCheck && isCheckDue(lastCheckedAt, Date.now())) await checkForUpdate();
};
