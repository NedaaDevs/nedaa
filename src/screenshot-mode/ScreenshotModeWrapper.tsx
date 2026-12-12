import { useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { initialWindowMetrics } from "react-native-safe-area-context";
import { E2E_ID, screenshotReadyId, screenshotTokenReadyId } from "@/constants/E2E";
import { SCREENSHOT_STAGE } from "@/constants/Screenshot";
import {
  announceScreenshotReady,
  type ScreenshotReady,
} from "@/screenshot-mode/announceScreenshotReady";
import { runShotSteps } from "@/screenshot-mode/runShotSteps";
import type { ShotStep } from "@/screenshot-mode/shotSteps";
import { IS_SCREENSHOT_MODE } from "@/screenshot-mode/flag";
import { selectTimesLoading, usePrayerTimesStore } from "@/stores/prayerTimes";
import { useScreenshotStore } from "@/stores/screenshotStore";
import { useQuranListeningScreenshotSeed } from "@/screenshot-mode/useQuranListeningScreenshotSeed";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Film = Omit<ScreenshotReady, "stage" | "error"> & { id: string; steps: readonly ShotStep[] };

// Runs a film's steps, then tells the capture tool they ended and how.
const playFilm = async ({ id, steps, ...shot }: Film) => {
  // The router clears the token when it opens another shot.
  const current = () => useScreenshotStore.getState().token === shot.token;
  try {
    // Required here, so the audio players load only when a film runs steps.
    type Handlers = typeof import("@/screenshot-mode/shotHandlers");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { SHOT_HANDLERS } = require("@/screenshot-mode/shotHandlers") as Handlers;
    const finished = await runShotSteps({
      id,
      screen: shot.screen,
      steps,
      handlers: SHOT_HANDLERS,
      sleep,
      current,
    });
    if (finished) announceScreenshotReady({ ...shot, stage: SCREENSHOT_STAGE.STEPS_DONE });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[screenshot] ${message}`);
    if (!current()) return;
    announceScreenshotReady({ ...shot, stage: SCREENSHOT_STAGE.STEPS_FAILED, error: message });
  }
};

export function ScreenshotModeWrapper({ children }: { children: ReactNode }) {
  if (!IS_SCREENSHOT_MODE) return <>{children}</>;
  return <ScreenshotModeWrapperInner>{children}</ScreenshotModeWrapperInner>;
}

// How long the screen draws after the ready marker before the capture tool is
// told: entry animations and late layout finish within it.
const READY_SETTLE_MS = 800;

// Draws nothing; opaque and 4pt so Android reports it visible to Maestro.
const MARKER_STYLE = { position: "absolute", top: "50%", left: 0, width: 4, height: 4 } as const;

// Behind the app, below the status bar: a crop to it drops the system icons.
const FRAME_STYLE = {
  position: "absolute",
  top: initialWindowMetrics?.insets.top ?? 0,
  bottom: 0,
  left: 0,
  right: 0,
} as const;

/** A view the capture flows find by id; unflattened so Android reports it. */
const Probe = ({ id, style }: { id: string; style: typeof MARKER_STYLE | typeof FRAME_STYLE }) => (
  <View
    testID={id}
    accessibilityLabel={id}
    collapsable={false}
    pointerEvents="none"
    style={style}
  />
);

function ScreenshotModeWrapperInner({ children }: { children: ReactNode }) {
  const screen = useScreenshotStore((s) => s.screen);
  const locale = useScreenshotStore((s) => s.locale);
  const loading = usePrayerTimesStore(selectTimesLoading);
  const token = useScreenshotStore((s) => s.token);
  const shotId = useScreenshotStore((s) => s.shotId);
  const steps = useScreenshotStore((s) => s.steps);
  const clock = useScreenshotStore((s) => s.clock);
  const ready = screen !== null && !loading;
  // A film plays once; a later ready for its token would hide its last stage.
  const played = useRef<string | null>(null);
  // The token last announced; its marker is what Android reads.
  const [announced, setAnnounced] = useState<string | null>(null);
  useEffect(() => {
    if (!ready || token === null) return;
    const timer = setTimeout(() => {
      if (played.current === token) return;
      const stage = SCREENSHOT_STAGE.READY;
      announceScreenshotReady({ token, screen, locale, stage, ...(clock ? { clock } : {}) });
      setAnnounced(token);
      if (steps.length === 0) return;
      played.current = token;
      void playFilm({
        token,
        screen,
        locale,
        id: shotId ?? token,
        steps,
        ...(clock ? { clock } : {}),
      });
    }, READY_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [ready, token, screen, locale, shotId, steps, clock]);
  // The player bar is shared by Listen and the tabs, so its seed lives here.
  useQuranListeningScreenshotSeed();
  return (
    <>
      <Probe id={E2E_ID.SCREENSHOT_FRAME} style={FRAME_STYLE} />
      {children}
      {ready ? (
        <>
          <Probe id={E2E_ID.SCREENSHOT_READY} style={MARKER_STYLE} />
          <Probe id={screenshotReadyId(screen, locale)} style={MARKER_STYLE} />
          {announced !== null && announced === token ? (
            <Probe id={screenshotTokenReadyId(announced)} style={MARKER_STYLE} />
          ) : null}
        </>
      ) : null}
    </>
  );
}
