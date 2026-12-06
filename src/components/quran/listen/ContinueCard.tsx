import { useTranslation } from "react-i18next";
import { Play } from "lucide-react-native";

import { PlayFace } from "@/components/audio/AudioPlayerParts";
import { ProgressLine } from "@/components/audio/ProgressLine";
import { SurahName } from "@/components/quran/listen/SurahName";
import { Card } from "@/components/ui/card";
import { HStack } from "@/components/ui/hstack";
import { ICON_SIZES } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { QURAN_LISTEN_SIZE, QURAN_LISTEN_TEST_ID } from "@/constants/QuranListen";
import { formatPlaybackTime } from "@/utils/playbackTime";
import { localizedSurahName } from "@/utils/surahName";

type Props = {
  surah: number;
  /** The reciter it stopped in, which may not be the chosen one. */
  reciter: string;
  /** The recitation style's label, such as Murattal. */
  style: string;
  /** Seconds into the surah. */
  position: number;
  /** The surah's length in seconds; null draws no progress line. */
  duration: number | null;
  /** Where it stopped, as a screen reader says it. */
  spoken: string;
  onPress: () => void;
};

/** A surah stopped part-way: the whole card resumes it, in its own voice. */
export const ContinueCard = ({
  surah,
  reciter,
  style,
  position,
  duration,
  spoken,
  onPress,
}: Props) => {
  const { t } = useTranslation();
  const fraction = duration ? position / duration : 0;

  return (
    <Card.Pressable
      testID={QURAN_LISTEN_TEST_ID.CONTINUE}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("a11y.join", {
        first: spoken,
        second: t("a11y.quran.listen.reciterControl", { name: reciter, style }),
      })}
      accessibilityHint={t("a11y.quran.listen.continueHint")}
      minHeight={QURAN_LISTEN_SIZE.CONTINUE_MIN_HEIGHT}
      flexDirection="row"
      alignItems="center"
      gap="$3"
      overflow="hidden">
      <VStack flex={1} minWidth={0}>
        <Text size="helper" color="$muted">
          {t("quran.listen.continue.label")}
        </Text>
        <SurahName name={localizedSurahName(surah)} size="lg" />
        {/* The voice may shorten; the time, the card's point, never does. */}
        <HStack gap="$1" minWidth={0}>
          <Text size="sm" color="$muted" numberOfLines={1} flexShrink={1}>
            {t("quran.listen.downloads.voice", { name: reciter, style })}
          </Text>
          <Text size="sm" color="$muted" flexShrink={0} testID={QURAN_LISTEN_TEST_ID.CONTINUE_TIME}>
            {t("quran.listen.continue.from", { time: formatPlaybackTime(position) })}
          </Text>
        </HStack>
      </VStack>
      <HStack
        width={QURAN_LISTEN_SIZE.CONTINUE_PLAY}
        height={QURAN_LISTEN_SIZE.CONTINUE_PLAY}
        borderRadius="$pill"
        backgroundColor="$accent"
        alignItems="center"
        justifyContent="center"
        aria-hidden>
        <PlayFace icon={Play} busy={false} size={ICON_SIZES.md} />
      </HStack>
      {/* Recited time runs left to right, as in the player. */}
      {fraction > 0 ? <ProgressLine fraction={fraction} ltr /> : null}
    </Card.Pressable>
  );
};
