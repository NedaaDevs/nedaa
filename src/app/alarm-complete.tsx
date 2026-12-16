import { use } from "react";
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
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PRESENTATION } from "@/constants/Navigation";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import { ScheduledAlarmType } from "@/enums/alarm";
import { AppLocale } from "@/enums/app";
import { ringingTypeOf } from "@/utils/alarmRinging";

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

const goHome = () => router.replace(BACK_DESTINATION.HOME.href);

export default function AlarmCompleteScreen() {
  // A link can come without either param.
  const { alarmId = "", alarmType = "" } = useLocalSearchParams<{
    alarmId?: string;
    alarmType?: string;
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
                <SolvedPanel alarmId={alarmId} alarmType={type} onClose={goHome}>
                  {type === ScheduledAlarmType.FAJR ? <MorningDhikr /> : null}
                </SolvedPanel>
              </VStack>
            </RingingColumn>
          </ScrollView>
        </RingingGround>
      </VStack>
    </>
  );
}
