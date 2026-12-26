import { use } from "react";
import { usePathname } from "expo-router";

import { isAlarmScreenPath } from "@/constants/Alarm";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { AlertLaunchContext } from "@/contexts/AlertLaunchContext";
import { useAppStore } from "@/stores/app";
import { useAthkarStore } from "@/stores/athkar";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { PLAYER_STATE } from "@/types/athkar-audio";
import { QURAN_PLAYER_STATE } from "@/types/quran-audio";
import { isUpgradePathOpen } from "@/utils/onboardingPath";

const FOCUS_PATH = `/${BACK_DESTINATION.ATHKAR_FOCUS.route}`;

/** Whether a prompt would interrupt now; settled once the stored state loads. */
export const useBusyMoment = (): { hydrated: boolean; busy: boolean } => {
  const alertLaunch = use(AlertLaunchContext);
  const pathname = usePathname();
  const hydrated = useAppStore((s) => s.hasHydrated);
  const onboarding = useAppStore(
    (s) => s.isFirstRun || isUpgradePathOpen(s.upgradePath) || s.upgradeShownThisLaunch
  );
  const quranPlaying = useQuranAudioStore((s) => s.playerState === QURAN_PLAYER_STATE.PLAYING);
  const athkarPlaying = useAthkarStore((s) => s.playerState === PLAYER_STATE.PLAYING);

  const busy =
    alertLaunch ||
    onboarding ||
    quranPlaying ||
    athkarPlaying ||
    pathname === FOCUS_PATH ||
    isAlarmScreenPath(pathname);
  return { hydrated, busy };
};
