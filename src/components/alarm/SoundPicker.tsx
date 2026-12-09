import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import * as ExpoAlarm from "expo-alarm";

import { addSoundSheet } from "@/components/AddCustomSoundModal";
import { SoundPicker as SoundList } from "@/components/ui/sound-picker";
import { useCustomSoundsStore } from "@/stores/customSounds";
import type { SoundChoice } from "@/types/sound";
import { deviceSoundChoices, getAlarmSoundChoices } from "@/utils/sound";

type Props = {
  value: string;
  onChange: (sound: string) => void;
};

/** The alarm's sound: the app's, the user's own and the device's alarm sounds. */
const SoundPicker = ({ value, onChange }: Props) => {
  const { t } = useTranslation();
  // Alarms store a custom sound's URI: no JS runs when an alarm fires.
  const customSounds = useCustomSoundsStore((state) => state.customSounds);
  const [deviceSounds, setDeviceSounds] = useState<SoundChoice<string>[]>([]);

  useEffect(() => {
    let live = true;
    void ExpoAlarm.getSystemAlarmSounds().then((sounds) => {
      if (live) setDeviceSounds(deviceSoundChoices(sounds));
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <SoundList
      addSheet={addSoundSheet}
      label={t("prayerDetail.alarm.sound")}
      options={getAlarmSoundChoices(customSounds, t, value, deviceSounds)}
      value={value}
      onChange={onChange}
    />
  );
};

export default SoundPicker;
