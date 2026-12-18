import { Text as RNText } from "react-native";
import { XStack, YStack } from "tamagui";
import { useTranslation } from "react-i18next";

import { BrandMark } from "@/components/ui/brand-mark";
import { ARABIC_FACES, LATIN_FACES } from "@/constants/Fonts";
import { MushafVersion, QuranThemeType } from "@/enums/quran";
import { QURAN_THEME_COLORS, QURAN_TEXT_FONT } from "@/constants/Quran";
import { isArabicScript, metadataFontFamily } from "@/utils/surahName";
import AyahImage from "@/components/quran/AyahImage";
import { quietInk } from "@/utils/shareCard";

export const AYAH_SHARE_PART = {
  BRAND: "ayah-share-brand",
  MARK: "ayah-share-mark",
  TAGLINE: "ayah-share-tagline",
} as const;

/** The brand line, in points: it is a picture, so the reader's text size leaves it be. */
const BRAND_LINE = { mark: 20, fontSize: 12, lineHeight: 20 } as const;

interface AyahShareCardProps {
  version: MushafVersion;
  page: number;
  surah: number;
  ayah: number;
  quranTheme: QuranThemeType;
  includeLogo: boolean;
  text: string;
  surahName: string;
  ayahRef: string;
  width: number;
}

const PADDING = 26;

// The Mushaf share card: the verse as its edition's own lines on the reader's
// paper, with the reference and an optional brand line. Hafs text stands in
// while the edition image can't render. The verse and reference use raw RN
// Text: the Quran and metadata faces are font families, not Tamagui tokens.
const AyahShareCard = ({
  version,
  page,
  surah,
  ayah,
  quranTheme,
  includeLogo,
  text,
  surahName,
  ayahRef,
  width,
}: AyahShareCardProps) => {
  const { t } = useTranslation();
  const c = QURAN_THEME_COLORS[quranTheme];
  const ink = c.textTint ?? c.headerColor;
  const faces = isArabicScript() ? ARABIC_FACES : LATIN_FACES;
  // The paper's quiet colour, lifted only as far as it must be to read.
  const quiet = quietInk(c.pageNumberColor, ink, c.innerBackground);

  const verseText = (
    <RNText
      style={{
        fontSize: 26,
        lineHeight: 52,
        textAlign: "center",
        writingDirection: "rtl",
        fontFamily: QURAN_TEXT_FONT,
        color: ink,
      }}>
      {text}
    </RNText>
  );

  return (
    <YStack
      width={width}
      backgroundColor={c.innerBackground}
      borderRadius={20}
      borderWidth={1}
      borderColor={c.frameColor}
      paddingHorizontal={PADDING}
      paddingVertical={PADDING + 6}
      alignItems="center"
      gap={18}>
      {/* Surah · ayah reference (metadata face → raw RN Text) */}
      <RNText style={{ fontSize: 15, fontWeight: "700", color: c.frameColor }}>
        <RNText style={{ fontFamily: metadataFontFamily() }}>{surahName}</RNText>
        {`  ·  ${ayahRef}`}
      </RNText>

      {/* The verse */}
      <AyahImage
        version={version}
        page={page}
        surah={surah}
        ayah={ayah}
        quranTheme={quranTheme}
        maxWidth={width - PADDING * 2}
        fallback={verseText}
      />

      {/* The brand line: a hairline, then the mark and its line in the paper's
          quiet ink. Decoration: the reference above already names the verse. */}
      {includeLogo ? (
        <YStack
          testID={AYAH_SHARE_PART.BRAND}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          alignItems="center"
          gap={10}
          marginTop={4}>
          <YStack width={36} height={1} backgroundColor={c.frameColor} opacity={0.3} />
          <XStack alignItems="center" gap={6}>
            <BrandMark size={BRAND_LINE.mark} color={quiet} testID={AYAH_SHARE_PART.MARK} />
            <RNText
              testID={AYAH_SHARE_PART.TAGLINE}
              allowFontScaling={false}
              style={{
                fontFamily: faces.regular,
                fontSize: BRAND_LINE.fontSize,
                lineHeight: BRAND_LINE.lineHeight,
                color: quiet,
              }}>
              {t("quran.share.tagline")}
            </RNText>
          </XStack>
        </YStack>
      ) : null}
    </YStack>
  );
};

export default AyahShareCard;
