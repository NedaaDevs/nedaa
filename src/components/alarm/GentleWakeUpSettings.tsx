import { useTranslation } from "react-i18next";

import { ChoiceCaption } from "@/components/alarm/ChoiceCaption";
import { LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { SEGMENTED_FORM, SegmentedChoice } from "@/components/ui/segmented-choice";
import { SwitchGroup } from "@/components/ui/switch-group";
import { VStack } from "@/components/ui/vstack";
import { GENTLE_WAKEUP_DURATIONS, type GentleWakeUpConfig } from "@/types/alarm";
import { nearestOption } from "@/utils/nearestOption";

type Props = {
  value: GentleWakeUpConfig;
  onChange: (config: GentleWakeUpConfig) => void;
};

/** A sound that rises to full volume, and how long it takes. */
const GentleWakeUpSettings = ({ value, onChange }: Props) => {
  const { t } = useTranslation();
  const duration = nearestOption(GENTLE_WAKEUP_DURATIONS, value.durationMinutes);
  const minutes = (count: number) => t("common.minute", { count });

  return (
    <SwitchGroup
      variant={LIST_ROW_VARIANT.GROUPED}
      label={t("alarm.settings.gentleWakeUp")}
      summary={value.enabled ? minutes(duration) : t("alarm.settings.gentleWakeUpDescription")}
      value={value.enabled}
      onValueChange={(enabled) => onChange({ ...value, enabled })}>
      <VStack gap="$tight">
        <ChoiceCaption>{t("alarm.settings.duration")}</ChoiceCaption>
        <SegmentedChoice
          options={GENTLE_WAKEUP_DURATIONS}
          value={duration}
          standIn={duration !== value.durationMinutes}
          onChange={(durationMinutes) => onChange({ ...value, durationMinutes })}
          accessibilityLabel={t("alarm.settings.duration")}
          label={String}
          spokenLabel={minutes}
          form={SEGMENTED_FORM.COMPACT}
        />
      </VStack>
    </SwitchGroup>
  );
};

export default GentleWakeUpSettings;
