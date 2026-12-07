import { act, renderHook } from "@testing-library/react-native";

import { useQuranPlayerView } from "@/hooks/useQuranPlayerView";
import i18n from "@/localization/i18n";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranDownloadStore } from "@/stores/quranDownload";
import { useListenSavedStore } from "@/stores/quranListenSaved";
import { setOffline } from "@/test-helpers/offlineMock";
import { AUDIO_PLAYER_STATE, AUDIO_PROGRESS } from "@/constants/AudioPlayer";
import { QURAN_PLAYBACK_RATES, QURAN_PLAY_ERROR } from "@/constants/QuranListen";
import { QURAN_LISTEN_MODE, QURAN_PLAYER_STATE, QURAN_QUEUE_KIND } from "@/types/quran-audio";
import { localizedSurahName } from "@/utils/surahName";

jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
  },
}));
jest.mock("@/hooks/useIsOffline", () => jest.requireActual("@/test-helpers/offlineMock"));
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({
  quranAudioPlayer: {
    resume: jest.fn(),
    pause: jest.fn(),
    stop: jest.fn(),
    retry: jest.fn(),
    seekTo: jest.fn(),
    playAdjacent: jest.fn(),
    stepTarget: jest.fn((from: number, step: number) => from + step),
    setListenMode: jest.fn(),
    setSleepOff: jest.fn(),
    setSleepAtSurahEnd: jest.fn(),
    setSleepAfter: jest.fn(),
    setPlaybackRate: jest.fn(),
  },
}));
jest.mock("@/services/quran-audio/quranReciterRegistry", () => ({
  quranReciterRegistry: {
    reciterOf: jest.fn(() => Promise.resolve({ id: "zahrani" })),
    resolveListenRecitation: jest.fn((id: string) => Promise.resolve({ id: `${id}-resolved` })),
    localizedName: () => "Abdullah Al-Zahrani",
  },
}));
const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({ router: { navigate: (href: string) => mockNavigate(href) } }));
const mockOpenAt = jest.fn();
jest.mock("@/utils/notificationDeepLink", () => ({
  openQuranReminderTarget: (data: { surah?: number }) => mockOpenAt(data),
}));

const { quranAudioPlayer: player } = jest.requireMock<{
  quranAudioPlayer: Record<string, jest.Mock>;
}>("@/services/quran-audio/quranAudioPlayer");
const { quranReciterRegistry: registry } = jest.requireMock<{
  quranReciterRegistry: Record<string, jest.Mock>;
}>("@/services/quran-audio/quranReciterRegistry");
/** A lookup that has not landed yet. */
const pending = () => new Promise<never>(() => {});

const t = i18n.t.bind(i18n);
const RECITER = "Abdullah Al-Zahrani";
/** The voice the chosen recitation resolves to, which a step plays. */
const VOICE = { id: "minshawi-murattal-resolved" };
const KAHF = 18;

const listening = (state: Partial<ReturnType<typeof useQuranAudioStore.getState>> = {}) =>
  useQuranAudioStore.setState({
    playerState: QURAN_PLAYER_STATE.PLAYING,
    currentSurah: KAHF,
    currentAyah: 1,
    queue: {
      kind: QURAN_QUEUE_KIND.SURAH,
      surah: KAHF,
      fromAyah: 1,
      toAyah: 1,
      recitationId: "zahrani-murattal",
    },
    listenMode: QURAN_LISTEN_MODE.STOP,
    position: 30,
    duration: 600,
    positionUpdatedAt: 1,
    sleepTimerEndsAt: null,
    sleepTimerMinutes: null,
    sleepTimerSurahEnd: false,
    playError: null,
    fromDevice: false,
    ...state,
  });

/** The view once the reciter's name has resolved. */
const view = async () => {
  const hook = await renderHook(() => useQuranPlayerView());
  await act(async () => {});
  return hook.result;
};

