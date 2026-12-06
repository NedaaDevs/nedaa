import { act, renderHook } from "@testing-library/react-native";

import { useLivePosition } from "@/components/audio/AudioPlayerParts";
import { AUDIO_PROGRESS } from "@/constants/AudioPlayer";
import type { AudioPlayerProgress } from "@/types/audioPlayer";

const REPORTED_AT = 10_000;

const reported = (rate: number): AudioPlayerProgress => ({
  kind: AUDIO_PROGRESS.TIME,
  position: 20,
  duration: 600,
  updatedAt: REPORTED_AT,
  rate,
  onSeek: jest.fn(),
});

beforeEach(() => {
  jest.useFakeTimers({ now: REPORTED_AT });
});
afterEach(() => {
  jest.useRealTimers();
});

describe("useLivePosition", () => {
  it.each([0.75, 1.5])("moves on at the audio's speed between reports: %s", async (rate) => {
    const { result } = await renderHook(() => useLivePosition(reported(rate), true));

    await act(async () => {
      jest.advanceTimersByTime(2_000);
    });

    expect(result.current).toBeCloseTo(20 + 2 * rate);
  });

  it("holds the reported position while paused", async () => {
    const { result } = await renderHook(() => useLivePosition(reported(1.5), false));

    await act(async () => {
      jest.advanceTimersByTime(2_000);
    });

    expect(result.current).toBe(20);
  });
});
