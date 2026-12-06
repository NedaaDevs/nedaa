import { useTranslation } from "react-i18next";

import { ChoiceCaption } from "@/components/alarm/ChoiceCaption";
import { LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { SwitchGroup } from "@/components/ui/switch-group";
import { VStack } from "@/components/ui/vstack";
import { VIBRATION_PATTERN } from "@/constants/Alarm";
import type { VibrationConfig, VibrationPattern } from "@/types/alarm";

type Props = {
  value: VibrationConfig;
  onChange: (config: VibrationConfig) => void;
};

const PATTERNS = Object.values(VIBRATION_PATTERN);

const PATTERN_LABEL = {
  [VIBRATION_PATTERN.DEFAULT]: "alarm.vibration.default",
  [VIBRATION_PATTERN.GENTLE]: "alarm.vibration.gentle",
  [VIBRATION_PATTERN.AGGRESSIVE]: "alarm.vibration.aggressive",
} as const satisfies Record<VibrationPattern, string>;

/** Vibration on or off, and the pattern the alarm plays. */
const VibrationSettings = ({ value, onChange }: Props) => {
  const { t } = useTranslation();
  const name = (pattern: VibrationPattern) => t(PATTERN_LABEL[pattern]);

  return (
    <SwitchGroup
      variant={LIST_ROW_VARIANT.GROUPED}
      label={t("alarm.settings.vibration")}
      summary={value.enabled ? name(value.pattern) : undefined}
      value={value.enabled}
      onValueChange={(enabled) => onChange({ ...value, enabled })}>
      <VStack gap="$tight">
        <ChoiceCaption>{t("alarm.settings.pattern")}</ChoiceCaption>
        <SegmentedChoice
          options={PATTERNS}
          value={value.pattern}
          onChange={(pattern) => onChange({ ...value, pattern })}
          accessibilityLabel={t("alarm.settings.pattern")}
          label={name}
        />
      </VStack>
    </SwitchGroup>
  );
};

export default VibrationSettings;
