import { router } from "expo-router";

import { SCREENSHOT_ALARM_TASK } from "@/constants/Screenshot";
import { runScreenshotClock } from "@/screenshot-mode/clock";
import type { ShotHandlers } from "@/screenshot-mode/runShotSteps";
import { SHOT_STEP, type ShotStep } from "@/screenshot-mode/shotSteps";
import { athkarPlayer } from "@/services/athkar-player";
import { reciterRegistry } from "@/services/athkar-reciter-registry";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { engineOn } from "@/services/quran-engine/engineSupport";
import { useAthkarStore } from "@/stores/athkar";
import { useAthkarAudioStore } from "@/stores/athkar-audio";
import { useQuranStore } from "@/stores/quran";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { QURAN_PLAYER_STATE } from "@/types/quran-audio";
import { clampPage } from "@/utils/readerSpread";
import { PLAYER_STATE } from "@/types/athkar-audio";
import { useScreenshotStore } from "@/stores/screenshotStore";
import { selectScreenshotSeed } from "@/screenshot-mode/useScreenshotSeed";

// What an open step can name on the alarm screen.
const ALARM_TARGET = { TASK: "task" } as const;

// The new reader opens without an edition; the Classic one shows the
// edition picker until one is installed.
const readerShows = () => {
  if (!engineOn() && !useQuranStore.getState().onboardingComplete) {
    throw new Error("no Mushaf edition is installed");
  }
};

const turnPage = (by: number) => () => {
  readerShows();
  const { currentPage, setCurrentPage } = useQuranStore.getState();
  // The reader shows a clamped page; storing past the ends would stall a turn.
  setCurrentPage(clampPage(currentPage + by));
};

const ATHKAR_START_TIMEOUT_MS = 10_000;

// A streamed first track plays some time after the player accepts it.
const athkarPlays = () =>
  new Promise<void>((resolve, reject) => {
    const plays = () => useAthkarStore.getState().playerState === PLAYER_STATE.PLAYING;
    if (plays()) return resolve();
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error("the recitation did not start"));
    }, ATHKAR_START_TIMEOUT_MS);
    const unsubscribe = useAthkarStore.subscribe(() => {
      if (!plays()) return;
      clearTimeout(timer);
      unsubscribe();
      resolve();
    });
  });

const openOnAlarm = (step: ShotStep) => {
  if (step.do !== SHOT_STEP.OPEN || step.target !== ALARM_TARGET.TASK) {
    throw new Error(`the alarm cannot open ${"target" in step ? step.target : step.do}`);
  }
  router.setParams({ task: SCREENSHOT_ALARM_TASK.OPEN });
};

const alarm = { [SHOT_STEP.OPEN]: openOnAlarm };

/** Each step a screen can perform, through the app's own stores and players. */
export const SHOT_HANDLERS: ShotHandlers = {
  "prayer-times": { [SHOT_STEP.RUN_CLOCK]: runScreenshotClock },
  "reliable-alarms": alarm,
  "alarm-challenge": alarm,
  "athkar-with-audio": {
    // The player logs a failed start and returns, so check it runs.
    [SHOT_STEP.PLAY_AUDIO]: async () => {
      const id = useAthkarStore.getState().currentAthkarId;
      if (id === null) throw new Error("no dhikr is open to play");
      const reciter = await reciterRegistry.getDefaultReciter();
      if (reciter === null) throw new Error("no default Athkar reciter is available");
      useAthkarAudioStore.setState({ selectedReciterId: reciter.id });
      await athkarPlayer.startAndJumpTo(id);
      await athkarPlays();
    },
    [SHOT_STEP.PAUSE_AUDIO]: () => athkarPlayer.pause(),
  },
  quran: {
    [SHOT_STEP.NEXT_PAGE]: turnPage(1),
    [SHOT_STEP.PREVIOUS_PAGE]: turnPage(-1),
    // Recites from the preset's ayah, which opens the seeded page.
    // The player logs a failed start and resolves with nothing queued.
    [SHOT_STEP.PLAY_AUDIO]: async () => {
      readerShows();
      const seed = selectScreenshotSeed(useScreenshotStore.getState(), "quran");
      if (seed === null) throw new Error("no ayah to recite");
      await quranAudioPlayer.playAyah(seed.surah, seed.ayah);
      const { playerState, queue } = useQuranAudioStore.getState();
      if (playerState === QURAN_PLAYER_STATE.IDLE || queue?.surah !== seed.surah) {
        throw new Error("the recitation did not start");
      }
    },
    [SHOT_STEP.PAUSE_AUDIO]: () => quranAudioPlayer.pause(),
  },
};
