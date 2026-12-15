import type { TFunction } from "i18next";
import { Repeat } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { AUDIO_PLAYER_PART } from "@/constants/AudioPlayer";
import type { AudioPlayerRepeat } from "@/types/audioPlayer";
import { formatNumberToLocale } from "@/utils/number";

const digits = (n: number) => formatNumberToLocale(String(n));

/** The round a Repeat is on, as a screen reader says it. */
export const repeatRoundText = ({ round, rounds }: AudioPlayerRepeat, t: TFunction): string =>
  rounds === null
    ? t("a11y.audioPlayer.repeatUntilStop", { round: digits(round) })
    : t("a11y.audioPlayer.repeatRound", { round: digits(round), total: digits(rounds) });

/** The round a Repeat is on, the same in the bar and the sheet; until stopped, its number. */
export const RepeatRound = ({ repeat }: { repeat: AudioPlayerRepeat }) => {
  const { t } = useTranslation();
  const { round, rounds } = repeat;
  return (
    <HStack
      testID={AUDIO_PLAYER_PART.REPEAT}
      accessible
      accessibilityLabel={repeatRoundText(repeat, t)}
      alignItems="center"
      gap="$1"
      flexShrink={0}>
      <Icon as={Repeat} size="xs" color="$muted" />
      <Text size="sm" color="$muted" numberOfLines={1}>
        {rounds === null
          ? digits(round)
          : t("audioPlayer.repeat.round", { round: digits(round), total: digits(rounds) })}
      </Text>
    </HStack>
  );
};
