import { SHOT_STEP } from "@/screenshot-mode/shotSteps";
import { SHOT_HANDLERS } from "@/screenshot-mode/shotHandlers";
import { reciterRegistry } from "@/services/athkar-reciter-registry";
import { useAthkarStore } from "@/stores/athkar";
import { useAthkarAudioStore } from "@/stores/athkar-audio";
import { PLAYER_STATE, type ReciterCatalogEntry } from "@/types/athkar-audio";
import { useQuranStore } from "@/stores/quran";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranReaderStore } from "@/stores/quranReader";
import { useScreenshotStore } from "@/stores/screenshotStore";
import { QURAN_PLAYER_STATE, QURAN_QUEUE_KIND } from "@/types/quran-audio";
import { AppLocale } from "@/enums/app";

jest.mock("@/services/athkar-player", () => ({
  athkarPlayer: { startAndJumpTo: jest.fn() },
}));
const mockPlayer = jest.requireMock("@/services/athkar-player").athkarPlayer;
jest.mock("@/services/athkar-reciter-registry", () => ({
  reciterRegistry: { getDefaultReciter: jest.fn() },
}));
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({
  quranAudioPlayer: { playAyah: jest.fn(), pause: jest.fn() },
}));
const mockQuranPlayer = jest.requireMock(
  "@/services/quran-audio/quranAudioPlayer"
).quranAudioPlayer;

const quran = SHOT_HANDLERS.quran!;

describe("the Quran's film steps", () => {
  it("fail in the Classic reader while no edition is installed", () => {
    useQuranReaderStore.setState({ engineEnabled: false });
    useQuranStore.setState({ onboardingComplete: false, currentPage: 293 });

    expect(() => quran[SHOT_STEP.NEXT_PAGE]!({ do: SHOT_STEP.NEXT_PAGE })).toThrow(
      "no Mushaf edition is installed"
    );
    expect(useQuranStore.getState().currentPage).toBe(293);
  });

  // The new reader brings its own pages, so it shows with no edition.
  it("turn the new reader's page with no edition installed", () => {
    useQuranReaderStore.setState({ engineEnabled: true });
    useQuranStore.setState({ onboardingComplete: false, currentPage: 293 });

    quran[SHOT_STEP.NEXT_PAGE]!({ do: SHOT_STEP.NEXT_PAGE });

    expect(useQuranStore.getState().currentPage).toBe(294);
  });

  it("turn the page once the reader shows", () => {
    useQuranStore.setState({ onboardingComplete: true, currentPage: 293 });

    quran[SHOT_STEP.NEXT_PAGE]!({ do: SHOT_STEP.NEXT_PAGE });

    expect(useQuranStore.getState().currentPage).toBe(294);
  });

  it("stay within the Mushaf at its first page", () => {
    useQuranStore.setState({ onboardingComplete: true, currentPage: 1 });

    quran[SHOT_STEP.PREVIOUS_PAGE]!({ do: SHOT_STEP.PREVIOUS_PAGE });
    quran[SHOT_STEP.NEXT_PAGE]!({ do: SHOT_STEP.NEXT_PAGE });

    expect(useQuranStore.getState().currentPage).toBe(2);
  });
});

describe("the Quran film's play step", () => {
  const play = SHOT_HANDLERS.quran![SHOT_STEP.PLAY_AUDIO]!;
  beforeEach(() => {
    useQuranStore.setState({ onboardingComplete: true });
    useScreenshotStore.getState().setShot({
      screen: "quran",
      locale: AppLocale.EN,
      seed: "al-fatiha-page-1",
      payload: { surah: 1, ayah: 1 },
    });
  });
  afterEach(() => useScreenshotStore.getState().reset());

  // The player logs a failed start and resolves, leaving nothing queued.
  it("fails when the player could not start", async () => {
    mockQuranPlayer.playAyah.mockImplementation(async () => {
      useQuranAudioStore.getState().resetPlayback();
    });

    await expect(play({ do: SHOT_STEP.PLAY_AUDIO })).rejects.toThrow(
      "the recitation did not start"
    );
  });

  it("passes once the ayah is queued", async () => {
    mockQuranPlayer.playAyah.mockImplementation(async () => {
      useQuranAudioStore.setState({
        playerState: QURAN_PLAYER_STATE.LOADING,
        queue: { kind: QURAN_QUEUE_KIND.AYAH, surah: 1, fromAyah: 1, toAyah: 1, recitationId: "r" },
      });
    });

    await expect(play({ do: SHOT_STEP.PLAY_AUDIO })).resolves.toBeUndefined();
  });
});

describe("the Athkar film's play step", () => {
  const play = SHOT_HANDLERS["athkar-with-audio"]![SHOT_STEP.PLAY_AUDIO]!;
  const defaultReciter: ReciterCatalogEntry = {
    id: "default-reciter",
    name: { en: "Default reciter" },
    type: "clips",
    totalSize: 0,
    thikrCount: 0,
    sampleUrl: "",
    manifestUrl: "",
    isDefault: true,
  };

  beforeEach(() => {
    mockPlayer.startAndJumpTo.mockReset();
    jest.mocked(reciterRegistry.getDefaultReciter).mockResolvedValue(defaultReciter);
    useAthkarAudioStore.setState({ selectedReciterId: "screenshot-reciter" });
    useAthkarStore.setState({ currentAthkarId: "morning-1", playerState: PLAYER_STATE.PAUSED });
  });

  it("fails when the player could not start", async () => {
    jest.useFakeTimers();
    mockPlayer.startAndJumpTo.mockResolvedValue(undefined);

    const played = expect(play({ do: SHOT_STEP.PLAY_AUDIO })).rejects.toThrow(
      "the recitation did not start"
    );
    await jest.runAllTimersAsync();
    await played;
    jest.useRealTimers();
  });

  it("waits for a streamed track that plays after the start", async () => {
    mockPlayer.startAndJumpTo.mockImplementation(async () => {
      useAthkarStore.setState({ playerState: PLAYER_STATE.LOADING });
      setTimeout(() => useAthkarStore.setState({ playerState: PLAYER_STATE.PLAYING }), 20);
    });

    await expect(play({ do: SHOT_STEP.PLAY_AUDIO })).resolves.toBeUndefined();
    expect(useAthkarStore.getState().playerState).toBe(PLAYER_STATE.PLAYING);
  });

  it("selects the default reciter before starting the player", async () => {
    mockPlayer.startAndJumpTo.mockImplementation(async () => {
      expect(useAthkarAudioStore.getState().selectedReciterId).toBe(defaultReciter.id);
      useAthkarStore.setState({ playerState: PLAYER_STATE.PLAYING });
    });

    await expect(play({ do: SHOT_STEP.PLAY_AUDIO })).resolves.toBeUndefined();
    expect(mockPlayer.startAndJumpTo).toHaveBeenCalledWith("morning-1");
  });

  it("fails before starting the player when no default reciter is available", async () => {
    jest.mocked(reciterRegistry.getDefaultReciter).mockResolvedValue(null);

    await expect(play({ do: SHOT_STEP.PLAY_AUDIO })).rejects.toThrow(
      "no default Athkar reciter is available"
    );
    expect(mockPlayer.startAndJumpTo).not.toHaveBeenCalled();
  });
});
