import type { Phase } from "@/constants/Phase";
import type { UpgradePathState } from "@/constants/UpgradePath";
import { hexAlpha } from "@/utils/hexAlpha";
import { isUpgradePathOpen } from "@/utils/onboardingPath";

export type SplashLaunch = {
  /** The first screen of this process; Android can rebuild it in a live one. */
  coldStart: boolean;
  /** iOS can start the app unseen, to refresh its data. */
  inBackground: boolean;
  /** As `useLaunchSource` reports it. */
  fromIcon: boolean;
  /** Undefined until the device reports the setting. */
  reduceMotion: boolean | undefined;
  /** Undefined until the day's times are known, and with them the sky. */
  phase: Phase | undefined;
  isFirstRun: boolean;
  upgradePath: UpgradePathState;
  screenshotMode: boolean;
};

/** Whether the sky rises behind the splash logo, or the splash fades out. */
export const splashRevealPlays = ({
  coldStart,
  inBackground,
  fromIcon,
  reduceMotion,
  phase,
  isFirstRun,
  upgradePath,
  screenshotMode,
}: SplashLaunch): boolean =>
  coldStart &&
  !inBackground &&
  fromIcon &&
  reduceMotion === false &&
  phase !== undefined &&
  !isFirstRun &&
  !isUpgradePathOpen(upgradePath) &&
  !screenshotMode;

const EDGE_STEPS = 8;
const smoothstep = (t: number) => t * t * (3 - 2 * t);

/** `color` for `solid` px from the top, then eased to clear over `edge` px. */
export const softEdgeImage = (color: string, solid: number, edge: number): string => {
  const stops = Array.from({ length: EDGE_STEPS + 1 }, (_, step) => {
    const t = step / EDGE_STEPS;
    return `${hexAlpha(color, 1 - smoothstep(t))} ${solid + edge * t}px`;
  });
  return `linear-gradient(180deg, ${stops.join(", ")})`;
};
