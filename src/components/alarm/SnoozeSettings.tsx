import { useTranslation } from "react-i18next";

import { ChoiceCaption } from "@/components/alarm/ChoiceCaption";
import { LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { SEGMENTED_FORM, SegmentedChoice } from "@/components/ui/segmented-choice";
import { SwitchGroup } from "@/components/ui/switch-group";
import { VStack } from "@/components/ui/vstack";
import { SNOOZE_DURATIONS, SNOOZE_MAX_COUNTS, type SnoozeConfig } from "@/types/alarm";
import { nearestOption } from "@/utils/nearestOption";

type Props = {
  value: SnoozeConfig;
  onChange: (config: SnoozeConfig) => void;
};

/** Snooze on or off, how long one lasts and how many the ringing screen allows. */
const SnoozeSettings = ({ value, onChange }: Props) => {
  const { t } = useTranslation();
  // A saved value off the choices shows at its nearest; only a press writes.
  const duration = nearestOption(SNOOZE_DURATIONS, value.durationMinutes);
  const maxCount = nearestOption(SNOOZE_MAX_COUNTS, value.maxCount);
  const minutes = (count: number) => t("common.minute", { count });
  const times = (count: number) => t("alarm.editor.snoozeTimes", { count });

  return (
    <SwitchGroup
      variant={LIST_ROW_VARIANT.GROUPED}
      label={t("alarm.settings.snooze")}
      summary={
        value.enabled
          ? t("alarm.editor.snoozeSummary", { duration: minutes(duration), count: maxCount })
          : undefined
      }
      value={value.enabled}
      onValueChange={(enabled) => onChange({ ...value, enabled })}>
      <VStack gap="$tight">
        <ChoiceCaption>{t("alarm.settings.snoozeDuration")}</ChoiceCaption>
        <SegmentedChoice
          options={SNOOZE_DURATIONS}
          value={duration}
          standIn={duration !== value.durationMinutes}
          onChange={(durationMinutes) => onChange({ ...value, durationMinutes })}
          accessibilityLabel={t("alarm.settings.snoozeDuration")}
          label={String}
          spokenLabel={minutes}
          form={SEGMENTED_FORM.COMPACT}
        />
      </VStack>
      <VStack gap="$tight">
        <ChoiceCaption>{t("alarm.settings.maxSnoozes")}</ChoiceCaption>
        <SegmentedChoice
          options={SNOOZE_MAX_COUNTS}
          value={maxCount}
          standIn={maxCount !== value.maxCount}
          onChange={(count) => onChange({ ...value, maxCount: count })}
          accessibilityLabel={t("alarm.settings.maxSnoozes")}
          label={String}
          spokenLabel={times}
          form={SEGMENTED_FORM.COMPACT}
        />
      </VStack>
    </SwitchGroup>
  );
};

export default SnoozeSettings;
