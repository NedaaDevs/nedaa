import { useEffect, useRef } from "react";

import type { RatingMoment } from "@/constants/FeedbackPrompts";
import { noteRatingMoment } from "@/stores/ratingMoment";

type Options = {
  /** What the person finished is on the screen in front of them. */
  armed: boolean;
  moment: RatingMoment;
  /** The path of the screen that shows it. */
  path: string;
};

/** Notes the moment once a finished thing is left, by any way out of it. */
export const useRatingOnLeave = ({ armed, moment, path }: Options) => {
  // The screen being left: null while it stays, undefined for no moment.
  const leaving = useRef<string | null | undefined>(path);

  useEffect(() => {
    if (!armed) return;
    leaving.current = path;
    return () => {
      if (leaving.current !== undefined) noteRatingMoment({ moment, leaving: leaving.current });
    };
  }, [armed, moment, path]);

  return {
    /** The finished thing closes and its screen stays. */
    fold: () => {
      leaving.current = null;
    },
    /** The finished thing is taken back, so nothing was left. */
    cancel: () => {
      leaving.current = undefined;
    },
  };
};
