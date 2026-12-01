import { useTranslation } from "react-i18next";
import { Volume1, Volume2 } from "lucide-react-native";

import { Icon } from "@/components/ui/icon";
import { SteppedSlider } from "@/components/ui/stepped-slider";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { ALARM_VOLUME_STEPS } from "@/types/alarm";
import { localizeDigits } from "@/utils/digits";
import { nearestOption } from "@/utils/nearestOption";

type Props = {
  value: number;
  onChange: (volume: number) => void;
};

/** The alarm's volume in steps; the lowest is the floor that keeps it audible. */
const VolumeSlider = ({ value, onChange }: Props) => {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const percent = (step: number) =>
    localizeDigits(
      t("alarm.editor.volumeLevel", { percent: Math.round(step * 100) }),
      locale,
      western
    );

  return (
    <SteppedSlider
      stops={ALARM_VOLUME_STEPS}
      // A saved level off the steps shows at its nearest; only a move writes.
      value={nearestOption(ALARM_VOLUME_STEPS, value)}
      onChange={onChange}
      formatValue={percent}
      stopLabel={percent}
      accessibilityLabel={t("alarm.settings.volume")}
      startMark={<Icon as={Volume1} size="sm" color="$muted" />}
      endMark={<Icon as={Volume2} size="sm" color="$muted" />}
    />
  );
};

export default VolumeSlider;
