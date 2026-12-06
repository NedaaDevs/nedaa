jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { PLAYBACK_MODE } from "@/constants/AthkarAudio";
import { useAthkarAudioStore } from "@/stores/athkar-audio";
import { memoryKv, resetMemoryKv } from "@/test-helpers/memoryKvStore";
/* eslint-enable import/first */

const KEY = "athkar-audio-storage";

beforeEach(resetMemoryKv);

describe("the saved Athkar audio settings", () => {
  it("load from a record that still holds a removed setting, without it", async () => {
    memoryKv.set(
      KEY,
      JSON.stringify({
        state: {
          playbackMode: PLAYBACK_MODE.MANUAL,
          selectedReciterId: "zahrani",
          comfortMode: true,
        },
        version: 0,
      })
    );

    await useAthkarAudioStore.persist.rehydrate();

    const state = useAthkarAudioStore.getState();
    expect(state.playbackMode).toBe(PLAYBACK_MODE.MANUAL);
    expect(state.selectedReciterId).toBe("zahrani");
    expect(state).not.toHaveProperty("comfortMode");
  });

  it("save no removed setting", async () => {
    useAthkarAudioStore.getState().setPlaybackRate(1.25);

    const saved = JSON.parse(memoryKv.get(KEY) ?? "{}");
    expect(saved.state.playbackRate).toBe(1.25);
    expect(saved.state).not.toHaveProperty("comfortMode");
  });
});
