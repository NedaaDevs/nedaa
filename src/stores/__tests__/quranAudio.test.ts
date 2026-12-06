import Storage from "expo-sqlite/kv-store";

import { AUDIO_NORMAL_RATE } from "@/constants/AudioEngine";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { QURAN_PLAYER_STATE, QURAN_LISTEN_MODE } from "@/types/quran-audio";

jest.mock("expo-sqlite/kv-store", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

const reset = () =>
  useQuranAudioStore.setState({
    playerState: QURAN_PLAYER_STATE.IDLE,
    currentSurah: null,
    currentAyah: null,
    queue: null,
    following: true,
    position: 0,
    duration: 0,
  });

describe("quranAudio store", () => {
  beforeEach(reset);

  it("defaults reader + listen to the minshawi-murattal recitation and STOP listen mode", () => {
    expect(useQuranAudioStore.getState().readerRecitationId).toBe("minshawi-murattal");
    expect(useQuranAudioStore.getState().listenRecitationId).toBe("minshawi-murattal");
    expect(useQuranAudioStore.getState().listenMode).toBe(QURAN_LISTEN_MODE.STOP);
  });

  it("setCurrentAyah updates surah + ayah together", () => {
    useQuranAudioStore.getState().setCurrentAyah(2, 255);
    expect(useQuranAudioStore.getState().currentSurah).toBe(2);
    expect(useQuranAudioStore.getState().currentAyah).toBe(255);
  });

  it("resetPlayback clears playing state and re-arms following", () => {
    const s = useQuranAudioStore.getState();
    s.setCurrentAyah(2, 255);
    s.setPlayerState(QURAN_PLAYER_STATE.PLAYING);
    s.setFollowing(false);
    s.resetPlayback();
    const after = useQuranAudioStore.getState();
    expect(after.playerState).toBe(QURAN_PLAYER_STATE.IDLE);
    expect(after.currentAyah).toBeNull();
    expect(after.queue).toBeNull();
    expect(after.following).toBe(true);
  });

  it("marks a reciter chosen once one is picked", () => {
    useQuranAudioStore.setState({ listenReciterChosen: false });
    useQuranAudioStore.getState().setListenRecitation("husary-murattal");
    expect(useQuranAudioStore.getState()).toMatchObject({
      listenRecitationId: "husary-murattal",
      listenReciterChosen: true,
    });
  });

  it("counts saved state from before version 1 as a chosen reciter", async () => {
    const { migrate } = useQuranAudioStore.persist.getOptions();
    const old = { listenRecitationId: "minshawi-murattal" };
    expect(await migrate?.(old, 0)).toMatchObject({ ...old, listenReciterChosen: true });
  });

  it("gives saved state from before version 2 the normal speed", async () => {
    const { migrate, version } = useQuranAudioStore.persist.getOptions();
    const old = { listenRecitationId: "minshawi-murattal", listenReciterChosen: true };

    expect(await migrate?.(old, 1)).toEqual({ ...old, playbackRate: 1 });
    expect(await migrate?.({}, 0)).toMatchObject({ listenReciterChosen: true, playbackRate: 1 });
    expect(version).toBe(2);
  });

  it("keeps the chosen speed across launches", () => {
    useQuranAudioStore.getState().setPlaybackRate(1.25);
    const { partialize } = useQuranAudioStore.persist.getOptions();

    expect(partialize?.(useQuranAudioStore.getState())).toMatchObject({ playbackRate: 1.25 });
  });

  describe("a new speed", () => {
    const NOW = 50_000;
    beforeEach(() => jest.useFakeTimers({ now: NOW }));
    afterEach(() => jest.useRealTimers());

    it("moves the position on at the new speed from the moment it is set", () => {
      useQuranAudioStore.setState({
        playerState: QURAN_PLAYER_STATE.PLAYING,
        position: 10,
        duration: 60,
        positionUpdatedAt: NOW - 2_000,
        positionRate: 1,
      });

      useQuranAudioStore.getState().setPlaybackRate(1.5);

      expect(useQuranAudioStore.getState()).toMatchObject({
        playbackRate: 1.5,
        position: 12,
        positionUpdatedAt: NOW,
        positionRate: 1.5,
      });
    });

    it("leaves a paused position where it is", () => {
      useQuranAudioStore.setState({
        playerState: QURAN_PLAYER_STATE.PAUSED,
        position: 10,
        positionUpdatedAt: NOW - 2_000,
        positionRate: 1,
      });

      useQuranAudioStore.getState().setPlaybackRate(1.5);

      expect(useQuranAudioStore.getState()).toMatchObject({
        playbackRate: 1.5,
        position: 10,
        positionRate: 1,
      });
    });
  });

  it.each([NaN, 0, 2])("plays a saved speed of %s, which it does not offer, at normal", (rate) => {
    const { merge } = useQuranAudioStore.persist.getOptions();

    expect(merge?.({ playbackRate: rate }, useQuranAudioStore.getState())).toMatchObject({
      playbackRate: AUDIO_NORMAL_RATE,
    });
  });

  it("keeps a saved speed it offers", () => {
    const { merge } = useQuranAudioStore.persist.getOptions();

    expect(merge?.({ playbackRate: 1.25 }, useQuranAudioStore.getState())).toMatchObject({
      playbackRate: 1.25,
    });
  });

  it("opens at normal speed when the saved speed is not offered", async () => {
    jest
      .mocked(Storage.getItem)
      .mockResolvedValueOnce(JSON.stringify({ state: { playbackRate: 2 }, version: 2 }));

    await useQuranAudioStore.persist.rehydrate();

    expect(useQuranAudioStore.getState().playbackRate).toBe(AUDIO_NORMAL_RATE);
  });
});

describe("where the playing surah comes from", () => {
  beforeEach(reset);

  it("forgets that the file was on the phone once playback ends", () => {
    const s = useQuranAudioStore.getState();
    s.setFromDevice(true);
    s.resetPlayback();

    expect(useQuranAudioStore.getState().fromDevice).toBe(false);
  });
});
