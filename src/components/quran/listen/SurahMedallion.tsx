import Svg, { Rect } from "react-native-svg";

import { useThemeColor } from "@/components/ui/theme-color";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { QURAN_LISTEN_SIZE } from "@/constants/QuranListen";
import { formatNumberToLocale } from "@/utils/number";

const { MEDALLION: SIZE, MEDALLION_SQUARE: SQUARE, MEDALLION_STROKE: STROKE } = QURAN_LISTEN_SIZE;
const OFFSET = (SIZE - SQUARE) / 2;
const CORNER = 2;

type Props = {
  surah: number;
  /** The playing surah's star takes the accent. */
  active?: boolean;
};

/** The surah's number inside an eight-pointed star of two squares. */
export const SurahMedallion = ({ surah, active = false }: Props) => {
  const stroke = useThemeColor(active ? "$accent" : "$handle");
  const square = {
    x: OFFSET,
    y: OFFSET,
    width: SQUARE,
    height: SQUARE,
    rx: CORNER,
    fill: "none",
    stroke,
    strokeWidth: STROKE,
  };

  return (
    <VStack width={SIZE} height={SIZE} alignItems="center" justifyContent="center" flexShrink={0}>
      <Svg width={SIZE} height={SIZE} style={{ position: "absolute" }}>
        <Rect {...square} />
        <Rect {...square} transform={`rotate(45, ${SIZE / 2}, ${SIZE / 2})`} />
      </Svg>
      <Text size="helper" fontWeight="600" color="$fg" numeric glyph>
        {formatNumberToLocale(String(surah))}
      </Text>
    </VStack>
  );
};
