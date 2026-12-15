import { use, useEffect, useState } from "react";
import { usePathname } from "expo-router";

import { isAlarmScreenPath } from "@/constants/Alarm";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { AlertLaunchContext } from "@/contexts/AlertLaunchContext";
import { useAppStore } from "@/stores/app";
import { useAthkarStore } from "@/stores/athkar";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { PLAYER_STATE } from "@/types/athkar-audio";
import { QURAN_PLAYER_STATE } from "@/types/quran-audio";
import { onForeground } from "@/utils/appForeground";
import { isUpgradePathOpen } from "@/utils/onboardingPath";

const FOCUS_PATH = `/${BACK_DESTINATION.ATHKAR_FOCUS.route}`;

// Whether the crash prompt may open. A busy moment waits for the next return
// to the front; an alert launch waits for the next cold start.
export const useCrashPromptTurn = (): boolean => {
  const alertLaunch = use(AlertLaunchContext);
  const pathname = usePathname();
  const hydrated = useAppStore((s) => s.hasHydrated);
  const onboarding = useAppStore(
    (s) => s.isFirstRun || isUpgradePathOpen(s.upgradePath) || s.upgradeShownThisLaunch
  );
  const quranPlaying = useQuranAudioStore((s) => s.playerState === QURAN_PLAYER_STATE.PLAYING);
  const athkarPlaying = useAthkarStore((s) => s.playerState === PLAYER_STATE.PLAYING);
  const [passed, setPassed] = useState(false);

  useEffect(() => {
    const subscription = onForeground(() => setPassed(false));
    return () => subscription.remove();
  }, []);

  const busy =
    alertLaunch ||
    onboarding ||
    quranPlaying ||
    athkarPlaying ||
    pathname === FOCUS_PATH ||
    isAlarmScreenPath(pathname);
  // Set during render: a busy moment counts once the stored state has loaded.
  if (hydrated && busy && !passed) setPassed(true);

  return hydrated && !busy && !passed;
};
