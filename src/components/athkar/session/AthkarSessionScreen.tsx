import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";

import AudioOnboarding from "@/components/athkar/AudioOnboarding";
import { SessionReader } from "@/components/athkar/session/SessionReader";
import { ATHKAR_TYPE } from "@/constants/Athkar";
import type { AthkarLookId } from "@/constants/AthkarLook";
import { ATHKAR_FOCUS_HREF } from "@/constants/AthkarSession";
import { useAthkarDayLoad } from "@/hooks/useAthkarDayLoad";
import { useAthkarSession } from "@/hooks/useAthkarSession";
import { useDailyPort, useSessionOpening } from "@/hooks/useAthkarSessionPort";
import { useStartAthkarAudio } from "@/hooks/useStartAthkarAudio";
import { useAthkarStore } from "@/stores/athkar";
import { useAthkarNextLine } from "@/hooks/useAthkarNextLine";
import { useAthkarStreakRun } from "@/hooks/useAthkarStreakRun";

type AthkarSessionScreenProps = {
  /** A look being tried on, drawn in place of the stored one. */
  trying?: AthkarLookId;
};

/** The morning or evening session, with its audio session. */
export const AthkarSessionScreen = ({ trying }: AthkarSessionScreenProps) => {
  const { t } = useTranslation();
  const router = useRouter();
  useSessionOpening();
  const port = useDailyPort();
  const session = useAthkarSession(port);
  const day = useAthkarDayLoad();
  const audio = useStartAthkarAudio();
  const type = useAthkarStore((s) => s.currentType);
  const morning = type === ATHKAR_TYPE.MORNING;
  const doneNext = useAthkarNextLine(type);
  const doneStreak = useAthkarStreakRun();
  const period = t(morning ? "athkar.morning" : "athkar.evening");
  const { current } = session;

  return (
    <>
      <SessionReader
        session={session}
        sessionId={type}
        progressDay={port.day ?? null}
        title={period}
        doneMessage={t("athkar.session.done", { type: period })}
        doneNext={doneNext}
        doneStreak={doneStreak}
        daily
        load={day}
        onOpenFocus={() => router.push(ATHKAR_FOCUS_HREF)}
        onStartAudio={() => current && audio.start(current.item.id)}
        trying={trying}
      />
      <AudioOnboarding isOpen={audio.onboardingOpen} onClose={audio.closeOnboarding} />
    </>
  );
};
