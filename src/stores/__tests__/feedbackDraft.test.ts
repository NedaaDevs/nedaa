import Storage from "expo-sqlite/kv-store";

import { FEEDBACK_AREA } from "@/constants/Feedback";
import { useFeedbackDraftStore } from "@/stores/feedbackDraft";
import { Attachment, Report } from "@/types/feedback";

const store = useFeedbackDraftStore;

beforeEach(() => {
  store.setState(store.getInitialState());
  jest.clearAllMocks();
});

it("restores the draft before applying a route preset", async () => {
  store.getState().seedPreset(Report.CRASH, FEEDBACK_AREA.ALARMS);
  store.getState().updateDraft({ message: "Fajr", contact: "name@example.com", includeLog: false });
  store.getState().setImage({
    kind: Attachment.IMAGE,
    mime: "image/png",
    bytes: 4096,
    body: { uri: "file:///cache/screenshot.png" },
  });
  const draft = store.getState().draft;
  const saved = jest.mocked(Storage.setItem).mock.calls.at(-1)?.[1];
  expect(saved).toEqual(expect.any(String));

  store.setState(store.getInitialState());
  jest.mocked(Storage.getItem).mockResolvedValueOnce(typeof saved === "string" ? saved : null);
  await store.persist.rehydrate();
  store.getState().seedPreset(Report.FEATURE, FEEDBACK_AREA.QURAN);

  expect(store.getState().draft).toEqual({
    ...draft,
    kind: Report.BUG,
    area: FEEDBACK_AREA.ALARMS,
    includeLog: false,
  });
});

it("clears the sent draft while preserving a newer edit", () => {
  store.getState().selectKind(Report.FEATURE);
  const sent = store.getState().draft;
  store.getState().updateDraft({ message: "New draft" });
  store.getState().clearSentDraft(sent);
  expect(store.getState().draft.message).toBe("New draft");

  store.getState().clearSentDraft(store.getState().draft);
  expect(store.getState().draft).toEqual(store.getInitialState().draft);
});
