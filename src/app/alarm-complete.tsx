import { use, useState } from "react";
import { ScrollView } from "react-native";
import { useLocalSearchParams, Stack, router } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import DhikrWord from "@/components/alarm/challenges/DhikrWord";
import SolvedPanel from "@/components/alarm/challenges/SolvedPanel";
import { RingingColumn } from "@/components/alarm/RingingColumn";
import RingingGround from "@/components/alarm/RingingGround";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { RINGING_PART } from "@/constants/AlarmRinging";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PRESENTATION } from "@/constants/Navigation";
import { OTHER_TIMING } from "@/constants/Prayer";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import { ScheduledAlarmType } from "@/enums/alarm";
import { AppLocale } from "@/enums/app";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { carriedPrayerMoment, ringingTypeOf } from "@/utils/alarmRinging";

/** A dhikr from the hadith: said in Arabic in every locale, with its meaning below. */
const MORNING_DHIKR_AR = "اللهم بك أصبحنا وبك أمسينا وبك نحيا وبك نموت وإليك النشور";
const DHIKR_TYPE = { fontSize: 20, lineHeight: 34 };

/** The morning dhikr: one muted block, so the panel keeps one message. */
const MorningDhikr = () => {
  const { t } = useTranslation();
  return (
    <VStack gap="$tight">
      <DhikrWord
        type={DHIKR_TYPE}
        accessibilityLanguage={AppLocale.AR}
        fontWeight="400"
        color="$muted"
        textAlign="center">
        {MORNING_DHIKR_AR}
      </DhikrWord>
      <Text size="sm" color="$muted" textAlign="center">
        {t("alarm.complete.morningDhikr.translation")}
      </Text>
    </VStack>
  );
};

type Greeting = { title: string; subtitle: string };

/** The greeting after each prayer alarm; a custom alarm has none. */
const GREETING: Record<ScheduledAlarmType, Greeting | null> = {
  [ScheduledAlarmType.FAJR]: {
    title: "alarm.complete.fajr.title",
    subtitle: "alarm.complete.fajr.subtitle",
  },
  [ScheduledAlarmType.JUMMAH]: {
    title: "alarm.complete.friday.title",
    subtitle: "alarm.complete.friday.subtitle",
  },
  [ScheduledAlarmType.CUSTOM]: null,
};

const MINUTE_MS = 60_000;

/** Whole minutes from a moment to a sunrise, rounded up; null with none ahead. */
const minutesUntil = (sunrise: string | undefined, from: number): number | null => {
  if (!sunrise) return null;
  const left = new Date(sunrise).getTime() - from;
  return left > 0 ? Math.ceil(left / MINUTE_MS) : null;
};

/** The greeting, then what follows the alarm, in the panel's two voices. */
const AfterAlarm = ({ type }: { type: ScheduledAlarmType }) => {
  const { t } = useTranslation();
  const greeting = GREETING[type];
  const isFajr = type === ScheduledAlarmType.FAJR;
  // The line is a note of the moment the page opened; the day's times may load after it.
  const [openedAt] = useState(() => Date.now());
  const loaded = usePrayerTimesStore(
    (state) => state.todayTimings?.otherTimings?.[OTHER_TIMING.SUNRISE]
  );
  // The first sunrise to load is the opening day's; a later day's does not replace it.
  const [sunrise, setSunrise] = useState(loaded);
  if (!sunrise && loaded) setSunrise(loaded);
  const sunriseMinutes = isFajr ? minutesUntil(sunrise, openedAt) : null;

  return (
    <VStack gap="$stack">
      {greeting ? (
        <VStack gap="$tight">
          <Text size="lg" bold color="$fg" textAlign="center">
            {t(greeting.title)}
          </Text>
          <Text color="$muted" textAlign="center">
            {t(greeting.subtitle)}
          </Text>
        </VStack>
      ) : null}
      {isFajr ? <MorningDhikr /> : null}
      <VStack gap="$tight">
        {sunriseMinutes !== null ? (
          <Text testID={RINGING_PART.SUNRISE} size="sm" color="$muted" textAlign="center">
            {t("alarm.complete.sunriseIn", { count: sunriseMinutes })}
          </Text>
        ) : null}
        <Text size="sm" color="$muted" textAlign="center">
          {t("alarm.complete.encouragement")}
        </Text>
      </VStack>
    </VStack>
  );
};

const goHome = () => router.replace(BACK_DESTINATION.HOME.href);

export default function AlarmCompleteScreen() {
  // A link can come without either param.
  const {
    alarmId = "",
    alarmType = "",
    prayerMoment,
  } = useLocalSearchParams<{
    alarmId?: string;
    alarmType?: string;
    prayerMoment?: string;
  }>();
  const type = ringingTypeOf(alarmType);
  const { top } = useSafeAreaInsets();
  const edgePadsTop = use(UnderStatusBarContext) === null;

  return (
    <>
      <Stack.Screen
        options={{
          gestureEnabled: true,
          headerShown: false,
          presentation: PRESENTATION.FULL_SCREEN_MODAL,
        }}
      />
      {/* The ground runs under the status bar, over the band an edge that pads the top paints. */}
      <VStack flex={1} marginTop={edgePadsTop ? -top : 0}>
        <RingingGround>
          <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
            <RingingColumn>
              <VStack flex={1} justifyContent="center" paddingVertical="$section">
                <SolvedPanel
                  alarmId={alarmId}
                  alarmType={type}
                  onClose={goHome}
                  carriedMoment={carriedPrayerMoment(prayerMoment)}>
                  <AfterAlarm type={type} />
                </SolvedPanel>
              </VStack>
            </RingingColumn>
          </ScrollView>
        </RingingGround>
      </VStack>
    </>
  );
}
