import { create } from "zustand";

import type { RatingMoment } from "@/constants/FeedbackPrompts";
import { useDebugModeStore } from "@/stores/debugMode";

export type PendingRatingMoment = {
  readonly moment: RatingMoment;
  /** The screen being left; null when the person stays on the same one. */
  readonly leaving: string | null;
  readonly notedAt: number;
};

type RatingMomentState = {
  pending: PendingRatingMoment | null;
  take: () => void;
};

/** A moment that just ended, until the store dialog's rules have looked at it. */
export const useRatingMomentStore = create<RatingMomentState>()((set) => ({
  pending: null,
  take: () => set({ pending: null }),
}));

export const noteRatingMoment = (moment: Omit<PendingRatingMoment, "notedAt">): void => {
  if (!useDebugModeStore.getState().isEnabled) return;
  useRatingMomentStore.setState({ pending: { ...moment, notedAt: Date.now() } });
};
