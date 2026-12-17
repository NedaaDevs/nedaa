import { create } from "zustand";

type FeedbackDraft = { message: string; contact: string };

type FeedbackDraftState = {
  draft: FeedbackDraft;
  setMessage: (message: string) => void;
  setContact: (contact: string) => void;
  clearSentDraft: (sent: FeedbackDraft) => void;
};

const EMPTY_DRAFT: FeedbackDraft = { message: "", contact: "" };

/** Unsent text lives in memory across Feedback route visits. */
export const useFeedbackDraftStore = create<FeedbackDraftState>()((set) => ({
  draft: EMPTY_DRAFT,
  setMessage: (message) => set(({ draft }) => ({ draft: { ...draft, message } })),
  setContact: (contact) => set(({ draft }) => ({ draft: { ...draft, contact } })),
  clearSentDraft: (sent) => set((state) => (state.draft === sent ? { draft: EMPTY_DRAFT } : state)),
}));
