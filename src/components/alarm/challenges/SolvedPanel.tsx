import { useEffect, useRef, useState, type ReactNode } from "react";
import { View, type ViewInstance } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import type { PrayerMomentParams } from "expo-alarm";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HIDDEN_FROM_READER } from "@/constants/Accessibility";
import { RINGING_PART } from "@/constants/AlarmRinging";
import { TASK_ENTER_MS } from "@/constants/WakeTaskShell";
import { ScheduledAlarmType } from "@/enums/alarm";
import { useAlarmLarge } from "@/hooks/useAlarmLarge";
import { useAlarmPrayer } from "@/hooks/useAlarmPrayer";
import { useClockTime } from "@/hooks/useClockTime";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { TextScaleContext } from "@/hooks/useTextScale";
import { focusOn } from "@/utils/accessibilityFocus";
import { solvedLineKey } from "@/utils/alarmRinging";

type Props = {
  alarmId: string;
  alarmType: ScheduledAlarmType;
  /** Left out where the screen keeps Done at its foot. */
  onClose?: () => void;
  /** The prayer moment a route carried, for an alarm whose record is gone. */
  carriedMoment?: PrayerMomentParams | null;
  /** Drawn, and read aloud, after the message and before Done. */
  children?: ReactNode;
};

/** The way out of a stopped alarm. */
export const SolvedClose = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  const done = t("alarm.guide.done");
  return (
    <Button size="lg" onPress={onClose} accessibilityLabel={done}>
      <Button.Text size="xl" fontWeight="600">
        {done}
      </Button.Text>
    </Button>
  );
};

/** After the last task: the alarm has stopped, and when its prayer began. */
const SolvedPanel = ({ alarmId, alarmType, onClose, carriedMoment, children }: Props) => {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const large = useAlarmLarge();
  const clockTime = useClockTime();
  const { prayer, moment } = useAlarmPrayer(alarmId, alarmType, carriedMoment);
  // An alarm can ring before its prayer, so the sentence reads from the solve.
  const [solvedAt] = useState(Date.now);
  const title = useRef<ViewInstance>(null);

  // The solved board held the reader's focus, so focus moves here.
  useEffect(() => focusOn(title.current), []);

  const time = moment && clockTime(moment.time, moment.timezone);
  const key = solvedLineKey(alarmType, moment?.time.getTime() ?? null, solvedAt);

  return (
    <TextScaleContext value={large?.boardText ?? null}>
      <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(TASK_ENTER_MS)}>
        <VStack
          testID={RINGING_PART.SOLVED}
          gap="$stack"
          padding="$group"
          borderRadius="$card"
          borderWidth={1.5}
          borderColor="$hairline"
          backgroundColor="$surface">
          <HStack gap="$stack" alignItems="center">
            <Box
              {...HIDDEN_FROM_READER}
              width="$10"
              height="$10"
              borderRadius="$pill"
              borderWidth={2}
              borderColor="$fg"
              alignItems="center"
              justifyContent="center">
              <Icon as={Check} size="xl" color="$fg" />
            </Box>
            <VStack flex={1} gap="$tight">
              <View ref={title} accessible accessibilityRole="header">
                <Text size="headline" bold color="$fg">
                  {t("alarm.solved.title")}
                </Text>
              </View>
              {prayer && time && key ? (
                <Text
                  size="lg"
                  fontWeight="500"
                  color="$muted"
                  accessibilityLabel={t(key, { prayer, time: time.spoken })}>
                  {t(key, { prayer, time: time.shown })}
                </Text>
              ) : null}
            </VStack>
          </HStack>
          {children}
          {onClose ? <SolvedClose onClose={onClose} /> : null}
        </VStack>
      </Animated.View>
    </TextScaleContext>
  );
};

export default SolvedPanel;
