import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { UMRAH_LAPS } from "@/constants/UmrahGuide";

/** One bar per lap, as drawn: wide and thin; a ring round the current one. */
const PIP = { WIDTH: 26, HEIGHT: "$1.5", RING_GAP: "$0.5" } as const;

/** Done laps are solid, the one under way is the accent, the rest outlined. */
const pipFill = (done: boolean, current: boolean) => {
  if (done) return "$fg";
  return current ? "$accent" : "transparent";
};

/** Seven bars for Sa'i's laps: done, under way, still to walk. */
export const UmrahLapPips = ({ counted }: { counted: number }) => (
  <HStack gap="$1.5" justifyContent="center" alignItems="center">
    {Array.from({ length: UMRAH_LAPS }, (_, i) => {
      const done = i < counted;
      const current = i === counted;
      const bar = (
        <Box
          width={PIP.WIDTH}
          height={PIP.HEIGHT}
          borderRadius="$pill"
          backgroundColor={pipFill(done, current)}
          borderWidth={done || current ? 0 : 1}
          borderColor="$border"
        />
      );
      return current ? (
        <Box
          key={i}
          padding={PIP.RING_GAP}
          borderRadius="$pill"
          borderWidth={1}
          borderColor="$accent">
          {bar}
        </Box>
      ) : (
        <Box key={i}>{bar}</Box>
      );
    })}
  </HStack>
);
