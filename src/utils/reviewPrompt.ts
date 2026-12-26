import * as StoreReview from "expo-store-review";
import * as Application from "expo-application";
import Storage from "expo-sqlite/kv-store";

import { RATING_SETTLE_MS, type RatingMoment } from "@/constants/FeedbackPrompts";
import {
  FIRST_VERSION_ORIGIN,
  PRIOR_STATE_KEY,
  RECORDING_SINCE_MAJOR,
} from "@/constants/FirstVersion";
import {
  LAST_ASKED_AT_KEY,
  LAST_PROMPTED_VERSION_KEY,
  RATING_RESULT,
  type RatingResult,
} from "@/constants/ReviewPrompt";
import { getMajorHistory } from "@/services/firstVersion";
import { useDebugModeStore } from "@/stores/debugMode";
import { isMoreCardOut, useFeedbackPromptsStore } from "@/stores/feedbackPrompts";
import { waitWhileActive } from "@/utils/appForeground";
import { isRatingDue, localDay } from "@/utils/feedbackPromptRules";

const SESSIONS_KEY = PRIOR_STATE_KEY.SESSION_COUNT;
const SESSIONS_VERSION_KEY = PRIOR_STATE_KEY.SESSION_VERSION;

const appVersion = () => Application.nativeApplicationVersion ?? "unknown";

/**
 * Counts launches on the running version. The count resets on an update, so a
 * long-standing user still uses a new release for a while before it asks them
 * to rate it.
 */
export const trackAppSession = async (): Promise<void> => {
  try {
    const version = appVersion();
    const countedVersion = await Storage.getItemAsync(SESSIONS_VERSION_KEY);

    if (countedVersion !== version) {
      await Storage.setItemAsync(SESSIONS_VERSION_KEY, version);
      await Storage.setItemAsync(SESSIONS_KEY, "1");
      return;
    }

    const raw = await Storage.getItemAsync(SESSIONS_KEY);
    const count = (raw ? parseInt(raw, 10) : 0) + 1;
    await Storage.setItemAsync(SESSIONS_KEY, String(count));
  } catch {
    // Non-critical
  }
};

const readNumber = (raw: string | null): number | null => {
  const value = raw === null ? NaN : Number(raw);
  return Number.isFinite(value) ? value : null;
};

/** When a review was last asked; null before the first. */
export const getLastRatingAskedAt = (): number | null =>
  readNumber(Storage.getItemSync(LAST_ASKED_AT_KEY));

/** Forgets every ask, so the rules start again. */
export const forgetRatingAsks = (): void => {
  Storage.removeItemSync(LAST_PROMPTED_VERSION_KEY);
  Storage.removeItemSync(LAST_ASKED_AT_KEY);
};

const isDue = (moment: RatingMoment, now: Date): boolean => {
  const history = getMajorHistory(RECORDING_SINCE_MAJOR);
  const prompts = useFeedbackPromptsStore.getState();
  return isRatingDue({
    moment,
    now: now.getTime(),
    newInstall: history?.origin === FIRST_VERSION_ORIGIN.NEW_INSTALL,
    majorSince: history?.since ?? null,
    version: appVersion(),
    lastVersion: Storage.getItemSync(LAST_PROMPTED_VERSION_KEY),
    lastAskedAt: getLastRatingAskedAt(),
    launches: readNumber(Storage.getItemSync(SESSIONS_KEY)) ?? 0,
    moreCardShownToday: prompts.moreShownDays.includes(localDay(now)) || isMoreCardOut(prompts),
  });
};

/** Asks the store for its dialog now, whatever the rules say. */
export const askStoreForRating = async (): Promise<RatingResult> => {
  if (!(await StoreReview.hasAction())) return RATING_RESULT.UNAVAILABLE;
  await StoreReview.requestReview();
  return RATING_RESULT.ASKED;
};

/**
 * Asks after `moment` when the rules allow it and the person has stayed where
 * they landed. `mayAsk` is read again after the wait.
 */
export const promptReviewIfEligible = async (
  moment: RatingMoment,
  mayAsk: () => boolean
): Promise<RatingResult> => {
  if (!useDebugModeStore.getState().isEnabled) return RATING_RESULT.SKIPPED;
  try {
    if (!isDue(moment, new Date())) return RATING_RESULT.SKIPPED;
    if (!(await StoreReview.hasAction())) return RATING_RESULT.UNAVAILABLE;
    if (!(await waitWhileActive(RATING_SETTLE_MS)) || !mayAsk()) return RATING_RESULT.SKIPPED;
    // Another moment may have asked during the wait.
    if (!isDue(moment, new Date())) return RATING_RESULT.SKIPPED;

    // Marked before the request, not after. The store limits its dialog and
    // resolves either way, so a resolved call is no proof that it was shown.
    Storage.setItemSync(LAST_PROMPTED_VERSION_KEY, appVersion());
    Storage.setItemSync(LAST_ASKED_AT_KEY, String(Date.now()));
    await StoreReview.requestReview();
    return RATING_RESULT.ASKED;
  } catch {
    // Non-critical
    return RATING_RESULT.SKIPPED;
  }
};
