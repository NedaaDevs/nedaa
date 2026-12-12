import { AUDIO_OWNER } from "@/constants/AudioEngine";
import { MINUTE_MS, SECOND_MS, TIMER_FADE, TIMER_ITEM } from "@/constants/AudioPlayer";
import { TOAST_KIND } from "@/constants/Toast";
import i18n from "@/localization/i18n";
import { playbackTimer, type TimerHost } from "@/services/audio/playbackTimer";
import { clockTarget, usePlaybackTimerStore } from "@/stores/playbackTimer";
import { useToastStore } from "@/stores/toast";
import { onForeground } from "@/utils/appForeground";

jest.mock("@/utils/appForeground", () => ({
  onForeground: jest.fn(() => ({ remove: () => {} })),
}));

// The app comes back to the foreground.
const returnToApp = () => jest.mocked(onForeground).mock.calls[0][0]();

const START = new Date(2026, 11, 7, 21, 0, 0).getTime();
const timers = () => usePlaybackTimerStore.getState();

const makeHost = () => {
  const host = {
    pause: jest.fn(async () => {}),
    setVolume: jest.fn(async (_volume: number) => {}),
    pauseAtItemEnd: jest.fn(async (_on: boolean) => {}),
  } satisfies TimerHost;
  return host;
};

const lastVolume = (host: ReturnType<typeof makeHost>) => host.setVolume.mock.calls.at(-1)?.[0];

const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

const advance = async (ms: number) => {
  jest.advanceTimersByTime(ms);
  await settle();
};

