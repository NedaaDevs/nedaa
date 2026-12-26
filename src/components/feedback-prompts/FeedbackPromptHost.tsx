import { useEffect, useEffectEvent, useRef, useState } from "react";
import { router, usePathname } from "expo-router";

import { useAppCovered } from "@/components/ui/actionsheet/cover";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  INVITE_SETTLE_MS,
  PROMPT_ENTRY,
  PROMPT_STATE,
  RATING_MIN_IN_APP_MS,
  RATING_MOMENT,
  RATING_MOMENT_FRESH_MS,
} from "@/constants/FeedbackPrompts";
import { FIRST_VERSION_ORIGIN, RECORDING_SINCE_MAJOR } from "@/constants/FirstVersion";
import { useBusyMoment } from "@/hooks/useBusyMoment";
import { useWhatsNew } from "@/hooks/useWhatsNew";
import { sendQueuedPrompts } from "@/services/feedbackPrompts";
import { getMajorHistory } from "@/services/firstVersion";
import { useDebugModeStore } from "@/stores/debugMode";
import { useFeedbackPromptsStore } from "@/stores/feedbackPrompts";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { noteRatingMoment, useRatingMomentStore } from "@/stores/ratingMoment";
import { onForeground, waitWhileActive } from "@/utils/appForeground";
import { isPendingReportActionable, readPendingReport } from "@/utils/crashHandler";
import {
  hasSettledIn,
  isNearPrayer,
  isQuranPath,
  localDay,
  mayShowMoreCard,
} from "@/utils/feedbackPromptRules";
import { readOffline } from "@/utils/network";
import { getLastRatingAskedAt, promptReviewIfEligible } from "@/utils/reviewPrompt";

const TODAY = BACK_DESTINATION.HOME.href;
const QUESTIONS = BACK_DESTINATION.FEEDBACK_QUESTIONS.href;

const nearPrayerNow = (): boolean => {
  const { yesterdayTimings, todayTimings, tomorrowTimings } = usePrayerTimesStore.getState();
  return isNearPrayer(Date.now(), [yesterdayTimings, todayTimings, tomorrowTimings]);
};

const crashAsks = (): boolean => {
  const report = readPendingReport();
  return report !== null && isPendingReportActionable(report);
};

/** Used for a week or more, by someone who started as `origin` before or on this major. */
const settledAs = (
  origin: typeof FIRST_VERSION_ORIGIN.UPGRADE | typeof FIRST_VERSION_ORIGIN.NEW_INSTALL
): boolean => {
  const history = getMajorHistory(RECORDING_SINCE_MAJOR);
  if (history === null || history.origin !== origin) return false;
  if (origin === FIRST_VERSION_ORIGIN.UPGRADE && (history.startMajor ?? 0) >= RECORDING_SINCE_MAJOR)
    return false;
  const { openedDays } = useFeedbackPromptsStore.getState();
  return hasSettledIn({ now: Date.now(), majorSince: history.since, openedDays });
};

const noteOpening = (first: boolean) => {
  const store = useFeedbackPromptsStore.getState();
  const now = new Date();
  const today = localDay(now);
  store.countDay(today);
  // Questions still open at a cold start were cut off by the last run's end.
  if (first) store.finish(false);

  if (store.more === PROMPT_STATE.WAITING && settledAs(FIRST_VERSION_ORIGIN.NEW_INSTALL)) {
    store.presentMore();
  }
  const { more, moreShownDays: shownDays } = useFeedbackPromptsStore.getState();
  const askedAt = getLastRatingAskedAt();
  const ratingDay = askedAt === null ? null : localDay(new Date(askedAt));
  if (more === PROMPT_STATE.CARD && mayShowMoreCard({ today, shownDays, ratingDay })) {
    store.noteMoreShown(today);
  }
  void sendQueuedPrompts();
};

const ActiveHost = () => {
  const pathname = usePathname();
  const { hydrated, busy } = useBusyMoment();
  const covered = useAppCovered();
  const { shouldPresent: whatsNewDue } = useWhatsNew();
  const pending = useRatingMomentStore((state) => state.pending);
  const [openings, setOpenings] = useState(0);
  const openedAt = useRef(0);
  const lastPath = useRef(pathname);

  const isQuiet = useEffectEvent(
    () => !busy && !covered && !whatsNewDue && !crashAsks() && !nearPrayerNow()
  );
  const isStillOn = useEffectEvent((path: string) => pathname === path);

  useEffect(() => {
    openedAt.current = Date.now();
    const subscription = onForeground(() => {
      openedAt.current = Date.now();
      setOpenings((count) => count + 1);
    });
    return () => subscription.remove();
  }, []);

  // Looked at once per opening, so the page never lands on someone mid-use.
  useEffect(() => {
    if (!hydrated) return;
    noteOpening(openings === 0);
    let live = true;
    const isInviteDue = () =>
      live &&
      isStillOn(TODAY) &&
      isQuiet() &&
      useFeedbackPromptsStore.getState().invite === PROMPT_STATE.WAITING &&
      settledAs(FIRST_VERSION_ORIGIN.UPGRADE);

    const invite = async () => {
      if (!(await waitWhileActive(INVITE_SETTLE_MS)) || !isInviteDue()) return;
      if ((await readOffline()) || !isInviteDue()) return;
      useFeedbackPromptsStore.getState().presentInvite();
      router.push({ pathname: QUESTIONS, params: { start: PROMPT_ENTRY.INVITE } });
    };
    void invite();
    return () => {
      live = false;
    };
  }, [hydrated, openings]);

  useEffect(() => {
    if (pending === null || pathname === pending.leaving) return;
    useRatingMomentStore.getState().take();
    if (Date.now() - pending.notedAt > RATING_MOMENT_FRESH_MS) return;
    void promptReviewIfEligible(
      pending.moment,
      () => isStillOn(pathname) && !isQuranPath(pathname) && pathname !== QUESTIONS && isQuiet()
    );
  }, [pending, pathname]);

  useEffect(() => {
    const from = lastPath.current;
    lastPath.current = pathname;
    if (pathname !== TODAY || from === TODAY || from === QUESTIONS) return;
    if (Date.now() - openedAt.current < RATING_MIN_IN_APP_MS) return;
    if (useRatingMomentStore.getState().pending !== null) return;
    noteRatingMoment({ moment: RATING_MOMENT.RETURN_TO_TODAY, leaving: null });
  }, [pathname]);

  return null;
};

/** Opens the prompts that open by themselves. */
export const FeedbackPromptHost = () => {
  const enabled = useDebugModeStore((state) => state.isEnabled);
  return enabled ? <ActiveHost /> : null;
};
