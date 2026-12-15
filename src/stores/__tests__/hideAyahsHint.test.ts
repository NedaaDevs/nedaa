import Storage from "expo-sqlite/kv-store";

import { HIDE_AYAHS_HINT_STORE_KEY } from "@/constants/DB";
import { useHideAyahsHintStore } from "@/stores/hideAyahsHint";

const storage = jest.mocked(Storage);

const saved = (state: unknown) => JSON.stringify({ state, version: 0 });

beforeEach(() => {
  useHideAyahsHintStore.setState({ hintSeen: false });
  storage.setItem.mockClear();
});

describe("the hide ayahs hint's seen mark", () => {
  it("starts unseen", () => {
    expect(useHideAyahsHintStore.getInitialState().hintSeen).toBe(false);
  });

  it("writes only the mark under its own key", () => {
    useHideAyahsHintStore.getState().markHintSeen();

    expect(storage.setItem).toHaveBeenLastCalledWith(
      HIDE_AYAHS_HINT_STORE_KEY,
      saved({ hintSeen: true })
    );
  });

  it("reads a saved mark back after a restart", async () => {
    storage.getItem.mockResolvedValueOnce(saved({ hintSeen: true }));

    await useHideAyahsHintStore.persist.rehydrate();

    expect(useHideAyahsHintStore.getState().hintSeen).toBe(true);
  });

  it("keeps a mark made while the read is under way", async () => {
    storage.getItem.mockResolvedValueOnce(saved({ hintSeen: false }));

    const read = useHideAyahsHintStore.persist.rehydrate();
    useHideAyahsHintStore.getState().markHintSeen();
    await read;

    expect(useHideAyahsHintStore.getState().hintSeen).toBe(true);
  });

  it("reads a malformed record as unseen", async () => {
    storage.getItem.mockResolvedValueOnce(saved({ hintSeen: "yes" }));

    await useHideAyahsHintStore.persist.rehydrate();

    expect(useHideAyahsHintStore.getState().hintSeen).toBe(false);
  });

  it("stays unread when the read fails, so the hint waits", async () => {
    storage.getItem.mockRejectedValueOnce(new Error("disk"));

    await useHideAyahsHintStore.persist.rehydrate();

    expect(useHideAyahsHintStore.persist.hasHydrated()).toBe(false);
  });
});