beforeEach(async () => {
  jest.clearAllMocks();
  await setOffline(false);
  useQuranAudioStore.getState().resetPlayback();
  useQuranAudioStore.setState({ playError: null, listenRecitationId: "minshawi-murattal" });
  useListenSavedStore.setState({ saved: [] });
});

describe("useQuranPlayerView", () => {
  it("has nothing to show while nothing plays", async () => {
    expect((await view()).current).toBeNull();
  });

  it("names the surah and the reciter, and seeks through its time", async () => {
    listening();
    const current = (await view()).current!;

    expect(current.state).toBe(AUDIO_PLAYER_STATE.PLAYING);
    expect(current.title).toBe(localizedSurahName(KAHF));
    expect(current.titleIsSurah).toBe(true);
    // A sentence names the surah with its word "Surah".
    expect(current.named).toBe(t("a11y.quran.surah", { name: localizedSurahName(KAHF) }));
    expect(current.reciter).toBe(RECITER);
    expect(current.subtitle).toBe(RECITER);
    expect(current.line).toBe(RECITER);
    expect(current.progress).toMatchObject({
      kind: AUDIO_PROGRESS.TIME,
      position: 30,
      duration: 600,
    });
  });

  it("names no reciter for a new recitation until its lookup lands", async () => {
    listening();
    const result = await view();
    expect(result.current!.reciter).toBe(RECITER);

    registry.reciterOf.mockReturnValueOnce(pending());
    const queue = useQuranAudioStore.getState().queue!;
    await act(async () => {
      useQuranAudioStore.setState({ queue: { ...queue, recitationId: "minshawi-murattal" } });
    });

    expect(result.current!.reciter).toBe("");
  });

  it("names no reciter in a new language until its lookup lands", async () => {
    listening();
    const result = await view();
    expect(result.current!.reciter).toBe(RECITER);

    registry.reciterOf.mockReturnValueOnce(pending());
    try {
      await act(() => i18n.changeLanguage("ar"));
      expect(result.current!.reciter).toBe("");
    } finally {
      await act(() => i18n.changeLanguage("en"));
    }
  });

  it("says when the file plays from the phone", async () => {
    listening({ fromDevice: true });

    expect((await view()).current!.subtitle).toBe(`${RECITER} · ${t("audioPlayer.fromDevice")}`);
  });

  it.each([
    [QURAN_PLAY_ERROR.STREAM, "audioPlayer.quran.checkConnection"],
    [QURAN_PLAY_ERROR.DOWNLOAD, "audioPlayer.quran.downloadUnplayable"],
  ] as const)("tells a %s failure by its own words", async (kind, help) => {
    listening({ playerState: QURAN_PLAYER_STATE.IDLE, playError: { surah: KAHF, kind } });
    const current = (await view()).current!;

    expect(current.state).toBe(AUDIO_PLAYER_STATE.ERROR);
    expect(current.title).toBe(localizedSurahName(KAHF));
    expect(current.error).toEqual({
      title: t("audioPlayer.quran.couldNotPlaySurah"),
      help: t(help),
      onRetry: expect.any(Function),
    });
    current.error!.onRetry();
    expect(player.retry).toHaveBeenCalled();
  });

  it("holds back a step that has no surah to reach, by the player's own rule", async () => {
    listening();
    await setOffline(true);
    // Offline, no saved surah comes before this one.
    player.stepTarget.mockImplementation((from: number, step: number) =>
      step === -1 ? null : from + step
    );
    const current = (await view()).current!;

    expect(current.previous!.disabled).toBe(true);
    expect(current.next!.disabled).toBe(false);
    expect(player.stepTarget).toHaveBeenCalledWith(KAHF, -1, true, VOICE, expect.any(Number));
    current.next!.onPress();
    expect(player.playAdjacent).toHaveBeenCalledWith(1, true, VOICE);
    player.stepTarget.mockImplementation((from: number, step: number) => from + step);
  });

  it("reads a step by the voice now chosen, not the one that played", async () => {
    listening({
      playerState: QURAN_PLAYER_STATE.IDLE,
      playError: { surah: KAHF, kind: QURAN_PLAY_ERROR.STREAM },
    });
    const result = await view();
    await act(async () => {
      useQuranAudioStore.setState({ listenRecitationId: "husary-murattal" });
    });

    const husary = { id: "husary-murattal-resolved" };
    expect(player.stepTarget).toHaveBeenLastCalledWith(KAHF, 1, false, husary, expect.any(Number));
    result.current!.next!.onPress();
    expect(player.playAdjacent).toHaveBeenCalledWith(1, false, husary);
  });

  it("lets a step through once the surah it reaches is saved", async () => {
    listening({ playerState: QURAN_PLAYER_STATE.PAUSED });
    await setOffline(true);
    let saved = false;
    player.stepTarget.mockImplementation((from: number, step: number) =>
      saved ? from + step : null
    );
    const result = await view();
    expect(result.current!.next!.disabled).toBe(true);

    saved = true;
    await act(async () => {
      useQuranDownloadStore.setState((s) => ({ revision: s.revision + 1 }));
    });

    expect(result.current!.next!.disabled).toBe(false);
    player.stepTarget.mockImplementation((from: number, step: number) => from + step);
  });

  it("shows the surah steps from the start of a load, held until it plays", async () => {
    listening({ playerState: QURAN_PLAYER_STATE.LOADING });
    const current = (await view()).current!;

    expect(current.previous!.disabled).toBe(true);
    expect(current.next!.disabled).toBe(true);
    expect(current.onOpenInReader).toBeDefined();
  });

  it("shows a new timer's minutes from its first render", async () => {
    listening({ sleepTimerMinutes: 15, sleepTimerEndsAt: Date.now() + 15 * 60_000 });
    const seen: string[] = [];
    await renderHook(() => {
      const current = useQuranPlayerView();
      if (current) seen.push(current.extras[1].value);
      return current;
    });
    await act(async () => {});

    seen.length = 0;
    await act(async () => {
      listening({ sleepTimerMinutes: 45, sleepTimerEndsAt: Date.now() + 45 * 60_000 });
    });

    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set([t("quran.listen.timer.minutesShort", { m: "45" })]));
  });

  it("leaves a reader's ayahs without surah steps or a way back to the reader", async () => {
    listening({
      queue: {
        kind: QURAN_QUEUE_KIND.FROM_HERE,
        surah: KAHF,
        fromAyah: 10,
        toAyah: 110,
        recitationId: "minshawi-murattal",
      },
    });
    const current = (await view()).current!;

    expect(current.previous).toBeUndefined();
    expect(current.next).toBeUndefined();
    expect(current.onOpenInReader).toBeUndefined();
  });

  it("saves the surah for later in the voice that plays it", async () => {
    listening();
    const result = await view();
    expect(result.current!.save?.saved).toBe(false);

    await act(async () => result.current!.save?.onToggle());

    expect(useListenSavedStore.getState().saved).toEqual([
      { recitationId: "zahrani-murattal", surah: KAHF },
    ]);
    expect(result.current!.save?.saved).toBe(true);
  });

  // A request whose voice did not resolve leaves the last surah's queue behind.
  it("offers no Save while the queue holds another surah", async () => {
    listening({ currentSurah: 36, playerState: QURAN_PLAYER_STATE.LOADING });

    expect((await view()).current!.save).toBeUndefined();
  });

  it("offers Save for a surah whose queue is loading", async () => {
    listening({ playerState: QURAN_PLAYER_STATE.LOADING });

    expect((await view()).current!.save?.saved).toBe(false);
  });

  it("offers no Save for a reader's ayahs", async () => {
    listening({
      queue: {
        kind: QURAN_QUEUE_KIND.FROM_HERE,
        surah: KAHF,
        fromAyah: 10,
        toAyah: 110,
        recitationId: "minshawi-murattal",
      },
    });

    expect((await view()).current!.save).toBeUndefined();
  });

  it("opens the reader at the surah and leaves the audio playing", async () => {
    listening();
    (await view()).current!.onOpenInReader!();

    expect(mockNavigate).toHaveBeenCalledWith("/quran");
    expect(mockOpenAt).toHaveBeenCalledWith({ surah: KAHF });
    expect(player.stop).not.toHaveBeenCalled();
    expect(player.pause).not.toHaveBeenCalled();
  });

  it("offers the four Quran speeds at the person's own", async () => {
    listening({ playbackRate: 1.5 });
    const { speed } = (await view()).current!;

    expect(speed?.rates).toEqual(QURAN_PLAYBACK_RATES);
    expect(speed?.rate).toBe(1.5);
    speed?.onSelect(0.75);
    expect(player.setPlaybackRate).toHaveBeenCalledWith(0.75);
  });

  it("offers Stop, Next surah and Repeat this surah for the end of a surah", async () => {
    listening({ listenMode: QURAN_LISTEN_MODE.REPEAT_SURAH });
    const [after] = (await view()).current!.extras;

    expect(after.name).toBe(t("audioPlayer.afterSurah.title"));
    expect(after.value).toBe(t("audioPlayer.afterSurah.repeat"));
    expect(after.options.map((o) => [o.label, o.selected])).toEqual([
      [t("audioPlayer.afterSurah.stop"), false],
      [t("audioPlayer.afterSurah.advance"), false],
      [t("audioPlayer.afterSurah.repeat"), true],
    ]);
    after.options[1].onSelect();
    expect(player.setListenMode).toHaveBeenCalledWith(QURAN_LISTEN_MODE.ADVANCE);
  });

  it("names the timer as a timer, in English and Arabic", async () => {
    listening({});
    const [, timer] = (await view()).current!.extras;
    expect(timer.name).toBe("Timer");

    await act(() => i18n.changeLanguage("ar"));
    try {
      const [, timerAr] = (await view()).current!.extras;
      expect(timerAr.name).toBe("المؤقّت");
    } finally {
      await act(() => i18n.changeLanguage("en"));
    }
  });

  it("keeps the timer's values and choices", async () => {
    listening({ sleepTimerMinutes: 15, sleepTimerEndsAt: Date.now() + 15 * 60_000 });
    const [, timer] = (await view()).current!.extras;

    expect(timer.name).toBe(t("quran.listen.timer.name"));
    expect(timer.value).toBe(t("quran.listen.timer.minutesShort", { m: "15" }));
    expect(timer.options.map((o) => o.label)).toEqual([
      t("quran.listen.timer.off"),
      t("quran.listen.timer.endOfSurah"),
      ...["5", "10", "15", "30", "45"].map((m) => t("quran.listen.timer.minutesShort", { m })),
      t("quran.listen.timer.hoursShort", { h: "1" }),
      t("quran.listen.timer.hoursMinutes", { h: "1", m: "30" }),
      t("quran.listen.timer.hoursShort", { h: "2" }),
    ]);
    expect(timer.options.find((o) => o.selected)?.key).toBe("15");

    timer.options[0].onSelect();
    timer.options[1].onSelect();
    timer.options[3].onSelect();
    expect(player.setSleepOff).toHaveBeenCalled();
    expect(player.setSleepAtSurahEnd).toHaveBeenCalled();
    expect(player.setSleepAfter).toHaveBeenCalledWith(10);
  });

  it("reads Off while no timer is set", async () => {
    listening();
    const [, timer] = (await view()).current!.extras;

    expect(timer.value).toBe(t("quran.listen.timer.off"));
    expect(timer.options[0].selected).toBe(true);
  });
});
