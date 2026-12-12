import { renderHook, waitFor } from "@testing-library/react-native";

import { getPreset } from "@/screenshot-mode/presets";
import { useQuranListeningScreenshotSeed } from "@/screenshot-mode/useQuranListeningScreenshotSeed";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranDownloadStore } from "@/stores/quranDownload";
import { useScreenshotStore } from "@/stores/screenshotStore";
import { QURAN_PLAYER_STATE, QURAN_QUEUE_KIND } from "@/types/quran-audio";
import { AppLocale } from "@/enums/app";

jest.mock("@/services/quran-audio/quranReciterRegistry", () => ({
  quranReciterRegistry: { resolveListenRecitation: jest.fn() },
}));

const SEED = "al-kahf-paused";

const startShot = (seed = SEED) => {
  const preset = getPreset("quran-listening", seed);
  if (!preset) throw new Error(`missing preset ${seed}`);
  useScreenshotStore
    .getState()
    .setShot({ screen: "quran-listening", locale: AppLocale.EN, seed, payload: preset });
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

  test("plays part way, with a few surahs saved that a disk read does not clear", async () => {
    jest
      .mocked(quranReciterRegistry.resolveListenRecitation)
      .mockResolvedValue({ id: "resolved-gapless" } as never);
    startShot("al-kahf-playing-3-saved");

    renderHook(() => useQuranListeningScreenshotSeed());

    await waitFor(() =>
      expect(useQuranAudioStore.getState().playerState).toBe(QURAN_PLAYER_STATE.PLAYING)
    );
    const saved = { recitationId: "resolved-gapless", downloaded: [1, 18, 36] };
    expect(useQuranDownloadStore.getState()).toMatchObject(saved);

    // Listen reads the saved surahs from disk as it opens; none are there.
    useQuranDownloadStore.setState({ downloaded: [] });
    expect(useQuranDownloadStore.getState()).toMatchObject(saved);
  });
});
