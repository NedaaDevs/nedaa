import { View } from "react-native";

import { Box } from "@/components/ui/box";
import { AUDIO_PLAYER_SIZE } from "@/constants/AudioPlayer";

type Props = {
  /** How far through, from 0 to 1. */
  fraction: number;
  /** Runs left to right in every language, as recited time does. */
  ltr?: boolean;
};

/** The thin line along a card's foot that shows how far audio has played. */
export const ProgressLine = ({ fraction, ltr = false }: Props) => (
  <Box
    position="absolute"
    start={0}
    end={0}
    bottom={0}
    height={AUDIO_PLAYER_SIZE.BAR_LINE}
    backgroundColor="$track"
    style={ltr ? { direction: "ltr" } : undefined}
    aria-hidden>
    <View style={{ width: `${Math.min(Math.max(fraction, 0), 1) * 100}%`, height: "100%" }}>
      <Box flex={1} backgroundColor="$accent" />
    </View>
  </Box>
);
