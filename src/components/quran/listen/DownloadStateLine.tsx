import type { ReactNode } from "react";
import { AlertCircle, Clock, Pause, type LucideIcon } from "lucide-react-native";

import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { SURAH_DOWNLOAD_STATE, type SurahDownloadState } from "@/constants/QuranListen";

/** The icon before a row's state line. */
export const STATE_ICON = 15;

type Look = { icon: LucideIcon | null; color: "$fg" | "$mutedSky" | "$danger" };

const PLAIN: Look = { icon: null, color: "$fg" };

// How each transfer state draws its line; the rest are plain.
const LOOK: Partial<Record<SurahDownloadState, Look>> = {
  [SURAH_DOWNLOAD_STATE.PAUSED]: { icon: Pause, color: "$fg" },
  [SURAH_DOWNLOAD_STATE.WAITING]: { icon: Clock, color: "$mutedSky" },
  [SURAH_DOWNLOAD_STATE.WAITING_WIFI]: { icon: Clock, color: "$mutedSky" },
  [SURAH_DOWNLOAD_STATE.FAILED]: { icon: AlertCircle, color: "$danger" },
};

type Props = {
  /** The transfer the line is about; null when it is about something else, such as playback. */
  state: SurahDownloadState | null;
  line: string;
  /** Stands in for the state's own icon, such as the playing bars. */
  lead?: ReactNode;
  testID?: string;
};

/** Where a surah's transfer stands: an icon, then its words in the state's colour. */
export const DownloadStateLine = ({ state, line, lead, testID }: Props) => {
  const look = (state && LOOK[state]) || PLAIN;
  const icon = look.icon ? <Icon as={look.icon} size={STATE_ICON} color={look.color} /> : null;
  return (
    <HStack testID={testID} alignItems="center" gap="$1.5">
      {lead ?? icon}
      <Text size="helper" fontWeight="600" color={look.color} numberOfLines={1} numeric>
        {line}
      </Text>
    </HStack>
  );
};
