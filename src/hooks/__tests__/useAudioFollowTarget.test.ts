import { act, renderHook } from "@testing-library/react-native";

import { useAudioFollowTarget } from "@/hooks/useAudioFollowTarget";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { QURAN_PLAYER_STATE, QURAN_QUEUE_KIND } from "@/types/quran-audio";

const mockGlyphs = jest.fn(async () => [{ page: 5, line: 3 }]);
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { getAyahWordGlyphs: () => mockGlyphs() },
}));

beforeEach(() => {
  mockGlyphs.mockClear();
  useQuranAudioStore.setState({
    playerState: QURAN_PLAYER_STATE.PLAYING,
    currentSurah: 2,
    currentAyah: 30,
    queue: { kind: QURAN_QUEUE_KIND.FROM_HERE } as never,
  });
});
afterEach(() => act(async () => useQuranAudioStore.getState().resetPlayback()));

describe("useAudioFollowTarget", () => {
  it("finds the recited ayah's page and line", async () => {
    const { result } = await renderHook(() => useAudioFollowTarget());
    expect(result.current).toEqual({ surah: 2, ayah: 30, page: 5, line: 3 });
  });

  it("looks nothing up while it is off", async () => {
    const { result } = await renderHook(() => useAudioFollowTarget(false));
    expect(mockGlyphs).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
  });
});
