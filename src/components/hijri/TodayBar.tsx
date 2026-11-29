import type { ColorTokens } from "tamagui";

import { Box } from "@/components/ui/box";
import { TODAY_BAR } from "@/constants/HijriCalendar";

/** The bar under today's day or month, in the ink of what it sits on. */
export const TodayBar = ({ color }: { color: ColorTokens }) => (
  <Box
    position="absolute"
    bottom={TODAY_BAR.INSET}
    width={TODAY_BAR.WIDTH}
    height={TODAY_BAR.HEIGHT}
    borderRadius="$pill"
    backgroundColor={color}
  />
);
