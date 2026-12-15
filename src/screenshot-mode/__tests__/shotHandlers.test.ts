import { SHOT_STEP } from "@/screenshot-mode/shotSteps";
import { SHOT_HANDLERS } from "@/screenshot-mode/shotHandlers";
import { useAthkarStore } from "@/stores/athkar";
import { PLAYER_STATE } from "@/types/athkar-audio";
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
  // The seed shows a paused player before the film plays it.
  beforeEach(() =>
    useAthkarStore.setState({ currentAthkarId: "morning-1", playerState: PLAYER_STATE.PAUSED })
  );

  it("fails when the player could not start", async () => {
    mockPlayer.startAndJumpTo.mockResolvedValue(undefined);

    await expect(play({ do: SHOT_STEP.PLAY_AUDIO })).rejects.toThrow(
      "the recitation did not start"
    );
  });

  it("passes once the player runs", async () => {
    mockPlayer.startAndJumpTo.mockImplementation(async () =>
      useAthkarStore.setState({ playerState: PLAYER_STATE.PLAYING })
    );

    await expect(play({ do: SHOT_STEP.PLAY_AUDIO })).resolves.toBeUndefined();
    expect(mockPlayer.startAndJumpTo).toHaveBeenCalledWith("morning-1");
  });
});
