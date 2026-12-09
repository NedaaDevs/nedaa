import { renderHook, waitFor } from "@testing-library/react-native";

import { getPreset } from "@/screenshot-mode/presets";
import { useQuranListeningScreenshotSeed } from "@/screenshot-mode/useQuranListeningScreenshotSeed";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useScreenshotStore } from "@/stores/screenshotStore";
import { QURAN_PLAYER_STATE, QURAN_QUEUE_KIND } from "@/types/quran-audio";

jest.mock("@/services/quran-audio/quranReciterRegistry", () => ({
  quranReciterRegistry: { resolveListenRecitation: jest.fn() },
}));

const SEED = "al-kahf-paused";

const startShot = () => {
  const preset = getPreset("quran-listening", SEED);
  if (!preset) throw new Error(`missing preset ${SEED}`);
  useScreenshotStore
    .getState()
    .setShot({ screen: "quran-listening", locale: "en", seed: SEED, payload: preset });
  return preset;
};

describe("useQuranListeningScreenshotSeed", () => {
  beforeEach(() => {
    useScreenshotStore.getState().reset();
    useQuranAudioStore.setState({ listenRecitationId: "stored-ayah-recitation" });
  });

  test("holds the seeded surah paused, queued under the recitation Listen resolves", async () => {
    jest
      .mocked(quranReciterRegistry.resolveListenRecitation)
      .mockResolvedValue({ id: "resolved-gapless" } as never);
    const preset = startShot();

    renderHook(() => useQuranListeningScreenshotSeed());

    await waitFor(() =>
      expect(useQuranAudioStore.getState().queue).toEqual({
        kind: QURAN_QUEUE_KIND.SURAH,
        surah: preset.surah,
        fromAyah: 1,
        toAyah: preset.ayahCount,
        recitationId: "resolved-gapless",
      })
    );
    const state = useQuranAudioStore.getState();
    expect(quranReciterRegistry.resolveListenRecitation).toHaveBeenCalledWith(
      "stored-ayah-recitation"
    );
    expect(state.playerState).toBe(QURAN_PLAYER_STATE.PAUSED);
    expect(state.currentSurah).toBe(preset.surah);
    expect(state.position).toBeLessThan(state.duration);
  });

  test("keeps the stored recitation when none resolves", async () => {
    jest.mocked(quranReciterRegistry.resolveListenRecitation).mockResolvedValue(null);
    startShot();

    renderHook(() => useQuranListeningScreenshotSeed());

    await waitFor(() =>
      expect(useQuranAudioStore.getState().queue?.recitationId).toBe("stored-ayah-recitation")
    );
  });
});
