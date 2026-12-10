import { FC, ComponentProps } from "react";

import QuranVerse, { VERSE_LINE, VERSE_SCALE } from "@/components/quran/QuranVerse";
import { Text } from "@/components/ui/text";
import { sizeValuesOf } from "@/components/ui/text/sizing";
import { VStack } from "@/components/ui/vstack";

import { useDhikrText } from "@/hooks/useDhikrText";
import type { DhikrText } from "@/utils/athkarText";
import { DHIKR_PART } from "@/constants/AthkarSession";
import { arabicParts } from "@/utils/dhikrParts";

type Props = {
  text: DhikrText;
  size?: "sm" | "md" | "lg" | "xl" | "headline" | "2xl" | "heading";
  fontWeight?: ComponentProps<typeof Text>["fontWeight"];
  textAlign?: "left" | "center" | "right";
  color?: ComponentProps<typeof Text>["color"];
};

const ARABIC_LINE_HEIGHT: Record<string, number> = {
  sm: 22,
  md: 26,
  lg: 30,
  xl: 34,
  headline: 44,
  "2xl": 40,
  heading: 52,
};

/** The tallest line a dhikr draws at `size`, at the default text size: a verse's or the text's. */
export const dhikrLineHeight = (size: NonNullable<Props["size"]>) => {
  const verseSize = Math.round(sizeValuesOf(size).fontSize * VERSE_SCALE);
  return Math.max(ARABIC_LINE_HEIGHT[size] ?? 34, Math.round(verseSize * VERSE_LINE));
};

const AthkarTextDisplay: FC<Props> = ({
  text,
  size = "xl",
  textAlign = "center",
  color = "$typography",
  fontWeight,
}) => {
  const { words, showTranslation } = useDhikrText();
  const { arabic, translation } = words(text);

  return (
    <VStack gap="$3" alignItems={textAlign === "center" ? "center" : undefined}>
      {arabicParts(text, arabic).map((part, i) =>
        part.kind === DHIKR_PART.VERSE ? (
          <QuranVerse
            key={i}
            verse={part.verse}
            typed={part.typed}
            size={size}
            textAlign={textAlign}
            color={color}
          />
        ) : (
          <Text
            key={i}
            size={size}
            textAlign={textAlign}
            color={color}
            fontWeight={fontWeight}
            lineHeight={ARABIC_LINE_HEIGHT[size] ?? 34}
            style={{ writingDirection: "rtl" }}>
            {part.text}
          </Text>
        )
      )}
      {translation && showTranslation && (
        <Text size="sm" textAlign={textAlign} color="$typographySecondary" lineHeight={20}>
          {translation}
        </Text>
      )}
    </VStack>
  );
};

export default AthkarTextDisplay;
