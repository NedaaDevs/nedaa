import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import {
  FEEDBACK_AREA,
  FEEDBACK_KIND,
  parseFeedbackArea,
  type FeedbackArea,
  type FeedbackKind,
  type FeedbackImage,
} from "@/constants/Feedback";
import { PERSIST_STORE } from "@/constants/logEvents/persist";
import { seededStoreStorage } from "@/screenshot-mode/shotStorage";
import { Report } from "@/types/feedback";
import type { IssueCategory } from "@/utils/alarmReport";
import { reportFailedRead, withPersistReadLog } from "@/utils/persistRead";

type FeedbackDraft = {
  kind: FeedbackKind | null;
  area?: FeedbackArea;
  alarmIssue?: IssueCategory;
  message: string;
  contact: string;
  includeLog: boolean;
  image?: FeedbackImage;
};

type FeedbackDraftState = {
  draft: FeedbackDraft;
  imageDropCount: number;
  setImage: (image?: FeedbackImage, dropped?: boolean) => void;
  seedPreset: (type: unknown, area: unknown) => void;
  selectKind: (kind: FeedbackKind) => void;
  selectArea: (area?: FeedbackArea) => void;
  updateDraft: (
    fields: Partial<Pick<FeedbackDraft, "message" | "contact" | "includeLog" | "alarmIssue">>
  ) => void;
  clearSentDraft: (sent: FeedbackDraft) => void;
};

const EMPTY_DRAFT: FeedbackDraft = { kind: null, message: "", contact: "", includeLog: false };

export const useFeedbackDraftStore = create<FeedbackDraftState>()(
  persist(
    (set, get) => ({
      draft: EMPTY_DRAFT,
      imageDropCount: 0,
      setImage: (image, dropped = false) =>
        set(({ draft, imageDropCount }) => ({
          draft: { ...draft, image },
          imageDropCount: dropped ? imageDropCount + 1 : 0,
        })),
      seedPreset: (type, area) => {
        const { draft } = get();
        if (draft.kind) return;
        const kind = Object.values(FEEDBACK_KIND).find(
          (value) => value === (type === Report.CRASH ? FEEDBACK_KIND.BUG : type)
        );
        if (!kind) return;
        const bug = kind === FEEDBACK_KIND.BUG;
        set({
          draft: {
            ...draft,
            kind,
            area: bug ? parseFeedbackArea(area) : undefined,
            includeLog: bug,
          },
        });
      },
      selectKind: (kind) => {
        const { draft } = get();
        if (draft.kind === kind) return;
        set({
          draft: {
            ...draft,
            kind,
            area: undefined,
            alarmIssue: undefined,
            includeLog: kind === FEEDBACK_KIND.BUG,
          },
        });
      },
      selectArea: (area) => {
        const { draft } = get();
        if (draft.area === area) return;
        set({
          draft: {
            ...draft,
            area,
            alarmIssue: area === FEEDBACK_AREA.ALARMS ? draft.alarmIssue : undefined,
          },
        });
      },
      updateDraft: (fields) => set(({ draft }) => ({ draft: { ...draft, ...fields } })),
      clearSentDraft: (sent) => {
        if (get().draft === sent) set({ draft: EMPTY_DRAFT, imageDropCount: 0 });
      },
    }),
    withPersistReadLog({
      name: PERSIST_STORE.FEEDBACK_DRAFT,
      storage: createJSONStorage(seededStoreStorage),
      partialize: ({ draft }) => ({ draft }),
      onRehydrateStorage: reportFailedRead((): object => useFeedbackDraftStore.persist),
    })
  )
);
