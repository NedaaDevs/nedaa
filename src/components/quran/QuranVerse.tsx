import { ComponentProps, useMemo, useState } from "react";

import AyahImage from "@/components/quran/AyahImage";
import { Text } from "@/components/ui/text";
import { sizeValuesOf, type TextSize } from "@/components/ui/text/sizing";
import { VStack } from "@/components/ui/vstack";
import { ayahEndMarker, QURAN_TEXT_FONT } from "@/constants/Quran";
import { QURAN_VERSES } from "@/constants/QuranVerses.generated";
import { DownloadStatus } from "@/enums/quran";
import { usePreviewQuranTheme } from "@/hooks/useResolvedQuranTheme";
import { useQuranStore } from "@/stores/quran";
import type { QuranRef } from "@/types/quran";
import { isWholeAyahs, quotedText, quoteVerse, type QuotedAyah } from "@/utils/quranVerse";

type Props = {
  verse: QuranRef;
  /** The words as the source types them, drawn when the reference does not fit. */
  typed: string;
  /** The size of the words around the verse; the verse draws 15% larger. */
  size?: TextSize;
  color?: ComponentProps<typeof Text>["color"];
  textAlign?: "left" | "center" | "right";
  /** Draws text, never the edition's images, so the words can be copied. */
  selectable?: boolean;
};

/** The root of every drawn verse, for tests that find one. */
export const QURAN_VERSE_TEST_ID = "quran-verse";

// The Quran font reads small beside the UI font at one size, and its marks
// stack high, so it takes a larger size and a taller line.
export const VERSE_SCALE = 1.15;
export const VERSE_LINE = 1.9;

const VERSE_FONT = { fontFamily: QURAN_TEXT_FONT, writingDirection: "rtl" } as const;
const TYPED_FONT = { writingDirection: "rtl" } as const;

const withNumber = (quoted: QuotedAyah): string =>
  quoted.whole ? `${quoted.text} ${ayahEndMarker(quoted.ayah)}` : quoted.text;

/** A verse by reference: whole ayahs as the downloaded edition's images,
 *  otherwise, and for part of an ayah, in the Quran text font. */
const QuranVerse = ({
  verse,
  typed,
  size = "xl",
  color = "$typography",
  textAlign = "center",
  selectable,
}: Props) => {
  const [width, setWidth] = useState(0);
  const version = useQuranStore((s) => s.currentVersion);
  const imagesReady = useQuranStore(
    (s) => s.versionDownloads[s.currentVersion]?.status === DownloadStatus.COMPLETE
  );
  const quranTheme = usePreviewQuranTheme();
  const quoted = useMemo(() => quoteVerse(verse, QURAN_VERSES), [verse]);

  const fontSize = Math.round(sizeValuesOf(size).fontSize * VERSE_SCALE);
  const drawText = (text: string) => (
    <Text
      fontSize={fontSize}
      lineHeight={Math.round(fontSize * VERSE_LINE)}
      letterSpacing={0}
      textAlign={textAlign}
      color={color}
      selectable={selectable}
      style={VERSE_FONT}>
      {text}
    </Text>
  );

  // A reference the table cannot quote draws the typed words, never a guess.
  if (!quoted) {
    return (
      <Text
        size={size}
        textAlign={textAlign}
        color={color}
        selectable={selectable}
        style={TYPED_FONT}>
        {typed}
      </Text>
    );
  }

  const asImages = !selectable && imagesReady && isWholeAyahs(verse) && width > 0;

  return (
    <VStack
      testID={QURAN_VERSE_TEST_ID}
      accessible
      accessibilityRole="text"
      accessibilityLabel={quotedText(quoted)}
      alignSelf="stretch"
      gap="$2"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {asImages
        ? quoted.map((part) => (
            <AyahImage
              key={part.ayah}
              version={version}
              page={part.page}
              surah={verse.surah}
              ayah={part.ayah}
              quranTheme={quranTheme}
              maxWidth={width}
              fallback={drawText(withNumber(part))}
            />
          ))
        : drawText(quoted.map(withNumber).join(" "))}
    </VStack>
  );
};

export default QuranVerse;
