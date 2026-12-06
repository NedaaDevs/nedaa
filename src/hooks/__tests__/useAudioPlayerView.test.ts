import { act, renderHook } from "@testing-library/react-native";

import { useAudioPlayerView } from "@/hooks/useAudioPlayerView";
import i18n from "@/localization/i18n";
import { failedView, liveView } from "@/test-helpers/audioPlayerView";
import { AUDIO_PLAYER_STATE, AUDIO_SOURCE } from "@/constants/AudioPlayer";
import { type AudioSource } from "@/types/audioPlayer";

const mockViews: { quran: unknown; athkar: unknown } = { quran: null, athkar: null };
jest.mock("@/hooks/useQuranPlayerView", () => ({ useQuranPlayerView: () => mockViews.quran }));
jest.mock("@/hooks/useAthkarPlayerView", () => ({ useAthkarPlayerView: () => mockViews.athkar }));
const mockOutput = { name: "Living Room", elsewhere: true, onPick: jest.fn() };
jest.mock("@/hooks/useAudioOutput", () => ({ useAudioOutput: () => mockOutput }));

const t = i18n.t.bind(i18n);

const playingFrom = (source: AudioSource, title: string, named: string) =>
  liveView(AUDIO_PLAYER_STATE.PLAYING, { source, title, named });

const KAHF = playingFrom(AUDIO_SOURCE.QURAN, "Al-Kahf", "Surah Al-Kahf");
const MORNING = playingFrom(AUDIO_SOURCE.ATHKAR, "Morning Athkar", "Morning Athkar");

beforeEach(() => {
  jest.useFakeTimers();
  mockViews.quran = null;
  mockViews.athkar = null;
});
afterEach(() => jest.useRealTimers());

describe("useAudioPlayerView", () => {
  it("shows whichever module plays, and nothing when none does", async () => {
    const { result, rerender } = await renderHook(() => useAudioPlayerView());
    expect(result.current).toBeNull();

    mockViews.athkar = MORNING;
    await rerender({});
    expect(result.current?.title).toBe("Morning Athkar");
  });

  it("shows the audio that plays over a Quran surah that failed", async () => {
    mockViews.quran = failedView(KAHF);
    mockViews.athkar = MORNING;
    const { result } = await renderHook(() => useAudioPlayerView());

    expect(result.current?.source).toBe(AUDIO_SOURCE.ATHKAR);
  });

  it("tells either audio where the sound plays", async () => {
    mockViews.athkar = MORNING;
    const { result } = await renderHook(() => useAudioPlayerView());

    expect(result.current?.output).toBe(mockOutput);
  });

  it("keeps Quran first while both play", async () => {
    mockViews.quran = KAHF;
    mockViews.athkar = MORNING;
    const { result } = await renderHook(() => useAudioPlayerView());

    expect(result.current?.source).toBe(AUDIO_SOURCE.QURAN);
  });

  it("says for four seconds which audio a new one stopped", async () => {
    mockViews.athkar = MORNING;
    const { result, rerender } = await renderHook(() => useAudioPlayerView());

    mockViews.athkar = null;
    mockViews.quran = KAHF;
    await rerender({});
    expect(result.current?.note).toBe(
      t("audioPlayer.switched", {
        stopped: t("audioPlayer.stopped.athkar"),
        title: "Surah Al-Kahf",
      })
    );

    await act(() => jest.advanceTimersByTime(4000));
    expect(result.current?.note).toBeUndefined();
  });

  it("forgets the note once nothing plays", async () => {
    mockViews.athkar = MORNING;
    const { result, rerender } = await renderHook(() => useAudioPlayerView());
    mockViews.athkar = null;
    mockViews.quran = KAHF;
    await rerender({});

    mockViews.quran = null;
    await rerender({});
    await act(() => jest.advanceTimersByTime(4000));
    mockViews.quran = KAHF;
    await rerender({});

    expect(result.current?.note).toBeUndefined();
  });

  it("writes no note after a surah that only failed", async () => {
    mockViews.quran = failedView(KAHF);
    const { result, rerender } = await renderHook(() => useAudioPlayerView());

    mockViews.quran = null;
    mockViews.athkar = MORNING;
    await rerender({});

    expect(result.current?.note).toBeUndefined();
  });

  it("writes no note when the audio simply starts or stops", async () => {
    const { result, rerender } = await renderHook(() => useAudioPlayerView());
    mockViews.quran = KAHF;
    await rerender({});

    expect(result.current?.note).toBeUndefined();
  });
});
