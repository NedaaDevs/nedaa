import { useState } from "react";
import type { ParseKeys } from "i18next";
import { useTranslation } from "react-i18next";

import { ChoiceCaption } from "@/components/alarm/ChoiceCaption";
import { RingTime } from "@/components/alarm/RingTime";
import { Disclosure } from "@/components/ui/disclosure";
import { HStack } from "@/components/ui/hstack";
import { SEGMENTED_FORM, SegmentedChoice } from "@/components/ui/segmented-choice";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ALARM_TIMING_CHOICES, ALARM_TIMING_MODE, timingForMode } from "@/constants/Alarm";
import { RING_TIME_SIZE } from "@/constants/AlarmHub";
import { useAlarmFiresAt } from "@/hooks/useAlarmFiresAt";
import {
  DEFAULT_TIMING_CONFIG,
  type AlarmType,
  type TimingConfig,
  type TimingMode,
} from "@/types/alarm";
import { alarmTimingSummary } from "@/utils/alarmTimingSummary";

type Props = {
  value: TimingConfig;
  alarmType: AlarmType;
  onChange: (config: TimingConfig) => void;
};

const MODE_LABEL: Record<TimingMode, ParseKeys> = {
  [ALARM_TIMING_MODE.AT_PRAYER_TIME]: "alarm.settings.atPrayerTime",
  [ALARM_TIMING_MODE.BEFORE_PRAYER_TIME]: "alarm.settings.beforePrayerTime",
};

/** When the alarm rings: at the prayer or minutes before it, and the time that makes. */
const TimingSettings = ({ value, alarmType, onChange }: Props) => {
  const { t } = useTranslation();
  const timing = value ?? DEFAULT_TIMING_CONFIG;
  const firesAt = useAlarmFiresAt(alarmType, timing);
  // A mode just switched to before opens its steps, so the next choice is in view.
  const [choseBefore, setChoseBefore] = useState(false);

  const { modes, minuteSteps } = ALARM_TIMING_CHOICES[alarmType];
  const offersModeChoice = modes.length > 1;
  const showsSteps = timing.mode === ALARM_TIMING_MODE.BEFORE_PRAYER_TIME || !offersModeChoice;

  const chooseMode = (mode: TimingMode) => {
    setChoseBefore(mode === ALARM_TIMING_MODE.BEFORE_PRAYER_TIME);
    onChange(timingForMode(alarmType, mode));
  };

  return (
    <VStack gap="$3">
      {offersModeChoice && (
        <SegmentedChoice
          options={modes}
          value={timing.mode}
          onChange={chooseMode}
          accessibilityLabel={t("alarm.settings.timing")}
          label={(mode) => t(MODE_LABEL[mode])}
        />
      )}

      {showsSteps && (
        <Disclosure title={alarmTimingSummary(alarmType, timing, t)} defaultOpen={choseBefore}>
          <VStack gap="$tight" paddingBottom="$3">
            <ChoiceCaption>{t("alarm.settings.minutesBefore")}</ChoiceCaption>
            <SegmentedChoice
              options={minuteSteps}
              value={timing.minutesBefore}
              onChange={(minutesBefore) => onChange({ ...timing, minutesBefore })}
              accessibilityLabel={t("alarm.settings.minutesBefore")}
              label={String}
              spokenLabel={(minutes) => t("common.minute", { count: minutes })}
              form={SEGMENTED_FORM.COMPACT}
            />
          </VStack>
        </Disclosure>
      )}

      {firesAt && (
        <HStack
          accessible
          accessibilityLabel={t("a11y.join", {
            first: t("alarm.editor.nextRing"),
            second: firesAt.line.spoken,
          })}
          alignItems="center"
          justifyContent="space-between"
          gap="$2">
          <Text size="sm" typography="helper" color="$muted" flexShrink={1}>
            {t("alarm.editor.nextRing")}
          </Text>
          <RingTime ring={firesAt} size={RING_TIME_SIZE.COMPACT} />
        </HStack>
      )}
    </VStack>
  );
};

export default TimingSettings;
