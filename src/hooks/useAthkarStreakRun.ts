import { useShallow } from "zustand/react/shallow";

import { ATHKAR_SESSIONS } from "@/constants/Athkar";
import { sessionFinished, useAthkarStore } from "@/stores/athkar";
import { dateIntToString } from "@/utils/athkar";

export type StreakRun = {
  days: number;
  /** The store counts the day on screen; until then `days` only holds the line's place. */
  credited: boolean;
};

/**
 * Days in a row with morning and evening finished, once the day on screen has
 * both. The credit lands seconds after the second finish, so until then the
 * run is one more than the stored one.
 */
export const useAthkarStreakRun = (): StreakRun | undefined =>
  useAthkarStore(
    useShallow(({ settings, progressDay, streak, currentProgress, todayCompleted }) => {
      if (!settings.showStreak || progressDay === null) return undefined;
      if (streak.lastCompletedDate === dateIntToString(progressDay))
        return { days: streak.currentStreak, credited: true };
      const finished = ATHKAR_SESSIONS.every(
        (session) => todayCompleted[session] || sessionFinished(currentProgress, session)
      );
      return finished ? { days: streak.currentStreak + 1, credited: false } : undefined;
    })
  );
