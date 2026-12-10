import { File, Paths } from "expo-file-system";

import {
  SCREENSHOT_STAGE,
  SCREENSHOT_READY_FILE,
  SCREENSHOT_READY_LOG,
  type ScreenshotLocale,
  type ScreenshotStage,
  type ScreenshotScreenKey,
} from "@/constants/Screenshot";
import { writeFileSync } from "@/utils/writeFileSync";

export type ScreenshotReady = {
  token: string;
  screen: ScreenshotScreenKey;
  locale: ScreenshotLocale;
  stage: ScreenshotStage;
  // Why a film's steps stopped, with its shot's name.
  error?: string;
  // A scenario shot's wall clock, HH:mm, for the capture tool's status bar.
  clock?: string;
};

// Writes the ready file and the ready log line. The capture tool reads
// whichever its platform can reach, and accepts only its own token.
export const announceScreenshotReady = (ready: ScreenshotReady): void => {
  const file = new File(Paths.document, SCREENSHOT_READY_FILE);
  try {
    file.create();
  } catch {
    // The previous shot's file is still there; the write replaces it.
  }
  writeFileSync(file, JSON.stringify(ready));
  // The ready line stays the token alone; a film's later stages name theirs.
  const stage = ready.stage === SCREENSHOT_STAGE.READY ? "" : ` ${ready.stage}`;
  console.log(`${SCREENSHOT_READY_LOG} ${ready.token}${stage}`);
};
