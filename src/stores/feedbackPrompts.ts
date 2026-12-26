import Storage from "expo-sqlite/kv-store";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import {
  PROMPT_AUDIENCE,
  PROMPT_MIN_OPENED_DAYS,
  PROMPT_STATE,
  type PromptAudience,
  type PromptState,
  type Wish,
} from "@/constants/FeedbackPrompts";
import { PERSIST_STORE } from "@/constants/logEvents/persist";
import { generateClientKey } from "@/services/feedback";
import {
  drawWishOrder,
  hasAnswers,
  NO_ANSWERS,
  type PromptAnswers,
} from "@/utils/feedbackQuestions";
import { withPersistReadLog } from "@/utils/persistRead";

/** One person's latest answers waiting to be sent, under that person's key. */
export type QueuedPrompt = {
  readonly clientKey: string;
  /** Rises with each change, so the server keeps the newest. */
  readonly revision: number;
  readonly audience: PromptAudience;
  readonly answers: PromptAnswers;
  /** Made while trying the prompts out; sent only by hand. */
  readonly held: boolean;
};

/** The questions being answered now, saved at each tap. */
export type PromptDraft = {
  readonly clientKey: string;
  /** The last revision put in the queue; 0 before the first. */
  readonly revision: number;
  /** Answers changed since that revision. */
  readonly changed: boolean;
  readonly audience: PromptAudience;
  readonly answers: PromptAnswers;
};

type SavedPrompts = {
  /** The full page for people who upgraded, then its card on Today. */
  invite: PromptState;
  /** The new-user card on Today. */
  more: PromptState;
  moreShownDays: readonly string[];
  /** Different days the app was opened on, up to the few a prompt needs. */
  openedDates: readonly string[];
  lastOpenedDay: string | null;
  draft: PromptDraft | null;
  wishOrder: readonly Wish[] | null;
  queue: readonly QueuedPrompt[];
  /** Set by the debug screen, so nothing made while trying things out is sent. */
  rehearsing: boolean;
};

type FeedbackPromptsState = SavedPrompts & {
  countDay: (today: string) => void;
  /** The page opens once, so its card is what is left of it from here on. */
  presentInvite: () => void;
  presentMore: () => void;
  noteMoreShown: (today: string) => void;
  /** Ends an audience's prompt for good. */
  close: (audience: PromptAudience) => void;
  begin: (audience: PromptAudience) => void;
  answer: (answers: PromptAnswers) => void;
  /** Queues the answers as they stand, once something was answered. */
  stage: () => void;
  /** Ends the questions, with what was answered queued. */
  finish: (reachedTheEnd: boolean) => void;
  /** Lets go of a queued revision; a newer one under the same key stays. */
  markDelivered: (clientKey: string, revision: number) => void;
  rehearse: () => void;
  reset: () => void;
};

// Read and written at once, so an answer is on disk when its tap ends.
const syncStorage = {
  getItem: (name: string) => Storage.getItemSync(name),
  setItem: (name: string, value: string) => Storage.setItemSync(name, value),
  removeItem: (name: string) => {
    Storage.removeItemSync(name);
  },
};

const UNTOUCHED: SavedPrompts = {
  invite: PROMPT_STATE.WAITING,
  more: PROMPT_STATE.WAITING,
  moreShownDays: [],
  openedDates: [],
  lastOpenedDay: null,
  draft: null,
  wishOrder: null,
  queue: [],
  rehearsing: false,
};

const closed = (audience: PromptAudience): Partial<SavedPrompts> =>
  audience === PROMPT_AUDIENCE.UPGRADER
    ? { invite: PROMPT_STATE.CLOSED }
    : { more: PROMPT_STATE.CLOSED };

// The first revision waits for a first answer; later ones may be empty.
const staged = ({ draft, queue, rehearsing }: SavedPrompts): Partial<SavedPrompts> => {
  if (draft === null || !draft.changed) return {};
  if (draft.revision === 0 && !hasAnswers(draft.answers)) return {};
  const { clientKey, audience, answers } = draft;
  const revision = draft.revision + 1;
  return {
    draft: { ...draft, revision, changed: false },
    queue: [
      ...queue.filter((item) => item.clientKey !== clientKey),
      { clientKey, revision, audience, answers, held: rehearsing },
    ],
  };
};

export const useFeedbackPromptsStore = create<FeedbackPromptsState>()(
  persist(
    (set, get) => ({
      ...UNTOUCHED,
      countDay: (today) => {
        if (get().lastOpenedDay === today) return;
        set(({ openedDates }) => ({
          lastOpenedDay: today,
          openedDates:
            openedDates.includes(today) || openedDates.length >= PROMPT_MIN_OPENED_DAYS
              ? openedDates
              : [...openedDates, today],
        }));
      },
      presentInvite: () => set({ invite: PROMPT_STATE.CARD }),
      presentMore: () => set({ more: PROMPT_STATE.CARD }),
      noteMoreShown: (today) => {
        if (get().moreShownDays.includes(today)) return;
        set((state) => ({ moreShownDays: [...state.moreShownDays, today] }));
      },
      close: (audience) => set(closed(audience)),
      begin: (audience) =>
        set((state) => ({
          draft: {
            clientKey: generateClientKey(),
            revision: 0,
            changed: false,
            audience,
            answers: NO_ANSWERS,
          },
          wishOrder: state.wishOrder ?? drawWishOrder(Math.random),
        })),
      answer: (answers) =>
        set((state) =>
          state.draft === null ? state : { draft: { ...state.draft, answers, changed: true } }
        ),
      stage: () => set(staged),
      finish: (reachedTheEnd) =>
        set((state) => {
          if (state.draft === null) return state;
          const latest = staged(state);
          const { audience, revision } = latest.draft ?? state.draft;
          return {
            ...latest,
            draft: null,
            ...(revision > 0 || reachedTheEnd ? closed(audience) : {}),
          };
        }),
      markDelivered: (clientKey, revision) =>
        set((state) => ({
          queue: state.queue.filter(
            (item) => item.clientKey !== clientKey || item.revision !== revision
          ),
        })),
      rehearse: () => set({ rehearsing: true }),
      reset: () => set(UNTOUCHED),
    }),
    withPersistReadLog({
      name: PERSIST_STORE.FEEDBACK_PROMPTS,
      storage: createJSONStorage(() => syncStorage),
    })
  )
);

/** The new-user card rests on Today, on through a midnight the app stayed open. */
export const isMoreCardOut = ({
  more,
  moreShownDays,
  lastOpenedDay,
}: Pick<FeedbackPromptsState, "more" | "moreShownDays" | "lastOpenedDay">): boolean =>
  more === PROMPT_STATE.CARD && lastOpenedDay !== null && moreShownDays.includes(lastOpenedDay);
