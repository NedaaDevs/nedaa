import { Text } from "@/components/ui/text";
import { metadataFontFamily } from "@/utils/surahName";

/** Arabic names in the Quran font read small at the Latin size. */
const SCRIPT_NAME_SIZE = { md: 20, lg: 22, "2xl": 30 } as const;

/** The Quran font's own line box is 1.76; a name's ink, hamza to tail, needs 1.47. */
const SCRIPT_LINE_RATIO = 1.5;

type Props = { name: string; size: keyof typeof SCRIPT_NAME_SIZE };

/** A surah's name on one line, in the Quran font where the app uses it. */
export const SurahName = ({ name, size }: Props) => {
  const scriptFont = metadataFontFamily();
  const scriptSize = scriptFont ? SCRIPT_NAME_SIZE[size] : undefined;
  return (
    <Text
      size={size}
      fontSize={scriptSize}
      lineHeight={scriptSize ? scriptSize * SCRIPT_LINE_RATIO : undefined}
      fontWeight={scriptFont ? "400" : "600"}
      color="$fg"
      numberOfLines={1}
      style={scriptFont ? { fontFamily: scriptFont } : undefined}>
      {name}
    </Text>
  );
};
