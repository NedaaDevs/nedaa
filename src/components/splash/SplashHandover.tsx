import { useEffect, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";

import { SplashCover } from "@/components/splash/SplashCover";
import { isAlarmScreenPath } from "@/constants/Alarm";
import { APP_STATE } from "@/constants/AppState";
import type { Phase } from "@/constants/Phase";
import { SPLASH_EXIT } from "@/constants/Splash";
import { reducedMotionNow } from "@/hooks/useReducedMotion";
import { IS_SCREENSHOT_MODE } from "@/screenshot-mode/flag";
import { useAppStore } from "@/stores/app";
import { endColdStart, isColdStart } from "@/utils/coldStart";
import { splashRevealPlays } from "@/utils/splashReveal";

type UntilAlarmScreenProps = { onAlarmScreen: () => void; children: ReactNode };

/**
 * Shows its children until an alarm screen opens, which can happen on a start the
 * launch source read as the icon's. Apart from the handover, which outlives the
 * motion, so that following the route ends with it.
 */
const UntilAlarmScreen = ({ onAlarmScreen, children }: UntilAlarmScreenProps) => {
  const onAlarm = isAlarmScreenPath(usePathname());
  useEffect(() => {
    if (onAlarm) onAlarmScreen();
  }, [onAlarm, onAlarmScreen]);
  return onAlarm ? null : children;
};

type Props = {
  /** As `useLaunchSource` reports it. */
  fromIcon: boolean;
  phase: Phase | undefined;
};

/**
 * Takes the native splash away; mount it after the app, once the app is ready.
 * It lifts a drawn copy of the splash where `splashRevealPlays`, else fades it.
 * An alarm screen takes the copy down at once.
 */
export const SplashHandover = ({ fromIcon, phase }: Props) => {
  const isFirstRun = useAppStore((state) => state.isFirstRun);
  const upgradePath = useAppStore((state) => state.upgradePath);
  // Settled as the app becomes ready: nothing later starts or stops it.
  const [plays] = useState(() =>
    splashRevealPlays({
      coldStart: isColdStart(),
      inBackground: AppState.currentState === APP_STATE.BACKGROUND,
      fromIcon,
      reduceMotion: reducedMotionNow(),
      phase,
      isFirstRun,
      upgradePath,
      screenshotMode: IS_SCREENSHOT_MODE,
    })
  );
  const [covering, setCovering] = useState(plays);

  const uncover = () => setCovering(false);

  const left = useRef(false);
  const leaveSplash = (exit: (typeof SPLASH_EXIT)[keyof typeof SPLASH_EXIT]) => {
    if (left.current) return;
    left.current = true;
    SplashScreen.setOptions(exit);
    SplashScreen.hideAsync();
  };

  useEffect(() => {
    endColdStart();
  }, []);

  // Also when the cover goes before its layout could cut the native splash.
  useEffect(() => {
    if (!covering) leaveSplash(SPLASH_EXIT.FADE);
  }, [covering]);

  if (!covering) return null;
  return (
    <UntilAlarmScreen onAlarmScreen={uncover}>
      <SplashCover onCovering={() => leaveSplash(SPLASH_EXIT.CUT)} onDone={uncover} />
    </UntilAlarmScreen>
  );
};