describe("the playback timer", () => {
  let quran: ReturnType<typeof makeHost>;
  let athkar: ReturnType<typeof makeHost>;

  beforeEach(async () => {
    jest.useFakeTimers({ now: START });
    usePlaybackTimerStore.setState({ timer: null, owner: null, playing: false });
    useToastStore.setState({ toast: null });
    quran = makeHost();
    athkar = makeHost();
    playbackTimer.attach(AUDIO_OWNER.QURAN, quran);
    playbackTimer.attach(AUDIO_OWNER.ATHKAR, athkar);
    await playbackTimer.released(AUDIO_OWNER.QURAN);
    await playbackTimer.released(AUDIO_OWNER.ATHKAR);
    quran.setVolume.mockClear();
    athkar.setVolume.mockClear();
  });

  afterEach(() => jest.useRealTimers());

  describe("a length", () => {
    it("fades the sound over its last seconds, then pauses", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setMinutes(1, TIMER_ITEM.SURAH);

      await advance(MINUTE_MS - TIMER_FADE.MS - SECOND_MS);
      expect(quran.setVolume).not.toHaveBeenCalled();

      await advance(SECOND_MS + TIMER_FADE.MS / 2);
      expect(lastVolume(quran)).toBeCloseTo(0.5, 1);
      expect(quran.pause).not.toHaveBeenCalled();

      await advance(TIMER_FADE.MS / 2);
      expect(quran.pause).toHaveBeenCalledTimes(1);
      expect(lastVolume(quran)).toBe(1);
      expect(timers().timer).toBeNull();
    });

    it("says the timer stopped the audio", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setMinutes(1, TIMER_ITEM.SURAH);

      await advance(MINUTE_MS);

      expect(useToastStore.getState().toast).toMatchObject({
        kind: TOAST_KIND.INFO,
        message: i18n.t("audioPlayer.timer.done"),
      });
    });

    it("says nothing when the pause fails, and gives the sound back", async () => {
      quran.pause.mockRejectedValueOnce(new Error("no player"));
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setMinutes(1, TIMER_ITEM.SURAH);

      await advance(MINUTE_MS);

      expect(useToastStore.getState().toast).toBeNull();
      expect(lastVolume(quran)).toBe(1);
    });

    it("tries the sound again after a restore that failed", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setMinutes(1, TIMER_ITEM.SURAH);
      await advance(MINUTE_MS - TIMER_FADE.MS / 2);

      quran.setVolume.mockRejectedValueOnce(new Error("busy"));
      timers().cancel();
      await settle();
      expect(quran.setVolume).toHaveBeenLastCalledWith(1);
      quran.setVolume.mockClear();

      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      await settle();
      expect(quran.setVolume).toHaveBeenCalledWith(1);
    });

    it("holds through a pause in the middle", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setMinutes(1, TIMER_ITEM.SURAH);
      await advance(30 * SECOND_MS);

      playbackTimer.playing(AUDIO_OWNER.QURAN, false);
      await advance(10 * MINUTE_MS);
      expect(quran.pause).not.toHaveBeenCalled();

      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      await advance(30 * SECOND_MS - 1);
      expect(quran.pause).not.toHaveBeenCalled();
      await advance(1);
      expect(quran.pause).toHaveBeenCalledTimes(1);
    });

    it("waits for the audio when set before it plays", async () => {
      timers().setMinutes(1, TIMER_ITEM.SURAH);
      await advance(5 * MINUTE_MS);
      expect(quran.pause).not.toHaveBeenCalled();

      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      await advance(MINUTE_MS);
      expect(quran.pause).toHaveBeenCalledTimes(1);
    });

    it("gives the sound back when the audio pauses during the fade", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setMinutes(1, TIMER_ITEM.SURAH);
      await advance(MINUTE_MS - TIMER_FADE.MS / 2);
      expect(lastVolume(quran)).toBeLessThan(1);

      playbackTimer.playing(AUDIO_OWNER.QURAN, false);
      await settle();

      expect(lastVolume(quran)).toBe(1);
      expect(quran.pause).not.toHaveBeenCalled();
    });

    it("gives the sound back on cancel during the fade", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setMinutes(1, TIMER_ITEM.SURAH);
      await advance(MINUTE_MS - TIMER_FADE.MS / 2);

      timers().cancel();
      await advance(MINUTE_MS);

      expect(lastVolume(quran)).toBe(1);
      expect(quran.pause).not.toHaveBeenCalled();
    });

    it("pauses at once on return to an app whose clock ran on in the background", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setMinutes(10, TIMER_ITEM.SURAH);

      // The app's timers slept while the clock moved on.
      jest.setSystemTime(START + 12 * MINUTE_MS);
      returnToApp();
      await settle();

      expect(quran.pause).toHaveBeenCalledTimes(1);
      expect(timers().timer).toBeNull();
    });

    it("pauses the audio that plays now", async () => {
      timers().setMinutes(1, TIMER_ITEM.SURAH);
      playbackTimer.playing(AUDIO_OWNER.ATHKAR, true);

      await advance(MINUTE_MS);

      expect(athkar.pause).toHaveBeenCalledTimes(1);
      expect(quran.pause).not.toHaveBeenCalled();
    });
  });

  describe("a clock time", () => {
    it("pauses the audio at that time", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setClock(clockTarget(21, 30, START).at, TIMER_ITEM.SURAH);

      await advance(30 * MINUTE_MS - 1);
      expect(quran.pause).not.toHaveBeenCalled();
      await advance(1);
      expect(quran.pause).toHaveBeenCalledTimes(1);
    });

    it("waits until tomorrow for a time already past today", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setClock(clockTarget(6, 0, START).at, TIMER_ITEM.SURAH);

      // Tomorrow at 6:00 is nine hours on.
      await advance(9 * 60 * MINUTE_MS - 1);
      expect(quran.pause).not.toHaveBeenCalled();
      await advance(1);
      expect(quran.pause).toHaveBeenCalledTimes(1);
    });

    it("ends quietly when the time comes while the audio rests", async () => {
      timers().setClock(clockTarget(21, 30, START).at, TIMER_ITEM.SURAH);

      await advance(30 * MINUTE_MS);

      expect(timers().timer).toBeNull();
      expect(quran.pause).not.toHaveBeenCalled();
      expect(useToastStore.getState().toast).toBeNull();
    });

    it("drops a time that passed while the audio rested, before the next play counts", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setClock(clockTarget(22, 0, START).at, TIMER_ITEM.SURAH);
      playbackTimer.playing(AUDIO_OWNER.QURAN, false);

      // The app sleeps in the background past the time, then plays again.
      jest.setSystemTime(START + 65 * MINUTE_MS);
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      await settle();

      expect(timers().timer).toBeNull();
      expect(quran.pause).not.toHaveBeenCalled();
      expect(useToastStore.getState().toast).toBeNull();
    });
  });

  describe("the item's end", () => {
    it("takes the end of the item and pauses there", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setItemEnd(TIMER_ITEM.SURAH);

      expect(playbackTimer.itemEnded(AUDIO_OWNER.QURAN)).toBe(true);
      await settle();

      expect(quran.pause).toHaveBeenCalledTimes(1);
      expect(timers().timer).toBeNull();
      expect(useToastStore.getState().toast?.message).toBe(i18n.t("audioPlayer.timer.done"));
    });

    it("leaves the end alone with no timer, or another kind", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      expect(playbackTimer.itemEnded(AUDIO_OWNER.QURAN)).toBe(false);

      timers().setMinutes(30, TIMER_ITEM.SURAH);
      expect(playbackTimer.itemEnded(AUDIO_OWNER.QURAN)).toBe(false);
      await settle();
      expect(quran.pause).not.toHaveBeenCalled();
    });

    it("fades the sound over the item's last seconds", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setItemEnd(TIMER_ITEM.SURAH);

      playbackTimer.itemLeft(AUDIO_OWNER.QURAN, TIMER_FADE.MS * 2);
      await settle();
      expect(quran.setVolume).not.toHaveBeenCalled();

      await advance(TIMER_FADE.MS + TIMER_FADE.MS / 2);
      expect(lastVolume(quran)).toBeCloseTo(0.5, 1);
    });

    it("forgets the old item's time left when the track moves", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setItemEnd(TIMER_ITEM.SURAH);
      playbackTimer.itemLeft(AUDIO_OWNER.QURAN, TIMER_FADE.MS / 2);
      await settle();
      expect(lastVolume(quran)).toBeLessThan(1);

      playbackTimer.trackMoved(AUDIO_OWNER.QURAN);
      await advance(TIMER_FADE.MS);

      expect(lastVolume(quran)).toBe(1);
      expect(quran.pause).not.toHaveBeenCalled();
    });

    it("ends once when the item's end comes while the timer's pause lands", async () => {
      let land = () => {};
      quran.pause.mockImplementationOnce(() => new Promise<void>((resolve) => (land = resolve)));
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setItemEnd(TIMER_ITEM.SURAH);
      timers().setMinutes(1, TIMER_ITEM.SURAH);
      await advance(MINUTE_MS);
      timers().setItemEnd(TIMER_ITEM.SURAH);

      expect(playbackTimer.itemEnded(AUDIO_OWNER.QURAN)).toBe(true);
      land();
      await settle();
      await settle();

      expect(quran.pause).toHaveBeenCalledTimes(1);
      expect(lastVolume(quran)).toBe(1);
    });

    describe("the player's pause at the item's end", () => {
      const arms = (host: ReturnType<typeof makeHost>) =>
        host.pauseAtItemEnd.mock.calls.map(([on]) => on);

      it("is asked for once while the item's last part plays", async () => {
        playbackTimer.playing(AUDIO_OWNER.QURAN, true);
        timers().setItemEnd(TIMER_ITEM.SURAH);

        playbackTimer.itemLeft(AUDIO_OWNER.QURAN, TIMER_FADE.MS * 2);
        playbackTimer.itemLeft(AUDIO_OWNER.QURAN, TIMER_FADE.MS);
        await settle();

        expect(arms(quran)).toEqual([true]);
      });

      it("is asked again after an ask the player refused", async () => {
        quran.pauseAtItemEnd.mockRejectedValueOnce(new Error("refused"));
        playbackTimer.playing(AUDIO_OWNER.QURAN, true);
        timers().setItemEnd(TIMER_ITEM.SURAH);

        playbackTimer.itemLeft(AUDIO_OWNER.QURAN, TIMER_FADE.MS * 2);
        await settle();
        playbackTimer.itemLeft(AUDIO_OWNER.QURAN, TIMER_FADE.MS);
        await settle();

        expect(arms(quran)).toEqual([true, true]);
      });

      it("is not asked for by a length", async () => {
        playbackTimer.playing(AUDIO_OWNER.QURAN, true);
        timers().setMinutes(30, TIMER_ITEM.SURAH);

        playbackTimer.itemLeft(AUDIO_OWNER.QURAN, TIMER_FADE.MS);
        await settle();

        expect(quran.pauseAtItemEnd).not.toHaveBeenCalled();
      });

      it.each([
        ["the timer is cancelled", () => timers().cancel()],
        ["more follows the item", () => playbackTimer.itemLeft(AUDIO_OWNER.QURAN, null)],
        ["the session ends", () => void playbackTimer.released(AUDIO_OWNER.QURAN)],
      ])("is taken back when %s", async (_when, act) => {
        playbackTimer.playing(AUDIO_OWNER.QURAN, true);
        timers().setItemEnd(TIMER_ITEM.SURAH);
        playbackTimer.itemLeft(AUDIO_OWNER.QURAN, TIMER_FADE.MS * 2);

        act();
        await settle();

        expect(arms(quran)).toEqual([true, false]);
      });

      it("is asked for again on the next track's last part", async () => {
        playbackTimer.playing(AUDIO_OWNER.QURAN, true);
        timers().setItemEnd(TIMER_ITEM.SURAH);
        playbackTimer.itemLeft(AUDIO_OWNER.QURAN, TIMER_FADE.MS * 2);

        playbackTimer.trackMoved(AUDIO_OWNER.QURAN);
        playbackTimer.itemLeft(AUDIO_OWNER.QURAN, TIMER_FADE.MS * 2);
        await settle();

        expect(arms(quran)).toEqual([true, false, true]);
      });

      it("keeps the end silent until the player's pause lands, then gives the sound back", async () => {
        playbackTimer.playing(AUDIO_OWNER.QURAN, true);
        timers().setItemEnd(TIMER_ITEM.SURAH);

        playbackTimer.itemLeft(AUDIO_OWNER.QURAN, 0);
        await settle();
        expect(lastVolume(quran)).toBe(0);
        expect(timers().timer).not.toBeNull();

        expect(playbackTimer.itemEnded(AUDIO_OWNER.QURAN)).toBe(true);
        await settle();

        expect(timers().timer).toBeNull();
        expect(lastVolume(quran)).toBe(1);
        expect(arms(quran)).toEqual([true, false]);
      });
    });

    it("gives the sound back when more follows the item", async () => {
      playbackTimer.playing(AUDIO_OWNER.QURAN, true);
      timers().setItemEnd(TIMER_ITEM.SURAH);
      playbackTimer.itemLeft(AUDIO_OWNER.QURAN, TIMER_FADE.MS / 2);
      await settle();

      playbackTimer.itemLeft(AUDIO_OWNER.QURAN, null);
      await settle();

      expect(lastVolume(quran)).toBe(1);
    });
  });

  it("keeps the timer for the next audio when the session ends", async () => {
    playbackTimer.playing(AUDIO_OWNER.QURAN, true);
    timers().setMinutes(30, TIMER_ITEM.SURAH);
    await advance(10 * MINUTE_MS);

    await playbackTimer.released(AUDIO_OWNER.QURAN);
    await advance(60 * MINUTE_MS);

    expect(timers().playing).toBe(false);
    expect(timers().timer).not.toBeNull();
    expect(quran.pause).not.toHaveBeenCalled();
  });

  it("gives the sound back before the player is handed on", async () => {
    playbackTimer.playing(AUDIO_OWNER.QURAN, true);
    timers().setMinutes(1, TIMER_ITEM.SURAH);
    await advance(MINUTE_MS - TIMER_FADE.MS / 2);

    await playbackTimer.released(AUDIO_OWNER.QURAN);

    expect(lastVolume(quran)).toBe(1);
  });
});
