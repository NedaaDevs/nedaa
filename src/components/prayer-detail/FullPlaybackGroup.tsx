import { Platform } from "react-native";
import { useTranslation } from "react-i18next";

import { SwitchGroup } from "@/components/ui/switch-group";
import { NOTIFICATION_TYPE } from "@/constants/Notification";
import { PlatformType } from "@/enums/app";
import { AUDIO_STREAM as STREAM } from "@/enums/notifications";
import { useNotificationStore } from "@/stores/notification";

type PlaybackType = typeof NOTIFICATION_TYPE.PRAYER | typeof NOTIFICATION_TYPE.IQAMA;
const COPY = {
  [NOTIFICATION_TYPE.PRAYER]: {
    label: "notification.fullAthanPlayback",
    on: "prayerDetail.playback.athanOn",
    silent: "notification.respectSilentMode",
    silentSummary: "notification.respectSilentMode.description",
  },
  [NOTIFICATION_TYPE.IQAMA]: {
    label: "notification.fullIqamaPlayback",
    on: "prayerDetail.playback.iqamaOn",
    silent: "notification.iqamaRespectSilentMode",
    silentSummary: "notification.iqamaRespectSilentMode.description",
  },
} as const;

/**
 * Full playback of the Athan or the Iqama, under the sound it changes. It is one setting for every
 * prayer, and its summary says so. Android only: iOS has no foreground player.
 */
export const FullPlaybackGroup = ({ type }: { type: PlaybackType }) => {
  const { t } = useTranslation();
  const athan = type === NOTIFICATION_TYPE.PRAYER;
  const full = useNotificationStore((state) =>
    athan ? state.fullAthanPlayback : state.fullIqamaPlayback
  );
  const stream = useNotificationStore((state) =>
    athan ? state.athanAudioStream : state.iqamaAudioStream
  );
  const setFull = useNotificationStore((state) =>
    athan ? state.updateFullAthanPlayback : state.updateFullIqamaPlayback
  );
  const setStream = useNotificationStore((state) =>
    athan ? state.updateAthanAudioStream : state.updateIqamaAudioStream
  );

  if (Platform.OS !== PlatformType.ANDROID) return null;

  const copy = COPY[type];

  return (
    <SwitchGroup
      label={t(copy.label)}
      summary={t(full ? copy.on : "prayerDetail.playback.summary.off")}
      value={full}
      onValueChange={(on) => void setFull(on)}>
      {/* Athan and Iqama both hold one, so each names its parent. */}
      <SwitchGroup
        label={t(copy.silent)}
        spokenLabel={t("a11y.join", { first: t(copy.label), second: t(copy.silent) })}
        summary={t(copy.silentSummary)}
        value={stream === STREAM.RINGER}
        onValueChange={(on) => void setStream(on ? STREAM.RINGER : STREAM.MEDIA)}
      />
    </SwitchGroup>
  );
};
