import { useTranslation } from "react-i18next";

import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { formatPlaybackTime } from "@/utils/playbackTime";

type Props = {
  reciter: string;
  /** The recitation style's label, such as Murattal. */
  style: string;
  /** Seconds in, where it stopped; null plays from the start. */
  position: number | null;
  /** It played to the end. */
  finished?: boolean;
  /** The time's test id, where a test reads it. */
  timeTestID?: string;
};

/** A voice and where it plays from: "Minshawi · Murattal · from 12:40". */
export const PlaceLine = ({ reciter, style, position, finished = false, timeTestID }: Props) => {
  const { t } = useTranslation();
  const time = finished
    ? t("quran.listen.saved.finished")
    : position === null
      ? t("quran.listen.saved.fromStart")
      : t("quran.listen.continue.from", { time: formatPlaybackTime(position) });

  return (
    // The voice may shorten; the time, the line's point, never does.
    <HStack gap="$1" minWidth={0}>
      <Text size="sm" color="$muted" numberOfLines={1} flexShrink={1}>
        {t("quran.listen.downloads.voice", { name: reciter, style })}
      </Text>
      <Text size="sm" color="$muted" flexShrink={0} testID={timeTestID}>
        {time}
      </Text>
    </HStack>
  );
};
